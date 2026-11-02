import { Inject, Injectable, Logger } from '@nestjs/common';
import Bottleneck from 'bottleneck';
import { RedisCache } from '../common/redis.service';
import { AppConfig } from '../config/app-config.service';
import { DbService } from '../db/db.service';
import { scraperCalls, Store } from '../db/schema';
import { AppNotFoundError, Locale, StoreAdapter, StoreAppDetails, StoreAppSummary, StoreHttpError } from './store.types';

export const STORE_ADAPTERS = Symbol('STORE_ADAPTERS');

const TTL = { search: 60 * 60, app: 12 * 60 * 60, suggest: 24 * 60 * 60 };
const RETRY_DELAYS_MS = [2_000, 8_000];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The single gateway to the stores. Adds, for every adapter:
 *  - pacing: one request at a time per store, with a minimum gap plus random jitter
 *  - retries with backoff on network errors, 429 and 5xx
 *  - Redis caching of identical requests
 *  - a ScraperCall record per request, so breakage shows up on the health page
 */
@Injectable()
export class StoresService {
  private readonly logger = new Logger(StoresService.name);
  private readonly adapters = new Map<Store, StoreAdapter>();
  private readonly limiters = new Map<Store, Bottleneck>();

  constructor(
    @Inject(STORE_ADAPTERS) adapters: StoreAdapter[],
    private readonly config: AppConfig,
    private readonly cache: RedisCache,
    private readonly dbs: DbService,
  ) {
    for (const a of adapters) {
      this.adapters.set(a.store, a);
      this.limiters.set(a.store, new Bottleneck({ maxConcurrent: 1, minTime: config.get('STORE_MIN_INTERVAL_MS') }));
    }
  }

  maxDepth(store: Store): number {
    return this.adapter(store).maxSearchDepth;
  }

  search(store: Store, term: string, locale: Locale, num: number, opts: { fresh?: boolean } = {}): Promise<StoreAppSummary[]> {
    const normalized = term.trim().toLowerCase();
    const key = `search:${store}:${locale.country}:${locale.lang}:${num}:${normalized}`;
    const run = () =>
      this.call(store, 'search', (a) => a.search(normalized, locale, num), (r) => normalized.length > 2 && r.length === 0);
    return opts.fresh ? run().then(async (r) => (await this.cache.set(key, r, TTL.search), r)) : this.cache.wrap(key, TTL.search, run);
  }

  app(store: Store, storeId: string, locale: Locale, opts: { fresh?: boolean } = {}): Promise<StoreAppDetails> {
    const key = `app:${store}:${locale.country}:${storeId}`;
    const run = () => this.call(store, 'app', (a) => a.app(storeId, locale), (r) => !r.title);
    return opts.fresh ? run().then(async (r) => (await this.cache.set(key, r, TTL.app), r)) : this.cache.wrap(key, TTL.app, run);
  }

  suggest(store: Store, term: string, locale: Locale): Promise<string[]> {
    const normalized = term.toLowerCase();
    const key = `suggest:${store}:${locale.country}:${locale.lang}:${normalized}`;
    return this.cache.wrap(key, TTL.suggest, () => this.call(store, 'suggest', (a) => a.suggest(normalized, locale)));
  }

  private adapter(store: Store): StoreAdapter {
    const a = this.adapters.get(store);
    if (!a) throw new Error(`No adapter registered for ${store}`);
    return a;
  }

  private async call<T>(
    store: Store,
    operation: string,
    fn: (adapter: StoreAdapter) => Promise<T>,
    isSuspicious: (result: T) => boolean = () => false,
  ): Promise<T> {
    const adapter = this.adapter(store);
    const limiter = this.limiters.get(store)!;
    const jitter = this.config.get('STORE_JITTER_MS');

    for (let attempt = 0; ; attempt++) {
      const started = Date.now();
      try {
        const result = await limiter.schedule(async () => {
          if (jitter > 0) await sleep(Math.random() * jitter);
          return fn(adapter);
        });
        this.record(store, operation, true, Date.now() - started, undefined, isSuspicious(result));
        return result;
      } catch (err) {
        const retryable = err instanceof StoreHttpError && err.retryable;
        const message = (err as Error).message;
        // A missing app is a valid answer, not a scraper failure.
        if (!(err instanceof AppNotFoundError)) this.record(store, operation, false, Date.now() - started, message);
        if (!retryable || attempt >= RETRY_DELAYS_MS.length) throw err;
        this.logger.warn(`${store} ${operation} failed (${message}); retrying in ${RETRY_DELAYS_MS[attempt]}ms`);
        await sleep(RETRY_DELAYS_MS[attempt]);
      }
    }
  }

  private record(store: Store, operation: string, ok: boolean, durationMs: number, error?: string, suspicious = false): void {
    this.dbs.db
      .insert(scraperCalls)
      .values({ store, operation, ok, durationMs, error: error?.slice(0, 500), suspicious })
      .catch((e: Error) => this.logger.warn(`Could not record scraper call: ${e.message}`));
  }
}
