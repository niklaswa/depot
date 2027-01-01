import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../store';
import { api } from '../api';
import { num, signedPct, tone } from '../format';
import { Avatar, Card, Tabs } from '../ui';
import { Top } from '../main';
import { lang, locale, t, td } from '../i18n.ts';
import { extremes, INDICES, mergeIndices, movers, sectors, treemap, type Extreme, type IndexId, type MarketIndex, type MarketNews, type MarketRow, type MarketSpan, type NewsRegion } from '../../shared/market';

/** Both large indices together stand in for "the market", the source has no members for a world index. */
type Choice = 'all' | IndexId;
const PARTS: Record<string, IndexId[]> = { all: ['sp500', 'stoxx600'] };
const CHOICES: { id: Choice; name: string }[] = [{ id: 'all', name: t('USA & Europa') }, ...INDICES];
const KEY = 'depot.market';
const initialChoice = (): Choice => {
  try { const v = localStorage.getItem(KEY); return CHOICES.find(c => c.id === v)?.id ?? 'all'; } catch { return 'all'; }
};

const FRESH = 15 * 60_000;
/** Answers of this visit, so that switching back and forth does not load again. */
const loaded = new Map<string, { at: number; data: any }>();

async function load<T>(key: string): Promise<T> {
  const hit = loaded.get(key);
  if (hit && Date.now() - hit.at < FRESH) return hit.data;
  const data = await api<T>('/market/' + key);
  loaded.set(key, { at: Date.now(), data });
  return data;
}

/** Loads the given parts and keeps them current while the page is open. An earlier answer stays visible when a later one fails. */
function useMarket<T>(keys: string[]): { data?: T[]; error?: string; retry: () => void } {
  const id = keys.join();
  const known = () => { const all = keys.map(k => loaded.get(k)?.data as T | undefined); return all.every(x => x !== undefined) ? (all as T[]) : undefined; };
  const [state, setState] = useState<{ id: string; data?: T[]; error?: string }>(() => ({ id, data: known() }));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const run = () => Promise.all(keys.map(k => load<T>(k))).then(
      data => { if (live) setState({ id, data }); },
      e => { if (live) setState({ id, data: known(), error: e instanceof TypeError || !(e as Error).message ? t('Keine Verbindung zum Server. Bitte später erneut versuchen.') : (e as Error).message }); },
    );
    run();
    const timer = setInterval(() => { if (!document.hidden) run(); }, FRESH);
    return () => { live = false; clearInterval(timer); };
  }, [id, attempt]);
  // Right after a switch the state still belongs to the previous choice.
  const cur = state.id === id ? state : { data: known(), error: undefined };
  return { ...cur, retry: () => { setState({ id }); setAttempt(a => a + 1); } };
}

const formats = new Map<string, Intl.NumberFormat>();
function price(v: number, currency: string): string {
  // London quotes in pence.
  if (currency === 'GBp' || currency === 'GBX') return price(v / 100, 'GBP');
  if (!/^[A-Z]{3}$/.test(currency)) return num(v);
  if (!formats.has(currency)) formats.set(currency, new Intl.NumberFormat(locale, { style: 'currency', currency }));
  return formats.get(currency)!.format(v);
}
const stamp = (iso: string) => new Date(iso).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Opens the own page of a share that is held or watched, else its page at the source. */
function StockLink({ row, className, title, style, children }: { row: MarketRow; className?: string; title?: string; style?: React.CSSProperties; children: ReactNode }) {
  const s = useStore();
  const own = s.all.byIsin.has(row.isin) || !!s.prices[row.isin]?.length;
  return <a className={className} title={title} style={style} {...(own ? { href: '#/h/' + row.isin } : { href: 'https://www.onvista.de/aktien/' + row.isin, target: '_blank', rel: 'noopener noreferrer' })}>{children}</a>;
}
const Change = ({ v }: { v: number }) => <span className={'pill num ' + tone(v)}>{signedPct(v)}</span>;

/** Changes from this size on get the full colour. */
const FULL = 0.03;

function Heatmap({ rows }: { rows: MarketRow[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(e => setWidth(Math.floor(e[0].contentRect.width)));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, []);
  const small = width < 560, height = small ? 420 : 460;
  const boxes = useMemo(() => treemap(rows.slice(0, small ? 20 : 32), r => r.cap, width, height), [rows, width, height, small]);
  return (
    <div className="heatmap" ref={ref} style={{ height }}>
      {boxes.map(({ item: r, x, y, w, h }) => {
        const share = Math.min(Math.abs(r.day) / FULL, 1);
        const size = Math.max(10.5, Math.min(21, Math.sqrt(w * h) / 8.5));
        const label = `${r.name}: ${signedPct(r.day)}`;
        return (
          <StockLink key={r.isin} row={r} className={'heat ' + tone(r.day)} title={label} style={{ left: x, top: y, width: w - 2, height: h - 2, fontSize: size, ['--heat' as string]: `${Math.round(10 + share * 42)}%` }}>
            {w > 40 && h > 34 ? <><b>{w < 84 && r.symbol ? r.symbol : r.name}</b><span className="num">{signedPct(r.day)}</span></> : <span className="sr">{label}</span>}
          </StockLink>
        );
      })}
    </div>
  );
}

const MoverList = ({ title, rows }: { title: string; rows: MarketRow[] }) => (
  <div>
    <h3 className="market-sub">{title}</h3>
    {rows.map(r => <StockLink key={r.isin} row={r} className="market-row"><span className="logo-name"><Avatar name={r.name} isin={r.isin} /><span>{r.name}</span></span><Change v={r.day} /></StockLink>)}
    {rows.length === 0 && <p className="muted">{t('Keine Aktie')}</p>}
  </div>
);

const ExtremeList = ({ title, rows }: { title: string; rows: Extreme[] }) => (
  <div>
    <h3 className="market-sub">{title}</h3>
    {rows.map(({ row: r, low, high, at, gap }) => (
      <StockLink key={r.isin} row={r} className="market-row extreme">
        <span className="logo-name"><Avatar name={r.name} isin={r.isin} /><span>{r.name}</span></span>
        <span className="span-range" title={t('52 Wochen: {low} bis {high}', { low: price(low, r.currency), high: price(high, r.currency) })}><i style={{ left: `${at * 100}%` }} /></span>
        <span className={'num extreme-day ' + tone(r.day)}>{signedPct(r.day)}</span>
        <span className="num extreme-price">{price(r.price, r.currency)}</span>
        <span className="pill num">{signedPct(gap)}</span>
      </StockLink>
    ))}
    {rows.length === 0 && <p className="muted">{t('Keine Aktie')}</p>}
  </div>
);

const SPANS: { id: MarketSpan; label: string }[] = [{ id: 'day', label: t('1T') }, { id: 'm1', label: t('1M') }, { id: 'm6', label: t('6M') }, { id: 'y1', label: t('1J') }];
const ratio = (v: number | null) => (v === null ? '–' : v.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

function Sectors({ rows }: { rows: MarketRow[] }) {
  const [span, setSpan] = useState<MarketSpan>('day');
  const list = useMemo(() => sectors(rows, span), [rows, span]);
  const most = Math.max(...list.map(x => Math.abs(x.change ?? 0)), 1e-6);
  return (
    <Card title={t('Branchen')} icon="pie" action={<Tabs value={span} onChange={setSpan} options={SPANS} />}>
      <div className="table-wrap">
        <table className="sector-table">
          <thead><tr><th className="left">{t('Branche')}</th><th className="hide-sm" aria-hidden /><th>{t('Rendite')}</th><th title={t('Kurs-Gewinn-Verhältnis')}>{t('KGV')}</th><th title={t('Kurs-Umsatz-Verhältnis')}>{t('KUV')}</th></tr></thead>
          <tbody>
            {list.map(x => {
              const v = x.change ?? 0, w = (Math.abs(v) / most) * 50;
              return (
                <tr key={x.name}>
                  <td className="left sector-name"><b>{td(x.name)}</b><small>{x.count === 1 ? t('{n} Aktie', { n: 1 }) : t('{n} Aktien', { n: x.count })}</small></td>
                  <td className="hide-sm sector-bar" aria-hidden><span><i className={tone(v)} style={{ width: `${w}%`, left: v < 0 ? `${50 - w}%` : '50%' }} /></span></td>
                  <td className={'num ' + tone(v)}>{x.change === null ? '–' : signedPct(x.change)}</td>
                  <td className="num">{ratio(x.pe)}</td>
                  <td className="num">{ratio(x.ps)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="market-foot">{t('Nach Börsenwert gewichtet. KGV mit dem erwarteten Gewinn des laufenden Jahres, KUV mit dem zuletzt gemeldeten Umsatz.')}</p>
    </Card>
  );
}

const REGIONS: { id: 'all' | NewsRegion; label: string }[] = [{ id: 'all', label: t('Alle') }, { id: 'de', label: td('Deutschland') }, { id: 'eu', label: td('Europa') }, { id: 'us', label: td('USA') }];

const Failed = ({ text, retry }: { text: string; retry: () => void }) => <div className="empty"><p>{text}</p><button className="btn" style={{ marginTop: 12 }} onClick={retry}>{t('Erneut versuchen')}</button></div>;

function News() {
  const { data, error, retry } = useMarket<{ items: MarketNews[] }>(['news']);
  const [region, setRegion] = useState<'all' | NewsRegion>('all');
  const [count, setCount] = useState(10);
  const list = (data?.[0].items ?? []).filter(n => region === 'all' || n.regions.includes(region));
  return (
    <Card title={t('Nachrichten')} icon="news" action={<Tabs value={region} onChange={r => { setRegion(r); setCount(10); }} options={REGIONS} />}>
      {!data ? (error ? <Failed text={error} retry={retry} /> : <div className="sk" style={{ height: 420 }} />) : (
        <>
          <div className="market-news" lang="de">
            {list.slice(0, count).map(n => <a key={n.id} href={n.url} target="_blank" rel="noopener noreferrer"><b>{n.title}</b><small>{stamp(n.at)} · {n.source}</small></a>)}
          </div>
          {list.length === 0 && <p className="empty">{t('Keine Nachrichten')}</p>}
          {list.length > count && <button className="chip" style={{ marginTop: 12 }} onClick={() => setCount(c => c + 10)}>{t('Weitere anzeigen ({n})', { n: list.length - count })}</button>}
          {lang !== 'de' && <p className="market-foot">{t('Die Meldungen gibt es nur auf Deutsch.')}</p>}
        </>
      )}
    </Card>
  );
}

function Overview() {
  const [choice, setChoice] = useState(initialChoice);
  const { data, error, retry } = useMarket<MarketIndex>(PARTS[choice] ?? [choice]);
  const market = useMemo(() => (data ? mergeIndices(data) : undefined), [data]);
  const moved = useMemo(() => (market ? movers(market.rows, 5) : undefined), [market]);
  const ends = useMemo(() => (market ? extremes(market.rows, 5) : undefined), [market]);
  const pick = (id: Choice) => { setChoice(id); try { localStorage.setItem(KEY, id); } catch { /* private mode */ } };
  return (
    <>
      <Top title={t('Markt')} range={false} filter={false} lead={
        <select value={choice} aria-label={t('Index')} onChange={e => pick(e.target.value as Choice)}>{CHOICES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      }>{market && <span className="muted market-asof">{t('Stand {time}', { time: stamp(market.asOf) })}</span>}</Top>
      <div className="stack">
        {market && error && <p className="notice">{t('Die Kurse konnten nicht aktualisiert werden.')} {error}</p>}
        {!market ? (error ? <Card><Failed text={error} retry={retry} /></Card> : (
          <><div className="grid cols-73"><div className="sk" style={{ height: 540 }} /><div className="sk" style={{ height: 540 }} /></div><div className="sk" style={{ height: 290 }} /></>
        )) : (
          <>
            <div className="grid cols-73">
              <Card title={t('Heatmap')} icon="grid" action={<span className="heat-scale num" aria-hidden><span>−3 %</span><i /><span>+3 %</span></span>}>
                <Heatmap rows={market.rows} />
                <p className="market-foot">{t('Die größten Aktien der Auswahl. Fläche nach Börsenwert, Farbe nach Tagesveränderung.')}</p>
              </Card>
              <Card title={t('Bewegung des Tages')} icon="pulse"><div className="stack market-movers"><MoverList title={t('Gewinner')} rows={moved!.up} /><MoverList title={t('Verlierer')} rows={moved!.down} /></div></Card>
            </div>
            <Card title={t('52-Wochen-Hochs und -Tiefs')} icon="trend">
              <div className="grid cols-2 market-ends"><ExtremeList title={t('Nahe am Hoch')} rows={ends!.high} /><ExtremeList title={t('Nahe am Tief')} rows={ends!.low} /></div>
              <p className="market-foot">{t('Kurse in der Handelswährung. Rechts der Abstand zum Hoch oder Tief.')}</p>
            </Card>
          </>
        )}
        <div className="grid cols-32">{market ? <Sectors rows={market.rows} /> : error ? null : <div className="sk" style={{ height: 520 }} />}<News /></div>
      </div>
    </>
  );
}

export default function Market() {
  const s = useStore();
  if (s.status !== 'demo') return <Overview />;
  return <><Top title={t('Markt')} range={false} filter={false} /><Card><p className="empty">{t('Die Marktübersicht lädt aktuelle Kurse und Nachrichten und steht dir mit einem Konto zur Verfügung.')}</p></Card></>;
}
