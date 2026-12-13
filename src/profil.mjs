// Profile and sources (Profil-Seite). SQLite is the truth; the Sheet tabs are mirrored from here.
export const PRIORITAETEN = ['hoch', 'mittel', 'niedrig'];

export function listProfil(db) {
  return {
    profil: db.prepare('SELECT id, bereich, eintrag, quelle FROM profil_item ORDER BY id').all(),
    quellen: db.prepare('SELECT name, ort, prioritaet FROM quelle_item ORDER BY name').all(),
  };
}

// Replaces the whole profile list (simple editor: one save writes all rows).
export function replaceProfil(db, rows) {
  if (!Array.isArray(rows)) throw new RangeError('Profil muss eine Liste sein');
  const clean = rows
    .map((r) => ({
      bereich: String(r?.bereich ?? '').trim().slice(0, 60),
      eintrag: String(r?.eintrag ?? '').trim().slice(0, 300),
      quelle: String(r?.quelle ?? '').trim().slice(0, 60),
    }))
    .filter((r) => r.bereich || r.eintrag);
  if (clean.length > 200) throw new RangeError('Zu viele Einträge (max. 200)');
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM profil_item');
    const ins = db.prepare('INSERT INTO profil_item (bereich, eintrag, quelle) VALUES (?, ?, ?)');
    for (const r of clean) ins.run(r.bereich, r.eintrag, r.quelle);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return clean.length;
}

export function replaceQuellen(db, rows) {
  if (!Array.isArray(rows)) throw new RangeError('Quellen müssen eine Liste sein');
  const clean = rows
    .map((r) => ({
      name: String(r?.name ?? '').trim().slice(0, 120),
      ort: String(r?.ort ?? '').trim().slice(0, 80),
      prioritaet: PRIORITAETEN.includes(r?.prioritaet) ? r.prioritaet : 'mittel',
    }))
    .filter((r) => r.name);
  if (clean.length > 200) throw new RangeError('Zu viele Quellen (max. 200)');
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM quelle_item');
    const ins = db.prepare('INSERT OR REPLACE INTO quelle_item (name, ort, prioritaet) VALUES (?, ?, ?)');
    for (const r of clean) ins.run(r.name, r.ort, r.prioritaet);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return clean.length;
}
