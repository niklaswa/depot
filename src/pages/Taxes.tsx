import { useMemo, useState } from 'react';
import { lossPots, taxPlan, taxYears, BASE_RATE, TAX_RATE, type TaxKind } from '../../shared/tax';
import { useStore } from '../store';
import { day, eur, MONTHS, pct, SERIES, signed, tone } from '../format';
import { barOption, Card, DataTable, EChart, Legend, LineChart, Stat, Tabs } from '../ui';
import { Top } from '../main';
import { ask } from '../feedback';
import { T } from '../theme';

const KIND_COLOR: Record<TaxKind, number> = { Vorabpauschale: 0, Dividenden: 1, Zinsen: 2, Verkäufe: 3, Korrekturen: 4, Abgleich: 6 };
const num = (v: string | null) => { const x = parseFloat((v ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(x) && x >= 0 ? x : null; };

export default function Taxes() {
  const s = useStore();
  const m = s.model;
  const years = useMemo(() => taxYears(m, s.settings.fsa), [m, s.settings.fsa]);
  const thisYear = +s.today.slice(0, 4);
  const [picked, setPicked] = useState<number | null>(null);
  const ty = years.find(y => y.year === (picked ?? thisYear)) ?? years[years.length - 1];
  const pots = useMemo(() => lossPots(m), [m]);

  const planYear = thisYear + 1;
  const allowance = s.settings.planAllowance ?? (years.find(y => y.year === thisYear)?.filed || 1000);
  const plan = useMemo(() => taxPlan(m, planYear, allowance), [m, planYear, allowance]);

  const chart = useMemo(() => {
    if (!ty) return null;
    const days = m.days.filter(d => d.startsWith(String(ty.year)));
    if (!days.length) return null;
    let r = ty.filed, i = 0;
    const data = days.map(d => { while (i < ty.events.length && ty.events[i].date.slice(0, 10) <= d) r = ty.events[i++].remaining; return Math.round(r * 100) / 100; });
    return { days, series: [{ name: 'Rest des Freistellungsauftrags', data, color: SERIES[0], area: true }] };
  }, [ty, m]);

  if (!ty) return <><Top title="Steuern" range={false} /><Card><p className="empty">Noch keine steuerrelevanten Belege. Importiere Abrechnungen, Dividenden und Vorabpauschalen als PDF.</p></Card></>;

  const setFiled = async () => {
    const v = num(await ask(`Freistellungsauftrag ${ty.year}`, 'Betrag in Euro', String(ty.filed)));
    if (v !== null) s.saveDoc('settings', 'main', { ...s.settings, fsa: { ...s.settings.fsa, [ty.year]: v } });
  };
  const setAllowance = async () => {
    const v = num(await ask(`Freistellungsauftrag ${planYear}`, 'Betrag in Euro', String(allowance)));
    if (v !== null) s.saveDoc('settings', 'main', { ...s.settings, planAllowance: v });
  };
  const planBars = barOption(MONTHS, [
    { name: 'Vorabpauschale', color: SERIES[0], data: plan.months.map(x => Math.round(x.prepayment * 100) / 100) },
    { name: 'Dividenden', color: SERIES[1], data: plan.months.map(x => Math.round(x.dividends * 100) / 100) },
    { name: 'Zinsen', color: SERIES[2], data: plan.months.map(x => Math.round(x.interest * 100) / 100) },
  ], { stack: true });
  const afterPrepayment = allowance - plan.prepaymentTotal - plan.interestTotal;
  const estimated = ty.events.some(e => !e.exact);

  return (
    <>
      <Top title="Steuern" range={false}><Tabs value={String(ty.year)} onChange={v => setPicked(+v)} options={years.map(y => String(y.year))} /></Top>
      <div className="stack">
        <Card title={`Freistellungsauftrag ${ty.year}`} action={<button className="chip" onClick={setFiled}>Betrag ändern</button>}>
          <div className="hero-stats">
            <Stat big label="Verbraucht" value={eur(ty.used)} sub={`von ${eur(ty.filed)} ${ty.filedFrom === 'receipt' ? 'laut Beleg' : ty.filedFrom === 'setting' ? 'laut deiner Angabe' : '(Annahme, bitte prüfen)'}`} />
            <Stat label="Rest" value={eur(ty.remaining)} />
            <Stat label="Aufgebraucht am" value={ty.exhaustedOn ? day(ty.exhaustedOn) : 'noch nicht'} sub={ty.exhaustedOn ? `nach ${Math.round((Date.parse(ty.exhaustedOn) - Date.parse(ty.year + '-01-01')) / 864e5) + 1} Tagen im Jahr` : undefined} />
            <Stat label="Steuerpflichtig darüber" value={eur(ty.taxableBeyond)} sub="Erträge ohne Freibetrag" />
            <Stat label="Steuern gezahlt" value={eur(ty.taxPaid - ty.taxRefunded)} sub={ty.taxRefunded > 0.005 ? `${eur(ty.taxPaid)} abgeführt, ${eur(ty.taxRefunded)} erstattet` : undefined} />
          </div>
          {chart && <div style={{ marginTop: 16 }}><LineChart title={`Freistellungsauftrag ${ty.year}`} days={chart.days} series={chart.series} kind="eur" height={240} /></div>}
          {estimated && <p className="notice" style={{ marginTop: 12 }}>Belege mit ausgewiesenem Rest (vor allem Vorabpauschalen und alle Belege ab 2026) zählen exakt. Dazwischen ist der Verbrauch geschätzt und wird am nächsten Beleg abgeglichen. Berücksichtigt sind nur Buchungen aus Trade-Republic-Belegen, denn der Freistellungsauftrag gilt je Bank.</p>}
        </Card>

        <div className="grid cols-2">
          <Card title="Wodurch verbraucht">
            <table>
              <tbody>{ty.byKind.map(k => <tr key={k.key}><td className="left"><span className="tag"><i style={{ background: SERIES[KIND_COLOR[k.key]] }} />{k.key === 'Abgleich' ? 'Abgleich mit Belegen' : k.key}</span></td><td className="num">{signed(k.value).replace('+', '')}</td><td className="num">{ty.used ? pct(k.value / ty.used) : ''}</td></tr>)}</tbody>
            </table>
            {ty.byKind.length === 0 && <p className="empty">In diesem Jahr wurde nichts verbraucht</p>}
          </Card>
          <Card title="Größte Verbraucher">
            <table>
              <tbody>{ty.byHolding.filter(h => h.value > 0.005).slice(0, 8).map(h => <tr key={h.name}><td className="left name">{h.name}</td><td className="num">{eur(h.value)}</td><td className="num"><div className="bar-cell">{ty.used ? pct(h.value / ty.used) : ''}<span style={{ width: Math.max(2, (h.value / (ty.byHolding[0]?.value || 1)) * 60) }} /></div></td></tr>)}</tbody>
            </table>
          </Card>
        </div>

        <Card title={`Steuerrelevante Buchungen ${ty.year} (${ty.events.length})`}>
          <DataTable rows={ty.events} rowKey={e => e.id} initialSort="date" initialDir={1} columns={[
            { key: 'date', label: 'Datum', align: 'left', value: e => e.date, render: e => <span className="num">{day(e.date)}</span> },
            { key: 'kind', label: 'Art', align: 'left', value: e => e.kind, render: e => <span className="badge">{e.kind}</span>, hideSm: true },
            { key: 'name', label: 'Name', align: 'left', value: e => e.name, render: e => <span className="name">{e.name}</span> },
            { key: 'taxable', label: 'Steuerpflichtig', value: e => e.taxable, render: e => (e.kind === 'Abgleich' ? '' : eur(e.taxable)), hideSm: true },
            { key: 'used', label: 'Freibetrag genutzt', value: e => e.used, render: e => (Math.abs(e.used) < 0.005 ? <span className="muted">·</span> : signed(-e.used)) },
            { key: 'remaining', label: 'Rest danach', value: e => e.remaining, render: e => eur(e.remaining) },
            { key: 'tax', label: 'Steuer', value: e => e.tax, render: e => (Math.abs(e.tax) < 0.005 ? <span className="muted">·</span> : <span className={tone(-e.tax)}>{eur(e.tax)}</span>), hideSm: true },
            { key: 'exact', label: 'Quelle', align: 'left', value: e => (e.exact ? 1 : 0), render: e => <span className="muted">{e.exact ? 'Beleg' : 'geschätzt'}</span>, hideSm: true },
          ]} />
        </Card>

        {pots && (
          <Card title="Verlusttöpfe">
            <div className="hero-stats">
              <Stat label="Aktien" value={eur(pots.stock)} sub="verrechenbar mit Aktiengewinnen" />
              <Stat label="Allgemein" value={eur(pots.other)} sub="verrechenbar mit allen Erträgen" />
              <Stat label="Quellensteuer" value={eur(pots.wht)} sub="anrechenbar" />
              <Stat label="Stand" value={day(pots.date)} sub="laut letztem Beleg" />
            </div>
          </Card>
        )}

        <Card title={`Planung ${planYear}`} action={<button className="chip" onClick={setAllowance}>Freistellungsauftrag {eur(allowance)}</button>}>
          <div className="hero-stats">
            <Stat big label="Erwartete steuerpflichtige Erträge" value={eur(plan.total)} sub={`bei ${eur(allowance)} Freistellungsauftrag`} />
            <Stat label="Vorabpauschale im Januar" value={eur(plan.prepaymentTotal)} sub={`Basiszins ${pct(plan.rate)} für ${planYear - 1}`} />
            <Stat label="Dividenden" value={eur(plan.dividendTotal)} sub="nach Teilfreistellung" />
            <Stat label="Zinsen" value={eur(plan.interestTotal)} />
            <Stat label={plan.balance >= 0 ? 'Bleibt ungenutzt' : 'Liegt über dem Freibetrag'} value={<span className={plan.balance >= 0 ? '' : 'neg'}>{eur(Math.abs(plan.balance))}</span>} sub={plan.balance < 0 ? `rund ${eur(-plan.balance * TAX_RATE)} Steuer` : undefined} />
          </div>
          <div style={{ marginTop: 16 }}><EChart option={planBars} height={260} /></div>
          <Legend items={[{ name: 'Vorabpauschale', color: SERIES[0] }, { name: 'Dividenden', color: SERIES[1] }, { name: 'Zinsen', color: SERIES[2] }]} />
          <div className="plan-notes">
            <p><b>Wann er aufgebraucht ist:</b> {plan.exhaustedMonth === null ? `Voraussichtlich gar nicht, am Jahresende bleiben rund ${eur(plan.balance)} übrig.` : plan.exhaustedMonth === 0 && plan.prepaymentTotal >= allowance ? `Schon im Januar, allein durch die Vorabpauschale deiner thesaurierenden Fonds (${eur(plan.prepaymentTotal)}).` : `Voraussichtlich im ${['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][plan.exhaustedMonth]}.`}</p>
            <p><b>Nur mit Dividenden ausnutzen:</b> {afterPrepayment <= 0
              ? `Das geht mit dem jetzigen Depot nicht. Vorabpauschale und Zinsen (${eur(plan.prepaymentTotal + plan.interestTotal)}) übersteigen den Freibetrag schon für sich, jede Dividende wird voll besteuert.`
              : `Nach Vorabpauschale und Zinsen bleiben ${eur(afterPrepayment)} für Dividenden. Erwartet werden ${eur(plan.dividendTotal)} steuerpflichtig, ${plan.dividendTotal > afterPrepayment ? `das sind ${eur(plan.dividendTotal - afterPrepayment)} zu viel.` : `es fehlen also ${eur(afterPrepayment - plan.dividendTotal)}. Das entspricht rund ${eur((afterPrepayment - plan.dividendTotal))} zusätzlicher Bruttodividende aus Aktien oder ${eur((afterPrepayment - plan.dividendTotal) / 0.7)} aus ausschüttenden Aktienfonds.`}`}</p>
            {plan.balance > 0 && <p><b>Rest nutzen ohne Dividenden:</b> Du könntest Kursgewinne von rund {eur(plan.balance)} bei Aktien oder {eur(plan.balance / 0.7)} bei Aktienfonds steuerfrei realisieren und direkt wieder kaufen.</p>}
          </div>
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table>
              <thead><tr><th className="left">Fonds</th><th className="hide-sm">Anteile</th><th className="hide-sm">je Anteil</th><th>Vorabpauschale</th><th>Steuerpflichtig</th></tr></thead>
              <tbody>{plan.prepayments.map(v => <tr key={v.isin}><td className="left name">{v.name}{v.capped && <small>auf den Jahresgewinn begrenzt</small>}</td><td className="num hide-sm">{v.shares.toLocaleString('de-DE', { maximumFractionDigits: 2 })}</td><td className="num hide-sm">{eur(v.perShare)}</td><td className="num">{eur(v.amount)}</td><td className="num">{eur(v.taxable)}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="notice" style={{ marginTop: 12 }}>Die Vorabpauschale für {planYear - 1} wird im Januar {planYear} gebucht. Gerechnet ist mit dem Kurs vom 1. Januar, dem Basiszins von {pct(BASE_RATE[planYear - 1] ?? 0)} und dem heutigen Kurs als Jahresendstand. Fällt ein Fonds bis Jahresende unter seinen Jahresanfangskurs, entfällt sie. Dividenden und Zinsen sind aus den letzten zwölf Monaten hochgerechnet. Das ist eine Schätzung und keine Steuerberatung.</p>
        </Card>
      </div>
    </>
  );
}
