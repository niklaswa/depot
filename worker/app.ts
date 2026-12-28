import { dataName, type Lang } from '../shared/i18n';
import { brandOf } from '../shared/brands';
import { demoData } from '../shared/demo';
import type { Activity, FundHoldings, Instrument, PriceSeries } from '../shared/types';
import { breakdown, buildModel, holdingTwr, openLots, rangeStats, timeline, xray, type Model } from '../shared/calc';
import { CENTER, ISO, LAND_ROWS } from '../shared/geo';
import { wealthHistory } from '../shared/cash';

// Endpoints of the native app: figures arrive computed, so the app needs no copy of the calculation.

interface AppEnv { DB: D1Database }

const ACT_COLS = 'id, type, date, isin, name, shares, price, amount, fee, tax, portfolio';
const r2 = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const r4 = (v: number) => (Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : 0);
const berlinDay = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

/** Marks the public sample portfolio, which needs no account and no database. */
export const DEMO = 'demo';

async function load(env: AppEnv, uid: string, prices: Record<string, PriceSeries>): Promise<{ m: Model; acts: Activity[]; instruments: Instrument[] }> {
  if (uid === DEMO) {
    const d = demoData(berlinDay());
    return { m: buildModel({ activities: d.activities, instruments: d.instruments, prices: d.prices, today: berlinDay() }), acts: d.activities, instruments: d.instruments };
  }
  const [acts, inst] = await Promise.all([
    env.DB.prepare(`SELECT ${ACT_COLS} FROM activities WHERE user_id = ? AND deleted = 0 ORDER BY date`).bind(uid).all<Activity>(),
    env.DB.prepare('SELECT data FROM instruments').all<{ data: string }>(),
  ]);
  const instruments = inst.results.map(r => JSON.parse(r.data) as Instrument);
  return { m: buildModel({ activities: acts.results, instruments, prices, today: berlinDay() }), acts: acts.results, instruments };
}

const actOut = (a: Activity) => ({ id: a.id, type: a.type, date: a.date, isin: a.isin, name: a.name, shares: a.shares, price: a.price, amount: r2(a.amount), fee: r2(a.fee), tax: r2(a.tax) });

/** Payers with a color of their own in the income charts. */
const SPLIT = 8;

/** Everything the start screens show, in one response. */
export async function appOverview(env: AppEnv, uid: string, owner: boolean, prices: Record<string, PriceSeries>, lang: Lang = 'de') {
  const demo = uid === DEMO;
  const [{ m, acts }, me, at, bank, booked] = await Promise.all([
    load(env, uid, prices),
    demo ? { name: lang === 'en' ? 'Sample portfolio' : 'Beispieldepot' } : env.DB.prepare('SELECT name FROM users WHERE id = ?').bind(uid).first<{ name: string }>(),
    demo ? { value: String(Date.now()) } : env.DB.prepare("SELECT value FROM kv WHERE key = 'prices_at'").first<{ value: string }>(),
    owner && !demo ? env.DB.prepare('SELECT uid, bank, name, balance, balance_at, session_id, status FROM bank_accounts WHERE user_id = ? ORDER BY created_at').bind(uid).all<{ uid: string; bank: string; name: string; balance: number | null; balance_at: number | null; session_id: string; status: string }>() : null,
    // Booked money per account and day, enough to walk the balances back from today.
    owner && !demo ? env.DB.prepare('SELECT account, date, SUM(amount) amount FROM bank_tx WHERE user_id = ? AND pending = 0 GROUP BY account, date').bind(uid).all<{ account: string; date: string; amount: number }>() : null,
  ]);
  const n = m.days.length;
  const names = (isin: string | null, fallback: string) => (isin && m.byIsin.get(isin)?.name) || fallback;
  if (!n || !acts.length) return { user: { name: me?.name ?? 'Depot', owner }, today: berlinDay(), pricesAt: Number(at?.value ?? 0), empty: true };

  const open = m.holdings.filter(h => Math.abs(h.shares) > 1e-6).sort((a, b) => b.value - a.value);
  const total = open.reduce((t, h) => t + h.value, 0);
  const priced = open.filter(h => h.priced && h.prevPrice > 0);
  const dayGain = priced.reduce((t, h) => t + h.shares * (h.price - h.prevPrice), 0);
  const dayBase = priced.reduce((t, h) => t + h.shares * h.prevPrice, 0);
  const s = rangeStats(m, -1, n - 1);

  const income = acts.filter(a => a.type === 'dividend' || a.type === 'interest');
  const years = new Map<number, { year: number; gross: number; net: number; months: number[] }>();
  for (const a of income) {
    const y = +a.date.slice(0, 4), mo = +a.date.slice(5, 7) - 1;
    const e = years.get(y) ?? years.set(y, { year: y, gross: 0, net: 0, months: new Array(12).fill(0) }).get(y)!;
    e.gross += a.amount; e.net += a.amount - a.tax; e.months[mo] += a.amount;
  }
  const payers = new Map<string, { isin: string | null; name: string; gross: number }>();
  for (const a of income) {
    const k = a.isin ?? a.name;
    const e = payers.get(k) ?? payers.set(k, { isin: a.isin, name: a.isin ? names(a.isin, a.name) : dataName(names(a.isin, a.name), lang), gross: 0 }).get(k)!;
    e.gross += a.amount;
  }

  const ranked = [...payers].sort((a, b) => b[1].gross - a[1].gross);
  // The bars are split by the largest payers. A last row without a name sums up the others.
  const slots = new Map(ranked.slice(0, SPLIT).map(([k], i) => [k, i]));
  const rows = Math.min(ranked.length, SPLIT + 1);
  const parts = new Map([...years.keys()].map(y => [y, Array.from({ length: rows }, () => new Array<number>(12).fill(0))]));
  for (const a of income) parts.get(+a.date.slice(0, 4))![slots.get(a.isin ?? a.name) ?? SPLIT][+a.date.slice(5, 7) - 1] += a.amount;

  return {
    user: { name: me?.name ?? 'Depot', owner }, today: m.days[n - 1], pricesAt: Number(at?.value ?? 0),
    start: m.days[0],
    value: Array.from(m.value, Math.round), invested: Array.from(m.invested, Math.round), twr: Array.from(m.twr, r4),
    // Cumulative gain including realized gains and dividends; the difference of two days is the gain in between.
    gain: (() => { let flow = 0; return Array.from(m.value, (v, i) => Math.round(v - (flow += m.buys[i] - m.sells[i] - m.dividends[i]))); })(),
    // Days on which money moved, as [day index, bought, sold, dividends].
    flows: Array.from(m.value, (_, i) => [i, Math.round(m.buys[i]), Math.round(m.sells[i]), r2(m.dividends[i])]).filter(f => f[1] || f[2] || f[3]),
    stats: { value: r2(total), invested: r2(s.invested), gain: r2(s.gain), netGain: r2(s.netGain), priceGain: r2(s.priceGain), realized: r2(s.realized), dividends: r2(s.dividends), interest: r2(s.interest), fees: r2(s.fees), taxes: r2(s.taxes), twr: r4(s.twr), irr: r4(s.irr), maxDrawdown: r4(s.maxDrawdown) },
    day: { gain: r2(dayGain), pct: dayBase ? r4(dayGain / dayBase) : 0, up: priced.filter(h => h.price > h.prevPrice).length, down: priced.filter(h => h.price < h.prevPrice).length },
    holdings: open.map(h => {
      const px = m.price.get(h.isin)!;
      return {
        isin: h.isin, name: h.name, type: h.type, shares: h.shares, price: r4(h.price), prevPrice: r4(h.prevPrice), value: r2(h.value), cost: r2(h.cost), avgPrice: r4(h.avgPrice),
        unrealized: r2(h.unrealized), realized: r2(h.realized), dividends: r2(h.dividends), priced: h.priced, weight: total ? r4(h.value / total) : 0,
        spark: Array.from(px.subarray(Math.max(0, n - 30)), r4),
      };
    }),
    closed: m.holdings.filter(h => Math.abs(h.shares) <= 1e-6).map(h => ({ isin: h.isin, name: h.name, type: h.type, realized: r2(h.realized), dividends: r2(h.dividends), lastDate: h.lastDate.slice(0, 10) })).sort((a, b) => (a.lastDate < b.lastDate ? 1 : -1)),
    allocation: {
      type: breakdown(open, 'type').map(b => ({ key: b.key, value: r2(b.value) })),
      region: breakdown(open, 'region').slice(0, 14).map(b => ({ key: dataName(b.key, lang), value: r2(b.value) })),
      sector: breakdown(open, 'sector').slice(0, 14).map(b => ({ key: dataName(b.key, lang), value: r2(b.value) })),
    },
    income: {
      years: [...years.values()].sort((a, b) => a.year - b.year).map(y => ({ year: y.year, gross: r2(y.gross), net: r2(y.net), months: y.months.map(r2), parts: parts.get(y.year)!.map(p => p.map(r2)) })),
      split: ranked.slice(0, SPLIT).map(([, p]) => p.name),
      payers: ranked.slice(0, 12).map(([, p]) => ({ ...p, gross: r2(p.gross) })),
      recent: income.slice(-40).reverse().map(a => ({ id: a.id, type: a.type, date: a.date.slice(0, 10), isin: a.isin, name: names(a.isin, a.name), amount: r2(a.amount), tax: r2(a.tax) })),
    },
    activities: acts.slice(-150).reverse().map(a => ({ ...actOut(a), name: names(a.isin, a.name) })),
    bank: bank ? { accounts: bank.results.map(a => ({ uid: a.uid, bank: a.bank, brand: brandOf(a.bank) ?? brandOf(a.name), name: a.name, balance: r2(a.balance ?? 0), at: a.balance_at ?? 0, consent: a.session_id !== 'tr' && a.session_id !== 'push', expired: a.status === 'expired' })), total: r2(bank.results.reduce((t, a) => t + (a.balance ?? 0), 0)), history: wealthOut(m, bank.results, booked?.results ?? []) } : null,
  };
}

/** Total wealth per day for the chart of the app, or null when there is too little to draw. */
function wealthOut(m: Model, accounts: { uid: string; bank: string; name: string; balance: number | null }[], tx: { account: string; date: string; amount: number }[]) {
  const w = wealthHistory(m, accounts, tx, berlinDay());
  if (!w || w.days.length < 3) return null;
  return {
    start: w.days[0], cash: w.cash.map(Math.round), depot: w.depot.map(Math.round), paid: w.paid.map(Math.round),
    // Accounts whose balance before their first transaction is unknown.
    partial: w.partial.filter(p => p.first > w.days[0]).map(p => ({ name: p.account.name || p.account.bank, first: p.first })),
  };
}

/** One holding with its price history and transactions. */
export async function appHolding(env: AppEnv, uid: string, isin: string, prices: Record<string, PriceSeries>, lang: Lang = 'de') {
  const { m } = await load(env, uid, prices);
  const h = m.byIsin.get(isin);
  if (!h) return null;
  const n = m.days.length, px = m.price.get(isin)!, sh = m.shares.get(isin)!;
  const from = Math.max(0, (m.index.get(h.firstDate.slice(0, 10)) ?? 0) - 1);
  const inst = h.inst;
  return {
    isin, name: h.name, type: h.type, wkn: inst?.wkn, symbol: inst?.symbol, country: inst?.country && dataName(inst.country, lang), sector: inst?.sector && dataName(inst.sector, lang), market: inst?.provider?.market,
    shares: h.shares, price: r4(h.price), prevPrice: r4(h.prevPrice), value: r2(h.value), cost: r2(h.cost), avgPrice: r4(h.avgPrice),
    unrealized: r2(h.unrealized), realized: r2(h.realized), dividends: r2(h.dividends), fees: r2(h.fees), taxes: r2(h.taxes), priced: h.priced,
    twr: r4(holdingTwr(m, h, -1, n - 1)),
    start: m.days[from], prices: Array.from(px.subarray(from), r4), shareCount: Array.from(sh.subarray(from), r4),
    activities: [...h.acts].reverse().map(a => ({ ...actOut(a), realized: a.realized === undefined ? null : r2(a.realized) })),
    // Open purchases, newest first, each at today's price.
    lots: openLots(h).reverse().map(l => ({ id: l.id, date: l.date.slice(0, 10), type: l.type, bought: r4(l.bought), shares: r4(l.shares), price: r4(l.price), cost: r2(l.cost), value: r2(l.value), gain: r2(l.gain), pct: r4(l.pct), estimated: l.estimated })),
  };
}

const XRAY_ROWS = 150;

/** The look-through of all funds. `q` searches every constituent, without it the largest ones are listed. */
export async function appXray(env: AppEnv, uid: string, prices: Record<string, PriceSeries>, lang: Lang = 'de', q = '') {
  const { m } = await load(env, uid, prices);
  const open = m.holdings.filter(h => Math.abs(h.shares) > 1e-6);
  const funds = open.filter(h => h.type === 'etf' || h.type === 'fund').map(h => h.isin);
  const full: FundHoldings = {};
  if (uid !== DEMO && funds.length) {
    const rows = await env.DB.prepare(`SELECT isin, data, updated_at FROM fund_holdings WHERE isin IN (${funds.map(() => '?').join(',')})`).bind(...funds).all<{ isin: string; data: string; updated_at: number }>();
    for (const r of rows.results) full[r.isin] = { at: r.updated_at, rows: JSON.parse(r.data) };
  }
  const x = xray(open, full);
  const named = x.positions.filter(p => !p.rest);
  const needle = q.trim().toLowerCase().slice(0, 40);
  const hits = needle ? x.positions.filter(p => dataName(p.name, lang).toLowerCase().includes(needle) || p.key.toLowerCase().includes(needle)) : x.positions;
  const slices = (list: { key: string; value: number }[]) => list.map(b => ({ key: dataName(b.key, lang), value: r2(b.value) }));
  return {
    total: r2(x.total), fundValue: r2(x.fundValue), namedValue: r2(x.namedValue),
    count: named.length, overlap: named.filter(p => p.direct > 0 && p.via.length > 0).length,
    top10: r2(named.slice(0, 10).reduce((t, p) => t + p.total, 0)),
    complete: x.complete.length, funds: x.complete.length + x.partial.length, partial: x.partial,
    at: Object.values(full).reduce((a, f) => (a ? Math.min(a, f.at) : f.at), 0),
    matches: hits.length,
    // What the look-through starts from: every fund with its value, largest first.
    sources: open.filter(h => (h.type === 'etf' || h.type === 'fund') && h.value > 0).sort((a, b) => b.value - a.value).map(h => ({ name: h.name, isin: h.isin, value: r2(h.value) })),
    positions: hits.slice(0, XRAY_ROWS).map(p => ({
      key: p.key, name: p.rest ? dataName(p.name, lang) : p.name, isin: p.rest || p.key.startsWith('NAME-') ? null : p.key,
      direct: r2(p.direct), total: r2(p.total), rest: !!p.rest,
      via: [...p.via].sort((a, b) => b.value - a.value).map(v => ({ fund: v.fund, value: r2(v.value) })),
    })),
    countries: slices(x.countries), sectors: slices(x.sectors), currencies: slices(x.currencies),
    globe: needle ? undefined : { land: LAND_ROWS, spots: spots(open, lang) },
  };
}

/** Where the money sits on the globe: every country with a known place, its value and the positions that put it there. */
function spots(open: Model['holdings'], lang: Lang) {
  const by = new Map<string, { key: string; value: number; from: Map<string, number> }>();
  for (const h of open) {
    if (!(h.value > 0) || h.type === 'crypto' || h.type === 'derivative') continue;
    const weights = h.inst?.countries && Object.keys(h.inst.countries).length ? Object.entries(h.inst.countries) : h.inst?.country ? [[h.inst.country, 100] as [string, number]] : [];
    for (const [key, pct] of weights) {
      const iso = ISO[key];
      if (!iso || !CENTER[iso]) continue;
      const e = by.get(iso) ?? by.set(iso, { key, value: 0, from: new Map() }).get(iso)!;
      const v = (h.value * pct) / 100;
      e.value += v;
      e.from.set(h.name, (e.from.get(h.name) ?? 0) + v);
    }
  }
  return [...by].map(([iso, e]) => ({
    iso, key: dataName(e.key, lang), lat: CENTER[iso][0], lon: CENTER[iso][1], value: r2(e.value),
    from: [...e.from].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, value]) => ({ name, value: r2(value) })),
  })).sort((a, b) => b.value - a.value);
}

/** The history of every position on a thinned day grid, for the time-lapse. */
export async function appTimeline(env: AppEnv, uid: string, prices: Record<string, PriceSeries>) {
  return timeline((await load(env, uid, prices)).m);
}

// Devices sign in with a token they received for a short pairing code shown on the website.

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const random = (n: number, chars: string) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => chars[b % chars.length]).join('');
const PAIR_TTL = 5 * 60_000;
const MAX_DEVICES = 10;

export async function appPair(env: AppEnv, uid: string) {
  const now = Date.now();
  const code = random(10, ALPHABET);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM app_pairings WHERE expires_at < ? OR user_id = ?').bind(now, uid),
    env.DB.prepare('INSERT INTO app_pairings (code, user_id, expires_at) VALUES (?, ?, ?)').bind(code, uid, now + PAIR_TTL),
  ]);
  return { code: code.slice(0, 5) + '-' + code.slice(5), expires: now + PAIR_TTL };
}

/** Trades a pairing code for a device token. The code works once. */
export async function appClaim(env: AppEnv, rawCode: string, rawName: string) {
  const code = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 10) return null;
  const now = Date.now();
  const row = await env.DB.prepare('DELETE FROM app_pairings WHERE code = ? AND expires_at > ? RETURNING user_id').bind(code, now).first<{ user_id: string }>();
  if (!row) return null;
  const token = 'dev_' + random(40, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
  const name = rawName.replace(/[^\p{L}\p{N} ._'’()-]/gu, '').trim().slice(0, 40) || 'iPhone';
  await env.DB.batch([
    env.DB.prepare('DELETE FROM app_devices WHERE user_id = ?1 AND token_hash NOT IN (SELECT token_hash FROM app_devices WHERE user_id = ?1 ORDER BY created_at DESC LIMIT ?2)').bind(row.user_id, MAX_DEVICES - 1),
    env.DB.prepare('INSERT INTO app_devices (token_hash, user_id, name, created_at, used_at) VALUES (?, ?, ?, ?, ?)').bind(await sha(token), row.user_id, name, now, now),
  ]);
  return { token };
}

/** User behind a device token, or null. */
export async function appAuth(env: AppEnv, token: string): Promise<string | null> {
  if (!/^dev_[A-Za-z0-9]{40}$/.test(token)) return null;
  const hash = await sha(token);
  const row = await env.DB.prepare('SELECT user_id, used_at FROM app_devices WHERE token_hash = ?').bind(hash).first<{ user_id: string; used_at: number }>();
  if (!row) return null;
  if (Date.now() - row.used_at > 3600_000) await env.DB.prepare('UPDATE app_devices SET used_at = ? WHERE token_hash = ?').bind(Date.now(), hash).run();
  return row.user_id;
}

export async function appDevices(env: AppEnv, uid: string) {
  const rows = await env.DB.prepare('SELECT substr(token_hash, 1, 16) id, name, created_at, used_at FROM app_devices WHERE user_id = ? ORDER BY created_at DESC').bind(uid).all();
  return rows.results;
}

export async function appRevoke(env: AppEnv, uid: string, id: string) {
  await env.DB.prepare('DELETE FROM app_devices WHERE user_id = ? AND substr(token_hash, 1, 16) = ?').bind(uid, id).run();
}

export async function appSignOut(env: AppEnv, token: string) {
  await env.DB.prepare('DELETE FROM app_devices WHERE token_hash = ?').bind(await sha(token)).run();
}
