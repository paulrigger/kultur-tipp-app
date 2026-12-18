// SQLite access and schema for the Kultur app.
// SQLite on the Pi is the single source of truth; the Google Sheet is only a mailbox.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS tip (
  id TEXT PRIMARY KEY,
  lauf TEXT, termin_raw TEXT, termin_start TEXT,
  titel TEXT, sparte TEXT, venue TEXT, ort TEXT, preis TEXT,
  link TEXT, kategorie TEXT,
  beschreibung TEXT, beschreibung_quelle TEXT,
  warum TEXT,
  bild_url TEXT, bild_file TEXT,
  vvk_bis TEXT,
  bewertung TEXT,
  kommentar TEXT, bewertet_am TEXT,
  unread INTEGER DEFAULT 1,
  archived INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS profil_item (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bereich TEXT, eintrag TEXT, quelle TEXT
);
CREATE TABLE IF NOT EXISTS quelle_item (
  name TEXT PRIMARY KEY, ort TEXT, prioritaet TEXT
);
CREATE TABLE IF NOT EXISTS push_sub (endpoint TEXT PRIMARY KEY, keys_json TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS notified (tip_id TEXT, kind TEXT, sent_at TEXT, PRIMARY KEY (tip_id, kind));
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS kategorie (
  name TEXT PRIMARY KEY, reihenfolge INTEGER, woerter TEXT
);
CREATE TABLE IF NOT EXISTS venue_logo (
  venue TEXT PRIMARY KEY, file TEXT, quelle_url TEXT, status TEXT, geprueft_am TEXT
);
CREATE TABLE IF NOT EXISTS geo (
  ort TEXT PRIMARY KEY, lat REAL, lon REAL, status TEXT, geprueft_am TEXT
);
`;

// Columns added after the first release. ALTER only when missing, so old databases keep working.
const COLUMNS = {
  tip: {
    gemerkt: 'INTEGER DEFAULT 0',
    gemerkt_am: 'TEXT',
    region: 'TEXT',
    kategorie_brief: 'TEXT',
    bild_quelle: 'TEXT',
    termin_ende: 'TEXT',
    termin_abweichung: 'TEXT',
    angereichert_am: 'TEXT',
    spotify_url: 'TEXT',
    youtube_url: 'TEXT',
    ticket_url: 'TEXT',
    vvk_start: 'TEXT',
    uninteressant: 'INTEGER DEFAULT 0',
    uninteressant_am: 'TEXT',
  },
};

function ensureColumns(db) {
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const have = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const [name, type] of Object.entries(cols)) {
      if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
    }
  }
}

export function openDb(path) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  ensureColumns(db);
  return db;
}
