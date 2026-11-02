import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, inArray, notExists, sql } from 'drizzle-orm';
import { isUniqueViolation } from '../common/errors';
import { AppConfig } from '../config/app-config.service';
import { DbService } from '../db/db.service';
import { appChanges, apps, appSnapshots, keywordMetrics, keywords, rankSnapshots, Store, trackedKeywords } from '../db/schema';
import { InsightsService } from '../insights/insights.service';
import { JobsService } from '../jobs/jobs.service';
import { normalizeTerm } from '../scoring/popularity';
import { AppNotFoundError } from '../stores/store.types';
import { StoresService } from '../stores/stores.service';
import { AddKeywordsDto, CreateAppDto, STORE_ID_ANDROID, STORE_ID_IOS, UpdateAppDto } from './apps.dto';

const DAY = 24 * 3600 * 1000;

@Injectable()
export class AppsService {
  constructor(
    private readonly dbs: DbService,
    private readonly stores: StoresService,
    private readonly jobs: JobsService,
    private readonly insights: InsightsService,
    private readonly config: AppConfig,
  ) {}

  private get db() {
    return this.dbs.db;
  }

  async list() {
    const all = await this.db.select().from(apps).orderBy(desc(apps.isOwn), asc(apps.name));
    const ids = all.map((a) => a.id);
    if (!ids.length) return [];

    const [kwCounts, latest, visibility] = await Promise.all([
      this.db
        .select({ appId: trackedKeywords.appId, n: count() })
        .from(trackedKeywords)
        .where(inArray(trackedKeywords.appId, ids))
        .groupBy(trackedKeywords.appId),
      this.db.execute<{ app_id: string; rating: number | null; rating_count: number | null; version: string | null; installs: string | null; captured_at: string }>(sql`
        SELECT DISTINCT ON (app_id) app_id, rating, rating_count, version, installs, captured_at
        FROM app_snapshots ORDER BY app_id, captured_at DESC`),
      this.insights.currentVisibility(ids),
    ]);
    const kwMap = new Map(kwCounts.map((k) => [k.appId, k.n]));
    const snapMap = new Map(latest.rows.map((r) => [r.app_id, r]));

    return all.map((a) => {
      const s = snapMap.get(a.id);
      return {
        ...a,
        keywordCount: kwMap.get(a.id) ?? 0,
        latest: s ? { rating: s.rating, ratingCount: s.rating_count, version: s.version, installs: s.installs, capturedAt: s.captured_at } : null,
        visibility: visibility.get(a.id) ?? 0,
      };
    });
  }

  async get(id: string) {
    const app = await this.db.query.apps.findFirst({
      where: eq(apps.id, id),
      with: {
        competitors: { columns: { id: true, name: true, iconUrl: true, store: true, developer: true, storeId: true } },
        competitorOf: { columns: { id: true, name: true } },
      },
    });
    if (!app) throw new NotFoundException('App not found');
    const [latest] = await this.db.select().from(appSnapshots).where(eq(appSnapshots.appId, id)).orderBy(desc(appSnapshots.capturedAt)).limit(1);
    const visibility = await this.insights.currentVisibility([id]);
    return { ...app, latest: latest ?? null, visibility: visibility.get(id) ?? 0 };
  }

  async create(dto: CreateAppDto) {
    const pattern = dto.store === 'ANDROID' ? STORE_ID_ANDROID : STORE_ID_IOS;
    if (!pattern.test(dto.storeId)) {
      throw new BadRequestException(
        dto.store === 'ANDROID'
          ? 'Use the Play package name, e.g. com.example.app'
          : 'Use the numeric App Store id (from the app URL) or the bundle id',
      );
    }
    const country = dto.country ?? this.config.get('DEFAULT_COUNTRY');
    if (dto.competitorOfId) await this.ensureExists(dto.competitorOfId);

    let details;
    try {
      details = await this.stores.app(dto.store, dto.storeId, { country, lang: this.config.get('DEFAULT_LANGUAGE') }, { fresh: true });
    } catch (err) {
      if (err instanceof AppNotFoundError) throw new NotFoundException(`No app "${dto.storeId}" in the ${country.toUpperCase()} store`);
      throw new BadRequestException(`Could not reach the store: ${(err as Error).message}`);
    }

    let app;
    try {
      [app] = await this.db
        .insert(apps)
        .values({
          store: dto.store,
          storeId: details.storeId,
          bundleId: details.bundleId ?? null,
          country,
          name: details.title,
          developer: details.developer ?? null,
          iconUrl: details.iconUrl ?? null,
          isOwn: dto.isOwn ?? false,
          competitorOfId: dto.competitorOfId ?? null,
        })
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('This app is already tracked for that country');
      throw err;
    }

    // A new competitor starts tracking the own app's keywords so rankings are comparable from day one.
    if (dto.competitorOfId && dto.copyKeywords !== false) {
      const own = await this.db
        .select({ keywordId: trackedKeywords.keywordId })
        .from(trackedKeywords)
        .innerJoin(keywords, eq(keywords.id, trackedKeywords.keywordId))
        .where(and(eq(trackedKeywords.appId, dto.competitorOfId), eq(keywords.store, dto.store)));
      if (own.length) {
        await this.db
          .insert(trackedKeywords)
          .values(own.map((k) => ({ appId: app.id, keywordId: k.keywordId })))
          .onConflictDoNothing();
      }
    }

    await this.jobs.refreshApp(app.id);
    return app;
  }

  async update(id: string, dto: UpdateAppDto) {
    await this.ensureExists(id);
    if (dto.competitorOfId) {
      if (dto.competitorOfId === id) throw new BadRequestException('An app cannot be its own competitor');
      await this.ensureExists(dto.competitorOfId);
    }
    const [app] = await this.db.update(apps).set(dto).where(eq(apps.id, id)).returning();
    return app;
  }

  async remove(id: string) {
    await this.ensureExists(id);
    await this.db.delete(apps).where(eq(apps.id, id));
    // Drop keywords that nobody tracks and that hold no research metrics.
    await this.db
      .delete(keywords)
      .where(
        and(
          notExists(this.db.select({ x: sql`1` }).from(trackedKeywords).where(eq(trackedKeywords.keywordId, keywords.id))),
          notExists(this.db.select({ x: sql`1` }).from(keywordMetrics).where(eq(keywordMetrics.keywordId, keywords.id))),
        ),
      );
  }

  async refresh(id: string) {
    await this.ensureExists(id);
    await this.jobs.refreshApp(id);
  }

  async addKeywords(appId: string, dto: AddKeywordsDto) {
    const app = await this.db.query.apps.findFirst({
      where: eq(apps.id, appId),
      with: { competitors: { columns: { id: true, store: true } } },
    });
    if (!app) throw new NotFoundException('App not found');
    const country = dto.country ?? app.country;
    const terms = [...new Set(dto.terms.map(normalizeTerm).filter((t) => t.length > 0))];
    if (!terms.length) throw new BadRequestException('No keywords given');

    await this.db
      .insert(keywords)
      .values(terms.map((term) => ({ term, store: app.store, country })))
      .onConflictDoNothing();
    const rows = await this.db
      .select()
      .from(keywords)
      .where(and(eq(keywords.store, app.store), eq(keywords.country, country), inArray(keywords.term, terms)));

    // Track for the app and, for an own app, for its same-store competitors too.
    const appIds = [app.id, ...app.competitors.filter((c) => c.store === app.store).map((c) => c.id)];
    await this.db
      .insert(trackedKeywords)
      .values(appIds.flatMap((id) => rows.map((k) => ({ appId: id, keywordId: k.id }))))
      .onConflictDoNothing();

    const metrics = await this.insights.latestMetrics(rows.map((k) => k.id));
    for (const k of rows) await this.jobs.refreshKeyword(k.id, !metrics.has(k.id));
    return { added: rows.length };
  }

  async removeKeyword(appId: string, keywordId: string) {
    await this.db.delete(trackedKeywords).where(and(eq(trackedKeywords.appId, appId), eq(trackedKeywords.keywordId, keywordId)));
  }

  /** Rank history for one keyword: this app plus its related apps (competitors or own app) on the same chart. */
  async keywordHistory(appId: string, keywordId: string, days = 90) {
    const app = await this.db.query.apps.findFirst({
      where: eq(apps.id, appId),
      with: { competitors: { columns: { id: true } } },
    });
    if (!app) throw new NotFoundException('App not found');
    const [keyword] = await this.db.select().from(keywords).where(eq(keywords.id, keywordId));
    if (!keyword) throw new NotFoundException('Keyword not found');

    const relatedIds = [app.id, ...app.competitors.map((c) => c.id)];
    if (app.competitorOfId) relatedIds.push(app.competitorOfId);
    const since = new Date(Date.now() - days * DAY);

    const series = await this.db
      .select({ appId: rankSnapshots.appId, rank: rankSnapshots.rank, depth: rankSnapshots.depth, checkedAt: rankSnapshots.checkedAt })
      .from(rankSnapshots)
      .where(and(eq(rankSnapshots.keywordId, keywordId), inArray(rankSnapshots.appId, relatedIds), gte(rankSnapshots.checkedAt, since)))
      .orderBy(asc(rankSnapshots.checkedAt));
    const appIds = [...new Set([app.id, ...series.map((r) => r.appId)])];
    const related = await this.db
      .select({ id: apps.id, name: apps.name, iconUrl: apps.iconUrl, isOwn: apps.isOwn })
      .from(apps)
      .where(inArray(apps.id, appIds));
    const metrics = (await this.insights.latestMetrics([keywordId])).get(keywordId) ?? null;
    return { keyword, metrics, apps: related, series };
  }

  async changes(appId: string, limit = 100) {
    await this.ensureExists(appId);
    return this.db.select().from(appChanges).where(eq(appChanges.appId, appId)).orderBy(desc(appChanges.detectedAt)).limit(limit);
  }

  async ratingHistory(appId: string, days = 180) {
    await this.ensureExists(appId);
    return this.db
      .select({ capturedAt: appSnapshots.capturedAt, rating: appSnapshots.rating, ratingCount: appSnapshots.ratingCount, minInstalls: appSnapshots.minInstalls })
      .from(appSnapshots)
      .where(and(eq(appSnapshots.appId, appId), gte(appSnapshots.capturedAt, new Date(Date.now() - days * DAY))))
      .orderBy(asc(appSnapshots.capturedAt));
  }

  async searchStore(store: Store, term: string, country?: string) {
    const c = country ?? this.config.get('DEFAULT_COUNTRY');
    let results;
    try {
      results = await this.stores.search(store, term, { country: c, lang: this.config.get('DEFAULT_LANGUAGE') }, 20);
    } catch (err) {
      throw new BadRequestException(`Store search failed: ${(err as Error).message}`);
    }
    const tracked = results.length
      ? await this.db
          .select({ storeId: apps.storeId, id: apps.id })
          .from(apps)
          .where(and(eq(apps.store, store), eq(apps.country, c), inArray(apps.storeId, results.map((r) => r.storeId))))
      : [];
    const trackedMap = new Map(tracked.map((t) => [t.storeId, t.id]));
    return results.map((r) => ({ ...r, trackedAppId: trackedMap.get(r.storeId) ?? null }));
  }

  private async ensureExists(id: string) {
    const [row] = await this.db.select({ id: apps.id }).from(apps).where(eq(apps.id, id));
    if (!row) throw new NotFoundException('App not found');
  }
}
