import type { Activity, TaxMeta } from './types.ts';
import type { Holding, Model, NormActivity } from './calc.ts';

/** Receipts and synced entries carry the taxes the broker really withheld; manual and third-party rows do not. */
const fromBroker = (source: string) => source === 'tr-pdf' || source === 'tr-sync' || source === 'sc-sync';

/** Base rate (Basiszins) per year, the basis of the prepayment tax on accumulating funds booked the January after. */
export const BASE_RATE: Record<number, number> = { 2018: 0.0087, 2019: 0.0052, 2020: 0.0007, 2021: 0, 2022: 0, 2023: 0.0255, 2024: 0.0229, 2025: 0.0253, 2026: 0.032 };
const defaultAllowance = (year: number) => (year >= 2023 ? 1000 : 801);
/** Share of fund income that stays tax free (equity funds). */
const PARTIAL = 0.3;
export const TAX_RATE = 0.26375;

export const metaOf = (a: Activity): TaxMeta | undefined => {
  if (!a.meta) return undefined;
  if (typeof a.meta !== 'string') return a.meta;
  try { return JSON.parse(a.meta) as TaxMeta; } catch { return undefined; }
};

export type TaxKind = 'Vorabpauschale' | 'Dividenden' | 'Zinsen' | 'Verkäufe' | 'Korrekturen' | 'Abgleich';

export interface TaxEvent {
  id: string; date: string; kind: TaxKind; name: string; isin: string | null;
  /** Taxable amount of the event. */
  taxable: number;
  /** Exemption used by it (negative when a correction gives some back) and what is left afterwards. */
  used: number; remaining: number;
  /** Tax withheld, negative for refunds. */
  tax: number;
  /** True when the figures come from the receipt, false when they are estimated. */
  exact: boolean;
}

export interface TaxYear {
  year: number;
  filed: number; filedFrom: 'receipt' | 'setting' | 'default';
  used: number; remaining: number; exhaustedOn?: string;
  taxableBeyond: number; taxPaid: number; taxRefunded: number;
  events: TaxEvent[];
  byKind: { key: TaxKind; value: number }[];
  byHolding: { name: string; value: number }[];
}

const isFund = (m: Model, isin: string | null) => { const t = isin ? m.byIsin.get(isin)?.type : undefined; return t === 'etf' || t === 'fund'; };

/**
 * Follows the exemption order through each year. Receipts that print the remaining exemption are taken
 * as they are, everything else is estimated and re-aligned at the next such receipt.
 */
export function taxYears(m: Model, filedOverride: Record<string, number> = {}): TaxYear[] {
  const years = new Map<number, NormActivity[]>();
  for (const a of m.acts) {
    if (!fromBroker(a.source) || !['dividend', 'interest', 'sell', 'tax'].includes(a.type)) continue;
    const y = +a.date.slice(0, 4);
    (years.get(y) ?? years.set(y, []).get(y)!).push(a);
  }
  const out: TaxYear[] = [];
  for (const [year, acts] of [...years].sort((a, b) => a[0] - b[0])) {
    const filedReceipt = Math.max(0, ...acts.map(a => metaOf(a)?.fsaFiled ?? 0));
    const filed = filedOverride[year] ?? (filedReceipt || defaultAllowance(year));
    const filedFrom = filedOverride[year] !== undefined ? 'setting' : filedReceipt ? 'receipt' : 'default';
    let R = filed, taxPaid = 0, taxRefunded = 0, taxableBeyond = 0, exhaustedOn: string | undefined;
    const events: TaxEvent[] = [];
    // Receipts of one day carry no time: order them by the remaining exemption they start from.
    const ordered = [...acts].sort((x, y) => x.date.slice(0, 10).localeCompare(y.date.slice(0, 10)) || (metaOf(y)?.fsa?.[0] ?? -1) - (metaOf(x)?.fsa?.[0] ?? -1) || x.date.localeCompare(y.date));
    for (const a of ordered) {
      const meta = metaOf(a);
      if (a.tax > 0) taxPaid += a.tax; else taxRefunded -= a.tax;
      const fund = isFund(m, a.isin);
      const estimate = a.type === 'dividend' ? a.amount * (fund ? 1 - PARTIAL : 1)
        : a.type === 'interest' ? a.amount
        : a.type === 'sell' ? Math.max(0, a.realized ?? 0) * (fund ? 1 - PARTIAL : 1) : 0;
      const kind: TaxKind = a.note === 'Vorabpauschale' ? 'Vorabpauschale' : a.type === 'dividend' ? 'Dividenden' : a.type === 'interest' ? 'Zinsen' : a.type === 'sell' ? 'Verkäufe' : 'Korrekturen';
      const name = (a.isin && m.byIsin.get(a.isin)?.name) || a.name;
      let used: number, taxable = meta?.base ?? estimate;
      if (meta?.fsa) {
        const [before, after] = meta.fsa;
        // What happened since the last receipt without being printed on one (or what the estimate got wrong).
        if (Math.abs(before - R) > 0.01 && !(before === 0 && R === 0))
          events.push({ id: a.id + ':gap', date: a.date, kind: 'Abgleich', name: 'Abgleich mit dem Beleg', isin: null, taxable: 0, used: R - before, remaining: before, tax: 0, exact: true });
        used = before - after;
        R = after;
      } else {
        used = Math.max(Math.min(estimate, R), R - filed);
        R -= used;
      }
      if (taxable > used + 0.005 && kind !== 'Korrekturen') taxableBeyond += taxable - Math.max(used, 0);
      if (kind === 'Korrekturen' && !meta?.fsa && Math.abs(a.tax) < 0.005) continue;
      events.push({ id: a.id, date: a.date, kind, name, isin: a.isin, taxable, used, remaining: R, tax: a.tax, exact: !!meta?.fsa || !!meta?.base });
    }
    // The day it ran out for good: the first event after the last moment something was left.
    if (R <= 0.005 && filed > 0) {
      let last = -1;
      events.forEach((e, i) => { if (e.remaining > 0.005) last = i; });
      exhaustedOn = events[last + 1]?.date.slice(0, 10);
    }
    const kinds = new Map<TaxKind, number>(), holdings = new Map<string, number>();
    for (const e of events) {
      if (Math.abs(e.used) < 0.005) continue;
      kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + e.used);
      holdings.set(e.name, (holdings.get(e.name) ?? 0) + e.used);
    }
    out.push({
      year, filed, filedFrom, used: filed - R, remaining: R, exhaustedOn, taxableBeyond, taxPaid, taxRefunded, events,
      byKind: [...kinds].map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value),
      byHolding: [...holdings].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    });
  }
  return out;
}

/** Latest loss pots a receipt states. */
export function lossPots(m: Model): { date: string; stock: number; other: number; wht: number } | undefined {
  for (let i = m.acts.length - 1; i >= 0; i--) {
    const meta = metaOf(m.acts[i]);
    if (meta?.potStock) return { date: m.acts[i].date.slice(0, 10), stock: meta.potStock[1], other: meta.potOther?.[1] ?? 0, wht: meta.wht?.[1] ?? 0 };
  }
  return undefined;
}

export interface PrepaymentEstimate { isin: string; name: string; shares: number; perShare: number; amount: number; taxable: number; capped: boolean }

/**
 * Prepayment tax (Vorabpauschale) of the funds held now for `year`, booked in January of the year after.
 * Base return = price on 1 January x base rate x 0.7, limited to the year's actual gain, less distributions,
 * and one twelfth less for every full month before a purchase within the year.
 */
export function prepayments(m: Model, year: number, rate = BASE_RATE[year] ?? 0): PrepaymentEstimate[] {
  const n = m.days.length;
  const start = m.index.get(`${year}-01-01`) ?? 0;
  const end = Math.min(m.index.get(`${year}-12-31`) ?? n - 1, n - 1);
  const out: PrepaymentEstimate[] = [];
  for (const h of m.holdings) {
    if (h.type !== 'etf' && h.type !== 'fund') continue;
    const sh = m.shares.get(h.isin)!, px = m.price.get(h.isin)!;
    const shares = sh[end];
    if (shares <= 0) continue;
    const p0 = px[start], p1 = px[end];
    let weighted = 0, bought = 0, dist = 0;
    for (const a of h.acts) {
      if (a.d < start || a.d > end) continue;
      if (a.type === 'buy' || a.type === 'transfer_in') { const month = +a.date.slice(5, 7); weighted += a.nShares * ((13 - month) / 12); bought += a.nShares; }
      if (a.type === 'dividend' && a.amount > 0) dist += a.amount;
    }
    const old = Math.max(0, shares - bought);
    const scale = bought > shares ? shares / bought : 1;
    const effective = old + weighted * scale;
    const distPerShare = shares ? dist / shares : 0;
    const basis = p0 * 0.7 * rate;
    const gain = Math.max(0, p1 - p0);
    const perShare = Math.max(0, Math.min(basis, gain + distPerShare) - distPerShare);
    const amount = perShare * effective;
    if (amount < 0.005) continue;
    out.push({ isin: h.isin, name: h.name, shares, perShare, amount, taxable: amount * (1 - PARTIAL), capped: gain + distPerShare < basis });
  }
  return out.sort((a, b) => b.taxable - a.taxable);
}

export interface TaxPlan {
  year: number; allowance: number; rate: number;
  prepayments: PrepaymentEstimate[];
  /** Expected taxable income per month (index 0 = January): prepayment, dividends, interest. */
  months: { prepayment: number; dividends: number; interest: number; cumulative: number; remaining: number }[];
  total: number; prepaymentTotal: number; dividendTotal: number; interestTotal: number;
  exhaustedMonth: number | null;
  /** Positive: allowance left unused, negative: taxable above the allowance. */
  balance: number;
}

/** Plans the exemption order for next year from today's holdings and the last twelve months of income. */
export function taxPlan(m: Model, year: number, allowance: number, rate = BASE_RATE[year - 1] ?? 0): TaxPlan {
  const n = m.days.length, from = Math.max(0, n - 366);
  const vp = prepayments(m, year - 1, rate);
  const months = Array.from({ length: 12 }, () => ({ prepayment: 0, dividends: 0, interest: 0, cumulative: 0, remaining: 0 }));
  months[0].prepayment = vp.reduce((t, v) => t + v.taxable, 0);
  for (const a of m.acts) {
    if (a.d <= from || !fromBroker(a.source)) continue;
    const k = +a.date.slice(5, 7) - 1;
    if (a.type === 'interest') months[k].interest += a.amount;
    if (a.type === 'dividend' && a.isin && a.nShares > 0 && a.amount > 0 && !a.note) {
      const h = m.byIsin.get(a.isin);
      if (!h || h.shares <= 0) continue;
      months[k].dividends += (a.amount / a.nShares) * h.shares * (h.type === 'etf' || h.type === 'fund' ? 1 - PARTIAL : 1);
    }
  }
  let cum = 0, exhaustedMonth: number | null = null;
  months.forEach((mo, i) => {
    cum += mo.prepayment + mo.dividends + mo.interest;
    mo.cumulative = cum;
    mo.remaining = Math.max(0, allowance - cum);
    if (exhaustedMonth === null && cum >= allowance - 0.005 && allowance > 0) exhaustedMonth = i;
  });
  const sum = (k: 'prepayment' | 'dividends' | 'interest') => months.reduce((t, x) => t + x[k], 0);
  return { year, allowance, rate, prepayments: vp, months, total: cum, prepaymentTotal: sum('prepayment'), dividendTotal: sum('dividends'), interestTotal: sum('interest'), exhaustedMonth, balance: allowance - cum };
}

export type { Holding };
