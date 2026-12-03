import type { Activity } from './types';

/** Entry of the Trade Republic timeline list. */
export interface TrItem { id: string; timestamp: string; title: string; subtitle?: string | null; icon?: string | null; amount?: { value: number; currency?: string } | null; status?: string; eventType?: string }
export interface TrDetail { sections?: { title?: string | null; type?: string; action?: { type?: string; payload?: unknown } | null; data?: unknown }[] }

/** Entries up to the depot transfer to Trade Republic belong to the imported history and are not taken over by default. */
export const TR_HISTORY_UNTIL = '2024-02-23';

export type TrKind = 'trade' | 'dividend' | 'interest' | 'tax';

const TRADE = new Set(['TRADING_TRADE_EXECUTED', 'ORDER_EXECUTED', 'TRADE_INVOICE', 'TRADING_SAVINGSPLAN_EXECUTED', 'SAVINGS_PLAN_EXECUTED', 'SAVINGS_PLAN_INVOICE_CREATED', 'SAVEBACK_AGGREGATE', 'IPO_TRADE_EXECUTED', 'DIVIDEND_REINVESTMENT_TRADE_EXECUTED']);
const DIVIDEND = new Set(['SSP_CORPORATE_ACTION_CASH', 'CREDIT']);
const INTEREST = new Set(['INTEREST_PAYOUT', 'INTEREST_PAYOUT_CREATED']);
const TAX = new Set(['SSP_TAX_CORRECTION', 'TAX_REFUND', 'SSP_CORPORATE_ACTION_CASH_NON_DIVIDEND']);

/** What a timeline entry is for the portfolio, null for card payments, transfers and everything else that is cash only. */
export function trKind(it: TrItem): TrKind | null {
  if (it.status !== 'EXECUTED' || !it.amount || !it.eventType) return null;
  if (TRADE.has(it.eventType)) return 'trade';
  if (DIVIDEND.has(it.eventType)) return 'dividend';
  if (INTEREST.has(it.eventType)) return 'interest';
  if (TAX.has(it.eventType)) return 'tax';
  return null;
}

/** Why an entry is shown but never imported on its own, null when it can be imported. */
export function trSkipReason(it: TrItem): string | null {
  const sub = it.subtitle ?? '';
  if (it.eventType === 'SSP_CORPORATE_ACTION_CASH' && /korrigiert/i.test(sub)) return 'Korrekturbuchung einer Dividende';
  if (it.eventType === 'SSP_CORPORATE_ACTION_CASH' && !/dividende|ausschüttung/i.test(sub)) return sub || 'Kapitalmaßnahme';
  if (it.eventType === 'SSP_CORPORATE_ACTION_CASH_NON_DIVIDEND' && !/vorabpauschale/i.test(sub)) return sub || 'Kapitalmaßnahme';
  return null;
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
const dayOf = (iso: string) => Date.parse(iso.slice(0, 10) + 'T00:00:00Z') / 864e5;

/** Cash effect of a stored activity, comparable to the amount of a timeline entry. */
function cashOf(a: Activity): number | null {
  const fee = a.fee || 0, tax = a.tax || 0, amount = a.amount || 0;
  if (a.type === 'buy') return -(amount + fee);
  if (a.type === 'sell') return amount - fee - tax;
  if (a.type === 'dividend' || a.type === 'interest') return amount - tax - fee;
  if (a.type === 'tax') return -tax;
  return null;
}

/**
 * Finds the timeline entries that are already stored. An entry counts as known when an activity of the same kind and
 * direction moved the same cash within a few days; every activity vouches for one entry only.
 */
export function trKnown(items: TrItem[], activities: Activity[], tolerance = 3): Set<string> {
  const known = new Set<string>(), used = new Set<number>();
  const byId = new Set(activities.map(a => a.id));
  const cash = activities.map(cashOf), days = activities.map(a => dayOf(a.date));
  for (const it of [...items].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
    const kind = trKind(it);
    if (!kind) continue;
    if (byId.has('trs:' + it.id)) { known.add(it.id); continue; }
    const amount = it.amount!.value, day = dayOf(it.timestamp), isin = isinOfIcon(it.icon);
    let best = -1, bestScore = Infinity;
    for (let n = 0; n < activities.length; n++) {
      if (used.has(n) || cash[n] === null || Math.abs(cash[n]! - amount) > 0.02) continue;
      const a = activities[n];
      if (kind === 'trade' ? !(a.type === 'buy' || a.type === 'sell') || (a.type === 'buy') !== amount < 0 : a.type !== kind) continue;
      const gap = Math.abs(days[n] - day);
      // Receipts of the same instrument may be dated a few days after the entry (IPO allocations, for instance).
      if (gap > (a.isin === isin ? tolerance + 4 : tolerance)) continue;
      const score = (a.isin === isin ? 0 : 10) + gap;
      if (score < bestScore) { best = n; bestScore = score; }
    }
    if (best >= 0) { used.add(best); known.add(it.id); continue; }
    // One order can be stored as several partial executions; together they move the same cash.
    if (kind !== 'trade' || !isin) continue;
    const parts: number[] = [];
    for (let n = 0; n < activities.length; n++) {
      const a = activities[n];
      if (!used.has(n) && a.isin === isin && a.type === (amount < 0 ? 'buy' : 'sell') && Math.abs(days[n] - day) <= 1) parts.push(n);
    }
    if (parts.length > 1 && parts.length <= 8 && Math.abs(parts.reduce((sum, n) => sum + cash[n]!, 0) - amount) <= 0.02) { parts.forEach(n => used.add(n)); known.add(it.id); }
  }
  return known;
}

const isinOfIcon = (icon?: string | null) => icon?.match(/^logos\/([A-Z]{2}[A-Z0-9]{9}\d)\//)?.[1] ?? null;

/** Reads "1.234,56 €", "0.295857", "+ 15,00 €" and friends. A lone dot followed by exactly three digits is ambiguous, see `shares`. */
function num(text: string | undefined): number {
  if (!text) return NaN;
  const s = text.replace(/[^\d.,-]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.'));
  return Number(s);
}

function rows(detail: TrDetail): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of detail.sections ?? []) {
    if (!Array.isArray(s.data)) continue;
    for (const r of s.data as { title?: string; detail?: { text?: string } }[]) if (r?.title && typeof r.detail?.text === 'string' && !out.has(r.title)) out.set(r.title, r.detail.text);
  }
  return out;
}
const pick = (m: Map<string, string>, ...keys: string[]) => { for (const k of keys) if (m.has(k)) return m.get(k); return undefined; };

/** Timestamps are UTC, activities carry Berlin wall time. */
function localTime(iso: string): string {
  const d = new Date(iso.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return d.toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).replace(' ', 'T').slice(0, 16);
}

/** Builds the activity for a timeline entry from its detail view. Throws with a readable reason when the detail does not add up. */
export function trActivity(it: TrItem, detail: TrDetail): Activity {
  const kind = trKind(it);
  if (!kind) throw new Error('Keine Depotbuchung');
  const r = rows(detail);
  const total = Math.abs(it.amount!.value);
  const header = (detail.sections ?? []).find(s => s.type === 'header');
  const headerIsin = header?.action?.type === 'instrumentDetail' && typeof header.action.payload === 'string' ? header.action.payload : null;
  const isin = headerIsin ?? isinOfIcon(it.icon);
  const base = { id: 'trs:' + it.id, date: localTime(it.timestamp), name: it.title, source: 'tr-sync' as const, portfolio: 'tr' };
  const fee = Math.abs(num(pick(r, 'Gebühr', 'Entgelt'))) || 0;
  const tax = Math.abs(num(pick(r, 'Steuer', 'Steuern'))) || 0;

  if (kind === 'trade') {
    if (!isin) throw new Error('ISIN nicht erkennbar');
    const buy = it.amount!.value < 0;
    const gross = round(buy ? total - fee : total + fee + tax, 2);
    const tx = pick(r, 'Transaktion')?.split(/[×x]/);
    let shares = tx?.length === 2 ? num(tx[0]) : num(pick(r, 'Anteile', 'Aktien'));
    let price = tx?.length === 2 ? num(tx[1]) : num(pick(r, 'Aktienkurs', 'Anteilspreis'));
    if (!(shares > 0)) throw new Error('Stückzahl nicht lesbar');
    // "35.000" means 35 000 in one layout and 35 in another; the cash total decides.
    if (price > 0 && Math.abs(shares * price - gross) > Math.max(0.05, gross * 0.02) && Math.abs(shares * 1000 * price - gross) <= Math.max(0.05, gross * 0.02)) shares *= 1000;
    if (!(price > 0)) price = gross / shares;
    if (Math.abs(shares * price - gross) > Math.max(0.05, gross * 0.02)) throw new Error('Stückzahl und Kurs passen nicht zum Betrag');
    return { ...base, type: buy ? 'buy' : 'sell', isin, shares: round(shares, 6), price: round(gross / shares, 6), amount: gross, fee, tax: buy ? 0 : tax, note: it.subtitle ?? undefined };
  }
  if (kind === 'dividend') {
    if (!isin) throw new Error('ISIN nicht erkennbar');
    return { ...base, type: 'dividend', isin, shares: num(pick(r, 'Aktien', 'Anteile')) || 0, price: null, amount: round(total + tax, 2), fee: 0, tax };
  }
  if (kind === 'interest') return { ...base, type: 'interest', isin: null, name: 'Zinsen', shares: 0, price: null, amount: round(total + tax, 2), fee: 0, tax };
  const prepayment = /vorabpauschale/i.test(it.subtitle ?? '');
  return { ...base, type: 'tax', isin: prepayment ? isin : null, name: prepayment ? it.title : 'Steuerkorrektur', shares: 0, price: null, amount: 0, fee: 0, tax: round(-it.amount!.value, 2), note: prepayment ? 'Vorabpauschale' : undefined };
}

// Saveback and the private market bonus buy shares with money that never was on the cash account.
const NOT_CASH = new Set(['SAVEBACK_AGGREGATE', 'PRIVATE_MARKET_FUND_TRADE_EXECUTED']);
const CASH_LABEL: [RegExp, string][] = [
  [/^CARD_REFUND|^CARD_OCT/, 'Kartengutschrift'], [/^CARD_/, 'Kartenzahlung'], [/SAVINGS_?PLAN/, 'Sparplan'], [/DIRECT_DEBIT/, 'Lastschrift'],
  [/INCOMING|INBOUND/, 'Einzahlung'], [/OUTGOING|OUTBOUND/, 'Auszahlung'], [/INTEREST/, 'Zinsen'], [/TAX/, 'Steuern'], [/GIFT/, 'Aktiengeschenk'], [/IPO/, 'IPO'],
];

/** Row of the cash account for a timeline entry, null when no cash moved. */
export function trCashRow(it: TrItem): { id: string; date: string; amount: number; party: string; text: string } | null {
  if (it.status !== 'EXECUTED' || !it.amount?.value || !it.eventType || NOT_CASH.has(it.eventType)) return null;
  const label = it.subtitle && !/^(fertig|gesendet|angenommen)$|p\.a\./i.test(it.subtitle) ? it.subtitle : CASH_LABEL.find(([re]) => re.test(it.eventType!))?.[1] ?? '';
  return { id: 'tr:' + it.id, date: localTime(it.timestamp).slice(0, 10), amount: it.amount.value, party: it.title, text: label };
}
