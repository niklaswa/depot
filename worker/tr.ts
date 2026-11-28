/** Trade Republic through its web login: session handling and a read-only preview of timeline entries missing here. */
import type { Activity } from '../shared/types';
import { trActivity, trCashRow, trKind, trKnown, trSkipReason, type TrDetail, type TrItem } from '../shared/trsync';

export interface TrEnv { DB: D1Database; SESSION_SECRET: string }

const HOST = 'https://api.traderepublic.com';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';
const APP_VERSION = '2.2631.13';
const MAX_PAGES = 300;
const MAX_DETAILS = 400;

export class TrError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

type Jar = Record<string, string>;
const cookieHeader = (jar: Jar) => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
function keep(jar: Jar, res: Response) {
  for (const c of res.headers.getSetCookie()) {
    const pair = c.split(';')[0], i = pair.indexOf('=');
    if (i > 0) jar[pair.slice(0, i).trim()] = pair.slice(i + 1);
  }
}

// The session cookies are as good as a login, so they rest encrypted with a key only the worker has.
async function key(env: TrEnv) {
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode('tr-session.' + env.SESSION_SECRET)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function saveJar(env: TrEnv, uid: string, jar: Jar, ready: boolean) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(env), enc.encode(JSON.stringify(jar))));
  await env.DB.prepare('INSERT OR REPLACE INTO tr_sessions (user_id, data, ready, updated_at) VALUES (?, ?, ?, ?)').bind(uid, b64(iv) + '.' + b64(data), ready ? 1 : 0, Date.now()).run();
}
async function loadJar(env: TrEnv, uid: string): Promise<{ jar: Jar; ready: boolean; at: number } | null> {
  const row = await env.DB.prepare('SELECT data, ready, updated_at FROM tr_sessions WHERE user_id = ?').bind(uid).first<{ data: string; ready: number; updated_at: number }>();
  if (!row) return null;
  try {
    const [iv, data] = row.data.split('.');
    return { jar: JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(env), unb64(data)))), ready: !!row.ready, at: row.updated_at };
  } catch { return null; }
}

async function loginHeaders(env: TrEnv, uid: string): Promise<Record<string, string>> {
  const id = [...new Uint8Array(await crypto.subtle.digest('SHA-512', enc.encode('tr-device.' + uid + env.SESSION_SECRET)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const info = { stableDeviceId: id, browser: 'Chrome', browserVersion: '146.0.0.0', os: 'macOS', osVersion: '10.15.7', timezone: 'Europe/Berlin', timezoneOffset: -60, screen: '1920x1080x24', preferredLanguages: ['de'], numberOfCores: 8 };
  return { 'x-tr-device-info': btoa(JSON.stringify(info)), 'x-tr-app-version': APP_VERSION, 'x-tr-platform': 'web-pro', 'accept-language': 'de' };
}

async function http(jar: Jar, method: string, path: string, opts: { body?: unknown; headers?: Record<string, string> } = {}) {
  const res = await fetch(HOST + path, {
    method,
    headers: { 'user-agent': UA, accept: 'application/json', ...opts.headers, ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(Object.keys(jar).length ? { cookie: cookieHeader(jar) } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  keep(jar, res);
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, server: res.headers.get('server') ?? '' };
}

const LOGIN_ERRORS: Record<string, string> = {
  TOO_MANY_REQUESTS: 'Zu viele Versuche. Warte einen Moment und versuche es dann erneut.',
  VALIDATION_CODE_INVALID: 'Der Code stimmt nicht.',
  PROCESS_GONE: 'Die Anmeldung ist abgelaufen, bitte neu starten.',
  NOT_FOUND: 'Die Anmeldung ist abgelaufen, bitte neu starten.',
};
function loginError(r: { status: number; json: any; server: string }): TrError {
  const code = r.json?.errors?.[0]?.errorCode as string | undefined;
  if (code && LOGIN_ERRORS[code]) return new TrError(LOGIN_ERRORS[code], 400);
  if (r.status === 400 || r.status === 401 || code) return new TrError('Trade Republic hat die Anmeldung abgelehnt. Prüfe Handynummer und PIN.', 400);
  // Anything else never reached the login itself, typically the firewall in front of it.
  console.error('tr login blocked', r.status, r.server);
  return new TrError(`Trade Republic nimmt die Anmeldung von diesem Server nicht an (HTTP ${r.status}).`, 502);
}

/** Starts the web login. The PIN is passed on and not kept anywhere. */
export async function trLogin(env: TrEnv, uid: string, phone: string, pin: string): Promise<{ processId: string }> {
  const jar: Jar = {};
  const r = await http(jar, 'POST', '/api/v2/auth/web/login', { body: { phoneNumber: phone.replace(/[\s-]/g, ''), pin }, headers: await loginHeaders(env, uid) });
  if (!r.json?.processId) throw loginError(r);
  await saveJar(env, uid, jar, false);
  return { processId: String(r.json.processId) };
}

/** Checks whether the login was confirmed in the app. */
export async function trPoll(env: TrEnv, uid: string, processId: string, code?: string): Promise<{ status: 'pending' | 'code' | 'done' }> {
  const s = await loadJar(env, uid);
  if (!s || !/^[\w-]{8,80}$/.test(processId)) throw new TrError('Die Anmeldung ist abgelaufen, bitte neu starten.', 400);
  const headers = await loginHeaders(env, uid);
  if (code) {
    const v = await http(s.jar, 'POST', `/api/v2/auth/web/login/processes/${processId}/authenticator-verification`, { body: { code: code.trim() }, headers });
    if (v.status >= 400) throw loginError(v);
  }
  const p = await http(s.jar, 'GET', `/api/v2/auth/web/login/processes/${processId}`, { headers });
  const status = p.json?.status;
  if (status === 'CONFIRMED' || status === 'COMPLETED') { await saveJar(env, uid, s.jar, true); return { status: 'done' }; }
  if (p.status >= 400 || (status && status !== 'PENDING')) throw loginError(p.status >= 400 ? p : { ...p, status: 400 });
  await saveJar(env, uid, s.jar, false);
  return { status: p.json?.requiredAction === 'AUTHENTICATOR_VERIFICATION' ? 'code' : 'pending' };
}

export async function trStatus(env: TrEnv, uid: string) {
  const row = await env.DB.prepare('SELECT ready, updated_at FROM tr_sessions WHERE user_id = ?').bind(uid).first<{ ready: number; updated_at: number }>();
  return { connected: !!row?.ready, at: row?.updated_at ?? 0 };
}
export const trForget = (env: TrEnv, uid: string) => env.DB.prepare('DELETE FROM tr_sessions WHERE user_id = ?').bind(uid).run();

/** One-shot requests over the subscription socket: subscribe, take the first full answer, unsubscribe. */
class Socket {
  private next = 1;
  private waiting = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private constructor(private ws: WebSocket) {}
  static async open(jar: Jar): Promise<Socket> {
    const res = await fetch(HOST, { headers: { upgrade: 'websocket', cookie: cookieHeader(jar), 'user-agent': UA, origin: 'https://app.traderepublic.com' } });
    const ws = res.webSocket;
    if (!ws) throw new TrError(`Die Verbindung zu Trade Republic kam nicht zustande (HTTP ${res.status}).`);
    ws.accept();
    const sock = new Socket(ws);
    await new Promise<void>((resolve, reject) => {
      const first = (e: MessageEvent) => { ws.removeEventListener('message', first); String(e.data) === 'connected' ? resolve() : reject(new TrError('Trade Republic hat die Verbindung abgelehnt.')); };
      ws.addEventListener('message', first);
      ws.addEventListener('close', () => reject(new TrError('Trade Republic hat die Verbindung geschlossen.')));
      ws.send('connect 31 ' + JSON.stringify({ locale: 'de', platformId: 'webtrading', platformVersion: 'chrome - 146.0.0', clientId: 'app.traderepublic.com', clientVersion: '5582' }));
    });
    ws.addEventListener('message', e => {
      const text = String(e.data), sp = text.indexOf(' ');
      const id = text.slice(0, sp), code = text[sp + 1], payload = text.slice(sp + 2).trimStart();
      const w = sock.waiting.get(id);
      if (!w) return;
      sock.waiting.delete(id);
      if (code === 'A') { ws.send('unsub ' + id); w.resolve(payload ? JSON.parse(payload) : {}); }
      else w.reject(new TrError(/AUTHENTICATION|UNAUTHORIZED/i.test(payload) ? 'expired' : 'Trade Republic meldet einen Fehler.', /AUTHENTICATION|UNAUTHORIZED/i.test(payload) ? 401 : 502));
    });
    ws.addEventListener('close', () => { for (const w of sock.waiting.values()) w.reject(new TrError('Trade Republic hat die Verbindung geschlossen.')); sock.waiting.clear(); });
    return sock;
  }
  get<T = any>(payload: Record<string, unknown>): Promise<T> {
    const id = String(this.next++);
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.ws.send(`sub ${id} ${JSON.stringify(payload)}`);
      setTimeout(() => { if (this.waiting.delete(id)) reject(new TrError('Trade Republic antwortet nicht.')); }, 20_000);
    });
  }
  close() { try { this.ws.close(); } catch { /* already closed */ } }
}

/** Account id of the Trade Republic cash account among the bank accounts; its session marker keeps the bank sync away from it. */
export const TR_CASH = 'tr-verrechnung';

/** Mirrors the cash account on the bank page: balance and every entry that moved cash. Replaced as a whole on each run. */
async function storeCash(env: TrEnv, uid: string, items: TrItem[], balance: number) {
  const rows = items.map(trCashRow).filter(r => r !== null);
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO bank_accounts (user_id, uid, session_id, bank, name, iban, currency, balance, balance_at, valid_until, synced_at, status, created_at) VALUES (?1, ?2, 'tr', 'Trade Republic', 'Verrechnungskonto', '', 'EUR', ?3, ?4, 4102444800000, ?4, 'ok', ?4)
       ON CONFLICT(user_id, uid) DO UPDATE SET balance = excluded.balance, balance_at = excluded.balance_at, synced_at = excluded.synced_at, status = 'ok'`,
    ).bind(uid, TR_CASH, balance, now),
    env.DB.prepare('DELETE FROM bank_tx WHERE user_id = ? AND account = ?').bind(uid, TR_CASH),
  ];
  for (let i = 0; i < rows.length; i += 300)
    stmts.push(env.DB.prepare(
      `INSERT OR REPLACE INTO bank_tx (user_id, id, account, date, amount, currency, party, text, pending)
       SELECT ?2, json_extract(value, '$.id'), ?3, json_extract(value, '$.date'), json_extract(value, '$.amount'), 'EUR', json_extract(value, '$.party'), json_extract(value, '$.text'), 0 FROM json_each(?1)`,
    ).bind(JSON.stringify(rows.slice(i, i + 300)), uid, TR_CASH));
  await env.DB.batch(stmts);
}

export interface TrPreview {
  /** Entries missing here, ready to import. */
  fresh: Activity[];
  /** Entries missing here that are only shown: corrections, corporate actions, and details that did not add up. */
  skipped: { id: string; date: string; title: string; subtitle: string; amount: number; reason: string }[];
  known: number;
  total: number;
  cash: number | null;
}

/** Reads the timeline and works out which entries are missing here. Nothing is written. */
export async function trPreview(env: TrEnv, uid: string, activities: Activity[]): Promise<TrPreview> {
  const s = await loadJar(env, uid);
  if (!s?.ready) throw new TrError('Nicht bei Trade Republic angemeldet.', 401);
  const refreshed = await http(s.jar, 'GET', '/api/v1/auth/web/session');
  if (refreshed.status !== 200) {
    await trForget(env, uid);
    throw new TrError('Die Anmeldung bei Trade Republic ist abgelaufen. Melde dich neu an.', 401);
  }
  await saveJar(env, uid, s.jar, true);

  const sock = await Socket.open(s.jar);
  try {
    const items: TrItem[] = [];
    let after: string | null = null, pages = 0;
    do {
      const page: { items?: TrItem[]; cursors?: { after?: string | null } } = await sock.get({ type: 'timelineTransactions', after });
      items.push(...(page.items ?? []));
      after = page.cursors?.after ?? null;
    } while (after && ++pages < MAX_PAGES);

    const relevant = items.filter(i => trKind(i));
    const known = trKnown(items, activities);
    const missing = relevant.filter(i => !known.has(i.id));
    const fresh: Activity[] = [], skipped: TrPreview['skipped'] = [];
    const skip = (it: TrItem, reason: string) => skipped.push({ id: it.id, date: it.timestamp.slice(0, 10), title: it.title, subtitle: it.subtitle ?? '', amount: it.amount?.value ?? 0, reason });
    const wanted = missing.filter(it => { const reason = trSkipReason(it); if (reason) skip(it, reason); return !reason; });
    for (const it of wanted.splice(MAX_DETAILS)) skip(it, 'Zu viele neue Einträge in einem Lauf, bitte danach erneut synchronisieren');
    for (let i = 0; i < wanted.length; i += 6)
      await Promise.all(wanted.slice(i, i + 6).map(async it => {
        try { fresh.push(trActivity(it, await sock.get<TrDetail>({ type: 'timelineDetailV2', id: it.id }))); }
        catch (e) { skip(it, e instanceof Error && !(e instanceof TrError) ? e.message : 'Details nicht abrufbar'); }
      }));
    const cash = await sock.get<{ amount?: number }[]>({ type: 'cash' }).then(c => (Array.isArray(c) ? c.reduce((sum, x) => sum + (x.amount ?? 0), 0) : null), () => null);
    if (cash !== null) await storeCash(env, uid, items, cash);
    fresh.sort((a, b) => b.date.localeCompare(a.date));
    skipped.sort((a, b) => b.date.localeCompare(a.date));
    return { fresh, skipped, known: known.size, total: relevant.length, cash };
  } finally { sock.close(); }
}
