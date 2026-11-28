// Complete holdings of VanEck UCITS ETFs via the JSON dataset behind the product page's holdings table.
import type { Constituent, FetchHoldings } from './types.ts';

// ISIN -> ids of the <ve-holdingsblock> on the product page (data-blockid / data-pageid) and VanEck's internal ticker.
const FUNDS: Record<string, { blockId: number; pageId: number; ticker: string }> = {
  // Video Gaming and eSports UCITS ETF (ESPO), https://www.vaneck.com/de/de/anlagen/esports-etf/
  IE00BYWQWR46: { blockId: 194724, pageId: 233153, ticker: 'UCTESPO' },
};
export const ISINS = Object.keys(FUNDS);

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

interface Row {
  HoldingName: string;
  ISIN: string;
  Weight: string;
  Country: string;
  Sector: string;
  CurrencyCode: string;
  AssetClass: string;
}

export const fetchHoldings: FetchHoldings = async (isin) => {
  const fund = FUNDS[isin];
  if (!fund) throw new Error(`VanEck: unsupported ISIN ${isin}`);
  const url = `https://www.vaneck.com/Main/HoldingsBlock/GetDataset/?blockId=${fund.blockId}&pageId=${fund.pageId}&ticker=${fund.ticker}`;
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
  if (!res.ok) throw new Error(`VanEck: HTTP ${res.status} for ${isin}`);
  const rows: Row[] = (await res.json()).Holdings ?? [];
  // Drop the "Other/Cash" remainder row, it is not a constituent.
  const out: Constituent[] = rows
    .filter((r) => r.AssetClass !== 'Cash')
    .map((r) => ({
      isin: r.ISIN || undefined,
      name: r.HoldingName,
      pct: Number(r.Weight.replace(/,/g, '')),
      country: r.Country || undefined,
      sector: r.Sector || undefined,
      currency: r.CurrencyCode || undefined,
    }));
  if (out.length === 0) throw new Error(`VanEck: no holdings for ${isin}`);
  return out;
};
