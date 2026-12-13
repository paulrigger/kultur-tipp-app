// Tips and ratings (Phase 2). Pure validation + thin SQLite access.
export const BEWERTUNGEN = ['👍', '👎', '🎟', '✓'];
export const KOMMENTAR_MAX = 2000;

// Returns a clean { bewertung, kommentar } or throws a RangeError with a German message.
export function validateBewertung(input) {
  const bewertung = input?.bewertung ?? null;
  if (bewertung !== null && !BEWERTUNGEN.includes(bewertung)) {
    throw new RangeError('Unbekannte Bewertung');
  }
  const kommentar = (input?.kommentar ?? '').toString().trim();
  if (kommentar.length > KOMMENTAR_MAX) {
    throw new RangeError(`Kommentar zu lang (max. ${KOMMENTAR_MAX} Zeichen)`);
  }
  return { bewertung, kommentar: kommentar || null };
}

// Sets rating + comment. Ohne Bewertung (null) wird die Bewertung gelöscht.
// Returns false if the tip does not exist.
export function setBewertung(db, id, input, now = new Date()) {
  const { bewertung, kommentar } = validateBewertung(input);
  const bewertet_am = bewertung || kommentar ? now.toISOString() : null;
  const res = db
    .prepare('UPDATE tip SET bewertung = ?, kommentar = ?, bewertet_am = ?, unread = 0 WHERE id = ?')
    .run(bewertung, kommentar, bewertet_am, id);
  return res.changes > 0;
}

export function getTip(db, id) {
  return db.prepare('SELECT * FROM tip WHERE id = ?').get(id) ?? null;
}

export function listTips(db) {
  return db
    .prepare('SELECT * FROM tip WHERE archived = 0 ORDER BY termin_start IS NULL, termin_start, titel')
    .all();
}
