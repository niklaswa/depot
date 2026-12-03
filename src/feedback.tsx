import { useEffect, useState } from 'react';
import { Modal } from './ui';
import { t as tr } from './i18n';

type Toast = { id: number; text: string; kind: 'ok' | 'error' | 'info'; action?: { label: string; run: () => void } };
type Dialog = { title: string; text?: string; input?: { placeholder: string; value: string }; confirm: string; danger?: boolean; resolve: (v: string | null) => void };

let pushToast: (t: Toast) => void = () => {};
let openDialog: (d: Dialog) => void = () => {};
let seq = 0;

/** Short status message in the corner. Disappears on its own. */
export const toast = (text: string, kind: Toast['kind'] = 'ok', action?: Toast['action']) => pushToast({ id: ++seq, text, kind, action });

/** Asks for a short text, resolves to null when cancelled. */
export const ask = (title: string, placeholder = '', value = '', confirm = tr('Speichern')) =>
  new Promise<string | null>(resolve => openDialog({ title, input: { placeholder, value }, confirm, resolve })).then(v => (v?.trim() ? v.trim() : null));

/** Confirms a consequential action. */
export const confirmAction = (title: string, text: string, confirm = tr('Löschen')) =>
  new Promise<string | null>(resolve => openDialog({ title, text, confirm, danger: true, resolve })).then(v => v !== null);

export function Feedback() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    pushToast = t => {
      setToasts(list => [...list.filter(x => x.text !== t.text).slice(-3), t]);
      setTimeout(() => setToasts(list => list.filter(x => x.id !== t.id)), t.action ? 120_000 : t.kind === 'error' ? 6000 : 3200);
    };
    openDialog = d => { setValue(d.input?.value ?? ''); setDialog(d); };
  }, []);
  const close = (v: string | null) => { dialog?.resolve(v); setDialog(null); };
  return (
    <>
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map(t => <div key={t.id} className={'toast ' + t.kind}><i aria-hidden>{t.kind === 'ok' ? '✓' : t.kind === 'error' ? '!' : 'i'}</i><span>{t.text}</span>{t.action && <button type="button" className="btn" onClick={t.action.run}>{t.action.label}</button>}</div>)}
      </div>
      {dialog && (
        <Modal title={dialog.title} onClose={() => close(null)}>
          <form onSubmit={e => { e.preventDefault(); close(dialog.input ? value : 'ok'); }}>
            {dialog.text && <p className="soft">{dialog.text}</p>}
            {dialog.input && <input autoFocus value={value} onChange={e => setValue(e.target.value)} placeholder={dialog.input.placeholder} style={{ width: '100%' }} maxLength={60} />}
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => close(null)}>{tr('Abbrechen')}</button>
              <button className={'btn ' + (dialog.danger ? 'danger solid' : 'primary')} disabled={!!dialog.input && !value.trim()} autoFocus={!dialog.input}>{dialog.confirm}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
