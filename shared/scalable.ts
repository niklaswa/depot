import type { Activity } from './types';

/** Entry of the Scalable Capital transaction list, with the fields of its detail view merged in where needed. */
export interface ScTx {
  id: string; kind: string; status: string; isCancellation?: boolean; lastEventAt: string; description?: string;
  cash?: { relatedIsin?: string | null; transactionType?: string; amount?: string; taxDetails?: { grossAmount?: string; taxAmount?: string } | null } | null;
  nonTradeSecurity?: { isin?: string; transactionType?: string; quantity?: string; totalAmount?: string; amount?: string } | null;
  security?: { isin?: string; name?: string } | null;
}

export interface ScPlan {
  /** Entries missing in the depot, ready to import. */
  fresh: Activity[];
  known: number;
  /** Entries that are shown but never imported by the sync. */
  skipped: { date: string; title: string; amount: number; reason: string }[];
  /** Everything that moved cash, for the account view. */
  cash: { id: string; date: string; amount: number; party: string; text: string }[];
}

const CASH_LABEL: Record<string, string> = { DEPOSIT: 'Einzahlung', WITHDRAWAL: 'Auszahlung', INTEREST: 'Zinsen', DISTRIBUTION: 'Dividende', FEE: 'Entgelt', TAX: 'Steuern' };
const day = (iso: string) => Date.parse(iso.slice(0, 10) + 'T00:00:00Z') / 864e5;
const round = (v: number) => Math.round(v * 100) / 100;

/**
 * Works out what a Scalable account adds to the stored activities. Only income is imported: dividends and interest.
 * Transfers would double a position that already has its history here, and are left to the owner.
 */
export function scPlan(txs: ScTx[], activities: Activity[], portfolio: string): ScPlan {
  const settled = txs.filter(t => t.status === 'SETTLED').sort((a, b) => a.lastEventAt.localeCompare(b.lastEventAt));
  const plan: ScPlan = { fresh: [], known: 0, skipped: [], cash: [] };
  const ids = new Set(activities.map(a => a.id));
  const used = new Set<number>();
  // A reversal carries the negated amount of the booking it cancels; both drop out.
  const reversed = new Set<string>();
  for (const t of settled) {
    const amount = Number(t.cash?.amount ?? 0);
    if (t.kind !== 'cash' || t.cash?.transactionType !== 'INTEREST' || amount >= 0) continue;
    const twin = [...settled].reverse().find(o => o.kind === 'cash' && o.cash?.transactionType === 'INTEREST' && !reversed.has(o.id) && o.lastEventAt <= t.lastEventAt && Math.abs(Number(o.cash?.amount ?? 0) + amount) < 0.005);
    if (twin) { reversed.add(t.id); reversed.add(twin.id); }
  }

  for (const t of settled) {
    const date = t.lastEventAt.slice(0, 10), title = t.description || t.security?.name || '';
    if (t.kind === 'cash' && t.cash) {
      const amount = Number(t.cash.amount ?? 0), type = t.cash.transactionType ?? '';
      if (amount) plan.cash.push({ id: 'sc:' + t.id, date, amount, party: title || CASH_LABEL[type] || 'Buchung', text: CASH_LABEL[type] ?? type });
      if (type !== 'DISTRIBUTION' && type !== 'INTEREST') continue;
      if (reversed.has(t.id)) continue;
      const gross = Number(t.cash.taxDetails?.grossAmount ?? amount), tax = Number(t.cash.taxDetails?.taxAmount ?? 0);
      const isin = type === 'DISTRIBUTION' ? t.cash.relatedIsin ?? null : null;
      if (type === 'DISTRIBUTION' && !isin) { plan.skipped.push({ date, title, amount, reason: 'Ausschüttung ohne Wertpapier' }); continue; }
      const kind = type === 'DISTRIBUTION' ? 'dividend' : 'interest';
      // Dividends count as known when the instrument already has one around that day, whatever amount was noted back then.
      const twin = ids.has('sc:' + t.id) ? -2 : activities.findIndex((a, n) => !used.has(n) && a.type === kind && Math.abs(day(a.date) - day(date)) <= 5
        && (kind === 'dividend' ? a.isin === isin : Math.abs((a.amount || 0) - (a.tax || 0) - amount) <= 0.02));
      if (twin !== -1) { if (twin >= 0) used.add(twin); plan.known++; continue; }
      plan.fresh.push({ id: 'sc:' + t.id, type: kind, date: date + 'T12:00', isin, name: kind === 'interest' ? 'Zinsen' : title, shares: 0, price: null, amount: round(gross), fee: 0, tax: round(tax), source: 'sc-sync', portfolio });
    } else if (t.kind === 'non_trade_security' && t.nonTradeSecurity) {
      const out = t.nonTradeSecurity.transactionType === 'TRANSFER_OUT';
      plan.skipped.push({ date, title, amount: Number(t.nonTradeSecurity.totalAmount ?? t.nonTradeSecurity.amount ?? 0), reason: `Depotübertrag (${out ? 'Ausgang' : 'Eingang'}, ${Math.abs(Number(t.nonTradeSecurity.quantity ?? 0))} Stück), bitte von Hand prüfen` });
    } else {
      plan.skipped.push({ date, title, amount: 0, reason: 'Kauf oder Verkauf, wird noch nicht übernommen' });
    }
  }
  return plan;
}
