// Downloads the complete constituent lists of the held funds from their issuers and stores them for X-Ray.
// Usage: DEPOT_PASSWORD=... node scripts/fetch-holdings.ts <base-url>
import type { Constituent, FetchHoldings } from './holdings/types.ts';

const base = process.argv[2];
const headers = { authorization: 'Bearer ' + process.env.DEPOT_PASSWORD, 'content-type': 'application/json' };
const sources: { name: string; isins: string[]; fetch: FetchHoldings }[] = [];
for (const name of ['ishares', 'amundi', 'vanguard', 'vaneck', 'xtrackers']) {
  try {
    const m = await import(`./holdings/${name}.ts`);
    sources.push({ name, isins: m.ISINS, fetch: m.fetchHoldings });
  } catch (e) { console.error('source unavailable:', name, String(e).slice(0, 120)); }
}

// Swap-based funds only publish a substitute basket. Use a physically replicated fund on the same index instead.
const PROXY: Record<string, string> = { LU0533033667: 'IE00BM67HT60', LU1841731745: 'LU0514695690' };
const xtrackers = sources.find(s => s.name === 'xtrackers');
if (xtrackers) xtrackers.isins.push(...Object.values(PROXY));

const state = (await fetch(base + '/api/state', { headers }).then(r => r.json())) as any;
const net = new Map<string, number>();
for (const a of state.activities) if (a.isin) net.set(a.isin, (net.get(a.isin) ?? 0) + (a.type === 'buy' || a.type === 'transfer_in' ? a.shares : a.type === 'sell' || a.type === 'transfer_out' ? -a.shares : 0));
const funds = state.instruments.filter((i: any) => (i.type === 'etf' || i.type === 'fund') && (net.get(i.isin) ?? 0) > 1e-6);

for (const f of funds) {
  const lookup = PROXY[f.isin] ?? f.isin;
  const src = sources.find(s => s.isins.includes(lookup));
  if (!src) { console.log('no source   ', f.isin, f.name); continue; }
  try {
    const list: Constituent[] = (await src.fetch(lookup)).filter(c => c.pct > 0 && c.name && !/^(cash|other\/cash)$/i.test(c.name));
    const rows = list.sort((a, b) => b.pct - a.pct).map(c => [c.isin ?? '', c.name, Math.round(c.pct * 1e4) / 1e4, c.country ?? '', c.sector ?? '']);
    const res = await fetch(`${base}/api/holdings/${f.isin}`, { method: 'PUT', headers, body: JSON.stringify(rows) });
    console.log(res.ok ? 'stored      ' : 'store failed', f.isin, f.name, rows.length, 'titles,', list.reduce((t, c) => t + c.pct, 0).toFixed(1) + ' %');
  } catch (e) { console.log('fetch failed', f.isin, f.name, String(e).slice(0, 160)); }
}
