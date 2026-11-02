import { computeDifficulty, opportunity, titleMatch } from './difficulty';
import { extractKeywords, ngrams, tokenize } from './keyword-extract';
import { diffListings, ListingFields, listingHash, normalizeImageUrl } from './listing-diff';
import { popularityFromProbes, prefixesToProbe } from './popularity';
import { findRank, positionCtr, visibilityScore } from './visibility';

describe('popularity', () => {
  it('probes increasing prefixes and always ends with the full term', () => {
    const p = prefixesToProbe('habit tracker');
    expect(p[0]).toBe('h');
    expect(p[p.length - 1]).toBe('habit tracker');
    expect(new Set(p).size).toBe(p.length);
  });

  it('scores terms suggested early much higher than terms only suggested in full', () => {
    const early = popularityFromProbes('habit tracker', [
      { prefix: 'h', suggestions: ['hulu'] },
      { prefix: 'ha', suggestions: ['habit tracker', 'happn'] },
    ]);
    const late = popularityFromProbes('habit tracker for adhd', [
      { prefix: 'habit tracker for adhd', suggestions: ['habit tracker for adhd'] },
    ]);
    expect(early.score).toBeGreaterThan(85);
    expect(early.foundAtPrefix).toBe(2);
    expect(late.score).toBeLessThan(30);
    expect(early.score).toBeGreaterThan(late.score);
  });

  it('penalises lower suggestion positions', () => {
    const top = popularityFromProbes('notes', [{ prefix: 'no', suggestions: ['notes', 'a', 'b'] }]);
    const lower = popularityFromProbes('notes', [{ prefix: 'no', suggestions: ['a', 'b', 'c', 'd', 'e', 'notes'] }]);
    expect(top.score).toBeGreaterThan(lower.score);
  });

  it('gives a floor score when never suggested', () => {
    expect(popularityFromProbes('zzqx app', [{ prefix: 'zzqx app', suggestions: [] }]).score).toBe(5);
    expect(popularityFromProbes('budget', [{ prefix: 'budget', suggestions: ['budget planner'] }]).score).toBe(15);
  });
});

describe('difficulty', () => {
  it('matches title words', () => {
    expect(titleMatch('habit tracker', 'Habit Tracker - Daily Goals')).toBe(1);
    expect(titleMatch('habit tracker', 'Daily Habits')).toBe(0.5);
  });

  it('is high when the top 10 are big, relevant apps and low otherwise', () => {
    const strong = Array.from({ length: 10 }, () => ({ title: 'Habit Tracker Pro', rating: 4.8, ratingCount: 500_000 }));
    const weak = Array.from({ length: 10 }, () => ({ title: 'Some Other App', rating: 3.5, ratingCount: 40 }));
    expect(computeDifficulty('habit tracker', strong).score).toBeGreaterThan(80);
    expect(computeDifficulty('habit tracker', weak).score).toBeLessThan(35);
  });

  it('lowers difficulty when the results page is thin', () => {
    const app = { title: 'Habit Tracker', rating: 4.5, ratingCount: 10_000 };
    expect(computeDifficulty('habit tracker', [app, app]).score).toBeLessThan(
      computeDifficulty('habit tracker', Array(10).fill(app)).score,
    );
  });

  it('ranks opportunity: popular+easy above popular+hard', () => {
    expect(opportunity(80, 20)).toBeGreaterThan(opportunity(80, 90));
    expect(opportunity(0, 0)).toBe(0);
  });
});

describe('visibility', () => {
  it('is 100 when ranking #1 everywhere and 0 when unranked', () => {
    expect(visibilityScore([{ popularity: 50, rank: 1 }, { popularity: 20, rank: 1 }])).toBe(100);
    expect(visibilityScore([{ popularity: 50, rank: null }])).toBe(0);
    expect(visibilityScore([])).toBe(0);
  });

  it('weights popular keywords more', () => {
    const a = visibilityScore([{ popularity: 90, rank: 1 }, { popularity: 10, rank: null }]);
    const b = visibilityScore([{ popularity: 90, rank: null }, { popularity: 10, rank: 1 }]);
    expect(a).toBeGreaterThan(b);
  });

  it('has a monotonically decreasing click curve', () => {
    for (let r = 1; r < 100; r++) expect(positionCtr(r)).toBeGreaterThanOrEqual(positionCtr(r + 1));
    expect(positionCtr(150)).toBe(0);
  });

  it('finds ranks by store id or bundle id', () => {
    const results = [{ storeId: '1' }, { storeId: '2', bundleId: 'com.x' }, { storeId: 'com.y' }];
    expect(findRank(results, { storeId: 'com.y' })).toBe(3);
    expect(findRank(results, { storeId: '999', bundleId: 'com.x' })).toBe(2);
    expect(findRank(results, { storeId: 'nope' })).toBeNull();
  });
});

describe('keyword extraction', () => {
  it('tokenizes and strips punctuation, accents and numbers', () => {
    expect(tokenize('Café Planner: 2024 To-Do!')).toEqual(['cafe', 'planner', 'to-do']);
  });

  it('skips n-grams that start or end with stopwords', () => {
    expect(ngrams(['track', 'your', 'habits'], 2)).toEqual([]);
    expect(ngrams(['habit', 'tracker'], 2)).toEqual(['habit tracker']);
  });

  it('surfaces phrases shared by several competitors, title terms first', () => {
    const out = extractKeywords([
      { appId: 'a', title: 'Habit Tracker', description: 'Build better routines' },
      { appId: 'b', title: 'Habit Tracker & Planner', description: 'daily routine planner' },
      { appId: 'c', title: 'Routine Planner', description: 'habit tracker for goals' },
    ]);
    const ht = out.find((k) => k.term === 'habit tracker')!;
    expect(ht.appCount).toBe(3);
    expect(ht.inTitles).toBe(2);
    expect(out.find((k) => k.term === 'goals')).toBeUndefined(); // only one app
  });

  it('drops competitor brand names', () => {
    const out = extractKeywords([
      { appId: 'a', title: 'Moonbeam: Bedtime Stories', description: 'moonbeam bedtime stories' },
      { appId: 'b', title: 'Snoozy - Bedtime Stories', description: 'moonbeam alternative' },
    ]);
    expect(out.map((k) => k.term)).toContain('bedtime stories');
    expect(out.some((k) => k.term.includes('moonbeam') || k.term.includes('snoozy'))).toBe(false);
  });
});

describe('listing diff', () => {
  const base: ListingFields = {
    title: 'App',
    subtitle: 'Sub',
    description: 'Desc',
    iconUrl: 'https://play-lh.googleusercontent.com/abc=w512',
    screenshots: ['https://x/1/392x696bb.png', 'https://x/2/392x696bb.png'],
    version: '1.0',
    price: 0,
    genre: 'Productivity',
    releaseNotes: null,
  };

  it('ignores CDN size parameters', () => {
    expect(normalizeImageUrl('https://play-lh.googleusercontent.com/abc=w512-h300-rw')).toBe('https://play-lh.googleusercontent.com/abc');
    expect(listingHash(base)).toBe(listingHash({ ...base, iconUrl: 'https://play-lh.googleusercontent.com/abc=w240' }));
  });

  it('reports changed fields only', () => {
    const changes = diffListings(base, { ...base, title: 'App: Habit Tracker', version: '1.1' });
    expect(changes.map((c) => c.field)).toEqual(['title', 'version']);
    expect(changes[0]).toEqual({ field: 'title', oldValue: 'App', newValue: 'App: Habit Tracker' });
  });

  it('summarises screenshot changes', () => {
    const [c] = diffListings(base, { ...base, screenshots: ['https://x/9/392x696bb.png'] });
    expect(c).toEqual({ field: 'screenshots', oldValue: '2 screenshots', newValue: '1 screenshot' });
  });
});
