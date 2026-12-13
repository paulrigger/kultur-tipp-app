// Editable categories (Profil -> Kategorien). SQLite is the truth; the Sheet tab "Kategorien" is mirrored from here
// so the scheduled task knows which category names are valid and which keywords map to them.
import { DEFAULT_KATEGORIEN, DEFAULT_WOERTER, setKategorien } from './categories.mjs';

const NAME_MAX = 40;
const WORD_MAX = 40;
const WORDS_PER_CAT = 30;
const CAT_MAX = 30;

// Creates the seed on the first start, then loads the active state into the category logic.
export function loadKategorien(db) {
  const count = db.prepare('SELECT COUNT(*) n FROM kategorie').get().n;
  if (count === 0) {
    const ins = db.prepare('INSERT INTO kategorie (name, reihenfolge, woerter) VALUES (?, ?, ?)');
    DEFAULT_KATEGORIEN.forEach((name, i) => ins.run(name, i, (DEFAULT_WOERTER[name] ?? []).join(', ')));
  }
  const rows = listKategorien(db);
  activate(rows);
  return rows;
}

export function listKategorien(db) {
  return db.prepare('SELECT name, woerter FROM kategorie ORDER BY reihenfolge, name').all()
    .map((r) => ({ name: r.name, woerter: r.woerter ? r.woerter.split(',').map((w) => w.trim()).filter(Boolean) : [] }));
}

function activate(rows) {
  const kategorien = rows.map((r) => r.name);
  setKategorien(kategorien.length ? kategorien : ['Sonstiges'], rows.map((r) => ({ kategorie: r.name, woerter: r.woerter })));
}

// Validates and replaces the whole list. Rejects duplicates and empty names; the list may not be empty.
export function replaceKategorien(db, input) {
  if (!Array.isArray(input)) throw new RangeError('Kategorien müssen eine Liste sein');
  const seen = new Set();
  const clean = [];
  for (const r of input) {
    const name = String(r?.name ?? '').trim();
    if (!name) continue;
    if (name.length > NAME_MAX) throw new RangeError(`Kategorie zu lang (max. ${NAME_MAX} Zeichen): ${name.slice(0, 20)}…`);
    if (seen.has(name.toLowerCase())) throw new RangeError(`Kategorie doppelt: ${name}`);
    seen.add(name.toLowerCase());
    const woerter = (Array.isArray(r?.woerter) ? r.woerter : String(r?.woerter ?? '').split(','))
      .map((w) => String(w).trim().toLowerCase().slice(0, WORD_MAX)).filter(Boolean);
    if (woerter.length > WORDS_PER_CAT) throw new RangeError(`Zu viele Schlüsselwörter bei ${name} (max. ${WORDS_PER_CAT})`);
    clean.push({ name, woerter });
  }
  if (!clean.length) throw new RangeError('Mindestens eine Kategorie ist nötig');
  if (clean.length > CAT_MAX) throw new RangeError(`Zu viele Kategorien (max. ${CAT_MAX})`);

  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM kategorie');
    const ins = db.prepare('INSERT INTO kategorie (name, reihenfolge, woerter) VALUES (?, ?, ?)');
    clean.forEach((r, i) => ins.run(r.name, i, r.woerter.join(', ')));
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  const rows = listKategorien(db);
  activate(rows);
  return rows;
}
