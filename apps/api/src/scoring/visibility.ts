/**
 * Approximate share of taps by search position. Derived from published App Store / Play
 * search click-through studies; only the shape matters because the score is normalised.
 */
export function positionCtr(rank: number | null | undefined): number {
  if (!rank || rank < 1) return 0;
  const head = [0.3, 0.17, 0.11, 0.08, 0.06];
  if (rank <= head.length) return head[rank - 1];
  if (rank > 100) return 0;
  return 0.3 / Math.pow(rank, 1.3);
}

export interface KeywordPosition {
  popularity: number;
  rank: number | null;
}

/**
 * Visibility score (0-100): the share of the traffic you could get from your tracked keywords
 * if you ranked #1 for all of them, weighted by each keyword's popularity.
 */
export function visibilityScore(positions: KeywordPosition[]): number {
  const max = positions.reduce((s, p) => s + p.popularity * positionCtr(1), 0);
  if (max === 0) return 0;
  const actual = positions.reduce((s, p) => s + p.popularity * positionCtr(p.rank), 0);
  return Math.round((actual / max) * 1000) / 10;
}

/** Finds the 1-based position of an app in search results, or null if absent. */
export function findRank(
  results: { storeId: string; bundleId?: string | null }[],
  app: { storeId: string; bundleId?: string | null },
): number | null {
  const idx = results.findIndex(
    (r) => r.storeId === app.storeId || (!!app.bundleId && !!r.bundleId && r.bundleId === app.bundleId),
  );
  return idx >= 0 ? idx + 1 : null;
}
