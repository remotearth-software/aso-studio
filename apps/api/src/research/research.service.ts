import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { AppConfig } from '../config/app-config.service';
import { DbService } from '../db/db.service';
import { apps, appSnapshots, keywords, Store, trackedKeywords } from '../db/schema';
import { InsightsService } from '../insights/insights.service';
import { JobsService } from '../jobs/jobs.service';
import { opportunity } from '../scoring/difficulty';
import { extractKeywords } from '../scoring/keyword-extract';
import { normalizeTerm } from '../scoring/popularity';
import { StoresService } from '../stores/stores.service';
import { snapshotToListing } from '../tracking/snapshot.service';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz'.split('');

@Injectable()
export class ResearchService {
  constructor(
    private readonly stores: StoresService,
    private readonly dbs: DbService,
    private readonly insights: InsightsService,
    private readonly jobs: JobsService,
    private readonly config: AppConfig,
  ) {}

  private get db() {
    return this.dbs.db;
  }

  /** Autocomplete-driven keyword ideas. Suggestion order reflects search frequency, so position is kept as a signal. */
  async suggestions(store: Store, seed: string, country?: string, deep = false) {
    const c = country ?? this.config.get('DEFAULT_COUNTRY');
    const locale = { country: c, lang: this.config.get('DEFAULT_LANGUAGE') };
    const s = normalizeTerm(seed);
    const queries = [s, ...(deep ? ALPHABET.map((ch) => `${s} ${ch}`) : [])];

    const found = new Map<string, { term: string; source: string; position: number }>();
    try {
      for (const q of queries) {
        const list = await this.stores.suggest(store, q, locale);
        list.forEach((term, position) => {
          const t = normalizeTerm(term);
          if (t && !found.has(t)) found.set(t, { term: t, source: q, position });
        });
      }
    } catch (err) {
      if (!found.size) throw new BadRequestException(`Suggestion lookup failed: ${(err as Error).message}`);
    }
    if (!found.has(s)) found.set(s, { term: s, source: 'seed', position: -1 });
    return this.withMetrics(store, c, [...found.values()]);
  }

  /** Queues popularity/difficulty analysis; results appear on the research page as jobs complete. */
  async analyze(store: Store, terms: string[], country?: string) {
    const c = country ?? this.config.get('DEFAULT_COUNTRY');
    const unique = [...new Set(terms.map(normalizeTerm).filter(Boolean))];
    if (!unique.length) throw new BadRequestException('No keywords given');
    await this.db
      .insert(keywords)
      .values(unique.map((term) => ({ term, store, country: c })))
      .onConflictDoNothing();
    const rows = await this.db
      .select({ id: keywords.id })
      .from(keywords)
      .where(and(eq(keywords.store, store), eq(keywords.country, c), inArray(keywords.term, unique)));

    const existing = await this.insights.latestMetrics(rows.map((k) => k.id));
    const ttl = this.config.get('KEYWORD_METRICS_TTL_DAYS') * 24 * 3600 * 1000;
    const due = rows.filter((k) => {
      const m = existing.get(k.id);
      return !m || Date.now() - m.capturedAt.getTime() > ttl;
    });
    await this.jobs.analyzeKeywords(due.map((k) => k.id));
    return { queued: due.length, alreadyFresh: rows.length - due.length };
  }

  async metrics(store: Store, terms: string[], country?: string) {
    const c = country ?? this.config.get('DEFAULT_COUNTRY');
    return this.withMetrics(store, c, [...new Set(terms.map(normalizeTerm))].map((term) => ({ term })));
  }

  /** Phrases an own app's competitors build their listings around, with gap analysis against the own listing. */
  async competitorKeywords(appId: string) {
    const app = await this.db.query.apps.findFirst({
      where: eq(apps.id, appId),
      with: { competitors: { columns: { id: true } } },
    });
    if (!app) throw new NotFoundException('App not found');
    if (!app.competitors.length) return { competitors: 0, keywords: [] };

    const latestOf = async (id: string) =>
      (await this.db.select().from(appSnapshots).where(eq(appSnapshots.appId, id)).orderBy(desc(appSnapshots.capturedAt)).limit(1))[0];

    const snapshots = await Promise.all(app.competitors.map((c) => latestOf(c.id)));
    const listings = snapshots.filter((s): s is NonNullable<typeof s> => !!s).map((s) => ({ appId: s.appId, ...snapshotToListing(s) }));

    const own = await latestOf(appId);
    const ownText = own ? normalizeTerm(`${own.title} ${own.subtitle ?? ''} ${own.description}`) : '';
    const tracked = await this.db
      .select({ term: keywords.term })
      .from(trackedKeywords)
      .innerJoin(keywords, eq(keywords.id, trackedKeywords.keywordId))
      .where(eq(trackedKeywords.appId, appId));
    const trackedTerms = new Set(tracked.map((t) => t.term));

    const extracted = extractKeywords(listings, 150);
    const withMetrics = await this.withMetrics(app.store, app.country, extracted.map((e) => ({ term: e.term })));
    const metricsByTerm = new Map(withMetrics.map((m) => [m.term, m]));

    return {
      competitors: listings.length,
      keywords: extracted.map((e) => ({
        ...metricsByTerm.get(e.term),
        ...e,
        inOwnListing: ownText.includes(e.term),
        tracked: trackedTerms.has(e.term),
      })),
    };
  }

  private async withMetrics<T extends { term: string }>(store: Store, country: string, items: T[]) {
    const terms = items.map((i) => i.term);
    const rows = terms.length
      ? await this.db
          .select({ id: keywords.id, term: keywords.term })
          .from(keywords)
          .where(and(eq(keywords.store, store), eq(keywords.country, country), inArray(keywords.term, terms)))
      : [];
    const idByTerm = new Map(rows.map((k) => [k.term, k.id]));
    const metrics = await this.insights.latestMetrics(rows.map((k) => k.id));
    return items.map((i) => {
      const id = idByTerm.get(i.term);
      const m = id ? metrics.get(id) : undefined;
      return {
        ...i,
        keywordId: id ?? null,
        popularity: m?.popularity ?? null,
        difficulty: m?.difficulty ?? null,
        opportunity: m ? opportunity(m.popularity, m.difficulty) : null,
        resultCount: m?.resultCount ?? null,
        metricsAt: m?.capturedAt ?? null,
      };
    });
  }
}
