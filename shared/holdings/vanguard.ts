// Complete holdings of Vanguard UCITS ETFs via the public GraphQL endpoint of www.de.vanguard.
import type { Constituent, FetchHoldings } from './types.ts';
import { UA } from './http.ts';

const ENDPOINT = 'https://www.de.vanguard/gpx/graphql';
const PAGE = 1500; // server-side maximum for `limit`
const MAX_PAGES = 10;
// Equity types only: leaves out cash, futures and currency forwards.
const TYPES = ['EQ.STOCK', 'EQ.DRCPT', 'EQ.REIT', 'EQ.ETF', 'EQ.FSH', 'EQ.PREF', 'EQ.PSH', 'EQ.RIGHT', 'EQ.WRT', 'EQ.CONV_PREF', 'MF.MF'];
const ID_QUERY = `query($isins: [String!]) { funds(isins: $isins) { profile { portId } } }`;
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

const gql = async (query: string, variables: unknown): Promise<any> => {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    // x-consumer-id is mandatory; 'de0' is what the German site sends.
    headers: { 'content-type': 'application/json', 'user-agent': UA, 'x-consumer-id': 'de0' },
    body: JSON.stringify({ query, variables }),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || !json.data) throw new Error(`Vanguard: HTTP ${res.status} ${JSON.stringify(json.errors ?? json).slice(0, 200)}`);
  return json.data;
};

/** ISIN -> Vanguard port id. One small request; the id is stable, so cache it. */
export const resolveId = async (isin: string): Promise<string> => {
  const data = await gql(ID_QUERY, { isins: [isin] });
  const portId = data.funds?.[0]?.profile?.portId;
  if (!portId) throw new Error(`Vanguard: unknown ISIN ${isin}`);
  return String(portId);
};

/** Holdings by port id. One request per 1500 rows. */
export const fetchHoldingsById = async (portId: string, isin = portId): Promise<Constituent[]> => {
  const out: Constituent[] = [];
  let key: string | null = null;
  let total = Infinity;
  // Keyset pagination: pass the previous page's lastItemKey until all rows are in.
  for (let page = 0; page < MAX_PAGES && out.length < total; page++) {
    const data = await gql(QUERY, { portIds: [portId], types: TYPES, limit: PAGE, key });
    const h = data.borHoldings?.[0]?.holdings;
    if (!h) throw new Error(`Vanguard: no holdings data for ${isin}`);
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

export const fetchHoldings: FetchHoldings = async (isin) => fetchHoldingsById(await resolveId(isin), isin);
