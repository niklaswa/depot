import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Activity, Doc, DocKind, Filter, Instrument, MetaDoc, PortfolioDoc, PriceSeries, SettingsDoc, TagDoc, ViewDoc, WatchlistDoc } from '../shared/types';
import { buildModel, type Model } from '../shared/calc';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api, PREVIEW_HINT, setPreview, Unauthorized } from './api';
import { demoData } from '../shared/demo';
import { toast } from './feedback';
import { cacheClear, cacheGet, cacheSet, isNetworkError } from './offline';
import { t } from './i18n';

export const RANGES = ['1W', '1M', '3M', '6M', 'YTD', '1J', '3J', '5J', 'Max'] as const;
export type Range = (typeof RANGES)[number];

interface Raw { user?: { name: string; passkeys: number; owner: boolean }; activities: Activity[]; instruments: Instrument[]; docs: Doc[]; defaultBenchmarks: string[]; pricesAt: number; parqetClientId?: string }

export interface Store {
  /** `demo` is the public preview with sample data for visitors without a session. */
  status: 'loading' | 'demo' | 'ready' | 'error';
  error?: string;
  raw: Raw;
  prices: Record<string, PriceSeries>;
  instruments: Map<string, Instrument>;
  /** Model of the activities matching the active filter. */
  model: Model;
  /** Model of everything, used where the filter must not apply. */
  all: Model;
  today: string;
  filter: Filter;
  setFilter: (f: Filter) => void;
  range: Range;
  setRange: (r: Range) => void;
  /** Day index before the selected range, -1 for everything. */
  rangeStart: number;
  refreshing: number;
  /** True while a price refresh is running. */
  refreshBusy: boolean;
  /** True when the server cannot be reached and the stored state is shown. */
  offline: boolean;
  /** When the shown state was last confirmed by the server. */
  syncedAt: number;
  portfolios: (PortfolioDoc & { id: string })[];
  tags: (TagDoc & { id: string })[];
  views: (ViewDoc & { id: string })[];
  watchlists: (WatchlistDoc & { id: string })[];
  meta: Map<string, MetaDoc>;
  benchmarks: string[];
  settings: SettingsDoc;
  reload: () => Promise<void>;
  refreshPrices: (force?: boolean) => Promise<void>;
  saveDoc: (kind: DocKind, id: string, data: unknown) => Promise<void>;
  deleteDoc: (kind: DocKind, id: string) => Promise<void>;
  saveActivity: (a: Partial<Activity>) => Promise<void>;
  deleteActivity: (id: string) => Promise<void>;
  /** Signs in with a passkey the device already knows. */
  signIn: () => Promise<void>;
  /** Creates an account with a new passkey. */
  register: (name: string) => Promise<void>;
  /** Adds another passkey to the signed-in account. */
  addPasskey: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<Store>(null as any);
export const useStore = () => useContext(Ctx);

const localDay = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const PORTFOLIO_NAMES: Record<string, string> = { tr: 'Trade Republic', other: t('Weitere Depots'), main: t('Mein Portfolio') };
const stored = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? '') as T; } catch { return fallback; } };

export function rangeStartIndex(m: Model, range: Range): number {
  const n = m.days.length;
  if (range === 'Max' || n < 2) return -1;
  const end = new Date(m.days[n - 1] + 'T00:00:00Z');
  const d = new Date(end);
  if (range === '1W') d.setUTCDate(d.getUTCDate() - 7);
  else if (range === '1M') d.setUTCMonth(d.getUTCMonth() - 1);
  else if (range === '3M') d.setUTCMonth(d.getUTCMonth() - 3);
  else if (range === '6M') d.setUTCMonth(d.getUTCMonth() - 6);
  else if (range === 'YTD') { d.setUTCMonth(0, 1); d.setUTCDate(0); }
  else d.setUTCFullYear(d.getUTCFullYear() - (range === '1J' ? 1 : range === '3J' ? 3 : 5));
  const i = m.index.get(d.toISOString().slice(0, 10));
  return i === undefined ? -1 : i;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Store['status']>('loading');
  const [error, setError] = useState<string>();
  const [raw, setRaw] = useState<Raw>({ activities: [], instruments: [], docs: [], defaultBenchmarks: [], pricesAt: 0 });
  const [prices, setPrices] = useState<Record<string, PriceSeries>>({});
  const [filter, setFilterState] = useState<Filter>(() => stored('depot.filter', {}));
  const [range, setRangeState] = useState<Range>(() => stored('depot.range', 'Max'));
  const [refreshing, setRefreshing] = useState(0);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const busy = useRef(false);
  const today = useMemo(localDay, [raw]);

  const inDemo = useRef(false);
  const showDemo = useCallback(() => {
    const d = demoData(localDay());
    setPreview(true);
    inDemo.current = true;
    setRaw({ activities: d.activities, instruments: d.instruments, docs: d.docs, defaultBenchmarks: d.benchmarks, pricesAt: Date.now() });
    setPrices(d.prices);
    setFilterState({});
    setStatus('demo');
  }, []);

  const fail = (e: unknown) => {
    if (e instanceof Unauthorized) showDemo();
    else { const msg = isNetworkError(e) ? t('Keine Verbindung zum Server. Bitte später erneut versuchen.') : String((e as Error).message ?? e); setError(msg); toast(msg, 'error'); setStatus(s => (s === 'ready' || s === 'demo' ? s : 'error')); }
  };

  const [offline, setOffline] = useState(false);
  const [syncedAt, setSyncedAt] = useState(0);
  const hasSnapshot = useRef(false);

  const reload = useCallback(async () => {
    try {
      const [state, px] = await Promise.all([api<Raw>('/state'), api<Record<string, PriceSeries>>('/prices')]);
      const at = Date.now();
      setRaw(state);
      setPrices(px);
      setStatus('ready');
      setOffline(false);
      setSyncedAt(at);
      hasSnapshot.current = true;
      cacheSet('snapshot', { state, prices: px, at });
    } catch (e) {
      if (e instanceof Unauthorized) { await cacheClear(); hasSnapshot.current = false; showDemo(); }
      else if (isNetworkError(e) && hasSnapshot.current) setOffline(true);
      else fail(e);
    }
  }, []);

  // Show the stored state at once, then bring it up to date in the background.
  const boot = useCallback(async () => {
    const snap = await cacheGet<{ state: Raw; prices: Record<string, PriceSeries>; at: number }>('snapshot');
    if (snap?.state) {
      setRaw(snap.state); setPrices(snap.prices); setSyncedAt(snap.at); setStatus('ready');
      hasSnapshot.current = true;
    }
    await reload();
  }, [reload]);

  const refreshPrices = useCallback(async (force = false) => {
    if (busy.current || inDemo.current) return;
    if (!navigator.onLine) { if (force) toast(t('Ohne Verbindung lassen sich keine Kurse laden'), 'info'); return; }
    busy.current = true;
    setRefreshBusy(true);
    try {
      let changed = false;
      for (let i = 0; i < 30; i++) {
        const r = await api<{ remaining: number; updated: number; processed: number }>('/refresh', { method: 'POST', json: { force: force && i === 0 } });
        changed ||= r.updated > 0;
        setRefreshing(r.remaining);
        if (!r.remaining) break;
        if (r.processed === 0) break;
      }
      if (changed) await reload();
      if (force) toast(changed ? t('Kurse aktualisiert') : t('Kurse sind schon aktuell'));
    } catch (e) {
      // A background refresh without a connection is no reason for an error message.
      if (!isNetworkError(e)) fail(e);
      else { if (hasSnapshot.current) setOffline(true); if (force) toast(t('Ohne Verbindung lassen sich keine Kurse laden'), 'info'); }
    } finally { busy.current = false; setRefreshing(0); setRefreshBusy(false); }
  }, [reload, status]);

  useEffect(() => { boot().then(() => refreshPrices()); }, []);
  useEffect(() => {
    const on = () => { if (!inDemo.current) reload().then(() => refreshPrices()); };
    const off = () => { if (hasSnapshot.current && !inDemo.current) setOffline(true); };
    addEventListener('online', on); addEventListener('offline', off);
    return () => { removeEventListener('online', on); removeEventListener('offline', off); };
  }, [reload, refreshPrices]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible' && status === 'ready') refreshPrices(); }, 10 * 60_000);
    return () => clearInterval(t);
  }, [status, refreshPrices]);

  const docsOf = useCallback(<T,>(kind: DocKind) => raw.docs.filter(d => d.kind === kind).map(d => ({ id: d.id, ...(d.data as T) })), [raw.docs]);
  const instruments = useMemo(() => new Map(raw.instruments.map(i => [i.isin, i])), [raw.instruments]);
  const meta = useMemo(() => new Map(raw.docs.filter(d => d.kind === 'meta').map(d => [d.id, d.data as MetaDoc])), [raw.docs]);
  const portfolios = useMemo(() => {
    const list = docsOf<PortfolioDoc>('portfolio');
    const ids = new Set(raw.activities.map(a => a.portfolio ?? 'main'));
    for (const id of ids) if (!list.some(p => p.id === id)) list.push({ id, name: PORTFOLIO_NAMES[id] ?? id });
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [raw.activities, docsOf]);

  const filtered = useMemo(() => {
    const { portfolios: pf, types, tags, isins } = filter;
    const perHolding = !!(types?.length || tags?.length || isins?.length);
    if (!pf?.length && !perHolding) return raw.activities;
    return raw.activities.filter(a => {
      if (pf?.length && !pf.includes(a.portfolio ?? 'main')) return false;
      if (!perHolding) return true;
      if (!a.isin) return false;
      if (isins?.length && !isins.includes(a.isin)) return false;
      if (types?.length && !types.includes(instruments.get(a.isin)?.type ?? (a.isin.startsWith('CRYPTO-') ? 'crypto' : 'other'))) return false;
      if (tags?.length && !tags.some(t => meta.get(a.isin!)?.tags?.includes(t))) return false;
      return true;
    });
  }, [raw.activities, filter, instruments, meta]);

  const all = useMemo(() => buildModel({ activities: raw.activities, instruments: raw.instruments, prices, today }), [raw, prices, today]);
  const model = useMemo(() => (filtered === raw.activities ? all : buildModel({ activities: filtered, instruments: raw.instruments, prices, today })), [filtered, all, raw, prices, today]);
  const rangeStart = useMemo(() => rangeStartIndex(model, range), [model, range]);
  const settings = raw.docs.find(d => d.kind === 'settings' && d.id === 'main')?.data as SettingsDoc | undefined;

  const mutate = async (fn: () => Promise<unknown>) => {
    if (status === 'demo') { toast(PREVIEW_HINT, 'info'); return; }
    if (!navigator.onLine) { toast(t('Du bist offline. Änderungen sind erst mit Verbindung möglich.'), 'info'); return; }
    try { await fn(); await reload(); } catch (e) { fail(e); throw e; }
  };
  const enter = async () => { setPreview(false); inDemo.current = false; setStatus('loading'); setFilterState(stored('depot.filter', {})); await reload(); };
  const value: Store = {
    status, error, raw, prices, instruments, model, all, today, filter, range, rangeStart, refreshing, refreshBusy, offline, syncedAt, portfolios, meta,
    tags: useMemo(() => docsOf<TagDoc>('tag'), [docsOf]),
    views: useMemo(() => docsOf<ViewDoc>('view'), [docsOf]),
    watchlists: useMemo(() => docsOf<WatchlistDoc>('watchlist'), [docsOf]),
    benchmarks: settings?.benchmarks ?? raw.defaultBenchmarks,
    settings: settings ?? {},
    setFilter: f => { setFilterState(f); if (status !== 'demo') localStorage.setItem('depot.filter', JSON.stringify(f)); },
    setRange: r => { setRangeState(r); localStorage.setItem('depot.range', JSON.stringify(r)); },
    reload, refreshPrices,
    saveDoc: (kind, id, data) => mutate(() => api(`/docs/${kind}/${encodeURIComponent(id)}`, { method: 'PUT', json: data })),
    deleteDoc: (kind, id) => mutate(() => api(`/docs/${kind}/${encodeURIComponent(id)}`, { method: 'DELETE' })),
    saveActivity: a => mutate(() => api('/activities', { method: 'PUT', json: a })).then(() => { if (status !== 'demo') toast(t('Aktivität gespeichert')); refreshPrices(); }),
    deleteActivity: id => mutate(() => api('/activities/' + encodeURIComponent(id), { method: 'DELETE' })).then(() => { if (status !== 'demo') toast(t('Aktivität gelöscht')); }),
    signIn: async () => {
      const optionsJSON = await api('/auth/login/options', { method: 'POST', json: {} });
      const response = await startAuthentication({ optionsJSON });
      await api('/auth/login/verify', { method: 'POST', json: { response } });
      await enter();
    },
    register: async name => {
      const optionsJSON = await api('/auth/register/options', { method: 'POST', json: { name } });
      const response = await startRegistration({ optionsJSON });
      await api('/auth/register/verify', { method: 'POST', json: { response } });
      await enter();
    },
    addPasskey: async () => {
      const optionsJSON = await api('/auth/register/options', { method: 'POST', json: {} });
      const response = await startRegistration({ optionsJSON });
      await api('/auth/register/verify', { method: 'POST', json: { response } });
      await reload();
    },
    deleteAccount: async () => { await api('/account/delete', { method: 'POST', json: {} }); await cacheClear(); hasSnapshot.current = false; setRaw({ activities: [], instruments: [], docs: [], defaultBenchmarks: [], pricesAt: 0 }); showDemo(); },
    logout: async () => { await api('/logout', { method: 'POST' }); await cacheClear(); hasSnapshot.current = false; showDemo(); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const newId = () => Math.random().toString(36).slice(2, 10);
