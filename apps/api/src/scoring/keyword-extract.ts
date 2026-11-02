const STOPWORDS = new Set(
  `a about above after again against all am an and any app apps are as at be because been before being below
between both but by can could did do does doing down during each easy few for from further get had has have
having he her here hers herself him himself his how i if in into is it its itself just let lets like make me
more most my myself new no nor not now of off on once only or other our ours ourselves out over own same she
should so some such than that the their theirs them themselves then there these they this those through to
too under until up use using very via was we were what when where which while who whom why will with without
would you your yours yourself yourselves free best top one also all-in-one etc get's it's you'll you're we're
www com http https download now today`
    .split(/\s+/)
    .filter(Boolean),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^['-]+|['-]+$/g, ''))
    .filter((w) => w.length > 1 && !/^\d+$/.test(w));
}

/** Contiguous n-grams that neither start nor end with a stopword. */
export function ngrams(tokens: string[], n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i + n <= tokens.length; i++) {
    const gram = tokens.slice(i, i + n);
    if (STOPWORDS.has(gram[0]) || STOPWORDS.has(gram[n - 1])) continue;
    out.push(gram.join(' '));
  }
  return out;
}

export interface ListingText {
  appId: string;
  title: string;
  subtitle?: string | null;
  description?: string | null;
}

export interface ExtractedKeyword {
  term: string;
  /** Weighted frequency: title x5, subtitle x3, description x1 (capped per app). */
  score: number;
  /** Number of distinct apps whose listing contains the term. */
  appCount: number;
  inTitles: number;
}

/**
 * Finds the phrases competitors build their listings around. Terms used by several
 * competitors, and especially in titles, are the ones the market has validated.
 */
export function extractKeywords(listings: ListingText[], limit = 100): ExtractedKeyword[] {
  const brands = new Set(listings.map((l) => brandWord(l.title)).filter((b): b is string => !!b));
  const stats = new Map<string, { score: number; apps: Set<string>; titles: number }>();

  for (const l of listings) {
    const fields: [string | null | undefined, number][] = [
      [l.title, 5],
      [l.subtitle, 3],
      [l.description, 1],
    ];
    const perApp = new Map<string, number>();
    let inTitle = new Set<string>();

    for (const [text, weight] of fields) {
      if (!text) continue;
      const tokens = tokenize(text);
      for (const n of [1, 2, 3]) {
        for (const gram of ngrams(tokens, n)) {
          // Longer phrases are rarer and more specific, so they get a small boost.
          perApp.set(gram, (perApp.get(gram) ?? 0) + weight * (1 + (n - 1) * 0.5));
          if (weight === 5) inTitle.add(gram);
        }
      }
    }

    for (const [gram, s] of perApp) {
      const entry = stats.get(gram) ?? { score: 0, apps: new Set(), titles: 0 };
      entry.score += Math.min(s, 20); // one keyword-stuffed description shouldn't dominate
      entry.apps.add(l.appId);
      if (inTitle.has(gram)) entry.titles++;
      stats.set(gram, entry);
    }
    inTitle = new Set();
  }

  const minApps = listings.length >= 3 ? 2 : 1;
  return [...stats.entries()]
    .filter(([, s]) => s.apps.size >= minApps)
    // Competitor brand names aren't keywords you can win.
    .filter(([term]) => !term.split(' ').some((w) => brands.has(w)))
    .map(([term, s]) => ({
      term,
      score: Math.round(s.score * 10) / 10,
      appCount: s.apps.size,
      inTitles: s.titles,
    }))
    .sort((a, b) => b.appCount - a.appCount || b.score - a.score)
    .slice(0, limit);
}

/** The brand part of a title like "Moonbeam: Bedtime Stories" or "Snoozy - Story Reader". */
export function brandWord(title: string): string | null {
  const m = title.match(/^([^:\-–—|]+)\s*[:\-–—|]/);
  const head = tokenize(m ? m[1] : title);
  // Only treat a single distinctive word as a brand; generic first words ("bedtime") stay.
  return m && head.length === 1 && !STOPWORDS.has(head[0]) ? head[0] : null;
}
