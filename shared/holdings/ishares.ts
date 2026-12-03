// Full holdings of iShares UCITS ETFs from the public product-data API behind the UK product pages.
// The product id is looked up by ISIN in the product screener list of the same site. No login or key.
import type { Constituent, FetchHoldings } from './types.ts';
import { UA, text } from './http.ts';

const BASE = 'https://www.ishares.com/varnish-api';
// All iShares products of the UK site keyed by product id (about 0.8 MB gzipped, 4 MB of JSON).
const SCREENER = `${BASE}/blk-product-screener-server/api/v1/product-screener/product-data?country=gb&language=en&siteName=ishares-uk&userType=individual`;
const API = `${BASE}/uk-retail01-product-data/product-data/api/v2/get-product-data`;
const HEADERS = { 'User-Agent': UA, Accept: 'application/json' };

type Column = { value?: unknown[] };

/** ISIN -> iShares product id (the number in the product page URL). Costs one big request, so cache the result. */
export const resolveId = async (isin: string): Promise<string> => {
  if (!/^[A-Z0-9]{12}$/.test(isin)) throw new Error(`iShares: invalid ISIN ${isin}`);
  const res = await fetch(SCREENER, { headers: HEADERS });
  if (!res.ok) throw new Error(`iShares: product list HTTP ${res.status}`);
  const body = await res.text();
  // Scan the text instead of parsing 4 MB of JSON. Keys are sorted, so portfolioId follows isin in the same object.
  const at = body.indexOf(`"isin":"${isin}"`);
  if (at >= 0) {
    const rest = body.slice(at + 8, at + 4000);
    const id = /"portfolioId":(\d+)/.exec(rest);
    if (id && !rest.slice(0, id.index).includes('"isin":')) return id[1];
  }
  // Fallback when the layout changed: parse and search.
  if (at >= 0) {
    const all = JSON.parse(body) as Record<string, { isin?: string }>;
    for (const id in all) if (all[id]?.isin === isin) return id;
  }
  throw new Error(`iShares: unknown ISIN ${isin}`);
};

/** Holdings by product id. One request. */
export const fetchHoldingsById = async (productId: string, isin = productId): Promise<Constituent[]> => {
  // Without asOfDate the API returns the latest published holdings.
  const query = new URLSearchParams({
    appSubType: 'ISHARES',
    appType: 'PRODUCT_PAGE',
    component: 'holdings.all',
    locale: 'en_GB',
    portfolioId: productId,
    targetSite: 'ishares-uk',
    userType: 'individual',
    excludeContent: 'true',
    includeConfig: 'false',
  });
  const res = await fetch(`${API}?${query}`, { headers: HEADERS });
  if (!res.ok) throw new Error(`iShares: HTTP ${res.status} for ${isin}`);
  const data: any = await res.json();

  // The table is column-oriented: one array per column, all of the same length.
  const cols: Record<string, Column> | undefined =
    data?.componentsByNameMap?.holdings?.containersByNameMap?.all?.dataPointsByNameMap;
  const names = cols?.issueName?.value;
  const weights = cols?.holdingPercent?.value;
  if (!cols || !names?.length || names.length !== weights?.length) {
    throw new Error(`iShares: no holdings data for ${isin}`);
  }
  const cell = (column: string, i: number) => text(cols[column]?.value?.[i]);

  const out: Constituent[] = [];
  for (let i = 0; i < names.length; i++) {
    // Skip cash, futures, FX and money market rows; weights stay as published.
    if (cell('assetClass', i) !== 'Equity') continue;
    const pct = Number(weights[i]);
    const name = cell('issueName', i);
    if (!name || !Number.isFinite(pct)) continue;
    out.push({
      isin: cell('isin', i),
      name,
      pct,
      country: cell('countryOfRisk', i),
      sector: cell('sectorName', i),
      currency: cell('marketCurrencyCode', i),
    });
  }
  if (!out.length) throw new Error(`iShares: no equity rows for ${isin}`);
  return out;
};

export const fetchHoldings: FetchHoldings = async (isin) => fetchHoldingsById(await resolveId(isin), isin);
