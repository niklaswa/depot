// Amundi (incl. former Lyxor) UCITS ETF holdings from the public amundietf.de product API.
// No login or key. One POST per fund returns the full daily basket (the product page uses the same call).
//
// Physical funds: the basket is the real portfolio (equities plus small cash/future rows, sum = 100 %).
// Swap-based funds: Amundi only publishes the substitute basket (unrelated stocks held as collateral)
// and the index TOP 10; the full index composition is not on the site. fetchHoldings therefore throws
// for them instead of returning a misleading list. Use fetchBasket to get the raw basket anyway.
import type { Constituent, FetchHoldings } from './types.ts';
import { UA } from './http.ts';

const ENDPOINT = 'https://www.amundietf.de/mapi/ProductAPI/getProductsData';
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
  const res = await fetch(ENDPOINT, {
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
  const product = ((await res.json()) as any).products?.[0];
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
    name: product.characteristics?.SHARE_MARKETING_NAME ?? isin,
    synthetic: /swap|indirect/i.test(product.characteristics?.FUND_REPLICATION_METHODOLOGY ?? ''),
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
