import type { TaxMeta } from './types.ts';
import type { ParsedActivity, ParsedDoc } from './trparser.ts';

const ISIN = /\b([A-Z]{2}[A-Z0-9]{9}\d)\b/;
const DAY = /(\d{2})\.(\d{2})\.(\d{2,4})/;
const round = (v: number, p = 2) => Math.round(v * 10 ** p) / 10 ** p;

/** German figures, with the sign in front or behind: `2.619,70`, `-23,75`, `9,90-`. */
const num = (raw: string): number => {
  const s = raw.replace(/[\s_]/g, '');
  const v = parseFloat(s.replace(/-/g, '').replace(/\./g, '').replace(',', '.'));
  return s.includes('-') ? -v : v;
};
const iso = (d: string | undefined): string => {
  const m = d?.match(DAY);
  return m ? `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2]}-${m[1]}` : '';
};
/** Placeholder for documents that name a security by WKN only, see `resolveWkns` in importer.ts. */
const byWkn = (wkn: string) => 'WKN:' + wkn;

/**
 * Reads a comdirect document. Returns null when the text is no comdirect receipt, so the caller can try
 * another parser. Income is split over two documents there, the receipt and a tax notice carrying the
 * same reference; both come back with `pair` set and are joined in `assignIds`.
 */
export function parseComdirect(text: string): ParsedDoc | null {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const find = (re: RegExp, from = 0) => { for (let i = from; i < lines.length; i++) { const m = lines[i].match(re); if (m) return m; } return null; };
  const at = (re: RegExp) => lines.findIndex(l => re.test(l));
  const wkn: Record<string, string> = {};
  const doc = (title: string, key: string, activities: ParsedActivity[], pair?: ParsedDoc['pair']): ParsedDoc =>
    ({ status: activities.length ? 'ok' : 'ignored', title, key: 'cd:' + key, activities, source: 'cd-pdf', pair, wkn });
  const unknown = (title: string): ParsedDoc => ({ status: 'unknown', title, key: '', activities: [], source: 'cd-pdf' });

  // The tax page, attached to trades and sent on its own for everything else.
  const taxAt = at(/^Steuerliche Behandlung:/);
  const before = find(/^Zu Ihren (Gunsten|Lasten) vor Steuern:\s*EUR\s*(-?[\d.,]+)/, Math.max(taxAt, 0));
  const after = find(/^Zu Ihren (Gunsten|Lasten) nach Steuern:\s*EUR\s*(-?[\d.,]+)/, Math.max(taxAt, 0));
  const withheld = find(/^abgeführte Steuern\s+EUR[\s_]*(-?[\d.,]+)/);
  const tax = taxAt < 0 ? 0 : before && after ? round(num(before[2]) - num(after[2])) : withheld ? round(-num(withheld[1])) : 0;
  const meta = taxAt < 0 ? undefined : taxMeta(lines, find);

  // Buy or sell
  const head = find(/^GESCHÄFTSABRECHNUNG VOM (\d{2}\.\d{2}\.\d{4})/);
  if (head) {
    const title = lines.includes('Wertpapierverkauf') ? 'Wertpapierverkauf' : lines.includes('Wertpapierkauf') ? 'Wertpapierkauf' : '';
    if (!title) return unknown('Geschäftsabrechnung');
    const sell = title === 'Wertpapierverkauf';
    const sec = at(/^Wertpapier-Bezeichnung\b/);
    const qty = find(/^St\.\s+([\d.,]+)\s+EUR\s+([\d.,]+)/);
    const value = find(/^Kurswert\s*:\s*EUR\s+([\d.,]+)/);
    const totalAt = at(/^IBAN Valuta Zu Ihren (Lasten|Gunsten) vor Steuern/);
    const total = totalAt < 0 ? null : lines[totalAt + 1]?.match(/EUR\s+([\d.,]+-?)$/);
    const isin = sec < 0 ? null : lines[sec + 2]?.match(ISIN)?.[1] ?? null;
    if (!qty || !value || !total || !isin) return unknown(title);
    const first = lines[sec + 1].split(' ');
    wkn[first[first.length - 1]] = isin;
    const shares = num(qty[1]), amount = num(value[1]);
    const net = (/Gunsten/.test(lines[totalAt]) ? 1 : -1) * Math.abs(num(total[1]));
    const day = iso(find(/Geschäftstag\s*:\s*(\d{2}\.\d{2}\.\d{4})/)?.[1] ?? head[1]);
    const time = find(/Handelszeit\s*:\s*(\d{2}:\d{2})/)?.[1] ?? '12:00';
    const bill = find(/Rechnungsnummer\s*:\s*(\S+)/)?.[1];
    const deal = find(/Geschäftsnummer\s*:\s*([\d ]+)/)?.[1].replace(/\s/g, '');
    return doc(title, bill ?? `${day}:${deal}`, [{
      type: sell ? 'sell' : 'buy', date: `${day}T${time}`, isin, name: first.slice(0, -1).join(' '), shares, price: round(amount / shares, 6), amount,
      fee: round(sell ? amount - net : -net - amount), tax, doc: title, meta,
    }]);
  }

  // Dividend or fund distribution, the receipt
  const income = at(/^Gutschrift fälliger Wertpapier-Erträge$/);
  if (income >= 0) {
    const title = lines[income + 1] ?? 'Ertragsgutschrift';
    const sec = find(/^per \d{2}\.\d{2}\.\d{4}\s+(.+)\s+(\S+)$/);
    const qty = find(/^STK\s+([\d.,]+)\s.*?([A-Z]{2}[A-Z0-9]{9}\d)$/);
    const gross = find(/^Bruttobetrag:\s*([A-Z]{3})\s+([\d.,]+)/);
    const totalAt = at(/^Verrechnung über Konto/);
    const total = totalAt < 0 ? null : lines[totalAt + 1]?.match(/EUR\s+(\d{2}\.\d{2}\.\d{4})\s+EUR\s+([\d.,]+-?)$/);
    const ref = find(/Referenz-Nr\.\s*(\w+)/)?.[1];
    if (!sec || !qty || !gross || !total) return unknown(title);
    wkn[sec[2]] = qty[2];
    const fx = gross[1] === 'EUR' ? 1 : num(find(/^zum Devisenkurs:\s*EUR\/[A-Z]{3}\s+([\d.,]+)/)?.[1] ?? 'x');
    if (!fx) return unknown(title);
    const shares = num(qty[1]), amount = round(num(gross[2]) / fx), paid = num(total[2]);
    return doc(title, ref ?? `${iso(total[1])}:${qty[2]}:${amount}`, [{
      type: 'dividend', date: iso(total[1]) + 'T12:00', isin: qty[2], name: sec[1], shares, price: round(amount / shares, 6), amount,
      fee: 0, tax: round(amount - paid), doc: title,
    }], ref ? { ref, role: 'receipt' } : undefined);
  }

  // Securities moved into or out of the account
  const move = find(/^(DEPOTUEBERTRAG|AUSGANG|EINGANG)\s+(\d+)$/);
  const moved = at(/^NENNWERT WPKNR BEZEICHNUNG$/);
  if (move && moved >= 0) {
    const title = 'Depotübertrag';
    const row = find(/^STK\s+([\d.,]+)\s+(\S+)\s+(.+)$/, moved);
    const out = /Ihrem Depot entnommen/.test(text), into = /Ihrem Depot beigefügt/.test(text);
    const day = iso(find(/^GESCHAEFTSTAG:\s*(\S+)/)?.[1] ?? find(/^VALUTA\s+(\S+)/)?.[1]);
    if (!row || !day || out === into) return unknown(title);
    const isin = lines[lines.indexOf(row[0]) + 1]?.match(/^([A-Z]{2}[A-Z0-9]{9}\d)\b/)?.[1];
    if (isin) wkn[row[2]] = isin;
    return doc(title, `${day}:${move[2]}`, [{
      type: out ? 'transfer_out' : 'transfer_in', date: day + 'T12:00', isin: isin ?? byWkn(row[2]), name: row[3], shares: num(row[1]), price: null, amount: 0, fee: 0, tax: 0, doc: title,
    }]);
  }

  // Corporate actions: splits, mergers and the cash settlement of fractions
  const gone = at(/^unter Ausbuchung von:$/);
  if (gone > 0) {
    const title = lines[gone - 1];
    const block = (from: number) => {
      const sec = lines[from + 1]?.match(/^(.+?)\s+Wertpapier-Kenn-Nr\.\s+(\S+)$/);
      const qty = find(/^STK\s+(-?[\d.,]+)$/, from);
      const ref = find(/^Referenzierungsnummer\s+(\w+)/, from)?.[1];
      return sec && qty && ref ? { name: sec[1], wkn: sec[2], shares: Math.abs(num(qty[1])), ref } : null;
    };
    const old = block(gone);
    const day = iso(find(/Geschtag:\s*(\d{2}\.\d{2}\.\d{4})/)?.[1] ?? find(/Datum:\s*(\d{2}\.\d{2}\.\d{4})/)?.[1]);
    if (!old || !day) return unknown(title);
    const cash = find(/^Zu Ihren Gunsten vor Steuern:\s*EUR\s+([\d.,]+)/);
    if (cash) {
      const amount = num(cash[1]);
      return doc(title, old.ref, [{
        type: 'sell', date: day + 'T12:00', isin: byWkn(old.wkn), name: old.name, shares: old.shares, price: round(amount / old.shares, 6), amount, fee: 0, tax: 0, doc: title, note: 'Spitzenausgleich',
      }], { ref: old.ref, role: 'receipt' });
    }
    const added = at(/^haben wir Ihrem Depot beigefügt:$/);
    const fresh = added < 0 ? null : block(added);
    if (!fresh) return unknown(title);
    // A split keeps the security, the master data already carries its ratio.
    if (fresh.wkn === old.wkn) return doc(title, old.ref, []);
    const note = title[0] + title.slice(1).toLowerCase();
    const base = { date: day + 'T12:00', price: null, amount: 0, fee: 0, tax: 0, doc: title, note };
    return doc(title, old.ref, [
      { ...base, type: 'transfer_out', isin: byWkn(old.wkn), name: old.name, shares: old.shares },
      { ...base, type: 'transfer_in', isin: byWkn(fresh.wkn), name: fresh.name, shares: fresh.shares },
    ]);
  }

  // Tax notice on its own
  if (taxAt >= 0) {
    const what = lines[taxAt].match(/^Steuerliche Behandlung:\s*(.+?)(?:\s+Nr\.\s*\S+)?\s+vom\s+(\d{2}\.\d{2}\.\d{4})/);
    if (!what) return unknown('Steuermitteilung');
    const title = what[1];
    const ref = find(/^Referenz-Nummer:\s*(.+)$/)?.[1].replace(/\s/g, '');
    const sec = find(/^Stk\.\s+(-?[\d.,]+)\s+(.+?)\s*,\s*WKN \/ ISIN:\s*(\S+)\s*\/\s*([A-Z]{2}[A-Z0-9]{9}\d)/);
    const day = iso(find(/mit Valuta (\d{2}\.\d{2}\.\d{4})/)?.[1] ?? what[2]);
    const paid = before ? (before[1] === 'Gunsten' ? 1 : -1) * Math.abs(num(before[2])) : 0;
    if (sec) wkn[sec[3]] = sec[4];
    const key = ref ?? `${day}:${title}:${sec?.[4] ?? ''}`;
    const base = { date: day + 'T12:00', isin: sec?.[4] ?? null, name: sec?.[2] ?? title, fee: 0, tax, doc: 'Steuermitteilung', meta };
    if (/Vorabpauschale/.test(title) && sec)
      return doc(title, key, [{ ...base, type: 'tax', date: iso(what[2]) + 'T12:00', shares: 0, price: null, amount: 0, note: 'Vorabpauschale' }]);
    if (/Dividende|Ausschüttung|Ertrag/.test(title) && sec) {
      const shares = Math.abs(num(sec[1]));
      return doc(title, key, [{ ...base, type: 'dividend', shares, price: shares ? round(paid / shares, 6) : null, amount: paid }], ref ? { ref, role: 'tax' } : undefined);
    }
    if (/Verkauf/.test(title) && sec) {
      const shares = Math.abs(num(sec[1]));
      return doc(title, key, [{ ...base, type: 'sell', shares, price: shares ? round(paid / shares, 6) : null, amount: paid }], ref ? { ref, role: 'tax' } : undefined);
    }
    // Anything else only matters when it moved money, such as a changed exemption order.
    if (Math.abs(tax) < 0.005) return doc(title, key, []);
    return doc(title, key, [{ ...base, type: 'tax', isin: null, name: 'Steuerkorrektur', shares: 0, price: null, amount: 0, note: title }]);
  }
  return null;
}

/** Tax figures of the tax page: what was taxable and the loss pots after the booking. */
function taxMeta(lines: string[], find: (re: RegExp, from?: number) => RegExpMatchArray | null): TaxMeta | undefined {
  const m: TaxMeta = {};
  const eur = (re: RegExp) => { const x = find(re); return x ? num(x[1]) : undefined; };
  // The base after loss offsetting is also net of the exemption order, the model wants it before that.
  const taxed = eur(/^Steuerbemessungsgrundlage(?: nach Verlustverrechnung)?(?: \(\d\))?\s+EUR\s+(-?[\d.,]+)$/);
  const exempt = eur(/^in Anspruch genommener Freistellungsauftrag\s+EUR\s+(-?[\d.,]+)$/);
  if (taxed !== undefined) m.base = round(Math.max(0, taxed + (exempt ?? 0)));
  m.gain = eur(/^Veräußerungsergebnis\s+EUR\s+(-?[\d.,]+)$/);
  // Balances before and after the booking: shares, everything else, creditable withholding tax, exemption left.
  // The exemption is left out, it is per bank and would fight the figures of another broker in the same year.
  const head = lines.findIndex(l => /anrechenbare verfügbarer$/.test(l));
  const rows = head < 0 ? [] : lines.slice(head + 1, head + 5).map(l => l.match(/(-?[\d.,]+) (-?[\d.,]+) (-?[\d.,]+) (-?[\d.,]+)$/)).filter(Boolean) as RegExpMatchArray[];
  if (rows.length === 2) {
    const pot = (i: number): [number, number] => [Math.max(0, -num(rows[0][i])), Math.max(0, -num(rows[1][i]))];
    m.potStock = pot(1);
    m.potOther = pot(2);
    m.wht = [Math.abs(num(rows[0][3])), Math.abs(num(rows[1][3]))];
  }
  for (const k of Object.keys(m) as (keyof TaxMeta)[]) if (m[k] === undefined) delete m[k];
  return Object.keys(m).length ? m : undefined;
}
