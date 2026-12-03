import { fetchFundHoldings, issuerOf, resolveFundId } from '../shared/holdings/index';
import type { Instrument } from '../shared/types';

// Complete constituent lists for X-Ray, loaded from the issuers for every fund somebody holds.

interface XrayEnv { DB: D1Database }

const FRESH = 30 * 86_400_000;
/** A fund the issuer has no list for is not asked again for a week. */
const RETRY = 7 * 86_400_000;
// Swap-based funds only publish a substitute basket. A physically replicated fund on the same index stands in.
const PROXY: Record<string, { isin: string; name: string }> = {
  LU0533033667: { isin: 'IE00BM67HT60', name: 'Xtrackers MSCI World Information Technology' },
  LU1841731745: { isin: 'LU0514695690', name: 'Xtrackers MSCI China' },
};

/**
 * Loads the lists that are missing or older than a month, at most `max` per call.
 * `uid` limits the search to the funds of one user.
 */
export async function fillHoldings(env: XrayEnv, max: number, uid?: string): Promise<number> {
  const now = Date.now();
  const held = uid
    ? env.DB.prepare('SELECT DISTINCT isin FROM activities WHERE user_id = ? AND deleted = 0 AND isin IS NOT NULL').bind(uid)
    : env.DB.prepare('SELECT DISTINCT isin FROM activities WHERE deleted = 0 AND isin IS NOT NULL');
  const [isins, inst, have, tried] = await Promise.all([
    held.all<{ isin: string }>(),
    env.DB.prepare('SELECT data FROM instruments').all<{ data: string }>(),
    env.DB.prepare('SELECT isin, updated_at FROM fund_holdings').all<{ isin: string; updated_at: number }>(),
    env.DB.prepare("SELECT key, value FROM kv WHERE key LIKE 'xray:%'").all<{ key: string; value: string }>(),
  ]);
  const wanted = new Set(isins.results.map(r => r.isin));
  const age = new Map(have.results.map(r => [r.isin, r.updated_at]));
  const last = new Map(tried.results.map(r => [r.key.slice(5), Number(r.value)]));
  const funds = inst.results.map(r => JSON.parse(r.data) as Instrument)
    .filter(i => wanted.has(i.isin) && (i.type === 'etf' || i.type === 'fund') && issuerOf(i.name))
    .filter(i => now - (age.get(i.isin) ?? 0) > FRESH && now - (last.get(i.isin) ?? 0) > RETRY)
    // Funds without any list come first, then the oldest lists.
    .sort((a, b) => (age.get(a.isin) ?? 0) - (age.get(b.isin) ?? 0))
    .slice(0, max);

  let stored = 0;
  for (const f of funds) {
    // The attempt is noted first, so a fund that breaks the run is not tried again right away.
    await env.DB.prepare('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)').bind('xray:' + f.isin, String(now)).run();
    try {
      const src = PROXY[f.isin] ?? f;
      // The issuer's own id of a fund never changes, and looking it up is the expensive request.
      const key = 'xrayid:' + src.isin;
      let id = (await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind(key).first<{ value: string }>())?.value ?? null;
      if (!id && (id = await resolveFundId(src.isin, src.name))) await env.DB.prepare('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)').bind(key, id).run();
      const list = (await fetchFundHoldings(src.isin, src.name, id)).filter(c => c.pct > 0 && c.name && !/^(cash|other\/cash)$/i.test(c.name));
      if (!list.length) continue;
      const rows = list.sort((a, b) => b.pct - a.pct).map(c => [c.isin ?? '', c.name, Math.round(c.pct * 1e4) / 1e4, c.country ?? '', c.sector ?? '']);
      const data = JSON.stringify(rows);
      if (data.length > 1_900_000) continue;
      await env.DB.prepare('INSERT OR REPLACE INTO fund_holdings (isin, data, updated_at) VALUES (?, ?, ?)').bind(f.isin, data, now).run();
      stored++;
    } catch (e) {
      console.error('xray', f.isin, String(e).slice(0, 200));
    }
  }
  return stored;
}
