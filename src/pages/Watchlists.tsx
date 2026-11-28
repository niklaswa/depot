import { useState } from 'react';
import { newId, useStore } from '../store';
import { eur } from '../format';
import { Avatar, Card, DataTable, Delta, go, InstrumentSearch, Tabs } from '../ui';
import { Top } from '../main';
import { ask, confirmAction } from '../feedback';

export default function Watchlists() {
  const s = useStore();
  const [active, setActive] = useState<string>();
  const list = s.watchlists.find(w => w.id === active) ?? s.watchlists[0];
  const create = async () => { const name = await ask('Neue Watchlist', 'Name der Watchlist', '', 'Anlegen'); if (name) { const id = newId(); s.saveDoc('watchlist', id, { name, isins: [] }).then(() => setActive(id)); } };
  const rows = (list?.isins ?? []).map(isin => {
    const p = s.prices[isin] ?? [];
    const last = p[p.length - 1]?.[1] ?? NaN, prev = p[p.length - 2]?.[1] ?? NaN;
    const back = (days: number) => { const cut = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10); const e = [...p].reverse().find(x => x[0] <= cut); return e ? last / e[1] - 1 : NaN; };
    return { isin, name: s.instruments.get(isin)?.name ?? isin, last, day: last / prev - 1, m1: back(30), y1: back(365), held: s.all.byIsin.get(isin)?.shares ?? 0 };
  });
  const save = (isins: string[]) => s.saveDoc('watchlist', list!.id, { name: list!.name, isins }).then(() => s.refreshPrices());
  return (
    <>
      <Top title="Watchlists" range={false} filter={false}>
        {s.watchlists.length > 1 && <Tabs value={list!.id} onChange={setActive} options={s.watchlists.map(w => ({ id: w.id, label: w.name }))} />}
        <button className="btn" onClick={create}>Neue Watchlist</button>
      </Top>
      {!list ? <Card><p className="empty">Lege eine Watchlist an, um Wertpapiere zu beobachten, die du (noch) nicht hältst.</p></Card> : (
        <Card title={list.name} action={<>
          <div style={{ width: 260 }}><InstrumentSearch placeholder="Wertpapier hinzufügen" onPick={h => !list.isins.includes(h.isin) && save([...list.isins, h.isin])} /></div>
          <button className="chip" onClick={async () => (await confirmAction('Watchlist löschen', `„${list.name}“ wird entfernt.`)) && s.deleteDoc('watchlist', list.id)}>Löschen</button>
        </>}>
          <DataTable rows={rows} rowKey={r => r.isin} onRow={r => go('/h/' + r.isin)} empty="Noch keine Wertpapiere auf dieser Liste" columns={[
            { key: 'name', label: 'Name', align: 'left', value: r => r.name, render: r => <div className="name-cell"><Avatar name={r.name} isin={r.isin} /><div><b>{r.name}</b><small>{r.isin}{r.held ? ' · im Depot' : ''}</small></div></div> },
            { key: 'last', label: 'Kurs', value: r => r.last || 0, render: r => (Number.isFinite(r.last) ? eur(r.last) : s.refreshing ? 'lädt' : '–') },
            { key: 'day', label: 'Tag', value: r => r.day || 0, render: r => <Delta percent={r.day} /> },
            { key: 'm1', label: '1 Monat', value: r => r.m1 || 0, render: r => <Delta percent={r.m1} />, hideSm: true },
            { key: 'y1', label: '1 Jahr', value: r => r.y1 || 0, render: r => <Delta percent={r.y1} />, hideSm: true },
            { key: 'x', label: '', value: () => 0, render: r => <button className="icon-btn" aria-label="Entfernen" onClick={e => { e.stopPropagation(); save(list.isins.filter(i => i !== r.isin)); }}>✕</button> },
          ]} />
        </Card>
      )}
    </>
  );
}
