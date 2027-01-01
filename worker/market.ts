import { INDICES, type MarketIndex, type MarketNews, type MarketRow, type NewsRegion } from '../shared/market';
import { get } from '../shared/provider';

// Market overview: members of an index with quotes and ratios, and market news. Shared by all users and kept in `kv`.

interface MarketEnv { DB: D1Database }

const TTL = 15 * 60_000;
/** A quote this much older than the newest one belongs to a listing that is hardly traded or gone. */
const STALE = 5 * 86_400_000;
const COLUMNS = ['perfW4', 'perfM6', 'perfW52', 'cnPerM0', 'cnPerM1', 'cnCap2TurnoverM1', 'cnCap2TurnoverM2', 'cnMarketCapM0', 'cnMarketCapM1', 'cnMarketCapM2'];
const FEEDS: [NewsRegion, number][] = [['de', 20735], ['eu', 193736], ['us', 4359526]];

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const round = (v: number, digits: number) => Number(v.toFixed(digits));
const share = (v: unknown) => { const n = num(v); return n === null ? null : round(n / 100, 5); };
const ratio = (v: number | null) => (v !== null && v > 0 ? round(v, 2) : null);

function toRow(x: any): MarketRow | null {
  const i = x.instrument, q = x.quote, v = x.doubleValues ?? {};
  // `M0` is the running year and carries today's market value, `M1` and `M2` are the years before.
  const cap = num(v.cnMarketCapM0);
  if (!i?.isin || !cap || !(q?.last > 0) || num(q.performancePct) === null) return null;
  // Sales ratios are stated with the market value of their year, so they are brought to today's.
  const sales = (r: unknown, then: unknown) => { const a = num(r), b = num(then); return a && b ? a * (cap / b) : null; };
  return {
    isin: i.isin, name: String(i.name).replace(/\s*\(ehem\.[^)]*\)/, ''), symbol: i.homeSymbol ?? i.symbol ?? '', sector: x.company?.branch?.sector?.name ?? '',
    cap: Math.round(cap), price: q.last, currency: q.isoCurrency ?? '', day: share(q.performancePct)!,
    m1: share(v.perfW4), m6: share(v.perfM6), y1: share(v.perfW52), low: num(q.lowPrice1Year), high: num(q.highPrice1Year),
    pe: ratio(num(v.cnPerM0) ?? num(v.cnPerM1)), ps: ratio(sales(v.cnCap2TurnoverM1, v.cnMarketCapM1) ?? sales(v.cnCap2TurnoverM2, v.cnMarketCapM2)),
    ...(q.market?.codeExchange === 'PNK' ? { otc: true as const } : {}),
  };
}

async function loadIndex(provider: number): Promise<MarketIndex> {
  const data = await get(`/stocks/finder/configuration_query?application=WEBSITE&columns=${COLUMNS.join('%2C')}&idIndex=${provider}&sort=cnMarketCapM0&order=DESC&page=0&perPage=650`);
  const list: any[] = data.list ?? [];
  const time = (x: any) => Date.parse(x.quote?.datetimeLast ?? '') || 0;
  const newest = list.reduce((m, x) => Math.max(m, time(x)), 0);
  const rows = list.filter(x => newest - time(x) < STALE).map(toRow).filter((r): r is MarketRow => !!r);
  // An answer in an unexpected shape must not replace a good copy.
  if (!rows.length || rows.length < list.length / 2) throw new Error(`index ${provider}: ${rows.length} of ${list.length} usable`);
  return { at: Date.now(), asOf: new Date(newest).toISOString(), rows };
}

async function loadNews(): Promise<{ at: number; items: MarketNews[] }> {
  const feeds = await Promise.all(FEEDS.map(async ([region, id]) => ({ region, list: ((await get(`/articles/indices/${id}/teasers?perPage=30`)).list ?? []) as any[] })));
  const items = new Map<string, MarketNews>();
  for (const { region, list } of feeds) for (const a of list) {
    const url = a.urls?.WEBSITE;
    // Newsroom articles only: the feeds mix in promotional pieces by issuers of derivatives.
    if (a.displayType !== 'NATIVE' || a.onvistaCustomer || a.premium || !a.headline || !a.datetimePublication || !String(url).startsWith('https://www.onvista.de/')) continue;
    // The agency sends a piece again as "ROUNDUP", one of them is enough.
    const title = String(a.headline).replace(/^ROUNDUP(?: \d+)?\s*[/:]\s*/, '');
    const known = items.get(title);
    if (known) { if (!known.regions.includes(region)) known.regions.push(region); }
    else items.set(title, { id: String(a.entityValue), title, url, at: a.datetimePublication, source: a.publisher?.name ?? 'onvista', regions: [region] });
  }
  if (!items.size) throw new Error('news: none usable');
  return { at: Date.now(), items: [...items.values()].sort((a, b) => b.at.localeCompare(a.at)) };
}

/** The stored copy while it is fresh, else a new one. When the source fails an old copy is better than none. Returns JSON, null when there is nothing. */
async function cached(env: MarketEnv, key: string, load: () => Promise<{ at: number }>): Promise<string | null> {
  const hit = (await env.DB.prepare("SELECT value, json_extract(value, '$.at') at FROM kv WHERE key = ?").bind(key).first<{ value: string; at: number }>());
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  try {
    const value = JSON.stringify(await load());
    await env.DB.prepare('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)').bind(key, value).run();
    return value;
  } catch (e) {
    console.error('market', key, String(e).slice(0, 200));
    return hit?.value ?? null;
  }
}

export const marketNews = (env: MarketEnv) => cached(env, 'market:news', loadNews);

/** `undefined` for an index the page does not offer. */
export async function marketIndex(env: MarketEnv, id: string): Promise<string | null | undefined> {
  const index = INDICES.find(i => i.id === id);
  return index && cached(env, 'market:' + index.id, () => loadIndex(index.provider));
}
