import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { api } from '../api';
import { day, eur, SERIES, signed, tone } from '../format';
import { Card, DataTable, LineChart, Stat, Tabs } from '../ui';
import { Top } from '../main';
import { confirmAction, toast } from '../feedback';

interface Account { uid: string; bank: string; name: string; iban: string; currency: string; balance: number | null; balance_at: number | null; valid_until: number; synced_at: number | null; status: 'ok' | 'error' | 'expired' }
interface Tx { id: string; account: string; date: string; amount: number; currency: string; party: string; text: string; pending: number }
interface BankState { configured: boolean; accounts: Account[]; transactions: Tx[] }

const stamp = (ms: number) => new Date(ms).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const iban = (v: string) => v.replace(/(.{4})/g, '$1 ').trim();

export default function Bank() {
  const s = useStore();
  const [data, setData] = useState<BankState | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<'' | 'sync' | 'connect' | 'finish'>('');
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
    if (res.error || !res.code) { toast(res.error ? 'Die Freigabe wurde nicht erteilt.' : 'Die Bank hat keine Freigabe zurückgegeben.', 'error'); load(); return; }
    setBusy('finish');
    api('/bank/session', { method: 'POST', json: { code: res.code, state: res.state } })
      .then(() => toast('Konto verbunden'), e => toast(e.message, 'error'))
      .finally(() => { setBusy(''); load(); });
  }, []);

  const connect = () => {
    setBusy('connect');
    api<{ url: string }>('/bank/connect', { method: 'POST', json: { bank: 'C24' } }).then(r => { location.href = r.url; }, e => { toast(e.message, 'error'); setBusy(''); });
  };
  const sync = () => {
    setBusy('sync');
    api<{ failed: number }>('/bank/sync', { method: 'POST', json: {} })
      .then(r => toast(r.failed ? 'Der Abruf ist fehlgeschlagen.' : 'Konto aktualisiert', r.failed ? 'error' : 'ok'), e => toast(e.message, 'error'))
      .finally(() => { setBusy(''); load(); });
  };
  const remove = async (a: Account) => {
    if (!(await confirmAction('Konto trennen', a.uid === 'tr-verrechnung' || a.uid === 'scalable-verrechnung' ? `„${a.name}“ wird entfernt und die gespeicherten Umsätze werden gelöscht. Beim nächsten Sync kommt es wieder.` : `„${a.name}“ wird getrennt, die Freigabe bei der Bank beendet und die gespeicherten Umsätze werden gelöscht.`, 'Trennen'))) return;
    api('/bank/accounts/' + a.uid, { method: 'DELETE' }).then(() => { toast('Konto getrennt'); load(); }, e => toast(e.message, 'error'));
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

  // The balance of earlier days follows from today's balance minus everything booked since.
  const history = useMemo(() => {
    const booked = tx.filter(t => !t.pending);
    if (!booked.length || !scope.length) return null;
    const first = booked[booked.length - 1].date, today = new Date().toISOString().slice(0, 10);
    const byDay = new Map<string, number>();
    for (const t of booked) byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.amount);
    const days: string[] = [];
    for (let d = Date.parse(first); d <= Date.parse(today); d += 864e5) days.push(new Date(d).toISOString().slice(0, 10));
    const values = new Array<number>(days.length);
    let bal = cash;
    for (let i = days.length - 1; i >= 0; i--) { values[i] = bal; bal -= byDay.get(days[i]) ?? 0; }
    return days.length > 2 ? { days, values } : null;
  }, [tx, scope, cash]);

  const needle = q.trim().toLowerCase();
  const rows = needle ? tx.filter(t => (t.party + ' ' + t.text).toLowerCase().includes(needle)) : tx;
  const multi = accounts.length > 1 && !picked;
  const nameOf = (uid: string) => accounts.find(a => a.uid === uid)?.name ?? '';
  const stale = accounts.some(a => a.status === 'expired' || a.valid_until < Date.now());
  // Renewing is offered shortly before the consent runs out, not all the time.
  const renew = stale || accounts.some(a => a.valid_until < Date.now() + 14 * 864e5);

  return (
    <>
      <Top title="Bankkonto" range={false} filter={false} lead={accounts.length > 1 ? <Tabs value={picked ? only : 'all'} onChange={v => { setOnly(v); setShown(200); }} options={[{ id: 'all', label: 'Alle' }, ...accounts.map(a => ({ id: a.uid, label: a.name }))]} /> : undefined}>
        {accounts.length > 0 && <button className={'btn' + (busy === 'sync' ? ' busy' : '')} disabled={!!busy} onClick={sync}>{busy === 'sync' ? 'Aktualisiere …' : 'Aktualisieren'}</button>}
        {data?.configured && s.status === 'ready' && (!accounts.length || renew) && <button className={'btn' + (accounts.length ? '' : ' primary') + (busy === 'connect' ? ' busy' : '')} disabled={!!busy} onClick={connect}>{accounts.length ? 'Freigabe erneuern' : 'C24 verbinden'}</button>}
      </Top>
      {err ? <Card><p className="empty">{err}</p></Card> : !data || busy === 'finish' ? <Card><p className="empty">{busy === 'finish' ? 'Konto wird verbunden, die Umsätze werden geladen …' : 'Lädt …'}</p></Card> : !accounts.length ? (
        <Card title="Bankkonto verbinden">
          <p className="soft">Depot zeigt Kontostand und Umsätze deines C24-Kontos und rechnet das Guthaben in dein Gesamtvermögen ein. Die Freigabe erteilst du direkt bei C24, Depot sieht deine Zugangsdaten nicht. Sie gilt für eine begrenzte Zeit und lässt sich jederzeit beenden.</p>
          {!data.configured && <p className="notice" style={{ marginTop: 12 }}>Die Bankanbindung ist auf diesem Server noch nicht eingerichtet.</p>}
        </Card>
      ) : (
        <div className="stack">
          <Card>
            <div className="hero-stats four">
              <Stat label="Kontostand" value={eur(cash)} sub={scope.some(a => a.balance_at) ? 'Stand ' + stamp(Math.max(...scope.map(a => a.balance_at ?? 0))) : 'noch nicht abgerufen'} />
              <Stat label="Depotwert" value={eur(depot)} sub="alle Portfolios" />
              <Stat label="Gesamtvermögen" value={eur(allCash + depot)} sub={depot + allCash > 0 ? `${Math.round((allCash / (allCash + depot)) * 100)} % Guthaben${picked ? ', alle Konten' : ''}` : undefined} />
              <Stat label="Letzte 30 Tage" value={<span className={tone(month.inflow + month.outflow)}>{signed(month.inflow + month.outflow)}</span>} sub={`${eur(month.inflow)} ein · ${eur(-month.outflow)} aus`} />
            </div>
            {stale && <p className="notice" style={{ marginTop: 14 }}>Die Freigabe bei der Bank ist abgelaufen. Erneuere sie, damit wieder Umsätze ankommen.</p>}
          </Card>
          {history && <Card title="Kontostand"><LineChart days={history.days} series={[{ name: 'Kontostand', data: history.values, color: SERIES[0], area: true }]} kind="eur" height={240} /></Card>}
          <Card title="Umsätze" action={<input className="bank-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Umsätze durchsuchen" aria-label="Umsätze durchsuchen" />}>
            <DataTable rows={rows.slice(0, shown)} rowKey={r => r.id} initialSort="date" empty={needle ? 'Kein Umsatz passt zur Suche' : 'Noch keine Umsätze'} columns={[
              { key: 'date', label: 'Datum', align: 'left', value: r => r.date, render: r => <span className="num">{day(r.date)}</span> },
              { key: 'party', label: 'Empfänger / Absender', align: 'left', value: r => r.party || r.text, render: r => <div className="bank-row"><b>{r.party || r.text || 'Umsatz'}{r.pending ? <span className="pill">vorgemerkt</span> : null}</b>{(r.party && r.text) || multi ? <small>{[multi ? nameOf(r.account) : '', r.party ? r.text : ''].filter(Boolean).join(' · ')}</small> : null}</div> },
              { key: 'amount', label: 'Betrag', value: r => r.amount, render: r => <span className={'num ' + tone(r.amount)}>{signed(r.amount)}</span> },
            ]} />
            {rows.length > shown && <div className="bank-more"><button className="chip" onClick={() => setShown(shown + 400)}>Ältere Umsätze zeigen ({rows.length - shown})</button></div>}
          </Card>
          <Card title={accounts.length > 1 ? 'Verbundene Konten' : 'Verbundenes Konto'}>
            <div className="bank-accounts">
              {accounts.map(a => (
                <div key={a.uid} className="bank-account">
                  <div><b>{a.name}</b>{a.bank && <small>{a.bank}</small>}{a.iban && <small className="num bank-iban">{iban(a.iban)}</small>}</div>
                  <div className="bank-meta">
                    <span className="num">{a.balance == null ? '–' : eur(a.balance)}</span>
                    <small>{a.uid === 'tr-verrechnung' ? 'Über den Trade-Republic-Sync' : a.uid === 'scalable-verrechnung' ? 'Über das Scalable-Sync-Skript' : a.status === 'expired' || a.valid_until < Date.now() ? 'Freigabe abgelaufen' : a.status === 'error' ? 'Letzter Abruf fehlgeschlagen' : `Freigabe bis ${day(new Date(a.valid_until).toISOString())}`}{a.synced_at ? ` · abgerufen ${stamp(a.synced_at)}` : ''}</small>
                  </div>
                  <button className="chip" onClick={() => remove(a)}>Trennen</button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
