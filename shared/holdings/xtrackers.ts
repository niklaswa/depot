// Xtrackers (DWS) UCITS ETFs: full constituent list from the public CSV export on etf.dws.com.
// Works for any Xtrackers ISIN with one request (plus a redirect to etf.deutsche-am.com). No XLSX needed.
// Swap-based funds only publish their substitute basket here; the CSV does not say so, callers must check the fund name.
import type { Constituent, FetchHoldings } from './types.ts';
import { UA, text } from './http.ts';

// GBR/ENG gives English labels.
const url = (isin: string) => `https://etf.dws.com/etfdata/export/GBR/ENG/csv/product/constituent/${isin}/`;
// Below this weight (in percent) a row is a rounding leftover or a written-off position.
const MIN_PCT = 1e-5;
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/;

export const fetchHoldings: FetchHoldings = async (isin) => {
  if (!ISIN.test(isin)) throw new Error(`Xtrackers: invalid ISIN ${isin}`);
  const res = await fetch(url(isin), { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Xtrackers ${isin}: HTTP ${res.status}`);
  // Semicolon separated, no quoting, one header line.
  const lines = (await res.text()).replace(/^﻿/, '').split(/\r?\n/);
  const head = lines[0]?.split(';').map((h) => h.trim()) ?? [];
  const col = (name: string) => head.indexOf(name);
  const [cIsin, cName, cCountry, cCurrency, cWeight] =
    ['Constituent ISIN', 'Constituent Name', 'Constituent Country', 'Constituent Currency ISO Code', 'Constituent Weighting'].map(col);
  // The last header carries a trailing dot in some exports.
  const cSector = head.findIndex((h) => h.startsWith('Constituent Industry Classification Name'));
  if (cIsin < 0 || cName < 0 || cWeight < 0) throw new Error(`Xtrackers ${isin}: no constituent table in export`);

  const out: Constituent[] = [];
  for (let n = 1; n < lines.length; n++) {
    const r = lines[n].split(';');
    if (r.length < head.length) continue;
    const id = r[cIsin]?.trim() ?? '';
    // Cash balances are published as _CURRENCYxxx rows.
    if (id.startsWith('_CURRENCY')) continue;
    const weight = r[cWeight]?.trim();
    const pct = weight ? Number(weight) : NaN; // empty or "N/A" for suspended positions
    const name = text(r[cName]) ?? text(id);
    if (!name || !Number.isFinite(pct)) continue;
    out.push({
      isin: ISIN.test(id) ? id : undefined, // drops placeholders like ___ACI25YJB7 (futures, unlisted lines)
      name,
      pct,
      country: text(r[cCountry]),
      sector: cSector >= 0 ? text(r[cSector]) : undefined,
      currency: text(r[cCurrency]),
    });
  }
  // Weights are published as fractions (0.0562); convert to percent unless they already are.
  const factor = out.reduce((s, c) => s + c.pct, 0) <= 1.5 ? 100 : 1;
  const result = out.map((c) => ({ ...c, pct: c.pct * factor })).filter((c) => c.pct >= MIN_PCT);
  if (!result.length) throw new Error(`Xtrackers ${isin}: export contains no holdings`);
  return result;
};
