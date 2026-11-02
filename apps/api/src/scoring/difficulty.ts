import { clamp, normalizeTerm } from './popularity';

export interface CompetingApp {
  title: string;
  rating?: number | null;
  ratingCount?: number | null;
}

export interface DifficultyResult {
  score: number;
  /** Per-result strength (0-1) of the apps that were scored, top first. */
  strengths: number[];
  avgRatingCount: number;
  titleMatchRate: number;
}

/** Fraction of the term's words that appear in the title (0-1). */
export function titleMatch(term: string, title: string): number {
  const words = normalizeTerm(term).split(' ').filter(Boolean);
  if (!words.length) return 0;
  const t = normalizeTerm(title);
  return words.filter((w) => t.includes(w)).length / words.length;
}

/**
 * Keyword difficulty (0-100): how hard it is to break into the top 10 for this term.
 *
 * Each of the current top 10 apps gets a strength score from:
 *  - 55% social proof: rating count on a log scale (1M+ ratings = max)
 *  - 15% rating quality
 *  - 30% relevance: whether the term is in its title (the strongest ranking signal on both stores)
 * Higher positions weigh more. A thin results page (fewer than 10 apps) lowers difficulty.
 */
export function computeDifficulty(term: string, top: CompetingApp[]): DifficultyResult {
  const apps = top.slice(0, 10);
  if (!apps.length) return { score: 0, strengths: [], avgRatingCount: 0, titleMatchRate: 0 };

  const strengths = apps.map((a) => {
    const social = Math.min(1, Math.log10((a.ratingCount ?? 0) + 1) / 6);
    const quality = (a.rating ?? 0) / 5;
    const relevance = titleMatch(term, a.title);
    return 0.55 * social + 0.15 * quality + 0.3 * relevance;
  });

  let weighted = 0;
  let weights = 0;
  strengths.forEach((s, i) => {
    const w = 1 / (1 + i * 0.15);
    weighted += s * w;
    weights += w;
  });

  const thinness = Math.sqrt(apps.length / 10);
  const score = clamp(Math.round((weighted / weights) * 100 * thinness), 0, 100);

  return {
    score,
    strengths: strengths.map((s) => Math.round(s * 1000) / 1000),
    avgRatingCount: Math.round(apps.reduce((sum, a) => sum + (a.ratingCount ?? 0), 0) / apps.length),
    titleMatchRate: Math.round((apps.filter((a) => titleMatch(term, a.title) === 1).length / apps.length) * 100) / 100,
  };
}

/**
 * Opportunity (0-100): decent popularity with beatable competition.
 * Used to sort keyword suggestions so the best bets surface first.
 */
export function opportunity(popularity: number, difficulty: number): number {
  return clamp(Math.round(popularity * (1 - difficulty / 130)), 0, 100);
}
