import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rangeStartIndex, useStore } from '../store';
import { api } from '../api';
import { arrow, day, eur, eur0, SERIES, signed, tone } from '../format';
import { BrandIcon, Card, DataTable, Legend, LineChart, Stat, Tabs, type Measure } from '../ui';
import { T } from '../theme';
import { parseOutbank, type CsvAccount } from '../../shared/outbank';
import { Milestones } from '../milestones';
import { Top } from '../main';
import { confirmAction, toast } from '../feedback';
import { locale, t, tn } from '../i18n';

interface Account { uid: string; bank: string; name: string; iban: string; currency: string; balance: number | null; balance_at: number | null; valid_until: number; synced_at: number | null; status: 'ok' | 'error' | 'expired' }
interface Tx { id: string; account: string; date: string; amount: number; currency: string; party: string; text: string; pending: number }
interface BankState { configured: boolean; accounts: Account[]; transactions: Tx[] }

/** One account of a picked CSV file with what the user can still set before importing. */
interface Draft { acc: CsvAccount; bank: string; name: string; balance: string; /** Balance before the first row; empty means it follows from today's balance. */ start: string }
const localText = (v: number) => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',');
/** What a draft amounts to: the balance before the first row, the lowest point, and what the file does not explain. */
function settle(d: Draft) {
  const end = localNumber(d.balance), start = d.start.trim() ? localNumber(d.start) : end - d.acc.sum;
  return { end, start, low: start + d.acc.low, gap: Math.round((end - start - d.acc.sum) * 100) / 100, ok: Number.isFinite(end) && Number.isFinite(start) };
}
const localNumber = (v: string) => { const s = v.replace(/[^\d.,-]/g, ''); return s ? Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) : NaN; };
const stamp = (ms: number) => new Date(ms).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const iban = (v: string) => v.replace(/(.{4})/g, '$1 ').trim();
const span = (from: string, to: string) => { const out: string[] = []; for (let d = Date.parse(from); d <= Date.parse(to); d += 864e5) out.push(new Date(d).toISOString().slice(0, 10)); return out; };

/**
 * Daily balance of the given accounts: today's balance minus everything booked since. An account counts from its first
 * booked transaction on, what it held before is unknown; `partial` lists the accounts that did not start empty.
 */
function cashHistory(accounts: Account[], tx: Tx[], today: string) {
  const per = accounts.map(a => {
    const byDay = new Map<string, number>();
    let first = today, sum = 0, any = false;
    for (const t of tx) {
      if (t.account !== a.uid || t.pending) continue;
      byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.amount);
      sum += t.amount; any = true;
      if (t.date < first) first = t.date;
    }
    return { a, byDay, first, any, opening: (a.balance ?? 0) - sum };
  }).filter(p => p.any || p.a.balance);
  if (!per.length) return null;
  const days = span(per.reduce((min, p) => (p.first < min ? p.first : min), today), today);
  const values = new Array<number>(days.length).fill(0);
  for (const p of per) {
    let bal = p.a.balance ?? 0;
    for (let i = days.length - 1; i >= 0 && days[i] >= p.first; i--) { values[i] += bal; bal -= p.byDay.get(days[i]) ?? 0; }
  }
  return { days, values, partial: per.filter(p => p.any && Math.abs(p.opening) > 100).map(p => ({ account: p.a, first: p.first })) };
}

export default function Bank() {
  const s = useStore();
  const [data, setData] = useState<BankState | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<'' | 'sync' | 'connect' | 'finish' | 'csv'>('');
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(200);
  const [only, setOnly] = useState('all');
  const load = () => api<BankState>('/bank').then(d => { setData(d); setErr(''); }, e => setErr(e.message));

  useEffect(() => {
    // The bank sends the browser back with a code, which is exchanged once and then dropped.
    const raw = sessionStorage.getItem('depot.bank.result');
    if (!raw) { load(); return; }
    sessionStorage.removeItem('depot.bank.result');
    const res = JSON.parse(raw) as { code?: string; state?: string; error?: string };
    if (res.error || !res.code) { toast(res.error ? t('Die Freigabe wurde nicht erteilt.') : t('Die Bank hat keine Freigabe zurückgegeben.'), 'error'); load(); return; }
    setBusy('finish');
    api('/bank/session', { method: 'POST', json: { code: res.code, state: res.state } })
      .then(() => toast(t('Konto verbunden')), e => toast(e.message, 'error'))
      .finally(() => { setBusy(''); load(); });
  }, []);

  const connect = () => {
    setBusy('connect');
    api<{ url: string }>('/bank/connect', { method: 'POST', json: { bank: 'C24' } }).then(r => { location.href = r.url; }, e => { toast(e.message, 'error'); setBusy(''); });
  };
  const sync = () => {
    setBusy('sync');
    api<{ failed: number }>('/bank/sync', { method: 'POST', json: {} })
      .then(r => toast(r.failed ? t('Der Abruf ist fehlgeschlagen.') : t('Konto aktualisiert'), r.failed ? 'error' : 'ok'), e => toast(e.message, 'error'))
      .finally(() => { setBusy(''); load(); });
  };
  const remove = async (a: Account) => {
    if (!(await confirmAction(t('Konto trennen'), a.uid.startsWith('csv-') ? t('„{name}“ und die importierten Umsätze werden gelöscht.', { name: t(a.name) }) : a.uid === 'tr-verrechnung' || a.uid.startsWith('scalable-') ? t('„{name}“ wird entfernt und die gespeicherten Umsätze werden gelöscht. Beim nächsten Sync kommt es wieder.', { name: t(a.name) }) : t('„{name}“ wird getrennt, die Freigabe bei der Bank beendet und die gespeicherten Umsätze werden gelöscht.', { name: t(a.name) }), t('Trennen')))) return;
    api('/bank/accounts/' + a.uid, { method: 'DELETE' }).then(() => { toast(t('Konto getrennt')); load(); }, e => toast(e.message, 'error'));
  };

  const pickCsv = async (files: FileList | null) => {
    if (!files?.length) return;
    const found: Draft[] = [];
    for (const f of Array.from(files)) {
      try {
        for (const acc of parseOutbank(await f.text())) {
          if (found.some(d => d.acc.uid === acc.uid)) continue;
          const known = data?.accounts.find(a => a.uid === acc.uid);
          found.push({ acc, bank: known?.bank ?? acc.bank, name: known?.name ?? t('Konto …{n}', { n: acc.uid.slice(-4) }), balance: known?.balance != null ? localText(known.balance) : '0', start: '' });
        }
      } catch (e) { toast(`${f.name}: ${t((e as Error).message)}`, 'error'); }
    }
    if (file.current) file.current.value = '';
    if (found.length) setDrafts(found.sort((a, b) => a.acc.first.localeCompare(b.acc.first)));
  };
  const setDraft = (uid: string, change: Partial<Draft>) => setDrafts(ds => ds && ds.map(d => (d.acc.uid === uid ? { ...d, ...change } : d)));
  const draftsOk = !!drafts?.every(d => d.name.trim() && settle(d).ok);
  const importCsv = async () => {
    if (!drafts || !draftsOk) return;
    setBusy('csv');
    try {
      for (const d of drafts) {
        const { end, gap } = settle(d);
        // What the file does not explain is booked as one labelled row after its last entry, so start and end both hold.
        const rows = Math.abs(gap) > 0.005 ? [...d.acc.rows, { id: d.acc.uid + ':ausgleich', date: d.acc.last, amount: gap, party: t('Ausgleich'), text: t('Nicht in der Datei enthalten') }] : d.acc.rows;
        await api('/bank/push', { method: 'POST', json: { uid: d.acc.uid, bank: d.bank.trim(), name: d.name.trim(), iban: d.acc.iban, balance: end, transactions: rows } });
      }
      toast(drafts.length === 1 ? t('Konto importiert') : t('{n} Konten importiert', { n: drafts.length }));
      setDrafts(null);
    } catch (e) { toast((e as Error).message, 'error'); }
    setBusy('');
    load();
  };

  const accounts = data?.accounts ?? [];
  const picked = accounts.find(a => a.uid === only);
  // Stats, chart and list follow the chosen account; the list of connected accounts always shows all of them.
  const scope = useMemo(() => (picked ? [picked] : accounts), [picked, accounts]);
  const tx = useMemo(() => (picked ? (data?.transactions ?? []).filter(t => t.account === picked.uid) : data?.transactions ?? []), [data, picked]);
  const cash = scope.reduce((sum, a) => sum + (a.balance ?? 0), 0);
  const allCash = accounts.reduce((sum, a) => sum + (a.balance ?? 0), 0);
  const depot = s.all.value.length ? s.all.value[s.all.value.length - 1] : 0;
  const month = useMemo(() => {
    const cut = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    let inflow = 0, outflow = 0;
    for (const t of tx) if (t.date >= cut && !t.pending) t.amount > 0 ? (inflow += t.amount) : (outflow += t.amount);
    return { inflow, outflow };
  }, [tx]);

  // Both charts follow the range switch; the day before the range is the first one shown.
  const cut = useMemo(() => { const i = rangeStartIndex(s.all, s.range); return i < 0 ? '' : s.all.days[i]; }, [s.all, s.range]);
  const history = useMemo(() => {
    const h = cashHistory(scope, tx, s.today);
    if (!h) return null;
    const from = Math.max(0, h.days.findIndex(d => d >= cut));
    return h.days.length - from > 2 ? { days: h.days.slice(from), values: h.values.slice(from) } : null;
  }, [tx, scope, s.today, cut]);

  // Total wealth: cash of all accounts below, the depot on top, and what of the depot was paid in.
  const wealthAll = useMemo(() => {
    const m = s.all, h = picked ? null : cashHistory(accounts, data?.transactions ?? [], s.today);
    if (!h || !m.days.length) return null;
    const days = span(h.days[0] < m.days[0] ? h.days[0] : m.days[0], s.today);
    const cashAt = new Map(h.days.map((d, i) => [d, h.values[i]]));
    const last = m.days.length - 1;
    const cash: number[] = [], depot: number[] = [], paid: number[] = [];
    for (const d of days) {
      const i = d > m.days[last] ? last : m.index.get(d) ?? -1;
      cash.push(cashAt.get(d) ?? 0);
      depot.push(i < 0 ? 0 : m.value[i]);
      paid.push(i < 0 ? 0 : m.invested[i]);
    }
    return { days, cash, depot, paid, partial: h.partial };
  }, [s.all, s.today, accounts, data, picked]);
  // The chart follows the range switch, the milestones always look at everything.
  const wealth = useMemo(() => {
    if (!wealthAll) return null;
    const from = Math.max(0, wealthAll.days.findIndex(d => d >= cut));
    if (wealthAll.days.length - from < 3) return null;
    return { days: wealthAll.days.slice(from), cash: wealthAll.cash.slice(from), depot: wealthAll.depot.slice(from), paid: wealthAll.paid.slice(from), partial: wealthAll.partial.filter(p => p.first > wealthAll.days[from]) };
  }, [wealthAll, cut]);
  const wealthSeries = useMemo(() => wealth && [
    { name: t('Guthaben'), data: wealth.cash, color: SERIES[1], area: true, stack: 'wealth' },
    { name: t('Depot'), data: wealth.depot, color: SERIES[0], area: true, stack: 'wealth' },
    { name: t('Guthaben + investiert'), data: wealth.cash.map((c, i) => c + wealth.paid[i]), color: T.soft, dashed: true },
  ], [wealth]);
  const wealthTip = useCallback((i: number) => {
    if (!wealth) return [];
    const gain = wealth.depot[i] - wealth.paid[i];
    return [
      { color: T.text, name: t('Gesamtvermögen'), value: eur(wealth.cash[i] + wealth.depot[i]) },
      { color: SERIES[0], name: t('Depot'), value: eur(wealth.depot[i]) },
      { color: SERIES[1], name: t('Guthaben'), value: eur(wealth.cash[i]) },
      { color: T.soft, name: t('Im Depot investiert'), value: eur(wealth.paid[i]) },
      { color: gain < 0 ? T.bad : T.good, name: t('Kursgewinn'), value: signed(gain) },
    ];
  }, [wealth]);
  const wealthSpan = (i0: number, i1: number): Measure[] => {
    if (!wealth) return [];
    const at = (i: number) => wealth.cash[i] + wealth.depot[i], d = at(i1) - at(i0);
    const dDepot = wealth.depot[i1] - wealth.depot[i0], dCash = wealth.cash[i1] - wealth.cash[i0];
    return [
      { label: t('Gesamtvermögen'), value: `${eur0(at(i0))} → ${eur0(at(i1))}` },
      { label: t('Veränderung'), value: arrow(d) + signed(d), tone: tone(d) },
      { label: t('Depot'), value: signed(dDepot), tone: tone(dDepot) },
      { label: t('Guthaben'), value: signed(dCash), tone: tone(dCash) },
    ];
  };

  const historySeries = useMemo(() => (history ? [{ name: t('Kontostand'), data: history.values, color: SERIES[1], area: true }] : []), [history]);
  const needle = q.trim().toLowerCase();
  const rows = needle ? tx.filter(r => (t(r.party) + ' ' + t(r.text)).toLowerCase().includes(needle)) : tx;
  const multi = accounts.length > 1 && !picked;
  // Two banks can both have a "Tagesgeld"; the bank is added only where a name would otherwise be ambiguous.
  const label = (a: Account) => (accounts.filter(o => o.name === a.name).length > 1 ? `${t(a.name)} (${a.bank.replace(/ (Capital|Bank)$/, '')})` : t(a.name));
  const nameOf = (uid: string) => { const a = accounts.find(o => o.uid === uid); return a ? label(a) : ''; };
  const stale = accounts.some(a => a.status === 'expired' || a.valid_until < Date.now());
  // Renewing is offered shortly before the consent runs out, not all the time.
  const renew = stale || accounts.some(a => a.valid_until < Date.now() + 14 * 864e5);

  return (
    <>
      <Top title={t('Bankkonto')} range={accounts.length > 0} filter={false} lead={accounts.length > 1 ? <Tabs value={picked ? only : 'all'} onChange={v => { setOnly(v); setShown(200); }} options={[{ id: 'all', label: t('Alle') }, ...accounts.map(a => ({ id: a.uid, label: <span className="tab-icon"><BrandIcon name={a.bank} fallback="wallet" />{label(a)}</span> }))]} /> : undefined}>
        <input ref={file} type="file" accept=".csv,text/csv" multiple hidden onChange={e => pickCsv(e.target.files)} />
        {data && s.status === 'ready' && <button className="btn" disabled={!!busy} onClick={() => file.current?.click()}>{t('CSV importieren')}</button>}
        {accounts.length > 0 && <button className={'btn' + (busy === 'sync' ? ' busy' : '')} disabled={!!busy} onClick={sync}>{busy === 'sync' ? t('Aktualisiere …') : t('Aktualisieren')}</button>}
        {data?.configured && s.status === 'ready' && (!accounts.length || renew) && <button className={'btn' + (accounts.length ? '' : ' primary') + (busy === 'connect' ? ' busy' : '')} disabled={!!busy} onClick={connect}>{accounts.length ? t('Freigabe erneuern') : t('C24 verbinden')}</button>}
      </Top>
      {drafts && (
        <Card title={t('CSV-Import')} className="csv-import">
          <p className="soft">{t('Für alte Konten, die sich nicht mehr verbinden lassen. Die Datei enthält nur Umsätze, keinen Kontostand: Trag ein, was heute auf dem Konto liegt, bei einem aufgelösten Konto 0. Beginnt die Datei später als das Konto, gehört auch der Stand vor dem ersten Umsatz dazu.')}</p>
          <div className="csv-drafts">
            {drafts.map(d => {
              const known = accounts.some(a => a.uid === d.acc.uid), st = settle(d), need = Math.max(0, -d.acc.low);
              return (
                <div key={d.acc.uid} className="csv-draft">
                  <BrandIcon name={d.bank} fallback="wallet" />
                  <div className="csv-fields">
                    <label>{t('Name')}<input value={d.name} maxLength={60} onChange={e => setDraft(d.acc.uid, { name: e.target.value })} /></label>
                    <label>{t('Bank')}<input value={d.bank} maxLength={60} onChange={e => setDraft(d.acc.uid, { bank: e.target.value })} /></label>
                    <label>{t('Kontostand heute')}<input value={d.balance} inputMode="decimal" className="num" onChange={e => setDraft(d.acc.uid, { balance: e.target.value })} /></label>
                    <label>{t('Stand vor dem ersten Umsatz')}<input value={d.start} inputMode="decimal" className="num" placeholder={Number.isFinite(st.end) ? localText(st.end - d.acc.sum) : ''} onChange={e => setDraft(d.acc.uid, { start: e.target.value })} /></label>
                  </div>
                  <small>{d.acc.iban ? <span className="num bank-iban">{iban(d.acc.iban)}</span> : null}<span>{d.acc.rows.length === 1 ? t('{n} Umsatz, {from} bis {to}', { n: 1, from: day(d.acc.first), to: day(d.acc.last) }) : t('{n} Umsätze, {from} bis {to}', { n: d.acc.rows.length, from: day(d.acc.first), to: day(d.acc.last) })}</span><span>{t('Summe der Umsätze {sum}', { sum: signed(d.acc.sum) })}</span>{known ? <span>{t('ersetzt den bisherigen Import')}</span> : null}</small>
                  {st.ok && st.low < -0.005 && <p className="csv-warn">{tn('Mit diesen Werten läge das Konto zeitweise im Minus, am tiefsten bei {low} am {day}. War es das nicht, fehlt der Stand vor dem ersten Umsatz: Er muss mindestens {need} betragen haben. {button}', { low: eur(st.low), day: day(d.acc.lowDay), need: eur(need), button: <button type="button" className="chip" onClick={() => setDraft(d.acc.uid, { start: localText(need) })}>{t('{need} eintragen', { need: eur(need) })}</button> })}</p>}
                  {st.ok && Math.abs(st.gap) > 0.005 && <p className="csv-warn">{t('Anfang, Umsätze und heutiger Stand gehen nicht auf. Die fehlenden {gap} werden als Zeile „Ausgleich“ am {day} gebucht, dem Tag des letzten Umsatzes.', { gap: signed(st.gap), day: day(d.acc.last) })}</p>}
                </div>
              );
            })}
          </div>
          <div className="csv-actions">
            <button className={'btn primary' + (busy === 'csv' ? ' busy' : '')} disabled={!!busy || !draftsOk} onClick={importCsv}>{busy === 'csv' ? t('Importiere …') : drafts.length === 1 ? t('Konto importieren') : t('{n} Konten importieren', { n: drafts.length })}</button>
            <button className="btn" disabled={!!busy} onClick={() => setDrafts(null)}>{t('Abbrechen')}</button>
          </div>
        </Card>
      )}
      {err ? <Card><p className="empty">{err}</p></Card> : !data || busy === 'finish' ? <Card><p className="empty">{busy === 'finish' ? t('Konto wird verbunden, die Umsätze werden geladen …') : t('Lädt …')}</p></Card> : !accounts.length ? (
        <Card title={t('Bankkonto verbinden')}>
          <p className="soft">{t('Depot zeigt Kontostand und Umsätze deines C24-Kontos und rechnet das Guthaben in dein Gesamtvermögen ein. Die Freigabe erteilst du direkt bei C24, Depot sieht deine Zugangsdaten nicht. Sie gilt für eine begrenzte Zeit und lässt sich jederzeit beenden. Alte Konten kommen über „CSV importieren“ aus einem Outbank-Export dazu.')}</p>
          {!data.configured && <p className="notice" style={{ marginTop: 12 }}>{t('Die Bankanbindung ist auf diesem Server noch nicht eingerichtet.')}</p>}
        </Card>
      ) : (
        <div className="stack">
          <Card>
            <div className="hero-stats four">
              <Stat label={t('Kontostand')} value={eur(cash)} sub={scope.some(a => a.balance_at) ? t('Stand {time}', { time: stamp(Math.max(...scope.map(a => a.balance_at ?? 0))) }) : t('noch nicht abgerufen')} />
              <Stat label={t('Depotwert')} value={eur(depot)} sub={t('alle Portfolios')} />
              <Stat label={t('Gesamtvermögen')} value={eur(allCash + depot)} sub={depot + allCash > 0 ? t(picked ? '{pct} % Guthaben, alle Konten' : '{pct} % Guthaben', { pct: Math.round((allCash / (allCash + depot)) * 100) }) : undefined} />
              <Stat label={t('Letzte 30 Tage')} value={<span className={tone(month.inflow + month.outflow)}>{signed(month.inflow + month.outflow)}</span>} sub={t('{in} ein · {out} aus', { in: eur(month.inflow), out: eur(-month.outflow) })} />
            </div>
            {stale && <p className="notice" style={{ marginTop: 14 }}>{t('Die Freigabe bei der Bank ist abgelaufen. Erneuere sie, damit wieder Umsätze ankommen.')}</p>}
          </Card>
          {wealth && wealthSeries && (
            <Card title={t('Gesamtvermögen')}>
              <LineChart title={t('Gesamtvermögen')} days={wealth.days} series={wealthSeries} kind="eur" height={320} tipRows={wealthTip} measure={wealthSpan} />
              <Legend items={[{ name: t('Depot'), color: SERIES[0] }, { name: t('Guthaben'), color: SERIES[1] }, { name: t('Guthaben + investiert'), color: T.soft }]} />
              <p className="chart-note">{t('Die Oberkante ist dein Gesamtvermögen. Die gestrichelte Linie zeigt Guthaben plus das im Depot investierte Geld, der Abstand zur Oberkante ist der Kursgewinn.')}{wealth.partial.map(p => ' ' + t('„{name}“ zählt erst ab dem {day}, ältere Umsätze liefert die Bank nicht.', { name: label(p.account), day: day(p.first) })).join('')}</p>
            </Card>
          )}
          {wealthAll && <Milestones wealth={wealthAll} notes={wealthAll.partial.filter(p => p.first > wealthAll.days[0]).map(p => t('„{name}“ zählt erst ab dem {day}.', { name: label(p.account), day: day(p.first) }))} />}
          {history && <Card title={t('Kontostand')}><LineChart title={t('Kontostand')} days={history.days} series={historySeries} kind="eur" height={240} /></Card>}
          <Card title={t('Umsätze')} action={<input className="bank-search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Umsätze durchsuchen')} aria-label={t('Umsätze durchsuchen')} />}>
            <DataTable rows={rows.slice(0, shown)} rowKey={r => r.id} initialSort="date" empty={needle ? t('Kein Umsatz passt zur Suche') : t('Noch keine Umsätze')} columns={[
              { key: 'date', label: t('Datum'), align: 'left', value: r => r.date, render: r => <span className="num">{day(r.date)}</span> },
              { key: 'party', label: t('Empfänger / Absender'), align: 'left', value: r => r.party || r.text, render: r => <div className="bank-row"><b>{t(r.party) || t(r.text) || t('Umsatz')}{r.pending ? <span className="pill">{t('vorgemerkt')}</span> : null}</b>{(r.party && r.text) || multi ? <small>{[multi ? nameOf(r.account) : '', r.party ? t(r.text) : ''].filter(Boolean).join(' · ')}</small> : null}</div> },
              { key: 'amount', label: t('Betrag'), value: r => r.amount, render: r => <span className={'num ' + tone(r.amount)}>{signed(r.amount)}</span> },
            ]} />
            {rows.length > shown && <div className="bank-more"><button className="chip" onClick={() => setShown(shown + 400)}>{t('Ältere Umsätze zeigen ({n})', { n: rows.length - shown })}</button></div>}
          </Card>
          <Card title={accounts.length > 1 ? t('Verbundene Konten') : t('Verbundenes Konto')}>
            <div className="bank-accounts">
              {accounts.map(a => (
                <div key={a.uid} className="bank-account">
                  <BrandIcon name={a.bank} fallback="wallet" /><div><b>{t(a.name)}</b>{a.bank && <small>{a.bank}</small>}{a.iban && <small className="num bank-iban">{iban(a.iban)}</small>}</div>
                  <div className="bank-meta">
                    <span className="num">{a.balance == null ? '–' : eur(a.balance)}</span>
                    <small>{a.uid.startsWith('csv-') ? t('Aus einem CSV-Import') : a.uid === 'tr-verrechnung' ? t('Über den Trade-Republic-Sync') : a.uid.startsWith('scalable-') ? t('Über das Scalable-Sync-Skript') : a.status === 'expired' || a.valid_until < Date.now() ? t('Freigabe abgelaufen') : a.status === 'error' ? t('Letzter Abruf fehlgeschlagen') : t('Freigabe bis {day}', { day: day(new Date(a.valid_until).toISOString()) })}{a.synced_at ? ' · ' + t(a.uid.startsWith('csv-') ? 'importiert {time}' : 'abgerufen {time}', { time: stamp(a.synced_at) }) : ''}</small>
                  </div>
                  <button className="chip" onClick={() => remove(a)}>{a.uid.startsWith('csv-') ? t('Löschen') : t('Trennen')}</button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
