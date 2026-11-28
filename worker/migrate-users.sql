-- One-off: moves the single-user tables to per-user tables. Existing rows go to the user `owner`.
CREATE TABLE activities_new (
  user_id TEXT NOT NULL, id TEXT NOT NULL, type TEXT, date TEXT, isin TEXT, name TEXT,
  shares REAL, price REAL, amount REAL, fee REAL, tax REAL,
  source TEXT, doc TEXT, file TEXT, note TEXT, portfolio TEXT,
  deleted INTEGER NOT NULL DEFAULT 0, updated_at INTEGER, PRIMARY KEY (user_id, id)
);
INSERT INTO activities_new SELECT 'owner', id, type, date, isin, name, shares, price, amount, fee, tax, source, doc, file, note, portfolio, deleted, updated_at FROM activities;
DROP TABLE activities;
ALTER TABLE activities_new RENAME TO activities;
CREATE INDEX activities_isin ON activities (isin);
CREATE TABLE docs_new (user_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, kind, id));
INSERT INTO docs_new SELECT 'owner', kind, id, data, updated_at FROM docs;
DROP TABLE docs;
ALTER TABLE docs_new RENAME TO docs;
