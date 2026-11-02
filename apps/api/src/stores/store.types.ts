import type { Store } from '../db/schema';

export interface StoreAppSummary {
  /** Play package name, or App Store numeric id as a string. */
  storeId: string;
  bundleId?: string | null;
  title: string;
  developer?: string | null;
  iconUrl?: string | null;
  rating?: number | null;
  ratingCount?: number | null;
  price?: number | null;
}

export interface StoreAppDetails extends StoreAppSummary {
  subtitle?: string | null;
  description: string;
  screenshots: string[];
  version?: string | null;
  installs?: string | null;
  minInstalls?: number | null;
  genre?: string | null;
  releaseNotes?: string | null;
  storeUpdatedAt?: Date | null;
  url?: string | null;
}

export interface Locale {
  country: string;
  lang: string;
}

/**
 * One implementation per store. Adapters only translate store responses into our shapes;
 * pacing, retries, caching and health tracking live in StoresService so every adapter gets them.
 */
export interface StoreAdapter {
  readonly store: Store;
  /** Maximum number of search results the store will return in one query. */
  readonly maxSearchDepth: number;
  search(term: string, locale: Locale, num: number): Promise<StoreAppSummary[]>;
  app(storeId: string, locale: Locale): Promise<StoreAppDetails>;
  suggest(term: string, locale: Locale): Promise<string[]>;
}

export class StoreHttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'StoreHttpError';
  }

  get retryable(): boolean {
    return this.status === undefined || this.status === 429 || this.status >= 500;
  }
}

export class AppNotFoundError extends Error {
  constructor(store: Store, storeId: string) {
    super(`App ${storeId} not found on ${store}`);
    this.name = 'AppNotFoundError';
  }
}
