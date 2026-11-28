// Full holdings of iShares UCITS ETFs from the public product-data API behind the UK product pages.
// No login or key needed. The old `<id>.ajax?fileType=csv` download links only return the HTML page now.
import type { Constituent, FetchHoldings } from './types.ts';

/** ISIN -> iShares productId (the number in the product page URL). */
const PRODUCTS: Record<string, number> = {
  IE00B4L5Y983: 251882, // iShares Core MSCI World UCITS ETF
  IE00B4L5YC18: 251858, // iShares MSCI EM UCITS ETF USD (Acc)
  IE00B43HR379: 280507, // iShares S&P 500 Health Care Sector UCITS ETF
  IE00B6R52259: 251850, // iShares MSCI All Country World UCITS ETF
  IE00B1XNHC34: 251911, // iShares Global Clean Energy Transition UCITS ETF
};

export const ISINS = Object.keys(PRODUCTS);

const API = 'https://www.ishares.com/varnish-api/uk-retail01-product-data/product-data/api/v2/get-product-data';
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

type Column = { value?: unknown[] };

export const fetchHoldings: FetchHoldings = async (isin) => {
  const productId = PRODUCTS[isin];
  if (!productId) throw new Error(`iShares: unsupported ISIN ${isin}`);

  // Without asOfDate the API returns the latest published holdings.
  const query = new URLSearchParams({
    appSubType: 'ISHARES',
    appType: 'PRODUCT_PAGE',
    component: 'holdings.all',
    locale: 'en_GB',
    portfolioId: String(productId),
    targetSite: 'ishares-uk',
    userType: 'individual',
    excludeContent: 'true',
    includeConfig: 'false',
  });
  const res = await fetch(`${API}?${query}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`iShares: HTTP ${res.status} for ${isin}`);
  const data = await res.json();

  // The table is column-oriented: one array per column, all of the same length.
  const cols: Record<string, Column> | undefined =
    data?.componentsByNameMap?.holdings?.containersByNameMap?.all?.dataPointsByNameMap;
  const names = cols?.issueName?.value;
  const weights = cols?.holdingPercent?.value;
  if (!cols || !names?.length || names.length !== weights?.length) {
    throw new Error(`iShares: no holdings data for ${isin}`);
  }
  const text = (column: string, i: number): string | undefined => {
    const value = cols[column]?.value?.[i];
    return typeof value === 'string' && value.trim() && value.trim() !== '-' ? value.trim() : undefined;
  };

  const out: Constituent[] = [];
  for (let i = 0; i < names.length; i++) {
    // Skip cash, futures, FX and money market rows; weights stay as published.
    if (text('assetClass', i) !== 'Equity') continue;
    const pct = Number(weights[i]);
    const name = text('issueName', i);
    if (!name || !Number.isFinite(pct)) continue;
    out.push({
      isin: text('isin', i),
      name,
      pct,
      country: text('countryOfRisk', i),
      sector: text('sectorName', i),
      currency: text('marketCurrencyCode', i),
    });
  }
  if (!out.length) throw new Error(`iShares: no equity rows for ${isin}`);
  return out;
};
