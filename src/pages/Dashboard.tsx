import { useMemo, useState, type ReactNode } from 'react';
import { alignPrices, breakdown, holdingTwr, rangeStats, type Holding, type Model } from '../../shared/calc';
import { useStore } from '../store';
import { eurPrice, ACT_LABEL, arrow, day, dayTime, eur, eur0, MONTHS, num, pct, SERIES, signed, shortName, signedPct, tone, TYPE_LABEL, TYPE_ONE } from '../format';
import { Avatar, barOption, Card, DataTable, Delta, donutOption, EChart, go, InstrumentSearch, Legend, LineChart, slices, Stat, Tabs, type Column, type Measure } from '../ui';
import { Top } from '../main';
import { isCockpit, T } from '../theme';
import { Glyph, type GlyphName, type Tint } from '../icons';
import { locale, t } from '../i18n.ts';

/** Gain of one holding inside a range: value change plus everything paid out, minus what was put in. */
export function holdingGain(m: Model, h: Holding, a: number, b: number) {
  const sh = m.shares.get(h.isin)!, px = m.price.get(h.isin)!;
  let flow = 0;
  for (const x of h.acts) {
    if (x.d <= a || x.d > b) continue;
    if (x.type === 'buy' || x.type === 'transfer_in') flow -= x.amount;
    else if (x.type === 'sell' || x.type === 'transfer_out' || x.type === 'dividend') flow += x.amount;
  }
  return sh[b] * px[b] - (a >= 0 ? sh[a] * px[a] : 0) + flow;
}

export function HoldingName({ h }: { h: Holding }) {
  const s = useStore();
  const tags = s.meta.get(h.isin)?.tags ?? [];
  return (
    <div className="name-cell wrap-sm">
      <Avatar name={h.name} isin={h.isin} />
      <div>
        <b title={h.name}><span className="hide-sm">{h.name}</span><span className="only-sm">{shortName(h.name, h.type === 'etf' || h.type === 'fund')}</span></b>
        <small>
          <span className="hide-sm">{TYPE_ONE[h.type]} · {h.isin.replace('CRYPTO-', '')}{h.inst?.wkn ? ' · ' + h.inst.wkn : ''}</span>
          {tags.map(t => { const tag = s.tags.find(x => x.id === t); return tag ? <span key={t} className="tag" style={{ marginLeft: 6 }}><i style={{ background: SERIES[tag.color % 8] }} />{tag.name}</span> : null; })}
        </small>
      </div>
    </div>
  );
}

/** Key figure of the cockpit layout: a small picture on top, the number below. */
function Tile({ tint, icon, label, value, pill, pillTone, caption, children }: { tint: Tint; icon: GlyphName; label: string; value: ReactNode; pill?: string; pillTone?: string; caption?: ReactNode; children: ReactNode }) {
  return (
    <section className={'tile tint-' + tint}>
      <div className="tile-viz" aria-hidden>{children}</div>
      <div className="tile-label"><span className="tile-dot"><Glyph name={icon} /></span>{label}</div>
      <div className="tile-value num">{value}</div>
      <div className="tile-foot">{pill && <span className={'pill num ' + (pillTone ?? '')}>{pill}</span>}{caption && <span>{caption}</span>}</div>
    </section>
  );
}

function Spark({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1;
  const pts = data.map((v, i) => `${((i / (data.length - 1)) * 100).toFixed(2)},${(38 - ((v - lo) / span) * 34).toFixed(2)}`);
  return (
    <svg className="viz-spark" viewBox="0 0 100 40" preserveAspectRatio="none">
      <path d={`M0,40 L${pts.join(' L')} L100,40 Z`} fill="currentColor" opacity="0.14" />
      <path d={`M${pts.join(' L')}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function MiniBars({ data }: { data: number[] }) {
  const max = Math.max(...data.map(Math.abs), 1e-9);
  return <div className="viz-bars">{data.map((v, i) => <span key={i} className={v < 0 ? 'neg' : ''} style={{ height: Math.max(8, (Math.abs(v) / max) * 100) + '%', opacity: Math.abs(v) < 1e-9 ? 0.3 : 1 }} />)}</div>;
}

export default function Dashboard() {
  const s = useStore();
  const m = s.model, a = s.rangeStart, b = m.days.length - 1;
  const st = useMemo(() => rangeStats(m, a, b), [m, a, b]);
  const [tab, setTab] = useState<'Wertentwicklung' | 'Drawdown' | 'Dividenden'>('Wertentwicklung');
  const [movers, setMovers] = useState<'Gewinner' | 'Verlierer'>('Gewinner');
  const [showSold, setShowSold] = useState(false);
  const from = Math.max(a, 0);
  const days = useMemo(() => m.days.slice(from, b + 1), [m, from, b]);
  const open = useMemo(() => m.holdings.filter(h => h.shares > 0).sort((x, y) => y.value - x.value), [m]);
  const sold = useMemo(() => m.holdings.filter(h => h.shares === 0).sort((x, y) => y.lastDate.localeCompare(x.lastDate)), [m]);
  const total = st.endValue;
  const perf = useMemo(() => new Map(open.map(h => [h.isin, { twr: holdingTwr(m, h, a, b), gain: holdingGain(m, h, a, b) }])), [open, m, a, b]);

  const donut = useMemo(() => slices(breakdown(open, 'holding')), [open]);
  const valueSeries = useMemo(() => [
    { name: t('Portfoliowert'), data: Array.from(m.value.slice(from, b + 1)), color: SERIES[0], area: true },
    { name: t('Investiert'), data: Array.from(m.invested.slice(from, b + 1)), color: T.soft, dashed: true },
  ], [m, from, b]);
  const ddSeries = useMemo(() => {
    let peak = m.twr[from];
    const data = days.map((_, i) => { const v = m.twr[from + i]; peak = Math.max(peak, v); return v / peak - 1; });
    return [{ name: 'Drawdown', data, color: T.bad, area: true }];
  }, [m, days, from]);
  // Performance of a marked span: deposits and withdrawals in between must not count as gains.
  const measureSpan = (i0: number, i1: number): Measure[] => {
    const r = rangeStats(m, from + i0, from + i1);
    return [
      { label: 'TTWROR', value: arrow(r.twr) + signedPct(r.twr), tone: tone(r.twr) },
      { label: t('Gewinn'), value: signed(r.gain), tone: tone(r.gain) },
      { label: t('Wert'), value: `${eur0(r.startValue)} → ${eur0(r.endValue)}` },
      { label: t('Zugeführt'), value: signed(r.buys - r.sells) },
    ];
  };
  const divOpt = useMemo(() => {
    const byYear = days.length > 800;
    const buckets = new Map<string, number>();
    for (let i = from + (a >= 0 ? 1 : 0); i <= b; i++) {
      const k = byYear ? m.days[i].slice(0, 4) : m.days[i].slice(0, 7);
      buckets.set(k, (buckets.get(k) ?? 0) + m.dividends[i]);
    }
    const keys = [...buckets.keys()];
    return barOption(keys.map(k => (byYear ? k : MONTHS[+k.slice(5) - 1] + ' ' + k.slice(2, 4))), [{ name: t('Dividenden (brutto)'), data: keys.map(k => buckets.get(k)!), color: SERIES[0] }]);
  }, [m, days, from, a, b]);

  // TTWROR ignores how much money was invested when; "Performance" is the gain on the capital employed,
  // with every benchmark receiving the same buys and sells on the same days.
  const [cmp, setCmp] = useState<'TTWROR' | 'Performance'>('TTWROR');
  const simple = cmp === 'Performance';
  const bench = useMemo(() => s.benchmarks.map((isin, i) => {
    const px = alignPrices(m.days, m.index, s.prices[isin]);
    const base = px[from];
    const ok = !!s.prices[isin]?.length && base > 0;
    const start = a >= 0 ? m.value[a] : 0;
    let units = ok && a >= 0 ? start / base : 0, buys = 0, out = 0;
    const data = days.map((_, k) => {
      if (!ok) return null;
      const d = from + k;
      if (!simple) return px[d] / base - 1;
      if ((k > 0 || a < 0) && px[d] > 0) {
        const sell = Math.min(m.sells[d], (units + m.buys[d] / px[d]) * px[d]);
        units += (m.buys[d] - sell) / px[d];
        buys += m.buys[d]; out += sell;
      }
      return start + buys > 0 ? (units * px[d] + out - start - buys) / (start + buys) : 0;
    });
    return { isin, name: s.instruments.get(isin)?.name ?? isin, color: SERIES[(i + 1) % 8], ok, data };
  }), [s.benchmarks, s.prices, s.instruments, m, days, from, a, simple]);
  const perfSeries = useMemo(() => {
    const base = m.twr[from], start = a >= 0 ? m.value[a] : 0;
    let buys = 0, out = 0;
    const own = days.map((_, k) => {
      const d = from + k;
      if (!simple) return m.twr[d] / base - 1;
      if (k > 0 || a < 0) { buys += m.buys[d]; out += m.sells[d] + m.dividends[d]; }
      return start + buys > 0 ? (m.value[d] + out - start - buys) / (start + buys) : 0;
    });
    return [{ name: 'Portfolio', data: own, color: SERIES[0] }, ...bench.filter(x => x.ok).map(x => ({ name: x.name, data: x.data, color: x.color }))];
  }, [m, days, from, a, simple, bench]);
  const setBench = (list: string[]) => s.saveDoc('settings', 'main', { ...s.settings, benchmarks: list }).then(() => s.refreshPrices());

  const alloc = useMemo(() => breakdown(open, 'type'), [open]);
  const recent = useMemo(() => m.acts.filter(x => x.type !== 'tax').slice(-7).reverse(), [m]);
  const moverRows = useMemo(() => open.map(h => ({ h, ...perf.get(h.isin)! })).filter(r => (movers === 'Gewinner' ? r.twr > 0 : r.twr < 0)).sort((x, y) => (movers === 'Gewinner' ? y.twr - x.twr : x.twr - y.twr)).slice(0, 6), [open, perf, movers]);

  const columns: Column<Holding>[] = [
    { key: 'name', label: 'Name', align: 'left', value: h => h.name, render: h => <HoldingName h={h} /> },
    { key: 'cost', label: t('Einstieg'), value: h => h.cost, render: h => <>{eur(h.cost)}<small>{eurPrice(h.avgPrice)}</small></>, hideSm: true },
    { key: 'value', label: 'Position', value: h => h.value, render: h => <>{eur(h.value)}<small>{num(h.shares)} ×</small></> },
    { key: 'price', label: t('Kurs'), value: h => (h.prevPrice ? h.price / h.prevPrice - 1 : 0), render: h => <>{eurPrice(h.price)}<small className={tone(h.price - h.prevPrice)}>{h.priced ? signedPct(h.prevPrice ? h.price / h.prevPrice - 1 : 0) : t('kein Kurs')}</small></>, hideSm: true },
    { key: 'gain', label: t('Kursgewinn'), value: h => h.unrealized, render: h => <><span className={tone(h.unrealized)}>{signed(h.unrealized)}</span><small className={tone(h.unrealized)}>{signedPct(h.cost ? h.unrealized / h.cost : 0)}</small></> },
    { key: 'div', label: t('Dividenden'), value: h => h.dividends, render: h => <>{h.dividends ? signed(h.dividends) : eur(0)}<small>{h.dividends && h.cost ? pct(h.dividends / h.cost) : ''}</small></>, hideSm: true },
    { key: 'twr', label: 'TTWROR', value: h => perf.get(h.isin)?.twr ?? 0, render: h => <Delta percent={perf.get(h.isin)?.twr ?? 0} />, hideSm: true },
    { key: 'alloc', label: t('Allokation'), value: h => h.value, render: h => <div className="bar-cell">{pct(total ? h.value / total : 0)}<span style={{ width: Math.max(2, (h.value / (open[0]?.value || 1)) * 48) }} /></div>, hideSm: true },
  ];
  const groups = useMemo(() => {
    const g = new Map<string, Holding[]>();
    for (const h of open) g.set(h.type, [...(g.get(h.type) ?? []), h]);
    return [...g].sort((x, y) => y[1].reduce((t, h) => t + h.value, 0) - x[1].reduce((t, h) => t + h.value, 0));
  }, [open]);
  const since = t('seit {date}', { date: day(m.days[a >= 0 ? a : Math.min(1, b)]) });
  const badge = s.range === 'Max' ? (st.invested ? (st.endValue - st.invested) / st.invested : 0) : st.twr;
  const cockpit = isCockpit();
  // Pictures of the tile row: the value curve, and gain and dividends in six equal parts of the range.
  const tiles = useMemo(() => {
    if (!cockpit) return null;
    const step = Math.max(1, Math.ceil((b - from + 1) / 64));
    const spark: number[] = [];
    for (let i = from; i <= b; i += step) spark.push(m.value[i]);
    if (spark.length && (b - from) % step) spark.push(m.value[b]);
    const edges = Array.from({ length: 7 }, (_, k) => a + Math.round(((b - a) * k) / 6));
    const parts = edges.slice(1).map((e, k) => (e > edges[k] ? rangeStats(m, edges[k], e) : null));
    const priced = open.filter(h => h.priced && h.prevPrice > 0);
    const dayGain = priced.reduce((t, h) => t + h.shares * (h.price - h.prevPrice), 0);
    return {
      spark, gains: parts.map(p => p?.gain ?? 0), divs: parts.map(p => p?.dividends ?? 0),
      up: open.filter(h => h.unrealized > 0).length,
      dayGain, dayPct: total - dayGain > 0 ? dayGain / (total - dayGain) : 0,
      dayUp: priced.filter(h => h.price > h.prevPrice).length, dayDown: priced.filter(h => h.price < h.prevPrice).length,
    };
  }, [cockpit, m, a, b, from, open, total]);
  const hour = new Date().getHours();
  const hello = (hour < 11 ? t('Guten Morgen') : hour < 18 ? t('Guten Tag') : t('Guten Abend')) + (s.raw.user?.name ? ', ' + s.raw.user.name.split(' ')[0] : '');

  return (
    <>
      <Top title={cockpit ? hello : 'Dashboard'} eyebrow={`${new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })} · ${open.length === 1 ? t('{n} Position', { n: open.length }) : t('{n} Positionen', { n: open.length })}`} sub={t('Dein Depot im Überblick: Wert, Rendite und was sich bewegt hat.')} />
      <div className="stack">
        {tiles ? (
          <div className="tiles">
            <Tile tint="blue" icon="wallet" label={t('Portfoliowert')} value={eur(total)} pill={arrow(badge) + signedPct(badge)} pillTone={tone(badge)} caption={since}><Spark data={tiles.spark} /></Tile>
            <Tile tint="green" icon="trend" label={t('Gewinn')} value={<span className={tone(st.gain)}>{signed(st.gain)}</span>} pill={arrow(st.twr) + signedPct(st.twr)} pillTone={tone(st.twr)} caption={t('TTWROR · IZF {irr}', { irr: pct(st.irr) })}><MiniBars data={tiles.gains} /></Tile>
            <Tile tint="orange" icon="coin" label={t('Dividenden')} value={eur(st.dividends)} caption={t('brutto · realisiert {v}', { v: signed(st.realized) })}><MiniBars data={tiles.divs} /></Tile>
            <Tile tint="amber" icon="list" label={t('Positionen')} value={open.length} caption={t('in {n} Assetklassen', { n: alloc.length })}>
              <div className="viz-chips">{alloc.slice(0, 6).map(x => <span key={x.key} title={TYPE_LABEL[x.key]}>{open.filter(h => h.type === x.key).length}</span>)}</div>
            </Tile>
            <Tile tint="purple" icon="check" label={t('Im Plus')} value={t('{a} von {b}', { a: tiles.up, b: open.length })} caption={t('nach Kursgewinn')}>
              <div className="viz-gauge">
                <svg viewBox="0 0 64 36"><path d="M6 32a26 26 0 0 1 52 0" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="6" strokeLinecap="round" /><path d="M6 32a26 26 0 0 1 52 0" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" pathLength={100} strokeDasharray={`${open.length ? (tiles.up / open.length) * 100 : 0} 100`} /></svg>
                <span><b className="num">{pct(open.length ? tiles.up / open.length : 0)}</b><small>{t('im Plus')}</small></span>
              </div>
            </Tile>
            <Tile tint="pink" icon="pulse" label={t('Heute')} value={<span className={tone(tiles.dayGain)}>{signed(tiles.dayGain)}</span>} pill={arrow(tiles.dayPct) + signedPct(tiles.dayPct)} pillTone={tone(tiles.dayPct)} caption={t('zum Vortag')}>
              <div className="viz-split">
                <div><span style={{ flexGrow: tiles.dayUp || 0.0001 }} className="up" /><span style={{ flexGrow: tiles.dayDown || 0.0001 }} className="down" /></div>
                <small>{t('{up} im Plus · {down} im Minus', { up: tiles.dayUp, down: tiles.dayDown })}</small>
              </div>
            </Tile>
          </div>
        ) : <Card>
          <div className="hero">
            <EChart option={donutOption(donut, eur0(total))} height={190} />
            <div className="hero-stats">
              <Stat big label={t('Portfoliowert')} value={eur(total)} sub={<><Delta percent={badge} /> <span className="muted">{since}</span></>} />
              <Stat label={t('Kursgewinn')} value={<span className={tone(st.priceGain)}>{signed(st.priceGain)}</span>} sub={t('Investiert {v}', { v: eur(st.invested) })} />
              <Stat label={t('IZF')} value={<span className={tone(st.irr)}>{pct(st.irr)}</span>} sub={`TTWROR ${signedPct(st.twr)}`} />
              <Stat label={t('Dividenden')} value={eur(st.dividends)} sub={t('Realisiert {v}', { v: signed(st.realized) })} />
              <Stat label={t('Positionen')} value={open.length} sub={t('{n} Assetklassen', { n: alloc.length })} />
            </div>
          </div>
        </Card>}

        <div className="grid cols-2">
          <Card title={<Tabs value={tab} onChange={setTab} options={(['Wertentwicklung', 'Drawdown', 'Dividenden'] as const).map(id => ({ id, label: t(id) }))} />}>
            {tab === 'Wertentwicklung' ? <LineChart title={t('Wertentwicklung')} days={days} series={valueSeries} kind="eur" height={320} measure={measureSpan} />
              : tab === 'Drawdown' ? <LineChart title="Drawdown" days={days} series={ddSeries} kind="pct" height={320} measure={measureSpan} />
              : <EChart option={divOpt} height={320} />}
            {tab === 'Wertentwicklung' && <Legend items={[{ name: t('Portfoliowert'), color: SERIES[0] }, { name: t('Investiert'), color: T.soft }]} />}
            {tab === 'Drawdown' && <Legend items={[{ name: t('Maximaler Drawdown'), color: T.bad, value: pct(st.maxDrawdown) }]} />}
          </Card>
          <Card title={t('Performance im Vergleich')} action={<><Tabs value={cmp} onChange={setCmp} options={(['TTWROR', 'Performance'] as const).map(id => ({ id, label: t(id) }))} /><div style={{ width: 220 }}><InstrumentSearch placeholder={t('Vergleichen mit …')} onPick={h => !s.benchmarks.includes(h.isin) && setBench([...s.benchmarks, h.isin])} /></div></>}>
            <LineChart key={cmp} title={simple ? t('Performance im Vergleich') : t('TTWROR im Vergleich')} days={days} series={perfSeries} kind="pct" height={320} />
            <div className="legend">
              <span><i style={{ background: SERIES[0] }} />Portfolio<b className={tone(simple ? st.simple : st.twr)}>{signedPct(simple ? st.simple : st.twr)}</b></span>
              {bench.map(x => {
                const last = x.data[x.data.length - 1];
                return <span key={x.isin}><i style={{ background: x.color }} />{x.name}<b>{x.ok && last != null ? signedPct(last) : t('lädt')}</b><button className="icon-btn" style={{ width: 18, height: 18 }} aria-label={t('{name} entfernen', { name: x.name })} onClick={() => setBench(s.benchmarks.filter(i => i !== x.isin))}>✕</button></span>;
              })}
            </div>
            {simple && <p className="notice" style={{ marginTop: 12 }}>{t('Gewinn im Verhältnis zum eingesetzten Kapital. Die Vergleichswerte bekommen dieselben Käufe und Verkäufe an denselben Tagen wie dein Portfolio.')}</p>}
          </Card>
        </div>

        <div className="grid cols-3">
          <Card title={t('Rendite')}>
            <div className="kv num">
              <span className="k">{since}</span><span /><span className="muted">in EUR</span>
              <span className="k">{t('Portfoliowert')}</span><span /><b>{eur(st.endValue)}</b>
              {a >= 0 && <><span className="k">{t('Wert am {date}', { date: day(m.days[a]) })}</span><span /><span>{eur(st.startValue)}</span></>}
              <span className="k">{t('Investiert')}</span><span /><span>{eur(st.invested)}</span>
              <span className="k">{t('IZF')}</span><span /><span className={tone(st.irr)}>{pct(st.irr)}</span>
              <span className="k">TTWROR</span><span /><span className={tone(st.twr)}>{signedPct(st.twr)}</span>
              <hr />
              <span className="k">{t('Kursgewinn')}</span><span className={'muted'}>{signedPct(a < 0 ? (st.invested ? st.priceGain / st.invested : 0) : st.startValue + st.buys ? st.priceGain / (st.startValue + st.buys) : 0)}</span><span className={tone(st.priceGain)}>{signed(st.priceGain)}</span>
              <span className="k">{t('Realisiert (brutto)')}</span><span /><span className={tone(st.realized)}>{signed(st.realized)}</span>
              <span className="k">{t('Dividenden (brutto)')}</span><span /><span className={tone(st.dividends)}>{signed(st.dividends)}</span>
              <span className="k">{t('Gewinn')}</span><span /><b className={tone(st.gain)}>{signed(st.gain)}</b>
              <hr />
              <span className="k">{t('Steuern')}</span><span /><span>{eur(st.taxes)}</span>
              <span className="k">{t('Gebühren')}</span><span /><span>{eur(st.fees)}</span>
              <span className="k">{t('Nettogewinn')}</span><span /><b className={tone(st.netGain)}>{signed(st.netGain)}</b>
              {st.interest > 0 && <><hr /><span className="k">{t('Zinsen (brutto)')}</span><span /><span>{signed(st.interest)}</span></>}
            </div>
          </Card>
          <Card title={t('Allokation')} action={<a className="chip" href="#/analyse">{t('Alle Analysen')}</a>}>
            <table>
              <thead><tr><th className="left">{t('Assetklasse')}</th><th>{t('Wert')}</th><th>{t('Anteil')}</th></tr></thead>
              <tbody>{alloc.map((x, i) => <tr key={x.key}><td className="left"><span className="tag"><i style={{ background: SERIES[i % 8] }} />{TYPE_LABEL[x.key]}</span></td><td className="num">{eur(x.value)}</td><td className="num">{pct(x.value / total)}</td></tr>)}</tbody>
            </table>
          </Card>
          <Card title={t('Top Mover')} action={<Tabs value={movers} onChange={setMovers} options={(['Gewinner', 'Verlierer'] as const).map(id => ({ id, label: t(id) }))} />}>
            {moverRows.length === 0 && <p className="empty">{movers === 'Gewinner' ? t('Keine Gewinner im Zeitraum') : t('Keine Verlierer im Zeitraum')}</p>}
            <table className="fit"><tbody>
              {moverRows.map(r => <tr key={r.h.isin} className="clickable" onClick={() => go('/h/' + r.h.isin)}>
                <td className="left"><div className="name-cell" style={{ minWidth: 0 }}><Avatar name={r.h.name} isin={r.h.isin} /><div><b>{r.h.name}</b><small>{eur(r.h.value)}</small></div></div></td>
                <td className="num"><Delta percent={r.twr} /><small className={tone(r.gain)}>{signed(r.gain)}</small></td>
              </tr>)}
            </tbody></table>
          </Card>
        </div>

        {groups.map(([type, list]) => (
          <Card key={type} icon="list" tint="orange" title={<>{TYPE_LABEL[type]} <span className="muted">{list.length} · {eur(list.reduce((t, h) => t + h.value, 0))}</span></>}>
            <DataTable rows={list} columns={columns} rowKey={h => h.isin} onRow={h => go('/h/' + h.isin)} initialSort="value" />
          </Card>
        ))}

        <div className="grid cols-2">
          <Card title={t('Letzte Aktivitäten')} action={<a className="chip" href="#/aktivitaeten">{t('Alle anzeigen')}</a>}>
            <table><tbody>
              {recent.map(x => <tr key={x.id}>
                <td className="left"><span className={'badge ' + (x.type === 'buy' ? 'buy' : x.type === 'sell' ? 'sell' : '')}>{ACT_LABEL[x.type]}</span></td>
                <td className="left">{(n => <><span className="hide-sm">{n}</span><span className="only-sm">{shortName(n)}</span></>)((x.isin && m.byIsin.get(x.isin)?.name) || x.name)}<small>{dayTime(x.date)}</small></td>
                <td className="num">{eur(x.amount)}{x.nShares ? <small>{num(x.nShares)} × {eurPrice(x.nPrice ?? 0)}</small> : null}</td>
              </tr>)}
            </tbody></table>
          </Card>
          <Card title={t('Verkaufte Positionen ({n})', { n: sold.length })} action={sold.length > 6 ? <button className="chip" onClick={() => setShowSold(v => !v)}>{showSold ? t('Weniger') : t('Alle anzeigen')}</button> : undefined}>
            <table className="fit">
              <thead><tr><th className="left">Name</th><th style={{ width: 120 }}>{t('Realisiert')}</th><th className="hide-sm">{t('Dividenden')}</th></tr></thead>
              <tbody>{(showSold ? sold : sold.slice(0, 6)).map(h => <tr key={h.isin} className="clickable" onClick={() => go('/h/' + h.isin)}>
                <td className="left"><b style={{ fontWeight: 500 }}>{h.name}</b><small>{t('{from} bis {to}', { from: day(h.firstDate), to: day(h.lastDate) })}</small></td>
                <td className={'num ' + tone(h.realized)}>{signed(h.realized)}</td><td className="num hide-sm">{eur(h.dividends)}</td>
              </tr>)}</tbody>
            </table>
          </Card>
        </div>
      </div>
    </>
  );
}
