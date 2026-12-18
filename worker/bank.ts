/** Bank accounts through Enable Banking (PSD2): consent, balances and transactions. */

export interface BankEnv {
  DB: D1Database;
  /** Application ID from the Enable Banking control panel; empty disables the bank sync. */
  EB_APP_ID?: string;
  /** PKCS#8 private key of that application, PEM. */
  EB_PRIVATE_KEY?: string;
}

const API = 'https://api.enablebanking.com';
const MAX_PAGES = 12;
const HISTORY_DAYS = 730;
/** Banks answer only a few requests per day without the account holder present, so the cron stays well below that. */
export const BACKGROUND_INTERVAL = 6 * 3600_000;

const enc = new TextEncoder();
const b64url = (bytes: Uint8Array | string) => btoa(typeof bytes === 'string' ? bytes : String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const bankReady = (env: BankEnv) => !!env.EB_APP_ID && !!env.EB_PRIVATE_KEY;

export class BankError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

async function token(env: BankEnv): Promise<string> {
  const pem = env.EB_PRIVATE_KEY!.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), c => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ typ: 'JWT', alg: 'RS256', kid: env.EB_APP_ID }));
  const body = b64url(JSON.stringify({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat, exp: iat + 600 }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(head + '.' + body));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}

/** `psu` carries the visitor's address and browser, which tells the bank that the account holder is present. */
interface Psu { ip?: string; agent?: string }

async function call<T = any>(env: BankEnv, jwt: string, path: string, init?: { method?: string; json?: unknown; psu?: Psu }): Promise<T> {
  const headers: Record<string, string> = { authorization: 'Bearer ' + jwt, accept: 'application/json' };
  if (init?.json !== undefined) headers['content-type'] = 'application/json';
  if (init?.psu?.ip) headers['psu-ip-address'] = init.psu.ip;
  if (init?.psu?.agent) headers['psu-user-agent'] = init.psu.agent;
  const res = await fetch(API + path, { method: init?.method ?? 'GET', headers, body: init?.json !== undefined ? JSON.stringify(init.json) : undefined });
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    console.error('enable banking', path.split('?')[0], res.status, detail.error, detail.message);
    if (res.status === 403 && /not active/i.test(detail.message ?? '')) throw new BankError('Die Anbindung ist noch nicht freigeschaltet. Verknüpfe zuerst dein Konto im Control Panel von Enable Banking.', 403);
    throw new BankError(detail.message || detail.error || `Die Bank-Schnittstelle antwortet mit ${res.status}.`, res.status);
  }
  return res.json() as Promise<T>;
}

/** Starts the consent at the bank and returns the page the account holder has to visit. */
export async function bankConnect(env: BankEnv, bank: string, state: string, redirectUrl: string): Promise<string> {
  const jwt = await token(env);
  const list = (await call<{ aspsps: { name: string; country: string; maximum_consent_validity?: number }[] }>(env, jwt, '/aspsps?country=DE')).aspsps ?? [];
  const q = bank.toLowerCase();
  const aspsp = list.find(a => a.name.toLowerCase() === q) ?? list.find(a => a.name.toLowerCase().includes(q));
  if (!aspsp) throw new BankError(`„${bank}“ ist über die Schnittstelle nicht erreichbar.`, 404);
  const seconds = Math.min(aspsp.maximum_consent_validity ?? 90 * 86400, 180 * 86400);
  const res = await call<{ url: string }>(env, jwt, '/auth', {
    method: 'POST',
    json: { access: { valid_until: new Date(Date.now() + (seconds - 3600) * 1000).toISOString() }, aspsp: { name: aspsp.name, country: aspsp.country }, state, redirect_url: redirectUrl, psu_type: 'personal' },
  });
  return res.url;
}

/** Turns the code of the redirect into a session and stores its accounts. */
export async function bankSession(env: BankEnv, uid: string, code: string, psu: Psu) {
  const jwt = await token(env);
  const s = await call<any>(env, jwt, '/sessions', { method: 'POST', json: { code } });
  const now = Date.now();
  const until = Date.parse(s.access?.valid_until ?? '') || now + 90 * 864e5;
  const accounts: any[] = s.accounts ?? [];
  if (!accounts.length) throw new BankError('Die Bank hat kein Konto freigegeben.', 400);
  // `name` is the account holder at most banks, the label the holder gave the account is in `details`.
  await env.DB.batch(accounts.map(a =>
    env.DB.prepare(
      `INSERT INTO bank_accounts (user_id, uid, session_id, bank, name, iban, currency, valid_until, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ok', ?)
       ON CONFLICT(user_id, uid) DO UPDATE SET session_id = excluded.session_id, valid_until = excluded.valid_until, status = 'ok', name = excluded.name`,
    ).bind(uid, a.uid, s.session_id, s.aspsp?.name ?? '', a.details || a.product || a.name || 'Konto', a.account_id?.iban ?? '', a.currency ?? 'EUR', until, now),
  ));
  return bankSync(env, uid, psu);
}

interface AccountRow { user_id: string; uid: string; session_id: string; valid_until: number; synced_at: number | null; last_date: string | null }

const BALANCE_ORDER = ['ITAV', 'CLAV', 'XPCD', 'ITBD', 'CLBD', 'OTHR'];
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

async function txId(account: string, t: any): Promise<string> {
  if (t.entry_reference) return account.slice(0, 8) + ':' + t.entry_reference;
  const raw = [account, t.booking_date, t.value_date, t.transaction_amount?.amount, t.credit_debit_indicator, (t.remittance_information ?? []).join(' '), t.creditor?.name, t.debtor?.name].join('|');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(raw)));
  return account.slice(0, 8) + ':h' + b64url(hash.slice(0, 12));
}

async function syncAccount(env: BankEnv, jwt: string, a: AccountRow, psu?: Psu) {
  const now = Date.now();
  const bal = await call<{ balances: any[] }>(env, jwt, `/accounts/${a.uid}/balances`, { psu });
  const best = [...(bal.balances ?? [])].sort((x, y) => (BALANCE_ORDER.indexOf(x.balance_type) + 99) % 99 - (BALANCE_ORDER.indexOf(y.balance_type) + 99) % 99)[0];

  // Booked rows before the overlap never change, so only the recent days are read again.
  const from = a.last_date ? day(Date.parse(a.last_date) - 10 * 864e5) : day(now - HISTORY_DAYS * 864e5);
  const rows: any[] = [];
  let key: string | undefined, pages = 0;
  do {
    const page = await call<{ transactions: any[]; continuation_key?: string }>(env, jwt, `/accounts/${a.uid}/transactions?date_from=${from}${key ? '&continuation_key=' + encodeURIComponent(key) : ''}`, { psu });
    rows.push(...(page.transactions ?? []));
    key = page.continuation_key || undefined;
  } while (key && ++pages < MAX_PAGES);

  const out = await Promise.all(rows.map(async t => {
    const amount = Number(t.transaction_amount?.amount ?? 0) * (t.credit_debit_indicator === 'DBIT' ? -1 : 1);
    const party = (amount < 0 ? t.creditor?.name : t.debtor?.name) ?? t.creditor?.name ?? t.debtor?.name ?? '';
    return {
      id: await txId(a.uid, t), date: t.booking_date ?? t.value_date ?? t.transaction_date ?? day(now), amount, currency: t.transaction_amount?.currency ?? 'EUR',
      party: String(party).slice(0, 140), text: (Array.isArray(t.remittance_information) ? t.remittance_information.join(' ') : String(t.remittance_information ?? '')).slice(0, 400),
      pending: t.status === 'PDNG' ? 1 : 0,
    };
  }));

  // Pending rows get a new reference once booked, so they are replaced on every run.
  await env.DB.prepare('DELETE FROM bank_tx WHERE user_id = ? AND account = ? AND pending = 1').bind(a.user_id, a.uid).run();
  for (let i = 0; i < out.length; i += 300)
    await env.DB.prepare(
      `INSERT OR REPLACE INTO bank_tx (user_id, id, account, date, amount, currency, party, text, pending)
       SELECT ?2, json_extract(value, '$.id'), ?3, json_extract(value, '$.date'), json_extract(value, '$.amount'), json_extract(value, '$.currency'), json_extract(value, '$.party'), json_extract(value, '$.text'), json_extract(value, '$.pending') FROM json_each(?1)`,
    ).bind(JSON.stringify(out.slice(i, i + 300)), a.user_id, a.uid).run();
  await env.DB.prepare("UPDATE bank_accounts SET balance = ?, balance_at = ?, synced_at = ?, status = 'ok' WHERE user_id = ? AND uid = ?")
    .bind(best ? Number(best.balance_amount?.amount ?? 0) : null, now, now, a.user_id, a.uid).run();
  return out.length;
}

/** Syncs the accounts of one user, or with `uid` unset the accounts that are due for a background run. */
export async function bankSync(env: BankEnv, uid: string | null, psu?: Psu): Promise<{ accounts: number; rows: number; failed: number; expired: number }> {
  if (!bankReady(env)) return { accounts: 0, rows: 0, failed: 0, expired: 0 };
  const now = Date.now();
  const q = `SELECT a.user_id, a.uid, a.session_id, a.valid_until, a.synced_at, (SELECT MAX(date) FROM bank_tx t WHERE t.user_id = a.user_id AND t.account = a.uid AND t.pending = 0) last_date FROM bank_accounts a`;
  const list = uid
    ? await env.DB.prepare(q + " WHERE a.user_id = ? AND a.session_id NOT IN ('tr', 'push')").bind(uid).all<AccountRow>()
    : await env.DB.prepare(q + " WHERE a.session_id NOT IN ('tr', 'push') AND a.status IN ('ok', 'error') AND a.valid_until > ?1 AND COALESCE(a.synced_at, 0) < ?2 LIMIT 20").bind(now, now - BACKGROUND_INTERVAL).all<AccountRow>();
  if (!list.results.length) return { accounts: 0, rows: 0, failed: 0, expired: 0 };
  const jwt = await token(env);
  let rows = 0, failed = 0, expired = 0;
  for (const a of list.results) {
    try {
      if (a.valid_until < now) throw new BankError('expired', 401);
      rows += await syncAccount(env, jwt, a, psu);
    } catch (e) {
      failed++;
      const status = e instanceof BankError ? e.status : 0;
      console.error('bank sync failed', a.uid, String(e));
      // 401/403/404/422 mean the consent is gone; anything else is retried on the next run.
      const gone = [401, 403, 404, 422].includes(status);
      if (gone) expired++;
      await env.DB.prepare('UPDATE bank_accounts SET status = ?, synced_at = ? WHERE user_id = ? AND uid = ?').bind(gone ? 'expired' : 'error', now, a.user_id, a.uid).run();
    }
  }
  return { accounts: list.results.length, rows, failed, expired };
}

export async function bankState(env: BankEnv, uid: string) {
  const [accounts, tx] = await Promise.all([
    env.DB.prepare('SELECT uid, bank, name, iban, currency, balance, balance_at, valid_until, synced_at, status FROM bank_accounts WHERE user_id = ? ORDER BY created_at').bind(uid).all(),
    env.DB.prepare('SELECT id, account, date, amount, currency, party, text, pending FROM bank_tx WHERE user_id = ? ORDER BY date DESC, id LIMIT 30000').bind(uid).all(),
  ]);
  return { configured: bankReady(env), accounts: accounts.results, transactions: tx.results };
}

export async function bankRemove(env: BankEnv, uid: string, account: string) {
  const row = await env.DB.prepare('SELECT session_id FROM bank_accounts WHERE user_id = ? AND uid = ?').bind(uid, account).first<{ session_id: string }>();
  if (!row) return;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM bank_tx WHERE user_id = ? AND account = ?').bind(uid, account),
    env.DB.prepare('DELETE FROM bank_accounts WHERE user_id = ? AND uid = ?').bind(uid, account),
  ]);
  // The consent is withdrawn at the bank once no account uses the session any more.
  const left = await env.DB.prepare('SELECT COUNT(*) n FROM bank_accounts WHERE session_id = ?').bind(row.session_id).first<{ n: number }>();
  // The Trade Republic cash account is filled by its own sync and has no consent to withdraw.
  if (row.session_id !== 'tr' && row.session_id !== 'push' && !left?.n && bankReady(env)) await call(env, await token(env), `/sessions/${row.session_id}`, { method: 'DELETE' }).catch(() => undefined);
}

export interface PushedAccount { uid: string; bank: string; name: string; iban?: string; balance: number; transactions: { id: string; date: string; amount: number; party: string; text: string }[] }

/** Stores a cash account that a local sync script or a CSV import read elsewhere. Its rows are replaced as a whole on each push. */
export async function bankPush(env: BankEnv, uid: string, acc: PushedAccount) {
  if (!/^[a-z0-9-]{8,40}$/.test(acc.uid) || !Number.isFinite(acc.balance) || !Array.isArray(acc.transactions) || acc.transactions.length > 20_000) throw new BankError('Ungültiges Konto.', 400);
  const rows = acc.transactions.filter(t => t && typeof t.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && Number.isFinite(t.amount))
    .map(t => ({ id: t.id.slice(0, 200), date: t.date, amount: t.amount, party: String(t.party ?? '').slice(0, 140), text: String(t.text ?? '').slice(0, 400) }));
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `INSERT INTO bank_accounts (user_id, uid, session_id, bank, name, iban, currency, balance, balance_at, valid_until, synced_at, status, created_at) VALUES (?1, ?2, 'push', ?3, ?4, ?7, 'EUR', ?5, ?6, 4102444800000, ?6, 'ok', ?6)
       ON CONFLICT(user_id, uid) DO UPDATE SET bank = excluded.bank, name = excluded.name, iban = excluded.iban, balance = excluded.balance, balance_at = excluded.balance_at, synced_at = excluded.synced_at, status = 'ok'`,
    ).bind(uid, acc.uid, String(acc.bank).slice(0, 60), String(acc.name).slice(0, 60), acc.balance, now, /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(acc.iban ?? '') ? acc.iban : ''),
    env.DB.prepare('DELETE FROM bank_tx WHERE user_id = ? AND account = ?').bind(uid, acc.uid),
  ];
  for (let i = 0; i < rows.length; i += 300)
    stmts.push(env.DB.prepare(
      `INSERT OR REPLACE INTO bank_tx (user_id, id, account, date, amount, currency, party, text, pending)
       SELECT ?2, json_extract(value, '$.id'), ?3, json_extract(value, '$.date'), json_extract(value, '$.amount'), 'EUR', json_extract(value, '$.party'), json_extract(value, '$.text'), 0 FROM json_each(?1)`,
    ).bind(JSON.stringify(rows.slice(i, i + 300)), uid, acc.uid));
  await env.DB.batch(stmts);
  return { rows: rows.length };
}
