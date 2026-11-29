// Syncs a Scalable Capital broker account into Depot through Scalable's official MCP interface. Scalable only lets
// approved web apps sign in, so this runs on your machine: OAuth in the browser, redirect to 127.0.0.1.
// It adds missing dividends and interest after showing them, and mirrors the cash account. Nothing existing is changed,
// and only tools that Scalable marks as read-only are ever called.
// Usage: node scripts/scalable-sync.ts [base-url]   (default https://depot.niklas.top; add --yes to skip the question)
// The session is kept in .scalable/ (gitignored), the Depot token is read from .password.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { createInterface } from 'node:readline';
import { scPlan, type ScTx } from '../shared/scalable.ts';

const BASE = 'https://mcp.scalable.capital';
const MCP = BASE + '/mcp';
const PORT = 47862;
const REDIRECT = `http://127.0.0.1:${PORT}/callback`;
const DIR = new URL('../.scalable/', import.meta.url).pathname;
mkdirSync(DIR, { recursive: true });
const clientFile = DIR + 'client.json', sessionFile = DIR + 'session.json';
const b64url = (b: Buffer) => b.toString('base64url');

async function clientId(): Promise<string> {
  if (existsSync(clientFile)) return JSON.parse(readFileSync(clientFile, 'utf8')).client_id;
  const res = await fetch(BASE + '/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Depot (lokales Skript)', redirect_uris: [REDIRECT], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: 'openid profile offline_access' }),
  });
  const data = (await res.json()) as { client_id?: string; error_description?: string };
  if (!data.client_id) throw new Error('Registrierung abgelehnt: ' + (data.error_description ?? res.status));
  writeFileSync(clientFile, JSON.stringify({ client_id: data.client_id }), { mode: 0o600 });
  return data.client_id;
}

interface Session { access_token: string; refresh_token?: string; expires_at: number }
async function token(client: string, params: Record<string, string>): Promise<Session> {
  const res = await fetch(BASE + '/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: client, resource: MCP, ...params }) });
  const data = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!data.access_token) throw new Error('Token abgelehnt: ' + (data.error_description ?? data.error ?? res.status));
  const s = { access_token: data.access_token, refresh_token: data.refresh_token ?? params.refresh_token, expires_at: Date.now() + (data.expires_in ?? 600) * 1000 };
  writeFileSync(sessionFile, JSON.stringify(s), { mode: 0o600 });
  console.log(`Token erhalten (gültig ${Math.round((data.expires_in ?? 0) / 60)} min, Refresh-Token: ${data.refresh_token ? 'ja' : 'nein'}).`);
  return s;
}

async function signIn(client: string): Promise<Session> {
  const verifier = b64url(randomBytes(48)), state = b64url(randomBytes(16));
  const url = BASE + '/authorize?' + new URLSearchParams({
    response_type: 'code', client_id: client, redirect_uri: REDIRECT, scope: 'openid profile offline_access', state, resource: MCP,
    code_challenge: b64url(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
  });
  const code = await new Promise<string>((resolve, reject) => {
    const server = createServer((req, res) => {
      const q = new URL(req.url ?? '/', REDIRECT).searchParams;
      if (!req.url?.startsWith('/callback')) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<body style="font:16px system-ui;padding:40px">Fertig. Du kannst dieses Fenster schließen und zum Terminal zurückkehren.</body>');
      server.close();
      if (q.get('state') !== state) reject(new Error('Die Antwort passt nicht zur Anfrage.'));
      else if (q.get('code')) resolve(q.get('code')!);
      else reject(new Error('Anmeldung abgelehnt: ' + (q.get('error_description') ?? q.get('error') ?? 'unbekannt')));
    }).listen(PORT, '127.0.0.1', () => {
      console.log('Der Browser öffnet sich für die Anmeldung bei Scalable Capital. Falls nicht, öffne diese Adresse selbst:\n' + url + '\n');
      execFile('open', [url], () => undefined);
    });
    setTimeout(() => { server.close(); reject(new Error('Zeit abgelaufen, keine Anmeldung erhalten.')); }, 5 * 60_000);
  });
  return token(client, { grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: verifier });
}

class Mcp {
  private id = 1;
  private session = '';
  private bearer: string;
  constructor(bearer: string) { this.bearer = bearer; }
  private async post(body: unknown): Promise<any> {
    const res = await fetch(MCP, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer ' + this.bearer, ...(this.session ? { 'mcp-session-id': this.session, 'mcp-protocol-version': '2025-06-18' } : {}) },
      body: JSON.stringify(body),
    });
    this.session = res.headers.get('mcp-session-id') ?? this.session;
    const text = await res.text();
    if (!res.ok) throw new Error(`MCP ${res.status}: ${text.slice(0, 300)}`);
    if (!text) return null;
    // Answers come as plain JSON or as a server-sent event stream carrying the JSON in data lines.
    const json = res.headers.get('content-type')?.includes('text/event-stream') ? text.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).filter(Boolean).pop() : text;
    return json ? JSON.parse(json) : null;
  }
  async call(method: string, params: unknown = {}) {
    const r = await this.post({ jsonrpc: '2.0', id: this.id++, method, params });
    if (r?.error) throw new Error(`${method}: ${r.error.message}`);
    return r?.result;
  }
  async init() {
    const r = await this.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'depot-sync', version: '1' } });
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return r;
  }
  /** Calls a tool and unwraps its structured or JSON text result. */
  async tool(name: string, args: Record<string, unknown> = {}) {
    const r = await this.call('tools/call', { name, arguments: args });
    if (r?.isError) throw new Error(`${name}: ${r.content?.[0]?.text?.slice(0, 300)}`);
    if (r?.structuredContent) return r.structuredContent;
    const text = r?.content?.find((c: any) => c.type === 'text')?.text;
    try { return JSON.parse(text); } catch { return text; }
  }
}

const args = process.argv.slice(2);
const base = (args.find(a => a.startsWith('http')) ?? 'https://depot.niklas.top').replace(/\/$/, '');
const depotToken = readFileSync(new URL('../.password', import.meta.url), 'utf8').trim();
async function depot<T = any>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(base + '/api' + path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: 'Bearer ' + depotToken, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(`Depot ${path}: ${data.error ?? res.status}`);
  return data;
}

const client = await clientId();
let s: Session | null = existsSync(sessionFile) ? JSON.parse(readFileSync(sessionFile, 'utf8')) : null;
// A saved session is renewed quietly; the browser only opens when Scalable no longer accepts it.
if (s && s.expires_at < Date.now() + 60_000) s = s.refresh_token ? await token(client, { grant_type: 'refresh_token', refresh_token: s.refresh_token }).catch(() => null) : null;
if (!s) s = await signIn(client);

const mcp = new Mcp(s.access_token);
await mcp.init();
const tools: any[] = (await mcp.call('tools/list')).tools ?? [];
const readOnly = new Set(tools.filter(t => t.annotations?.readOnlyHint === true).map(t => t.name));
const read = (name: string, a: Record<string, unknown> = {}) => {
  // Nothing that could change the account is ever called from here.
  if (!readOnly.has(name)) throw new Error(`${name} ist bei Scalable nicht als nur lesend markiert und wird nicht aufgerufen.`);
  return mcp.tool(name, a);
};

const portfolios: any[] = (await read('list_accessible_portfolios')).portfolios ?? [];
if (!portfolios.length) throw new Error('Kein Broker-Portfolio bei Scalable gefunden.');
const state = await depot<{ activities: any[] }>('/backup/export');
const activities = state.activities.filter(a => !a.deleted);
let fresh: any[] = [], known = 0;
const skipped: { date: string; title: string; amount: number; reason: string }[] = [], cashRows: any[] = [];
let balance = 0;
for (const pf of portfolios) {
  const portfolioId = pf.portfolioId;
  const txs: ScTx[] = [];
  let cursor: string | undefined, pages = 0;
  do {
    const page: any = await read('list_portfolio_transactions', { portfolioId, pageSize: 100, ...(cursor ? { cursor } : {}) });
    txs.push(...(page.transactions ?? []));
    cursor = page.page?.nextCursor ?? undefined;
  } while (cursor && ++pages < 200);
  // Taxes only show in the detail view, and only income needs them.
  for (const t of txs) {
    if (t.kind !== 'cash' || t.status !== 'SETTLED' || !['DISTRIBUTION', 'INTEREST'].includes(t.cash?.transactionType ?? '')) continue;
    const d: any = await read('get_transaction_details', { transactionId: t.id, portfolioId });
    t.cash = { ...t.cash, ...d.transaction?.cash };
    t.security = d.transaction?.security ?? t.security;
  }
  const holdings: any[] = (await read('get_portfolio_holdings', { portfolioId })).holdings ?? [];
  // New rows go where this broker's positions already live, so one depot does not end up split across two portfolios.
  const votes = new Map<string, number>();
  for (const a of activities) if (a.isin && holdings.some(h => h.isin === a.isin)) votes.set(a.portfolio ?? 'main', (votes.get(a.portfolio ?? 'main') ?? 0) + 1);
  const target = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'scalable';
  const plan = scPlan(txs, activities, target);
  fresh.push(...plan.fresh); known += plan.known; skipped.push(...plan.skipped); cashRows.push(...plan.cash);
  balance += Number((await read('get_portfolio_cash_breakdown', { portfolioId })).cash?.cashBalance ?? 0);
  console.log(`${pf.displayName ?? 'Portfolio'}: ${txs.length} Transaktionen, ${holdings.length} Position(en), Zielportfolio in Depot: ${target}`);
}

// The overnight account (Tagesgeld) is cash only: it is mirrored as a bank account, nothing of it becomes an activity.
let overnight: { name: string; balance: number; rows: { id: string; date: string; amount: number; party: string; text: string }[] } | null = null;
const summary: any = await read('get_overnight_summary').catch(() => null);
if (summary?.account?.isActive) {
  const rows: NonNullable<typeof overnight>['rows'] = [];
  const LABEL: Record<string, string> = { DEPOSIT: 'Einzahlung', WITHDRAWAL: 'Auszahlung', INTEREST: 'Zinsen' };
  let cursor: string | undefined, pages = 0;
  do {
    const page: any = await read('list_overnight_transactions', { savingsAccountId: summary.savingsAccountId, pageSize: 100, ...(cursor ? { cursor } : {}) });
    for (const t of page.transactions ?? []) {
      if (t.status !== 'SETTLED' || !Number(t.amount)) continue;
      // Withdrawals come with a positive amount here, the type carries the direction.
      const amount = Math.abs(Number(t.amount)) * (t.cashTransactionType === 'WITHDRAWAL' ? -1 : 1);
      rows.push({ id: 'sco:' + t.id, date: String(t.lastEventAt).slice(0, 10), amount, party: t.description || LABEL[t.cashTransactionType] || 'Buchung', text: LABEL[t.cashTransactionType] ?? t.cashTransactionType ?? '' });
    }
    cursor = page.page?.nextCursor ?? undefined;
  } while (cursor && ++pages < 200);
  overnight = { name: summary.account.displayName || 'Tagesgeld', balance: Number(summary.summary?.balance ?? 0), rows };
}

const eur = (v: number) => v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
console.log(`\n${fresh.length} neue Buchungen, ${known} schon in Depot vorhanden.`);
for (const a of fresh) console.log(`  + ${a.date.slice(0, 10)}  ${a.type === 'dividend' ? 'Dividende' : 'Zinsen   '}  ${a.name.padEnd(22)} brutto ${eur(a.amount).padStart(10)}  Steuer ${eur(a.tax).padStart(9)}`);
if (skipped.length) {
  console.log(`\n${skipped.length} Buchungen werden nicht übernommen:`);
  for (const k of skipped) console.log(`  - ${k.date}  ${k.title.padEnd(22)} ${eur(k.amount).padStart(10)}  ${k.reason}`);
}

if (fresh.length) {
  const yes = args.includes('--yes') || /^j/i.test(await new Promise<string>(resolve => { const rl = createInterface({ input: process.stdin, output: process.stdout }); rl.question(`\n${fresh.length} Buchungen nach ${base} übernehmen? Vorher wird eine Sicherung angelegt. [j/N] `, a => { rl.close(); resolve(a.trim()); }); }));
  if (yes) {
    await depot('/backups', { label: 'Vor dem Scalable-Sync' });
    const r = await depot<{ added: number }>('/import', { activities: fresh });
    console.log(`${r.added} Buchungen übernommen.`);
  } else console.log('Nichts übernommen.');
}
const pushed = await depot<{ rows: number }>('/bank/push', { uid: 'scalable-verrechnung', bank: 'Scalable Capital', name: 'Verrechnungskonto', balance, transactions: cashRows });
console.log(`Verrechnungskonto aktualisiert: ${eur(balance)}, ${pushed.rows} Umsätze.`);
if (overnight) {
  const r = await depot<{ rows: number }>('/bank/push', { uid: 'scalable-tagesgeld', bank: 'Scalable Capital', name: overnight.name, balance: overnight.balance, transactions: overnight.rows });
  console.log(`${overnight.name} aktualisiert: ${eur(overnight.balance)}, ${r.rows} Umsätze.`);
}
process.exit(0);
