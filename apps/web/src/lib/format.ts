import type { Store } from '../api/client';

export const storeName = (s: Store) => (s === 'ANDROID' ? 'Google Play' : 'App Store');

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
export const fmtCompact = (n: number | null | undefined) => (n == null ? '–' : compact.format(n));
export const fmtNumber = (n: number | null | undefined) => (n == null ? '–' : n.toLocaleString('en'));

export function timeAgo(iso: string | Date | null | undefined): string {
  if (!iso) return 'never';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export const fmtDate = (iso: string | Date) =>
  new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });

export const fmtDateTime = (iso: string | Date) =>
  new Date(iso).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Accepts a store URL, package name, numeric id or bundle id and returns the store + id. */
export function parseStoreInput(input: string): { store?: Store; storeId: string } | null {
  const v = input.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    if (u.hostname.includes('play.google.com')) {
      const id = u.searchParams.get('id');
      return id ? { store: 'ANDROID', storeId: id } : null;
    }
    if (u.hostname.includes('apple.com')) {
      const m = u.pathname.match(/id(\d+)/);
      return m ? { store: 'IOS', storeId: m[1] } : null;
    }
    return null;
  } catch {
    /* not a URL */
  }
  if (/^\d{6,}$/.test(v)) return { store: 'IOS', storeId: v };
  if (/^[a-zA-Z][\w]*(\.[\w-]+)+$/.test(v)) return { storeId: v };
  return null;
}

export const fieldLabel: Record<string, string> = {
  title: 'Title',
  subtitle: 'Subtitle / short description',
  description: 'Description',
  iconUrl: 'Icon',
  screenshots: 'Screenshots',
  version: 'Version',
  price: 'Price',
  genre: 'Category',
  releaseNotes: 'Release notes',
};
