const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/**
 * Decodes HTML/XML character references in a single pass, so "&amp;lt;" becomes "&lt;", not "<".
 * Unknown names and out-of-range code points are left as they are.
 */
export function decodeEntities(s: string): string {
  return s.replace(
    /&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6}));/g,
    (ref, name?: string, dec?: string, hex?: string) => {
      if (name) return NAMED[name];
      const code = dec ? Number(dec) : parseInt(hex!, 16);
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : ref;
    },
  );
}

/**
 * Turns a store's HTML snippet into plain text: line breaks become newlines, other tags are dropped,
 * and entities are decoded. Google Play sends the short description and release notes this way.
 *
 * apps/api/drizzle/0001_play_html_to_text.sql applies the same conversion to stored data; keep them in step.
 */
export function htmlToText(html: string): string {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/?[a-z][^>]*>/gi, '')).trim();
}
