/**
 * Keyword popularity estimate (0-100) from store autocomplete.
 *
 * Neither store publishes search volume to developers. Both stores, however, rank autocomplete
 * suggestions by how often people search. A term that the store suggests after only a couple of
 * typed letters is searched far more than one that only appears once you type it out in full.
 * We probe progressively longer prefixes of the term and record the shortest prefix (and the
 * position) at which the store suggests it.
 *
 * This is a relative signal. It is good for comparing keywords against each other,
 * not for predicting absolute downloads.
 */

export const normalizeTerm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Prefix lengths to probe, shortest first. Capped so long phrases cost at most ~10 requests. */
export function prefixesToProbe(term: string): string[] {
  const t = normalizeTerm(term);
  const lengths = [1, 2, 3, 4, 5, 6, 8, 10, 13, 16, 20].filter((l) => l < t.length);
  lengths.push(t.length);
  return [...new Set(lengths)].map((l) => t.slice(0, l)).filter((p) => p.trim().length > 0);
}

export interface PrefixProbe {
  prefix: string;
  suggestions: string[];
}

export interface PopularityResult {
  score: number;
  /** Length of the shortest prefix at which the term was suggested, or null if never. */
  foundAtPrefix: number | null;
  /** 0-based position in that suggestion list. */
  position: number | null;
  /** True when the term itself was never suggested but longer phrases containing it were. */
  appearsAsPartOfLongerTerms: boolean;
}

export function popularityFromProbes(term: string, probes: PrefixProbe[]): PopularityResult {
  const t = normalizeTerm(term);
  const len = t.length;

  for (const probe of [...probes].sort((a, b) => a.prefix.length - b.prefix.length)) {
    const idx = probe.suggestions.map(normalizeTerm).indexOf(t);
    if (idx >= 0) {
      const l = probe.prefix.length;
      // Found after 1 char -> 100; found only when fully typed -> ~25.
      const prefixFactor = len <= 1 ? 1 : 1 - (l - 1) / (len - 1);
      const base = 25 + 75 * prefixFactor;
      const positionFactor = 1 - Math.min(idx, 9) * 0.035;
      return {
        score: clamp(Math.round(base * positionFactor), 5, 100),
        foundAtPrefix: l,
        position: idx,
        appearsAsPartOfLongerTerms: false,
      };
    }
  }

  const appearsInLonger = probes.some((p) => p.suggestions.some((s) => normalizeTerm(s).includes(t)));
  return {
    score: appearsInLonger ? 15 : 5,
    foundAtPrefix: null,
    position: null,
    appearsAsPartOfLongerTerms: appearsInLonger,
  };
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
