import { BullModule } from '@nestjs/bullmq';
import { DynamicModule, Module, Provider } from '@nestjs/common';
import { AppConfig } from '../config/app-config.service';
import { StoresModule } from '../stores/stores.module';
import { KeywordMetricsService } from '../tracking/keyword-metrics.service';
import { RankService } from '../tracking/rank.service';
import { SnapshotService } from '../tracking/snapshot.service';
import { JobsService } from './jobs.service';
import { MetricsProcessor, RankProcessor, SnapshotProcessor } from './processors';
import { DEFAULT_JOB_OPTIONS, QUEUES } from './queues';
import { SchedulerService } from './scheduler.service';

@Module({})
export class JobsModule {
  static register(opts: { workers: boolean }): DynamicModule {
    const workerProviders: Provider[] = opts.workers
      ? [RankProcessor, MetricsProcessor, SnapshotProcessor, SchedulerService]
      : [];

    return {
      module: JobsModule,
      global: true,
      imports: [
        StoresModule,
        BullModule.forRootAsync({
          inject: [AppConfig],
          useFactory: (config: AppConfig) => {
            const url = new URL(config.get('REDIS_URL'));
            return {
              connection: {
                host: url.hostname,
                port: Number(url.port || 6379),
                password: url.password || undefined,
                db: url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0,
                maxRetriesPerRequest: null,
              },
              defaultJobOptions: DEFAULT_JOB_OPTIONS,
            };
          },
        }),
        BullModule.registerQueue({ name: QUEUES.ranks }, { name: QUEUES.metrics }, { name: QUEUES.snapshots }),
      ],
      providers: [JobsService, RankService, KeywordMetricsService, SnapshotService, ...workerProviders],
      exports: [JobsService, RankService, KeywordMetricsService, SnapshotService, StoresModule],
    };
  }
}
