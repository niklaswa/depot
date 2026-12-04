import { useMemo, useState } from 'react';
import type { Activity } from '../../shared/types';
import { alignPrices, holdingTwr, openLots } from '../../shared/calc';
import { useStore } from '../store';
import { ACT_LABEL, day, eur, eurPrice, MONTHS, num, pct, SERIES, signed, signedPct, tone, TYPE_ONE } from '../format';
import { Avatar, barOption, Card, Delta, EChart, LineChart, Stat, Tabs } from '../ui';
import { T } from '../theme';
import { Top } from '../main';
import { ActivityForm, ActivityTable } from './Activities';
import { holdingGain } from './Dashboard';
import { t, td } from '../i18n.ts';

export default function HoldingPage({ isin }: { isin: string }) {
  const s = useStore();
  const m = s.all;
  const h = m.byIsin.get(isin);
  const [mode, setMode] = useState<'Kurs' | 'Positionswert'>('Kurs');
  const [divBy, setDivBy] = useState<'Monat' | 'Quartal' | 'Jahr'>('Monat');
  const [edit, setEdit] = useState<Partial<Activity> | null>(null);
  const [lotSort, setLotSort] = useState<'Datum' | 'Entwicklung'>('Datum');
  const [lotsShown, setLotsShown] = useState(12);
  const b = m.days.length - 1;
  const first = h ? Math.max(0, h.acts[0].d - 5) : 0;
  const from = Math.max(first, s.rangeStart);
  const days = useMemo(() => m.days.slice(from, b + 1), [m, from, b]);
  const inst = s.instruments.get(isin);

  const chart = useMemo(() => {
    if (!h) return null;
    const px = m.price.get(isin)!, sh = m.shares.get(isin)!;
    const data = days.map((_, i) => (mode === 'Kurs' ? px[from + i] : sh[from + i] * px[from + i]));
    const marks = h.acts.filter(x => x.d >= from && (x.type === 'buy' || x.type === 'sell' || x.type.startsWith('transfer'))).map(x => ({
      day: m.days[x.d], value: mode === 'Kurs' ? x.nPrice ?? px[x.d] : sh[x.d] * px[x.d], color: x.type === 'buy' || x.type === 'transfer_in' ? T.good : T.bad,
      label: `${t('{type} am {date}', { type: ACT_LABEL[x.type], date: day(x.date) })}<br>${num(x.nShares)} × ${eurPrice(x.nPrice ?? 0)}`,
    }));
    const series: { name: string; data: number[]; color: string; area?: boolean; dashed?: boolean }[] = [{ name: t(mode), data, color: SERIES[0], area: true }];
    if (mode === 'Positionswert') {
      // Open cost basis per day, first in first out like the model, so the gap to the value is the price gain.
      const cost = new Float64Array(m.days.length);
      const lots: { shares: number; cost: number }[] = [];
      let open = 0, held = 0, p = 0;
      for (let d = 0; d < m.days.length; d++) {
        for (; p < h.acts.length && h.acts[p].d <= d; p++) {
          const x = h.acts[p];
          if (x.type === 'buy' || x.type === 'transfer_in') { lots.push({ shares: x.nShares, cost: x.amount }); held += x.nShares; open += x.amount; }
          else if (x.type === 'sell' || x.type === 'transfer_out') {
            let left = Math.min(x.nShares, held);
            while (left > 1e-9 && lots.length) {
              const lot = lots[0], take = Math.min(lot.shares, left), c = lot.cost * (take / lot.shares);
              lot.shares -= take; lot.cost -= c; open -= c; left -= take;
              if (lot.shares <= 1e-9) lots.shift();
            }
            held = Math.max(0, held - x.nShares);
            if (held < 1e-7) { held = 0; open = 0; lots.length = 0; }
          }
        }
        cost[d] = open;
      }
      series.push({ name: t('Investiert'), data: days.map((_, i) => cost[from + i]), color: T.soft, dashed: true });
    }
    return { series, marks };
  }, [h, m, days, from, mode, isin]);
  const plain = useMemo(() => { const px = alignPrices(m.days, m.index, s.prices[isin]); return [{ name: t('Kurs'), data: days.map((_, i) => px[from + i]), color: SERIES[0], area: true }]; }, [m, s.prices, isin, days, from]);

  // Payouts of this holding: totals, the last twelve months and one bar per year.
  const divs = useMemo(() => {
    const list = h?.acts.filter(x => x.type === 'dividend') ?? [];
    if (!h || !list.length) return null;
    const sh = m.shares.get(isin)!;
    const yearAgo = new Date(new Date(s.today).setFullYear(new Date(s.today).getFullYear() - 1)).toISOString().slice(0, 10);
    let total = 0, tax = 0, ttm = 0;
    for (const x of list) {
      total += x.amount; tax += x.tax || 0;
      if (x.date.slice(0, 10) > yearAgo) ttm += x.amount;
    }
    const last = list[list.length - 1], lastShares = sh[last.d] || sh[Math.max(0, last.d - 1)];
    // One bar per month, quarter or year, gaps included, from the first payout until today.
    const keyOf = (d: string) => (divBy === 'Jahr' ? d.slice(0, 4) : divBy === 'Quartal' ? `${d.slice(0, 4)}-Q${Math.ceil(+d.slice(5, 7) / 3)}` : d.slice(0, 7));
    const sums = new Map<string, number>();
    for (const x of list) sums.set(keyOf(x.date), (sums.get(keyOf(x.date)) ?? 0) + x.amount);
    const keys: string[] = [];
    for (let y = +list[0].date.slice(0, 4), mo = +list[0].date.slice(5, 7); y < +s.today.slice(0, 4) || (y === +s.today.slice(0, 4) && mo <= +s.today.slice(5, 7)); mo === 12 ? (y++, mo = 1) : mo++) {
      const k = keyOf(`${y}-${String(mo).padStart(2, '0')}`);
      if (keys[keys.length - 1] !== k) keys.push(k);
    }
    const label = (k: string) => (divBy === 'Jahr' ? k : divBy === 'Quartal' ? `${k.slice(5)} ${k.slice(2, 4)}` : `${MONTHS[+k.slice(5) - 1]} ${k.slice(2, 4)}`);
    return { total, tax, ttm, count: list.length, last, perShare: lastShares ? last.amount / lastShares : 0, option: barOption(keys.map(label), [{ name: t('Dividenden (brutto)'), data: keys.map(k => sums.get(k) ?? 0), color: SERIES[0] }]) };
  }, [h, m, isin, s.today, divBy]);

  // Every purchase still held, at today's price.
  const lots = useMemo(() => {
    const list = h && h.shares > 1e-6 ? openLots(h).reverse() : [];
    return lotSort === 'Datum' ? list : [...list].sort((x, y) => y.pct - x.pct);
  }, [h, lotSort]);

  if (!h) {
    // Not held: a watchlist or comparison instrument, show the plain price chart.
    const series = s.prices[isin];
    return (
      <>
        <Top title={inst?.name ?? isin} filter={false} />
        <Card title={t('Kurs')}>{series?.length ? <LineChart title={inst?.name ?? isin} days={days} series={plain} kind="eur" height={360} /> : <p className="empty">{t('Für dieses Wertpapier liegen keine Kurse vor.')}</p>}</Card>
      </>
    );
  }
  const tags = s.meta.get(isin)?.tags ?? [];
  const toggleTag = (id: string) => s.saveDoc('meta', isin, { ...s.meta.get(isin), tags: tags.includes(id) ? tags.filter(t => t !== id) : [...tags, id] });
  const twr = holdingTwr(m, h, s.rangeStart, b), gain = holdingGain(m, h, s.rangeStart, b);
  const rows = s.raw.activities.filter(x => x.isin === isin).reverse();
  const estimated = h.acts.some(x => x.estimated);

  return (
    <>
      <Top title="" filter={false}><button className="btn primary" onClick={() => setEdit({ isin, name: h.name, portfolio: h.acts[0].portfolio })}>{t('Aktivität hinzufügen')}</button></Top>
      <div className="stack">
        <Card>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 18, flexWrap: 'wrap' }}>
            <Avatar name={h.name} isin={isin} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <h1 style={{ fontSize: 20 }}>{h.name}</h1>
              <span className="muted">{TYPE_ONE[h.type]} · {isin.replace('CRYPTO-', '')}{inst?.wkn ? ' · WKN ' + inst.wkn : ''}{inst?.country ? ' · ' + td(inst.country) : ''}{inst?.sector ? ' · ' + td(inst.sector) : ''}</span>
            </div>
            <div>{s.tags.map(t => <button key={t.id} className={'chip' + (tags.includes(t.id) ? ' on' : '')} style={{ marginLeft: 6 }} onClick={() => toggleTag(t.id)}><i style={{ background: SERIES[t.color % 8] }} />{t.name}</button>)}{s.tags.length === 0 && <a className="chip" href="#/portfolios">{t('Tags anlegen')}</a>}</div>
          </div>
          <div className="hero-stats">
            <Stat big label="Position" value={eur(h.value)} sub={`${num(h.shares)} × ${eurPrice(h.price)}`} />
            <Stat label={t('Kursgewinn')} value={<span className={tone(h.unrealized)}>{signed(h.unrealized)}</span>} sub={h.cost ? signedPct(h.unrealized / h.cost) : undefined} />
            <Stat label={t('Einstieg')} value={eur(h.cost)} sub={h.shares ? t('Ø {v}', { v: eurPrice(h.avgPrice) }) : undefined} />
            <Stat label={t('Realisiert')} value={<span className={tone(h.realized)}>{signed(h.realized)}</span>} />
            <Stat label={t('Dividenden')} value={eur(h.dividends)} sub={h.cost && h.dividends ? t('{p} auf Einstand', { p: pct(h.dividends / h.cost) }) : undefined} />
            <Stat label={`TTWROR (${t(s.range)})`} value={<Delta percent={twr} />} sub={signed(gain)} />
            <Stat label={t('Gebühren und Steuern')} value={eur(h.fees + h.taxes)} />
          </div>
          {!h.priced && <p className="notice" style={{ marginTop: 14 }}>{t('Für dieses Wertpapier gibt es keine Kursdaten mehr. Die Bewertung nutzt die Kurse aus deinen Abrechnungen.')}</p>}
          {estimated && <p className="notice" style={{ marginTop: 14 }}>{t('Mindestens eine Einlieferung hat keinen Einstandskurs und wird mit dem Tageskurs bewertet. Du kannst den Kurs in der Aktivität nachtragen.')}</p>}
        </Card>
        <Card title={<Tabs value={mode} onChange={setMode} options={(['Kurs', 'Positionswert'] as const).map(id => ({ id, label: t(id) }))} />} action={<Tabs value={s.range} onChange={s.setRange} options={(['1M', '6M', '1J', '3J', 'Max'] as const).map(id => ({ id, label: t(id) }))} />}>
          <LineChart title={h.name} days={days} series={chart!.series} kind="eur" marks={chart!.marks} height={360} />
          <div className="legend">{mode === 'Positionswert' && <><span><i style={{ background: SERIES[0] }} />{t('Positionswert')}<b>{eur(h.value)}</b></span><span><i style={{ background: T.soft }} />{t('Investiert')}<b>{eur(h.cost)}</b></span></>}<span><i style={{ background: T.good, borderRadius: 4 }} />{t('Kauf oder Einlieferung')}</span><span><i style={{ background: T.bad, borderRadius: 4 }} />{t('Verkauf oder Auslieferung')}</span></div>
        </Card>
        {lots.length > 0 && (
          <Card title={t('Deine Käufe ({n})', { n: lots.length })} action={lots.length > 1 ? <Tabs value={lotSort} onChange={setLotSort} options={(['Datum', 'Entwicklung'] as const).map(id => ({ id, label: t(id) }))} /> : undefined}>
            <div className="table-wrap">
              <table className="lots-table">
                <thead><tr><th className="left">{t('Gekauft am')}</th><th className="hide-sm">{t('Stück')}</th><th className="hide-sm">{t('Kaufkurs')}</th><th>{t('Einstand')}</th><th className="hide-sm">{t('Wert heute')}</th><th>{t('Entwicklung')}</th></tr></thead>
                <tbody>
                  {lots.slice(0, lotsShown).map(l => (
                    <tr key={l.id}>
                      <td className="left num">{day(l.date)}<small>{l.type === 'transfer_in' ? t('Einlieferung') + ' · ' : ''}<span className="only-sm">{num(l.shares)} × {eurPrice(l.price)}</span>{l.bought - l.shares > 1e-6 && <span className="hide-sm">{t('noch {a} von {b}', { a: num(l.shares), b: num(l.bought) })}</span>}{l.estimated && <span className="hide-sm"> {t('Kurs geschätzt')}</span>}</small></td>
                      <td className="num hide-sm">{num(l.shares)}</td>
                      <td className="num hide-sm">{eurPrice(l.price)}</td>
                      <td className="num">{eur(l.cost)}<small className="only-sm">{eur(l.value)}</small></td>
                      <td className="num hide-sm">{eur(l.value)}</td>
                      <td className="num"><span className={tone(l.gain)}>{signedPct(l.pct)}</span><small className={tone(l.gain)}>{signed(l.gain)}</small></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {lots.length > lotsShown && <div style={{ textAlign: 'center', marginTop: 12 }}><button className="btn" onClick={() => setLotsShown(x => x + 100)}>{t('Weitere anzeigen ({n})', { n: lots.length - lotsShown })}</button></div>}
            <p className="muted" style={{ marginTop: 12, fontSize: 12.5 }}>{t('Verkäufe bauen zuerst die ältesten Käufe ab. Dividenden sind hier nicht eingerechnet.')}</p>
          </Card>
        )}
        {divs && (
          <Card title={t('Dividenden')} action={<Tabs value={divBy} onChange={setDivBy} options={(['Monat', 'Quartal', 'Jahr'] as const).map(id => ({ id, label: t(id) }))} />}>
            <div className="hero-stats four" style={{ marginBottom: 18 }}>
              <Stat label={t('Ausgezahlt (brutto)')} value={eur(divs.total)} sub={divs.count === 1 ? t('{n} Zahlung', { n: divs.count }) : t('{n} Zahlungen', { n: divs.count })} />
              <Stat label={t('Letzte 12 Monate')} value={eur(divs.ttm)} sub={h.cost && divs.ttm ? t('{p} auf Einstand', { p: pct(divs.ttm / h.cost) }) : undefined} />
              <Stat label={t('Letzte Zahlung')} value={eur(divs.last.amount)} sub={day(divs.last.date) + (divs.perShare ? ' · ' + t('{v}/Stk.', { v: eurPrice(divs.perShare) }) : '')} />
              <Stat label={t('Steuern darauf')} value={eur(divs.tax)} sub={t('netto {v}', { v: eur(divs.total - divs.tax) })} />
            </div>
            <EChart key={divBy} option={divs.option} height={220} />
          </Card>
        )}
        {inst?.sectors && (
          <Card title={t('Branchen des Fonds')}>
            <table><tbody>{Object.entries(inst.sectors).sort((x, y) => y[1] - x[1]).slice(0, 10).map(([k, v]) => <tr key={k}><td className="left">{td(k)}</td><td className="num"><div className="bar-cell">{pct(v / 100)}<span style={{ width: v * 3 }} /></div></td></tr>)}</tbody></table>
          </Card>
        )}
        <Card title={t('Aktivitäten ({n})', { n: rows.length })}><ActivityTable rows={rows} onEdit={setEdit} limit={40} /></Card>
      </div>
      {edit && <ActivityForm initial={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
