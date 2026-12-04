import { useEffect, useMemo, useState } from 'react';
import type { FundHoldings } from '../../shared/types';
import { breakdown, buildModel, rangeStats, weightsOf, xray, type RangeStats } from '../../shared/calc';
import { api } from '../api';
import { rangeStartIndex, useStore } from '../store';
import { day, eur, eur0, flag, MONTHS, pct, SERIES, signed, signedPct, tone, TYPE_LABEL } from '../format';
import { Avatar, barOption, Card, DataTable, Delta, donutOption, EChart, Legend, LineChart, slices, Stat, Tabs } from '../ui';
import { Top } from '../main';
import ClassCompare from './ClassCompare';
import { WorldMap } from '../worldmap';
import Timelapse from './Timelapse';
import { XrayBurst } from '../xrayburst';
import { lang, locale, t, td } from '../i18n.ts';

type Dim = 'type' | 'holding' | 'region' | 'sector' | 'tag';
const DIMS: { id: Dim; label: string }[] = [{ id: 'type', label: t('Assetklasse') }, { id: 'holding', label: 'Position' }, { id: 'region', label: 'Region' }, { id: 'sector', label: t('Branche') }, { id: 'tag', label: 'Tag' }];

/** Diverging scale: red and green poles around a neutral gray. */
const heat = (v: number) => {
  const t = Math.max(-1, Math.min(1, v / 0.08));
  const mix = (a: number[], b: number[], k: number) => a.map((x, i) => Math.round(x + (b[i] - x) * k));
  const c = t >= 0 ? mix([58, 58, 56], [22, 130, 84], t) : mix([58, 58, 56], [190, 62, 62], -t);
  return `rgb(${c.join(',')})`;
};

type Tab = 'Allokation' | 'Vergleich' | 'X-Ray' | 'Zeitraffer' | 'Rendite' | 'Prognose' | 'Gebühren & Steuern';
const TAB_SLUG: Record<Tab, string> = { Allokation: 'allokation', Vergleich: 'vergleich', 'X-Ray': 'x-ray', Zeitraffer: 'zeitraffer', Rendite: 'rendite', Prognose: 'prognose', 'Gebühren & Steuern': 'kosten' };
const tabFromHash = (): Tab => { const slug = location.hash.split('/')[2]; return (Object.keys(TAB_SLUG) as Tab[]).find(k => TAB_SLUG[k] === slug) ?? 'Allokation'; };

export default function Analysis() {
  const s = useStore();
  const m = s.model;
  const [tab, setTabState] = useState<Tab>(tabFromHash);
  // The tab is part of the address. Replacing it keeps the scroll position and the history short.
  const setTab = (next: Tab) => { setTabState(next); history.replaceState(null, '', '#/analyse' + (next === 'Allokation' ? '' : '/' + TAB_SLUG[next])); };
  useEffect(() => {
    const on = () => setTabState(tabFromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const [dim, setDim] = useState<Dim>('type');
  const open = useMemo(() => m.holdings.filter(h => h.shares > 0), [m]);
  const total = open.reduce((t, h) => t + h.value, 0);

  const items = useMemo(() => {
    if (dim !== 'tag') return breakdown(open, dim);
    const out = new Map<string, number>();
    for (const h of open) {
      const tags = (s.meta.get(h.isin)?.tags ?? []).filter(t => s.tags.some(x => x.id === t));
      if (!tags.length) out.set('Ohne Tag', (out.get('Ohne Tag') ?? 0) + h.value);
      for (const t of tags) { const n = s.tags.find(x => x.id === t)!.name; out.set(n, (out.get(n) ?? 0) + h.value); }
    }
    return [...out].map(([key, value]) => ({ key, value })).sort((x, y) => y.value - x.value);
  }, [open, dim, s.meta, s.tags]);
  const regions = useMemo(() => breakdown(open, 'region'), [open]);
  const label = (k: string) => (dim === 'type' ? TYPE_LABEL[k] ?? k : dim === 'region' || dim === 'sector' ? td(k) : dim === 'tag' && k === 'Ohne Tag' ? t(k) : k);

  // Performance per group: each group is calculated like a portfolio of its own.
  // Regions and sectors split a fund by its weights, so its activities are booked proportionally.
  const perf = useMemo(() => {
    const ids = new Set(m.acts.map(a => a.id));
    const wanted = dim === 'region' || dim === 'sector' ? new Set(items.slice(0, 14).map(i => i.key)) : null;
    const buckets = new Map<string, typeof s.raw.activities>();
    const weights = new Map<string, [string, number][]>();
    for (const a of s.raw.activities) {
      if (!a.isin || !ids.has(a.id)) continue;
      const h = m.byIsin.get(a.isin);
      if (!h) continue;
      let w = weights.get(a.isin);
      if (!w) {
        const tagNames = (s.meta.get(a.isin)?.tags ?? []).map(t => s.tags.find(x => x.id === t)?.name).filter(Boolean) as string[];
        w = dim === 'type' ? [[h.type, 1]] : dim === 'holding' ? [[h.name, 1]] : dim === 'tag' ? (tagNames.length ? tagNames : ['Ohne Tag']).map(t => [t, 1] as [string, number]) : weightsOf(h, dim);
        weights.set(a.isin, w);
      }
      for (const [k, f] of w) {
        if (wanted && !wanted.has(k)) continue;
        (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(f === 1 ? a : { ...a, id: a.id + '|' + k, shares: a.shares * f, amount: a.amount * f, fee: a.fee * f, tax: a.tax * f });
      }
    }
    const out = new Map<string, { st: RangeStats; twr: Float64Array; index: Map<string, number>; base: number }>();
    for (const [k, list] of buckets) {
      const g = buildModel({ activities: list, instruments: s.raw.instruments, prices: s.prices, today: s.today });
      const a = rangeStartIndex(g, s.range);
      out.set(k, { st: rangeStats(g, a, g.days.length - 1), twr: g.twr, index: g.index, base: a >= 0 ? g.twr[a] : 1 });
    }
    return out;
  }, [dim, items, m, s.raw, s.prices, s.meta, s.tags, s.range, s.today]);
  const perfChart = useMemo(() => {
    const from = Math.max(s.rangeStart, 0);
    const days = m.days.slice(from);
    const keys = items.map(i => i.key).filter(k => perf.has(k)).slice(0, 8);
    return {
      keys, days,
      series: keys.map((k, i) => { const g = perf.get(k)!; return { name: label(k), color: SERIES[i], data: days.map(d => { const j = g.index.get(d); return j === undefined ? null : g.twr[j] / g.base - 1; }) }; }),
    };
  }, [perf, items, m, s.rangeStart, dim]);
  const sl = useMemo(() => slices(items, label), [items, dim]);
  // Colors follow the group's rank by value, not the current sort order.
  const colorOf = useMemo(() => new Map(items.map((x, i) => [x.key, i < (items.length > 8 ? 7 : 8) ? SERIES[i] : '#75746f'])), [items]);

  const months = useMemo(() => {
    const years = new Map<string, (number | null)[]>();
    let prev = 1, key = '';
    const ends: [string, number][] = [];
    for (let i = 0; i < m.days.length; i++) {
      const k = m.days[i].slice(0, 7);
      if (k !== key && key) ends.push([key, m.twr[i - 1]]);
      key = k;
    }
    if (key) ends.push([key, m.twr[m.days.length - 1]]);
    for (const [k, v] of ends) {
      const y = k.slice(0, 4);
      if (!years.has(y)) years.set(y, Array(13).fill(null));
      years.get(y)![+k.slice(5) - 1] = v / prev - 1;
      prev = v;
    }
    let last = 1;
    for (const [y, row] of years) {
      const end = [...ends].reverse().find(e => e[0].startsWith(y))![1];
      row[12] = end / last - 1;
      last = end;
    }
    return [...years].reverse();
  }, [m]);

  const costs = useMemo(() => {
    const y = new Map<string, { fees: number; taxes: number }>();
    for (let i = 0; i < m.days.length; i++) {
      if (!m.fees[i] && !m.taxes[i]) continue;
      const k = m.days[i].slice(0, 4);
      const e = y.get(k) ?? y.set(k, { fees: 0, taxes: 0 }).get(k)!;
      e.fees += m.fees[i]; e.taxes += m.taxes[i];
    }
    return [...y].sort();
  }, [m]);
  const feeTotal = costs.reduce((t, [, c]) => t + c.fees, 0), taxTotal = costs.reduce((t, [, c]) => t + c.taxes, 0);
  const volume = m.buys.reduce((t, v) => t + v, 0) + m.sells.reduce((t, v) => t + v, 0);
  const byHolding = useMemo(() => m.holdings.filter(h => h.fees || h.taxes).sort((x, y) => y.fees + y.taxes - x.fees - x.taxes), [m]);

  return (
    <>
      <Top title={t('Analyse')} range={tab === 'Allokation'} lead={<Tabs value={tab} onChange={setTab} options={(Object.keys(TAB_SLUG) as Tab[]).map(id => ({ id, label: t(id) }))} />} />
      {tab === 'Allokation' && (
        <div className="grid cols-73">
          <Card title={t('Verteilung')} action={<Tabs value={dim} onChange={setDim} options={DIMS} />}>
            <DataTable rows={items} rowKey={x => x.key} initialSort="value" columns={[
              { key: 'name', label: DIMS.find(d => d.id === dim)!.label, align: 'left', value: x => label(x.key), render: x => <span className="tag"><i style={{ background: colorOf.get(x.key) }} />{dim === 'region' ? flag(x.key) + ' ' : ''}{label(x.key)}</span> },
              { key: 'value', label: t('Wert'), value: x => x.value, render: x => eur(x.value) },
              { key: 'share', label: t('Anteil'), value: x => x.value, render: x => <div className="bar-cell">{pct(total ? x.value / total : 0)}<span style={{ width: Math.max(2, (x.value / (items[0]?.value || 1)) * 40) }} /></div> },
              { key: 'invested', label: t('Investiert'), hideSm: true, value: x => perf.get(x.key)?.st.invested ?? -Infinity, render: x => { const g = perf.get(x.key)?.st; return g ? eur(g.invested) : ''; } },
              { key: 'gain', label: t('Gewinn'), value: x => perf.get(x.key)?.st.gain ?? -Infinity, render: x => { const g = perf.get(x.key)?.st; return g ? <span className={tone(g.gain)}>{signed(g.gain)}</span> : ''; } },
              { key: 'twr', label: 'TTWROR', value: x => perf.get(x.key)?.st.twr ?? -Infinity, render: x => { const g = perf.get(x.key)?.st; return g ? <Delta percent={g.twr} /> : ''; } },
              { key: 'irr', label: t('IZF'), hideSm: true, value: x => { const v = perf.get(x.key)?.st.irr; return Number.isFinite(v) ? v! : -Infinity; }, render: x => { const g = perf.get(x.key)?.st; return g ? <span className={tone(g.irr)}>{pct(g.irr)}</span> : ''; } },
            ]} />
            <p className="notice" style={{ marginTop: 12 }}>{t('Gewinn, TTWROR und IZF gelten für den gewählten Zeitraum und enthalten Dividenden sowie bereits verkaufte Positionen der Gruppe.')}{dim === 'region' || dim === 'sector' ? ' ' + t('ETFs und Fonds zählen anteilig mit ihren heutigen Gewichten, auch für die Vergangenheit. Berechnet werden die 14 größten Gruppen.') : ''}</p>
            {dim === 'tag' && s.tags.length === 0 && <p className="notice" style={{ marginTop: 12 }}>{t('Noch keine Tags angelegt. Tags erstellst du unter „Portfolios & Ansichten“ und vergibst sie auf der Seite einer Position.')}</p>}
          </Card>
          <Card title={lang === 'de' ? 'Anteile' : 'Weights'}>
            <EChart option={donutOption(sl)} height={300} />
            <Legend items={sl.map(x => ({ name: x.name, color: x.color, value: pct(total ? x.value / total : 0) }))} />
          </Card>
          <Card title={t('Weltkarte')} className="span-all">
            <WorldMap items={regions} total={total} />
          </Card>
          {perfChart && perfChart.keys.length > 0 && (
            <Card title={t('Performance nach {dim}', { dim: DIMS.find(d => d.id === dim)!.label })} className="span-all">
              <LineChart title={t('Performance nach {dim}', { dim: DIMS.find(d => d.id === dim)!.label })} days={perfChart.days} series={perfChart.series} kind="pct" height={320} />
              <Legend items={perfChart.keys.map((k, i) => ({ name: label(k), color: SERIES[i], value: signedPct(perf!.get(k)!.st.twr) }))} />
            </Card>
          )}
        </div>
      )}
      {tab === 'Vergleich' && <ClassCompare />}
      {tab === 'X-Ray' && <XrayView />}
      {tab === 'Zeitraffer' && <Timelapse />}
      {tab === 'Prognose' && <ForecastView />}
      {tab === 'Rendite' && (
        <div className="stack">
          <Card title={t('Monatsrenditen (TTWROR)')}>
            <div className="table-wrap">
              <table className="heat">
                <thead><tr><th>{t('Jahr')}</th>{MONTHS.map(x => <th key={x}>{x}</th>)}<th>{t('Jahr')}</th></tr></thead>
                <tbody>{months.map(([y, row]) => <tr key={y}><td>{y}</td>{row.map((v, i) => v == null ? <td key={i} /> : <td key={i} className="cell" style={{ background: heat(i === 12 ? v / 3 : v) }} title={signedPct(v)}>{(v * 100).toFixed(1).replace('.', lang === 'de' ? ',' : '.')}</td>)}</tr>)}</tbody>
              </table>
            </div>
            <Legend items={[{ name: t('Verlust'), color: heat(-1) }, { name: t('unverändert'), color: heat(0) }, { name: t('Gewinn'), color: heat(1) }]} />
          </Card>
          <Card title={t('Jahresrenditen')}>
            <EChart option={barOption([...months].reverse().map(x => x[0]), [{ name: 'TTWROR', data: [...months].reverse().map(x => Math.round((x[1][12] ?? 0) * 10000) / 100), color: SERIES[0] }], { fmt: v => signedPct(v / 100) })} height={260} />
          </Card>
        </div>
      )}
      {tab === 'Gebühren & Steuern' && (
        <div className="stack">
          <Card>
            <div className="hero-stats">
              <Stat label={t('Gebühren gesamt')} value={eur(feeTotal)} sub={volume ? t('{p} des Handelsvolumens', { p: pct(feeTotal / volume) }) : undefined} />
              <Stat label={t('Steuern gesamt')} value={eur(taxTotal)} sub={t('Erstattungen bereits abgezogen')} />
              <Stat label={t('Handelsvolumen')} value={eur(volume)} />
            </div>
          </Card>
          <div className="grid cols-2">
            <Card title={t('Pro Jahr')}>
              <EChart option={barOption(costs.map(c => c[0]), [{ name: t('Gebühren'), data: costs.map(c => Math.round(c[1].fees * 100) / 100), color: SERIES[0] }, { name: t('Steuern'), data: costs.map(c => Math.round(c[1].taxes * 100) / 100), color: SERIES[1] }])} height={280} />
              <Legend items={[{ name: t('Gebühren'), color: SERIES[0] }, { name: t('Steuern'), color: SERIES[1] }]} />
            </Card>
            <Card title={t('Pro Position')}>
              <DataTable rows={byHolding.slice(0, 40)} rowKey={h => h.isin} initialSort="fees" columns={[
                { key: 'name', label: 'Name', align: 'left', value: h => h.name },
                { key: 'fees', label: t('Gebühren'), value: h => h.fees, render: h => eur(h.fees) },
                { key: 'taxes', label: t('Steuern'), value: h => h.taxes, render: h => eur(h.taxes) },
              ]} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

function Dist({ title, items, total, flags }: { title: string; items: { key: string; value: number }[]; total: number; flags?: boolean }) {
  const [all, setAll] = useState(false);
  const sl = slices(items, td);
  return (
    <Card title={title} action={items.length > 8 ? <button className="chip" onClick={() => setAll(v => !v)}>{all ? t('Weniger') : t('Alle {n}', { n: items.length })}</button> : undefined}>
      <EChart option={donutOption(sl)} height={180} />
      <div style={{ marginTop: 8 }}>
        <DataTable rows={all ? items : items.slice(0, 8)} rowKey={x => x.key} initialSort="value" columns={[
          { key: 'name', label: title, align: 'left', value: x => td(x.key), render: x => { const i = items.indexOf(x); return <span className="tag"><i style={{ background: i < (items.length > 8 ? 7 : 8) ? SERIES[i] : '#75746f' }} />{flags ? flag(x.key) + ' ' : ''}{td(x.key)}</span>; } },
          { key: 'value', label: t('Wert'), value: x => x.value, render: x => eur(x.value) },
          { key: 'share', label: t('Anteil'), value: x => x.value, render: x => pct(total ? x.value / total : 0) },
        ]} />
      </div>
    </Card>
  );
}

function XrayView() {
  const s = useStore();
  const [full, setFull] = useState<FundHoldings>({});
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(40);
  const [openKey, setOpenKey] = useState<string>();
  useEffect(() => { api<FundHoldings>('/holdings').then(setFull).catch(() => {}); }, []);
  const x = useMemo(() => xray(s.model.holdings.filter(h => h.shares > 0), full), [s.model, full]);
  const funds = useMemo(() => s.model.holdings.filter(h => h.shares > 0 && (h.type === 'etf' || h.type === 'fund') && h.value > 0).sort((a, b) => b.value - a.value).map(h => ({ name: h.name, isin: h.isin, value: h.value })), [s.model]);
  const needle = q.trim().toLowerCase();
  const nameOf = (p: { name: string; rest?: boolean }) => (p.rest ? td(p.name) : p.name);
  const [sort, setSort] = useState<{ key: 'name' | 'direct' | 'via' | 'total'; dir: 1 | -1 }>({ key: 'total', dir: -1 });
  const rows = useMemo(() => {
    const val = (p: (typeof x.positions)[number]) => (sort.key === 'direct' ? p.direct : sort.key === 'via' ? p.total - p.direct : p.total);
    return x.positions.filter(p => !needle || nameOf(p).toLowerCase().includes(needle) || p.key.toLowerCase().includes(needle))
      .sort((a, b) => (sort.key === 'name' ? nameOf(a).localeCompare(nameOf(b), locale) : val(a) - val(b)) * sort.dir);
  }, [x, needle, sort]);
  const head = (key: typeof sort.key, text: string, left = false) => (
    <th className={left ? 'left' : ''} aria-sort={sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
      <button onClick={() => { setSort(c => ({ key, dir: c.key === key ? (-c.dir as 1 | -1) : left ? 1 : -1 })); setShown(40); }}>{text}{sort.key === key ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}</button>
    </th>
  );
  const named = x.positions.filter(p => !p.rest);
  const overlap = named.filter(p => p.direct > 0 && p.via.length > 0).length;
  const top10 = named.slice(0, 10).reduce((t, p) => t + p.total, 0);
  const oldest = Object.values(full).reduce((m, f) => Math.min(m, f.at), Infinity);
  return (
    <div className="stack">
      {funds.length > 0 && <XrayBurst xray={x} funds={funds} />}
      <Card>
        <div className="hero-stats">
          <Stat label={t('Einzeltitel im Portfolio')} value={named.length.toLocaleString(locale)} sub={t('{n} davon hältst du auch direkt', { n: overlap })} />
          <Stat label={t('Größte 10 Titel')} value={pct(x.total ? top10 / x.total : 0)} sub={t('Klumpenrisiko')} />
          <Stat label={t('Über Fonds gehalten')} value={eur(x.fundValue)} sub={t('{p} davon Einzeltiteln zugeordnet', { p: pct(x.fundValue ? x.namedValue / x.fundValue : 0) })} />
          <Stat label={t('Fonds mit vollständiger Liste')} value={t('{a} von {b}', { a: x.complete.length, b: x.complete.length + x.partial.length })} sub={Number.isFinite(oldest) ? t('Stand ab {date}', { date: day(new Date(oldest).toISOString()) }) : undefined} />
        </div>
        {x.partial.length > 0 && <p className="notice" style={{ marginTop: 14 }}>{t('Nur mit den zehn größten Titeln durchleuchtet: {funds}. Der Rest dieser Fonds steht als „Übrige Titel“ in der Liste.', { funds: x.partial.join(', ') })}</p>}
      </Card>
      <Card title={t('Einzeltitel ({n})', { n: rows.length })} action={<input placeholder={t('Titel oder ISIN suchen')} value={q} onChange={e => { setQ(e.target.value); setShown(40); }} style={{ width: 220 }} />}>
        <div className="table-wrap">
          <table className="xray-table">
            {/* Fixed widths, so opening a row does not move the columns. */}
            <colgroup><col /><col className="amount" /><col className="amount" /><col className="amount" /><col className="share" /></colgroup>
            <thead><tr>{head('name', t('Titel'), true)}{head('direct', t('Direkt'))}{head('via', t('Über Fonds'))}{head('total', t('Gesamt'))}{head('total', t('Anteil'))}</tr></thead>
            <tbody>
              {rows.slice(0, shown).map(p => {
                const viaSum = p.total - p.direct;
                return [
                  <tr key={p.key} className={p.via.length ? 'clickable' : ''} onClick={() => p.via.length && setOpenKey(k => (k === p.key ? undefined : p.key))}>
                    <td className="left"><div className="name-cell"><Avatar name={p.name} isin={p.rest || p.key.startsWith('NAME-') ? '' : p.key} /><div><b style={{ fontWeight: p.direct ? 600 : 450 }}>{nameOf(p)}</b><small>{p.rest ? t('nicht aufgeschlüsselt') : p.key.startsWith('NAME-') ? '' : p.key.replace('CRYPTO-', '')}{p.via.length > 0 && !p.rest ? ' · ' + (p.via.length === 1 ? t('in 1 Fonds') : t('in {n} Fonds', { n: p.via.length })) : ''}</small></div></div></td>
                    <td className="num">{p.direct ? eur(p.direct) : <span className="muted">·</span>}</td>
                    <td className="num">{viaSum > 0.004 ? eur(viaSum) : <span className="muted">·</span>}</td>
                    <td className="num"><b>{eur(p.total)}</b></td>
                    <td className="num"><div className="bar-cell">{pct(x.total ? p.total / x.total : 0)}<span style={{ width: Math.max(2, (p.total / (x.positions[0]?.total || 1)) * 64) }} /></div></td>
                  </tr>,
                  openKey === p.key && [...p.via].sort((a, b) => b.value - a.value).map(v => <tr key={p.key + v.fund}><td className="left muted via" style={{ paddingLeft: 18 }}>{t('über {fund}', { fund: v.fund })}</td><td /><td className="num muted">{eur(v.value)}</td><td /><td className="num muted">{t('{p} des Titels', { p: pct(p.total ? v.value / p.total : 0) })}</td></tr>),
                ];
              })}
            </tbody>
          </table>
        </div>
        {rows.length > shown && <div style={{ textAlign: 'center', marginTop: 12 }}><button className="btn" onClick={() => setShown(n => n + 200)}>{t('Weitere anzeigen ({n})', { n: rows.length - shown })}</button></div>}
      </Card>
      <div className="grid cols-3">
        <Dist title={t('Länder')} items={x.countries} total={x.total} flags />
        <Dist title={t('Branchen')} items={x.sectors} total={x.total} />
        <Dist title={t('Währungen')} items={x.currencies} total={x.total} />
      </div>
    </div>
  );
}

function ForecastView() {
  const s = useStore();
  const m = s.model, n = m.days.length;
  const value = m.value[n - 1] ?? 0;
  // Default savings rate: what went into the portfolio per month over the last year.
  const lastYear = useMemo(() => { let t = 0; for (let i = Math.max(0, n - 365); i < n; i++) t += m.buys[i] - m.sells[i]; return Math.max(0, Math.round(t / 12 / 10) * 10); }, [m, n]);
  const [rate, setRate] = useState(String(s.settings.savingsRate ?? lastYear));
  const [ret, setRet] = useState(String(s.settings.expectedReturn ?? 6));
  const [years, setYears] = useState<'10' | '20' | '30'>('20');
  const save = () => s.saveDoc('settings', 'main', { ...s.settings, savingsRate: +rate || 0, expectedReturn: +ret || 0 });
  const S = Math.max(0, parseFloat(rate.replace(',', '.')) || 0), r = Math.max(0, parseFloat(ret.replace(',', '.')) || 0) / 100, N = +years;
  const data = useMemo(() => {
    const start = new Date(s.today + 'T00:00:00Z');
    start.setUTCDate(1);
    const days: string[] = [];
    const run = (p: number) => { let v = value; const out = [Math.round(v)]; for (let i = 1; i <= N * 12; i++) { v = v * (1 + p / 12) + S; out.push(Math.round(v)); } return out; };
    for (let i = 0; i <= N * 12; i++) { const d = new Date(start); d.setUTCMonth(d.getUTCMonth() + i); days.push(d.toISOString().slice(0, 10)); }
    const low = Math.max(0, r - 0.03), high = r + 0.03;
    return { days, low, high, paid: days.map((_, i) => Math.round(value + S * i)), a: run(low), b: run(r), c: run(high) };
  }, [value, S, r, N, s.today]);
  const series = useMemo(() => [
    { name: t('Optimistisch ({p})', { p: pct(data.high) }), data: data.c, color: SERIES[2] },
    { name: t('Erwartet ({p})', { p: pct(r) }), data: data.b, color: SERIES[0] },
    { name: t('Vorsichtig ({p})', { p: pct(data.low) }), data: data.a, color: SERIES[1] },
    { name: t('Heutiger Wert plus Einzahlungen'), data: data.paid, color: '#8b8a83', dashed: true },
  ], [data, r]);
  const marks = [1, 5, 10, 15, 20, 25, 30].filter(y => y <= N);
  const yieldNow = useMemo(() => { let d = 0; for (let i = Math.max(0, n - 365); i < n; i++) d += m.dividends[i]; return value ? d / value : 0; }, [m, n, value]);
  return (
    <div className="stack">
      <Card title={t('Annahmen')} action={<Tabs value={years} onChange={setYears} options={[{ id: '10', label: t('10 Jahre') }, { id: '20', label: t('20 Jahre') }, { id: '30', label: t('30 Jahre') }]} />}>
        <div className="form" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', alignItems: 'end' }}>
          <label>{t('Sparrate pro Monat in Euro')}<input inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} /></label>
          <label>{t('Erwartete Rendite pro Jahr in Prozent')}<input inputMode="decimal" value={ret} onChange={e => setRet(e.target.value)} /></label>
          <button className="btn" onClick={save}>{t('Annahmen merken')}</button>
        </div>
        <p className="notice" style={{ marginTop: 12 }}>{t('Vorbelegt ist deine durchschnittliche Netto-Einzahlung der letzten zwölf Monate ({avg} pro Monat). Dein Depot hat bisher {irr} pro Jahr gebracht (IZF). Gerechnet wird ohne Inflation, Steuern und Kosten, mit gleichbleibender Rendite. Die Spanne zeigt drei Prozentpunkte mehr und weniger.', { avg: eur(lastYear), irr: pct(rangeStatsAll(m)) })}</p>
      </Card>
      <Card title={t('Vermögen in {n} Jahren', { n: N })}>
        <div className="hero-stats" style={{ marginBottom: 14 }}>
          <Stat big label={t('Erwartet im Jahr {year}', { year: +s.today.slice(0, 4) + N })} value={eur0(data.b[data.b.length - 1])} sub={t('davon eingezahlt {v}', { v: eur0(data.paid[data.paid.length - 1]) })} />
          <Stat label={t('Vorsichtig')} value={eur0(data.a[data.a.length - 1])} />
          <Stat label={t('Optimistisch')} value={eur0(data.c[data.c.length - 1])} />
          <Stat label={t('Dividenden pro Jahr dann')} value={eur(data.b[data.b.length - 1] * yieldNow)} sub={t('bei heutiger Rendite von {p}', { p: pct(yieldNow) })} />
        </div>
        <LineChart title={t('Vermögensprognose')} days={data.days} series={series} kind="eur" height={340} />
        <Legend items={series.map(x => ({ name: x.name, color: x.color }))} />
      </Card>
      <Card title={t('Meilensteine')}>
        <div className="table-wrap">
          <table>
            <thead><tr><th className="left">In</th><th>{t('Vorsichtig')}</th><th>{t('Erwartet')}</th><th>{t('Optimistisch')}</th><th className="hide-sm">{t('Eingezahlt')}</th><th className="hide-sm">{t('Dividenden pro Monat')}</th></tr></thead>
            <tbody>{marks.map(y => <tr key={y}><td className="left">{y === 1 ? t('{n} Jahr', { n: y }) : t('{n} Jahren', { n: y })}</td><td className="num">{eur0(data.a[y * 12])}</td><td className="num"><b>{eur0(data.b[y * 12])}</b></td><td className="num">{eur0(data.c[y * 12])}</td><td className="num hide-sm">{eur0(data.paid[y * 12])}</td><td className="num hide-sm">{eur((data.b[y * 12] * yieldNow) / 12)}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

const rangeStatsAll = (m: ReturnType<typeof useStore>['model']) => rangeStats(m, -1, m.days.length - 1).irr;
