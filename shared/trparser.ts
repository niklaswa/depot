import type { Activity, ActivityType, TaxMeta } from './types.ts';

export type ParsedActivity = Omit<Activity, 'id' | 'source'>;

export interface ParsedDoc {
  status: 'ok' | 'ignored' | 'unknown';
  title: string;
  /** Stable identity of the document, equal for two downloads of the same document. */
  key: string;
  activities: ParsedActivity[];
  /** Where the activities come from, Trade Republic when unset. */
  source?: 'cd-pdf';
  /** Set when a booking is spread over two documents sharing a reference. */
  pair?: { ref: string; role: 'receipt' | 'tax' };
  /** ISINs by WKN the document states. */
  wkn?: Record<string, string>;
}

const ISIN = /\b([A-Z]{2}[A-Z0-9]{9}\d)\b/;
const QTY = /(-?[\d.,]+)\s*(?:Stk\.|Stücke|Stück)/;
const TAX_LINE = /Kapitalertrag|Solidarit|Kirchensteuer|Quellensteuer|Finanztransaktion/i;
const MONEY = /(-?\d[\d.,]*)\s*(EUR|USD|GBP|CHF|CAD|JPY|DKK|SEK|NOK|HKD|AUD|PLN|€)/g;

const TITLES: [RegExp, string][] = [
  [/^WERTPAPIERABRECHNUNG( SPARPLAN| SAVEBACK)?$/, 'trade'],
  [/^ABRECHNUNG CRYPTOGESCHÄFT$/, 'trade'],
  [/^(DIVIDENDE|AUSSCHÜTTUNG|STORNIERUNG DER DIVIDENDE|REKLASSIFIZIERUNG US-AUSSCHÜTTUNGEN|REKLASSIFIERZUNG US-DIVIDENDE|REKLASSIFIZIERUNG US-DIVIDENDE)$/, 'dividend'],
  [/^(TILGUNG|AUSBUCHUNG|ÜBERNAHME-\/ABFINDUNGSANGEBOT)$/, 'removal'],
  [/^DEPOTÜBERTRAG (EINGEHEND|AUSGEHEND)$/, 'transfer'],
  [/^VORABPAUSCHALE$/, 'prepayment'],
  [/^(STEUERLICHE OPTIMIERUNG|STEUERKORREKTUR|STEUERABRECHNUNG)$/, 'tax'],
  [/^ABRECHNUNG ZINSEN$/, 'interest'],
  [/^CRYPTO JAHRESAUSZUG$/, 'cryptoyear'],
];

class Num {
  german: boolean;
  constructor(german: boolean) { this.german = german; }
  parse(raw: string): number {
    let s = raw.replace(/\s/g, '');
    const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
    if (c > -1 && d > -1) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (c > -1) s = s.replace(',', '.');
    else if (this.german && /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    return parseFloat(s);
  }
}

const isoDate = (d: string) => (/^\d{4}-\d\d-\d\d$/.test(d) ? d : d.slice(6, 10) + '-' + d.slice(3, 5) + '-' + d.slice(0, 2));
const DATE = /(\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2})/;
const round = (v: number, p = 6) => Math.round(v * 10 ** p) / 10 ** p;

function hash(s: string): string {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

export function parseTradeRepublic(text: string): ParsedDoc {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  let kind = '', titleIdx = -1;
  for (let i = 0; i < lines.length && i < 40 && !kind; i++)
    for (const [re, k] of TITLES) if (re.test(lines[i])) { kind = k; titleIdx = i; break; }
  if (!kind) {
    const known = /TRADE REPUBLIC/i.test(text);
    return { status: known ? 'ignored' : 'unknown', title: '', key: '', activities: [] };
  }
  const title = lines[titleIdx];
  const num = new Num(/\d,\d{2,}\s*(EUR|USD|€)/.test(text));
  const header = lines.slice(0, titleIdx).join(' ');
  const docDate = isoDate((header.match(/DATUM\D{0,60}?(\d{2}\.\d{2}\.\d{4})/) ?? header.match(DATE) ?? ['', '01.01.1970'])[1]);
  const execId = header.match(/AUSFÜHRUNG\s+([0-9a-f]{4}-[0-9a-f]{4})/)?.[1]
    ?? header.match(/([0-9a-f]{4}-[0-9a-f]{4})\s+AUSFÜHRUNG/)?.[1];

  // Body without the legal footer, which changes between downloads of the same document.
  let end = lines.findIndex((l, i) => i > titleIdx && /maschinell erstellt|^Trade Republic Bank GmbH|verwahrung|Sammelverwahrung|Wertpapierrechnung/i.test(l));
  if (end < 0) end = lines.length;
  const body = lines.slice(titleIdx, end);
  const key = execId ? `x:${docDate}:${execId}` : 'h:' + hash(docDate + '|' + body.join('|'));

  const section = (start: RegExp, stop: RegExp, from = 0): string[] => {
    const a = body.findIndex((l, i) => i >= from && start.test(l));
    if (a < 0) return [];
    let b = body.findIndex((l, i) => i > a && stop.test(l));
    if (b < 0) b = body.length;
    return body.slice(a + 1, b);
  };
  const money = (s: string) => [...s.matchAll(MONEY)].map(m => ({ v: num.parse(m[1]), cur: m[2] === '€' ? 'EUR' : m[2] }));
  const lastNum = (s: string) => {
    const m = s.replace(/[A-Z]{2}\d{20}/, '').replace(DATE, '').match(/-?\d[\d.,]*/g);
    return m ? num.parse(m[m.length - 1]) : NaN;
  };

  const overview = section(/^ÜBERSICHT$/, /^(POSITION|NR\.|WERTPAPIER|VERMÖGENSWERT)\b/).join(' ');
  const position = section(/^POSITION ANZAHL/, /^(GESAMT|ABRECHNUNG|BUCHUNG|STEUERKORREKTUR|VORABPAUSCHALE)\b/);
  const posText = position.join(' ');
  const posTotal = body.find((l, i) => /^GESAMT\b/.test(l) && i > body.findIndex(x => /^POSITION ANZAHL/.test(x)));
  const costs = section(/^(ABRECHNUNG|RECHNUNG|STEUERKORREKTUR)$/, /^BUCHUNG$/);
  const bookingLines = section(/^BUCHUNG$/, /^$/);
  const bookingLine = bookingLines.find(l => /[A-Z]{2}\d{20}/.test(l)) ?? '';
  const booking = bookingLine ? lastNum(bookingLine) : NaN;
  const bookingDate = bookingLine.replace(/[A-Z]{2}\d{20}/, '').match(DATE)?.[1];

  let fee = 0, tax = 0, fx = 1;
  for (const l of costs) {
    const fxm = l.match(/([\d.,]+)\s*[A-Z]{3}\/[A-Z]{3}/);
    if (fxm && /^Zwischensumme/.test(l)) fx = num.parse(fxm[1]);
    if (/^(GESAMT|Gesamt|Zwischensumme|POSITION|NR\.|Kurswert|Besteuerungsgrundlage)/.test(l.replace(/^\d+ /, ''))) continue;
    if (!/^[A-Za-zÄÖÜäöü]/.test(l)) continue;
    const m = money(l.replace(/[\d.,]+\s*[A-Z]{3}\/[A-Z]{3}/, ''));
    if (!m.length) continue;
    const { v, cur } = m[m.length - 1];
    const eur = cur === 'EUR' ? v : v / (fxOf(costs, num) || 1);
    if (TAX_LINE.test(l)) tax -= eur; else fee -= eur;
  }

  const isin = posText.match(ISIN)?.[1] ?? body.join(' ').replace(/[A-Z]{2}\d{20}/g, '').match(ISIN)?.[1] ?? null;
  const qtyMatch = posText.match(QTY);
  const shares = qtyMatch ? num.parse(qtyMatch[1]) : 0;
  const nameOf = (ls: string[]) => {
    const parts: string[] = [];
    for (const l of ls) {
      if (/^(ISIN:?\s*)?[A-Z]{2}[A-Z0-9]{9}\d$/.test(l)) break;
      let s = l;
      const q = s.match(QTY);
      if (q) s = s.slice(0, q.index);
      s = s.replace(/\s-?\d[\d.,]*\s*([A-Z]{3}|€)\s*$/g, '').trim();
      if (s) parts.push(s);
    }
    return parts.join(' ').trim();
  };
  const base = { isin, name: nameOf(position), doc: title, fee: round(fee, 2), tax: round(tax, 2) };
  const acts: ParsedActivity[] = [];
  const meta = taxMeta(lines, num);
  const done = (): ParsedDoc => {
    if (meta) for (const a of acts) a.meta = meta;
    return { status: acts.length ? 'ok' : 'ignored', title, key, activities: acts };
  };

  if (kind === 'trade') {
    const crypto = /CRYPTO/.test(title);
    const amount = posTotal ? money(posTotal)[0]?.v : NaN;
    if (!shares || !Number.isFinite(amount)) return { status: 'unknown', title, key, activities: [] };
    const sell = /Verkauf|\bSELL\b/i.test(overview) || (!/Kauf|BUY|Sparplan|Saveback|Zeichnung/i.test(overview) && booking > 0);
    const dt = overview.match(/(\d{2}\.\d{2}\.\d{4})\D{1,12}(\d{2}:\d{2})/);
    let day = isoDate(dt?.[1] ?? overview.match(DATE)?.[1] ?? docDate);
    if (day > docDate) day = docDate;
    if (bookingDate && isoDate(bookingDate) < day) day = isoDate(bookingDate);
    let name = base.name, id = isin;
    if (crypto) {
      const sym = name.match(/\(([A-Z0-9]+)\)/)?.[1] ?? name.toUpperCase();
      id = 'CRYPTO-' + sym;
      name = name.replace(/\s*\([A-Z0-9]+\)/, '');
    }
    let note: string | undefined;
    if (/SAVEBACK/.test(title)) note = 'Saveback';
    else if (/SPARPLAN/.test(title)) note = 'Sparplan';
    else if (/Zeichnung/.test(overview)) note = 'IPO';
    acts.push({ ...base, isin: id, name, type: sell ? 'sell' : 'buy', date: day + 'T' + (dt?.[2] ?? '12:00'), shares, price: round(amount / shares), amount, note });
    return done();
  }

  if (kind === 'dividend' && !/Ausbuchung/.test(body.join(' '))) {
    const costStart = body.findIndex(l => /^(ABRECHNUNG|STEUERKORREKTUR)$/.test(l));
    let gross: { v: number; cur: string } | undefined = posTotal && (costStart < 0 || body.indexOf(posTotal) < costStart) ? money(posTotal)[0] : undefined;
    if (!gross) gross = money(costs.find(l => /^Zwischensumme/.test(l)) ?? '')[0];
    if (!gross || !Number.isFinite(booking)) return { status: 'unknown', title, key, activities: [] };
    const rate = fxOf(costs, num) || 1;
    if (body.includes('STEUERKORREKTUR')) {
      // Correction receipts repeat the gross amount and only move taxes.
      const delta = round(booking - (gross.cur === 'EUR' ? gross.v : gross.v / rate), 2);
      acts.push({ ...base, type: 'tax', date: isoDate(bookingDate ?? docDate) + 'T12:00', shares: 0, price: null, amount: 0, fee: 0, tax: -delta, note: 'Steuerkorrektur Dividende' });
      return done();
    }
    const amount = round(gross.cur === 'EUR' ? gross.v : gross.v / rate, 2);
    const day = isoDate(bookingDate ?? docDate);
    acts.push({ ...base, type: 'dividend', date: day + 'T12:00', shares, price: shares ? round(amount / shares) : null, amount, fee: 0, tax: round(amount - booking, 2), note: /STORNIERUNG/.test(title) ? 'Storno' : /REKLASS/.test(title) ? 'Reklassifizierung' : undefined });
    return done();
  }

  if (kind === 'removal' || kind === 'dividend' || kind === 'transfer') {
    const rows = section(/^NR\. BUCHUNG/, /^(ABRECHNUNG|BUCHUNG)$/);
    const text = rows.join(' ');
    const q = text.match(QTY);
    const id = text.match(ISIN)?.[1] ?? null;
    if (!q || !id) return { status: 'unknown', title, key, activities: [] };
    const sh = num.parse(q[1]);
    const name = nameOf(rows).replace(/^\d+\s+/, '').replace(/\b\d+ (Ausbuchung|Tilgung|Depotübertrag (eingehend|ausgehend))\b/g, '').replace(/^(Ausbuchung|Tilgung|Depotübertrag (eingehend|ausgehend))\s*/, '').replace(/\s+/g, ' ').trim();
    if (kind === 'transfer') {
      const out = /AUSGEHEND/.test(title);
      acts.push({ ...base, isin: id, name, type: out ? 'transfer_out' : 'transfer_in', date: docDate + 'T12:00', shares: sh, price: null, amount: 0, fee: 0, tax: 0 });
      return done();
    }
    const valueLine = costs.find(l => /Kurswert|Zwischensumme/.test(l));
    let amount = valueLine ? money(valueLine)[0]?.v ?? lastNum(valueLine) : Number.isFinite(booking) ? booking + tax + fee : 0;
    if (!Number.isFinite(amount)) amount = 0;
    acts.push({ ...base, isin: id, name, type: 'sell', date: isoDate(bookingDate ?? docDate) + 'T12:00', shares: sh, price: round(amount / sh), amount, note: title === 'DIVIDENDE' ? 'Liquidation' : title[0] + title.slice(1).toLowerCase() });
    return done();
  }

  if (kind === 'prepayment' || kind === 'tax') {
    // A prepayment covered by the exemption order books no money, but it uses the exemption up.
    const silent = !Number.isFinite(booking) || booking === 0;
    if (silent && !(kind === 'prepayment' && meta)) return done();
    const pos = section(/^POSITION ANZAHL/, /^VORABPAUSCHALE$/);
    acts.push({ type: 'tax', date: isoDate(bookingDate ?? docDate) + 'T12:00', isin: kind === 'prepayment' ? isin : null, name: kind === 'prepayment' ? nameOf(pos).replace(/\s*\d[\d.,]*$/, '') || 'Vorabpauschale' : 'Steuerkorrektur', shares: 0, price: null, amount: 0, fee: 0, tax: silent ? 0 : round(-booking, 2), doc: title, note: kind === 'prepayment' ? 'Vorabpauschale' : undefined });
    return done();
  }

  if (kind === 'interest') {
    const total = body.find(l => /^Gesamt\b/i.test(l));
    const gross = total ? money(total)[0]?.v : NaN;
    if (!Number.isFinite(gross) || !Number.isFinite(booking)) return { status: 'unknown', title, key, activities: [] };
    acts.push({ type: 'interest', date: isoDate(bookingDate ?? docDate) + 'T12:00', isin: null, name: 'Zinsen', shares: 0, price: null, amount: gross, fee: 0, tax: round(gross - booking, 2), doc: title });
    return done();
  }

  if (kind === 'cryptoyear') {
    let coin = '', sym = '';
    for (let i = 0; i < body.length; i++) {
      const h = body[i].match(/^([A-ZÄÖÜ ]+) \(([A-Z0-9]+)\)$/);
      if (h) { coin = h[1][0] + h[1].slice(1).toLowerCase(); sym = h[2]; continue; }
      const r = body[i].match(/^(\d{2}\.\d{2}\.\d{4}) ([\d.,]+) ([\d.,]+) € ([\d.,]+) € ([\d.,]+) €/);
      if (!r || !sym) continue;
      const label = (body[i + 1] ?? '') + ' ' + (body[i + 2] ?? '');
      const m = label.match(/ÜBERTRAGUNG\s*\((EINGEHEND|AUSGEHEND)\)/);
      if (!m) continue;
      const sh = num.parse(r[2]), price = num.parse(r[3]);
      acts.push({ type: m[1] === 'EINGEHEND' ? 'transfer_in' : 'transfer_out', date: isoDate(r[1]) + 'T12:00', isin: 'CRYPTO-' + sym, name: coin, shares: sh, price, amount: round(sh * price, 2), fee: 0, tax: 0, doc: title });
    }
    const k = 'c:' + hash(acts.map(a => a.date + a.isin + a.shares + a.type).join('|'));
    return { status: acts.length ? 'ok' : 'ignored', title, key: k, activities: acts };
  }
  return done();
}

/** Reads the tax tables some receipts carry: taxable base, loss pots and the remaining exemption order. */
function taxMeta(lines: string[], num: Num): TaxMeta | undefined {
  const m: TaxMeta = {};
  const pair = (re: RegExp): [number, number] | undefined => {
    for (const l of lines) {
      if (!re.test(l)) continue;
      const vals = [...l.replace(/\(eingereicht:[^)]*\)/, '').matchAll(/(-?\d[\d.,]*)\s*EUR/g)].map(x => num.parse(x[1]));
      if (vals.length >= 2) return [vals[0], vals[vals.length - 1]];
    }
    return undefined;
  };
  m.fsa = pair(/^Freistellungsauftrag/);
  m.potStock = pair(/^(Aktienverlusttopf|Verlustverrechnungstopf Aktien)/);
  m.potOther = pair(/^(Allgemeiner Verlusttopf|Verlustverrechnungstopf Allgemein)/);
  m.wht = pair(/^Quellensteuertopf\s+-?\d/);
  const filed = lines.find(l => /^Freistellungsauftrag \(eingereicht:/.test(l))?.match(/eingereicht:\s*([\d.,]+)/);
  if (filed) m.fsaFiled = num.parse(filed[1]);
  const one = (re: RegExp) => { const x = lines.find(l => re.test(l))?.match(/(-?\d[\d.,]*)\s*EUR/); return x ? num.parse(x[1]) : undefined; };
  m.base = one(/^(STEUERBEMESSUNGSGRUNDLAGE|Steuerpflichtige Vorabpauschale)\b/);
  const gain = one(/^Bruttogewinn\b/), loss = one(/^Bruttoverlust\b/);
  m.gain = gain ?? (loss !== undefined ? -Math.abs(loss) : undefined);
  for (const k of Object.keys(m) as (keyof TaxMeta)[]) if (m[k] === undefined) delete m[k];
  return Object.keys(m).length ? m : undefined;
}

function fxOf(costs: string[], num: Num): number {
  for (const l of costs) {
    const m = l.match(/([\d.,]+)\s*[A-Z]{3}\/[A-Z]{3}/);
    if (m) return num.parse(m[1]);
  }
  return 0;
}

export type { ActivityType };
