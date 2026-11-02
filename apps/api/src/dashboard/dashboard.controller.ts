import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { asc, count, desc, eq, gte, inArray } from 'drizzle-orm';
import { DbService } from '../db/db.service';
import { appChanges, apps, keywords, rankSnapshots, trackedKeywords } from '../db/schema';
import { InsightsService, rankDelta } from '../insights/insights.service';
import { JobsService } from '../jobs/jobs.service';

const DAY = 24 * 3600 * 1000;

@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dbs: DbService,
    private readonly insights: InsightsService,
    private readonly jobs: JobsService,
  ) {}

  @Get()
  async overview() {
    const db = this.dbs.db;
    const own = await db
      .select({ id: apps.id, name: apps.name, iconUrl: apps.iconUrl, store: apps.store, country: apps.country })
      .from(apps)
      .where(eq(apps.isOwn, true))
      .orderBy(asc(apps.name));
    const ownIds = own.map((a) => a.id);

    const [current, weekAgo, visibility, visHistory, changes, queues, totals, compCounts] = await Promise.all([
      this.insights.latestRanks(ownIds),
      this.insights.latestRanks(ownIds, new Date(Date.now() - 7 * DAY)),
      this.insights.currentVisibility(ownIds),
      this.insights.visibilityHistory(ownIds, 30),
      db
        .select({ change: appChanges, app: { id: apps.id, name: apps.name, iconUrl: apps.iconUrl, isOwn: apps.isOwn } })
        .from(appChanges)
        .innerJoin(apps, eq(apps.id, appChanges.appId))
        .where(gte(appChanges.detectedAt, new Date(Date.now() - 14 * DAY)))
        .orderBy(desc(appChanges.detectedAt))
        .limit(25),
      this.jobs.stats(),
      Promise.all([
        db.select({ n: count() }).from(apps),
        db.select({ n: count() }).from(trackedKeywords),
        db.select({ n: count() }).from(rankSnapshots),
      ]),
      ownIds.length
        ? db.select({ id: apps.competitorOfId, n: count() }).from(apps).where(inArray(apps.competitorOfId, ownIds)).groupBy(apps.competitorOfId)
        : Promise.resolve([] as { id: string | null; n: number }[]),
    ]);

    const keywordIds = [...new Set(current.map((r) => r.keywordId))];
    const terms = keywordIds.length
      ? await db.select({ id: keywords.id, term: keywords.term }).from(keywords).where(inArray(keywords.id, keywordIds))
      : [];
    const termOf = new Map(terms.map((k) => [k.id, k.term]));
    const prevOf = new Map(weekAgo.map((r) => [`${r.appId}:${r.keywordId}`, r]));
    const appOf = new Map(own.map((a) => [a.id, a]));
    const compOf = new Map(compCounts.map((c) => [c.id, c.n]));

    const movers = current
      .map((c) => {
        const p = prevOf.get(`${c.appId}:${c.keywordId}`);
        const d = p && p.checkedAt < c.checkedAt ? rankDelta(p.rank, c.rank) : null;
        if (!d || d.movement === 'same') return null;
        return { appId: c.appId, appName: appOf.get(c.appId)?.name ?? '', keywordId: c.keywordId, term: termOf.get(c.keywordId) ?? '', rank: c.rank, ...d };
      })
      .filter((m): m is NonNullable<typeof m> => !!m)
      // Entering/leaving the results counts as a big move.
      .sort((a, b) => Math.abs(b.delta ?? 50) - Math.abs(a.delta ?? 50))
      .slice(0, 12);

    return {
      totals: { apps: totals[0][0].n, trackedKeywords: totals[1][0].n, rankObservations: totals[2][0].n },
      ownApps: own.map((a) => {
        const ranks = current.filter((r) => r.appId === a.id);
        return {
          ...a,
          competitorCount: compOf.get(a.id) ?? 0,
          keywords: ranks.length,
          top3: ranks.filter((r) => r.rank != null && r.rank <= 3).length,
          top10: ranks.filter((r) => r.rank != null && r.rank <= 10).length,
          ranked: ranks.filter((r) => r.rank != null).length,
          visibility: visibility.get(a.id) ?? 0,
          visibilityTrend: visHistory[a.id] ?? [],
        };
      }),
      movers,
      recentChanges: changes.map((c) => ({ ...c.change, app: c.app })),
      queues,
    };
  }
}
