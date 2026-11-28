import { useEffect, useMemo, useRef, useState } from 'react';
import type { Activity } from '../../shared/types';
import { assignIds } from '../../shared/importer';
import { useStore } from '../store';
import { ACT_LABEL, dayTime, eur, num } from '../format';
import { Card } from '../ui';
import { Top } from '../main';
import { api } from '../api';
import { toast } from '../feedback';
import TrSync from './TrSync';
import { filesFromDrop, parsePdfs, type ParseResult, type PdfFile } from '../pdf';

const rand = (n: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const redirectUri = () => location.origin + '/parqet-callback';

function ParqetImport() {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // The owner's integration is preset, everyone else registers an integration of their own.
  const saved = s.settings.parqetClientId ?? (s.raw.user?.owner ? s.raw.parqetClientId : '') ?? '';
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(draft.trim());
  useEffect(() => {
    const raw = sessionStorage.getItem('depot.parqet.result'), pending = sessionStorage.getItem('depot.parqet.pending');
    if (!raw) return;
    sessionStorage.removeItem('depot.parqet.result'); sessionStorage.removeItem('depot.parqet.pending');
    const res = JSON.parse(raw), sent = pending ? JSON.parse(pending) : null;
    if (res.error) { setMsg({ ok: false, text: 'Parqet: ' + res.error }); return; }
    if (!res.code || !sent || sent.state !== res.state) { setMsg({ ok: false, text: 'Die Antwort von Parqet passt nicht zur Anfrage. Bitte erneut versuchen.' }); return; }
    setBusy(true);
    api<{ portfolios: string[]; added: number; known: number; skipped: number }>('/parqet/import', { method: 'POST', json: { code: res.code, verifier: sent.verifier, clientId: sent.clientId, redirectUri: redirectUri() } })
      .then(async r => { setMsg({ ok: true, text: `${r.added} Aktivitäten aus ${r.portfolios.length} Portfolio(s) importiert${r.known ? `, ${r.known} waren schon vorhanden` : ''}${r.skipped ? `, ${r.skipped} ohne Wertpapierbezug übersprungen` : ''}.` }); await s.reload(); s.refreshPrices(); })
      .catch(e => setMsg({ ok: false, text: e.message }))
      .finally(() => setBusy(false));
  }, []);
  const start = async () => {
    const verifier = rand(48), state = rand(16);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    sessionStorage.setItem('depot.parqet.pending', JSON.stringify({ verifier, state, clientId: saved }));
    location.href = 'https://connect.parqet.com/oauth2/authorize?' + new URLSearchParams({ client_id: saved, redirect_uri: redirectUri(), response_type: 'code', scope: 'portfolio:read', code_challenge: challenge, code_challenge_method: 'S256', state });
  };
  const copy = () => navigator.clipboard.writeText(redirectUri()).then(() => toast('Adresse kopiert'), () => toast('Kopieren nicht möglich', 'error'));
  const setup = !saved || editing;
  return (
    <Card title="Aus Parqet importieren">
      <p className="soft">Depot liest deine Parqet-Aktivitäten einmalig aus und legt sie in eigenen Portfolios ab. Du meldest dich dafür bei Parqet an und wählst dort, welche Portfolios geteilt werden. Der Zugang wird danach nicht gespeichert.</p>
      {setup ? (
        <>
          <ol className="steps">
            <li>Öffne die <a href="https://developer.parqet.com/console/integrations" target="_blank" rel="noreferrer">Parqet-Entwicklerkonsole</a> und wähle „New Integration“.</li>
            <li>Vergib einen Namen, zum Beispiel „Depot“, und hake bei Scopes nur „read portfolio“ an.</li>
            <li>Trage als Redirect URI diese Adresse ein: <code>{redirectUri()}</code> <button type="button" className="chip" onClick={copy}>Kopieren</button></li>
            <li>Klicke auf „Create“ und füge die angezeigte Client ID hier ein.</li>
          </ol>
          <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }} onSubmit={e => { e.preventDefault(); s.saveDoc('settings', 'main', { ...s.settings, parqetClientId: draft.trim() }).then(() => { setEditing(false); setDraft(''); }); }}>
            <input value={draft} onChange={e => setDraft(e.target.value)} placeholder="Client ID, z. B. 01234567-89ab-7000-8000-000000000000" style={{ flex: '1 1 320px' }} spellCheck={false} autoComplete="off" />
            <button className="btn primary" disabled={!valid}>Speichern</button>
            {editing && <button type="button" className="btn" onClick={() => { setEditing(false); setDraft(''); }}>Abbrechen</button>}
          </form>
          {draft.trim() !== '' && !valid && <p className="muted" style={{ marginTop: 6, fontSize: 12 }}>Die Client ID hat die Form 8-4-4-4-12 Zeichen.</p>}
        </>
      ) : (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
          <button className={'btn primary' + (busy ? ' busy' : '')} disabled={busy} onClick={start}>{busy ? 'Importiere …' : 'Mit Parqet verbinden'}</button>
          <span className="muted num" style={{ fontSize: 12 }}>Client ID {saved.slice(0, 8)}…</span>
          <button type="button" className="chip" onClick={() => { setDraft(saved); setEditing(true); }}>Ändern</button>
        </div>
      )}
      {msg && <p className="notice" style={{ marginTop: 12 }}><b className={msg.ok ? 'pos' : 'neg'}>{msg.text}</b></p>}
      <p className="notice" style={{ marginTop: 12 }}>Aktivitäten, die du zusätzlich als PDF importierst, erkennt Depot nicht als doppelt. Nutze pro Depot entweder den PDF- oder den Parqet-Import.</p>
    </Card>
  );
}

export default function ImportPage() {
  const s = useStore();
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [portfolio, setPortfolio] = useState(s.portfolios.find(p => p.id === 'tr')?.id ?? s.portfolios[0]?.id ?? 'tr');
  const [done, setDone] = useState<{ added: number; skipped: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null), dirInput = useRef<HTMLInputElement>(null);

  const run = async (files: PdfFile[]) => {
    if (!files.length) return;
    setResult(null); setDone(null);
    setProgress({ done: 0, total: files.length });
    setResult(await parsePdfs(files, d => setProgress({ done: d, total: files.length })));
    setProgress(null);
  };
  const pick = (list: FileList | null) => run([...(list ?? [])].filter(f => /\.pdf$/i.test(f.name)).map(f => ({ file: f, path: (f as any).webkitRelativePath || f.name })));
  const known = useMemo(() => new Set(s.raw.activities.map(a => a.id)), [s.raw.activities]);
  const acts: Activity[] = useMemo(() => (result ? assignIds(result.docs) : []), [result]);
  const fresh = acts.filter(a => !known.has(a.id));
  const save = async () => {
    setBusy(true);
    try {
      const r = await api<{ added: number; skipped: number }>('/import', { method: 'POST', json: { activities: fresh.map(a => ({ ...a, portfolio })) } });
      setDone(r); setResult(null);
      await s.reload();
      s.refreshPrices();
    } finally { setBusy(false); }
  };

  return (
    <>
      <Top title="Import" range={false} filter={false} />
      <div className="stack">
        {s.status === 'ready' && s.raw.user?.owner && <TrSync />}
        <Card title="Trade Republic PDFs">
          <div className={'drop' + (over ? ' over' : '')}
            onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={async e => { e.preventDefault(); setOver(false); run(await filesFromDrop(e.dataTransfer.items)); }}>
            <b style={{ fontSize: 15, color: 'var(--text)' }}>PDFs oder ganze Ordner hierher ziehen</b>
            <span>Abrechnungen, Sparpläne, Saveback, Dividenden, Zinsen, Steuerkorrekturen und Depotüberträge werden erkannt. Alles andere wird übersprungen, doppelte Dokumente zählen nur einmal.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn" onClick={() => fileInput.current?.click()}>Dateien wählen</button>
              <button className="btn" onClick={() => dirInput.current?.click()}>Ordner wählen</button>
            </div>
            <input ref={fileInput} type="file" accept="application/pdf" multiple hidden onChange={e => pick(e.target.files)} />
            <input ref={dirInput} type="file" multiple hidden onChange={e => pick(e.target.files)} {...({ webkitdirectory: '' } as any)} />
          </div>
          <p className="notice" style={{ marginTop: 12 }}>Die PDFs werden in deinem Browser gelesen und verlassen dein Gerät nicht. Gespeichert werden nur die erkannten Aktivitäten.</p>
          {progress && <div style={{ marginTop: 14 }}><div className="progress"><span style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div><p className="muted" style={{ marginTop: 6 }}>{progress.done} von {progress.total} PDFs gelesen</p></div>}
          {done && <p className="notice" style={{ marginTop: 14 }}><b className="pos">{done.added} Aktivitäten importiert.</b>{done.skipped ? ` ${done.skipped} waren schon vorhanden oder wurden früher gelöscht.` : ''} <a href="#/" style={{ textDecoration: 'underline' }}>Zum Dashboard</a></p>}
        </Card>
        <ParqetImport />
        {result && (
          <Card title={`${fresh.length} neue Aktivitäten`} action={<>
            <span className="muted">{acts.length - fresh.length} schon vorhanden · {result.ignored} ohne Buchung übersprungen{result.unknown.length ? ` · ${result.unknown.length} nicht lesbar` : ''}{result.failed.length ? ` · ${result.failed.length} defekt` : ''}</span>
            <select value={portfolio} onChange={e => setPortfolio(e.target.value)}>{s.portfolios.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}{s.portfolios.length === 0 && <option value="tr">Trade Republic</option>}</select>
            <button className={'btn primary' + (busy ? ' busy' : '')} disabled={!fresh.length || busy} onClick={save}>{busy ? 'Importiere …' : 'Importieren'}</button>
          </>}>
            {result.unknown.length > 0 && <p className="notice" style={{ marginBottom: 12 }}>Nicht verstanden: {result.unknown.slice(0, 5).join(', ')}{result.unknown.length > 5 ? ' und weitere' : ''}</p>}
            <div className="table-wrap" style={{ maxHeight: 520, overflowY: 'auto' }}>
              <table>
                <thead><tr><th className="left">Datum</th><th className="left">Typ</th><th className="left">Name</th><th>Stück</th><th>Kurs</th><th>Betrag</th><th>Gebühren</th><th>Steuern</th></tr></thead>
                <tbody>{fresh.slice(0, 400).map(a => <tr key={a.id}>
                  <td className="left num">{dayTime(a.date)}</td><td className="left"><span className="badge">{ACT_LABEL[a.type]}</span></td>
                  <td className="left">{a.name}<small>{a.isin}{a.note ? ' · ' + a.note : ''}</small></td>
                  <td className="num">{a.shares ? num(a.shares) : ''}</td><td className="num">{a.price != null ? eur(a.price) : ''}</td><td className="num">{eur(a.amount)}</td><td className="num">{a.fee ? eur(a.fee) : ''}</td><td className="num">{a.tax ? eur(a.tax) : ''}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {fresh.length > 400 && <p className="muted" style={{ marginTop: 8 }}>Die Vorschau zeigt die ersten 400 Zeilen.</p>}
          </Card>
        )}
      </div>
    </>
  );
}
