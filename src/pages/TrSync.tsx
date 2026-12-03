import { useEffect, useRef, useState } from 'react';
import type { Activity } from '../../shared/types';
import { TR_HISTORY_UNTIL } from '../../shared/trsync';
import { useStore } from '../store';
import { eurPrice, ACT_LABEL, day, eur, num, signed, tone } from '../format';
import { Card } from '../ui';
import { api } from '../api';
import { toast } from '../feedback';
import { t } from '../i18n';

interface Preview { fresh: Activity[]; skipped: { id: string; date: string; title: string; subtitle: string; amount: number; reason: string }[]; known: number; total: number; cash: number | null }
const PHONE_KEY = 'depot.tr.phone';

/** Reads the Trade Republic timeline and adds what is missing here. Existing activities are never changed. */
export default function TrSync() {
  const s = useStore();
  const [connected, setConnected] = useState<boolean | null>(null);
  const [phone, setPhone] = useState(() => { try { return localStorage.getItem(PHONE_KEY) ?? ''; } catch { return ''; } });
  const [pin, setPin] = useState('');
  const [step, setStep] = useState<'idle' | 'login' | 'confirm' | 'code' | 'preview' | 'save'>('idle');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [showSkipped, setShowSkipped] = useState(false);
  const proc = useRef('');
  const alive = useRef(true);
  useEffect(() => { api<{ connected: boolean }>('/tr').then(r => setConnected(r.connected), () => setConnected(false)); return () => { alive.current = false; }; }, []);

  const fail = (e: any) => { setErr(e.message); setStep('idle'); };
  const loadPreview = async () => {
    setStep('preview'); setErr('');
    try {
      const p = await api<Preview>('/tr/preview', { method: 'POST', json: {} });
      setPreview(p);
      setPicked(new Set(p.fresh.filter(a => a.date.slice(0, 10) > TR_HISTORY_UNTIL).map(a => a.id)));
      setConnected(true); setStep('idle');
    } catch (e: any) {
      // 409 stands for an expired broker session, the form comes back.
      if ([t('Nicht bei Trade Republic angemeldet.'), t('Die Anmeldung bei Trade Republic ist abgelaufen. Melde dich neu an.')].includes(e.message)) setConnected(false);
      fail(e);
    }
  };
  const wait = async (withCode?: string) => {
    const until = Date.now() + 150_000;
    let send = withCode;
    while (alive.current && Date.now() < until) {
      const r = await api<{ status: 'pending' | 'code' | 'done' }>('/tr/poll', { method: 'POST', json: { processId: proc.current, code: send } });
      send = undefined;
      if (r.status === 'done') { setPin(''); setCode(''); return loadPreview(); }
      if (r.status === 'code') { setStep('code'); return; }
      await new Promise(res => setTimeout(res, 2000));
    }
    if (alive.current) fail(new Error(t('Die Anmeldung wurde nicht rechtzeitig bestätigt.')));
  };
  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(''); setStep('login'); setPreview(null);
    try {
      const r = await api<{ processId: string }>('/tr/login', { method: 'POST', json: { phone: phone.trim(), pin } });
      try { localStorage.setItem(PHONE_KEY, phone.trim()); } catch { /* private window */ }
      proc.current = r.processId;
      setStep('confirm');
      await wait();
    } catch (e2) { fail(e2); }
  };
  const save = async () => {
    if (!preview) return;
    const rows = preview.fresh.filter(a => picked.has(a.id));
    setStep('save'); setErr('');
    try {
      await api('/backups', { method: 'POST', json: { label: 'Vor dem Trade-Republic-Sync' } });
      const r = await api<{ added: number }>('/import', { method: 'POST', json: { activities: rows } });
      toast(r.added === 1 ? t('{n} Aktivität übernommen', { n: 1 }) : t('{n} Aktivitäten übernommen', { n: r.added }));
      await s.reload();
      s.refreshPrices();
      setPreview(null); setStep('idle');
    } catch (e) { fail(e); }
  };
  const forget = () => api('/tr', { method: 'DELETE' }).then(() => { setConnected(false); setPreview(null); toast(t('Von Trade Republic abgemeldet')); }, e => toast(e.message, 'error'));
  const toggle = (id: string) => setPicked(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const busy = step !== 'idle' && step !== 'code';
  const old = preview?.fresh.some(a => a.date.slice(0, 10) <= TR_HISTORY_UNTIL);

  return (
    <Card title={t('Trade Republic synchronisieren')} action={connected ? <>
      <button className="chip" disabled={busy} onClick={forget}>{t('Abmelden')}</button>
      <button className={'btn primary' + (step === 'preview' ? ' busy' : '')} disabled={busy} onClick={loadPreview}>{step === 'preview' ? t('Lese Timeline …') : t('Neue Buchungen suchen')}</button>
    </> : undefined}>
      <p className="soft">{t('Depot liest deine Timeline bei Trade Republic und zeigt, welche Buchungen hier noch fehlen. Übernommen wird nur, was du ankreuzt. Vorhandene Aktivitäten werden dabei weder geändert noch gelöscht, und vor dem Übernehmen legt Depot eine Sicherung an.')}</p>
      {connected === false && step !== 'confirm' && step !== 'code' && (
        <form className="form tr-login" onSubmit={login}>
          <label>{t('Handynummer mit Ländervorwahl')}<input type="text" inputMode="tel" autoComplete="tel" placeholder="+49 170 1234567" value={phone} onChange={e => setPhone(e.target.value)} required /></label>
          <label>{t('PIN')}<input type="password" inputMode="numeric" autoComplete="off" maxLength={4} pattern="\d{4}" placeholder={t('4 Ziffern')} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} required /></label>
          <div className="full tr-actions"><button className={'btn primary' + (step === 'login' ? ' busy' : '')} disabled={busy || pin.length !== 4}>{step === 'login' ? t('Melde an …') : t('Anmelden')}</button><span className="muted">{t('Die PIN wird nur an Trade Republic weitergereicht und nicht gespeichert.')}</span></div>
        </form>
      )}
      {step === 'confirm' && <p className="notice tr-wait"><span className="spinner" aria-hidden />{t('Bestätige die Anmeldung jetzt in der Trade-Republic-App.')}</p>}
      {step === 'code' && (
        <form className="tr-code" onSubmit={e => { e.preventDefault(); setStep('confirm'); wait(code).catch(fail); }}>
          <label>{t('Code aus deiner Authenticator-App')}<input type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} autoFocus /></label>
          <button className="btn primary" disabled={code.length < 4}>{t('Bestätigen')}</button>
        </form>
      )}
      {err && <p className="notice neg" style={{ marginTop: 12 }}>{err}</p>}
      {preview && (
        <div className="tr-preview">
          <p className="tr-summary"><b>{preview.fresh.length ? (preview.fresh.length === 1 ? t('{n} neue Buchung', { n: 1 }) : t('{n} neue Buchungen', { n: num(preview.fresh.length) })) : t('Alles schon da')}</b><span className="muted">{t('{known} von {total} Depotbuchungen bei Trade Republic sind hier schon vorhanden', { known: num(preview.known), total: num(preview.total) })}{preview.cash != null ? ' · ' + t('Guthaben dort {cash}', { cash: eur(preview.cash) }) : ''}</span></p>
          {preview.fresh.length > 0 && <>
            <div className="table-wrap" style={{ maxHeight: 520, overflowY: 'auto' }}>
              <table>
                <thead><tr><th className="left tr-check"><input type="checkbox" aria-label={t('Alle auswählen')} checked={picked.size === preview.fresh.length} onChange={e => setPicked(e.target.checked ? new Set(preview.fresh.map(a => a.id)) : new Set())} /></th><th className="left">{t('Datum')}</th><th className="left hide-sm">{t('Typ')}</th><th className="left">{t('Name')}</th><th className="hide-sm">{t('Stück')}</th><th className="hide-sm">{t('Kurs')}</th><th>{t('Betrag')}</th><th className="hide-sm">{t('Gebühren')}</th><th className="hide-sm">{t('Steuern')}</th></tr></thead>
                <tbody>{preview.fresh.map(a => <tr key={a.id} className="clickable" onClick={() => toggle(a.id)}>
                  <td className="left tr-check"><input type="checkbox" aria-label={t('{name} übernehmen', { name: t(a.name) })} checked={picked.has(a.id)} onChange={() => toggle(a.id)} onClick={e => e.stopPropagation()} /></td>
                  <td className="left num">{day(a.date)}<span className="hide-sm"> {a.date.slice(11, 16)}</span></td><td className="left hide-sm"><span className="badge">{ACT_LABEL[a.type]}</span></td>
                  <td className="left">{t(a.name)}<small>{t(a.name) !== ACT_LABEL[a.type] && <span className="only-sm">{ACT_LABEL[a.type]}{a.isin || a.note ? ' · ' : ''}</span>}{[a.isin, a.note && t(a.note)].filter(Boolean).join(' · ')}</small></td>
                  <td className="num hide-sm">{a.shares ? num(a.shares) : ''}</td><td className="num hide-sm">{a.price != null ? eurPrice(a.price) : ''}</td><td className="num">{a.type === 'tax' ? eur(-a.tax) : eur(a.amount)}</td><td className="num hide-sm">{a.fee ? eur(a.fee) : ''}</td><td className="num hide-sm">{a.type !== 'tax' && a.tax ? eur(a.tax) : ''}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {old && <p className="notice" style={{ marginTop: 12 }}>{t('Buchungen bis zum {day} sind abgewählt, weil dein Verlauf vor dem Depotübertrag schon vollständig importiert ist. Kreuze sie nur an, wenn sie wirklich fehlen.', { day: day(TR_HISTORY_UNTIL) })}</p>}
            <div className="tr-actions" style={{ marginTop: 14 }}><button className={'btn primary' + (step === 'save' ? ' busy' : '')} disabled={busy || !picked.size} onClick={save}>{step === 'save' ? t('Übernehme …') : t('{n} übernehmen', { n: num(picked.size) })}</button><span className="muted">{t('Landet im Portfolio „Trade Republic“.')}</span></div>
          </>}
          {preview.skipped.length > 0 && <>
            <button className="chip" style={{ marginTop: 14 }} onClick={() => setShowSkipped(v => !v)}>{showSkipped ? t('Nicht übernommene ausblenden') : preview.skipped.length === 1 ? t('{n} nicht übernommene Buchung zeigen', { n: 1 }) : t('{n} nicht übernommene Buchungen zeigen', { n: num(preview.skipped.length) })}</button>
            {showSkipped && <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto', marginTop: 10 }}>
              <table>
                <thead><tr><th className="left">{t('Datum')}</th><th className="left">{t('Buchung')}</th><th>{t('Betrag')}</th></tr></thead>
                <tbody>{preview.skipped.map(k => <tr key={k.id}><td className="left num">{day(k.date)}</td><td className="left">{k.title}<small>{t(k.reason)}</small></td><td className={'num ' + tone(k.amount)}>{signed(k.amount)}</td></tr>)}</tbody>
              </table>
            </div>}
          </>}
        </div>
      )}
    </Card>
  );
}
