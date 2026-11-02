import type { Store } from '../db/schema';
import { AppNotFoundError, Locale, StoreAdapter, StoreAppDetails, StoreAppSummary } from '../stores/store.types';

/** Deterministic in-memory store used by the end-to-end test. */
export class FakeStoreAdapter implements StoreAdapter {
  readonly maxSearchDepth = 250;
  calls = 0;

  readonly catalog = new Map<string, StoreAppDetails>();
  /** term -> ordered list of storeIds */
  readonly searchResults = new Map<string, string[]>();
  /** full terms the store "knows"; suggest() returns those starting with the prefix */
  readonly popularTerms: string[] = [];

  constructor(readonly store: Store) {}

  addApp(storeId: string, title: string, extra: Partial<StoreAppDetails> = {}): void {
    this.catalog.set(storeId, {
      storeId,
      title,
      developer: `${title} Inc`,
      iconUrl: `https://img.example/${storeId}=w512`,
      description: `${title} helps you build habits with a habit tracker and daily planner.`,
      subtitle: null,
      screenshots: [`https://img.example/${storeId}/1=w300`],
      version: '1.0.0',
      rating: 4.5,
      ratingCount: 1000,
      price: 0,
      genre: 'Productivity',
      ...extra,
    });
  }

  async search(term: string, _locale: Locale, num: number): Promise<StoreAppSummary[]> {
    this.calls++;
    return (this.searchResults.get(term) ?? []).slice(0, num).map((id) => {
      const a = this.catalog.get(id)!;
      return { storeId: a.storeId, title: a.title, developer: a.developer, iconUrl: a.iconUrl, rating: a.rating, ratingCount: a.ratingCount };
    });
  }

  async app(storeId: string): Promise<StoreAppDetails> {
    this.calls++;
    const a = this.catalog.get(storeId);
    if (!a) throw new AppNotFoundError(this.store, storeId);
    return structuredClone(a);
  }

  async suggest(prefix: string): Promise<string[]> {
    this.calls++;
    return this.popularTerms.filter((t) => t.startsWith(prefix)).slice(0, 10);
  }
}
