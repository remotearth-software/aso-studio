import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { AppConfig } from '../config/app-config.service';
import { JobsService } from './jobs.service';

/**
 * Runs the daily refresh at the configured time and catches up on startup, so a laptop that was
 * asleep or off at refresh time still gets today's data as soon as the app starts.
 */
@Injectable()
export class SchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly jobs: JobsService,
    private readonly registry: SchedulerRegistry,
    private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    const expr = this.config.get('DAILY_REFRESH_CRON');
    const job = CronJob.from({
      cronTime: expr,
      timeZone: this.config.get('TZ'),
      onTick: () => void this.run('daily schedule'),
    });
    this.registry.addCronJob('daily-refresh', job);
    job.start();
    this.logger.log(`Daily refresh scheduled (${expr}, ${this.config.get('TZ')})`);

    // Catch-up shortly after boot, once workers are connected.
    setTimeout(() => void this.run('startup catch-up'), 5_000).unref();
    // Re-check hourly as a safety net (e.g. machine resumed from sleep).
    setInterval(() => void this.run('hourly check'), 3600_000).unref();
  }

  private async run(reason: string): Promise<void> {
    try {
      const r = await this.jobs.enqueueDue();
      this.logger.log(`${reason}: ${r.ranks} keyword(s), ${r.snapshots} listing(s), ${r.metrics} metric(s) queued`);
    } catch (err) {
      this.logger.error(`${reason} failed: ${(err as Error).message}`);
    }
  }
}
