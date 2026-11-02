import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { AppConfig } from '../config/app-config.service';
import { eq, sql } from 'drizzle-orm';
import { DbService } from '../db/db.service';
import { trackedKeywords } from '../db/schema';
import { dayBucket, MetricsJob, QUEUES, RankJob, SnapshotJob } from './queues';

const STALE_AFTER_MS = 20 * 3600 * 1000;

export interface QueueStats {
  name: string;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  completed: number;
}

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    @InjectQueue(QUEUES.ranks) private readonly ranks: Queue<RankJob>,
    @InjectQueue(QUEUES.metrics) private readonly metrics: Queue<MetricsJob>,
    @InjectQueue(QUEUES.snapshots) private readonly snapshots: Queue<SnapshotJob>,
    private readonly dbs: DbService,
    private readonly config: AppConfig,
  ) {}

  /**
   * Manual refresh: always runs, but a second click while the same job is still waiting or running is
   * ignored (BullMQ deduplication releases the id as soon as the job finishes).
   */
  private manual(prefix: string, id: string) {
    return { deduplication: { id: `${prefix}-${id}-manual` }, priority: 1 };
  }

  async refreshKeyword(keywordId: string, withMetrics = false): Promise<void> {
    await this.ranks.add('rank', { keywordId, fresh: true }, this.manual('rank', keywordId));
    if (withMetrics) await this.metrics.add('metrics', { keywordId }, this.manual('metrics', keywordId));
  }

  async analyzeKeywords(keywordIds: string[]): Promise<void> {
    await this.metrics.addBulk(
      keywordIds.map((keywordId) => ({
        name: 'metrics',
        data: { keywordId },
        opts: { jobId: `metrics-${keywordId}-${dayBucket()}`, priority: 2 },
      })),
    );
  }

  async refreshApp(appId: string): Promise<void> {
    await this.snapshots.add('snapshot', { appId }, this.manual('snapshot', appId));
    const tracked = await this.dbs.db
      .select({ keywordId: trackedKeywords.keywordId })
      .from(trackedKeywords)
      .where(eq(trackedKeywords.appId, appId));
    for (const { keywordId } of tracked) await this.refreshKeyword(keywordId);
  }

  /**
   * Queues everything that is due: ranks and listings older than ~20h, and keyword metrics older than
   * the configured TTL. Safe to call any number of times (startup catch-up and the daily cron both use it).
   */
  async enqueueDue(): Promise<{ ranks: number; snapshots: number; metrics: number }> {
    const day = dayBucket();
    const staleBefore = new Date(Date.now() - STALE_AFTER_MS);
    const metricsBefore = new Date(Date.now() - this.config.get('KEYWORD_METRICS_TTL_DAYS') * 24 * 3600 * 1000);

    const { rows: keywords } = await this.dbs.db.execute<{ id: string; last_rank: Date | null; last_metric: Date | null }>(sql`
      SELECT k.id,
        (SELECT max(r.checked_at) FROM rank_snapshots r WHERE r.keyword_id = k.id) AS last_rank,
        (SELECT max(m.captured_at) FROM keyword_metrics m WHERE m.keyword_id = k.id) AS last_metric
      FROM keywords k
      WHERE EXISTS (SELECT 1 FROM tracked_keywords t WHERE t.keyword_id = k.id)`);
    const { rows: appRows } = await this.dbs.db.execute<{ id: string; last_snapshot: Date | null }>(sql`
      SELECT a.id, (SELECT max(s.captured_at) FROM app_snapshots s WHERE s.app_id = a.id) AS last_snapshot
      FROM apps a`);

    const older = (d: Date | string | null, than: Date) => !d || new Date(d) < than;
    const dueRanks = keywords.filter((k) => older(k.last_rank, staleBefore));
    const dueMetrics = keywords.filter((k) => older(k.last_metric, metricsBefore));
    const dueSnapshots = appRows.filter((a) => older(a.last_snapshot, staleBefore));

    await this.snapshots.addBulk(
      dueSnapshots.map((a) => ({ name: 'snapshot', data: { appId: a.id }, opts: { jobId: `snapshot-${a.id}-${day}` } })),
    );
    await this.ranks.addBulk(
      dueRanks.map((k) => ({ name: 'rank', data: { keywordId: k.id }, opts: { jobId: `rank-${k.id}-${day}` } })),
    );
    await this.metrics.addBulk(
      dueMetrics.map((k) => ({ name: 'metrics', data: { keywordId: k.id }, opts: { jobId: `metrics-${k.id}-${day}`, priority: 5 } })),
    );

    const summary = { ranks: dueRanks.length, snapshots: dueSnapshots.length, metrics: dueMetrics.length };
    if (summary.ranks + summary.snapshots + summary.metrics > 0) this.logger.log(`Queued due work: ${JSON.stringify(summary)}`);
    return summary;
  }

  async stats(): Promise<QueueStats[]> {
    return Promise.all(
      [this.ranks, this.metrics, this.snapshots].map(async (q) => {
        const c = await q.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed', 'prioritized');
        return {
          name: q.name,
          waiting: (c.waiting ?? 0) + (c.prioritized ?? 0),
          active: c.active ?? 0,
          delayed: c.delayed ?? 0,
          failed: c.failed ?? 0,
          completed: c.completed ?? 0,
        };
      }),
    );
  }

  async recentFailures(limit = 20) {
    const all = await Promise.all(
      [this.ranks, this.metrics, this.snapshots].map(async (q) =>
        (await q.getFailed(0, limit - 1)).map((j) => ({
          queue: q.name,
          id: j.id,
          data: j.data,
          reason: j.failedReason,
          attempts: j.attemptsMade,
          finishedAt: j.finishedOn ? new Date(j.finishedOn).toISOString() : null,
        })),
      ),
    );
    return all.flat().sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '')).slice(0, limit);
  }

  async retryFailed(): Promise<void> {
    for (const q of [this.ranks, this.metrics, this.snapshots]) await q.retryJobs({ state: 'failed' });
  }
}
