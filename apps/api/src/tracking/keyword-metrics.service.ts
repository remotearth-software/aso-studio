import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { EntityGoneError } from '../common/errors';
import { AppConfig } from '../config/app-config.service';
import { DbService } from '../db/db.service';
import { keywordMetrics, keywords, Store } from '../db/schema';
import { CompetingApp, computeDifficulty } from '../scoring/difficulty';
import { normalizeTerm, popularityFromProbes, PrefixProbe, prefixesToProbe } from '../scoring/popularity';
import { StoresService } from '../stores/stores.service';
import { Locale } from '../stores/store.types';

export interface KeywordMetrics {
  popularity: number;
  difficulty: number;
  resultCount: number;
  details: Record<string, unknown>;
}

@Injectable()
export class KeywordMetricsService {
  constructor(
    private readonly stores: StoresService,
    private readonly dbs: DbService,
    private readonly config: AppConfig,
  ) {}

  locale(country: string): Locale {
    return { country, lang: this.config.get('DEFAULT_LANGUAGE') };
  }

  async compute(store: Store, term: string, country: string): Promise<KeywordMetrics> {
    const t = normalizeTerm(term);
    const locale = this.locale(country);

    // Popularity: probe prefixes shortest-first and stop as soon as the term is suggested.
    const probes: PrefixProbe[] = [];
    for (const prefix of prefixesToProbe(t)) {
      const suggestions = await this.stores.suggest(store, prefix, locale);
      probes.push({ prefix, suggestions });
      if (suggestions.map(normalizeTerm).includes(t)) break;
    }
    const pop = popularityFromProbes(t, probes);

    // Difficulty: strength of the current top 10. Reuses the cached rank search.
    const depth = Math.min(this.config.get('RANK_SEARCH_DEPTH'), this.stores.maxDepth(store));
    const results = await this.stores.search(store, t, locale, depth);
    const top = results.slice(0, 10);

    let competing: CompetingApp[] = top;
    if (store === 'ANDROID') {
      // Play search results don't include rating counts, so load the top 10 listings (cached for 12h).
      competing = [];
      for (const r of top) {
        try {
          const d = await this.stores.app(store, r.storeId, locale);
          competing.push({ title: d.title, rating: d.rating, ratingCount: d.ratingCount });
        } catch {
          competing.push({ title: r.title, rating: r.rating, ratingCount: null });
        }
      }
    }
    const diff = computeDifficulty(t, competing);

    return {
      popularity: pop.score,
      difficulty: diff.score,
      resultCount: results.length,
      details: {
        popularity: {
          foundAtPrefix: pop.foundAtPrefix,
          position: pop.position,
          partOfLonger: pop.appearsAsPartOfLongerTerms,
          probes: probes.length,
        },
        difficulty: { avgRatingCount: diff.avgRatingCount, titleMatchRate: diff.titleMatchRate, strengths: diff.strengths },
        top10: top.map((r) => ({ storeId: r.storeId, title: r.title, iconUrl: r.iconUrl ?? null })),
      },
    };
  }

  async refresh(keywordId: string): Promise<void> {
    const [kw] = await this.dbs.db.select().from(keywords).where(eq(keywords.id, keywordId));
    if (!kw) throw new EntityGoneError('Keyword', keywordId);
    const m = await this.compute(kw.store, kw.term, kw.country);
    await this.dbs.db.insert(keywordMetrics).values({ keywordId, ...m });
  }
}
