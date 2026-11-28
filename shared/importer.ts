import type { Activity } from './types.ts';
import type { ParsedDoc } from './trparser.ts';

export interface ImportDoc { dir: string; file: string; parsed: ParsedDoc }

/**
 * Collapses repeated downloads of one document and gives every activity a stable id.
 * A document that shows up several times inside one folder is kept that often, because
 * Trade Republic issues textually identical receipts for separate bookings.
 */
export function assignIds(docs: ImportDoc[]): Activity[] {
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
    const n = key.startsWith('x:') || key.startsWith('c:') ? 1 : copies.length;
    for (let i = 0; i < n; i++)
      copies[i].parsed.activities.forEach((a, j) => out.push({ ...a, id: `tr:${key}:${i}:${j}`, source: 'tr-pdf', file: copies[i].file }));
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
