// Pushes a prepared activities file to a running instance and warms up the price cache.
// Usage: DEPOT_PASSWORD=... node scripts/push.ts <base-url> <activities.json>
import { readFileSync } from 'node:fs';
const [base, file] = process.argv.slice(2);
const headers = { authorization: 'Bearer ' + process.env.DEPOT_PASSWORD, 'content-type': 'application/json' };
const data = JSON.parse(readFileSync(file, 'utf8'));
const call = async (path: string, body: unknown) => {
  const res = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json() as Promise<any>;
};
console.log('import', await call('/api/import', { activities: data.activities ?? data, tombstones: data.tombstones ?? [] }));
for (let i = 0; i < 40; i++) {
  const r = await call('/api/refresh', {});
  console.log('refresh', r);
  if (!r.remaining) break;
}
