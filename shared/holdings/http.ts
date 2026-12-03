// Shared request helpers for the holdings fetchers. Only `fetch`, so they run in a Worker and in Node 18+.
export const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

/** Trims a published value and maps empty placeholders to undefined. */
export const text = (v: unknown): string | undefined => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s !== '-' && s.toLowerCase() !== 'unknown' ? s : undefined;
};
