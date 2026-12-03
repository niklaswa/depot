import { useEffect, useMemo, useRef, useState } from 'react';
import { newId, useStore } from '../store';
import { eur, num, SERIES, TYPE_LABEL } from '../format';
import { BrandIcon, Card, go, IconPicker } from '../ui';
import { Top } from '../main';
import { api } from '../api';
import { ask, confirmAction, toast } from '../feedback';
import { locale, t } from '../i18n';

interface BackupRow { id: string; label: string; auto: number; activities: number; size: number; created_at: number }
const stamp = (ms: number) => new Date(ms).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function save(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Snapshots of activities, portfolios, tags, views and watchlists, stored with the account or as a file. */
function Backups() {
  const s = useStore();
  const [rows, setRows] = useState<BackupRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const load = () => api<BackupRow[]>('/backups').then(setRows, () => setRows([]));
  useEffect(() => { load(); }, []);
  const run = (work: () => Promise<unknown>, done: string, reload = false) => {
    setBusy(true);
    work().then(async () => { if (reload) await s.reload(); toast(done); }, e => toast(e.message, 'error')).finally(() => { setBusy(false); load(); });
  };
  const create = async () => { const label = await ask(t('Sicherung anlegen'), t('Name, z. B. Vor dem Live-Sync'), t('Sicherung'), t('Sichern')); if (label) run(() => api('/backups', { method: 'POST', json: { label } }), t('Sicherung angelegt')); };
  const restore = async (b: BackupRow) => {
    if (!(await confirmAction(t('Sicherung wiederherstellen'), t('Alle Aktivitäten, Portfolios, Tags, Ansichten und Watchlists werden durch den Stand vom {date} ersetzt. Der jetzige Stand wird vorher automatisch gesichert.', { date: stamp(b.created_at) }), t('Wiederherstellen')))) return;
    run(() => api(`/backups/${b.id}/restore`, { method: 'POST', json: {} }), t('Sicherung wiederhergestellt'), true);
  };
  const upload = async (f: File | undefined) => {
    if (file.current) file.current.value = '';
    if (!f) return;
    let data: any;
    try { data = JSON.parse(await f.text()); } catch { toast(t('Die Datei lässt sich nicht lesen.'), 'error'); return; }
    if (data?.format !== 'depot-backup' || !Array.isArray(data.activities)) { toast(t('Das ist keine Sicherung von Depot.'), 'error'); return; }
    if (!(await confirmAction(t('Aus Datei wiederherstellen'), t('Alle Aktivitäten, Portfolios, Tags, Ansichten und Watchlists werden durch die Datei vom {date} ersetzt ({n} Aktivitäten). Der jetzige Stand wird vorher automatisch gesichert.', { date: stamp(data.createdAt), n: num(data.activities.filter((a: any) => !a.deleted).length) }), t('Wiederherstellen')))) return;
    run(() => api('/backup/restore', { method: 'POST', json: data }), t('Sicherung wiederhergestellt'), true);
  };
  const download = (id?: string) => run(async () => {
    const data = await api<any>(id ? '/backups/' + id : '/backup/export');
    save(`${t('depot-sicherung')}-${new Date(data.createdAt).toISOString().slice(0, 10)}.json`, data);
  }, t('Datei gespeichert'));
  return (
    <Card title={t('Sicherungen')} action={<>
      <button className="chip" disabled={busy} onClick={() => download()}>{t('Als Datei laden')}</button>
      <button className="chip" disabled={busy} onClick={() => file.current?.click()}>{t('Aus Datei wiederherstellen')}</button>
      <button className={'btn' + (busy ? ' busy' : '')} disabled={busy} onClick={create}>{t('Sicherung anlegen')}</button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => upload(e.target.files?.[0])} />
    </>}>
      {rows === null ? <p className="empty">{t('Lädt …')}</p> : rows.length === 0 ? <p className="empty">{t('Noch keine Sicherung angelegt')}</p> : (
        <div className="table-wrap">
          <table className="stack-sm">
            <thead><tr><th className="left">{t('Sicherung')}</th><th>{t('Aktivitäten')}</th><th /></tr></thead>
            <tbody>{rows.map(b => <tr key={b.id}>
              <td className="left"><b style={{ fontWeight: 550 }}>{t(b.label)}</b><small>{stamp(b.created_at)}{b.auto ? ' · ' + t('automatisch') : ''}</small></td>
              <td className="num">{num(b.activities)}</td>
              <td><div className="row-actions"><button className="chip" disabled={busy} onClick={() => restore(b)}>{t('Wiederherstellen')}</button><button className="chip" disabled={busy} onClick={() => download(b.id)}>{t('Datei')}</button><button className="chip" disabled={busy} onClick={async () => (await confirmAction(t('Sicherung löschen'), t('„{name}“ vom {date} wird entfernt.', { name: t(b.label), date: stamp(b.created_at) }))) && run(() => api('/backups/' + b.id, { method: 'DELETE' }), t('Sicherung gelöscht'))}>{t('Löschen')}</button></div></td>
            </tr>)}</tbody>
          </table>
        </div>
      )}
      <p className="notice" style={{ marginTop: 12 }}>{t('Eine Sicherung enthält Aktivitäten, Portfolios, Tags, Ansichten und Watchlists. Kurse und Bankumsätze gehören nicht dazu, die werden neu geladen. Vor jeder Wiederherstellung und vor dem Löschen eines Portfolios legt Depot selbst eine Sicherung an. Es bleiben die letzten 12 erhalten.')}</p>
    </Card>
  );
}

export default function Manage() {
  const s = useStore();
  const [tagName, setTagName] = useState('');
  const [pfName, setPfName] = useState('');
  const [backupKey, setBackupKey] = useState(0);
  const [iconFor, setIconFor] = useState<string | null>(null);
  const iconTarget = s.portfolios.find(p => p.id === iconFor);
  const perPortfolio = useMemo(() => {
    const map = new Map<string, { count: number }>();
    for (const a of s.raw.activities) { const k = a.portfolio ?? 'main'; map.set(k, { count: (map.get(k)?.count ?? 0) + 1 }); }
    return map;
  }, [s.raw.activities]);
  const open = s.all.holdings.filter(h => h.shares > 0).sort((a, b) => b.value - a.value);
  const describe = (f: typeof s.filter) => [
    ...(f.portfolios ?? []).map(id => s.portfolios.find(p => p.id === id)?.name ?? id),
    ...(f.types ?? []).map(t => TYPE_LABEL[t]),
    ...(f.tags ?? []).map(id => s.tags.find(t => t.id === id)?.name ?? id),
    ...(f.isins?.length ? [f.isins.length === 1 ? t('{n} Position', { n: 1 }) : t('{n} Positionen', { n: f.isins.length })] : []),
  ].join(', ') || t('Alles');
  const toggleTag = (isin: string, id: string) => {
    const cur = s.meta.get(isin)?.tags ?? [];
    return s.saveDoc('meta', isin, { ...s.meta.get(isin), tags: cur.includes(id) ? cur.filter(t => t !== id) : [...cur, id] });
  };
  const movePortfolio = async (isin: string, portfolio: string) => {
    await api('/activities/move', { method: 'POST', json: { ids: s.raw.activities.filter(a => a.isin === isin).map(a => a.id), portfolio } });
    await s.reload();
    toast(t('Position verschoben'));
  };
  const removePortfolio = async (p: { id: string; name: string }) => {
    const n = perPortfolio.get(p.id)?.count ?? 0;
    if (!(await confirmAction(t('Portfolio löschen'), n ? t(n === 1 ? '„{name}“ wird mit {n} Aktivität gelöscht. Vorher legt Depot automatisch eine Sicherung an.' : '„{name}“ wird mit {n} Aktivitäten gelöscht. Vorher legt Depot automatisch eine Sicherung an.', { name: p.name, n: num(n) }) : t('„{name}“ wird entfernt.', { name: p.name }), t('Portfolio löschen')))) return;
    try {
      await api('/portfolios/delete', { method: 'POST', json: { id: p.id } });
      if (s.filter.portfolios?.includes(p.id)) s.setFilter({});
      await s.reload();
      setBackupKey(k => k + 1);
      toast(t('Portfolio gelöscht'));
    } catch (e: any) { toast(e.message, 'error'); }
  };
  const holdingPortfolio = (isin: string) => s.raw.activities.find(a => a.isin === isin)?.portfolio ?? 'main';

  return (
    <>
      {iconTarget && <IconPicker name={iconTarget.name} value={iconTarget.icon} onClose={() => setIconFor(null)} onPick={icon => { s.saveDoc('portfolio', iconTarget.id, { name: iconTarget.name, ...(icon ? { icon } : {}) }); setIconFor(null); }} />}
      <Top title={t('Portfolios & Ansichten')} range={false} filter={false} />
      <div className="stack">
        <div className="grid cols-2">
          <Card title={t('Portfolios')}>
            <table className="stack-sm">
              <thead><tr><th className="left">Name</th><th>{t('Aktivitäten')}</th><th /></tr></thead>
              <tbody>{s.portfolios.map(p => <tr key={p.id}>
                <td className="left"><div className="icon-name"><button type="button" className="icon-pick" aria-label={t('Icon von {name} ändern', { name: p.name })} title={t('Icon ändern')} onClick={() => setIconFor(p.id)}><BrandIcon icon={p.icon} name={p.name} /></button><b style={{ fontWeight: 550 }}>{p.name}</b></div></td>
                <td className="num">{perPortfolio.get(p.id)?.count ?? 0}</td>
                <td><div className="row-actions"><button className="chip" onClick={() => { s.setFilter({ portfolios: [p.id] }); go('/'); }}>{t('Anzeigen')}</button><button className="chip" onClick={async () => { const n = await ask(t('Portfolio umbenennen'), 'Name', p.name); if (n) s.saveDoc('portfolio', p.id, { name: n, ...(p.icon ? { icon: p.icon } : {}) }); }}>{t('Umbenennen')}</button><button className="chip" onClick={() => removePortfolio(p)}>{t('Löschen')}</button></div></td>
              </tr>)}</tbody>
            </table>
            <form style={{ display: 'flex', gap: 8, marginTop: 14 }} onSubmit={e => { e.preventDefault(); if (pfName.trim()) { s.saveDoc('portfolio', newId(), { name: pfName.trim() }); setPfName(''); } }}>
              <input placeholder={t('Neues Portfolio')} value={pfName} onChange={e => setPfName(e.target.value)} style={{ flex: 1 }} /><button className="btn">{t('Anlegen')}</button>
            </form>
            <p className="notice" style={{ marginTop: 12 }}>{t('Ein Portfolio bündelt Aktivitäten, zum Beispiel pro Depot. Beim Import und beim Anlegen einer Aktivität wählst du das Ziel.')}</p>
          </Card>
          <Card title={t('Ansichten')}>
            {s.views.length === 0 && <p className="empty">{t('Noch keine Ansicht gespeichert')}</p>}
            <table><tbody>{s.views.map(v => <tr key={v.id}>
              <td className="left"><b style={{ fontWeight: 550 }}>{v.name}</b><small>{describe(v.filter)}</small></td>
              <td><button className="chip" onClick={() => { s.setFilter(v.filter); go('/'); }}>{t('Öffnen')}</button> <button className="chip" onClick={async () => (await confirmAction(t('Ansicht löschen'), t('„{name}“ wird entfernt. Deine Daten bleiben unverändert.', { name: v.name }))) && s.deleteDoc('view', v.id)}>{t('Löschen')}</button></td>
            </tr>)}</tbody></table>
            <p className="notice" style={{ marginTop: 12 }}>{t('Eine Ansicht ist ein gespeicherter Filter über Portfolios, Assetklassen und Tags. Stelle oben im Dashboard einen Filter ein und wähle „Als Ansicht speichern“. Alle Kennzahlen und Diagramme rechnen dann nur mit diesem Ausschnitt.')}</p>
          </Card>
        </div>
        {s.status === 'ready' && <Backups key={backupKey} />}
        <Card title={t('Tags')}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
            {s.tags.map(g => <span key={g.id} className="chip on"><i style={{ background: SERIES[g.color % 8] }} />{g.name}<button className="x" aria-label={t('{name} löschen', { name: g.name })} onClick={async () => (await confirmAction(t('Tag löschen'), t('„{name}“ wird von allen Positionen entfernt.', { name: g.name }))) && s.deleteDoc('tag', g.id)}>✕</button></span>)}
            <form style={{ display: 'flex', gap: 8 }} onSubmit={e => { e.preventDefault(); if (tagName.trim()) { s.saveDoc('tag', newId(), { name: tagName.trim(), color: s.tags.length % 8 }); setTagName(''); } }}>
              <input placeholder={t('Neuer Tag, z. B. Kernanlage')} value={tagName} onChange={e => setTagName(e.target.value)} /><button className="btn">{t('Anlegen')}</button>
            </form>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th className="left">{t('Position')}</th><th>{t('Wert')}</th><th className="left">Tags</th><th className="left">Portfolio</th></tr></thead>
              <tbody>{open.map(h => <tr key={h.isin}>
                <td className="left"><a href={'#/h/' + h.isin}>{h.name}</a></td>
                <td className="num">{eur(h.value)}</td>
                <td className="left">{s.tags.map(t => <button key={t.id} className={'chip' + (s.meta.get(h.isin)?.tags?.includes(t.id) ? ' on' : '')} style={{ marginRight: 4, padding: '2px 8px' }} onClick={() => toggleTag(h.isin, t.id)}><i style={{ background: SERIES[t.color % 8] }} />{t.name}</button>)}</td>
                <td className="left"><select value={holdingPortfolio(h.isin)} onChange={e => movePortfolio(h.isin, e.target.value)}>{s.portfolios.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
              </tr>)}</tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
