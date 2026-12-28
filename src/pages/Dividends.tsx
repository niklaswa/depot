import { useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import { useStore } from '../store';
import { day, eur, MONTHS, OTHER, pct, SERIES } from '../format';
import { Avatar, barOption, Card, categoryLineOption, DataTable, EChart, go, Legend, LineChart, Stat, Tabs, type LineSeries } from '../ui';
import { Top } from '../main';
import { lang, t, tn } from '../i18n';

const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'].map(m => t(m));
interface CalEvent { key: string; date: string; name: string; isin: string; amount: number; expected: boolean }

/** Month grid with the payments of each day: what was paid, and what is expected from last year's dates. */
function MonthCalendar({ events, today }: { events: CalEvent[]; today: string }) {
  const [ym, setYm] = useState(today.slice(0, 7));
  const y = +ym.slice(0, 4), mo = +ym.slice(5) - 1;
  const shift = (n: number) => setYm(new Date(Date.UTC(y, mo + n, 1)).toISOString().slice(0, 7));
  const offset = (new Date(Date.UTC(y, mo, 1)).getUTCDay() + 6) % 7, count = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((offset + count) / 7) * 7 }, (_, i) => (i < offset || i >= offset + count ? 0 : i - offset + 1));
  const month = events.filter(e => e.date.startsWith(ym)).sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);
  const paid = month.filter(e => !e.expected).reduce((t, e) => t + e.amount, 0), open = month.filter(e => e.expected).reduce((t, e) => t + e.amount, 0);
  return (
    <>
      <div className="cal-head">
        <button type="button" className="icon-btn" aria-label={t('Vorheriger Monat')} onClick={() => shift(-1)}>‹</button>
        <b>{MONTH_NAMES[mo]} {y}</b>
        <button type="button" className="icon-btn" aria-label={t('Nächster Monat')} onClick={() => shift(1)}>›</button>
        {ym !== today.slice(0, 7) && <button type="button" className="chip" onClick={() => setYm(today.slice(0, 7))}>{t('Heute')}</button>}
        <span className="spacer" />
        <span className="cal-sum num">{paid > 0.004 && tn('Gezahlt {b}', { b: <b>{eur(paid)}</b> })}{paid > 0.004 && open > 0.004 && ' · '}{open > 0.004 && tn('Erwartet {b}', { b: <b>{eur(open)}</b> })}{paid <= 0.004 && open <= 0.004 && t('Keine Zahlungen')}</span>
      </div>
      <div className="cal">
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(d => <span key={d} className="cal-dow">{t(d)}</span>)}
        {cells.map((d, i) => {
          if (!d) return <div key={i} className="cal-day off" />;
          const date = `${ym}-${String(d).padStart(2, '0')}`;
          return (
            <div key={i} className={'cal-day' + (date === today ? ' today' : '')}>
              <i>{d}</i>
              {month.filter(e => e.date === date).map(e => (
                <button type="button" key={e.key} className={'cal-ev' + (e.expected ? ' expected' : '')} title={`${e.name}: ${eur(e.amount)}${e.expected ? ' ' + t('(erwartet)') : ''}`} onClick={() => go('/h/' + e.isin)}>
                  <Avatar name={e.name} isin={e.isin} /><span className="num">{eur(e.amount)}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <ul className="cal-list">
        {month.map(e => <li key={e.key} className={e.expected ? 'expected' : ''} onClick={() => go('/h/' + e.isin)}><span className="num muted">{day(e.date).slice(0, 5)}{lang === 'de' ? '.' : ''}</span><div className="logo-name"><Avatar name={e.name} isin={e.isin} /><span>{e.name}</span></div><b className="num">{eur(e.amount)}</b></li>)}
      </ul>
      <p className="muted cal-note">{t('Gedämpfte Einträge sind erwartete Zahlungen nach den Terminen des Vorjahres.')}</p>
    </>
  );
}

const VIEWS = ['Jahresvergleich', 'Monatlich', 'Jährlich', 'Kumuliert pro Jahr', 'Kumuliert gesamt'] as const;
type View = (typeof VIEWS)[number];

export default function Dividends() {
  const s = useStore();
  const m = s.model, a = s.rangeStart, b = m.days.length - 1;
  const [view, setView] = useState<View>('Jahresvergleich');
  const [net, setNet] = useState<'Brutto' | 'Netto'>('Brutto');
  const val = (x: { amount: number; tax: number }) => (net === 'Brutto' ? x.amount : x.amount - x.tax);
  const divs = useMemo(() => m.acts.filter(x => x.type === 'dividend'), [m]);
  const inRange = useMemo(() => divs.filter(x => x.d > a), [divs, a]);
  const year = s.today.slice(0, 4);
  const i12 = Math.max(0, b - 365);
  const sum = (list: typeof divs) => list.reduce((t, x) => t + val(x), 0);
  const last12 = sum(divs.filter(x => x.d > i12));
  const invested = m.invested[b];

  const years = useMemo(() => [...new Set(divs.map(x => x.date.slice(0, 4)))].sort(), [divs]);
  const chart = useMemo(() => {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const monthSum = (y: string, k: number) => sum(divs.filter(x => x.date.startsWith(`${y}-${String(k + 1).padStart(2, '0')}`)));
    const show = years.slice(-4);
    const thisYear = s.today.slice(0, 4), thisMonth = +s.today.slice(5, 7) - 1;
    // Bars split by payer: the largest ones of the shown payments, the rest is summed up.
    const split = (list: typeof divs, keys: string[], label: (k: string) => string) => {
      const id = (x: (typeof divs)[number]) => x.isin ?? x.name;
      const rank = (l: typeof divs) => {
        const total = new Map<string, number>();
        for (const x of l) total.set(id(x), (total.get(id(x)) ?? 0) + x.amount);
        return [...total].sort((p, q) => q[1] - p[1]).slice(0, SERIES.length).map(p => p[0]);
      };
      // The largest payers overall keep their color in every range and view, others take the colors left over.
      const fixed = rank(divs), shown = rank(list), slots: (string | undefined)[] = SERIES.map((_, i) => (shown.includes(fixed[i]) ? fixed[i] : undefined));
      for (const p of shown) if (!slots.includes(p)) slots[slots.indexOf(undefined)] = p;
      const at = new Map(keys.map((k, i) => [k, i])), rows = Array.from({ length: SERIES.length + 1 }, () => keys.map(() => 0));
      for (const x of list) {
        const slot = slots.indexOf(id(x)), k = at.get(x.date.slice(0, keys[0].length));
        if (k !== undefined) rows[slot < 0 ? SERIES.length : slot][k] += val(x);
      }
      const name = (p: string) => m.byIsin.get(p)?.name ?? list.find(x => id(x) === p)?.name ?? p;
      const series = rows.map((data, i) => ({ name: i < SERIES.length ? (slots[i] ? name(slots[i]!) : '') : t('Sonstige'), color: SERIES[i] ?? OTHER, data: data.map(r2) })).filter(x => x.data.some(v => v));
      return { option: barOption(keys.map(label), series, { stack: true }), payers: series.map(x => ({ name: x.name, color: x.color })) };
    };
    if (view === 'Jährlich') return { split: split(divs, years, y => y) };
    if (view === 'Jahresvergleich') return barOption(MONTHS, show.map((y, i) => ({ name: y, color: SERIES[i], data: MONTHS.map((_, k) => r2(monthSum(y, k))) })));
    if (view === 'Kumuliert pro Jahr')
      return categoryLineOption(MONTHS, show.map((y, i) => { let acc = 0; return { name: y, color: SERIES[i], data: MONTHS.map((_, k) => (y === thisYear && k > thisMonth ? null : r2((acc += monthSum(y, k))))) }; }));
    // The remaining modes follow the selected range chronologically.
    const from = Math.max(a + 1, 0);
    if (view === 'Kumuliert gesamt') {
      const perDay = new Float64Array(m.days.length);
      for (const x of inRange) perDay[x.d] += val(x);
      let acc = 0;
      const days = m.days.slice(from);
      return { line: { days, series: [{ name: t('Dividenden kumuliert'), color: SERIES[0], area: true, data: days.map((_, i) => r2((acc += perDay[from + i]))) }] } };
    }
    const keys = [...new Set([...m.days.slice(from, b + 1), ...inRange.map(x => x.date)].map(d => d.slice(0, 7)))].sort();
    return { split: split(inRange, keys, k => MONTHS[+k.slice(5) - 1] + ' ' + k.slice(2, 4)) };
  }, [divs, inRange, years, view, net, m, a, b, s.today]);

  const { line, split } = chart as { line?: { days: string[]; series: LineSeries[] }; split?: { option: EChartsOption; payers: { name: string; color: string }[] } };

  const perHolding = useMemo(() => {
    const map = new Map<string, { isin: string; name: string; total: number; last12: number; count: number; cost: number; value: number }>();
    for (const x of inRange) {
      const h = m.byIsin.get(x.isin!);
      const e = map.get(x.isin!) ?? map.set(x.isin!, { isin: x.isin!, name: h?.name ?? x.name, total: 0, last12: 0, count: 0, cost: h?.cost ?? 0, value: h?.value ?? 0 }).get(x.isin!)!;
      e.total += val(x); e.count++;
    }
    for (const x of divs) if (x.d > i12 && map.has(x.isin!)) map.get(x.isin!)!.last12 += val(x);
    return [...map.values()];
  }, [inRange, divs, m, net]);

  // Projection: what the last twelve months paid per share, applied to the shares held today.
  const forecast = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, k) => { const d = new Date(s.today + 'T00:00:00Z'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + k + 1); return d.toISOString().slice(0, 7); });
    const rows = new Map<string, number[]>(), isins = new Map<string, string>();
    for (const x of divs) {
      if (x.d <= i12 || !x.nShares || x.amount <= 0 || x.note) continue;
      const h = m.byIsin.get(x.isin!);
      if (!h || h.shares <= 0) continue;
      const slot = months.findIndex(k => k.slice(5) === x.date.slice(5, 7));
      if (slot < 0) continue;
      const row = rows.get(h.name) ?? rows.set(h.name, Array(12).fill(0)).get(h.name)!;
      row[slot] += (val(x) / x.nShares) * h.shares;
      isins.set(h.name, h.isin);
    }
    return { months, isins, rows: [...rows].sort((x, y) => y[1].reduce((t, v) => t + v, 0) - x[1].reduce((t, v) => t + v, 0)) };
  }, [divs, m, s.today, net]);
  // Next payments: last year's dates moved one year on, with the ex-date where the data source already knows it.
  const upcoming = useMemo(() => {
    const out: { key: string; date: string; name: string; isin: string; amount: number; confirmed: boolean; growth: number }[] = [];
    for (const x of divs) {
      if (x.d <= i12 || !x.nShares || x.amount <= 0 || x.note) continue;
      const h = m.byIsin.get(x.isin!);
      if (!h || h.shares <= 0) continue;
      const next = new Date(x.date.slice(0, 10) + 'T00:00:00Z');
      next.setUTCFullYear(next.getUTCFullYear() + 1);
      let date = next.toISOString().slice(0, 10), confirmed = false, growth = 1;
      const hist = h.inst?.dividends ?? [];
      const ex = hist.map(d => d.ex).filter((d): d is string => !!d && d >= s.today).find(d => Math.abs(Date.parse(d) - Date.parse(date)) < 50 * 864e5);
      if (ex) { date = ex; confirmed = true; }
      const actual = [...hist].reverse().find(d => !d.label.endsWith('e')), est = hist.find(d => d.label.endsWith('e'));
      if (actual && est && actual.dps > 0) growth = Math.min(1.25, Math.max(0.8, est.dps / actual.dps));
      out.push({ key: x.id, date, name: h.name, isin: h.isin, amount: (val(x) / x.nShares) * h.shares * growth, confirmed, growth });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [divs, m, s.today, net]);
  const [calView, setCalView] = useState<'Kalender' | 'Tabelle'>('Kalender');
  const calEvents = useMemo<CalEvent[]>(() => [
    ...divs.filter(x => x.isin).map(x => ({ key: x.id, date: x.date.slice(0, 10), name: m.byIsin.get(x.isin!)?.name ?? x.name, isin: x.isin!, amount: val(x), expected: false })),
    ...upcoming.filter(u => u.date > s.today).map(u => ({ key: 'e' + u.key, date: u.date, name: u.name, isin: u.isin, amount: u.amount, expected: true })),
  ], [divs, upcoming, m, s.today, net]);

  const fcTotal = forecast.months.map((_, k) => forecast.rows.reduce((t, r) => t + r[1][k], 0));
  const fcSum = fcTotal.reduce((t, v) => t + v, 0);
  const interest = m.acts.filter(x => x.type === 'interest' && x.d > a).reduce((t, x) => t + val(x), 0);

  return (
    <>
      <Top title={t('Dividenden')}><Tabs value={net} onChange={setNet} options={(['Brutto', 'Netto'] as const).map(v => ({ id: v, label: t(v) }))} /></Top>
      <div className="stack">
        <Card>
          <div className="hero-stats">
            <Stat big label={t('Dividenden im Zeitraum')} value={eur(sum(inRange))} sub={inRange.length === 1 ? t('{n} Zahlung', { n: inRange.length }) : t('{n} Zahlungen', { n: inRange.length })} />
            <Stat label={t('Jahr {year}', { year })} value={eur(sum(divs.filter(x => x.date.startsWith(year))))} />
            <Stat label={t('Letzte 12 Monate')} value={eur(last12)} sub={t('{amount} pro Monat', { amount: eur(last12 / 12) })} />
            <Stat label={t('Rendite auf Einstand')} value={pct(invested ? last12 / invested : 0)} sub={t('auf Kurswert {pct}', { pct: pct(m.value[b] ? last12 / m.value[b] : 0) })} />
            <Stat label={t('Prognose 12 Monate')} value={eur(fcSum)} sub={t('auf Basis der letzten 12 Monate')} />
            {interest > 0 && <Stat label={t('Zinsen im Zeitraum')} value={eur(interest)} />}
          </div>
        </Card>
        <Card title={t('Entwicklung')} action={<Tabs value={view} onChange={setView} options={VIEWS.map(v => ({ id: v, label: t(v) }))} />}>
          {line ? <LineChart title={t('Dividenden kumuliert')} days={line.days} series={line.series} kind="eur" height={300} /> : <EChart option={split?.option ?? (chart as EChartsOption)} height={300} />}
          {split && <Legend items={split.payers} />}
          {(view === 'Jahresvergleich' || view === 'Kumuliert pro Jahr') && <Legend items={years.slice(-4).map((y, i) => ({ name: y, color: SERIES[i] }))} />}
          {(view === 'Monatlich' || view === 'Kumuliert gesamt') && <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>{t('Zeigt den oben gewählten Zeitraum.')}</p>}
        </Card>
        <Card title={t('Nächste Zahlungen')}>
          {upcoming.length === 0 ? <p className="empty">{t('Noch keine Dividenden in den letzten 12 Monaten')}</p> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th className="left">{t('Termin')}</th><th className="left">{t('Position')}</th><th>{t('Erwartet')}</th><th className="left hide-sm">{t('Grundlage')}</th></tr></thead>
                <tbody>{upcoming.slice(0, 12).map(u => <tr key={u.key} className="clickable" onClick={() => go('/h/' + u.isin)}>
                  <td className="left num">{u.confirmed ? day(u.date) : t('um den {date}', { date: day(u.date) })}</td>
                  <td className="left name"><div className="logo-name"><Avatar name={u.name} isin={u.isin} /><span>{u.name}</span></div></td>
                  <td className="num">{eur(u.amount)}</td>
                  <td className="left hide-sm muted">{u.confirmed ? t('Ex-Tag gemeldet') : t('Termin des Vorjahres')}{Math.abs(u.growth - 1) > 0.005 ? t(', Analystenschätzung {pct} %', { pct: (u.growth > 1 ? '+' : '') + ((u.growth - 1) * 100).toFixed(0) }) : ''}</td>
                </tr>)}</tbody>
              </table>
            </div>
          )}
          <p className="notice" style={{ marginTop: 12 }}>{t('Termine und Beträge stammen aus deinen eigenen Zahlungen des letzten Jahres und deinem heutigen Bestand. Wo die Kursquelle für Aktien schon einen Ex-Tag oder eine geschätzte Dividende für das neue Geschäftsjahr führt, ist das eingerechnet. Für ETFs gibt es keine gemeldeten Termine.')}</p>
        </Card>
        <Card title={t('Dividendenkalender')} action={<Tabs value={calView} onChange={setCalView} options={(['Kalender', 'Tabelle'] as const).map(v => ({ id: v, label: t(v) }))} />}>
          {calView === 'Kalender' ? <MonthCalendar events={calEvents} today={s.today} /> : <>
          {forecast.rows.length === 0 ? <p className="empty">{t('Noch keine Dividenden in den letzten 12 Monaten')}</p> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th className="left">{t('Position')}</th>{forecast.months.map(k => <th key={k}>{MONTHS[+k.slice(5) - 1]} {k.slice(2, 4)}</th>)}<th>{t('Summe')}</th></tr></thead>
                <tbody>
                  {forecast.rows.map(([name, r]) => <tr key={name}><td className="left"><div className="logo-name"><Avatar name={name} isin={forecast.isins.get(name) ?? ''} /><span>{name}</span></div></td>{r.map((v, k) => <td key={k} className="num">{v > 0.004 ? eur(v) : <span className="muted">·</span>}</td>)}<td className="num"><b>{eur(r.reduce((t, v) => t + v, 0))}</b></td></tr>)}
                  <tr><td className="left"><b>{t('Summe')}</b></td>{fcTotal.map((v, k) => <td key={k} className="num"><b>{eur(v)}</b></td>)}<td className="num"><b>{eur(fcSum)}</b></td></tr>
                </tbody>
              </table>
            </div>
          )}
          </>}
        </Card>
        <div className="grid cols-2">
          <Card title={t('Nach Position')}>
            <DataTable rows={perHolding} rowKey={r => r.isin} initialSort="total" onRow={r => go('/h/' + r.isin)} columns={[
              { key: 'name', label: 'Name', align: 'left', value: r => r.name, render: r => <div className="logo-name"><Avatar name={r.name} isin={r.isin} /><span>{r.name}</span></div> },
              { key: 'total', label: t('Im Zeitraum'), value: r => r.total, render: r => eur(r.total) },
              { key: 'last12', label: t('12 Monate'), value: r => r.last12, render: r => eur(r.last12), hideSm: true },
              { key: 'yoc', label: t('Rendite auf Einstand'), value: r => (r.cost ? r.last12 / r.cost : 0), render: r => (r.cost ? pct(r.last12 / r.cost) : ''), hideSm: true },
            ]} />
          </Card>
          <Card title={t('Zahlungen')} className="fill">
            <div className="fill-body"><div>
              <table>
                <thead><tr><th className="left">{t('Datum')}</th><th className="left">Name</th><th>{t('Brutto')}</th><th>{t('Netto')}</th></tr></thead>
                <tbody>{[...inRange].reverse().slice(0, 300).map(x => <tr key={x.id}><td className="left num">{day(x.date)}</td><td className="left"><div className="logo-name"><Avatar name={m.byIsin.get(x.isin!)?.name ?? x.name} isin={x.isin ?? ''} /><span>{m.byIsin.get(x.isin!)?.name ?? x.name}{x.note && <small>{t(x.note)}</small>}</span></div></td><td className="num">{eur(x.amount)}</td><td className="num">{eur(x.amount - x.tax)}</td></tr>)}</tbody>
              </table>
            </div></div>
          </Card>
        </div>
      </div>
    </>
  );
}
