import { htmlToText } from './html-text';
import { importEsm } from './http';
import { AppNotFoundError, Locale, StoreAdapter, StoreAppDetails, StoreAppSummary, StoreHttpError } from './store.types';

/** Minimal typing of the google-play-scraper surface we use. */
interface GPlay {
  search(opts: { term: string; num?: number; country?: string; lang?: string; fullDetail?: boolean }): Promise<any[]>;
  app(opts: { appId: string; country?: string; lang?: string }): Promise<any>;
  suggest(opts: { term: string; country?: string; lang?: string }): Promise<string[]>;
}

let gplayPromise: Promise<GPlay> | undefined;
function loadGPlay(): Promise<GPlay> {
  gplayPromise ??= importEsm<{ default: GPlay }>('google-play-scraper').then((m) => m.default ?? (m as unknown as GPlay));
  return gplayPromise;
}

function wrapError(err: unknown, appId?: string): never {
  const e = err as { status?: number; response?: { statusCode?: number }; message?: string };
  const status = e.status ?? e.response?.statusCode;
  if (appId && status === 404) throw new AppNotFoundError('ANDROID' as const, appId);
  throw new StoreHttpError(e.message ?? 'Google Play request failed', status);
}

export class PlayStoreAdapter implements StoreAdapter {
  readonly store = 'ANDROID' as const;
  readonly maxSearchDepth = 250;

  async search(term: string, locale: Locale, num: number): Promise<StoreAppSummary[]> {
    const gplay = await loadGPlay();
    try {
      const results = await gplay.search({
        term,
        num: Math.min(num, this.maxSearchDepth),
        country: locale.country,
        lang: locale.lang,
      });
      return results.map((r) => ({
        storeId: r.appId,
        title: r.title,
        developer: r.developer ?? null,
        iconUrl: r.icon ?? null,
        rating: typeof r.score === 'number' ? r.score : null,
        ratingCount: null, // not exposed in search results
        price: typeof r.price === 'number' ? r.price : r.free ? 0 : null,
      }));
    } catch (err) {
      wrapError(err);
    }
  }

  async app(storeId: string, locale: Locale): Promise<StoreAppDetails> {
    const gplay = await loadGPlay();
    try {
      const a = await gplay.app({ appId: storeId, country: locale.country, lang: locale.lang });
      return {
        storeId: a.appId,
        title: a.title,
        // Play sends the short description and release notes as HTML (entities, <br>).
        subtitle: a.summary ? htmlToText(a.summary) : null,
        description: a.description ?? '',
        developer: a.developer ?? null,
        iconUrl: a.icon ?? null,
        screenshots: Array.isArray(a.screenshots) ? a.screenshots : [],
        version: a.version && a.version !== 'VARY' ? a.version : null,
        rating: typeof a.score === 'number' ? a.score : null,
        ratingCount: typeof a.ratings === 'number' ? a.ratings : null,
        installs: a.installs ?? null,
        minInstalls: typeof a.minInstalls === 'number' ? a.minInstalls : null,
        price: typeof a.price === 'number' ? a.price : null,
        genre: a.genre ?? null,
        releaseNotes: a.recentChanges ? htmlToText(a.recentChanges) : null,
        storeUpdatedAt: a.updated ? new Date(a.updated) : null,
        url: a.url ?? null,
      };
    } catch (err) {
      wrapError(err, storeId);
    }
  }

  async suggest(term: string, locale: Locale): Promise<string[]> {
    const gplay = await loadGPlay();
    try {
      return await gplay.suggest({ term, country: locale.country, lang: locale.lang });
    } catch (err) {
      // The scraper crashes on `null.map` when Play has nothing to suggest, which is a valid empty answer.
      // Match narrowly: any other parse failure means the page changed and must reach the health log.
      if (err instanceof TypeError && err.message.includes("of null (reading 'map')")) return [];
      wrapError(err);
    }
  }
}
