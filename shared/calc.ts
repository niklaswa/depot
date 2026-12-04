import type { Activity, FundHoldings, Instrument, PriceSeries } from './types.ts';

export interface NormActivity extends Activity {
  /** Index into `Model.days`. */
  d: number;
  /** Shares and price after applying later splits. */
  nShares: number;
  nPrice: number | null;
  /** Realized gain of a sale (FIFO), gross of fees and taxes. */
  realized?: number;
  estimated?: boolean;
}

export interface Holding {
  isin: string;
  name: string;
  inst?: Instrument;
  type: Instrument['type'];
  shares: number;
  cost: number;
  avgPrice: number;
  price: number;
  prevPrice: number;
  value: number;
  unrealized: number;
  realized: number;
  dividends: number;
  fees: number;
  taxes: number;
  firstDate: string;
  lastDate: string;
  priced: boolean;
  acts: NormActivity[];
}

export interface Model {
  days: string[];
  index: Map<string, number>;
  value: Float64Array;
  invested: Float64Array;
  buys: Float64Array;
  sells: Float64Array;
  dividends: Float64Array;
  interest: Float64Array;
  fees: Float64Array;
  taxes: Float64Array;
  realized: Float64Array;
  /** Time-weighted return index, 1 on the day before the first activity. */
  twr: Float64Array;
  acts: NormActivity[];
  holdings: Holding[];
  byIsin: Map<string, Holding>;
  shares: Map<string, Float64Array>;
  price: Map<string, Float64Array>;
  instruments: Map<string, Instrument>;
}

const DAY = 864e5;
const dir = (t: string) => (t === 'buy' || t === 'transfer_in' ? 1 : t === 'sell' || t === 'transfer_out' ? -1 : 0);

export function dayList(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += DAY) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** Aligns a price series to the day grid: forward filled, leading gap filled with the first known price. */
export function alignPrices(days: string[], index: Map<string, number>, series: PriceSeries | undefined, extra: [number, number][] = []): Float64Array {
  const n = days.length;
  const arr = new Float64Array(n).fill(NaN);
  let before = NaN;
  for (const [day, close] of series ?? []) {
    const i = index.get(day);
    if (i !== undefined) arr[i] = close;
    else if (day < days[0]) before = close;
  }
  for (const [i, p] of extra) if (Number.isNaN(arr[i]) && p > 0) arr[i] = p;
  let last = before;
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(arr[i])) arr[i] = last; else last = arr[i];
  }
  let first = NaN;
  for (let i = 0; i < n; i++) if (!Number.isNaN(arr[i])) { first = arr[i]; break; }
  for (let i = 0; i < n && Number.isNaN(arr[i]); i++) arr[i] = Number.isNaN(first) ? 0 : first;
  return arr;
}

/** Chained daily returns. Purchases count at the start of a day, sales and income at its end. */
export function twrIndex(value: Float64Array, buys: Float64Array, sells: Float64Array, income: Float64Array): Float64Array {
  const out = new Float64Array(value.length);
  let idx = 1;
  for (let i = 0; i < value.length; i++) {
    const base = (i ? value[i - 1] : 0) + buys[i];
    if (base > 1e-9) idx *= (value[i] + sells[i] + income[i]) / base;
    out[i] = idx;
  }
  return out;
}

export function buildModel(input: { activities: Activity[]; instruments: Instrument[]; prices: Record<string, PriceSeries>; today: string }): Model {
  const instruments = new Map(input.instruments.map(i => [i.isin, i]));
  const sorted = [...input.activities].sort((a, b) => a.date.localeCompare(b.date) || dir(b.type) - dir(a.type));
  const first = sorted[0]?.date.slice(0, 10) ?? input.today;
  const days = dayList(new Date(Date.parse(first) - DAY).toISOString().slice(0, 10), input.today);
  const index = new Map(days.map((d, i) => [d, i]));
  const n = days.length;
  const mk = () => new Float64Array(n);
  const m: Model = {
    days, index, value: mk(), invested: mk(), buys: mk(), sells: mk(), dividends: mk(), interest: mk(), fees: mk(), taxes: mk(), realized: mk(), twr: mk(),
    acts: [], holdings: [], byIsin: new Map(), shares: new Map(), price: new Map(), instruments,
  };

  // A delivery booked without a price (ISIN change, depot transfer) leaves at its market value, not as a total loss.
  const acts: NormActivity[] = sorted.map(a => {
    const day = a.date.slice(0, 10);
    let k = 1;
    if (a.isin) for (const [date, f] of instruments.get(a.isin)?.splits ?? []) if (date > day) k *= f;
    return { ...a, d: index.get(day) ?? n - 1, nShares: a.shares * k, nPrice: a.price == null || (a.type === 'transfer_out' && !a.price) ? null : a.price / k };
  });
  m.acts = acts;

  const perIsin = new Map<string, NormActivity[]>();
  for (const a of acts) if (a.isin) (perIsin.get(a.isin) ?? perIsin.set(a.isin, []).get(a.isin)!).push(a);
  for (const [isin, list] of perIsin) {
    const extra = list.filter(a => dir(a.type) && a.nPrice).map(a => [a.d, a.nPrice!] as [number, number]);
    m.price.set(isin, alignPrices(days, index, input.prices[isin], extra));
    m.shares.set(isin, mk());
  }

  const state = new Map<string, { shares: number; lots: { shares: number; cost: number }[]; cost: number; h: Holding }>();
  const open = new Set<string>();
  let costOpen = 0, p = 0;
  for (let d = 0; d < n; d++) {
    while (p < acts.length && acts[p].d === d) {
      const a = acts[p++];
      m.fees[d] += a.fee || 0;
      m.taxes[d] += a.tax || 0;
      if (a.type === 'interest') m.interest[d] += a.amount;
      if (!a.isin) continue;
      let s = state.get(a.isin);
      if (!s) {
        const inst = instruments.get(a.isin);
        const h: Holding = {
          isin: a.isin, name: inst?.priced ? inst.name : a.name || inst?.name || a.isin, inst, type: inst?.type ?? (a.isin.startsWith('CRYPTO-') ? 'crypto' : 'other'),
          shares: 0, cost: 0, avgPrice: 0, price: 0, prevPrice: 0, value: 0, unrealized: 0, realized: 0, dividends: 0, fees: 0, taxes: 0,
          firstDate: a.date, lastDate: a.date, priced: !!input.prices[a.isin]?.length, acts: [],
        };
        s = { shares: 0, lots: [], cost: 0, h };
        state.set(a.isin, s);
        m.holdings.push(h);
        m.byIsin.set(a.isin, h);
      }
      const h = s.h;
      h.acts.push(a);
      h.lastDate = a.date;
      h.fees += a.fee || 0;
      h.taxes += a.tax || 0;
      const px = m.price.get(a.isin)!;
      if (dir(a.type) > 0) {
        if (a.nPrice == null) { a.nPrice = px[d]; a.estimated = true; }
        const amount = a.type === 'buy' && a.amount ? a.amount : a.nShares * a.nPrice;
        a.amount = amount;
        s.lots.push({ shares: a.nShares, cost: amount });
        s.shares += a.nShares;
        s.cost += amount;
        costOpen += amount;
        m.buys[d] += amount;
        open.add(a.isin);
      } else if (dir(a.type) < 0) {
        if (a.nPrice == null) { a.nPrice = px[d]; a.estimated = true; }
        const amount = a.type === 'sell' ? a.amount : a.nShares * a.nPrice;
        a.amount = amount;
        let left = Math.min(a.nShares, s.shares), out = 0;
        while (left > 1e-9 && s.lots.length) {
          const lot = s.lots[0];
          const take = Math.min(lot.shares, left);
          const c = lot.cost * (take / lot.shares);
          lot.shares -= take; lot.cost -= c; out += c; left -= take;
          if (lot.shares <= 1e-9) s.lots.shift();
        }
        s.shares = Math.max(0, s.shares - a.nShares);
        if (s.shares < 1e-7) { s.shares = 0; out += s.lots.reduce((t, l) => t + l.cost, 0); s.lots = []; open.delete(a.isin); }
        s.cost -= out;
        costOpen -= out;
        a.realized = amount - out;
        h.realized += a.realized;
        m.realized[d] += a.realized;
        m.sells[d] += amount;
      } else if (a.type === 'dividend') {
        h.dividends += a.amount;
        m.dividends[d] += a.amount;
      }
    }
    let v = 0;
    for (const isin of open) {
      const s = state.get(isin)!;
      m.shares.get(isin)![d] = s.shares;
      v += s.shares * m.price.get(isin)![d];
    }
    m.value[d] = v;
    m.invested[d] = costOpen;
  }
  for (const s of state.values()) {
    const h = s.h, px = m.price.get(h.isin)!;
    h.shares = s.shares;
    h.cost = s.shares ? s.cost : 0;
    h.avgPrice = s.shares ? h.cost / s.shares : 0;
    h.price = px[n - 1];
    let j = n - 2;
    const lastSeries = input.prices[h.isin];
    const lastDay = lastSeries?.length ? lastSeries[lastSeries.length - 1][0] : days[n - 1];
    const li = Math.min(index.get(lastDay) ?? n - 1, n - 1);
    j = Math.max(0, li - 1);
    h.prevPrice = px[j];
    h.value = h.shares * h.price;
    h.unrealized = h.value - h.cost;
  }
  m.twr = twrIndex(m.value, m.buys, m.sells, m.dividends);
  return m;
}

export function xirr(flows: { t: number; v: number }[]): number {
  if (flows.length < 2) return NaN;
  const t0 = flows[0].t;
  const f = (r: number) => flows.reduce((s, c) => s + c.v / Math.pow(1 + r, (c.t - t0) / 365), 0);
  let lo = -0.9999, hi = 10, flo = f(lo), fhi = f(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return NaN;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2, fm = f(mid);
    if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
    if (Math.abs(hi - lo) < 1e-7) break;
  }
  return (lo + hi) / 2;
}

export interface RangeStats {
  startValue: number; endValue: number; invested: number;
  buys: number; sells: number; dividends: number; interest: number; fees: number; taxes: number;
  realized: number; priceGain: number; gain: number; netGain: number;
  twr: number; irr: number; simple: number; maxDrawdown: number;
}

const sum = (a: Float64Array, from: number, to: number) => { let s = 0; for (let i = from; i <= to; i++) s += a[i]; return s; };

/** Figures for the days after `a` up to and including `b`. `a = -1` means since inception. */
export function rangeStats(m: Model, a: number, b: number): RangeStats {
  const from = a + 1;
  const startValue = a >= 0 ? m.value[a] : 0, endValue = m.value[b];
  const buys = sum(m.buys, from, b), sells = sum(m.sells, from, b), dividends = sum(m.dividends, from, b);
  const interest = sum(m.interest, from, b), fees = sum(m.fees, from, b), taxes = sum(m.taxes, from, b), realized = sum(m.realized, from, b);
  const gain = endValue - startValue - buys + sells + dividends;
  const flows: { t: number; v: number }[] = [];
  if (startValue > 0) flows.push({ t: Math.max(a, 0), v: -startValue });
  for (let i = from; i <= b; i++) {
    const v = m.sells[i] + m.dividends[i] - m.buys[i] - m.fees[i];
    if (Math.abs(v) > 1e-9) flows.push({ t: i, v });
  }
  flows.push({ t: b, v: endValue });
  const base = a >= 0 ? m.twr[a] : 1;
  let peak = base, dd = 0;
  for (let i = from; i <= b; i++) { peak = Math.max(peak, m.twr[i]); dd = Math.min(dd, m.twr[i] / peak - 1); }
  return {
    startValue, endValue, invested: m.invested[b], buys, sells, dividends, interest, fees, taxes, realized,
    priceGain: gain - realized - dividends, gain, netGain: gain - fees - taxes,
    twr: m.twr[b] / base - 1, irr: xirr(flows), simple: startValue + buys > 0 ? gain / (startValue + buys) : 0, maxDrawdown: dd,
  };
}

/** Time-weighted return of a single holding between two day indices. */
export function holdingTwr(m: Model, h: Holding, a: number, b: number): number {
  const sh = m.shares.get(h.isin)!, px = m.price.get(h.isin)!;
  const flow = new Map<number, { buy: number; out: number }>();
  for (const x of h.acts) {
    const f = flow.get(x.d) ?? flow.set(x.d, { buy: 0, out: 0 }).get(x.d)!;
    if (dir(x.type) > 0) f.buy += x.amount; else if (dir(x.type) < 0 || x.type === 'dividend') f.out += x.amount;
  }
  let idx = 1;
  for (let i = Math.max(a + 1, 0); i <= b; i++) {
    const f = flow.get(i);
    const base = (i ? sh[i - 1] * px[i - 1] : 0) + (f?.buy ?? 0);
    if (base > 1e-9) idx *= (sh[i] * px[i] + (f?.out ?? 0)) / base;
  }
  return idx - 1;
}

/** A purchase that is still in the depot, in full or in part. */
export interface Lot {
  id: string;
  date: string;
  type: Activity['type'];
  /** Shares bought and shares still held, after splits. */
  bought: number;
  shares: number;
  /** Price paid per share, costs included as in the cost basis. */
  price: number;
  cost: number;
  value: number;
  gain: number;
  pct: number;
  estimated: boolean;
}

/** The open purchases of a holding at today's price. Sales use up the oldest purchases first, like the cost basis. */
export function openLots(h: Holding): Lot[] {
  let lots: Lot[] = [], held = 0;
  for (const a of h.acts) {
    if (dir(a.type) > 0) {
      if (!(a.nShares > 0)) continue;
      lots.push({ id: a.id, date: a.date, type: a.type, bought: a.nShares, shares: a.nShares, price: a.amount / a.nShares, cost: a.amount, value: 0, gain: 0, pct: 0, estimated: !!a.estimated });
      held += a.nShares;
    } else if (dir(a.type) < 0) {
      let left = Math.min(a.nShares, held);
      while (left > 1e-9 && lots.length) {
        const lot = lots[0], take = Math.min(lot.shares, left);
        lot.cost -= lot.cost * (take / lot.shares); lot.shares -= take; left -= take;
        if (lot.shares <= 1e-9) lots.shift();
      }
      held = Math.max(0, held - a.nShares);
      if (held < 1e-7) { held = 0; lots = []; }
    }
  }
  for (const l of lots) { l.value = l.shares * h.price; l.gain = l.value - l.cost; l.pct = l.cost > 0 ? l.gain / l.cost : 0; }
  return lots;
}

export type Breakdown = { key: string; value: number }[];

export function breakdown(holdings: Holding[], by: 'type' | 'holding' | 'region' | 'sector'): Breakdown {
  const out = new Map<string, number>();
  const add = (k: string, v: number) => out.set(k, (out.get(k) ?? 0) + v);
  for (const h of holdings) {
    if (h.value <= 0) continue;
    if (by === 'type') add(h.type, h.value);
    else if (by === 'holding') add(h.name, h.value);
    else if (by === 'region') spread(h.inst?.countries, h.value, add, h.type === 'crypto' ? 'Krypto' : h.inst?.country || 'Unbekannt');
    else spread(h.inst?.sectors, h.value, add, h.type === 'crypto' ? 'Krypto' : h.type === 'stock' ? stockSector(h.inst?.sector) : 'Sonstige');
  }
  return [...out].map(([key, value]) => ({ key, value })).sort((x, y) => y.value - x.value);
}

export const isTrade = (t: string) => dir(t) !== 0;
export { dir };

/** Distributes a value over percentage weights, or books it on `fallback` when there are none. */
function spread(weights: Record<string, number> | undefined, value: number, add: (k: string, v: number) => void, fallback: string) {
  if (!weights || !Object.keys(weights).length) return add(fallback, value);
  let rest = 100;
  for (const [k, pct] of Object.entries(weights)) { add(k, (value * pct) / 100); rest -= pct; }
  if (rest > 0.5) add('Sonstige', (value * rest) / 100);
}

/** Shares of one holding per region or sector, as fractions that sum to 1. Mirrors `breakdown`. */
export function weightsOf(h: Holding, by: 'region' | 'sector'): [string, number][] {
  const out: [string, number][] = [];
  const add = (k: string, v: number) => { out.push([k, v]); };
  if (by === 'region') spread(h.inst?.countries, 1, add, h.type === 'crypto' ? 'Krypto' : h.inst?.country || 'Unbekannt');
  else spread(h.inst?.sectors, 1, add, h.type === 'crypto' ? 'Krypto' : h.type === 'stock' ? stockSector(h.inst?.sector) : 'Sonstige');
  return out;
}

const SECTOR_MAP: [RegExp, string][] = [
  [/informationstech|technologie|software|hardware|halbleiter|telekom|internet/i, 'IT/Telekommunikation'],
  [/finanz|bank|versicher/i, 'Finanzen'],
  [/pharma|gesund|medizin|biotech/i, 'Gesundheitswesen'],
  [/energie|öl|gas/i, 'Energie'],
  [/immobil/i, 'Immobilien'],
  [/versorg/i, 'Versorger'],
  [/chemie|rohstoff|bergbau|metall/i, 'Rohstoffe'],
  [/transport|verkehr|industrie|maschinen|bau|luftfahrt/i, 'Industrie'],
  [/konsum|kraftfahrzeug|auto|handel|nahrung|medien|freizeit|textil/i, 'Konsumgüter'],
];
/** Maps a company's sector onto the coarser scheme the fund breakdowns use. */
export function stockSector(name: string | undefined): string {
  if (!name) return 'Unbekannt';
  return SECTOR_MAP.find(([re]) => re.test(name))?.[1] ?? name;
}

const CURRENCY: Record<string, string> = { EUR: 'Euro', USD: 'US-Dollar', GBP: 'Britische Pfund', JPY: 'Japanische Yen', CHF: 'Schweizer Franken', CAD: 'Kanadische Dollar', HKD: 'Hongkong-Dollar', AUD: 'Australische Dollar', SEK: 'Schwedische Kronen', DKK: 'Dänische Kronen', NOK: 'Norwegische Kronen', BGN: 'Bulgarische Lew' };

export interface XrayPosition { key: string; name: string; direct: number; via: { fund: string; value: number }[]; total: number; rest?: boolean }
export interface Xray {
  total: number;
  /** Value held through funds. */
  fundValue: number;
  /** Part of the fund value that is attributed to named constituents. */
  namedValue: number;
  /** Funds with a complete constituent list, and those with only their largest positions. */
  complete: string[];
  partial: string[];
  positions: XrayPosition[];
  countries: Breakdown;
  currencies: Breakdown;
  sectors: Breakdown;
}

const norm = (name: string) => name.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\b(inc|corp|corporation|co|ltd|plc|ag|se|sa|nv|class [abc]|cl [abc]|ordinary shares?|registered shares?|common stock|adr|sponsored|holdings?|group|company|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
const title = (s: string) => (s.length > 5 && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s\-&.(])([a-zäöü])/g, (_, a, b) => a + b.toUpperCase()) : s);

/** Looks through funds: merges their constituents with directly held positions. */
export function xray(holdings: Holding[], full: FundHoldings = {}): Xray {
  const pos = new Map<string, XrayPosition>();
  const byName = new Map<string, string>();
  const entry = (isin: string | undefined, name: string, direct = false) => {
    const n = norm(name);
    isin = isin || undefined;
    const k = (isin && pos.has(isin) ? isin : undefined) ?? (n ? byName.get(n) : undefined) ?? isin ?? 'NAME-' + (n || name);
    if (!pos.has(k)) { pos.set(k, { key: k, name: direct ? name : title(name), direct: 0, via: [], total: 0 }); if (n && !byName.has(n)) byName.set(n, k); }
    return pos.get(k)!;
  };
  const maps = { countries: new Map<string, number>(), currencies: new Map<string, number>(), sectors: new Map<string, number>() };
  const adder = (m: Map<string, number>) => (k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  let total = 0, fundValue = 0, namedValue = 0;
  const complete: string[] = [], partial: string[] = [];
  const open = holdings.filter(h => h.value > 0);
  // Direct positions first so fund constituents attach to them.
  for (const h of open) {
    total += h.value;
    const fund = h.type === 'etf' || h.type === 'fund';
    if (!fund) { const e = entry(h.isin, h.name, true); e.direct += h.value; e.total += h.value; }
    const label = h.type === 'crypto' ? 'Krypto' : h.type === 'derivative' ? 'Derivate' : undefined;
    spread(h.inst?.countries, h.value, adder(maps.countries), label ?? h.inst?.country ?? 'Unbekannt');
    spread(h.inst?.currencies, h.value, adder(maps.currencies), label ?? (h.inst?.currency ? CURRENCY[h.inst.currency] ?? h.inst.currency : fund ? 'Unbekannt' : 'Euro'));
    spread(h.inst?.sectors, h.value, adder(maps.sectors), label ?? (h.type === 'stock' ? stockSector(h.inst?.sector) : 'Sonstige'));
  }
  for (const h of open) {
    if (h.type !== 'etf' && h.type !== 'fund') continue;
    fundValue += h.value;
    const rows = full[h.isin]?.rows;
    const list: { isin?: string; name: string; pct: number }[] = rows?.length ? rows.map(r => ({ isin: r[0] || undefined, name: r[1], pct: r[2] })) : h.inst?.holdings?.map(c => ({ isin: c.isin.startsWith('NAME-') ? undefined : c.isin, name: c.name, pct: c.pct })) ?? [];
    (rows?.length ? complete : partial).push(h.name);
    // Issuer weights can sum to slightly more than 100 (rounding, leverage), never hand out more than the position.
    const sum = list.reduce((t, c) => t + c.pct, 0);
    const scale = sum > 100 ? 100 / sum : 1;
    let rest = h.value;
    for (const c of list) {
      const v = (h.value * c.pct * scale) / 100;
      if (!(v > 0)) continue;
      const e = entry(c.isin, c.name);
      e.via.push({ fund: h.name, value: v });
      e.total += v;
      rest -= v; namedValue += v;
    }
    if (rest > 0.005) { const e = entry('REST-' + h.isin, (rows?.length ? 'Barmittel und Sonstiges in ' : 'Übrige Titel in ') + h.name); e.rest = true; e.via.push({ fund: h.name, value: rest }); e.total += rest; }
  }
  const out = (m: Map<string, number>) => [...m].map(([key, value]) => ({ key, value })).sort((x, y) => y.value - x.value);
  return { total, fundValue, namedValue, complete, partial, positions: [...pos.values()].sort((x, y) => y.total - x.total), countries: out(maps.countries), currencies: out(maps.currencies), sectors: out(maps.sectors) };
}

export interface Timeline {
  days: string[];
  value: number[];
  invested: number[];
  holdings: { isin: string; name: string; type: string; values: number[] }[];
  /** Each row is [frame, holding index, amount]. */
  buys: number[][];
  sells: number[][];
  dividends: number[][];
}

const FRAMES = 260, TIMELINE_HOLDINGS = 40;

/** The history of every position on a thinned day grid, for the time-lapse. */
export function timeline(m: Model): Timeline {
  const n = m.days.length;
  if (!n) return { days: [], value: [], invested: [], holdings: [], buys: [], sells: [], dividends: [] };
  const step = Math.max(1, Math.ceil(n / FRAMES));
  const idx: number[] = [];
  for (let i = n - 1; i >= 0; i -= step) idx.unshift(i);
  // Frame that covers a day: the first one at or after it.
  const frameOf = (d: number) => Math.min(idx.length - 1, Math.max(0, Math.ceil((d - idx[0]) / step)));
  const list = m.holdings.map(h => {
    const sh = m.shares.get(h.isin), px = m.price.get(h.isin);
    const values = idx.map(i => (sh && px ? Math.max(0, Math.round(sh[i] * px[i])) : 0));
    return { isin: h.isin, name: h.name, type: h.type as string, values, peak: Math.max(...values) };
  }).filter(h => h.peak > 0).sort((a, b) => b.peak - a.peak).slice(0, TIMELINE_HOLDINGS);
  const at = new Map(list.map((h, i) => [h.isin, i]));
  const sum = (rows: Map<string, number>) => [...rows].map(([k, v]) => { const [f, h] = k.split(':'); return [+f, +h, Math.round(v)]; }).filter(r => r[2] > 0).sort((a, b) => a[0] - b[0]);
  const buys = new Map<string, number>(), sells = new Map<string, number>(), dividends = new Map<string, number>();
  for (const a of m.acts) {
    const h = a.isin ? at.get(a.isin) : undefined;
    if (h === undefined) continue;
    const into = a.type === 'buy' || a.type === 'transfer_in' ? buys : a.type === 'sell' || a.type === 'transfer_out' ? sells : a.type === 'dividend' ? dividends : null;
    if (!into) continue;
    const k = frameOf(a.d) + ':' + h;
    const amount = Math.abs(a.amount) || Math.abs(a.nShares) * (m.price.get(a.isin!)?.[a.d] ?? 0);
    into.set(k, (into.get(k) ?? 0) + amount);
  }
  return {
    days: idx.map(i => m.days[i]),
    value: idx.map(i => Math.round(m.value[i])), invested: idx.map(i => Math.round(m.invested[i])),
    holdings: list.map(({ peak: _, ...h }) => h),
    buys: sum(buys), sells: sum(sells), dividends: sum(dividends),
  };
}
