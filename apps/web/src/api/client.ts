export type Store = 'ANDROID' | 'IOS';
export type Movement = 'up' | 'down' | 'same' | 'new' | 'lost';

export interface App {
  id: string;
  store: Store;
  storeId: string;
  bundleId: string | null;
  country: string;
  name: string;
  developer: string | null;
  iconUrl: string | null;
  isOwn: boolean;
  competitorOfId: string | null;
  createdAt: string;
}

export interface AppListItem extends App {
  keywordCount: number;
  visibility: number;
  latest: { rating: number | null; ratingCount: number | null; version: string | null; installs: string | null; capturedAt: string } | null;
}

export interface Snapshot {
  id: string;
  title: string;
  subtitle: string | null;
  description: string;
  iconUrl: string | null;
  screenshots: string[];
  version: string | null;
  rating: number | null;
  ratingCount: number | null;
  installs: string | null;
  minInstalls: number | null;
  price: number | null;
  genre: string | null;
  releaseNotes: string | null;
  storeUpdatedAt: string | null;
  capturedAt: string;
}

export interface AppDetail extends App {
  competitors: Pick<App, 'id' | 'name' | 'iconUrl' | 'store' | 'developer' | 'storeId'>[];
  competitorOf: Pick<App, 'id' | 'name'> | null;
  latest: Snapshot | null;
  visibility: number;
}

export interface KeywordRow {
  keywordId: string;
  term: string;
  country: string;
  store: Store;
  rank: number | null;
  depth: number | null;
  checkedAt: string | null;
  change: number | null;
  movement: Movement | null;
  bestRank: number | null;
  popularity: number | null;
  difficulty: number | null;
  opportunity: number | null;
  metricsAt: string | null;
  sparkline: (number | null)[];
}

export interface KeywordHistory {
  keyword: { id: string; term: string; store: Store; country: string };
  metrics: { popularity: number; difficulty: number; resultCount: number; details: any } | null;
  apps: { id: string; name: string; iconUrl: string | null; isOwn: boolean }[];
  series: { appId: string; rank: number | null; depth: number; checkedAt: string }[];
}

export interface AppChange {
  id: string;
  appId: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  detectedAt: string;
}

export interface StoreSearchResult {
  storeId: string;
  bundleId?: string | null;
  title: string;
  developer?: string | null;
  iconUrl?: string | null;
  rating?: number | null;
  trackedAppId: string | null;
}

export interface KeywordIdea {
  term: string;
  keywordId: string | null;
  popularity: number | null;
  difficulty: number | null;
  opportunity: number | null;
  resultCount: number | null;
  metricsAt: string | null;
  source?: string;
  position?: number;
}

export interface CompetitorKeyword extends KeywordIdea {
  score: number;
  appCount: number;
  inTitles: number;
  inOwnListing: boolean;
  tracked: boolean;
}

export interface QueueStats {
  name: string;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  completed: number;
}

export interface Dashboard {
  totals: { apps: number; trackedKeywords: number; rankObservations: number };
  ownApps: (Pick<App, 'id' | 'name' | 'iconUrl' | 'store' | 'country'> & {
    competitorCount: number;
    keywords: number;
    top3: number;
    top10: number;
    ranked: number;
    visibility: number;
    visibilityTrend: { date: string; score: number }[];
  })[];
  movers: { appId: string; appName: string; keywordId: string; term: string; rank: number | null; delta: number | null; movement: Movement }[];
  recentChanges: (AppChange & { app: { id: string; name: string; iconUrl: string | null; isOwn: boolean } })[];
  queues: QueueStats[];
}

export interface ScraperHealth {
  store: Store;
  operation: string;
  status: 'ok' | 'degraded' | 'down' | 'idle';
  total: number;
  ok: number;
  suspicious: number;
  failed: number;
  avgMs: number | null;
  lastOkAt: string | null;
  lastError: { at: string; message: string | null } | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Can’t reach the ASO Studio server. Check that it is running.', 0);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join('. ') : data?.message;
    throw new ApiError(msg || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

const qs = (params: Record<string, string | number | boolean | undefined>) =>
  '?' +
  new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)]),
  ).toString();

export const api = {
  dashboard: () => request<Dashboard>('GET', '/dashboard'),
  apps: () => request<AppListItem[]>('GET', '/apps'),
  app: (id: string) => request<AppDetail>('GET', `/apps/${id}`),
  lookup: (store: Store, term: string, country?: string) => request<StoreSearchResult[]>('GET', `/apps/lookup${qs({ store, term, country })}`),
  createApp: (body: { store: Store; storeId: string; country?: string; isOwn?: boolean; competitorOfId?: string }) =>
    request<App>('POST', '/apps', body),
  updateApp: (id: string, body: { isOwn?: boolean; competitorOfId?: string | null }) => request<App>('PATCH', `/apps/${id}`, body),
  deleteApp: (id: string) => request<void>('DELETE', `/apps/${id}`),
  refreshApp: (id: string) => request<{ queued: boolean }>('POST', `/apps/${id}/refresh`),
  keywords: (id: string) => request<KeywordRow[]>('GET', `/apps/${id}/keywords`),
  addKeywords: (id: string, terms: string[], country?: string) => request<{ added: number }>('POST', `/apps/${id}/keywords`, { terms, country }),
  removeKeyword: (id: string, keywordId: string) => request<void>('DELETE', `/apps/${id}/keywords/${keywordId}`),
  keywordHistory: (id: string, keywordId: string, days: number) =>
    request<KeywordHistory>('GET', `/apps/${id}/keywords/${keywordId}/history${qs({ days })}`),
  visibility: (id: string, days: number) =>
    request<{ appId: string; name: string; points: { date: string; score: number }[] }[]>('GET', `/apps/${id}/visibility${qs({ days })}`),
  changes: (id: string) => request<AppChange[]>('GET', `/apps/${id}/changes`),
  ratings: (id: string, days: number) =>
    request<{ capturedAt: string; rating: number | null; ratingCount: number | null; minInstalls: number | null }[]>('GET', `/apps/${id}/ratings${qs({ days })}`),
  suggestions: (store: Store, seed: string, country?: string, deep?: boolean) =>
    request<KeywordIdea[]>('GET', `/research/suggestions${qs({ store, seed, country, deep })}`),
  analyze: (store: Store, terms: string[], country?: string) =>
    request<{ queued: number; alreadyFresh: number }>('POST', '/research/analyze', { store, terms, country }),
  metrics: (store: Store, terms: string[], country?: string) => request<KeywordIdea[]>('POST', '/research/metrics', { store, terms, country }),
  competitorKeywords: (appId: string) =>
    request<{ competitors: number; keywords: CompetitorKeyword[] }>('GET', `/research/competitor-keywords${qs({ appId })}`),
  scrapers: () => request<ScraperHealth[]>('GET', '/health/scrapers'),
  jobs: () =>
    request<{ queues: QueueStats[]; failures: { queue: string; id: string; reason: string; attempts: number; finishedAt: string | null; data: any }[] }>(
      'GET',
      '/health/jobs',
    ),
  retryFailed: () => request('POST', '/health/jobs/retry-failed'),
  runDue: () => request<{ ranks: number; snapshots: number; metrics: number }>('POST', '/health/jobs/run-due'),
};
