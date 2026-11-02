import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job, UnrecoverableError } from 'bullmq';
import { EntityGoneError } from '../common/errors';
import { AppNotFoundError } from '../stores/store.types';
import { KeywordMetricsService } from '../tracking/keyword-metrics.service';
import { RankService } from '../tracking/rank.service';
import { SnapshotService } from '../tracking/snapshot.service';
import { MetricsJob, QUEUES, RankJob, SnapshotJob } from './queues';

/** Entity deleted while its job was waiting, or app removed from the store: retrying won't help. */
function unrecoverable(err: unknown): never {
  if (err instanceof AppNotFoundError) throw new UnrecoverableError(err.message);
  if (err instanceof EntityGoneError) throw new UnrecoverableError(err.message);
  throw err;
}

// Concurrency 1: the store limiter serialises requests anyway, and this keeps memory flat.
@Processor(QUEUES.ranks, { concurrency: 1 })
export class RankProcessor extends WorkerHost {
  constructor(private readonly ranks: RankService) {
    super();
  }
  async process(job: Job<RankJob>) {
    try {
      return { apps: await this.ranks.checkKeyword(job.data.keywordId, { fresh: job.data.fresh }) };
    } catch (err) {
      unrecoverable(err);
    }
  }
}

@Processor(QUEUES.metrics, { concurrency: 1 })
export class MetricsProcessor extends WorkerHost {
  constructor(private readonly metrics: KeywordMetricsService) {
    super();
  }
  async process(job: Job<MetricsJob>) {
    try {
      await this.metrics.refresh(job.data.keywordId);
    } catch (err) {
      unrecoverable(err);
    }
  }
}

@Processor(QUEUES.snapshots, { concurrency: 1 })
export class SnapshotProcessor extends WorkerHost {
  private readonly logger = new Logger(SnapshotProcessor.name);
  constructor(private readonly snapshots: SnapshotService) {
    super();
  }
  async process(job: Job<SnapshotJob>) {
    try {
      const r = await this.snapshots.snapshot(job.data.appId);
      if (r.changes) this.logger.log(`Detected ${r.changes} listing change(s) for app ${job.data.appId}`);
      return r;
    } catch (err) {
      unrecoverable(err);
    }
  }
}
