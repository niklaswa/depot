import type { Activity } from './types.ts';
import { parseTradeRepublic, type ParsedDoc } from './trparser.ts';
import { parseComdirect } from './cdparser.ts';

export interface ImportDoc { dir: string; file: string; parsed: ParsedDoc }

/** Reads the text of a broker document, whichever broker it is from. */
export const parseDocument = (text: string): ParsedDoc => parseComdirect(text) ?? parseTradeRepublic(text);

const pending = (isin: string | null) => (isin?.startsWith('WKN:') ? isin.slice(4) : null);

/** WKNs that no document of the batch pairs with an ISIN. */
export function missingWkns(docs: ImportDoc[]): string[] {
  const known = new Set(docs.flatMap(d => Object.keys(d.parsed.wkn ?? {})));
  return [...new Set(docs.flatMap(d => d.parsed.activities.map(a => pending(a.isin)).filter((w): w is string => !!w && !known.has(w))))];
}

/**
 * Gives documents that name a security by WKN only their ISIN, from the other documents of the batch
 * and from `extra`. Returns the documents that are complete and the files that are not.
 */
export function resolveWkns(docs: ImportDoc[], extra: Record<string, string> = {}): { docs: ImportDoc[]; unresolved: string[] } {
  const map: Record<string, string> = { ...extra };
  for (const d of docs) Object.assign(map, d.parsed.wkn);
  const out: ImportDoc[] = [], unresolved: string[] = [];
  for (const d of docs) {
    const activities = d.parsed.activities.map(a => { const w = pending(a.isin); return w && map[w] ? { ...a, isin: map[w] } : a; });
    if (activities.some(a => pending(a.isin))) unresolved.push(d.file);
    else out.push({ ...d, parsed: { ...d.parsed, activities } });
  }
  return { docs: out, unresolved };
}

/** Joins a receipt with the tax notice that belongs to it: the booking from the one, the taxes from the other. */
function joinPairs(docs: ImportDoc[]): ImportDoc[] {
  const tax = new Map<string, ImportDoc>();
  for (const d of docs) if (d.parsed.pair?.role === 'tax' && !tax.has(d.parsed.pair.ref)) tax.set(d.parsed.pair.ref, d);
  const receipts = new Set(docs.filter(d => d.parsed.pair?.role === 'receipt').map(d => d.parsed.pair!.ref));
  const out: ImportDoc[] = [];
  for (const d of docs) {
    const pair = d.parsed.pair;
    if (!pair) { out.push(d); continue; }
    if (pair.role === 'tax') { if (!receipts.has(pair.ref)) out.push(d); continue; }
    const t = tax.get(pair.ref)?.parsed.activities[0];
    out.push(t ? { ...d, parsed: { ...d.parsed, activities: d.parsed.activities.map(a => ({ ...a, isin: pending(a.isin) ? t.isin : a.isin, tax: Math.round((a.tax + t.tax) * 100) / 100, meta: t.meta })) } } : d);
  }
  return out;
}

/**
 * Collapses repeated downloads of one document and gives every activity a stable id.
 * A document that shows up several times inside one folder is kept that often, because
 * Trade Republic issues textually identical receipts for separate bookings.
 */
export function assignIds(input: ImportDoc[]): Activity[] {
  const docs = resolveWkns(joinPairs(input)).docs;
  const byKey = new Map<string, Map<string, ImportDoc[]>>();
  for (const d of docs) {
    if (!byKey.has(d.parsed.key)) byKey.set(d.parsed.key, new Map());
    const dirs = byKey.get(d.parsed.key)!;
    if (!dirs.has(d.dir)) dirs.set(d.dir, []);
    dirs.get(d.dir)!.push(d);
  }
  const out: Activity[] = [];
  for (const [key, dirs] of byKey) {
    const copies = [...dirs.values()].sort((a, b) => b.length - a.length)[0];
    // Keys built from a number the broker assigns identify one booking, however often the file shows up.
    const n = /^(x|c|cd):/.test(key) ? 1 : copies.length;
    for (let i = 0; i < n; i++) {
      const source = copies[i].parsed.source ?? 'tr-pdf';
      const id = source === 'cd-pdf' ? key : `tr:${key}:${i}`;
      copies[i].parsed.activities.forEach((a, j) => out.push({ ...a, id: `${id}:${j}`, source, file: copies[i].file }));
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
