import type { Instrument, PriceSeries } from './types.ts';

// Second source for daily closes, used when onvista does not answer. Prices in other currencies are converted to EUR.
const API = 'https://query1.finance.yahoo.com';
const HEADERS = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };
const INDEX: Record<string, string> = { US78378X1072: '^GSPC', DE0008469008: '^GDAXI' };
const EUR_SUFFIX = ['.DE', '.F', '.PA', '.AS', '.MI', '.MC', '.BR', '.VI'];
/** How far a listing may be off the stored closes before it counts as a different instrument. */
const TOLERANCE = 0.04;

/** State of one refresh run: counts requests and keeps exchange rates, so each currency is loaded once. */
export class YahooRun {
  requests = 0;
  private fx = new Map<string, Promise<PriceSeries>>();

  private async get(path: string): Promise<any> {
    this.requests++;
    const res = await fetch(API + path, { headers: HEADERS });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Yahoo ${res.status} ${path}`);
    return res.json();
  }

  private async chart(symbol: string, from: string): Promise<{ currency: string; series: PriceSeries; splits: [string, number][] } | null> {
    const start = Math.floor(Date.parse(from) / 1000), end = Math.floor(Date.now() / 1000) + 86400;
    const r = (await this.get(`/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${start}&period2=${end}&interval=1d&events=split`))?.chart?.result?.[0];
    if (!r?.meta?.currency) return null;
    const day = (t: number) => new Date((t + (r.meta.gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10);
    const t: number[] = r.timestamp ?? [], c: (number | null)[] = r.indicators?.quote?.[0]?.close ?? [];
    const series: PriceSeries = [];
    for (let i = 0; i < t.length; i++) {
      const close = c[i];
      if (!close || !(close > 0)) continue;
      const d = day(t[i]), last = series[series.length - 1];
      if (last?.[0] === d) last[1] = close; else series.push([d, close]);
    }
    const splits = Object.values((r.events?.splits ?? {}) as Record<string, { date: number; numerator: number; denominator: number }>)
      .filter(s => s.numerator > 0 && s.denominator > 0).map(s => [day(s.date), s.numerator / s.denominator] as [string, number]);
    return { currency: r.meta.currency, series, splits };
  }

  private async inEur(symbol: string, from: string): Promise<{ series: PriceSeries; splits: [string, number][] } | null> {
    const c = await this.chart(symbol, from);
    if (!c?.series.length) return null;
    if (c.currency === 'EUR' || symbol.startsWith('^')) return c;
    const unit = c.currency === 'GBp' ? 100 : 1, cur = c.currency === 'GBp' ? 'GBP' : c.currency;
    if (!/^[A-Z]{3}$/.test(cur)) return null;
    const start = new Date(Date.parse(from) - 10 * 864e5).toISOString().slice(0, 10);
    const key = cur + start;
    if (!this.fx.has(key)) this.fx.set(key, this.chart(`EUR${cur}=X`, start).then(x => x?.series ?? []));
    const rates = await this.fx.get(key)!;
    const out: PriceSeries = [];
    let i = 0, rate = 0;
    for (const [d, close] of c.series) {
      while (i < rates.length && rates[i][0] <= d) rate = rates[i++][1];
      if (rate > 0) out.push([d, Math.round(close / unit / rate * 1e6) / 1e6]);
    }
    return out.length ? { series: out, splits: c.splits } : null;
  }

  /**
   * Daily closes in EUR from `from` up to yesterday. `stored` are the closes known so far, a listing that does not match them is rejected.
   * Returns the symbol to remember with the instrument, an empty one when Yahoo does not know it.
   */
  async history(inst: Instrument, from: string, today: string, stored: PriceSeries): Promise<{ symbol: string; series: PriceSeries; splits: [string, number][] }> {
    const none = { symbol: '', series: [], splits: [] };
    const known = inst.provider?.yahoo;
    if (known === '' || inst.type === 'derivative') return none;
    // Some days of overlap let the listing be checked against what is stored.
    const load = async (symbol: string, needMatch: boolean) => {
      const r = await this.inEur(symbol, from);
      if (!r) return null;
      const off = deviation(r.series, stored);
      if (off === null ? needMatch : off > TOLERANCE) return null;
      return { symbol, series: r.series.filter(s => s[0] < today), splits: r.splits };
    };
    const fixed = known ?? INDEX[inst.isin] ?? (inst.type === 'crypto' && inst.symbol ? inst.symbol + '-EUR' : undefined);
    if (fixed) return (await load(fixed, false)) ?? { ...none, symbol: known ?? '' };
    // The German ticker is only a guess, so it has to match. The search by ISIN is certain, but often knows only the home listing.
    if (inst.symbol && stored.length) {
      const r = await load(inst.symbol + '.DE', true);
      if (r) return r;
    }
    const hits: string[] = ((await this.get(`/v1/finance/search?q=${inst.isin}&quotesCount=8&newsCount=0`))?.quotes ?? []).map((q: any) => q.symbol).filter(Boolean);
    const rank = (s: string) => { const i = EUR_SUFFIX.findIndex(x => s.endsWith(x)); return i < 0 ? 99 : i; };
    for (const s of hits.sort((a, b) => rank(a) - rank(b)).slice(0, 1)) {
      const r = await load(s, false);
      if (r) return r;
    }
    return none;
  }
}

/** Median relative difference on the latest common days, null with fewer than three of them. */
function deviation(a: PriceSeries, b: PriceSeries): number | null {
  const ref = new Map(b);
  const diffs = a.filter(s => ref.has(s[0])).slice(-15).map(s => Math.abs(s[1] / ref.get(s[0])! - 1)).sort((x, y) => x - y);
  return diffs.length < 3 ? null : diffs[diffs.length >> 1];
}

/** Keeps the stored closes and adds only what lies before and after them. */
export function mergeSeries(stored: PriceSeries, fresh: PriceSeries): PriceSeries {
  if (!stored.length) return fresh;
  const first = stored[0][0], last = stored[stored.length - 1][0];
  return [...fresh.filter(s => s[0] < first), ...stored, ...fresh.filter(s => s[0] > last)];
}
