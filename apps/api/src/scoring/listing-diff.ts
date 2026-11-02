import { createHash } from 'node:crypto';

export interface ListingFields {
  title: string;
  subtitle?: string | null;
  description: string;
  iconUrl?: string | null;
  screenshots: string[];
  version?: string | null;
  price?: number | null;
  genre?: string | null;
  releaseNotes?: string | null;
}

/** Fields we watch for changes; ratings are tracked as a time series instead. */
const WATCHED: (keyof ListingFields)[] = [
  'title',
  'subtitle',
  'description',
  'iconUrl',
  'screenshots',
  'version',
  'price',
  'genre',
  'releaseNotes',
];

/** Store CDN URLs carry size params (=w512, 512x512bb) that change without the image changing. */
export function normalizeImageUrl(url: string): string {
  return url
    .replace(/=[whs]\d+(-[a-z0-9-]+)*$/i, '')
    .replace(/\/\d+x\d+[a-z]*\.(png|jpg|jpeg|webp)$/i, '');
}

function serialize(field: keyof ListingFields, value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (field === 'screenshots') return (value as string[]).map(normalizeImageUrl).join('\n');
  if (field === 'iconUrl') return normalizeImageUrl(String(value));
  return String(value).trim();
}

export function listingHash(l: ListingFields): string {
  const canonical = WATCHED.map((f) => `${f}=${serialize(f, l[f]) ?? ''}`).join('\u0000');
  return createHash('sha256').update(canonical).digest('hex');
}

export interface FieldChange {
  field: string;
  oldValue: string | null;
  newValue: string | null;
}

export function diffListings(prev: ListingFields, next: ListingFields): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const field of WATCHED) {
    const a = serialize(field, prev[field]);
    const b = serialize(field, next[field]);
    if (a === b) continue;
    if (field === 'screenshots') {
      const before = prev.screenshots.length;
      const after = next.screenshots.length;
      changes.push({
        field,
        oldValue: `${before} screenshot${before === 1 ? '' : 's'}`,
        newValue: before === after ? `${after} screenshots (images replaced)` : `${after} screenshot${after === 1 ? '' : 's'}`,
      });
      continue;
    }
    if (field === 'iconUrl') {
      // Compared normalised, stored raw so the URLs still load.
      changes.push({ field, oldValue: prev.iconUrl ?? null, newValue: next.iconUrl ?? null });
      continue;
    }
    changes.push({ field, oldValue: a, newValue: b });
  }
  return changes;
}
