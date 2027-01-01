import type { Lang } from '../shared/i18n';
import type { Activity, Instrument, PriceSeries } from '../shared/types';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import { DEMO_ISINS } from '../shared/demo';
import { BRANDS, isBrand } from '../shared/brands';
import { fetchHistory, fetchQuote, MASTER_VERSION, resolveInstrument, searchInstruments } from '../shared/provider';
import { mergeSeries, YahooRun } from '../shared/yahoo';
import { BACKUP_MAX_FILE, backupCreate, backupDelete, backupExport, BackupError, backupGet, backupList, backupRestore } from './backup';
import { TR_HISTORY_UNTIL } from '../shared/trsync';
import { TrError, trForget, trLogin, trPoll, trPreview, trStatus } from './tr';
import { ScError, scRead } from './sc';
import { fillHoldings } from './xray';
import { marketIndex, marketNews } from './market';
import { DEMO, appAuth, appClaim, appDevices, appHolding, appOverview, appTimeline, appXray, appPair, appRevoke, appSignOut } from './app';
import { bankConnect, BankError, bankPush, bankReady, bankRemove, bankSession, bankState, bankSync, type PushedAccount } from './bank';

interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_PASSWORD: string;
  SESSION_SECRET: string;
  /** Client ID of the integration registered in the Parqet developer console. */
  PARQET_CLIENT_ID?: string;
  /** Enable Banking application and its private key; both empty disables the bank sync. */
  EB_APP_ID?: string;
  EB_PRIVATE_KEY?: string;
  /** App IDs (`TEAMID.bundle.id`, comma separated) that may use this site's passkeys. */
  APPLE_APP_IDS?: string;
}

const DEFAULT_BENCHMARKS = ['IE00BK5BQT80', 'US78378X1072', 'DE0008469008'];
const COLS = ['id', 'type', 'date', 'isin', 'name', 'shares', 'price', 'amount', 'fee', 'tax', 'source', 'doc', 'file', 'note', 'portfolio', 'meta'] as const;
const DOC_KINDS = ['portfolio', 'tag', 'view', 'watchlist', 'meta', 'settings'];
const SESSION_DAYS = 90;
const OWNER = 'owner';
const MAX_USERS = 500;
const MAX_ACTIVITIES = 30_000;
// Daily closes change once a day, the running day comes from the quotes.
const OPEN_TTL = 6 * 3600_000;
const QUOTE_TTL = 10 * 60_000;
const HISTORY_SHARE = 8;
const RETRY_TTL = 60 * 60_000;
// A weekend with a holiday on each side: a series that ends later than this has no gap worth a request.
const GAP_DAYS = 5;
// Most requests one instrument can take when the second source steps in: onvista, ticker, search, listing, exchange rate.
const FALLBACK_COST = 5;

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(typeof data === 'string' ? data : JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function hmac(secret: string, msg: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
async function same(a: string, b: string) {
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}
const cookieOf = (req: Request, name: string) => req.headers.get('cookie')?.match(new RegExp(`(?:^|; )${name}=([^;]+)`))?.[1];
const setCookie = (name: string, value: string, maxAge: number) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

/** Returns the signed-in user id. The static password only works as an API token for the owner's scripts. */
async function auth(req: Request, env: Env): Promise<string | null> {
  const bearer = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (bearer) return bearer.startsWith('dev_') ? appAuth(env, bearer) : (await same(bearer, env.APP_PASSWORD)) ? OWNER : null;
  const [exp, uid, sig] = cookieOf(req, 'depot')?.split('.') ?? [];
  if (!exp || !uid || !sig || Number(exp) < Date.now()) return null;
  return (await same(sig, await hmac(env.SESSION_SECRET, exp + '.' + uid))) ? uid : null;
}
async function session(env: Env, uid: string): Promise<string> {
  const exp = String(Date.now() + SESSION_DAYS * 864e5);
  return setCookie('depot', `${exp}.${uid}.${await hmac(env.SESSION_SECRET, exp + '.' + uid)}`, SESSION_DAYS * 86400);
}

// The WebAuthn challenge travels in a signed, short-lived cookie, so no server state is needed.
async function putChallenge(env: Env, data: Record<string, unknown>): Promise<string> {
  const body = b64(enc.encode(JSON.stringify({ ...data, exp: Date.now() + 5 * 60_000 })));
  return setCookie('depot_ch', `${body}.${await hmac(env.SESSION_SECRET, 'ch.' + body)}`, 300);
}
async function takeChallenge(req: Request, env: Env): Promise<any | null> {
  const [body, sig] = cookieOf(req, 'depot_ch')?.split('.') ?? [];
  if (!body || !sig || !(await same(sig, await hmac(env.SESSION_SECRET, 'ch.' + body)))) return null;
  const data = JSON.parse(new TextDecoder().decode(unb64(body)));
  return data.exp > Date.now() ? data : null;
}

async function authApi(req: Request, env: Env, path: string, uid: string | null): Promise<Response | null> {
  const url = new URL(req.url);
  const rpID = url.hostname, origin = url.origin;
  const body = req.method === 'POST' ? ((await req.json().catch(() => ({}))) as any) : {};

  if (path === '/api/auth/register/options') {
    let target = uid, name = String(body.name ?? '').trim().slice(0, 40);
    if (!target) {
      if (!name) return json({ error: 'Bitte gib einen Namen an.' }, 400);
      {
        const count = await env.DB.prepare('SELECT COUNT(*) n FROM users').first<{ n: number }>();
        if ((count?.n ?? 0) >= MAX_USERS) return json({ error: 'Aktuell sind keine neuen Konten möglich.' }, 403);
        target = 'u' + crypto.randomUUID().replace(/-/g, '');
      }
    } else {
      name = (await env.DB.prepare('SELECT name FROM users WHERE id = ?').bind(target).first<{ name: string }>())?.name ?? (name || 'Depot');
    }
    const existing = await env.DB.prepare('SELECT id, transports FROM credentials WHERE user_id = ?').bind(target).all<{ id: string; transports: string | null }>();
    const options = await generateRegistrationOptions({
      rpName: 'Depot', rpID, userName: name, userDisplayName: name, userID: enc.encode(target), attestationType: 'none',
      excludeCredentials: existing.results.map(c => ({ id: c.id, transports: c.transports ? JSON.parse(c.transports) : undefined })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    });
    return json(options, 200, { 'set-cookie': await putChallenge(env, { c: options.challenge, uid: target, name, kind: 'reg' }) });
  }

  if (path === '/api/auth/register/verify') {
    const ch = await takeChallenge(req, env);
    if (!ch || ch.kind !== 'reg') return json({ error: 'Die Anfrage ist abgelaufen, bitte erneut versuchen.' }, 400);
    const res = await verifyRegistrationResponse({ response: body.response, expectedChallenge: ch.c, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false });
    if (!res.verified || !res.registrationInfo) return json({ error: 'Der Passkey konnte nicht bestätigt werden.' }, 400);
    const cred = res.registrationInfo.credential;
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO users (id, name, created_at) VALUES (?, ?, ?)').bind(ch.uid, ch.name, Date.now()),
      env.DB.prepare('INSERT INTO credentials (id, user_id, public_key, counter, transports, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(cred.id, ch.uid, b64(cred.publicKey), cred.counter, JSON.stringify(cred.transports ?? []), Date.now()),
    ]);
    const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
    headers.append('set-cookie', await session(env, ch.uid));
    headers.append('set-cookie', setCookie('depot_ch', '', 0));
    return new Response(JSON.stringify({ ok: true }), { headers });
  }

  if (path === '/api/auth/login/options') {
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'preferred' });
    return json(options, 200, { 'set-cookie': await putChallenge(env, { c: options.challenge, kind: 'auth' }) });
  }

  if (path === '/api/auth/login/verify') {
    const ch = await takeChallenge(req, env);
    if (!ch || ch.kind !== 'auth') return json({ error: 'Die Anfrage ist abgelaufen, bitte erneut versuchen.' }, 400);
    const cred = await env.DB.prepare('SELECT id, user_id, public_key, counter, transports FROM credentials WHERE id = ?').bind(String(body.response?.id ?? '')).first<{ id: string; user_id: string; public_key: string; counter: number; transports: string | null }>();
    if (!cred) return json({ error: 'Dieser Passkey ist hier nicht bekannt.' }, 401);
    const res = await verifyAuthenticationResponse({
      response: body.response, expectedChallenge: ch.c, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false,
      credential: { id: cred.id, publicKey: unb64(cred.public_key), counter: cred.counter, transports: cred.transports ? JSON.parse(cred.transports) : undefined },
    });
    if (!res.verified) return json({ error: 'Anmeldung fehlgeschlagen.' }, 401);
    await env.DB.prepare('UPDATE credentials SET counter = ? WHERE id = ?').bind(res.authenticationInfo.newCounter, cred.id).run();
    const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
    headers.append('set-cookie', await session(env, cred.user_id));
    headers.append('set-cookie', setCookie('depot_ch', '', 0));
    return new Response(JSON.stringify({ ok: true }), { headers });
  }

  if (path === '/api/logout') return json({ ok: true }, 200, { 'set-cookie': setCookie('depot', '', 0) });
  return null;
}

/** ISINs that need prices without being held: benchmarks and watchlist entries. */
async function watched(env: Env): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT kind, data FROM docs WHERE kind IN ('settings', 'watchlist')").all<{ kind: string; data: string }>();
  const out = new Set<string>();
  let custom = false;
  for (const r of rows.results) {
    const d = JSON.parse(r.data);
    if (r.kind === 'settings' && Array.isArray(d.benchmarks)) { custom = true; d.benchmarks.forEach((b: string) => out.add(b)); }
    if (r.kind === 'watchlist') (d.isins ?? []).forEach((b: string) => out.add(b));
  }
  if (!custom) DEFAULT_BENCHMARKS.forEach(b => out.add(b));
  return [...out];
}

/** Latest quote per ISIN: trading day, price and the time it was fetched. */
type Quotes = Record<string, [string, number, number]>;

/** Appends the latest quote to a stored series when it is newer than the last daily close. */
function withQuote(series: string, q: [string, number, number] | undefined): string {
  const last = series.match(/\["(\d{4}-\d{2}-\d{2})",[^\]]*\]\]$/)?.[1];
  return q && last && q[0] > last ? `${series.slice(0, -1)},["${q[0]}",${q[1]}]]` : series;
}

/** Known by name only: the snapshot with listing, sector and splits did not load. */
const sketchy = (i: Instrument) => !!i.priced && ['stock', 'etf', 'fund'].includes(i.type) && !i.provider?.idNotation;

/** Resolves new instruments and refreshes quotes and stale price series within a request budget. */
async function refresh(env: Env, budget: number, force: boolean): Promise<{ remaining: number; updated: number; processed: number }> {
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const [usage, instRows, priceRows, bench, quoteRow] = await Promise.all([
    env.DB.prepare(
      `SELECT isin, MIN(date) first, MAX(date) last, MAX(name) name,
        SUM(CASE WHEN type IN ('buy','transfer_in') THEN shares WHEN type IN ('sell','transfer_out') THEN -shares ELSE 0 END) net
       FROM activities WHERE deleted = 0 AND isin IS NOT NULL GROUP BY isin`,
    ).all<{ isin: string; first: string; last: string; name: string; net: number }>(),
    env.DB.prepare('SELECT isin, data, resolved_at FROM instruments').all<{ isin: string; data: string; resolved_at: number }>(),
    env.DB.prepare("SELECT isin, from_date, updated_at, json_extract(series, '$[#-1][0]') last FROM prices").all<{ isin: string; from_date: string; updated_at: number; last: string | null }>(),
    watched(env),
    env.DB.prepare("SELECT value FROM kv WHERE key = 'quotes'").first<{ value: string }>(),
  ]);
  const inst = new Map(instRows.results.map(r => [r.isin, { data: JSON.parse(r.data) as Instrument, at: r.resolved_at }]));
  const prices = new Map(priceRows.results.map(r => [r.isin, r]));
  const firstDay = usage.results.reduce((m, u) => (u.first < m ? u.first : m), today).slice(0, 10);
  const wanted = usage.results.map(u => ({ isin: u.isin, name: u.name, from: u.first.slice(0, 10), to: u.last.slice(0, 10), open: Math.abs(u.net) > 1e-6 }));
  for (const b of bench) if (!wanted.some(w => w.isin === b)) wanted.push({ isin: b, name: b, from: firstDay, to: today, open: true });

  const shift = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
  let remaining = 0, updated = 0, processed = 0;
  const writes: D1PreparedStatement[] = [];
  const closes: D1PreparedStatement[] = [];

  // Latest quotes first: they are cheap and carry the running day, which the daily closes lack until the next morning.
  const oldQuotes: Quotes = quoteRow ? JSON.parse(quoteRow.value) : {};
  const quotes: Quotes = {};
  let due: { isin: string; data: Instrument; at: number }[] = [];
  for (const w of wanted) {
    const known = inst.get(w.isin), q = oldQuotes[w.isin];
    if (!w.open || !known?.data.priced) continue;
    if (q) quotes[w.isin] = q;
    if (force || !q || now - q[2] >= QUOTE_TTL) due.push({ isin: w.isin, data: known.data, at: q?.[2] ?? 0 });
  }
  // Oldest first, and a share of the budget stays with master data and daily closes.
  const room = Math.max(0, budget - HISTORY_SHARE);
  remaining += Math.max(0, due.length - room);
  due = due.sort((a, b) => a.at - b.at).slice(0, room);
  budget -= due.length;
  for (let i = 0; i < due.length; i += 8) {
    await Promise.all(due.slice(i, i + 8).map(async d => {
      const old = quotes[d.isin];
      try {
        const q = await fetchQuote(d.data);
        if (q) {
          // The last quote of a finished day becomes its close, so the history grows even when no source delivers one.
          if (old && old[0] < q[0]) closes.push(env.DB.prepare(
            "UPDATE prices SET series = json_insert(series, '$[#]', json_array(?2, ?3)) WHERE isin = ?1 AND json_extract(series, '$[#-1][0]') < ?2",
          ).bind(d.isin, old[0], old[1]));
          if (!old || old[0] !== q[0] || old[1] !== q[1]) updated++;
          quotes[d.isin] = [q[0], q[1], now];
        }
        else if (old) old[2] = now;
      } catch (e) {
        console.error('quote failed', d.isin, String(e));
        if (old) old[2] = now;
      }
    }));
  }
  processed += due.length;
  // In one batch: a close that is not stored must not be overwritten by the next quote.
  if (due.length) await env.DB.batch([...closes, env.DB.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES ('quotes', ?)").bind(JSON.stringify(quotes))]);

  const yahoo = new YahooRun();
  let blocked = false;

  for (const w of wanted) {
    let known = inst.get(w.isin);
    const from = shift(w.from, -10);
    const p = prices.get(w.isin);
    const needResolve = !known || (known.data.v ?? 1) < MASTER_VERSION || ((!known.data.priced || sketchy(known.data)) && now - known.at > 7 * 864e5);
    const untried = p && !p.last && known?.data.provider && known.data.provider.yahoo === undefined && now - p.updated_at > RETRY_TTL;
    const stale = !p || untried || p.from_date > from || (w.open && now - p.updated_at > OPEN_TTL);
    if (!needResolve && (!known!.data.priced || !stale)) continue;
    const wantPrices = stale || needResolve;
    const cost = (needResolve ? 3 : 0) + FALLBACK_COST;
    if (budget < cost) { remaining++; continue; }
    const before = yahoo.requests;
    if (needResolve) budget -= 3;
    processed++;
    try {
      if (needResolve) {
        const data = await resolveInstrument(w.isin, w.name);
        // What the second source found out stays when the master data is still incomplete.
        if (known && sketchy(data)) {
          data.splits ??= known.data.splits;
          if (data.provider) data.provider.yahoo ??= known.data.provider?.yahoo;
        }
        known = { data, at: now };
        writes.push(env.DB.prepare('INSERT OR REPLACE INTO instruments (isin, data, resolved_at) VALUES (?, ?, ?)').bind(w.isin, JSON.stringify(data), now));
      }
      const inst = known!.data;
      if (!inst.priced || !wantPrices) continue;
      const end = w.open ? today : shift(w.to, 10);
      const stored = async (): Promise<PriceSeries> => JSON.parse((await env.DB.prepare('SELECT series FROM prices WHERE isin = ?').bind(w.isin).first<{ series: string }>())?.series ?? '[]');
      let series: PriceSeries = [];
      let failed: unknown = null;
      if (!blocked) {
        budget--;
        try { series = await fetchHistory(inst, from); } catch (e) {
          failed = e;
          // Refused once means refused for all, so the rest of the run does not ask again.
          if (/^Error: 429 /.test(String(e))) { blocked = true; console.warn('onvista history refused', w.isin); }
        }
      }
      if (series.length) {
        // Closes noted from quotes stay when the source lags behind.
        const end0 = series[series.length - 1][0];
        series = [...series, ...(await stored()).filter(s => s[0] > end0)];
      } else {
        const complete = p?.last && p.from_date <= from && (!w.open || p.last >= shift(today, quotes[w.isin] ? -GAP_DAYS : -1));
        if (!complete) {
          const old = await stored();
          const head = !old.length || !p || p.from_date > from;
          const r = await yahoo.history(inst, head ? from : shift(old[old.length - 1][0], -30), today, old);
          if (inst.provider && (inst.provider.yahoo !== r.symbol || (r.splits.length && !inst.splits))) {
            inst.provider.yahoo = r.symbol;
            if (r.splits.length && !inst.splits) inst.splits = r.splits;
            writes.push(env.DB.prepare('INSERT OR REPLACE INTO instruments (isin, data, resolved_at) VALUES (?, ?, ?)').bind(w.isin, JSON.stringify(inst), known!.at));
          }
          if (!r.series.length && failed && !blocked) throw failed;
          series = mergeSeries(old, r.series);
        } else {
          writes.push(env.DB.prepare('UPDATE prices SET updated_at = ? WHERE isin = ?').bind(now, w.isin));
          continue;
        }
      }
      if (!w.open) series = series.filter(s => s[0] <= end);
      writes.push(env.DB.prepare('INSERT OR REPLACE INTO prices (isin, series, from_date, updated_at) VALUES (?, ?, ?, ?)').bind(w.isin, JSON.stringify(series), from, now));
      updated++;
    } catch (e) {
      console.error('refresh failed', w.isin, String(e));
      // Back off instead of retrying on every page load.
      if (p) writes.push(env.DB.prepare('UPDATE prices SET updated_at = ? WHERE isin = ?').bind(now - OPEN_TTL + RETRY_TTL, w.isin));
      else if (known) writes.push(env.DB.prepare('INSERT OR REPLACE INTO prices (isin, series, from_date, updated_at) VALUES (?, ?, ?, ?)').bind(w.isin, '[]', from, now - OPEN_TTL + RETRY_TTL));
    } finally {
      budget -= yahoo.requests - before;
    }
  }
  for (let i = 0; i < writes.length; i += 20) await env.DB.batch(writes.slice(i, i + 20));
  if (updated) await env.DB.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES ('prices_at', ?)").bind(String(now)).run();
  return { remaining, updated, processed };
}

const PARQET = 'https://connect.parqet.com';

/** Exchanges the OAuth code and copies the shared Parqet portfolios into this account. The token is not stored. */
async function importParqet(env: Env, uid: string, clientId: string, code: string, verifier: string, redirectUri: string) {
  const tokenRes = await fetch(PARQET + '/oauth2/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier }),
  });
  if (!tokenRes.ok) throw new Error('Parqet hat die Anmeldung abgelehnt (' + tokenRes.status + ').');
  const token = ((await tokenRes.json()) as { access_token: string }).access_token;
  const get = async (path: string) => {
    const res = await fetch(PARQET + path, { headers: { authorization: 'Bearer ' + token, accept: 'application/json' } });
    if (!res.ok) throw new Error(`Parqet ${path.split('?')[0]}: ${res.status}`);
    return res.json() as Promise<any>;
  };
  const local = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).replace(' ', 'T').slice(0, 16);
  const portfolios: any[] = (await get('/portfolios')).items ?? [];
  const rows: Activity[] = [];
  const docs: D1PreparedStatement[] = [];
  let skipped = 0, requests = 1;
  for (const pf of portfolios.slice(0, 10)) {
    const pid = 'pq-' + pf.id;
    docs.push(env.DB.prepare('INSERT OR REPLACE INTO docs (user_id, kind, id, data, updated_at) VALUES (?, ?, ?, ?, ?)').bind(uid, 'portfolio', pid, JSON.stringify({ name: pf.name }), Date.now()));
    const names = new Map<string, string>();
    for (const h of (await get(`/portfolios/${pf.id}/holdings`)).items ?? []) names.set(h.id, h.nickname || h.asset?.name || h.name || '');
    requests++;
    let cursor: string | null = null;
    do {
      if (++requests > 40) throw new Error('Dieses Parqet-Konto ist zu groß für einen Import in einem Schritt.');
      const page: any = await get(`/portfolios/${pf.id}/activities?limit=500${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
      for (const p of page.activities ?? []) {
        const isin = p.asset?.isin ?? (p.asset?.symbol ? 'CRYPTO-' + p.asset.symbol : null);
        const type = p.type === 'fees_taxes' ? 'tax' : p.type;
        if (!['buy', 'sell', 'dividend', 'interest', 'transfer_in', 'transfer_out', 'tax'].includes(type) || (!isin && type !== 'interest' && type !== 'tax')) { skipped++; continue; }
        rows.push({
          id: 'pq:' + p.id, type, date: local(p.datetime), isin, name: names.get(p.holdingId) || isin || 'Parqet',
          shares: p.shares ?? 0, price: p.price ?? null, amount: type === 'tax' ? 0 : p.amount ?? 0, fee: p.fee ?? 0,
          tax: type === 'tax' ? (p.amount ?? 0) + (p.tax ?? 0) : p.tax ?? 0, source: 'manual', portfolio: pid, note: p.description || 'aus Parqet importiert',
        });
      }
      cursor = page.cursor ?? null;
    } while (cursor);
  }
  const have = await env.DB.prepare('SELECT COUNT(*) n FROM activities WHERE user_id = ?').bind(uid).first<{ n: number }>();
  if ((have?.n ?? 0) + rows.length > MAX_ACTIVITIES) throw new Error(`Mehr als ${MAX_ACTIVITIES} Aktivitäten pro Konto sind nicht möglich.`);
  let added = 0;
  for (let i = 0; i < rows.length; i += 400) {
    const res = await env.DB.prepare(
      `INSERT OR IGNORE INTO activities (user_id, ${COLS.join(', ')}, deleted, updated_at)
       SELECT ?3, ${COLS.map(c => `json_extract(value, '$.${c}')`).join(', ')}, 0, ?2 FROM json_each(?1)`,
    ).bind(JSON.stringify(rows.slice(i, i + 400)), Date.now(), uid).run();
    added += res.meta.changes ?? 0;
  }
  if (docs.length) await env.DB.batch(docs);
  return { portfolios: portfolios.map(p => p.name), added, known: rows.length - added, skipped };
}

/** Price series this user can need, as JSON: own holdings, benchmarks and watchlists, each with the latest quote. */
async function userPrices(env: Env, uid: string): Promise<string> {
  const rows = await env.DB.prepare(
    `SELECT isin, series FROM prices WHERE isin IN (SELECT DISTINCT isin FROM activities WHERE user_id = ?1 AND deleted = 0 AND isin IS NOT NULL)
      OR isin IN (SELECT value FROM docs, json_each(docs.data, '$.isins') WHERE user_id = ?1 AND kind = 'watchlist')
      OR isin IN (SELECT value FROM docs, json_each(docs.data, '$.benchmarks') WHERE user_id = ?1 AND kind = 'settings')
      OR isin IN (SELECT value FROM json_each(?2))`,
  ).bind(uid, JSON.stringify(DEFAULT_BENCHMARKS)).all<{ isin: string; series: string }>();
  const quotes: Quotes = JSON.parse((await env.DB.prepare("SELECT value FROM kv WHERE key = 'quotes'").first<{ value: string }>())?.value ?? '{}');
  return '{' + rows.results.map(r => `${JSON.stringify(r.isin)}:${withQuote(r.series, quotes[r.isin])}`).join(',') + '}';
}

/** Language the app asks its data names in; older builds send none and get German. */
/** Adds activities that are not there yet. Existing rows, deleted ones included, are left alone. */
async function addActivities(env: Env, uid: string, rows: Activity[], now: number): Promise<number> {
  let added = 0;
  for (let i = 0; i < rows.length; i += 400) {
    const res = await env.DB.prepare(
      `INSERT OR IGNORE INTO activities (user_id, ${COLS.join(', ')}, deleted, updated_at)
       SELECT ?3, ${COLS.map(c => `json_extract(value, '$.${c}')`).join(', ')}, 0, ?2 FROM json_each(?1) WHERE json_extract(value, '$.id') IS NOT NULL`,
    ).bind(JSON.stringify(rows.slice(i, i + 400)), now, uid).run();
    added += res.meta.changes ?? 0;
  }
  return added;
}

const XRAY_CRON = '20 2 * * *';
const appLang = (req: Request): Lang => (new URL(req.url).searchParams.get('lang') === 'en' ? 'en' : 'de');

async function api(req: Request, env: Env, ctx: ExecutionContext, path: string): Promise<Response> {
  const method = req.method;
  const signedIn = await auth(req, env);
  if (method === 'POST' && (path.startsWith('/api/auth/') || path === '/api/logout')) {
    const res = await authApi(req, env, path, signedIn);
    if (res) return res;
  }
  // The public preview may load the logos of its sample instruments, nothing else.
  const demoLogo = method === 'GET' && path.startsWith('/api/logo/') && DEMO_ISINS.includes(path.slice(10));
  // The sample portfolio of the app, public like the preview on the website.
  if (method === 'GET' && path === '/api/app/demo') return json(await appOverview(env, DEMO, false, {}, appLang(req)));
  const demoHolding = method === 'GET' && path.match(/^\/api\/app\/demo\/holding\/([A-Z0-9-]{3,20})$/);
  if (demoHolding) { const h = await appHolding(env, DEMO, demoHolding[1], {}, appLang(req)); return h ? json(h) : json({ error: 'Unbekannte Position' }, 404); }
  if (method === 'GET' && path === '/api/app/demo/timeline') return json(await appTimeline(env, DEMO, {}));
  if (method === 'GET' && path === '/api/app/demo/xray') return json(await appXray(env, DEMO, {}, appLang(req), new URL(req.url).searchParams.get('q') ?? ''));
  if (path === '/api/app/claim' && method === 'POST') {
    const body = (await req.json().catch(() => ({}))) as { code?: string; name?: string };
    const res = await appClaim(env, String(body.code ?? ''), String(body.name ?? ''));
    return res ? json(res) : json({ error: 'Der Code ist ungültig oder abgelaufen.' }, 400);
  }
  if (!signedIn && !demoLogo) return json({ error: 'unauthorized' }, 401);
  const uid = signedIn ?? '';

  if (path === '/api/state' && method === 'GET') {
    const [acts, inst, docs, at, me, passkeys] = await Promise.all([
      env.DB.prepare(`SELECT ${COLS.join(', ')} FROM activities WHERE user_id = ? AND deleted = 0 ORDER BY date`).bind(uid).all<Activity>(),
      env.DB.prepare('SELECT data FROM instruments').all<{ data: string }>(),
      env.DB.prepare('SELECT kind, id, data FROM docs WHERE user_id = ?').bind(uid).all<{ kind: string; id: string; data: string }>(),
      env.DB.prepare("SELECT value FROM kv WHERE key = 'prices_at'").first<{ value: string }>(),
      env.DB.prepare('SELECT name FROM users WHERE id = ?').bind(uid).first<{ name: string }>(),
      env.DB.prepare('SELECT COUNT(*) n FROM credentials WHERE user_id = ?').bind(uid).first<{ n: number }>(),
    ]);
    const docList = docs.results.map(d => `{"kind":${JSON.stringify(d.kind)},"id":${JSON.stringify(d.id)},"data":${d.data}}`).join(',');
    const user = JSON.stringify({ name: me?.name ?? 'Depot', passkeys: passkeys?.n ?? 0, owner: uid === OWNER });
    return json(`{"user":${user},"activities":${JSON.stringify(acts.results)},"instruments":[${inst.results.map(r => r.data).join(',')}],"docs":[${docList}],"defaultBenchmarks":${JSON.stringify(DEFAULT_BENCHMARKS)},"parqetClientId":${JSON.stringify(env.PARQET_CLIENT_ID ?? "")},"pricesAt":${at?.value ?? 0}}`);
  }

  if (path === '/api/prices' && method === 'GET') return json(await userPrices(env, uid));

  if (path.startsWith('/api/app')) {
    const bearer = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
    const prices = async () => JSON.parse(await userPrices(env, uid)) as Record<string, PriceSeries>;
    if (path === '/api/app' && method === 'GET') return json(await appOverview(env, uid, uid === OWNER, await prices(), appLang(req)));
    const holding = path.match(/^\/api\/app\/holding\/([A-Z0-9-]{3,20})$/);
    if (holding && method === 'GET') { const h = await appHolding(env, uid, holding[1], await prices(), appLang(req)); return h ? json(h) : json({ error: 'Unbekannte Position' }, 404); }
    if (path === '/api/app/timeline' && method === 'GET') return json(await appTimeline(env, uid, await prices()));
    if (path === '/api/app/xray' && method === 'GET') {
      // Lists that are missing for this user's funds are loaded in the background and show on the next visit.
      ctx.waitUntil(fillHoldings(env, 2, uid).catch(e => console.error('xray', String(e))));
      return json(await appXray(env, uid, await prices(), appLang(req), new URL(req.url).searchParams.get('q') ?? ''));
    }
    // A device cannot mint further devices, pairing needs a session of the website.
    if (path === '/api/app/pair' && method === 'POST') return bearer ? json({ error: 'forbidden' }, 403) : json(await appPair(env, uid));
    if (path === '/api/app/devices' && method === 'GET') return json(await appDevices(env, uid));
    const device = path.match(/^\/api\/app\/devices\/([a-f0-9]{16})$/);
    if (device && method === 'DELETE') { await appRevoke(env, uid, device[1]); return json({ ok: true }); }
    if (path === '/api/app/session' && method === 'DELETE') { if (bearer.startsWith('dev_')) await appSignOut(env, bearer); return json({ ok: true }); }
  }

  if (path === '/api/refresh' && method === 'POST') {
    const { force } = (await req.json().catch(() => ({}))) as { force?: boolean };
    return json(await refresh(env, 40, !!force));
  }

  if (path === '/api/import' && method === 'POST') {
    const body = (await req.json()) as { activities?: Activity[]; tombstones?: string[] };
    const now = Date.now();
    const rows = body.activities ?? [];
    const have = await env.DB.prepare('SELECT COUNT(*) n FROM activities WHERE user_id = ?').bind(uid).first<{ n: number }>();
    if ((have?.n ?? 0) + rows.length > MAX_ACTIVITIES) return json({ error: `Mehr als ${MAX_ACTIVITIES} Aktivitäten pro Konto sind nicht möglich.` }, 413);
    const added = await addActivities(env, uid, rows, now);
    // Receipts imported before tax details were read get them added, nothing else is touched.
    const withMeta = rows.filter(r => r.meta).map(r => ({ id: r.id, meta: r.meta }));
    for (let i = 0; i < withMeta.length; i += 400)
      await env.DB.prepare(`UPDATE activities SET meta = j.meta FROM (SELECT json_extract(value, '$.id') id, json_extract(value, '$.meta') meta FROM json_each(?1)) j WHERE activities.user_id = ?2 AND activities.id = j.id AND activities.meta IS NULL`)
        .bind(JSON.stringify(withMeta.slice(i, i + 400)), uid).run();
    if (body.tombstones?.length)
      await env.DB.prepare(`INSERT INTO activities (user_id, id, deleted, updated_at) SELECT ?3, value, 1, ?2 FROM json_each(?1) WHERE true ON CONFLICT(user_id, id) DO UPDATE SET deleted = 1`).bind(JSON.stringify(body.tombstones), now, uid).run();
    return json({ added, skipped: rows.length - added });
  }

  if (path === '/api/activities' && method === 'PUT') {
    const a = (await req.json()) as Activity;
    if (!a.type || !a.date) return json({ error: 'type und date fehlen' }, 400);
    if (!a.id) { a.id = 'm:' + crypto.randomUUID(); a.source = 'manual'; }
    await env.DB.prepare(`INSERT OR REPLACE INTO activities (user_id, ${COLS.join(', ')}, deleted, updated_at) VALUES (?, ${COLS.map(() => '?').join(', ')}, 0, ?)`)
      .bind(uid, ...COLS.map(c => (a as any)[c] ?? null), Date.now()).run();
    return json(a);
  }

  if (path === '/api/activities/move' && method === 'POST') {
    const { ids, portfolio } = (await req.json()) as { ids: string[]; portfolio: string };
    await env.DB.prepare('UPDATE activities SET portfolio = ?2, updated_at = ?3 WHERE user_id = ?4 AND id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(ids), portfolio, Date.now(), uid).run();
    return json({ ok: true });
  }

  const del = path.match(/^\/api\/activities\/(.+)$/);
  if (del && method === 'DELETE') {
    // Rows stay as tombstones so a later re-import does not bring them back.
    await env.DB.prepare('UPDATE activities SET deleted = 1, updated_at = ? WHERE user_id = ? AND id = ?').bind(Date.now(), uid, decodeURIComponent(del[1])).run();
    return json({ ok: true });
  }

  const doc = path.match(/^\/api\/docs\/([a-z]+)\/(.+)$/);
  if (doc && DOC_KINDS.includes(doc[1])) {
    const id = decodeURIComponent(doc[2]);
    if (method === 'PUT') {
      const data = JSON.stringify(await req.json());
      if (data.length > 100_000) return json({ error: 'zu groß' }, 413);
      const n = await env.DB.prepare('SELECT COUNT(*) n FROM docs WHERE user_id = ?').bind(uid).first<{ n: number }>();
      if ((n?.n ?? 0) > 5000) return json({ error: 'zu viele Einträge' }, 413);
      await env.DB.prepare('INSERT OR REPLACE INTO docs (user_id, kind, id, data, updated_at) VALUES (?, ?, ?, ?, ?)').bind(uid, doc[1], id, data, Date.now()).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM docs WHERE user_id = ? AND kind = ? AND id = ?').bind(uid, doc[1], id).run();
      return json({ ok: true });
    }
  }

  // Logos are fetched server side and kept in D1, so the logo service never sees the visitor or this site.
  const logo = path.match(/^\/api\/logo\/([A-Z0-9-]{3,20})$/);
  if (logo && method === 'GET') {
    const id = logo[1];
    const hit = await env.DB.prepare('SELECT type, data, updated_at FROM logos WHERE id = ?').bind(id).first<{ type: string; data: ArrayBuffer | number[] | null; updated_at: number }>();
    let type = hit?.type ?? '', data: ArrayBuffer | null = hit?.data ? (hit.data instanceof ArrayBuffer ? hit.data : new Uint8Array(hit.data).buffer) : null;
    if (!hit || (!hit.type && Date.now() - hit.updated_at > 30 * 864e5)) {
      const src = id.startsWith('CRYPTO-') ? `crypto/${id.slice(7)}` : `isin/${id}`;
      const load = () => fetch(`https://api.elbstream.com/logos/${src}`, { headers: { accept: 'image/*' }, referrerPolicy: 'no-referrer' }).catch(() => null);
      let res = await load();
      if (res && res.status !== 404 && !res.ok) { await new Promise(r => setTimeout(r, 400)); res = await load(); }
      type = res?.ok ? res.headers.get('content-type')?.split(';')[0] ?? '' : '';
      data = res?.ok && type.startsWith('image/') ? await res.arrayBuffer() : null;
      if (!data || data.byteLength > 400_000) { type = ''; data = null; }
      // Only a definite "no such logo" is remembered. Rate limits and outages must not hide a logo for weeks.
      if (data || res?.status === 404) await env.DB.prepare('INSERT OR REPLACE INTO logos (id, type, data, updated_at) VALUES (?, ?, ?, ?)').bind(id, type, data, Date.now()).run();
      else return new Response(null, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
    if (!data) return new Response(null, { status: 404, headers: { 'cache-control': 'private, max-age=3600' } });
    return new Response(data, { headers: { 'content-type': type, 'cache-control': 'private, max-age=2592000', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-content-type-options': 'nosniff' } });
  }

  // Icons of banks and brokers, fetched server side like the instrument logos and kept in the same table.
  const brand = path.match(/^\/api\/brand\/([a-z0-9]{2,20})$/);
  if (brand && method === 'GET') {
    if (!isBrand(brand[1])) return new Response(null, { status: 404 });
    const id = 'BRAND-' + brand[1];
    const hit = await env.DB.prepare('SELECT type, data FROM logos WHERE id = ?').bind(id).first<{ type: string; data: ArrayBuffer | number[] | null }>();
    let type = hit?.type ?? '', data: ArrayBuffer | null = hit?.data ? (hit.data instanceof ArrayBuffer ? hit.data : new Uint8Array(hit.data).buffer) : null;
    if (!data) {
      const res = await fetch(`https://www.google.com/s2/favicons?domain=${BRANDS[brand[1]].domain}&sz=128`, { headers: { accept: 'image/*' }, referrerPolicy: 'no-referrer' }).catch(() => null);
      type = res?.ok ? res.headers.get('content-type')?.split(';')[0] ?? '' : '';
      data = res?.ok && /^image\/(png|jpeg|webp)$/.test(type) ? await res.arrayBuffer() : null;
      if (!data || data.byteLength > 200_000) return new Response(null, { status: 503, headers: { 'cache-control': 'no-store' } });
      await env.DB.prepare('INSERT OR REPLACE INTO logos (id, type, data, updated_at) VALUES (?, ?, ?, ?)').bind(id, type, data, Date.now()).run();
    }
    return new Response(data, { headers: { 'content-type': type, 'cache-control': 'private, max-age=2592000', 'content-security-policy': "default-src 'none'", 'x-content-type-options': 'nosniff' } });
  }

  if (path === '/api/holdings' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT isin, data, updated_at FROM fund_holdings WHERE isin IN (SELECT DISTINCT isin FROM activities WHERE user_id = ? AND deleted = 0)').bind(uid).all<{ isin: string; data: string; updated_at: number }>();
    // Lists that are missing for this user's funds are loaded in the background and show on the next visit.
    ctx.waitUntil(fillHoldings(env, 2, uid).catch(e => console.error('xray', String(e))));
    return json('{' + rows.results.map(r => `${JSON.stringify(r.isin)}:{"at":${r.updated_at},"rows":${r.data}}`).join(',') + '}');
  }
  const fh = path.match(/^\/api\/holdings\/([A-Z0-9]{12})$/);
  if (fh && method === 'PUT') {
    // Shared reference data, only the owner's sync script may write it.
    if (uid !== OWNER) return json({ error: 'forbidden' }, 403);
    const data = await req.text();
    if (data.length > 1_900_000 || !Array.isArray(JSON.parse(data))) return json({ error: 'ungültig' }, 400);
    await env.DB.prepare('INSERT OR REPLACE INTO fund_holdings (isin, data, updated_at) VALUES (?, ?, ?)').bind(fh[1], data, Date.now()).run();
    return json({ ok: true });
  }

  const market = path.match(/^\/api\/market\/([a-z0-9]{2,12})$/);
  if (market && method === 'GET') {
    const data = market[1] === 'news' ? await marketNews(env) : await marketIndex(env, market[1]);
    if (data === undefined) return json({ error: 'not found' }, 404);
    return data ? json(data) : json({ error: 'Die Marktdaten sind gerade nicht erreichbar. Bitte später erneut versuchen.' }, 503);
  }

  if (path === '/api/search' && method === 'GET') {
    const q = new URL(req.url).searchParams.get('q')?.trim() ?? '';
    return json(q.length < 2 ? [] : await searchInstruments(q));
  }

  if (path === '/api/parqet/import' && method === 'POST') {
    const { code, verifier, redirectUri, clientId } = (await req.json()) as { code: string; verifier: string; redirectUri: string; clientId?: string };
    // Every account brings the client ID of its own Parqet integration.
    if (!clientId || !/^[0-9a-f-]{36}$/i.test(clientId)) return json({ error: 'Es fehlt die Client-ID deiner Parqet-Integration.' }, 400);
    return json(await importParqet(env, uid, clientId, code, verifier, redirectUri));
  }

  if (path === '/api/portfolios/delete' && method === 'POST') {
    const { id } = (await req.json()) as { id?: string };
    if (!id) return json({ error: 'id fehlt' }, 400);
    await backupCreate(env.DB, uid, 'Vor dem Löschen eines Portfolios', true);
    // The rows go for good instead of becoming tombstones, so the same documents can be imported again later.
    const res = await env.DB.batch([
      env.DB.prepare("DELETE FROM activities WHERE user_id = ? AND COALESCE(portfolio, 'main') = ?").bind(uid, id),
      env.DB.prepare("DELETE FROM docs WHERE user_id = ? AND kind = 'portfolio' AND id = ?").bind(uid, id),
    ]);
    return json({ removed: res[0].meta.changes ?? 0 });
  }

  if (path.startsWith('/api/backup')) {
    if (path === '/api/backups' && method === 'GET') return json(await backupList(env.DB, uid));
    if (path === '/api/backups' && method === 'POST') {
      const { label } = (await req.json().catch(() => ({}))) as { label?: string };
      return json(await backupCreate(env.DB, uid, String(label || 'Sicherung')));
    }
    // The file download is built fresh, so it also works for accounts too large to store a snapshot.
    if (path === '/api/backup/export' && method === 'GET') return json(await backupExport(env.DB, uid));
    if (path === '/api/backup/restore' && method === 'POST') {
      if (Number(req.headers.get('content-length') ?? 0) > BACKUP_MAX_FILE) return json({ error: 'Die Datei ist zu groß.' }, 413);
      return json(await backupRestore(env.DB, uid, await req.json().catch(() => null), DOC_KINDS, MAX_ACTIVITIES));
    }
    const one = path.match(/^\/api\/backups\/([0-9a-f-]{36})(\/restore)?$/);
    if (one) {
      if (method === 'DELETE' && !one[2]) { await backupDelete(env.DB, uid, one[1]); return json({ ok: true }); }
      const data = await backupGet(env.DB, uid, one[1]);
      if (!data) return json({ error: 'Diese Sicherung gibt es nicht mehr.' }, 404);
      if (method === 'GET' && !one[2]) return json(data);
      if (method === 'POST' && one[2]) return json(await backupRestore(env.DB, uid, JSON.parse(data), DOC_KINDS, MAX_ACTIVITIES));
    }
  }

  if (path.startsWith('/api/tr')) {
    // Unofficial interface and one person's broker login: the owner only.
    if (uid !== OWNER) return json({ error: 'forbidden' }, 403);
    if (path === '/api/tr' && method === 'GET') return json(await trStatus(env, uid));
    if (path === '/api/tr' && method === 'DELETE') { await trForget(env, uid); return json({ ok: true }); }
    if (method === 'POST') {
      const body = (await req.json().catch(() => ({}))) as { phone?: string; pin?: string; processId?: string; code?: string };
      if (path === '/api/tr/login') {
        if (!/^\+\d[\d\s-]{6,20}$/.test(body.phone ?? '') || !/^\d{4}$/.test(body.pin ?? '')) return json({ error: 'Gib die Handynummer mit Ländervorwahl und die vierstellige PIN an.' }, 400);
        return json(await trLogin(env, uid, body.phone!, body.pin!));
      }
      if (path === '/api/tr/poll') return json(await trPoll(env, uid, String(body.processId ?? ''), body.code));
      if (path === '/api/tr/preview' || path === '/api/tr/sync') {
        const acts = await env.DB.prepare(`SELECT ${COLS.join(', ')} FROM activities WHERE user_id = ? AND deleted = 0`).bind(uid).all<Activity>();
        const preview = await trPreview(env, uid, acts.results);
        if (path === '/api/tr/preview') return json(preview);
        // The one-tap sync of the app takes what the website ticks by default: everything after the depot transfer.
        const rows = preview.fresh.filter(a => a.date.slice(0, 10) > TR_HISTORY_UNTIL);
        if (rows.length) await backupCreate(env.DB, uid, 'Vor dem Trade-Republic-Sync', true);
        const added = rows.length ? await addActivities(env, uid, rows, Date.now()) : 0;
        return json({ added, older: preview.fresh.length - rows.length, skipped: preview.skipped.length, cash: preview.cash });
      }
    }
  }

  if (path === '/api/sc/sync' && method === 'POST') {
    if (uid !== OWNER) return json({ error: 'forbidden' }, 403);
    const { token } = (await req.json().catch(() => ({}))) as { token?: string };
    if (typeof token !== 'string' || !/^[\w.~+/=-]{20,8000}$/.test(token)) return json({ error: 'Die Anmeldung bei Scalable ist abgelaufen.' }, 409);
    const acts = await env.DB.prepare(`SELECT ${COLS.join(', ')} FROM activities WHERE user_id = ? AND deleted = 0`).bind(uid).all<Activity>();
    const r = await scRead(token, acts.results);
    if (r.fresh.length) await backupCreate(env.DB, uid, 'Vor dem Scalable-Sync', true);
    const added = r.fresh.length ? await addActivities(env, uid, r.fresh, Date.now()) : 0;
    for (const a of r.accounts) await bankPush(env, uid, a);
    return json({ added, trades: r.trades, more: r.more });
  }

  if (path.startsWith('/api/bank')) {
    const psu = { ip: req.headers.get('cf-connecting-ip') ?? undefined, agent: req.headers.get('user-agent') ?? undefined };
    // The Enable Banking application only reaches accounts its owner linked, so nobody else gets the feature.
    if (uid !== OWNER) return json({ error: 'forbidden' }, 403);
    if (path === '/api/bank' && method === 'GET') return json(await bankState(env, uid));
    // Cash accounts of brokers whose sync runs as a local script.
    if (path === '/api/bank/push' && method === 'POST') return json(await bankPush(env, uid, (await req.json()) as PushedAccount));
    const acc = path.match(/^\/api\/bank\/accounts\/([A-Za-z0-9-]{8,64})$/);
    if (acc && method === 'DELETE') { await bankRemove(env, uid, acc[1]); return json({ ok: true }); }
    if (!bankReady(env)) return json({ error: 'Die Bankanbindung ist nicht eingerichtet.' }, 503);
    if (path === '/api/bank/connect' && method === 'POST') {
      const { bank } = (await req.json().catch(() => ({}))) as { bank?: string };
      // The state names the account and expires, so a stranger's redirect cannot attach a bank account here.
      const body = b64(enc.encode(JSON.stringify({ uid, exp: Date.now() + 20 * 60_000 })));
      const state = `${body}.${await hmac(env.SESSION_SECRET, 'bank.' + body)}`;
      return json({ url: await bankConnect(env, String(bank || 'C24').slice(0, 60), state, new URL(req.url).origin + '/bank-callback') });
    }
    if (path === '/api/bank/session' && method === 'POST') {
      const { code, state } = (await req.json()) as { code?: string; state?: string };
      const [body, sig] = String(state ?? '').split('.');
      if (!code || !body || !sig || !(await same(sig, await hmac(env.SESSION_SECRET, 'bank.' + body)))) return json({ error: 'Die Antwort der Bank passt nicht zur Anfrage. Bitte erneut verbinden.' }, 400);
      const st = JSON.parse(new TextDecoder().decode(unb64(body))) as { uid: string; exp: number };
      if (st.uid !== uid || st.exp < Date.now()) return json({ error: 'Die Anfrage ist abgelaufen. Bitte erneut verbinden.' }, 400);
      return json(await bankSession(env, uid, code, psu));
    }
    if (path === '/api/bank/sync' && method === 'POST') return json(await bankSync(env, uid, psu));
  }

  if (path === '/api/account/delete' && method === 'POST') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM bank_tx WHERE user_id = ?').bind(uid), env.DB.prepare('DELETE FROM bank_accounts WHERE user_id = ?').bind(uid), env.DB.prepare('DELETE FROM backups WHERE user_id = ?').bind(uid), env.DB.prepare('DELETE FROM tr_sessions WHERE user_id = ?').bind(uid),
      env.DB.prepare('DELETE FROM activities WHERE user_id = ?').bind(uid), env.DB.prepare('DELETE FROM docs WHERE user_id = ?').bind(uid),
      env.DB.prepare('DELETE FROM credentials WHERE user_id = ?').bind(uid), env.DB.prepare('DELETE FROM users WHERE id = ?').bind(uid),
    ]);
    return json({ ok: true }, 200, { 'set-cookie': setCookie('depot', '', 0) });
  }
  return json({ error: 'not found' }, 404);
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    // Lets the iOS app use the passkeys of this site.
    if (url.pathname === '/.well-known/apple-app-site-association') {
      const apps = (env.APPLE_APP_IDS ?? '').split(',').map(a => a.trim()).filter(Boolean);
      return apps.length ? json({ webcredentials: { apps } }, 200, { 'cache-control': 'public, max-age=3600' }) : new Response('Not found', { status: 404 });
    }
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(req, env, ctx, url.pathname);
      } catch (e) {
        console.error(e);
        if (e instanceof BankError) return json({ error: 'Bank: ' + e.message }, 502);
        if (e instanceof BackupError) return json({ error: e.message }, e.status);
        if (e instanceof ScError) return json({ error: e.message }, e.status);
        if (e instanceof TrError) return json({ error: e.message }, e.status === 401 ? 409 : e.status);
        return json({ error: e instanceof Error && /Parqet|Aktivitäten/.test(e.message) ? e.message : 'Interner Fehler' }, 500);
      }
    }
    return env.ASSETS.fetch(req);
  },
  async scheduled(c: ScheduledController, env: Env): Promise<void> {
    // The nightly run only looks after the fund lists, so it has the whole subrequest budget.
    if (c.cron === XRAY_CRON) { await fillHoldings(env, 4).catch(e => console.error('xray cron', String(e))); return; }
    // Leaves room for the bank sync within the subrequest limit of one run.
    await refresh(env, 40, false);
    await bankSync(env, null).catch(e => console.error('bank cron', String(e)));
  },
} satisfies ExportedHandler<Env>;
