import { useMemo, useState } from 'react';
import { useStore } from './store';
import { day, eur, eur0, SERIES, signed, tone } from './format';
import { Card } from './ui';
import { t } from './i18n';

export interface WealthDays { days: string[]; cash: number[]; depot: number[] }

const validBirthday = (v: string | undefined, today: string): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= '1900-01-01' && v <= today && !Number.isNaN(Date.parse(v));

/** Day of the birthday in a year; someone born on 29 February has it on 1 March outside leap years. */
function birthdayIn(birthday: string, year: number): string {
  const md = birthday.slice(5);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return `${year}-${md === '02-29' && !leap ? '03-01' : md}`;
}

/** Optional date of birth, stored with the settings. */
export function BirthdayField({ onDone }: { onDone?: () => void }) {
  const s = useStore();
  const saved = s.settings.birthday ?? '';
  const [draft, setDraft] = useState(saved);
  const ok = validBirthday(draft, s.today);
  const store = (birthday?: string) => {
    const { birthday: _old, ...rest } = s.settings;
    return s.saveDoc('settings', 'main', birthday ? { ...rest, birthday } : rest).then(() => onDone?.());
  };
  return (
    <form className="birthday-field" onSubmit={e => { e.preventDefault(); if (ok && draft !== saved) store(draft); else if (ok) onDone?.(); }}>
      <input type="date" value={draft} min="1900-01-01" max={s.today} aria-label={t('Geburtsdatum')} onChange={e => setDraft(e.target.value)} />
      <button className="btn" disabled={!ok}>{t('Speichern')}</button>
      {saved && <button type="button" className="chip" onClick={() => { setDraft(''); store(); }}>{t('Entfernen')}</button>}
    </form>
  );
}

interface Row { key: string; label: string; date: string; cash: number; depot: number; total: number }

/** Total wealth on every birthday the data covers, and today. */
export function Milestones({ wealth, notes }: { wealth: WealthDays; notes?: string[] }) {
  const s = useStore();
  const birthday = validBirthday(s.settings.birthday, s.today) ? s.settings.birthday : null;
  const [edit, setEdit] = useState(false);
  const rows = useMemo(() => {
    if (!birthday) return [];
    const born = +birthday.slice(0, 4), index = new Map(wealth.days.map((d, i) => [d, i]));
    const out: Row[] = [];
    const at = (key: string, label: string, date: string) => {
      const i = index.get(date);
      if (i !== undefined) out.push({ key, label, date, cash: wealth.cash[i], depot: wealth.depot[i], total: wealth.cash[i] + wealth.depot[i] });
    };
    for (let year = +wealth.days[0].slice(0, 4); year <= +s.today.slice(0, 4); year++) {
      const date = birthdayIn(birthday, year);
      if (year > born && date <= s.today) at(String(year), t('Mit {age}', { age: year - born }), date);
    }
    if (out[out.length - 1]?.date !== s.today) at('today', t('Heute'), s.today);
    return out;
  }, [birthday, wealth, s.today]);
  const next = useMemo(() => {
    if (!birthday) return null;
    const y = +s.today.slice(0, 4), date = birthdayIn(birthday, y) > s.today ? birthdayIn(birthday, y) : birthdayIn(birthday, y + 1);
    return { date, age: +date.slice(0, 4) - +birthday.slice(0, 4) };
  }, [birthday, s.today]);
  const max = Math.max(1, ...rows.map(r => Math.max(0, r.cash) + Math.max(0, r.depot)));

  if (!birthday) return (
    <Card title={t('Meilensteine')}>
      <p className="soft">{t('Mit deinem Geburtsdatum siehst du hier, wie viel du an jedem Geburtstag insgesamt hattest. Die Angabe ist freiwillig.')}</p>
      <BirthdayField />
    </Card>
  );
  return (
    <Card title={t('Meilensteine')} action={<button className="chip" onClick={() => setEdit(!edit)}>{edit ? t('Schließen') : t('Geburtsdatum ändern')}</button>}>
      {edit && <BirthdayField onDone={() => setEdit(false)} />}
      <div className="milestones">
        {rows.map((r, n) => {
          const prev = rows[n - 1], d = prev ? r.total - prev.total : NaN;
          return (
            <div key={r.key} className="ms-row">
              <div className="ms-age"><b>{r.label}</b><small className="num">{day(r.date)}</small></div>
              <div className="ms-mid">
                <div className="ms-bar" aria-hidden>
                  {r.depot > 0 && <i style={{ width: `${(r.depot / max) * 100}%`, background: SERIES[0] }} />}
                  {r.cash > 0 && <i style={{ width: `${(r.cash / max) * 100}%`, background: SERIES[1] }} />}
                </div>
                <small><span><i style={{ background: SERIES[0] }} />{t('Depot')} <span className="num">{eur0(r.depot)}</span></span><span><i style={{ background: SERIES[1] }} />{t('Guthaben')} <span className="num">{eur0(r.cash)}</span></span></small>
              </div>
              <div className="ms-val"><b className="num">{eur(r.total)}</b>{prev ? <small className={'num ' + tone(d)}>{signed(d)}{prev.total > 0 ? ` · ${d > 0 ? '+' : ''}${Math.round((d / prev.total) * 100)} %` : ''}</small> : <small>&nbsp;</small>}</div>
            </div>
          );
        })}
      </div>
      <p className="chart-note">{t('Gesamtvermögen aus Depot und Guthaben am jeweiligen Geburtstag, darunter die Veränderung zum Eintrag davor. Die Daten beginnen am {date}.', { date: day(wealth.days[0]) })}{next ? ' ' + t('Der nächste Meilenstein ist dein {age}. Geburtstag am {date}.', { age: next.age, date: day(next.date) }) : ''}{notes?.length ? ' ' + notes.join(' ') : ''}</p>
    </Card>
  );
}
