import { httpGet, httpGetJson } from './http';
import { AppNotFoundError, Locale, StoreAdapter, StoreAppDetails, StoreAppSummary } from './store.types';

/** Apple storefront ids, needed for the autocomplete endpoint. Unknown countries fall back to the US store. */
const STOREFRONTS: Record<string, number> = {
  us: 143441, ca: 143455, gb: 143444, au: 143460, nz: 143461, ie: 143449, in: 143467,
  de: 143443, fr: 143442, es: 143454, it: 143450, nl: 143452, se: 143456, no: 143457,
  dk: 143458, fi: 143447, pt: 143453, be: 143446, ch: 143459, at: 143445, pl: 143478,
  br: 143503, mx: 143468, ar: 143505, jp: 143462, kr: 143466, cn: 143465, sg: 143464,
  hk: 143463, tw: 143470, ae: 143481, sa: 143479, za: 143472, tr: 143480, ru: 143469,
  bd: 143490, pk: 143477, id: 143476, my: 143473, ph: 143474, th: 143475, vn: 143471,
};

interface ItunesResult {
  trackId: number;
  bundleId?: string;
  trackName: string;
  artistName?: string;
  artworkUrl512?: string;
  artworkUrl100?: string;
  averageUserRating?: number;
  userRatingCount?: number;
  price?: number;
  description?: string;
  screenshotUrls?: string[];
  ipadScreenshotUrls?: string[];
  version?: string;
  primaryGenreName?: string;
  releaseNotes?: string;
  currentVersionReleaseDate?: string;
  trackViewUrl?: string;
}

const XML_ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
const decodeXml = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|apos);|&#(\d+);/g, (m, _n, code) => (code ? String.fromCharCode(+code) : XML_ENTITIES[m]));

/** Extracts autocomplete terms from Apple's plist hints response. */
export function parseHints(plist: string): string[] {
  const terms: string[] = [];
  const re = /<key>term<\/key>\s*<string>([\s\S]*?)<\/string>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(plist))) terms.push(decodeXml(m[1].trim()));
  return terms;
}

/** Best-effort subtitle extraction from the public App Store web page (not exposed by the iTunes API). */
export function extractSubtitle(html: string): string | null {
  // Recommended apps lower on the page have subtitles too, so a page with a header must answer from the header alone.
  const header = html.match(/<\/h1>\s*<(?:h2|p)[^>]*class="[^"]*subtitle[^"]*"[^>]*>\s*([\s\S]*?)\s*<\/(?:h2|p)>/i);
  if (header) return decodeXml(header[1].replace(/<[^>]+>/g, '').trim()) || null;
  if (/<h1[\s>]/i.test(html)) return null;

  const patterns = [
    /<h2[^>]*class="[^"]*(?:product-header__subtitle|app-header__subtitle|subtitle)[^"]*"[^>]*>\s*([\s\S]*?)\s*<\/h2>/i,
    /"subtitle"\s*:\s*"((?:[^"\\]|\\.)*)"/,
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (m?.[1]) {
      const raw = m[1].replace(/<[^>]+>/g, '').trim();
      let text = raw;
      try {
        text = p.source.startsWith('"subtitle"') ? JSON.parse(`"${raw}"`) : decodeXml(raw);
      } catch {
        /* keep raw */
      }
      if (text) return text;
    }
  }
  return null;
}

function toSummary(r: ItunesResult): StoreAppSummary {
  return {
    storeId: String(r.trackId),
    bundleId: r.bundleId ?? null,
    title: r.trackName,
    developer: r.artistName ?? null,
    iconUrl: r.artworkUrl512 ?? r.artworkUrl100 ?? null,
    rating: r.averageUserRating ?? null,
    ratingCount: r.userRatingCount ?? null,
    price: r.price ?? null,
  };
}

export class AppStoreAdapter implements StoreAdapter {
  readonly store = 'IOS' as const;
  readonly maxSearchDepth = 200;

  constructor(private readonly timeoutMs: number) {}

  async search(term: string, locale: Locale, num: number): Promise<StoreAppSummary[]> {
    const params = new URLSearchParams({
      term,
      country: locale.country,
      entity: 'software',
      limit: String(Math.min(num, this.maxSearchDepth)),
      lang: locale.lang,
    });
    const data = await httpGetJson<{ results: ItunesResult[] }>(
      `https://itunes.apple.com/search?${params}`,
      this.timeoutMs,
    );
    return (data.results ?? []).map(toSummary);
  }

  async app(storeId: string, locale: Locale): Promise<StoreAppDetails> {
    const key = /^\d+$/.test(storeId) ? 'id' : 'bundleId';
    const params = new URLSearchParams({ [key]: storeId, country: locale.country, lang: locale.lang });
    const data = await httpGetJson<{ results: ItunesResult[] }>(
      `https://itunes.apple.com/lookup?${params}`,
      this.timeoutMs,
    );
    const r = data.results?.[0];
    if (!r) throw new AppNotFoundError('IOS' as const, storeId);

    let subtitle: string | null = null;
    try {
      const html = await httpGet(`https://apps.apple.com/${locale.country}/app/id${r.trackId}`, this.timeoutMs);
      subtitle = extractSubtitle(html);
    } catch {
      subtitle = null; // subtitle is optional; never fail a snapshot over it
    }

    return {
      ...toSummary(r),
      subtitle,
      description: r.description ?? '',
      screenshots: [...(r.screenshotUrls ?? []), ...(r.ipadScreenshotUrls ?? [])],
      version: r.version ?? null,
      installs: null,
      minInstalls: null,
      genre: r.primaryGenreName ?? null,
      releaseNotes: r.releaseNotes ?? null,
      storeUpdatedAt: r.currentVersionReleaseDate ? new Date(r.currentVersionReleaseDate) : null,
      url: r.trackViewUrl ?? null,
    };
  }

  async suggest(term: string, locale: Locale): Promise<string[]> {
    const storefront = STOREFRONTS[locale.country.toLowerCase()] ?? STOREFRONTS.us;
    const params = new URLSearchParams({ clientApplication: 'Software', term });
    const body = await httpGet(
      `https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?${params}`,
      this.timeoutMs,
      { 'X-Apple-Store-Front': `${storefront}-1,29` },
    );
    return parseHints(body);
  }
}
