/** Reads transaction exports of Outbank (CSV, semicolon separated), one or several accounts per file. */

export interface CsvAccount {
  /** Stable key of the account, safe as an account uid. */
  uid: string;
  iban: string;
  bank: string;
  first: string;
  last: string;
  /** Sum of all rows; the balance at the end of the export when the account started empty. */
  sum: number;
  /** Lowest end-of-day total of the rows when counting from zero, and its day; below zero means the account held money before the first row. */
  low: number;
  lowDay: string;
  rows: { id: string; date: string; amount: number; party: string; text: string }[];
}

/** Splits CSV text into records, honouring quoted fields with separators and line breaks inside. */
function records(text: string, sep: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(v => v !== '')) out.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(v => v !== '')) out.push(row);
  return out;
}

/** "1.234,56" and "-8,81"; exports in the English locale write "1,234.56". */
function amountOf(raw: string): number {
  const s = raw.replace(/[^\d.,-]/g, '');
  if (!s) return NaN;
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  return Number(comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''));
}

function dateOf(raw: string): string | null {
  const de = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (de) return `${de[3]}-${de[2].padStart(2, '0')}-${de[1].padStart(2, '0')}`;
  return raw.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}

/** Bank behind a German IBAN, as far as the bank code tells; the fourth digit names the banking group. */
export function bankOfIban(iban: string): string {
  if (!/^DE\d{20}$/.test(iban)) return '';
  const blz = iban.slice(4, 12);
  if (blz.startsWith('200411')) return 'comdirect';
  if (blz.startsWith('50010517')) return 'ING';
  if (blz.startsWith('12030000')) return 'DKB';
  if (blz.startsWith('10011001')) return 'N26';
  return ({ '5': 'Sparkasse', '4': 'Commerzbank', '8': 'Commerzbank', '7': 'Deutsche Bank', '6': 'Volksbank', '9': 'Volksbank' } as Record<string, string>)[blz[3]] ?? '';
}

const pick = (head: string[], ...names: string[]) => head.findIndex(h => names.includes(h.trim().toLowerCase()));

/** Parses an export. Throws with a readable reason when the file is not a transaction list. */
export function parseOutbank(text: string): CsvAccount[] {
  const body = text.replace(/^﻿/, '');
  const firstLine = body.slice(0, body.indexOf('\n') < 0 ? body.length : body.indexOf('\n'));
  const recs = records(body, firstLine.split(';').length >= firstLine.split(',').length ? ';' : ',');
  if (recs.length < 2) throw new Error('Die Datei enthält keine Buchungen.');
  const head = recs[0];
  const col = {
    account: pick(head, 'account', 'konto', 'iban'), date: pick(head, 'date', 'datum', 'buchungstag'), amount: pick(head, 'amount', 'betrag'),
    name: pick(head, 'name'), reason: pick(head, 'reason', 'verwendungszweck', 'zweck'), posting: pick(head, 'posting text', 'buchungstext'), purpose: pick(head, 'purpose code'),
    currency: pick(head, 'currency', 'währung'),
  };
  if (col.account < 0 || col.date < 0 || col.amount < 0) throw new Error('Die Spalten für Konto, Datum und Betrag fehlen. Erwartet wird ein Umsatz-Export aus Outbank.');
  const byAccount = new Map<string, CsvAccount>();
  const seen = new Map<string, number>();
  for (const r of recs.slice(1)) {
    const iban = (r[col.account] ?? '').replace(/\s+/g, '').toUpperCase(), date = dateOf((r[col.date] ?? '').trim()), amount = amountOf(r[col.amount] ?? '');
    if (!iban || !date || !Number.isFinite(amount)) continue;
    if (col.currency >= 0 && r[col.currency] && r[col.currency].trim().toUpperCase() !== 'EUR') throw new Error('Es werden nur Konten in Euro unterstützt.');
    // Rows without an amount are notices of the bank (interest of 0,00 and the like).
    if (Math.abs(amount) < 0.005) continue;
    const key = iban.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 34);
    if (key.length < 4) continue;
    let acc = byAccount.get(key);
    if (!acc) byAccount.set(key, acc = { uid: 'csv-' + key, iban: /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban) ? iban : '', bank: bankOfIban(iban), first: date, last: date, sum: 0, low: 0, lowDay: '', rows: [] });
    const party = (r[col.name] ?? '').trim();
    const text = ((r[col.reason] ?? '').trim() || (col.posting >= 0 ? r[col.posting] : '') || (col.purpose >= 0 ? r[col.purpose] : '') || '').trim();
    // The id follows from the content, so importing the same export twice changes nothing; equal rows of a day are numbered.
    const base = `${acc.uid}:${date}:${Math.round(amount * 100)}:${party}:${text}`.slice(0, 180);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    acc.rows.push({ id: n ? `${base}#${n}` : base, date, amount, party, text });
    acc.sum += amount;
    if (date < acc.first) acc.first = date;
    if (date > acc.last) acc.last = date;
  }
  const out = [...byAccount.values()];
  if (!out.length) throw new Error('Die Datei enthält keine lesbaren Buchungen.');
  for (const a of out) {
    a.sum = Math.round(a.sum * 100) / 100;
    const perDay = new Map<string, number>();
    for (const r of a.rows) perDay.set(r.date, (perDay.get(r.date) ?? 0) + r.amount);
    let run = 0;
    for (const d of [...perDay.keys()].sort()) {
      run += perDay.get(d)!;
      if (run < a.low - 0.005) { a.low = Math.round(run * 100) / 100; a.lowDay = d; }
    }
  }
  return out;
}
