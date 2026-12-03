import { useEffect, useState } from 'react';
import { api } from './api';
import { day } from './format';
import { t } from './i18n';

interface Device { id: string; name: string; created_at: number; used_at: number }

/** Links the iOS app: shows a one-time code and the devices that are signed in. */
export function AppDevices() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [code, setCode] = useState<{ code: string; expires: number } | null>(null);
  const [err, setErr] = useState('');
  const load = () => api<Device[]>('/app/devices').then(setDevices).catch(() => undefined);
  useEffect(() => { load(); }, []);
  // The list picks up the new device while the code is on screen.
  useEffect(() => {
    if (!code) return;
    const t = setInterval(() => { if (Date.now() > code.expires) setCode(null); else load(); }, 3000);
    return () => clearInterval(t);
  }, [code]);
  const iso = (t: number) => day(new Date(t).toISOString());
  return (
    <div className="app-devices">
      <span className="k">{t('iPhone-App')} <small>{t('Mit einem Code meldest du die App ohne Passkey an. Er gilt fünf Minuten und nur einmal.')}</small></span>
      {code ? <p className="pair-code num" aria-label={t('Code für die App')}>{code.code}</p>
        : <div><button className="btn" onClick={() => api('/app/pair', { method: 'POST', json: {} }).then(c => { setErr(''); setCode(c); }).catch(e => setErr(e.message))}>{t('Code anzeigen')}</button></div>}
      {err && <p className="notice">{err}</p>}
      {devices.map(d => (
        <div key={d.id} className="device-row">
          <span><b>{d.name}</b><small>{t('verbunden am {from}, zuletzt aktiv am {last}', { from: iso(d.created_at), last: iso(d.used_at) })}</small></span>
          <button className="chip" onClick={() => api('/app/devices/' + d.id, { method: 'DELETE' }).then(load)}>{t('Trennen')}</button>
        </div>
      ))}
    </div>
  );
}
