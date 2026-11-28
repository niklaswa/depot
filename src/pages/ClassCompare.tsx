import { useMemo, useState } from 'react';
import { alignPrices, buildModel, rangeStats, type Holding } from '../../shared/calc';
import { useStore } from '../store';
import { day, eur, eur0, pct, SERIES, signed, signedPct, tone, TYPE_LABEL, TYPE_ONE } from '../format';
import { Avatar, Card, DataTable, go, Legend, LineChart, Stat, Tabs, type Measure } from '../ui';

const result = (h: Holding) => h.realized + h.unrealized + h.dividends;
const stake = (h: Holding) => h.acts.reduce((t, a) => t + (a.type === 'buy' || a.type === 'transfer_in' ? a.amount : 0), 0);
/** Days from the first purchase to the last sale, or to today while the position is open. */
const heldDays = (h: Holding, today: string) => Math.max(1, Math.round((Date.parse(h.shares > 0 ? today : h.lastDate) - Date.parse(h.firstDate)) / 864e5) + 1);
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
const side = (name: string) => (/\b(short|put)\b/i.test(name) ? 'Short' : /\b(long|call|turboc|minil)\b/i.test(name) ? 'Long' : 'Sonstige');

/** All-time comparison of the asset classes, closed positions included: answers whether a class was worth it. */
export default function ClassCompare() {
  const s = useStore();
  const m = s.model;
  const bench = s.benchmarks.find(i => s.prices[i]?.length) ?? '';
  const benchName = s.instruments.get(bench)?.name ?? '';

  const classes = useMemo(() => {
    const ids = new Set(m.acts.map(a => a.id));
    const types = [...new Set(m.holdings.map(h => h.type))];
    return types.map(type => {
      const hs = m.holdings.filter(h => h.type === type);
      const isins = new Set(hs.map(h => h.isin));
      const g = buildModel({ activities: s.raw.activities.filter(a => a.isin && isins.has(a.isin) && ids.has(a.id)), instruments: s.raw.instruments, prices: s.prices, today: s.today });
      const n = g.days.length;
      const st = rangeStats(g, -1, n - 1);
      // Running result in euros: what the class is worth plus everything it paid out, minus everything paid in.
      const cum = new Float64Array(n);
      let flow = 0, capital = 0, active = 0;
      for (let i = 0; i < n; i++) {
        flow += g.sells[i] + g.dividends[i] - g.buys[i];
        cum[i] = g.value[i] + flow;
        if (g.invested[i] > 1) { capital += g.invested[i]; active++; }
      }
      // The same payments put into the benchmark instead.
      let same: number | null = null;
      if (bench) {
        const px = alignPrices(g.days, g.index, s.prices[bench]);
        let units = 0, ok = true;
        for (let i = 0; i < n; i++) {
          const f = g.buys[i] - g.sells[i] - g.dividends[i];
          if (!f) continue;
          if (!(px[i] > 0)) { ok = false; break; }
          units += f / px[i];
        }
        if (ok && n) same = units * px[n - 1] - (g.buys.reduce((t, v) => t + v, 0) - g.sells.reduce((t, v) => t + v, 0) - g.dividends.reduce((t, v) => t + v, 0));
      }
      // A day on which everything the class held became worthless pins the chained index at -100 % for good.
      let wiped = '';
      for (let i = 1; i < n && !wiped; i++) if (g.twr[i - 1] > 1e-6 && g.twr[i] <= 1e-6) wiped = g.days[i];
      const closed = hs.filter(h => h.shares === 0);
      const years = new Map<string, number>();
      for (let i = 0; i < n; i++) {
        const y = g.days[i].slice(0, 4);
        years.set(y, (years.get(y) ?? 0) + cum[i] - (i ? cum[i - 1] : 0));
      }
      return {
        type, hs, g, st, cum, same, years, wiped,
        count: hs.length, closed: closed.length, wins: closed.filter(h => result(h) > 0).length,
        hold: median(closed.map(h => heldDays(h, s.today))), capital: active ? capital / active : 0, active,
        net: st.gain - st.fees,
      };
    }).sort((x, y) => y.st.buys - x.st.buys);
  }, [m, s.raw, s.prices, s.today, bench]);

  const color = useMemo(() => new Map(classes.map((c, i) => [c.type, SERIES[i % 8]])), [classes]);
  const chart = useMemo(() => {
    const first = Math.min(...classes.map(c => m.index.get(c.g.days[0]) ?? Infinity));
    const days = m.days.slice(Number.isFinite(first) ? first : 0);
    const line = (pick: (c: typeof classes[number], j: number) => number) => classes.map(c => ({ name: TYPE_LABEL[c.type] ?? c.type, color: color.get(c.type)!, data: days.map(d => { const j = c.g.index.get(d); return j === undefined ? null : pick(c, j); }) }));
    return { days, series: line((c, j) => c.cum[j]), twr: line((c, j) => c.g.twr[j] - 1) };
  }, [classes, m, color]);
  const [mode, setMode] = useState<'Gewinn' | 'TTWROR'>('Gewinn');
  const measure = (from: number, to: number): Measure[] => chart.series.flatMap(sr => {
    const a = sr.data[from] ?? 0, b = sr.data[to];
    if (b == null) return [];
    return [{ label: sr.name, value: signed(b - a), tone: tone(b - a) }];
  });

  const [pick, setPick] = useState<string>('');
  const cur = classes.find(c => c.type === pick) ?? classes.find(c => c.type === 'derivative') ?? classes[0];
  const yearKeys = useMemo(() => [...new Set(classes.flatMap(c => [...c.years.keys()]))].sort().reverse(), [classes]);
  if (!cur) return <Card><p className="empty">Noch keine Positionen</p></Card>;

  const lev = classes.find(c => c.type === 'derivative');
  const rest = classes.filter(c => c.type !== 'derivative');
  const restGain = rest.reduce((t, c) => t + c.net, 0), restBuys = rest.reduce((t, c) => t + c.st.buys, 0);
  const sides = cur.type === 'derivative' ? ['Long', 'Short', 'Sonstige'].map(k => { const l = cur.hs.filter(h => side(h.name) === k); return { k, n: l.length, wins: l.filter(h => result(h) > 0).length, gain: l.reduce((t, h) => t + result(h), 0) }; }).filter(x => x.n) : [];

  return (
    <div className="stack">
      {lev && (
        <Card title="Lohnt sich Hebeln?">
          <div className="hero-stats">
            <Stat big label="Ergebnis mit Derivaten" value={<span className={tone(lev.net)}>{signed(lev.net)}</span>} sub={`nach ${eur(lev.st.fees)} Gebühren, vor Steuern`} />
            <Stat label="Positionen" value={lev.count} sub={`${lev.closed} abgeschlossen, ${lev.closed ? pct(lev.wins / lev.closed) : '–'} im Plus`} />
            <Stat label="Je eingesetztem Euro" value={<span className={tone(lev.net)}>{signedPct(lev.st.buys ? lev.net / lev.st.buys : 0)}</span>} sub={`Einsatz gesamt ${eur(lev.st.buys)}`} />
            <Stat label="Alles andere" value={<span className={tone(restGain)}>{signedPct(restBuys ? restGain / restBuys : 0)}</span>} sub={`${signed(restGain)} auf ${eur(restBuys)}`} />
            <Stat label="IZF" value={Number.isFinite(lev.st.irr) ? <span className={tone(lev.st.irr)}>{pct(lev.st.irr)}</span> : '–'} sub={`pro Jahr aufs gebundene Kapital, Ø ${eur(lev.capital)}`} />
            {lev.same != null && <Stat label="Gleiche Zahlungen im Index" value={<span className={tone(lev.same)}>{signed(lev.same)}</span>} sub={benchName} />}
          </div>
          <p className="notice" style={{ marginTop: 14 }}>
            {lev.net >= 0 ? 'Unterm Strich im Plus.' : 'Unterm Strich im Minus.'} Gezählt sind alle Derivate seit {day(lev.g.days[0])}, auch die längst verkauften.
            {lev.same != null ? ` Hättest du dieselben Beträge an denselben Tagen in den Vergleichsindex gesteckt und wieder entnommen, stünden dort ${signed(lev.same)} statt ${signed(lev.st.gain)}.` : ''}
            {' '}Im Schnitt lagen {eur(lev.capital)} in Derivaten, an {lev.active} Tagen; die Hälfte der Positionen lief höchstens {Math.round(lev.hold) === 1 ? 'einen Tag' : Math.round(lev.hold) + ' Tage'}.
          </p>
        </Card>
      )}

      <Card title="Assetklassen im Vergleich">
        <DataTable rows={classes} rowKey={c => c.type} initialSort="gain" columns={[
          { key: 'name', label: 'Assetklasse', align: 'left', value: c => TYPE_LABEL[c.type] ?? c.type, render: c => <span className="tag"><i style={{ background: color.get(c.type) }} />{TYPE_LABEL[c.type] ?? c.type}</span> },
          { key: 'count', label: 'Positionen', hideSm: true, value: c => c.count, render: c => <>{c.count}<small>{c.closed ? `${c.wins} von ${c.closed} im Plus` : 'alle offen'}</small></> },
          { key: 'buys', label: 'Einsatz', hideSm: true, value: c => c.st.buys, render: c => <>{eur(c.st.buys)}<small>Ø {eur0(c.capital)} gebunden</small></> },
          { key: 'gain', label: 'Gewinn', value: c => c.net, render: c => <><span className={tone(c.net)}>{signed(c.net)}</span><small>{eur0(c.st.fees)} Gebühren</small></> },
          { key: 'simple', label: 'Je Euro', hideSm: true, value: c => (c.st.buys ? c.net / c.st.buys : 0), render: c => <span className={tone(c.net)}>{signedPct(c.st.buys ? c.net / c.st.buys : 0)}</span> },
          { key: 'irr', label: 'IZF', value: c => (Number.isFinite(c.st.irr) ? c.st.irr : -Infinity), render: c => (Number.isFinite(c.st.irr) ? <span className={tone(c.st.irr)}>{pct(c.st.irr)}</span> : '–') },
          ...(bench ? [{ key: 'same', label: 'Im Index', hideSm: true, hideMd: true, value: (c: typeof classes[number]) => c.same ?? -Infinity, render: (c: typeof classes[number]) => (c.same == null ? '–' : <span className={tone(c.same)}>{signed(c.same)}</span>) }] : []),
        ]} />
        <p className="notice" style={{ marginTop: 12 }}>
          Alle Zahlen gelten seit dem ersten Kauf und enthalten verkaufte Positionen und Dividenden. Gewinn ist nach Gebühren und vor Steuern. „Je Euro“ teilt den Gewinn durch alles, was je in die Klasse geflossen ist; der IZF berücksichtigt zusätzlich, wie lange das Geld gebunden war.
          {bench ? ` „Im Index“ zeigt, was dieselben Ein- und Auszahlungen im ${benchName} gebracht hätten.` : ''}
        </p>
      </Card>

      <Card title={mode === 'Gewinn' ? 'Gewinn im Zeitverlauf' : 'TTWROR im Zeitverlauf'} action={<Tabs value={mode} onChange={setMode} options={['Gewinn', 'TTWROR'] as const} />}>
        {mode === 'Gewinn'
          ? <LineChart key="gain" title="Gewinn im Zeitverlauf" days={chart.days} series={chart.series} kind="eur" height={320} measure={measure} />
          : <LineChart key="twr" title="TTWROR im Zeitverlauf" days={chart.days} series={chart.twr} kind="pct" height={320} />}
        <Legend items={classes.map(c => ({ name: TYPE_LABEL[c.type] ?? c.type, color: color.get(c.type)!, value: mode === 'Gewinn' ? signed(c.st.gain) : signedPct(c.st.twr) }))} />
        {mode === 'TTWROR' && <p className="notice" style={{ marginTop: 12 }}>Der TTWROR verkettet die Tagesrenditen und blendet aus, wie viel Geld jeweils investiert war. Tage ohne Bestand zählen nicht mit.{classes.filter(c => c.wiped).map(c => ` ${TYPE_LABEL[c.type] ?? c.type} stehen seit ${day(c.wiped)} bei -100 %: An dem Tag wurde der gesamte Bestand der Klasse wertlos, davon erholt sich ein verketteter Index nicht mehr, egal wie klein der Betrag war. Für diese Klasse sagen Gewinn und IZF mehr.`)}</p>}
      </Card>

      <Card title="Gewinn pro Jahr">
        <div className="table-wrap">
          <table>
            <thead><tr><th className="left">Jahr</th>{classes.map(c => <th key={c.type}><span className="hide-sm">{TYPE_LABEL[c.type] ?? c.type}</span><span className="only-sm">{TYPE_ONE[c.type] ?? c.type}</span></th>)}</tr></thead>
            <tbody>{yearKeys.map(y => <tr key={y}><td className="left">{y}</td>{classes.map(c => { const v = c.years.get(y); return <td key={c.type} className={'num ' + (v ? tone(v) : 'muted')}>{v === undefined || Math.abs(v) < 0.5 ? '' : (v > 0 ? '+' : '') + eur0(v)}</td>; })}</tr>)}</tbody>
          </table>
        </div>
      </Card>

      <Card title={`Alle Positionen: ${TYPE_LABEL[cur.type] ?? cur.type}`} action={<Tabs value={cur.type} onChange={setPick} options={classes.map(c => ({ id: c.type, label: TYPE_LABEL[c.type] ?? c.type }))} />}>
        {sides.length > 1 && (
          <div className="hero-stats" style={{ marginBottom: 14 }}>
            {sides.map(x => <Stat key={x.k} label={x.k} value={<span className={tone(x.gain)}>{signed(x.gain)}</span>} sub={`${x.n} Positionen, ${pct(x.wins / x.n)} im Plus`} />)}
          </div>
        )}
        <DataTable rows={cur.hs} rowKey={h => h.isin} onRow={h => go('/h/' + h.isin)} initialSort="result" columns={[
          { key: 'name', label: 'Name', align: 'left', value: h => h.name, render: h => <div className="name-cell"><Avatar name={h.name} isin={h.isin} /><div><b title={h.name}>{h.name}</b><small>{day(h.firstDate)}{h.shares > 0 ? ', offen' : ' bis ' + day(h.lastDate)}</small></div></div> },
          { key: 'days', label: 'Haltedauer', hideSm: true, value: h => heldDays(h, s.today), render: h => heldDays(h, s.today) + ' T.' },
          { key: 'stake', label: 'Einsatz', hideSm: true, value: stake, render: h => eur(stake(h)) },
          { key: 'result', label: 'Ergebnis', value: result, render: h => <><span className={tone(result(h))}>{signed(result(h))}</span><small className={tone(result(h))}>{stake(h) ? signedPct(result(h) / stake(h)) : ''}</small></> },
        ]} />
      </Card>
    </div>
  );
}
