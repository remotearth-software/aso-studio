import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : !['false', '0', 'no', 'off', ''].includes(v.toLowerCase())));

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DATABASE_URL: z.string().url().default('postgresql://aso:aso@localhost:5433/aso'),
  REDIS_URL: z.string().url().default('redis://localhost:6380'),

  DAILY_REFRESH_CRON: z.string().default('0 6 * * *'),
  TZ: z.string().default('America/Toronto'),
  KEYWORD_METRICS_TTL_DAYS: z.coerce.number().int().min(1).default(7),
  WORKER_ENABLED: bool.default(true),

  STORE_MIN_INTERVAL_MS: z.coerce.number().int().min(0).default(1500),
  STORE_JITTER_MS: z.coerce.number().int().min(0).default(1000),
  STORE_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).default(15000),
  RANK_SEARCH_DEPTH: z.coerce.number().int().min(10).max(250).default(200),

  DEFAULT_COUNTRY: z.string().length(2).default('ca'),
  DEFAULT_LANGUAGE: z.string().min(2).default('en'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
