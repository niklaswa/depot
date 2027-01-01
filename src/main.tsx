import { Component, StrictMode, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { RANGES, StoreProvider, newId, useStore } from './store';
import { eur, SERIES, signedPct, tone, TYPE_LABEL, TYPE_ONE } from './format';
import { Avatar, Modal, Tabs, BrandIcon } from './ui';
import { ask, confirmAction, Feedback, toast } from './feedback';
import { registerServiceWorker } from './offline';
import { applyTheme, currentTheme, isCockpit, ThemeFx, THEMES } from './theme';
import { Glyph, type GlyphName } from './icons';
import { lang, locale, setLang, t } from './i18n';
import Dashboard from './pages/Dashboard';
import Analysis from './pages/Analysis';
import Activities from './pages/Activities';
import Dividends from './pages/Dividends';
import Taxes from './pages/Taxes';
import HoldingPage from './pages/Holding';
import { BirthdayField } from './milestones';
import { AppDevices } from './devices';
import Manage from './pages/Manage';
import Watchlists from './pages/Watchlists';
import ImportPage from './pages/Import';
import Bank from './pages/Bank';
import Market from './pages/Market';

const NAV = [
  { path: '/', label: 'Dashboard', short: 'Dashboard' },
  { path: '/analyse', label: t('Analyse'), short: t('Analyse') },
  { path: '/aktivitaeten', label: t('Aktivitäten'), short: t('Aktivitäten') },
  { path: '/dividenden', label: t('Dividenden'), short: t('Dividenden') },
  { path: '/steuern', label: t('Steuern'), short: t('Steuern') },
  { path: '/markt', label: t('Markt'), short: t('Markt') },
];
/** The bank page exists for the owner only, see the bank routes of the worker. */
let bankOpen = false;
const nav2 = () => (bankOpen ? NAV2 : NAV2.filter(n => n.path !== '/konto'));
/** Tapping the entry of the page you are already on jumps back to the top. */
const toTop = (path: string) => () => { if ((location.hash.slice(1) || '/') === path) window.scrollTo({ top: 0, behavior: 'smooth' }); };
const NAV2 = [
  { path: '/portfolios', label: t('Portfolios & Ansichten'), short: t('Ansichten') },
  { path: '/watchlists', label: 'Watchlists', short: 'Watchlists' },
  { path: '/konto', label: t('Bankkonto'), short: t('Konto') },
  { path: '/import', label: 'Import', short: 'Import' },
];

function useRoute() {
  const [hash, setHash] = useState(location.hash.slice(1) || '/');
  useEffect(() => {
    const on = () => { setHash(location.hash.slice(1) || '/'); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

const Logo = () => (
  <svg viewBox="0 0 32 32" aria-hidden>
    <rect width="32" height="32" rx="8" fill="#102444" />
    <path className="d" d="M9.5 6.5h6a9.5 9.5 0 0 1 0 19h-6a1 1 0 0 1-1-1v-17a1 1 0 0 1 1-1z" fill="#fff" />
    <path className="cut" d="M5.5 22.5l7-5 3.8 2.5L27 9.5" fill="none" stroke="#102444" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    <path className="line" d="M5.5 22.5l7-5 3.8 2.5L27 9.5" fill="none" stroke="#3ecf8e" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function FilterBar() {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const f = s.filter;
  const toggle = (key: 'portfolios' | 'types' | 'tags', id: string) => {
    const cur = f[key] ?? [];
    s.setFilter({ ...f, [key]: cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id] });
  };
  const types = [...new Set(s.all.holdings.map(h => h.type))];
  const active = !!(f.portfolios?.length || f.types?.length || f.tags?.length || f.isins?.length);
  const sameView = s.views.find(v => JSON.stringify(v.filter) === JSON.stringify(f));
  const saveView = async () => {
    const name = await ask(t('Ansicht speichern'), t('Name der Ansicht'));
    if (name) s.saveDoc('view', newId(), { name, filter: f }).then(() => toast(t('Ansicht gespeichert')));
  };
  return (
    <>
      <div className="menu" ref={ref}>
        <button className={'chip' + (active ? ' on' : '')} onClick={() => setOpen(o => !o)}>{sameView ? sameView.name : 'Filter'} ▾</button>
        {open && (
          <div className="menu-pop">
            {s.views.length > 0 && <h3>{t('Ansichten')}</h3>}
            {s.views.map(v => <button key={v.id} className={sameView?.id === v.id ? 'on' : ''} onClick={() => { s.setFilter(v.filter); setOpen(false); }}>{v.name}</button>)}
            <h3>Portfolios</h3>
            {s.portfolios.map(p => <button key={p.id} className={f.portfolios?.includes(p.id) ? 'on' : ''} onClick={() => toggle('portfolios', p.id)}><BrandIcon icon={p.icon} name={p.name} />{p.name}</button>)}
            <h3>{t('Assetklassen')}</h3>
            {types.map(t => <button key={t} className={f.types?.includes(t) ? 'on' : ''} onClick={() => toggle('types', t)}>{TYPE_LABEL[t]}</button>)}
            {s.tags.length > 0 && <h3>Tags</h3>}
            {s.tags.map(t => <button key={t.id} className={f.tags?.includes(t.id) ? 'on' : ''} onClick={() => toggle('tags', t.id)}><i style={{ width: 8, height: 8, borderRadius: 4, background: SERIES[t.color % 8] }} />{t.name}</button>)}
          </div>
        )}
      </div>
      {f.portfolios?.map(id => <button key={id} className="chip on" onClick={() => toggle('portfolios', id)}>{(p => <>{p && <BrandIcon icon={p.icon} name={p.name} />}{p?.name ?? id}</>)(s.portfolios.find(p => p.id === id))}<span className="x">✕</span></button>)}
      {f.types?.map(id => <button key={id} className="chip on" onClick={() => toggle('types', id)}>{TYPE_LABEL[id]}<span className="x">✕</span></button>)}
      {f.tags?.map(id => <button key={id} className="chip on" onClick={() => toggle('tags', id)}>{s.tags.find(t => t.id === id)?.name ?? id}<span className="x">✕</span></button>)}
      {f.isins?.length ? <button className="chip on" onClick={() => s.setFilter({ ...f, isins: [] })}>{f.isins.length === 1 ? t('{n} Position', { n: 1 }) : t('{n} Positionen', { n: f.isins.length })}<span className="x">✕</span></button> : null}
      {active && !sameView && <button className="chip" onClick={saveView}>{t('Als Ansicht speichern')}</button>}
      {active && <button className="chip" onClick={() => s.setFilter({})}>{t('Zurücksetzen')}</button>}
    </>
  );
}

const SUBS: Record<string, string> = {
  [t('Analyse')]: t('Allokation, Rendite und Prognose deines Depots.'),
  [t('Aktivitäten')]: t('Alle Käufe, Verkäufe und Ausschüttungen.'),
  [t('Dividenden')]: t('Ausschüttungen pro Monat und Jahr und was als Nächstes kommt.'),
  [t('Steuern')]: t('Freistellungsauftrag, Verlusttöpfe und steuerrelevante Buchungen.'),
  [t('Markt')]: t('Was die Börsen bewegt: Indizes, Branchen und Nachrichten.'),
  [t('Portfolios & Ansichten')]: t('Portfolios, Tags und gespeicherte Ansichten verwalten.'),
  Watchlists: t('Wertpapiere, die du im Auge behältst.'),
  Import: t('Abrechnungen als PDF einlesen oder aus Parqet übernehmen.'),
};
/** The range ids stay German (they are stored), only their labels follow the language. */
const RANGE_OPTIONS = RANGES.map(id => ({ id, label: t(id) }));
const todayLine = () => new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });

/** Page header. The cockpit layout shows a large heading that scrolls away and keeps only the controls sticky. */
export function Top({ title, eyebrow, sub, lead, range = true, filter = true, children }: { title: string; eyebrow?: string; sub?: string; /** Controls that stay at the left, so they do not move when the range switch comes and goes. */ lead?: ReactNode; range?: boolean; filter?: boolean; children?: ReactNode }) {
  const s = useStore();
  const cockpit = isCockpit();
  const controls = (
    <>
      {lead}
      {filter && <FilterBar />}
      <div className="spacer" />
      {children}
      {range && <Tabs value={s.range} onChange={s.setRange} options={RANGE_OPTIONS} />}
    </>
  );
  if (!cockpit) return <div className="topbar"><h1>{title}</h1>{controls}</div>;
  const line = sub ?? SUBS[title];
  return (
    <>
      {title && <header className="page-head"><span className="eyebrow">{eyebrow ?? todayLine()}</span><h1>{title}</h1>{line && <p>{line}</p>}</header>}
      {(filter || range || children || lead) && <div className="topbar">{controls}</div>}
    </>
  );
}

/** Jumps to a holding by name, ISIN or WKN. Cmd or Ctrl with K puts the cursor here. */
const openSearch = () => window.dispatchEvent(new Event('depot:search'));
const SEARCH_KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : t('Strg K');

/** Sidebar entry of the quick search; the search itself is the palette below. */
function QuickSearch() {
  return <button type="button" className="side-search" onClick={openSearch}><Glyph name="search" /><span>{t('Suchen …')}</span><kbd>{SEARCH_KEY}</kbd></button>;
}

interface PaletteItem { key: string; group: string; name: string; sub: string; right?: ReactNode; isin?: string; icon?: GlyphName; path: string }

/** Quick search over positions, watched securities and pages. Opens with Cmd/Ctrl+K from anywhere. */
function Palette() {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const show = () => { setQ(''); setAt(0); setOpen(true); };
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(o => { if (!o) { setQ(''); setAt(0); } return !o; }); } };
    window.addEventListener('keydown', key);
    window.addEventListener('depot:search', show);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('depot:search', show); };
  }, []);
  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [at, open]);
  if (!open) return null;
  const needle = q.trim().toLowerCase();
  const match = (...parts: (string | undefined)[]) => !needle || parts.some(x => x?.toLowerCase().includes(needle));
  const held = s.all.holdings.filter(h => match(h.name, h.isin, h.inst?.wkn)).sort((x, y) => y.value - x.value || y.lastDate.localeCompare(x.lastDate));
  const items: PaletteItem[] = held.slice(0, needle ? 12 : 7).map(h => ({
    key: h.isin, group: t('Positionen'), name: h.name, sub: `${TYPE_ONE[h.type]} · ${h.isin.replace('CRYPTO-', '')}`, isin: h.isin, path: '/h/' + encodeURIComponent(h.isin),
    right: h.shares > 0 ? <><b className="num">{eur(h.value)}</b><small className={'num ' + tone(h.unrealized)}>{signedPct(h.cost ? h.unrealized / h.cost : 0)}</small></> : <small>{t('verkauft')}</small>,
  }));
  if (needle) {
    for (const [isin, inst] of s.instruments) {
      if (s.all.byIsin.has(isin) || !s.prices[isin]?.length || !match(inst.name, isin, inst.wkn)) continue;
      items.push({ key: isin, group: t('Beobachtet'), name: inst.name, sub: `${TYPE_ONE[inst.type] ?? t('Wertpapier')} · ${isin.replace('CRYPTO-', '')}`, isin, path: '/h/' + encodeURIComponent(isin) });
      if (items.length >= 18) break;
    }
  }
  for (const n of [...NAV, ...nav2()]) if (match(n.label)) items.push({ key: n.path, group: t('Seiten'), name: n.label, sub: t('Seite öffnen'), icon: OUTLINE[n.path], path: n.path });
  const cur = Math.min(at, items.length - 1);
  const pick = (it?: PaletteItem) => { if (!it) return; location.hash = it.path; setOpen(false); };
  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={e => e.target === e.currentTarget && setOpen(false)}>
      <div className="palette" role="dialog" aria-label={t('Schnellsuche')}>
        <div className="palette-input">
          <Glyph name="search" />
          <input autoFocus value={q} placeholder={t('Position oder Seite suchen')} aria-label={t('Suchen')} onChange={e => { setQ(e.target.value); setAt(0); }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(cur + 1, items.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(cur - 1, 0)); }
              else if (e.key === 'Enter') pick(items[cur]);
              else if (e.key === 'Escape') setOpen(false);
            }} />
          <button type="button" className="palette-esc" onClick={() => setOpen(false)}>esc</button>
        </div>
        <div className="palette-list" ref={list}>
          {items.map((it, i) => (
            <div key={it.group + it.key}>
              {(i === 0 || items[i - 1].group !== it.group) && <div className="palette-group">{it.group}</div>}
              <button type="button" className={'palette-item' + (i === cur ? ' on' : '')} onMouseMove={() => i !== cur && setAt(i)} onClick={() => pick(it)}>
                {it.isin ? <Avatar name={it.name} isin={it.isin} /> : <span className="palette-icon"><Glyph name={it.icon ?? 'grid'} /></span>}
                <span className="palette-name"><b>{it.name}</b><small>{it.sub}</small></span>
                {it.right && <span className="palette-right">{it.right}</span>}
              </button>
            </div>
          ))}
          {items.length === 0 && <p className="palette-none">{t('Nichts gefunden für „{q}“', { q: q.trim() })}</p>}
        </div>
        <div className="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd>{t('wählen')}</span><span><kbd>↵</kbd>{t('öffnen')}</span><span><kbd>{SEARCH_KEY}</kbd>{t('schließen')}</span></div>
      </div>
    </div>
  );
}

function Login({ initial, onClose }: { initial: 'in' | 'new'; onClose: () => void }) {
  const s = useStore();
  const [mode, setMode] = useState<'in' | 'new'>(initial);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setErr(''); setBusy(true);
    try { await fn(); } catch (x) {
      const e = x as Error;
      setErr(e.name === 'NotAllowedError' ? t('Abgebrochen oder kein passender Passkey auf diesem Gerät.') : e.message);
    } finally { setBusy(false); }
  };
  const supported = typeof window.PublicKeyCredential !== 'undefined';
  return (
    <Modal title={mode === 'in' ? t('Anmelden') : t('Konto erstellen')} onClose={onClose}>
      <form className="login-form" onSubmit={e => { e.preventDefault(); run(() => (mode === 'in' ? s.signIn() : s.register(name.trim()))); }}>
        <Tabs value={mode} onChange={m => { setMode(m); setErr(''); }} options={[{ id: 'in', label: t('Anmelden') }, { id: 'new', label: t('Konto erstellen') }]} />
        {mode === 'in' ? <p className="soft">{t('Melde dich mit dem Passkey an, den du für Depot angelegt hast.')}</p> : (
          <>
            <p className="soft">{t('Du brauchst kein Passwort. Dein Gerät legt einen Passkey an, mit dem du dich künftig anmeldest.')}</p>
            <input placeholder={t('Dein Name')} value={name} onChange={e => setName(e.target.value)} maxLength={40} autoFocus autoComplete="name" />
          </>
        )}
        {err && <p className="neg">{err}</p>}
        {!supported && <p className="neg">{t('Dieser Browser unterstützt keine Passkeys.')}</p>}
        <button className={'btn primary' + (busy ? ' busy' : '')} style={{ justifyContent: 'center' }} disabled={busy || !supported || (mode === 'new' && !name.trim())}>{busy ? t('Warte auf Passkey …') : mode === 'in' ? t('Mit Passkey anmelden') : t('Passkey anlegen')}</button>
      </form>
    </Modal>
  );
}

const FEATURES: [string, string][] = [
  [t('Trade Republic per PDF'), t('Abrechnungen, Sparpläne, Dividenden und Steuerbelege einfach hineinziehen. Die PDFs bleiben auf deinem Gerät.')],
  [t('Rendite, die stimmt'), t('Wertentwicklung, IZF, TTWROR, Drawdown und der Vergleich mit MSCI World, DAX oder jedem anderen Wertpapier.')],
  [t('X-Ray für ETFs'), t('Sieh, welche Einzeltitel, Länder und Branchen wirklich in deinen Fonds stecken, und wo sich Positionen überschneiden.')],
  [t('Dividenden im Blick'), t('Zahlungen pro Monat und Jahr, Rendite auf den Einstand und ein Kalender für die nächsten zwölf Monate.')],
];

function Hero({ onAuth }: { onAuth: (m: 'in' | 'new') => void }) {
  return (
    <section className="hero-landing">
      <span className="badge">{t('Vorschau mit Beispieldaten')}</span>
      <h1>{t('Dein Depot auf einen Blick')}</h1>
      <p>{t('Portfolio-Tracker für Aktien, ETFs und Krypto: Wertentwicklung, Dividenden, Allokation und Steuern in einer Übersicht. Kostenlos, ohne Passwort und ohne Broker-Zugangsdaten.')}</p>
      <div className="hero-cta">
        <button className="btn primary" onClick={() => onAuth('new')}>{t('Kostenlos starten')}</button>
        <button className="btn" onClick={() => onAuth('in')}>{t('Anmelden')}</button>
      </div>
      <div className="hero-features">{FEATURES.map(([t, d]) => <div key={t}><b>{t}</b><span>{d}</span></div>)}</div>
    </section>
  );
}

function Account({ row }: { row?: boolean }) {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const u = s.raw.user;
  if (!u) return null;
  return (
    <>
      {row ? (
        <button type="button" className="user-row" onClick={() => setOpen(true)}>
          <span className="user-avatar">{u.name.trim()[0]?.toUpperCase() ?? '?'}</span>
          <span className="user-name"><b>{u.name}</b><small>{t('Konto')}</small></span>
          <Glyph name="chevrons" />
        </button>
      ) : <button className="btn" onClick={() => setOpen(true)}>{u.name}</button>}
      {open && (
        <Modal title={t('Konto')} onClose={() => setOpen(false)}>
          <div className="kv" style={{ gridTemplateColumns: '1fr auto', alignItems: 'center' }}>
            <span className="k">Name</span><span>{u.name}</span>
            <span className="k">Passkeys</span><span>{u.passkeys}</span>
            <span className="k">Sprache / Language</span><Tabs value={lang} onChange={setLang} options={[{ id: 'de', label: 'Deutsch' }, { id: 'en', label: 'English' }]} />
          </div>
          {u.owner && <div className="account-birthday"><span className="k">{t('Geburtsdatum')} <small>{t('freiwillig, für die Meilensteine unter Bankkonto')}</small></span><BirthdayField /></div>}
          <AppDevices />
          {msg && <p className="notice" style={{ marginTop: 12 }}>{msg}</p>}
          <div className="form-actions" style={{ flexWrap: 'wrap' }}>
            <button className="btn danger" onClick={async () => { if (await confirmAction(t('Konto löschen'), t('Dein Konto wird mit allen Aktivitäten, Tags und Passkeys endgültig gelöscht. Das lässt sich nicht rückgängig machen.'), t('Konto endgültig löschen'))) s.deleteAccount(); }}>{t('Konto löschen')}</button>
            <div className="spacer" />
            <button className="btn" onClick={() => s.addPasskey().then(() => setMsg(t('Passkey hinzugefügt.'))).catch(e => setMsg(e.name === 'NotAllowedError' || e.name === 'InvalidStateError' ? t('Nicht hinzugefügt (abgebrochen oder auf diesem Gerät schon vorhanden).') : e.message))}>{t('Weiteren Passkey hinzufügen')}</button>
            <button className="btn" onClick={s.logout}>{t('Abmelden')}</button>
          </div>
        </Modal>
      )}
    </>
  );
}

function Skeleton() {
  return (
    <div className="app" aria-busy="true" aria-label={t('Portfolio wird geladen')}>
      <aside className="sidebar"><div className="brand">{isCockpit() ? <><span className="brand-logo"><Logo /></span><span><b>Depot</b><small>{t('Wird geladen')}</small></span></> : <><Logo />Depot</>}</div>{[70, 55, 80, 65].map((w, i) => <div key={i} className="sk" style={{ height: 30, width: w + '%', margin: '4px 10px' }} />)}</aside>
      <main className="main">
        {isCockpit() ? <div className="sk" style={{ height: 86, width: 'min(420px, 100%)', marginBottom: 18 }} /> : null}
        <div className="sk" style={{ height: 30, width: 180, marginBottom: 18 }} />
        <div className="stack">
          {isCockpit() ? <div className="tiles">{[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="sk tile-sk" />)}</div> : <div className="sk" style={{ height: 210 }} />}
          <div className="grid cols-2"><div className="sk" style={{ height: 380 }} /><div className="sk" style={{ height: 380 }} /></div>
          <div className="sk" style={{ height: 320 }} />
        </div>
      </main>
    </div>
  );
}

const ICONS: Record<string, string> = {
  '/': 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
  '/analyse': 'M11 2v20c-5.07-.5-9-4.79-9-10s3.93-9.5 9-10zm2.03 0v8.99H22c-.47-4.74-4.24-8.52-8.97-8.99zm0 11.01V22c4.74-.47 8.5-4.25 8.97-8.99h-8.97z',
  '/aktivitaeten': 'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z',
  '/dividenden': 'M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z',
  '/steuern': 'M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm-4.5 8a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm5 8a1.5 1.5 0 110-3 1.5 1.5 0 010 3zM9 18l-1-1 7-7 1 1-7 7zM13 9V3.5L18.5 9H13z',
  '/markt': 'M3.5 18.49l6-6.01 4 4L22 6.92l-1.41-1.41-7.09 7.97-4-4L2 16.99z',
  '/portfolios': 'M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z',
  '/watchlists': 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  '/konto': 'M21 18v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1h-9a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h9zm-9-2h10V8H12v8zm4-2.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z',
  '/import': 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
};
const OUTLINE: Record<string, GlyphName> = { '/': 'grid', '/analyse': 'pie', '/aktivitaeten': 'list', '/dividenden': 'coin', '/steuern': 'percent', '/markt': 'globe', '/portfolios': 'folder', '/watchlists': 'star', '/konto': 'wallet', '/import': 'download' };
const Icon = ({ path }: { path: string }) => (isCockpit() ? <Glyph name={OUTLINE[path]} className="nav-icon" /> : <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden><path d={ICONS[path]} fill="currentColor" /></svg>);

function App() {
  const s = useStore();
  bankOpen = s.status === 'ready' && !!s.raw.user?.owner;
  const route = useRoute();
  const [auth, setAuth] = useState<'in' | 'new' | null>(null);
  const [theme, setTheme] = useState(currentTheme);
  const pickTheme = (id: string) => { applyTheme(id); setTheme(id); };
  const demo = s.status === 'demo';
  // Visitors have no account dialog, so the language sits next to the theme for them.
  const themePicker = (
    <>
      <label className="theme-pick">{t('Design')}
        <select value={theme} onChange={e => pickTheme(e.target.value)}>{THEMES.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
      </label>
      {demo && (
        <label className="theme-pick">Sprache / Language
          <select value={lang} onChange={e => setLang(e.target.value as typeof lang)}><option value="de">Deutsch</option><option value="en">English</option></select>
        </label>
      )}
    </>
  );
  const [more, setMore] = useState(false);
  useEffect(() => { setMore(false); }, [route, demo]);
  useEffect(() => { if (!demo) setAuth(null); }, [demo]);
  useEffect(() => { document.title = (route.startsWith('/h/') ? s.all.byIsin.get(decodeURIComponent(route.slice(3)))?.name : ([...NAV, ...nav2()].find(n => n.path === '/' + (route.split('/')[1] ?? ''))?.label ?? 'Dashboard')) + ' · Depot'; }, [route, s.all]);
  if (s.status === 'loading') return <Skeleton />;
  if (s.status === 'error') return <div className="login"><div><p className="neg">{s.error}</p><button className="btn" onClick={() => location.reload()}>{t('Neu laden')}</button></div></div>;
  const base = '/' + (route.split('/')[1] ?? '');
  const empty = !demo && s.raw.activities.length === 0;
  let page: ReactNode;
  if (route.startsWith('/h/')) page = <HoldingPage isin={decodeURIComponent(route.slice(3))} />;
  else if (base === '/import' || (empty && base === '/')) page = <ImportPage />;
  else if (base === '/analyse') page = <Analysis />;
  else if (base === '/aktivitaeten') page = <Activities />;
  else if (base === '/dividenden') page = <Dividends />;
  else if (base === '/steuern') page = <Taxes />;
  else if (base === '/markt') page = <Market />;
  else if (base === '/portfolios') page = <Manage />;
  else if (base === '/watchlists') page = <Watchlists />;
  else if (base === '/konto' && bankOpen) page = <Bank />;
  else page = <Dashboard />;
  const synced = new Date(s.syncedAt).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const at = s.raw.pricesAt ? new Date(s.raw.pricesAt).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : t('noch nie');
  // Shown at the bottom of the sidebar and, on phones, in the "Mehr" sheet.
  const cockpit = isCockpit();
  const priceLine = s.offline ? t('Offline, Stand von {time}', { time: synced }) : s.refreshing ? t('Kurse werden geladen, noch {n} Wertpapiere', { n: s.refreshing }) : t('Kurse von {time}', { time: at });
  const foot = cockpit ? (
    <div className="sidebar-foot">
      {demo ? (
        <div className="side-card">
          <div className="side-card-head"><span className="card-icon tint-blue"><Glyph name="wallet" /></span><span><b>{t('Beispieldepot')}</b><small>{t('Mit einem Konto verwaltest du dein eigenes.')}</small></span></div>
          <button className="btn primary" onClick={() => { setMore(false); setAuth('new'); }}>{t('Kostenlos starten')}</button>
          <button className="btn" onClick={() => { setMore(false); setAuth('in'); }}>{t('Anmelden')}</button>
        </div>
      ) : (
        <div className="price-row">
          <span>{priceLine}</span>
          <button type="button" className={'icon-btn' + (s.refreshBusy ? ' spin' : '')} aria-label={t('Kurse aktualisieren')} title={t('Kurse aktualisieren')} onClick={() => s.refreshPrices(true)} disabled={s.refreshBusy || s.offline}><Glyph name="refresh" /></button>
        </div>
      )}
      {themePicker}
      {!demo && <Account row />}
    </div>
  ) : demo ? (
    <div className="sidebar-foot">
      {themePicker}
      <span>{t('Du siehst ein Beispieldepot. Mit einem Konto verwaltest du dein eigenes.')}</span>
      <button className="btn primary" onClick={() => { setMore(false); setAuth('new'); }}>{t('Kostenlos starten')}</button>
      <button className="btn" onClick={() => { setMore(false); setAuth('in'); }}>{t('Anmelden')}</button>
    </div>
  ) : (
    <div className="sidebar-foot">
      {themePicker}
      <span>{priceLine}</span>
      <button className={'btn' + (s.refreshBusy ? ' busy' : '')} onClick={() => s.refreshPrices(true)} disabled={s.refreshBusy}>{s.refreshBusy ? t('Aktualisiere …') : t('Kurse aktualisieren')}</button>
      <Account />
    </div>
  );
  const f = s.filter;
  const scope = f.portfolios?.length || f.types?.length || f.tags?.length || f.isins?.length ? s.views.find(v => JSON.stringify(v.filter) === JSON.stringify(f))?.name ?? t('Gefilterte Ansicht') : t('Gesamtes Depot');
  return (
    <div className="app">
      <ThemeFx theme={theme} />
      <aside className="sidebar">
        <a className="brand" href="#/">{cockpit ? <><span className="brand-logo"><Logo /></span><span><b>Depot</b><small>{demo ? t('Beispieldepot') : scope}</small></span></> : <><Logo />Depot</>}</a>
        {cockpit && <QuickSearch />}
        <nav className="nav">
          {NAV.map(n => <a key={n.path} href={'#' + n.path} onClick={toTop(n.path)} className={base === n.path ? 'on' : ''} aria-current={base === n.path ? 'page' : undefined}><Icon path={n.path} />{n.label}</a>)}
          <div className="nav-group">{t('Verwalten')}</div>
          {nav2().map(n => <a key={n.path} href={'#' + n.path} onClick={toTop(n.path)} className={base === n.path ? 'on' : ''} aria-current={base === n.path ? 'page' : undefined}><Icon path={n.path} />{n.label}</a>)}
        </nav>
        {foot}
      </aside>
      <main className="main" key={theme}>
        {demo && (base === '/' ? <Hero onAuth={setAuth} /> : <div className="demo-bar"><span>{t('Vorschau mit Beispieldaten')}</span><button className="btn primary" onClick={() => setAuth('new')}>{t('Kostenlos starten')}</button><button className="btn" onClick={() => setAuth('in')}>{t('Anmelden')}</button></div>)}
        {s.offline && !demo && <div className="demo-bar offline-bar"><span><b>Offline.</b> {t('Du siehst den Stand von {time}. Änderungen und neue Kurse gibt es wieder mit Verbindung.', { time: synced })}</span></div>}
        <div className="page" key={base + (route.startsWith('/h/') ? route : '')}>{page}</div>
      </main>
      <Feedback />
      <Palette />
      {auth && <Login initial={auth} onClose={() => setAuth(null)} />}
      <nav className="mobile-nav">
        {NAV.slice(0, 4).map(n => <a key={n.path} href={'#' + n.path} onClick={toTop(n.path)} className={base === n.path && !more ? 'on' : ''}><Icon path={n.path} />{n.short}</a>)}
        <button type="button" className={more || [...NAV.slice(4), ...nav2()].some(n => n.path === base) ? 'on' : ''} onClick={() => setMore(true)}>{isCockpit() ? <Glyph name="menu" className="nav-icon" /> : <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden><path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z" fill="currentColor" /></svg>}{t('Mehr')}</button>
      </nav>
      {more && (
        <Modal title={t('Mehr')} onClose={() => setMore(false)}>
          <nav className="nav more-nav"><button type="button" onClick={() => { setMore(false); openSearch(); }}>{cockpit ? <Glyph name="search" className="nav-icon" /> : null}{t('Suchen')}</button>{[...NAV.slice(4), ...nav2()].map(n => <a key={n.path} href={'#' + n.path} onClick={toTop(n.path)} className={base === n.path ? 'on' : ''}><Icon path={n.path} />{n.label}</a>)}</nav>
          {foot}
        </Modal>
      )}
    </div>
  );
}

applyTheme(currentTheme());
registerServiceWorker(() => toast(t('Eine neue Version von Depot ist da.'), 'info', { label: t('Neu laden'), run: () => location.reload() }));

// Parqet sends the browser back to /parqet-callback. Keep the answer and continue on the import page.
if (location.pathname === '/parqet-callback') {
  const q = new URLSearchParams(location.search);
  sessionStorage.setItem('depot.parqet.result', JSON.stringify({ code: q.get('code'), state: q.get('state'), error: q.get('error_description') ?? q.get('error') }));
  history.replaceState(null, '', '/#/import');
}

// The bank sends the browser back to /bank-callback. Keep the answer and continue on the account page.
if (location.pathname === '/bank-callback') {
  const q = new URLSearchParams(location.search);
  sessionStorage.setItem('depot.bank.result', JSON.stringify({ code: q.get('code'), state: q.get('state'), error: q.get('error_description') ?? q.get('error') }));
  history.replaceState(null, '', '/#/konto');
}

/** Shows a way out instead of an empty page when rendering fails. */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error(error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="login"><div style={{ display: 'grid', gap: 12, justifyItems: 'start' }}><b>{t('Da ist etwas schiefgelaufen.')}</b><span className="soft">{t('Die Ansicht konnte nicht dargestellt werden. Deine Daten sind davon nicht betroffen.')}</span><button className="btn primary" onClick={() => { location.hash = '/'; location.reload(); }}>{t('Neu laden')}</button></div></div>;
  }
}

createRoot(document.getElementById('root')!).render(<StrictMode><Boundary><StoreProvider><App /></StoreProvider></Boundary></StrictMode>);
