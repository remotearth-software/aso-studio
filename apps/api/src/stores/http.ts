import { StoreHttpError } from './store.types';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

export async function httpGet(
  url: string,
  timeoutMs: number,
  headers: Record<string, string> = {},
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en', ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new StoreHttpError(`Request failed: ${(err as Error).message}`);
  }
  if (!res.ok) {
    throw new StoreHttpError(`HTTP ${res.status} for ${new URL(url).pathname}`, res.status);
  }
  return res.text();
}

export async function httpGetJson<T>(url: string, timeoutMs: number, headers?: Record<string, string>): Promise<T> {
  const body = await httpGet(url, timeoutMs, headers);
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new StoreHttpError(`Invalid JSON from ${new URL(url).pathname}`);
  }
}

/**
 * Loads an ESM-only package from this CommonJS build. TypeScript would otherwise
 * rewrite `import()` into `require()`, which cannot load ES modules.
 */
export const importEsm = new Function('specifier', 'return import(specifier)') as <T = any>(
  specifier: string,
) => Promise<T>;
