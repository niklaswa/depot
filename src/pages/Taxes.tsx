import { useMemo, useState } from 'react';
import { lossPots, taxPlan, taxYears, BASE_RATE, FUND_KINDS, PARTIAL, TAX_RATE, type FundKind, type FundKinds, type TaxKind } from '../../shared/tax';
import { useStore } from '../store';
import { day, eur, MONTHS, pct, SERIES, signed, tone } from '../format';
import { barOption, Card, DataTable, EChart, Legend, LineChart, Stat, Tabs } from '../ui';
import { Top } from '../main';
import { ask } from '../feedback';
import { T } from '../theme';
import { locale, t } from '../i18n';

const KIND_COLOR: Record<TaxKind, number> = { Vorabpauschale: 0, Dividenden: 1, Zinsen: 2, Verkäufe: 3, Korrekturen: 4, Abgleich: 6 };
const KIND_LABEL: Record<FundKind, string> = { equity: 'Aktienfonds', mixed: 'Mischfonds', property: 'Immobilienfonds', propertyAbroad: 'Immobilienfonds Ausland', other: 'Anderer Fonds' };
const num = (v: string | null) => { const x = parseFloat((v ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(x) && x >= 0 ? x : null; };

export default function Taxes() {
  const s = useStore();
  const m = s.model;
  const kinds: FundKinds = useMemo(() => new Map([...s.meta].map(([isin, d]) => [isin, d.fundKind])), [s.meta]);
  const years = useMemo(() => taxYears(m, s.settings.fsa, kinds), [m, s.settings.fsa, kinds]);
  const thisYear = +s.today.slice(0, 4);
  const [picked, setPicked] = useState<number | null>(null);
  const ty = years.find(y => y.year === (picked ?? thisYear)) ?? years[years.length - 1];
  const pots = useMemo(() => lossPots(m), [m]);

  const planYear = thisYear + 1;
  const allowance = s.settings.planAllowance ?? (years.find(y => y.year === thisYear)?.filed || 1000);
  const plan = useMemo(() => taxPlan(m, planYear, allowance, { kinds, pot: pots?.other }), [m, planYear, allowance, kinds, pots]);

  const chart = useMemo(() => {
    if (!ty) return null;
    const days = m.days.filter(d => d.startsWith(String(ty.year)));
    if (!days.length) return null;
    let r = ty.filed, i = 0;
    const data = days.map(d => { while (i < ty.events.length && ty.events[i].date.slice(0, 10) <= d) r = ty.events[i++].remaining; return Math.round(r * 100) / 100; });
    return { days, series: [{ name: t('Rest des Freistellungsauftrags'), data, color: SERIES[0], area: true }] };
  }, [ty, m]);

  if (!ty) return <><Top title={t('Steuern')} range={false} /><Card><p className="empty">{t('Noch keine steuerrelevanten Belege. Importiere Abrechnungen, Dividenden und Vorabpauschalen als PDF.')}</p></Card></>;

  const setFiled = async () => {
    const v = num(await ask(t('Freistellungsauftrag {year}', { year: ty.year }), t('Betrag in Euro'), String(ty.filed)));
    if (v !== null) s.saveDoc('settings', 'main', { ...s.settings, fsa: { ...s.settings.fsa, [ty.year]: v } });
  };
  const setAllowance = async () => {
    const v = num(await ask(t('Freistellungsauftrag {year}', { year: planYear }), t('Betrag in Euro'), String(allowance)));
    if (v !== null) s.saveDoc('settings', 'main', { ...s.settings, planAllowance: v });
  };
  const planBars = barOption(MONTHS, [
    { name: t('Vorabpauschale'), color: SERIES[0], data: plan.months.map(x => Math.round(x.prepayment * 100) / 100) },
    { name: t('Dividenden'), color: SERIES[1], data: plan.months.map(x => Math.round(x.dividends * 100) / 100) },
    { name: t('Zinsen'), color: SERIES[2], data: plan.months.map(x => Math.round(x.interest * 100) / 100) },
  ], { stack: true });
  const afterPrepayment = allowance + plan.pot - plan.prepaymentTotal - plan.interestTotal;
  const setKind = (isin: string, kind: FundKind) => s.saveDoc('meta', isin, { ...s.meta.get(isin), fundKind: kind });
  const guessed = plan.prepayments.some(v => v.guessed);
  const kindPick = (v: (typeof plan.prepayments)[number]) => <><select className="kind-pick" value={v.kind} aria-label={t('Fondsart')} onChange={e => setKind(v.isin, e.target.value as FundKind)}>{FUND_KINDS.map(k => <option key={k} value={k}>{t(KIND_LABEL[k])} · {Math.round(PARTIAL[k] * 100)} %</option>)}</select>{v.guessed && <small className="muted">{t('geraten, bitte prüfen')}</small>}</>;
  const estimated = ty.events.some(e => !e.exact);

  return (
    <>
      <Top title={t('Steuern')} range={false}><Tabs value={String(ty.year)} onChange={v => setPicked(+v)} options={years.map(y => String(y.year))} /></Top>
      <div className="stack">
        <Card title={t('Freistellungsauftrag {year}', { year: ty.year })} action={<button className="chip" onClick={setFiled}>{t('Betrag ändern')}</button>}>
          <div className="hero-stats">
            <Stat big label={t('Verbraucht')} value={eur(ty.used)} sub={t(ty.filedFrom === 'receipt' ? 'von {amount} laut Beleg' : ty.filedFrom === 'setting' ? 'von {amount} laut deiner Angabe' : 'von {amount} (Annahme, bitte prüfen)', { amount: eur(ty.filed) })} />
            <Stat label={t('Rest')} value={eur(ty.remaining)} />
            <Stat label={t('Aufgebraucht am')} value={ty.exhaustedOn ? day(ty.exhaustedOn) : t('noch nicht')} sub={ty.exhaustedOn ? t(ty.exhaustedOn.slice(5) === '01-01' ? 'nach {n} Tag im Jahr' : 'nach {n} Tagen im Jahr', { n: Math.round((Date.parse(ty.exhaustedOn) - Date.parse(ty.year + '-01-01')) / 864e5) + 1 }) : undefined} />
            <Stat label={t('Steuerpflichtig darüber')} value={eur(ty.taxableBeyond)} sub={t('Erträge ohne Freibetrag')} />
            <Stat label={t('Steuern gezahlt')} value={eur(ty.taxPaid - ty.taxRefunded)} sub={ty.taxRefunded > 0.005 ? t('{paid} abgeführt, {refunded} erstattet', { paid: eur(ty.taxPaid), refunded: eur(ty.taxRefunded) }) : undefined} />
          </div>
          {chart && <div style={{ marginTop: 16 }}><LineChart title={t('Freistellungsauftrag {year}', { year: ty.year })} days={chart.days} series={chart.series} kind="eur" height={240} /></div>}
          {estimated && <p className="notice" style={{ marginTop: 12 }}>{t('Belege mit ausgewiesenem Rest (vor allem Vorabpauschalen und alle Belege ab 2026) zählen exakt. Dazwischen ist der Verbrauch geschätzt und wird am nächsten Beleg abgeglichen. Berücksichtigt sind nur Buchungen aus Trade-Republic-Belegen, denn der Freistellungsauftrag gilt je Bank.')}</p>}
        </Card>

        <div className="grid cols-2">
          <Card title={t('Wodurch verbraucht')}>
            <table>
              <tbody>{ty.byKind.map(k => <tr key={k.key}><td className="left"><span className="tag"><i style={{ background: SERIES[KIND_COLOR[k.key]] }} />{k.key === 'Abgleich' ? t('Abgleich mit Belegen') : t(k.key)}</span></td><td className="num">{signed(k.value).replace('+', '')}</td><td className="num">{ty.used ? pct(k.value / ty.used) : ''}</td></tr>)}</tbody>
            </table>
            {ty.byKind.length === 0 && <p className="empty">{t('In diesem Jahr wurde nichts verbraucht')}</p>}
          </Card>
          <Card title={t('Größte Verbraucher')}>
            <table>
              <tbody>{ty.byHolding.filter(h => h.value > 0.005).slice(0, 8).map(h => <tr key={h.name}><td className="left name">{t(h.name)}</td><td className="num">{eur(h.value)}</td><td className="num"><div className="bar-cell">{ty.used ? pct(h.value / ty.used) : ''}<span style={{ width: Math.max(2, (h.value / (ty.byHolding[0]?.value || 1)) * 60) }} /></div></td></tr>)}</tbody>
            </table>
          </Card>
        </div>

        <Card title={t('Steuerrelevante Buchungen {year} ({n})', { year: ty.year, n: ty.events.length })}>
          <DataTable rows={ty.events} rowKey={e => e.id} initialSort="date" initialDir={1} columns={[
            { key: 'date', label: t('Datum'), align: 'left', value: e => e.date, render: e => <span className="num">{day(e.date)}</span> },
            { key: 'kind', label: t('Art'), align: 'left', value: e => e.kind, render: e => <span className="badge">{t(e.kind)}</span>, hideSm: true },
            { key: 'name', label: 'Name', align: 'left', value: e => e.name, render: e => <span className="name">{t(e.name)}</span> },
            { key: 'taxable', label: t('Steuerpflichtig'), value: e => e.taxable, render: e => (e.kind === 'Abgleich' ? '' : eur(e.taxable)), hideSm: true },
            { key: 'used', label: t('Freibetrag genutzt'), value: e => e.used, render: e => (Math.abs(e.used) < 0.005 ? <span className="muted">·</span> : signed(-e.used)) },
            { key: 'remaining', label: t('Rest danach'), value: e => e.remaining, render: e => eur(e.remaining) },
            { key: 'tax', label: t('Steuer'), value: e => e.tax, render: e => (Math.abs(e.tax) < 0.005 ? <span className="muted">·</span> : <span className={tone(-e.tax)}>{eur(e.tax)}</span>), hideSm: true },
            { key: 'exact', label: t('Quelle'), align: 'left', value: e => (e.exact ? 1 : 0), render: e => <span className="muted">{e.exact ? t('Beleg') : t('geschätzt')}</span>, hideSm: true },
          ]} />
        </Card>

        {pots && (
          <Card title={t('Verlusttöpfe')}>
            <div className="hero-stats">
              <Stat label={t('Aktien')} value={eur(pots.stock)} sub={t('verrechenbar mit Aktiengewinnen')} />
              <Stat label={t('Allgemein')} value={eur(pots.other)} sub={t('verrechenbar mit allen Erträgen')} />
              <Stat label={t('Quellensteuer')} value={eur(pots.wht)} sub={t('anrechenbar')} />
              <Stat label={t('Stand')} value={day(pots.date)} sub={t('laut letztem Beleg')} />
            </div>
          </Card>
        )}

        <Card title={t('Planung {year}', { year: planYear })} action={<button className="chip" onClick={setAllowance}>{t('Freistellungsauftrag {amount}', { amount: eur(allowance) })}</button>}>
          <div className="hero-stats">
            <Stat big label={t('Erwartete steuerpflichtige Erträge')} value={eur(plan.total)} sub={t('bei {amount} Freistellungsauftrag', { amount: eur(allowance) })} />
            <Stat label={t('Vorabpauschale im Januar')} value={eur(plan.prepaymentTotal)} sub={t('Basiszins {rate} für {year}', { rate: pct(plan.rate), year: planYear - 1 })} />
            <Stat label={t('Steuer darauf im Januar')} value={eur(plan.prepaymentTax)} sub={plan.prepaymentTax > 0.005 ? t('wird vom Verrechnungskonto abgebucht') : t('durch Freibetrag und Verlusttopf gedeckt')} />
            <Stat label={t('Dividenden')} value={eur(plan.dividendTotal)} sub={t('nach Teilfreistellung')} />
            <Stat label={t('Zinsen')} value={eur(plan.interestTotal)} />
            <Stat label={plan.balance >= 0 ? t('Bleibt ungenutzt') : t('Liegt über dem Freibetrag')} value={<span className={plan.balance >= 0 ? '' : 'neg'}>{eur(Math.abs(plan.balance))}</span>} sub={plan.balance < 0 ? t('rund {amount} Steuer', { amount: eur(plan.tax) }) : plan.potUsed > 0.005 ? t('{amount} deckt der Verlusttopf', { amount: eur(plan.potUsed) }) : undefined} />
          </div>
          <div style={{ marginTop: 16 }}><EChart option={planBars} height={260} /></div>
          <Legend items={[{ name: t('Vorabpauschale'), color: SERIES[0] }, { name: t('Dividenden'), color: SERIES[1] }, { name: t('Zinsen'), color: SERIES[2] }]} />
          <div className="plan-notes">
            <p><b>{t('Wann er aufgebraucht ist:')}</b> {plan.exhaustedMonth === null ? t('Voraussichtlich gar nicht, am Jahresende bleiben rund {amount} übrig.', { amount: eur(plan.balance) }) : plan.exhaustedMonth === 0 && plan.prepaymentTotal >= allowance ? t('Schon im Januar, allein durch die Vorabpauschale deiner thesaurierenden Fonds ({amount}).', { amount: eur(plan.prepaymentTotal) }) : t('Voraussichtlich im {month}.', { month: t(['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][plan.exhaustedMonth]) })}</p>
            <p><b>{t('Nur mit Dividenden ausnutzen:')}</b> {afterPrepayment <= 0
              ? t('Das geht mit dem jetzigen Depot nicht. Vorabpauschale und Zinsen ({amount}) übersteigen den Freibetrag schon für sich, jede Dividende wird voll besteuert.', { amount: eur(plan.prepaymentTotal + plan.interestTotal) })
              : plan.dividendTotal > afterPrepayment
                ? t('Nach Vorabpauschale und Zinsen bleiben {left} für Dividenden. Erwartet werden {expected} steuerpflichtig, das sind {over} zu viel.', { left: eur(afterPrepayment), expected: eur(plan.dividendTotal), over: eur(plan.dividendTotal - afterPrepayment) })
                : t('Nach Vorabpauschale und Zinsen bleiben {left} für Dividenden. Erwartet werden {expected} steuerpflichtig, es fehlen also {short}. Das entspricht rund {stocks} zusätzlicher Bruttodividende aus Aktien oder {funds} aus ausschüttenden Aktienfonds.', { left: eur(afterPrepayment), expected: eur(plan.dividendTotal), short: eur(afterPrepayment - plan.dividendTotal), stocks: eur((afterPrepayment - plan.dividendTotal)), funds: eur((afterPrepayment - plan.dividendTotal) / 0.7) })}</p>
            {plan.balance > 0 && <p><b>{t('Rest nutzen ohne Dividenden:')}</b> {t('Du könntest Kursgewinne von rund {stocks} bei Aktien oder {funds} bei Aktienfonds steuerfrei realisieren und direkt wieder kaufen.', { stocks: eur(plan.balance), funds: eur(plan.balance / 0.7) })}</p>}
          </div>
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="prepay-table">
              <thead><tr><th className="left">{t('Fonds')}</th><th className="left hide-sm">{t('Fondsart und steuerfreier Anteil')}</th><th className="hide-sm">{t('Anteile')}</th><th className="hide-sm">{t('je Anteil')}</th><th className="hide-sm">{t('Vorabpauschale')}</th><th>{t('Steuerpflichtig')}</th></tr></thead>
              <tbody>{plan.prepayments.map(v => <tr key={v.isin}><td className="left name">{v.name}{v.capped && <small>{t('auf den Jahresgewinn begrenzt')}</small>}<div className="only-sm kind-sm">{kindPick(v)}</div></td><td className="left hide-sm">{kindPick(v)}</td><td className="num hide-sm">{v.shares.toLocaleString(locale, { maximumFractionDigits: 2 })}</td><td className="num hide-sm">{eur(v.perShare)}</td><td className="num hide-sm">{eur(v.amount)}</td><td className="num">{eur(v.taxable)}</td></tr>)}</tbody>
            </table>
          </div>
          {plan.prepayments.length === 0 && <p className="empty">{t('Für {prev} fällt voraussichtlich keine Vorabpauschale an.', { prev: planYear - 1 })}</p>}
          <div className="explain">
            <div>
              <h4>{t('So wird gerechnet')}</h4>
              <ol>
                <li>{t('Kurs am 1. Januar {prev} mal Basiszins {rate} mal 70 %. Das ist der Basisertrag je Anteil.', { prev: planYear - 1, rate: pct(plan.rate) })}</li>
                <li>{t('Höchstens aber der tatsächliche Kursgewinn im Jahr. Ausschüttungen werden abgezogen. Liegt der Fonds am Jahresende im Minus, entfällt die Vorabpauschale.')}</li>
                <li>{t('Für Anteile, die du erst {prev} gekauft hast, zählt nur ein Zwölftel je Monat ab dem Kaufmonat.', { prev: planYear - 1 })}</li>
                <li>{t('Je nach Fondsart bleibt ein Teil steuerfrei, bei Aktienfonds 30 %. Das ist die Prozentzahl hinter der Fondsart.')}</li>
                <li>{t('Vom Rest geht zuerst der allgemeine Verlusttopf ab ({pot}), dann der Freistellungsauftrag ({allowance}). Was übrig bleibt, wird mit {tax} besteuert.', { pot: eur(plan.pot), allowance: eur(allowance), tax: (TAX_RATE * 100).toLocaleString(locale, { maximumFractionDigits: 3 }) + ' %' })}</li>
              </ol>
            </div>
            <div>
              <h4>{t('Das ist eine Schätzung. Was sie nicht weiß:')}</h4>
              <ul>
                <li>{t('Den Kurs am 31. Dezember. Bis dahin wird mit dem heutigen Kurs gerechnet, die Zahl ändert sich also noch.')}</li>
                {guessed && <li>{t('Die Fondsart. Sie ist aus dem Namen geraten, die Bank nutzt die amtliche Einstufung. Stell sie in der Tabelle richtig ein.')}</li>}
                <li>{pots ? t('Den aktuellen Verlusttopf. Verwendet wird der Stand vom letzten Beleg ({date}).', { date: day(pots.date) }) : t('Deinen Verlusttopf. Auf den Belegen stand bisher keiner, gerechnet wird ohne.')}</li>
                <li>{t('Welche Bank was verrechnet. Verlusttopf und Freistellungsauftrag gelten je Bank, hier ist alles in einem Betrag zusammengefasst.')}</li>
                <li>{t('Den amtlichen Rücknahmepreis. Gerechnet wird mit Börsenkursen, das weicht meist nur um Cent ab.')}</li>
                <li>{t('Kirchensteuer und Verkäufe einzelner Anteile im laufenden Jahr sind nicht berücksichtigt.')}</li>
              </ul>
            </div>
          </div>
          <p className="notice" style={{ marginTop: 12 }}>{t('Gebucht wird die Vorabpauschale für {prev} Anfang Januar {year}. Maßgeblich ist die Abrechnung deiner Bank. Dividenden und Zinsen sind aus den letzten zwölf Monaten hochgerechnet. Keine Steuerberatung.', { prev: planYear - 1, year: planYear })}</p>
        </Card>
      </div>
    </>
  );
}
