CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS credentials (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0, transports TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS credentials_user ON credentials (user_id);
CREATE TABLE IF NOT EXISTS activities (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  type TEXT, date TEXT, isin TEXT, name TEXT,
  shares REAL, price REAL, amount REAL, fee REAL, tax REAL,
  source TEXT, doc TEXT, file TEXT, note TEXT, portfolio TEXT, meta TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS activities_isin ON activities (isin);
CREATE TABLE IF NOT EXISTS docs (user_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, kind, id));
CREATE TABLE IF NOT EXISTS instruments (isin TEXT PRIMARY KEY, data TEXT NOT NULL, resolved_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS prices (isin TEXT PRIMARY KEY, series TEXT NOT NULL, from_date TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS logos (id TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS fund_holdings (isin TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bank_accounts (user_id TEXT NOT NULL, uid TEXT NOT NULL, session_id TEXT NOT NULL, bank TEXT NOT NULL, name TEXT NOT NULL, iban TEXT NOT NULL, currency TEXT NOT NULL, balance REAL, balance_at INTEGER, valid_until INTEGER NOT NULL, synced_at INTEGER, status TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, uid));
CREATE TABLE IF NOT EXISTS bank_tx (user_id TEXT NOT NULL, id TEXT NOT NULL, account TEXT NOT NULL, date TEXT NOT NULL, amount REAL NOT NULL, currency TEXT NOT NULL, party TEXT NOT NULL, text TEXT NOT NULL, pending INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, id));
CREATE INDEX IF NOT EXISTS bank_tx_account ON bank_tx (user_id, account, date);
CREATE TABLE IF NOT EXISTS backups (user_id TEXT NOT NULL, id TEXT NOT NULL, label TEXT NOT NULL, auto INTEGER NOT NULL DEFAULT 0, activities INTEGER NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (user_id, id));
CREATE TABLE IF NOT EXISTS tr_sessions (user_id TEXT PRIMARY KEY, data TEXT NOT NULL, ready INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL);
