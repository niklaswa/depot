import { useMemo, useState } from 'react';
import type { Activity, ActivityType } from '../../shared/types';
import { useStore } from '../store';
import { eurPrice, ACT_LABEL, dayTime, eur, num } from '../format';
import { Card, InstrumentSearch, Modal } from '../ui';
import { Top } from '../main';
import { confirmAction } from '../feedback';
import { t } from '../i18n';

const TYPES: ActivityType[] = ['buy', 'sell', 'dividend', 'interest', 'transfer_in', 'transfer_out', 'tax'];
const n = (v: string) => { const x = parseFloat(v.replace(',', '.')); return Number.isFinite(x) ? x : 0; };

export function ActivityForm({ initial, onClose }: { initial: Partial<Activity>; onClose: () => void }) {
  const s = useStore();
  const [a, setA] = useState<Record<string, string>>({
    type: initial.type ?? 'buy', date: initial.date ?? s.today + 'T12:00', isin: initial.isin ?? '', name: initial.name ?? '',
    shares: initial.shares ? String(initial.shares) : '', price: initial.price != null ? String(initial.price) : '', amount: initial.amount ? String(initial.amount) : '',
    fee: initial.fee ? String(initial.fee) : '', tax: initial.tax ? String(initial.tax) : '', portfolio: initial.portfolio ?? s.portfolios[0]?.id ?? 'main', note: initial.note ?? '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setA(x => ({ ...x, [k]: e.target.value }));
  const trade = ['buy', 'sell', 'transfer_in', 'transfer_out'].includes(a.type);
  const needsIsin = a.type !== 'interest' && a.type !== 'tax';
  const save = async () => {
    setBusy(true);
    const shares = n(a.shares), price = a.price === '' ? null : n(a.price);
    const amount = trade ? (a.amount !== '' ? n(a.amount) : shares * (price ?? 0)) : n(a.amount);
    try {
      await s.saveActivity({ ...initial, type: a.type as ActivityType, date: a.date, isin: a.isin.trim().toUpperCase() || null, name: a.name, shares, price: trade ? price ?? (shares ? amount / shares : null) : price, amount, fee: n(a.fee), tax: n(a.tax), portfolio: a.portfolio, note: a.note || undefined, source: initial.source ?? 'manual' });
      onClose();
    } finally { setBusy(false); }
  };
  return (
    <Modal title={initial.id ? t('Aktivität bearbeiten') : t('Aktivität hinzufügen')} onClose={onClose}>
      <div className="form">
        <label>{t('Typ')}<select value={a.type} onChange={set('type')}>{TYPES.map(k => <option key={k} value={k}>{ACT_LABEL[k]}</option>)}</select></label>
        <label>{t('Datum')}<input type="datetime-local" value={a.date} onChange={set('date')} /></label>
        {needsIsin && <label className="full">{t('Wertpapier suchen')}<InstrumentSearch onPick={h => setA(x => ({ ...x, isin: h.isin, name: h.name }))} /></label>}
        {needsIsin && <label>ISIN<input value={a.isin} onChange={set('isin')} placeholder="US0378331005" /></label>}
        <label className={needsIsin ? '' : 'full'}>Name<input value={a.name} onChange={set('name')} /></label>
        {(trade || a.type === 'dividend') && <label>{t('Stück')}<input inputMode="decimal" value={a.shares} onChange={set('shares')} /></label>}
        {trade && <label>{t('Kurs in EUR')}<input inputMode="decimal" value={a.price} onChange={set('price')} placeholder={a.type.startsWith('transfer') ? t('leer = Tageskurs') : ''} /></label>}
        {a.type !== 'tax' && <label>{trade ? t('Betrag in EUR (leer = Stück × Kurs)') : t('Bruttobetrag in EUR')}<input inputMode="decimal" value={a.amount} onChange={set('amount')} /></label>}
        {trade && <label>{t('Gebühren')}<input inputMode="decimal" value={a.fee} onChange={set('fee')} /></label>}
        <label>{t('Steuern (negativ = Erstattung)')}<input inputMode="decimal" value={a.tax} onChange={set('tax')} /></label>
        <label>Portfolio<select value={a.portfolio} onChange={set('portfolio')}>{s.portfolios.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="full">{t('Notiz')}<input value={a.note} onChange={set('note')} /></label>
      </div>
      <div className="form-actions">
        {initial.id && <button className="btn danger" onClick={async () => { if (await confirmAction(t('Aktivität löschen'), t('Die Aktivität wird entfernt und bei einem späteren Import nicht wieder angelegt.'))) { await s.deleteActivity(initial.id!); onClose(); } }}>{t('Löschen')}</button>}
        <div className="spacer" />
        <button className="btn" onClick={onClose}>{t('Abbrechen')}</button>
        <button className={'btn primary' + (busy ? ' busy' : '')} disabled={busy || (needsIsin && !a.isin)} onClick={save}>{t('Speichern')}</button>
      </div>
    </Modal>
  );
}

export function ActivityTable({ rows, onEdit, limit = 150 }: { rows: Activity[]; onEdit: (a: Activity) => void; limit?: number }) {
  const s = useStore();
  const [shown, setShown] = useState(limit);
  if (!rows.length) return <p className="empty">{t('Keine Aktivitäten gefunden')}</p>;
  return (
    <>
      <div className="table-wrap">
        <table>
          <thead><tr><th className="left">{t('Datum')}</th><th className="left hide-sm">{t('Typ')}</th><th className="left">Name</th><th className="hide-sm">{t('Stück')}</th><th className="hide-sm">{t('Kurs')}</th><th>{t('Betrag')}</th><th className="hide-sm">{t('Gebühren')}</th><th className="hide-sm">{t('Steuern')}</th><th className="left hide-sm">Portfolio</th></tr></thead>
          <tbody>
            {rows.slice(0, shown).map(a => (
              <tr key={a.id} className="clickable" onClick={() => onEdit(a)}>
                <td className="left num"><span className="hide-sm">{dayTime(a.date)}</span><span className="only-sm">{dayTime(a.date).slice(0, 10)}</span></td>
                <td className="left hide-sm"><span className={'badge ' + (a.type === 'buy' ? 'buy' : a.type === 'sell' ? 'sell' : '')}>{ACT_LABEL[a.type]}</span></td>
                <td className="left name">{(a.isin && s.all.byIsin.get(a.isin)?.name) || a.name}<small><span className="only-sm">{ACT_LABEL[a.type]} · </span>{[a.isin?.replace('CRYPTO-', ''), a.note && t(a.note)].filter(Boolean).join(' · ')}</small></td>
                <td className="num hide-sm">{a.shares ? num(a.shares) : ''}</td>
                <td className="num hide-sm">{a.price != null && a.shares ? eurPrice(a.price) : ''}</td>
                <td className="num">{a.type === 'tax' ? eur(-a.tax) : eur(a.amount)}</td>
                <td className="num hide-sm">{a.fee ? eur(a.fee) : ''}</td>
                <td className="num hide-sm">{a.tax && a.type !== 'tax' ? eur(a.tax) : ''}</td>
                <td className="left hide-sm muted">{s.portfolios.find(p => p.id === (a.portfolio ?? 'main'))?.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && <div style={{ textAlign: 'center', marginTop: 12 }}><button className="btn" onClick={() => setShown(x => x + 300)}>{t('Weitere anzeigen ({n})', { n: rows.length - shown })}</button></div>}
    </>
  );
}

export default function Activities() {
  const s = useStore();
  const [type, setType] = useState('');
  const [year, setYear] = useState('');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<Activity> | null>(null);
  const ids = useMemo(() => new Set(s.model.acts.map(a => a.id)), [s.model]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return s.raw.activities.filter(a => ids.has(a.id) && (!type || a.type === type) && (!year || a.date.startsWith(year))
      && (!needle || (a.name + ' ' + (a.isin ?? '') + ' ' + (a.note ?? '') + ' ' + (a.isin ? s.all.byIsin.get(a.isin)?.name ?? '' : '')).toLowerCase().includes(needle))).reverse();
  }, [s.raw.activities, ids, type, year, q, s.all]);
  const years = useMemo(() => [...new Set(s.raw.activities.map(a => a.date.slice(0, 4)))].reverse(), [s.raw.activities]);
  const exportCsv = () => {
    const cols = ['date', 'type', 'isin', 'name', 'shares', 'price', 'amount', 'fee', 'tax', 'portfolio', 'note'] as const;
    const csv = [cols.join(';'), ...rows.map(a => cols.map(c => { const v = (a as any)[c]; return v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : '"' + String(v).replace(/"/g, '""') + '"'; }).join(';'))].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    link.download = `${t('aktivitaeten')}-${s.today}.csv`;
    link.click();
  };
  return (
    <>
      <Top title={t('Aktivitäten')} range={false}>
        <button className="btn" onClick={exportCsv}>{t('CSV exportieren')}</button>
        <a className="btn" href="#/import">{t('PDFs importieren')}</a>
        <button className="btn primary" onClick={() => setEdit({})}>{t('Aktivität hinzufügen')}</button>
      </Top>
      <Card title={rows.length === 1 ? t('{n} Aktivität', { n: rows.length }) : t('{n} Aktivitäten', { n: rows.length })} action={<>
        <input placeholder={t('Suchen')} value={q} onChange={e => setQ(e.target.value)} style={{ width: 180 }} />
        <select value={type} onChange={e => setType(e.target.value)}><option value="">{t('Alle Typen')}</option>{TYPES.map(k => <option key={k} value={k}>{ACT_LABEL[k]}</option>)}</select>
        <select value={year} onChange={e => setYear(e.target.value)}><option value="">{t('Alle Jahre')}</option>{years.map(y => <option key={y}>{y}</option>)}</select>
      </>}>
        <ActivityTable rows={rows} onEdit={setEdit} />
      </Card>
      {edit && <ActivityForm initial={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
