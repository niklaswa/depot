// Amundi (incl. former Lyxor) UCITS ETF holdings from the public amundietf.de product API.
// No login or key. One POST per fund returns the full daily basket (the product page uses the same call).
//
// Physical funds: the basket is the real portfolio (equities plus small cash/future rows, sum = 100 %).
// Swap-based funds: Amundi only publishes the substitute basket (unrelated stocks held as collateral)
// and the index TOP 10; the full index composition is not on the site. fetchHoldings therefore throws
// for them instead of returning a misleading list. Use fetchBasket to get the raw basket anyway.
import type { Constituent, FetchHoldings } from './types.ts';

/** Physically replicated funds, verified to return the full portfolio. */
export const ISINS = ['LU0908500753', 'LU1861132840', 'FR0010717090'];
/** Swap-based funds: only the substitute basket is available, fetchHoldings throws. */
export const SWAP_ISINS = ['LU0533033667', 'LU1841731745'];

const URL = 'https://www.amundietf.de/mapi/ProductAPI/getProductsData';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const FIELDS = ['date', 'type', 'bbg', 'isin', 'name', 'weight', 'quantity', 'currency', 'sector', 'country', 'countryOfRisk'];

export interface Basket {
  name: string;
  /** True for swap-based funds, where rows are the substitute basket, not the index exposure. */
  synthetic: boolean;
  /** Position date as published, YYYY-MM-DD. */
  date?: string;
  rows: Constituent[];
}

/** Returns the basket exactly as published, for physical and swap-based funds alike. */
export const fetchBasket = async (isin: string): Promise<Basket> => {
  const res = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      context: { countryCode: 'DEU', languageCode: 'de', userProfileName: 'RETAIL' },
      productIds: [isin],
      productType: 'PRODUCT',
      characteristics: ['ISIN', 'SHARE_MARKETING_NAME', 'FUND_REPLICATION_METHODOLOGY'],
      composition: { compositionFields: FIELDS },
    }),
  });
  if (!res.ok) throw new Error(`Amundi ${isin}: HTTP ${res.status}`);
  const product = (await res.json()).products?.[0];
  const data: any[] = product?.composition?.compositionData ?? [];
  if (!data.length) throw new Error(`Amundi ${isin}: no composition data`);
  const rows = data.map((d): Constituent => {
    const c = d.compositionCharacteristics;
    return {
      isin: c.isin || undefined,
      // Cash rows come without a name.
      name: c.name || c.type,
      pct: c.weight * 100,
      country: c.countryOfRisk || c.country || undefined,
      sector: c.sector || undefined,
      currency: c.currency || undefined,
    };
  });
  return {
    name: product.characteristics.SHARE_MARKETING_NAME,
    synthetic: /swap|indirect/i.test(product.characteristics.FUND_REPLICATION_METHODOLOGY ?? ''),
    date: data[0].compositionCharacteristics.date,
    rows,
  };
};

export const fetchHoldings: FetchHoldings = async (isin) => {
  const basket = await fetchBasket(isin);
  if (basket.synthetic) {
    throw new Error(`Amundi ${isin} (${basket.name}) is swap-based: only the substitute basket is published, not the index constituents`);
  }
  return basket.rows;
};

// Inline test: node scripts/holdings/amundi.ts
if (import.meta.main) {
  for (const isin of [...ISINS, ...SWAP_ISINS]) {
    const b = await fetchBasket(isin);
    const sum = b.rows.reduce((s, r) => s + r.pct, 0);
    console.log(`${isin} ${b.name} | ${b.synthetic ? 'SWAP BASKET' : 'physical'} | ${b.date} | n=${b.rows.length} sum=${sum.toFixed(2)}`);
    console.table(b.rows.slice(0, 3));
    await fetchHoldings(isin).catch((e) => console.log(`fetchHoldings: ${e.message}`));
    await new Promise((r) => setTimeout(r, 500));
  }
}
