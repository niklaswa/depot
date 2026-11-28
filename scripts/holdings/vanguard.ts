// Complete holdings of Vanguard UCITS ETFs via the public GraphQL endpoint of www.de.vanguard.
import type { Constituent, FetchHoldings } from './types.ts';

// ISIN -> Vanguard port id (see the product page URL on www.de.vanguard).
const PORT_IDS: Record<string, string> = {
  IE00B8GKDB10: '9506', // FTSE All-World High Dividend Yield UCITS ETF USD Distributing (VHYL)
};
export const ISINS = Object.keys(PORT_IDS);

const ENDPOINT = 'https://www.de.vanguard/gpx/graphql';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const PAGE = 1500; // server-side maximum for `limit`
const MAX_PAGES = 10;
// Equity types only: leaves out cash, futures and currency forwards.
const TYPES = ['EQ.STOCK', 'EQ.DRCPT', 'EQ.REIT', 'EQ.ETF', 'EQ.FSH', 'EQ.PREF', 'EQ.PSH', 'EQ.RIGHT', 'EQ.WRT', 'EQ.CONV_PREF', 'MF.MF'];
const QUERY = `query($portIds: [String!]!, $types: [String!], $limit: Float, $key: String) {
  borHoldings(portIds: $portIds) {
    holdings(limit: $limit, lastItemKey: $key, securityTypes: $types) {
      totalHoldings lastItemKey
      items { issuerName isin marketValuePercentage bloombergIsoCountry icbIndustryDescription }
    }
  }
}`;

interface Item {
  issuerName: string;
  isin: string | null;
  marketValuePercentage: number | null;
  bloombergIsoCountry: string | null;
  icbIndustryDescription: string | null;
}

export const fetchHoldings: FetchHoldings = async (isin) => {
  const portId = PORT_IDS[isin];
  if (!portId) throw new Error(`Vanguard: unsupported ISIN ${isin}`);
  const out: Constituent[] = [];
  let key: string | null = null;
  let total = Infinity;
  // Keyset pagination: pass the previous page's lastItemKey until all rows are in.
  for (let page = 0; page < MAX_PAGES && out.length < total; page++) {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      // x-consumer-id is mandatory; 'de0' is what the German site sends.
      headers: { 'content-type': 'application/json', 'user-agent': UA, 'x-consumer-id': 'de0' },
      body: JSON.stringify({ query: QUERY, variables: { portIds: [portId], types: TYPES, limit: PAGE, key } }),
    });
    const json = await res.json();
    const h = json.data?.borHoldings?.[0]?.holdings;
    if (!res.ok || !h) throw new Error(`Vanguard: HTTP ${res.status} ${JSON.stringify(json.errors ?? json).slice(0, 300)}`);
    for (const i of h.items as Item[]) {
      out.push({
        isin: i.isin ?? undefined,
        name: i.issuerName,
        pct: i.marketValuePercentage ?? 0,
        country: i.bloombergIsoCountry ?? undefined,
        sector: i.icbIndustryDescription ?? undefined,
      });
    }
    total = h.totalHoldings;
    key = h.lastItemKey;
    if (!key || h.items.length === 0) break;
  }
  if (out.length === 0) throw new Error(`Vanguard: no holdings for ${isin}`);
  return out;
};
