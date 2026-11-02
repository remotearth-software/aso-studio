export const QUEUES = {
  ranks: 'ranks',
  metrics: 'metrics',
  snapshots: 'snapshots',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface RankJob {
  keywordId: string;
  fresh?: boolean;
}
export interface MetricsJob {
  keywordId: string;
}
export interface SnapshotJob {
  appId: string;
}

export const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 60_000 },
  removeOnComplete: { age: 7 * 24 * 3600, count: 5000 },
  removeOnFail: { age: 14 * 24 * 3600 },
};

/** Local calendar day, used to make scheduled job ids idempotent (one run per entity per day). */
export function dayBucket(date = new Date(), timeZone = process.env.TZ || 'UTC'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
