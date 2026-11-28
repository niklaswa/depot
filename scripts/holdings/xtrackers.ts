// Xtrackers (DWS) UCITS ETFs: full constituent list from the public Excel export on etf.dws.com.
import * as XLSX from 'xlsx';
import type { Constituent, FetchHoldings } from './types.ts';

export const ISINS = ['IE00BTJRMP35', 'LU0274211480'];

// GBR/ENG gives English labels; the export works for any Xtrackers ISIN (redirects to etf.deutsche-am.com).
const url = (isin: string) => `https://etf.dws.com/etfdata/export/GBR/ENG/excel/product/constituent/${isin}/`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
// Rows that are not securities.
const SKIP_TYPES = new Set(['cash', 'future']);
// Below this weight (in percent) a row is a rounding leftover or a written-off position.
const MIN_PCT = 1e-5;

const text = (v: unknown): string | undefined => {
  const s = String(v ?? '').trim();
  return s && s !== '-' && s.toLowerCase() !== 'unknown' ? s : undefined;
};

export const fetchHoldings: FetchHoldings = async (isin) => {
  const res = await fetch(url(isin), { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Xtrackers ${isin}: HTTP ${res.status}`);
  const wb = XLSX.read(new Uint8Array(await res.arrayBuffer()), { type: 'array' });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true });
  // A disclaimer and an empty row precede the table, so locate the header row.
  const head = rows.findIndex((r) => r.includes('ISIN') && r.includes('Weighting'));
  if (head < 0) throw new Error(`Xtrackers ${isin}: no constituent table in export`);
  const col = (name: string) => rows[head].indexOf(name);
  const [cName, cIsin, cCountry, cCurrency, cType, cSector, cWeight] =
    ['Name', 'ISIN', 'Country', 'Currency', 'Type of Security', 'Industry Classification', 'Weighting'].map(col);

  const out: Constituent[] = [];
  for (const r of rows.slice(head + 1)) {
    const weight = r[cWeight]; // "N/A" for suspended or written-off positions
    if (typeof weight !== 'number' || SKIP_TYPES.has(String(r[cType] ?? '').toLowerCase())) continue;
    const id = text(r[cIsin]);
    const name = text(r[cName]) ?? id;
    if (!name) continue;
    out.push({
      isin: id && /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(id) ? id : undefined, // drops placeholders like ___ACI25YJB7
      name,
      pct: weight,
      country: text(r[cCountry]),
      sector: text(r[cSector]),
      currency: text(r[cCurrency]),
    });
  }
  // Weights are published as fractions (0.0562); convert to percent unless they already are.
  const factor = out.reduce((s, c) => s + c.pct, 0) <= 1.5 ? 100 : 1;
  const result = out.map((c) => ({ ...c, pct: c.pct * factor })).filter((c) => c.pct >= MIN_PCT);
  if (!result.length) throw new Error(`Xtrackers ${isin}: export contains no holdings`);
  return result;
};
