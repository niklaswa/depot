// Complete holdings of VanEck UCITS ETFs via the JSON dataset behind the product page's holdings table.
// The dataset is addressed by VanEck's internal ticker, which the fund explorer list maps from the ISIN.
import type { Constituent, FetchHoldings } from './types.ts';
import { UA } from './http.ts';

const BASE = 'https://www.vaneck.com/Main';
// The dataset endpoint wants the ids of any existing <ve-holdingsblock>; these are from the ESPO product page
// and work for every ticker. If VanEck removes that block, read data-blockid / data-pageid from a product page.
const BLOCK_ID = 194724;
const PAGE_ID = 233153;
// Page id of the German fund explorer (/de/de/fundlisting/overview/etfs/), required by the list endpoint.
const LIST_PAGE_ID = 166588;
// Country preference the site sets on the first visit; without it every request is redirected to a cookie check.
const COOKIE = 've-country=current%3Dde%26previous%3D';

interface Fund { FundID: string; ISIN: string }
interface Row {
  HoldingName: string;
  ISIN: string;
  Weight: string;
  Country: string;
  Sector: string;
  CurrencyCode: string;
  AssetClass: string;
}

/** ISIN -> VanEck internal ticker (e.g. UCTESPO). One request of about 20 KB; cache the result. */
export const resolveId = async (isin: string): Promise<string> => {
  const filterJson = JSON.stringify({
    InvType: 'all', AssetClass: [], Funds: [], ShareClass: [], TableType: 'search',
    CurrentPageId: String(LIST_PAGE_ID), CountryIso: 'de', LanguageIso: 'de', InvestorType: 'retail',
  });
  const res = await fetch(`${BASE}/FundListingUcits/GetFundData/`, {
    method: 'POST',
    headers: { 'user-agent': UA, accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded', cookie: COOKIE },
    body: new URLSearchParams({ filterJson }).toString(),
    redirect: 'manual',
  });
  if (!res.ok) throw new Error(`VanEck: fund list HTTP ${res.status}`);
  const funds: Fund[] = ((await res.json()) as any).Result?.FundSet ?? [];
  const fund = funds.find((f) => f.ISIN === isin);
  if (!fund?.FundID) throw new Error(`VanEck: unknown ISIN ${isin}`);
  return fund.FundID;
};

/** Holdings by internal ticker. One request. */
export const fetchHoldingsById = async (ticker: string, isin = ticker): Promise<Constituent[]> => {
  const url = `${BASE}/HoldingsBlock/GetDataset/?blockId=${BLOCK_ID}&pageId=${PAGE_ID}&ticker=${encodeURIComponent(ticker)}`;
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
  if (!res.ok) throw new Error(`VanEck: HTTP ${res.status} for ${isin}`);
  const rows: Row[] = ((await res.json()) as any).Holdings ?? [];
  // Drop the "Other/Cash" remainder row, it is not a constituent.
  const out: Constituent[] = rows
    .filter((r) => r.AssetClass !== 'Cash')
    .map((r) => ({
      isin: r.ISIN || undefined,
      name: r.HoldingName,
      pct: Number(String(r.Weight ?? '').replace(/,/g, '')),
      country: r.Country || undefined,
      sector: r.Sector || undefined,
      currency: r.CurrencyCode || undefined,
    }))
    .filter((c) => c.name && Number.isFinite(c.pct));
  if (out.length === 0) throw new Error(`VanEck: no holdings for ${isin}`);
  return out;
};

export const fetchHoldings: FetchHoldings = async (isin) => fetchHoldingsById(await resolveId(isin), isin);
