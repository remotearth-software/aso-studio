/**
 * End-to-end test against real Postgres and Redis with a fake store adapter.
 * Run with: npm run test:e2e -w apps/api  (needs `npm run infra:up`; uses database `aso_test` and Redis db 5)
 */
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import IORedis from 'ioredis';
import { FakeStoreAdapter } from '../src/test/fake-store.adapter';

const DB_URL = process.env.E2E_DATABASE_URL ?? 'postgresql://aso:aso@localhost:5433/aso_test';
const REDIS_URL = process.env.E2E_REDIS_URL ?? 'redis://localhost:6380/5';

Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: 'warn',
  DATABASE_URL: DB_URL,
  REDIS_URL,
  STORE_MIN_INTERVAL_MS: '0',
  STORE_JITTER_MS: '0',
  WORKER_ENABLED: 'true',
  DEFAULT_COUNTRY: 'ca',
});

jest.setTimeout(60_000);

describe('ASO Studio (e2e)', () => {
  let app: INestApplication;
  let base: string;
  const play = new FakeStoreAdapter('ANDROID');
  const ios = new FakeStoreAdapter('IOS');

  const api = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  const drain = async () => {
    for (let i = 0; i < 200; i++) {
      const { body } = await api('GET', '/health/jobs');
      const busy = body.queues.reduce((s: number, q: any) => s + q.waiting + q.active + q.delayed, 0);
      if (busy === 0) return body;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('Queues did not drain');
  };

  beforeAll(async () => {
    // Clean slate.
    const pool = new Pool({ connectionString: DB_URL });
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;');
    await pool.end();
    const redis = new IORedis(REDIS_URL);
    await redis.flushdb();
    await redis.quit();

    play.addApp('com.lazydad.habits', 'Habit Buddy');
    play.addApp('com.rival.habits', 'Rival Habit Tracker', { ratingCount: 250_000 });
    for (let i = 1; i <= 15; i++) play.addApp(`com.other.app${i}`, `Other App ${i}`);
    play.searchResults.set('habit tracker', ['com.other.app1', 'com.rival.habits', 'com.other.app2', 'com.lazydad.habits']);
    play.searchResults.set('daily planner', [...Array.from({ length: 11 }, (_, i) => `com.other.app${i + 1}`), 'com.lazydad.habits']);
    play.searchResults.set('habitica', ['com.rival.habits', 'com.other.app3']);
    play.popularTerms.push('habit tracker', 'habit tracker app', 'habitica', 'daily planner');

    const { Test } = await import('@nestjs/testing');
    const { AppModule } = await import('../src/app.module');
    const { STORE_ADAPTERS } = await import('../src/stores/stores.service');
    const { ValidationPipe } = await import('@nestjs/common');

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORE_ADAPTERS)
      .useValue([play, ios])
      .compile();
    app = moduleRef.createNestApplication({ logger: ['error', 'warn'] });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0);
    base = await app.getUrl();
    base = base.replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    await app?.close();
  });

  let ownId: string;
  let rivalId: string;

  it('reports healthy dependencies', async () => {
    const r = await api('GET', '/health');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'ok', db: true, redis: true });
  });

  it('validates input', async () => {
    expect((await api('POST', '/apps', { store: 'ANDROID', storeId: 'not a package' })).status).toBe(400);
    expect((await api('POST', '/apps', { store: 'WINDOWS', storeId: 'com.x.y' })).status).toBe(400);
    expect((await api('POST', '/apps', { store: 'ANDROID', storeId: 'com.does.notexist' })).status).toBe(404);
  });

  it('adds an own app and a competitor', async () => {
    const own = await api('POST', '/apps', { store: 'ANDROID', storeId: 'com.lazydad.habits', isOwn: true });
    expect(own.status).toBe(201);
    ownId = own.body.id;
    expect(own.body.name).toBe('Habit Buddy');

    const rival = await api('POST', '/apps', { store: 'ANDROID', storeId: 'com.rival.habits', competitorOfId: ownId });
    expect(rival.status).toBe(201);
    rivalId = rival.body.id;

    const dup = await api('POST', '/apps', { store: 'ANDROID', storeId: 'com.lazydad.habits' });
    expect(dup.status).toBe(409);
  });

  it('tracks keywords for the app and its competitor, with ranks and metrics', async () => {
    const r = await api('POST', `/apps/${ownId}/keywords`, { terms: ['Habit Tracker', 'daily planner', 'habit tracker '] });
    expect(r.body.added).toBe(2);
    await drain();

    const own = await api('GET', `/apps/${ownId}/keywords`);
    const ht = own.body.find((k: any) => k.term === 'habit tracker');
    const dp = own.body.find((k: any) => k.term === 'daily planner');
    expect(ht.rank).toBe(4);
    expect(dp.rank).toBe(12);
    expect(ht.popularity).toBeGreaterThan(80); // suggested after one letter
    expect(ht.difficulty).toBeGreaterThan(0);
    expect(ht.sparkline).toEqual([4]);

    const rival = await api('GET', `/apps/${rivalId}/keywords`);
    expect(rival.body.find((k: any) => k.term === 'habit tracker').rank).toBe(2);
  });

  it('serves keyword history for app + competitors on one chart', async () => {
    const own = await api('GET', `/apps/${ownId}/keywords`);
    const kw = own.body.find((k: any) => k.term === 'habit tracker');
    const h = await api('GET', `/apps/${ownId}/keywords/${kw.keywordId}/history?days=30`);
    expect(h.status).toBe(200);
    expect(h.body.apps.map((a: any) => a.id).sort()).toEqual([ownId, rivalId].sort());
    expect(h.body.series).toHaveLength(2);
  });

  it('detects competitor listing changes', async () => {
    play.catalog.get('com.rival.habits')!.title = 'Rival: Habit Tracker & Planner';
    await api('POST', `/apps/${rivalId}/refresh`);
    await drain();
    const c = await api('GET', `/apps/${rivalId}/changes`);
    expect(c.body).toHaveLength(1);
    expect(c.body[0]).toMatchObject({ field: 'title', oldValue: 'Rival Habit Tracker', newValue: 'Rival: Habit Tracker & Planner' });
  });

  it('builds the dashboard', async () => {
    const d = await api('GET', '/dashboard');
    expect(d.status).toBe(200);
    expect(d.body.ownApps).toHaveLength(1);
    expect(d.body.ownApps[0]).toMatchObject({ keywords: 2, top10: 1, competitorCount: 1 });
    expect(d.body.ownApps[0].visibility).toBeGreaterThan(0);
    expect(d.body.recentChanges[0].app.id).toBe(rivalId);
  });

  it('returns visibility history and app details', async () => {
    const v = await api('GET', `/apps/${ownId}/visibility?days=30`);
    expect(v.body).toHaveLength(2);
    expect(v.body[0].points.length).toBeGreaterThan(0);
    const a = await api('GET', `/apps/${ownId}`);
    expect(a.body.competitors).toHaveLength(1);
    expect(a.body.latest.title).toBe('Habit Buddy');
  });

  it('suggests keywords with metrics attached', async () => {
    const s = await api('GET', '/research/suggestions?store=ANDROID&seed=habit');
    expect(s.status).toBe(200);
    const terms = s.body.map((x: any) => x.term);
    expect(terms).toEqual(expect.arrayContaining(['habit tracker', 'habit tracker app', 'habitica', 'habit']));
    expect(s.body.find((x: any) => x.term === 'habit tracker').popularity).toBeGreaterThan(0);

    const a = await api('POST', '/research/analyze', { store: 'ANDROID', terms: ['habitica'] });
    expect(a.body.queued).toBe(1);
    await drain();
    const m = await api('POST', '/research/metrics', { store: 'ANDROID', terms: ['habitica'] });
    expect(m.body[0].popularity).toBeGreaterThan(0);
  });

  it('extracts competitor keywords with gap analysis', async () => {
    const r = await api('GET', `/research/competitor-keywords?appId=${ownId}`);
    expect(r.body.competitors).toBe(1);
    const ht = r.body.keywords.find((k: any) => k.term === 'habit tracker');
    expect(ht).toMatchObject({ tracked: true, inOwnListing: true });
  });

  it('records scraper health', async () => {
    const h = await api('GET', '/health/scrapers');
    const search = h.body.find((r: any) => r.store === 'ANDROID' && r.operation === 'search');
    expect(search.status).toBe('ok');
    expect(h.body.find((r: any) => r.store === 'IOS' && r.operation === 'search').status).toBe('idle');
  });

  it('is idempotent when queuing due work', async () => {
    const r = await api('POST', '/health/jobs/run-due');
    expect(r.body).toEqual({ ranks: 0, snapshots: 0, metrics: 0 });
  });

  it('deletes apps and their data', async () => {
    expect((await api('DELETE', `/apps/${rivalId}`)).status).toBe(204);
    expect((await api('GET', `/apps/${rivalId}`)).status).toBe(404);
    const list = await api('GET', '/apps');
    expect(list.body).toHaveLength(1);
  });
});
