import { Injectable } from '@nestjs/common';
import { and, asc, eq, gte, inArray, isNotNull, min, sql } from 'drizzle-orm';
import { DbService } from '../db/db.service';
import { keywords, rankSnapshots, trackedKeywords } from '../db/schema';
import { opportunity } from '../scoring/difficulty';
import { visibilityScore } from '../scoring/visibility';

export interface RankRow {
  appId: string;
  keywordId: string;
  rank: number | null;
  depth: number;
  checkedAt: Date;
}

export interface MetricRow {
  keywordId: string;
  popularity: number;
  difficulty: number;
  resultCount: number;
  capturedAt: Date;
  details: Record<string, unknown>;
}

const DAY = 24 * 3600 * 1000;

export type Movement = 'up' | 'down' | 'same' | 'new' | 'lost';

/** Change between two ranks. delta is positive when the app moved up. */
export function rankDelta(prev: number | null, cur: number | null): { delta: number | null; movement: Movement } | null {
  if (prev == null && cur == null) return null;
  if (prev == null) return { delta: null, movement: 'new' };
  if (cur == null) return { delta: null, movement: 'lost' };
  const delta = prev - cur;
  return { delta, movement: delta > 0 ? 'up' : delta < 0 ? 'down' : 'same' };
}

const idList = (ids: string[]) => sql.join(ids.map((id) => sql`${id}`), sql`, `);

/** Read-side queries shared by the dashboard, app and keyword endpoints. */
@Injectable()
export class InsightsService {
  constructor(private readonly dbs: DbService) {}

  /** Latest rank per (app, keyword), optionally as of a point in time. */
  async latestRanks(appIds: string[], asOf?: Date): Promise<RankRow[]> {
    if (!appIds.length) return [];
    const { rows } = await this.dbs.db.execute<{ app_id: string; keyword_id: string; rank: number | null; depth: number; checked_at: string }>(sql`
      SELECT DISTINCT ON (app_id, keyword_id) app_id, keyword_id, rank, depth, checked_at
      FROM rank_snapshots
      WHERE app_id IN (${idList(appIds)})
      ${asOf ? sql`AND checked_at <= ${asOf.toISOString()}` : sql``}
      ORDER BY app_id, keyword_id, checked_at DESC`);
    return rows.map((r) => ({ appId: r.app_id, keywordId: r.keyword_id, rank: r.rank, depth: r.depth, checkedAt: new Date(r.checked_at) }));
  }

  async latestMetrics(keywordIds: string[]): Promise<Map<string, MetricRow>> {
    if (!keywordIds.length) return new Map();
    const { rows } = await this.dbs.db.execute<{
      keyword_id: string;
      popularity: number;
      difficulty: number;
      result_count: number;
      captured_at: string;
      details: Record<string, unknown>;
    }>(sql`
      SELECT DISTINCT ON (keyword_id) keyword_id, popularity, difficulty, result_count, captured_at, details
      FROM keyword_metrics
      WHERE keyword_id IN (${idList(keywordIds)})
      ORDER BY keyword_id, captured_at DESC`);
    return new Map(
      rows.map((r) => [
        r.keyword_id,
        {
          keywordId: r.keyword_id,
          popularity: r.popularity,
          difficulty: r.difficulty,
          resultCount: r.result_count,
          capturedAt: new Date(r.captured_at),
          details: r.details,
        },
      ]),
    );
  }

  /** Full keyword table for one app: current rank, change vs ~7 days ago, best rank, metrics and a 30-day sparkline. */
  async keywordTable(appId: string) {
    const db = this.dbs.db;
    const tracked = await db
      .select({ keyword: keywords })
      .from(trackedKeywords)
      .innerJoin(keywords, eq(keywords.id, trackedKeywords.keywordId))
      .where(eq(trackedKeywords.appId, appId))
      .orderBy(asc(trackedKeywords.createdAt));
    const keywordIds = tracked.map((t) => t.keyword.id);
    const since = new Date(Date.now() - 30 * DAY);

    const [current, weekAgo, metrics, history, best] = await Promise.all([
      this.latestRanks([appId]),
      this.latestRanks([appId], new Date(Date.now() - 7 * DAY)),
      this.latestMetrics(keywordIds),
      db
        .select({ keywordId: rankSnapshots.keywordId, rank: rankSnapshots.rank, checkedAt: rankSnapshots.checkedAt })
        .from(rankSnapshots)
        .where(and(eq(rankSnapshots.appId, appId), gte(rankSnapshots.checkedAt, since)))
        .orderBy(asc(rankSnapshots.checkedAt)),
      db
        .select({ keywordId: rankSnapshots.keywordId, best: min(rankSnapshots.rank) })
        .from(rankSnapshots)
        .where(and(eq(rankSnapshots.appId, appId), isNotNull(rankSnapshots.rank)))
        .groupBy(rankSnapshots.keywordId),
    ]);

    const cur = new Map(current.map((r) => [r.keywordId, r]));
    const prev = new Map(weekAgo.map((r) => [r.keywordId, r]));
    const bestMap = new Map(best.map((b) => [b.keywordId, b.best]));
    const spark = new Map<string, (number | null)[]>();
    for (const h of history) {
      const arr = spark.get(h.keywordId) ?? [];
      arr.push(h.rank);
      spark.set(h.keywordId, arr);
    }

    return tracked.map(({ keyword: k }) => {
      const c = cur.get(k.id);
      const p = prev.get(k.id);
      const m = metrics.get(k.id);
      const d = c && p && p.checkedAt < c.checkedAt ? rankDelta(p.rank, c.rank) : null;
      return {
        keywordId: k.id,
        term: k.term,
        country: k.country,
        store: k.store,
        rank: c?.rank ?? null,
        depth: c?.depth ?? null,
        checkedAt: c?.checkedAt ?? null,
        change: d?.delta ?? null,
        movement: d?.movement ?? null,
        bestRank: bestMap.get(k.id) ?? null,
        popularity: m?.popularity ?? null,
        difficulty: m?.difficulty ?? null,
        opportunity: m ? opportunity(m.popularity, m.difficulty) : null,
        metricsAt: m?.capturedAt ?? null,
        sparkline: spark.get(k.id) ?? [],
      };
    });
  }

  /** Visibility score per day for the given apps over the last `days` days. */
  async visibilityHistory(appIds: string[], days = 90): Promise<Record<string, { date: string; score: number }[]>> {
    const result: Record<string, { date: string; score: number }[]> = {};
    if (!appIds.length) return result;
    const since = new Date(Date.now() - days * DAY);
    const rows = await this.dbs.db
      .select({ appId: rankSnapshots.appId, keywordId: rankSnapshots.keywordId, rank: rankSnapshots.rank, checkedAt: rankSnapshots.checkedAt })
      .from(rankSnapshots)
      .where(and(inArray(rankSnapshots.appId, appIds), gte(rankSnapshots.checkedAt, since)))
      .orderBy(asc(rankSnapshots.checkedAt));
    const metrics = await this.latestMetrics([...new Set(rows.map((r) => r.keywordId))]);
    const tz = process.env.TZ || 'UTC';
    const dayOf = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);

    for (const appId of appIds) {
      const byDay = new Map<string, Map<string, number | null>>();
      for (const r of rows) {
        if (r.appId !== appId) continue;
        const d = dayOf(r.checkedAt);
        if (!byDay.has(d)) byDay.set(d, new Map());
        byDay.get(d)!.set(r.keywordId, r.rank);
      }
      // Carry ranks forward so a day with a partial refresh isn't scored as a drop.
      const carried = new Map<string, number | null>();
      result[appId] = [...byDay.keys()].sort().map((date) => {
        for (const [k, v] of byDay.get(date)!) carried.set(k, v);
        const positions = [...carried.entries()].map(([k, rank]) => ({ rank, popularity: metrics.get(k)?.popularity ?? 20 }));
        return { date, score: visibilityScore(positions) };
      });
    }
    return result;
  }

  async currentVisibility(appIds: string[]): Promise<Map<string, number>> {
    const ranks = await this.latestRanks(appIds);
    const metrics = await this.latestMetrics([...new Set(ranks.map((r) => r.keywordId))]);
    const out = new Map<string, number>();
    for (const id of appIds) {
      const positions = ranks
        .filter((r) => r.appId === id)
        .map((r) => ({ rank: r.rank, popularity: metrics.get(r.keywordId)?.popularity ?? 20 }));
      out.set(id, visibilityScore(positions));
    }
    return out;
  }
}
