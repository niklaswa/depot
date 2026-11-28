/** Snapshots of one account's activities and documents, kept in D1 or downloaded as a file. */

const ACT_COLS = ['id', 'type', 'date', 'isin', 'name', 'shares', 'price', 'amount', 'fee', 'tax', 'source', 'doc', 'file', 'note', 'portfolio', 'meta', 'deleted', 'updated_at'] as const;
const FORMAT = 'depot-backup';
/** A D1 row holds at most 2 MB, larger accounts have to use the file download. */
const MAX_STORED = 1_800_000;
const MAX_FILE = 20_000_000;
const KEEP = 12;

export interface Backup { format: string; version: 1; createdAt: number; activities: Record<string, unknown>[]; docs: { kind: string; id: string; data: unknown }[] }

export class BackupError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

/** Everything the account owns, tombstones included, so a restore brings back the exact state. */
export async function backupExport(db: D1Database, uid: string): Promise<Backup> {
  const [acts, docs] = await Promise.all([
    db.prepare(`SELECT ${ACT_COLS.join(', ')} FROM activities WHERE user_id = ? ORDER BY date, id`).bind(uid).all<Record<string, unknown>>(),
    db.prepare('SELECT kind, id, data FROM docs WHERE user_id = ? ORDER BY kind, id').bind(uid).all<{ kind: string; id: string; data: string }>(),
  ]);
  return { format: FORMAT, version: 1, createdAt: Date.now(), activities: acts.results, docs: docs.results.map(d => ({ kind: d.kind, id: d.id, data: JSON.parse(d.data) })) };
}

export async function backupCreate(db: D1Database, uid: string, label: string, auto = false) {
  const data = JSON.stringify(await backupExport(db, uid));
  if (data.length > MAX_STORED) throw new BackupError('Dein Konto ist zu groß für eine gespeicherte Sicherung. Lade die Sicherung stattdessen als Datei herunter.', 413);
  const id = crypto.randomUUID();
  const parsed = JSON.parse(data) as Backup;
  await db.prepare('INSERT INTO backups (user_id, id, label, auto, activities, size, created_at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(uid, id, label.slice(0, 80), auto ? 1 : 0, parsed.activities.filter(a => !a.deleted).length, data.length, parsed.createdAt, data).run();
  // Old automatic snapshots make room first, the ones made by hand only when there is no other way.
  await db.prepare('DELETE FROM backups WHERE user_id = ?1 AND id IN (SELECT id FROM backups WHERE user_id = ?1 ORDER BY auto, created_at DESC LIMIT -1 OFFSET ?2)').bind(uid, KEEP).run();
  return { id };
}

export const backupList = (db: D1Database, uid: string) =>
  db.prepare('SELECT id, label, auto, activities, size, created_at FROM backups WHERE user_id = ? ORDER BY created_at DESC').bind(uid).all().then(r => r.results);

export const backupGet = (db: D1Database, uid: string, id: string) =>
  db.prepare('SELECT data FROM backups WHERE user_id = ? AND id = ?').bind(uid, id).first<{ data: string }>().then(r => r?.data ?? null);

export const backupDelete = (db: D1Database, uid: string, id: string) => db.prepare('DELETE FROM backups WHERE user_id = ? AND id = ?').bind(uid, id).run();

function check(raw: unknown): Backup {
  const b = raw as Backup;
  if (!b || b.format !== FORMAT || b.version !== 1 || !Array.isArray(b.activities) || !Array.isArray(b.docs)) throw new BackupError('Das ist keine Sicherung von Depot.');
  if (b.activities.some(a => typeof a?.id !== 'string' || !a.id) || b.docs.some(d => typeof d?.kind !== 'string' || typeof d?.id !== 'string')) throw new BackupError('Die Sicherung ist beschädigt.');
  return b;
}

/**
 * Replaces activities and documents of the account with the snapshot. The current state is saved first,
 * and delete and insert run in one transaction, so a failed restore changes nothing.
 */
export async function backupRestore(db: D1Database, uid: string, raw: unknown, kinds: string[], maxActivities: number) {
  const b = check(raw);
  if (b.activities.length > maxActivities) throw new BackupError(`Mehr als ${maxActivities} Aktivitäten pro Konto sind nicht möglich.`, 413);
  const docs = b.docs.filter(d => kinds.includes(d.kind));
  await backupCreate(db, uid, 'Vor der Wiederherstellung', true);
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [db.prepare('DELETE FROM activities WHERE user_id = ?').bind(uid), db.prepare('DELETE FROM docs WHERE user_id = ?').bind(uid)];
  for (let i = 0; i < b.activities.length; i += 300)
    stmts.push(db.prepare(
      `INSERT INTO activities (user_id, ${ACT_COLS.join(', ')})
       SELECT ?2, ${ACT_COLS.map(c => (c === 'deleted' ? `COALESCE(json_extract(value, '$.deleted'), 0)` : c === 'updated_at' ? `COALESCE(json_extract(value, '$.updated_at'), ?3)` : `json_extract(value, '$.${c}')`)).join(', ')} FROM json_each(?1)`,
    ).bind(JSON.stringify(b.activities.slice(i, i + 300)), uid, now));
  for (let i = 0; i < docs.length; i += 200)
    stmts.push(db.prepare(`INSERT INTO docs (user_id, kind, id, data, updated_at) SELECT ?2, json_extract(value, '$.kind'), json_extract(value, '$.id'), json_extract(value, '$.data'), ?3 FROM json_each(?1)`)
      .bind(JSON.stringify(docs.slice(i, i + 200).map(d => ({ kind: d.kind, id: d.id, data: JSON.stringify(d.data) }))), uid, now));
  await db.batch(stmts);
  return { activities: b.activities.filter(a => !a.deleted).length, docs: docs.length };
}

export const BACKUP_MAX_FILE = MAX_FILE;
