// Market overview: the figures of one index and what the page derives from them.

export const INDICES = [
  { id: 'sp500', name: 'S&P 500', provider: 4359526 },
  { id: 'nasdaq', name: 'NASDAQ 100', provider: 325104 },
  { id: 'dow', name: 'Dow Jones', provider: 324977 },
  { id: 'stoxx600', name: 'STOXX Europe 600', provider: 193741 },
  { id: 'stoxx50', name: 'EURO STOXX 50', provider: 193736 },
  { id: 'dax', name: 'DAX', provider: 20735 },
  { id: 'mdax', name: 'MDAX', provider: 323547 },
  { id: 'sdax', name: 'SDAX', provider: 324724 },
  { id: 'tecdax', name: 'TecDAX', provider: 6623216 },
  { id: 'ftse', name: 'FTSE 100', provider: 1918069 },
  { id: 'smi', name: 'SMI', provider: 1555183 },
] as const;
export type IndexId = (typeof INDICES)[number]['id'];

/** One share. Changes are fractions (0.01 = 1 %), missing figures are null. */
export interface MarketRow {
  isin: string; name: string; symbol: string; sector: string;
  /** Market value in EUR. */
  cap: number;
  price: number; currency: string;
  day: number; m1: number | null; m6: number | null; y1: number | null;
  /** Lowest and highest price of the last 52 weeks, in the currency of the price. */
  low: number | null; high: number | null;
  /** Price to this year's expected earnings, and to the last reported sales. */
  pe: number | null; ps: number | null;
  /** Quoted over the counter only: too thinly traded for the rankings. */
  otc?: true;
}
/** `at` is the time of the download, `asOf` the time of the latest quote in it. */
export interface MarketIndex { at: number; asOf: string; rows: MarketRow[] }

export type NewsRegion = 'de' | 'eu' | 'us';
export interface MarketNews { id: string; title: string; url: string; at: string; source: string; regions: NewsRegion[] }

/** Puts indices together, shares that are in several count once. Largest first. */
export function mergeIndices(list: MarketIndex[]): MarketIndex {
  const rows = new Map<string, MarketRow>();
  for (const x of list) for (const r of x.rows) if (!rows.has(r.isin)) rows.set(r.isin, r);
  return {
    at: Math.min(...list.map(x => x.at)),
    asOf: list.reduce((m, x) => (x.asOf > m ? x.asOf : m), ''),
    rows: [...rows.values()].sort((a, b) => b.cap - a.cap),
  };
}

export function movers(rows: MarketRow[], n: number): { up: MarketRow[]; down: MarketRow[] } {
  const list = rows.filter(r => !r.otc).sort((a, b) => b.day - a.day);
  return { up: list.filter(r => r.day > 0).slice(0, n), down: list.filter(r => r.day < 0).slice(-n).reverse() };
}

export interface Extreme { row: MarketRow; low: number; high: number; /** Position between low and high, 0 to 1. */ at: number; /** Distance to the near end as a fraction, negative below the high. */ gap: number }

/** Shares closest to their 52-week high and low. */
export function extremes(rows: MarketRow[], n: number): { high: Extreme[]; low: Extreme[] } {
  const list = rows.flatMap(row => {
    if (row.otc || !row.low || !row.high || row.high <= row.low) return [];
    // The running day can be past the stored range.
    const low = Math.min(row.low, row.price), high = Math.max(row.high, row.price);
    return [{ row, low, high, at: (row.price - low) / (high - low) }];
  });
  return {
    high: list.map(x => ({ ...x, gap: x.row.price / x.high - 1 })).filter(x => x.at > 0.5).sort((a, b) => b.gap - a.gap || b.row.cap - a.row.cap).slice(0, n),
    low: list.map(x => ({ ...x, gap: x.row.price / x.low - 1 })).filter(x => x.at < 0.5).sort((a, b) => a.gap - b.gap || b.row.cap - a.row.cap).slice(0, n),
  };
}

export type MarketSpan = 'day' | 'm1' | 'm6' | 'y1';
export interface SectorRow { name: string; count: number; change: number | null; pe: number | null; ps: number | null }

/** Sectors weighted by market value, best first. Ratios divide total value by total earnings or sales, so a single extreme value does not distort them. */
export function sectors(rows: MarketRow[], span: MarketSpan): SectorRow[] {
  const groups = new Map<string, MarketRow[]>();
  for (const r of rows) if (r.sector && r.cap > 0) groups.set(r.sector, [...(groups.get(r.sector) ?? []), r]);
  const ratio = (list: MarketRow[], key: 'pe' | 'ps') => {
    const known = list.filter(r => (r[key] ?? 0) > 0);
    return known.length ? known.reduce((s, r) => s + r.cap, 0) / known.reduce((s, r) => s + r.cap / r[key]!, 0) : null;
  };
  return [...groups].map(([name, list]) => {
    const known = list.filter(r => r[span] !== null && r[span]! > -1);
    const before = known.reduce((s, r) => s + r.cap / (1 + r[span]!), 0);
    return { name, count: list.length, change: before ? known.reduce((s, r) => s + r.cap, 0) / before - 1 : null, pe: ratio(list, 'pe'), ps: ratio(list, 'ps') };
  }).sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
}

export interface Box<T> { item: T; x: number; y: number; w: number; h: number }

/** Squarified treemap: areas follow `value`, boxes stay as close to squares as possible. Expects descending values. */
export function treemap<T>(items: T[], value: (x: T) => number, width: number, height: number): Box<T>[] {
  const total = items.reduce((s, x) => s + value(x), 0);
  if (!(total > 0) || width <= 0 || height <= 0) return [];
  const scale = (width * height) / total;
  const out: Box<T>[] = [];
  let x = 0, y = 0, w = width, h = height, i = 0;
  while (i < items.length) {
    const side = Math.min(w, h);
    let sum = 0, worst = Infinity, n = 0;
    // Grow the strip as long as its boxes get more square.
    while (i + n < items.length) {
      const next = sum + value(items[i + n]) * scale;
      const first = value(items[i]) * scale, last = value(items[i + n]) * scale;
      const ratio = Math.max((side * side * first) / (next * next), (next * next) / (side * side * last));
      if (ratio > worst) break;
      worst = ratio; sum = next; n++;
    }
    const thick = sum / side;
    let pos = 0;
    for (const item of items.slice(i, i + n)) {
      const len = (value(item) * scale) / thick;
      out.push(w >= h ? { item, x, y: y + pos, w: thick, h: len } : { item, x: x + pos, y, w: len, h: thick });
      pos += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    i += n;
  }
  return out;
}
