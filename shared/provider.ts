import type { Instrument, PriceSeries, SearchHit } from './types.ts';

// Quotes and master data come from the public onvista API, addressed by ISIN.
const API = 'https://api.onvista.de/api/v1';
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', Accept: 'application/json' };
const EUR_MARKETS = ['GAT', 'TRO', 'GER', 'LSX', 'STU', 'FRA', 'QUO', 'MUN', 'HAM', 'DUS'];
export const MASTER_VERSION = 4;
const SNAPSHOT: Record<string, string> = { STOCK: 'stocks', FUND: 'funds', DERIVATIVE: 'derivatives', BOND: 'bonds' };

async function get(path: string): Promise<any> {
  const res = await fetch(API + path, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return res.json();
}

const pct = (list: any[] | undefined): Record<string, number> | undefined => {
  if (!list?.length) return undefined;
  const out: Record<string, number> = {};
  for (const e of list) if (e.nameBreakdown && e.investmentPct > 0) out[e.nameBreakdown] = Math.round(e.investmentPct * 100) / 100;
  return out;
};

/** Looks an instrument up by ISIN. Costs up to three requests. */
export async function resolveInstrument(isin: string, fallbackName: string): Promise<Instrument> {
  if (isin.startsWith('CRYPTO-')) {
    const sym = isin.slice(7);
    return { isin, v: MASTER_VERSION, name: fallbackName || sym, type: 'crypto', symbol: sym, priced: true, provider: { entityType: 'CRYPTO', entityValue: sym + 'EUR' } };
  }
  const found = (await get(`/instruments/query?limit=5&searchValue=${encodeURIComponent(isin)}`)).list ?? [];
  const hit = found.find((x: any) => x.isin === isin);
  if (!hit) return { isin, v: MASTER_VERSION, name: fallbackName || isin, type: /^(DE000|CH0)/.test(isin) && /Long|Short|Call|Put|Turbo/i.test(fallbackName) ? 'derivative' : 'other', priced: false };
  const inst: Instrument = {
    isin, v: MASTER_VERSION, name: hit.name, wkn: hit.wkn, symbol: hit.symbol, priced: true,
    type: hit.entityType === 'STOCK' ? 'stock' : hit.entityType === 'FUND' ? (hit.entitySubType === 'ETF' ? 'etf' : 'fund') : hit.entityType === 'DERIVATIVE' ? 'derivative' : hit.entityType === 'BOND' ? 'bond' : 'other',
    provider: { entityType: hit.entityType, entityValue: String(hit.entityValue) },
  };
  const seg = SNAPSHOT[hit.entityType];
  if (!seg) return inst;
  try {
    const snap = await get(`/${seg}/${hit.entityValue}/snapshot`);
    const quotes: any[] = snap.quoteList?.list ?? [];
    // Always pin a EUR listing, the default one is often quoted in USD or GBX.
    const eur = quotes.filter(q => q.isoCurrency === 'EUR');
    const best = EUR_MARKETS.map(c => eur.find(q => q.market?.codeExchange === c)).find(Boolean) ?? eur[0];
    if (best) inst.provider!.idNotation = best.market.idNotation, inst.provider!.market = best.market.name;
    if (snap.company) {
      inst.currency = snap.quote?.isoCurrency ?? quotes[0]?.isoCurrency;
      inst.country = snap.company.nameCountry;
      inst.sector = snap.company.branch?.sector?.name ?? snap.company.branch?.name;
    }
    const divs = (snap.stocksCnFundamentalList?.list ?? []).filter((d: any) => d.cnDps > 0).slice(-5)
      .map((d: any) => ({ label: String(d.label), dps: d.cnDps, ex: d.dateExDividend ? String(d.dateExDividend).slice(0, 10) : undefined }));
    if (divs.length) inst.dividends = divs;
    const splits = (snap.stocksSplitList?.list ?? []).filter((s: any) => s.factor > 0 && s.factor !== 1).map((s: any) => [String(s.dateSplit).slice(0, 10), s.factor] as [string, number]);
    if (splits.length) inst.splits = splits;
    if (snap.fundsDetails) {
      inst.name = snap.fundsDetails.officialName || inst.name;
      inst.sectors = pct(snap.branchFundsBreakdownList?.list);
      inst.countries = pct(snap.countryFundsBreakdownList?.list ?? snap.fundsBreakdownList?.list);
      inst.country = snap.fundsDetails.fundsInvestmentRegion?.name;
      inst.sector = snap.fundsDetails.fundsInvestmentFocus?.name;
      // Look-through data: full country, currency and sector weights plus the largest constituents.
      const bd = await get(`/funds/${hit.entityValue}/breakdowns`).catch(() => null);
      if (bd) {
        inst.sectors = pct(bd.branchBreakdown?.list) ?? inst.sectors;
        inst.countries = pct(bd.countryBreakdown?.list) ?? inst.countries;
        inst.currencies = pct(bd.currencyBreakdown?.list);
        const top = (bd.fundsHoldingList?.list ?? []).filter((h: any) => h.instrument?.name && h.investmentPct > 0)
          .map((h: any) => ({ isin: h.instrument.isin ?? 'NAME-' + h.instrument.name, name: h.instrument.name, pct: Math.round(h.investmentPct * 100) / 100 }));
        if (top.length) inst.holdings = top;
      }
    }
  } catch {
    // Master data is optional, prices still work without it.
  }
  return inst;
}

/** Daily closes from `from` until today. One request. */
export async function fetchHistory(inst: Instrument, from: string): Promise<PriceSeries> {
  const p = inst.provider;
  if (!p) return [];
  const notation = p.idNotation ? `&idNotation=${p.idNotation}` : '';
  const data = await get(`/instruments/${p.entityType}/${p.entityValue}/eod_history?range=Y10&startDate=${from}${notation}`);
  const out: PriceSeries = [];
  if (data.isoCurrency && data.isoCurrency !== 'EUR' && !['INDEX'].includes(p.entityType)) return out;
  const t: number[] = data.datetimeLast ?? [], c: number[] = data.last ?? [];
  for (let i = 0; i < t.length; i++) {
    if (!(c[i] > 0)) continue;
    const day = new Date(t[i] * 1000).toISOString().slice(0, 10);
    if (out.length && out[out.length - 1][0] === day) out[out.length - 1][1] = c[i]; else out.push([day, c[i]]);
  }
  return out;
}

const kind = (x: any) => (x.entityType === 'STOCK' ? 'Aktie' : x.entityType === 'FUND' ? (x.entitySubType === 'ETF' ? 'ETF' : 'Fonds') : x.entityType === 'INDEX' ? 'Index' : x.entityType === 'DERIVATIVE' ? 'Derivat' : x.entityType === 'CRYPTO' ? 'Krypto' : x.entityType === 'BOND' ? 'Anleihe' : 'Sonstiges');

/** Free text search by name, WKN or ISIN. */
export async function searchInstruments(q: string): Promise<SearchHit[]> {
  const list = (await get(`/instruments/query?limit=12&searchValue=${encodeURIComponent(q)}`)).list ?? [];
  return list.filter((x: any) => x.isin && x.entityType !== 'CRYPTO').map((x: any) => ({ isin: x.isin, name: x.name, type: kind(x), wkn: x.wkn, symbol: x.symbol }));
}
