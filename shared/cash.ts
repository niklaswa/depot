import type { Model } from './calc';

export interface CashAccount { uid: string; balance: number | null }
export interface CashTx { account: string; date: string; amount: number; pending?: number | boolean }

/** Every day from `from` to `to`, both included. */
export const span = (from: string, to: string) => { const out: string[] = []; for (let d = Date.parse(from); d <= Date.parse(to); d += 864e5) out.push(new Date(d).toISOString().slice(0, 10)); return out; };

/**
 * Daily balance of the given accounts: today's balance minus everything booked since. An account counts from its first
 * booked transaction on, what it held before is unknown; `partial` lists the accounts that did not start empty.
 */
export function cashHistory<A extends CashAccount>(accounts: A[], tx: CashTx[], today: string) {
  const per = accounts.map(a => {
    const byDay = new Map<string, number>();
    let first = today, sum = 0, any = false;
    for (const t of tx) {
      if (t.account !== a.uid || t.pending) continue;
      byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.amount);
      sum += t.amount; any = true;
      if (t.date < first) first = t.date;
    }
    return { a, byDay, first, any, opening: (a.balance ?? 0) - sum };
  }).filter(p => p.any || p.a.balance);
  if (!per.length) return null;
  const days = span(per.reduce((min, p) => (p.first < min ? p.first : min), today), today);
  const values = new Array<number>(days.length).fill(0);
  for (const p of per) {
    let bal = p.a.balance ?? 0;
    for (let i = days.length - 1; i >= 0 && days[i] >= p.first; i--) { values[i] += bal; bal -= p.byDay.get(days[i]) ?? 0; }
  }
  return { days, values, partial: per.filter(p => p.any && Math.abs(p.opening) > 100).map(p => ({ account: p.a, first: p.first })) };
}

/** Total wealth per day: cash of all accounts, the depot, and what of the depot was paid in. */
export function wealthHistory<A extends CashAccount>(m: Pick<Model, 'days' | 'index' | 'value' | 'invested'>, accounts: A[], tx: CashTx[], today: string) {
  const h = cashHistory(accounts, tx, today);
  if (!h || !m.days.length) return null;
  const days = span(h.days[0] < m.days[0] ? h.days[0] : m.days[0], today);
  const cashAt = new Map(h.days.map((d, i) => [d, h.values[i]]));
  const last = m.days.length - 1;
  const cash: number[] = [], depot: number[] = [], paid: number[] = [];
  for (const d of days) {
    const i = d > m.days[last] ? last : m.index.get(d) ?? -1;
    cash.push(cashAt.get(d) ?? 0);
    depot.push(i < 0 ? 0 : m.value[i]);
    paid.push(i < 0 ? 0 : m.invested[i]);
  }
  return { days, cash, depot, paid, partial: h.partial };
}
