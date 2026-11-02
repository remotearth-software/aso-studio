import { Controller, Get, HttpCode, Post, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import { RedisCache } from '../common/redis.service';
import { DbService } from '../db/db.service';
import { STORES } from '../db/schema';
import { JobsService } from '../jobs/jobs.service';

type Status = 'ok' | 'degraded' | 'down' | 'idle';
const OPERATIONS = ['search', 'app', 'suggest'] as const;

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly dbs: DbService,
    private readonly redis: RedisCache,
    private readonly jobs: JobsService,
  ) {}

  /** Liveness/readiness: database and Redis reachable. */
  @Get()
  async health() {
    const [db, redis] = await Promise.all([this.dbs.ping(), this.redis.ping()]);
    const body = { status: db && redis ? 'ok' : 'error', db, redis, time: new Date().toISOString() };
    if (!db || !redis) throw new ServiceUnavailableException(body);
    return body;
  }

  /**
   * Scraper health per store and operation over the last 24h. "degraded" means over 20% of calls failed
   * or most returned implausible data (e.g. no search results at all); "down" means nothing succeeded. This is how you notice a store change
   * that broke parsing before it silently ruins your rank history.
   */
  @Get('scrapers')
  async scrapers() {
    const { rows: stats } = await this.dbs.db.execute<{
      store: string;
      operation: string;
      ok: number;
      suspicious: number;
      failed: number;
      avg_ms: number | null;
    }>(sql`
      SELECT store, operation,
        count(*) FILTER (WHERE ok AND NOT suspicious)::int AS ok,
        count(*) FILTER (WHERE ok AND suspicious)::int AS suspicious,
        count(*) FILTER (WHERE NOT ok)::int AS failed,
        round(avg(duration_ms))::int AS avg_ms
      FROM scraper_calls
      WHERE created_at >= now() - interval '24 hours'
      GROUP BY store, operation`);

    const { rows: lastSeen } = await this.dbs.db.execute<{
      store: string;
      operation: string;
      last_ok: string | null;
      last_err_at: string | null;
      last_err: string | null;
    }>(sql`
      SELECT s.store, s.operation,
        (SELECT max(created_at) FROM scraper_calls c WHERE c.store = s.store AND c.operation = s.operation AND c.ok) AS last_ok,
        e.created_at AS last_err_at, e.error AS last_err
      FROM (SELECT DISTINCT store, operation FROM scraper_calls) s
      LEFT JOIN LATERAL (
        SELECT created_at, error FROM scraper_calls c
        WHERE c.store = s.store AND c.operation = s.operation AND NOT c.ok
        ORDER BY created_at DESC LIMIT 1
      ) e ON true`);

    return STORES.flatMap((store) =>
      OPERATIONS.map((operation) => {
        const s = stats.find((x) => x.store === store && x.operation === operation);
        const l = lastSeen.find((x) => x.store === store && x.operation === operation);
        const ok = s?.ok ?? 0;
        const suspicious = s?.suspicious ?? 0;
        const failed = s?.failed ?? 0;
        const total = ok + suspicious + failed;
        let status: Status = 'idle';
        // Empty results can be legitimate for niche terms, so "suspicious" needs a higher bar than hard failures.
        if (total) status = ok + suspicious === 0 ? 'down' : failed / total > 0.2 || suspicious / total > 0.5 ? 'degraded' : 'ok';
        return {
          store,
          operation,
          status,
          total,
          ok,
          suspicious,
          failed,
          avgMs: s?.avg_ms ?? null,
          lastOkAt: l?.last_ok ?? null,
          lastError: l?.last_err_at ? { at: l.last_err_at, message: l.last_err } : null,
        };
      }),
    );
  }

  @Get('jobs')
  async jobsHealth() {
    const [queues, failures] = await Promise.all([this.jobs.stats(), this.jobs.recentFailures()]);
    return { queues, failures };
  }

  @Post('jobs/retry-failed')
  @HttpCode(202)
  async retry() {
    await this.jobs.retryFailed();
    return { queued: true };
  }

  @Post('jobs/run-due')
  @HttpCode(202)
  runDue() {
    return this.jobs.enqueueDue();
  }
}
