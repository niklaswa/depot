// Parses a folder of Trade Republic PDFs into activities.json (text cache keeps reruns fast).
import { readdirSync, statSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pdfToText } from '../shared/pdftext.ts';
import { parseTradeRepublic } from '../shared/trparser.ts';
import { assignIds } from '../shared/importer.ts';

const [root, out, cachePath] = process.argv.slice(2);
const files: string[] = [];
(function walk(d: string) {
  for (const n of readdirSync(d)) {
    if (n === 'node_modules' || n.startsWith('.')) continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p); else if (n.toLowerCase().endsWith('.pdf')) files.push(p);
  }
})(root);

const cache: Record<string, string> = cachePath && existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const docs = [];
const stats: Record<string, number> = {};
for (const f of files) {
  const rel = relative(root, f);
  if (cache[rel] === undefined) {
    try {
      const doc = await getDocument({ data: new Uint8Array(readFileSync(f)), useSystemFonts: true, verbosity: 0 }).promise;
      cache[rel] = doc.numPages > 6 ? '' : await pdfToText(doc);
      await doc.destroy();
    } catch (e) {
      console.error('BROKEN', rel, (e as Error).message);
      cache[rel] = '';
    }
  }
  const parsed = parseTradeRepublic(cache[rel]);
  stats[parsed.status + ' ' + parsed.title] = (stats[parsed.status + ' ' + parsed.title] ?? 0) + 1;
  if (parsed.status === 'ok') docs.push({ dir: dirname(rel), file: rel, parsed });
  else if (parsed.status === 'unknown' && parsed.title) console.error('UNPARSED', parsed.title, rel);
}
if (cachePath) writeFileSync(cachePath, JSON.stringify(cache));
const activities = assignIds(docs);
writeFileSync(out, JSON.stringify(activities, null, 1));
console.log(Object.entries(stats).sort().map(([k, v]) => `${String(v).padStart(5)} ${k}`).join('\n'));
console.log(files.length, 'PDFs ->', activities.length, 'activities');
