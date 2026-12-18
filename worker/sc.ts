/** Scalable Capital through its official MCP interface. The app signs in and sends a short-lived token along, nothing of it is stored here. */
import type { Activity } from '../shared/types';
import { scPlan, type ScTx } from '../shared/scalable';
import type { PushedAccount } from './bank';

const MCP = 'https://mcp.scalable.capital/mcp';
const MAX_PAGES = 12;
/** Income entries whose taxes are looked up in one run; the rest follows with the next one. */
const MAX_DETAILS = 15;

export class ScError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

class Client {
  private id = 1;
  private session = '';
  private readOnly = new Set<string>();
  constructor(private bearer: string) {}

  private async post(body: unknown): Promise<any> {
    const res = await fetch(MCP, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer ' + this.bearer, ...(this.session ? { 'mcp-session-id': this.session, 'mcp-protocol-version': '2025-06-18' } : {}) },
      body: JSON.stringify(body),
    });
    this.session = res.headers.get('mcp-session-id') ?? this.session;
    // Never a 401 to the app: it would take that for its own session having ended.
    if (res.status === 401) throw new ScError('Die Anmeldung bei Scalable ist abgelaufen.', 409);
    if (!res.ok) { console.error('scalable', res.status); throw new ScError(`Scalable antwortet mit einem Fehler (HTTP ${res.status}).`); }
    const text = await res.text();
    if (!text) return null;
    const data = res.headers.get('content-type')?.includes('text/event-stream') ? text.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).filter(Boolean).pop() : text;
    return data ? JSON.parse(data) : null;
  }
  private async call(method: string, params: unknown = {}) {
    const r = await this.post({ jsonrpc: '2.0', id: this.id++, method, params });
    if (r?.error) { console.error('scalable', method, r.error.code); throw new ScError('Scalable hat die Anfrage abgelehnt.'); }
    return r?.result;
  }
  async open() {
    await this.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'depot', version: '1' } });
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    for (const t of (await this.call('tools/list')).tools ?? []) if (t.annotations?.readOnlyHint === true) this.readOnly.add(t.name);
  }
  /** Calls a tool, but only one that Scalable marks as read-only. */
  async read(name: string, args: Record<string, unknown> = {}): Promise<any> {
    if (!this.readOnly.has(name)) throw new ScError('Scalable bietet diese Abfrage gerade nicht an.');
    const r = await this.call('tools/call', { name, arguments: args });
    if (r?.isError) { console.error('scalable tool failed', name); throw new ScError('Scalable konnte die Daten nicht liefern.'); }
    if (r?.structuredContent) return r.structuredContent;
    try { return JSON.parse(r?.content?.find((c: any) => c.type === 'text')?.text); } catch { throw new ScError('Scalable hat unerwartet geantwortet.'); }
  }
  async pages(name: string, args: Record<string, unknown>): Promise<any[]> {
    const out: any[] = [];
    let cursor: string | undefined, n = 0;
    do {
      // The cash account is replaced as a whole afterwards, so half a list must not pass for a full one.
      if (n++ >= MAX_PAGES) throw new ScError('Dieses Scalable-Konto hat zu viele Buchungen für einen Abgleich in der App.');
      const page = await this.read(name, { ...args, pageSize: 100, ...(cursor ? { cursor } : {}) });
      out.push(...(page.transactions ?? []));
      cursor = page.page?.nextCursor ?? undefined;
    } while (cursor);
    return out;
  }
}

export interface ScResult { fresh: Activity[]; accounts: PushedAccount[]; trades: number; more: number }

const OVERNIGHT: Record<string, string> = { DEPOSIT: 'Einzahlung', WITHDRAWAL: 'Auszahlung', INTEREST: 'Zinsen' };

export async function scRead(bearer: string, activities: Activity[]): Promise<ScResult> {
  const mcp = new Client(bearer);
  await mcp.open();
  const portfolios: any[] = (await mcp.read('list_accessible_portfolios')).portfolios ?? [];
  if (!portfolios.length) throw new ScError('Kein Broker-Portfolio bei Scalable gefunden.', 404);

  const fresh: Activity[] = [], accounts: PushedAccount[] = [], cash: PushedAccount['transactions'] = [];
  let balance = 0, trades = 0, more = 0, details = 0;
  for (const { portfolioId } of portfolios) {
    const txs: ScTx[] = await mcp.pages('list_portfolio_transactions', { portfolioId });
    const holdings: any[] = (await mcp.read('get_portfolio_holdings', { portfolioId })).holdings ?? [];
    // New rows go where this broker's positions already live.
    const votes = new Map<string, number>();
    for (const a of activities) if (a.isin && holdings.some(h => h.isin === a.isin)) votes.set(a.portfolio ?? 'main', (votes.get(a.portfolio ?? 'main') ?? 0) + 1);
    const target = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'scalable';

    // Taxes only show in the detail view. It is asked for what looks new, not for everything again on each run.
    const first = scPlan(txs, activities, target);
    const wanted = new Set(first.fresh.map(a => a.id.slice(3)));
    for (const t of txs) if (t.kind === 'cash' && t.status === 'SETTLED' && t.cash?.transactionType === 'DISTRIBUTION' && !t.cash.relatedIsin) wanted.add(t.id);
    const read = new Set<string>();
    for (const t of txs) {
      if (!wanted.has(t.id) || details >= MAX_DETAILS) continue;
      details++;
      const d = (await mcp.read('get_transaction_details', { transactionId: t.id, portfolioId })).transaction;
      t.cash = { ...t.cash, ...d?.cash };
      t.security = d?.security ?? t.security;
      read.add(t.id);
    }
    const plan = scPlan(txs, activities, target);
    const ready = plan.fresh.filter(a => read.has(a.id.slice(3)));
    more += plan.fresh.length - ready.length;
    fresh.push(...ready);
    cash.push(...plan.cash);
    const open = txs.filter(t => t.status === 'SETTLED' && t.kind !== 'cash' && t.kind !== 'non_trade_security');
    trades += open.length;
    // Field names only, no values: what an importer for trades has to expect.
    if (open[0]) console.log('scalable trade shape', open[0].kind, JSON.stringify(shape(open[0])));
    balance += Number((await mcp.read('get_portfolio_cash_breakdown', { portfolioId })).cash?.cashBalance ?? 0);
  }
  accounts.push({ uid: 'scalable-verrechnung', bank: 'Scalable Capital', name: 'Verrechnungskonto', balance, transactions: cash });

  // The overnight account is cash only and optional.
  const summary = await mcp.read('get_overnight_summary').catch(e => { if (e instanceof ScError && e.status === 409) throw e; return null; });
  if (summary?.account?.isActive && Number.isFinite(Number(summary.summary?.balance))) {
    const rows = (await mcp.pages('list_overnight_transactions', { savingsAccountId: summary.savingsAccountId })).filter(t => t.status === 'SETTLED' && Number(t.amount)).map(t => ({
      id: 'sco:' + t.id, date: String(t.lastEventAt).slice(0, 10),
      // Withdrawals come with a positive amount here, the type carries the direction.
      amount: Math.abs(Number(t.amount)) * (t.cashTransactionType === 'WITHDRAWAL' ? -1 : 1),
      party: t.description || OVERNIGHT[t.cashTransactionType] || 'Buchung', text: OVERNIGHT[t.cashTransactionType] ?? t.cashTransactionType ?? '',
    }));
    accounts.push({ uid: 'scalable-tagesgeld', bank: 'Scalable Capital', name: summary.account.displayName || 'Tagesgeld', balance: Number(summary.summary.balance), transactions: rows });
  }
  return { fresh, accounts, trades, more };
}

function shape(v: unknown): unknown {
  if (Array.isArray(v)) return v.length ? [shape(v[0])] : [];
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]));
  return v === null ? 'null' : typeof v;
}
