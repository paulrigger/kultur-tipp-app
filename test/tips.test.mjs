import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBewertung, setBewertung, getTip, listTips } from '../src/tips.mjs';
import { buildFeedbackRows, FEEDBACK_COLUMNS } from '../src/feedback.mjs';
import { openDb } from '../src/db.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const tempDb = () => openDb(join(tmpdir(), `kultur-test-${randomUUID()}.db`));

test('validateBewertung akzeptiert die vier Werte und null', () => {
  for (const b of ['👍', '👎', '🎟', '✓', null]) {
    assert.equal(validateBewertung({ bewertung: b, kommentar: '' }).bewertung, b);
  }
});

test('validateBewertung lehnt unbekannte Werte ab', () => {
  assert.throws(() => validateBewertung({ bewertung: 'x' }), RangeError);
});

test('validateBewertung kürzt Kommentar und lehnt zu lange ab', () => {
  assert.equal(validateBewertung({ bewertung: '👍', kommentar: '  hi  ' }).kommentar, 'hi');
  assert.equal(validateBewertung({ bewertung: '👍', kommentar: '   ' }).kommentar, null);
  assert.throws(() => validateBewertung({ bewertung: '👍', kommentar: 'x'.repeat(2001) }), RangeError);
});

test('setBewertung schreibt Bewertung, Kommentar, Zeitstempel und setzt unread=0', () => {
  const db = tempDb();
  db.prepare("INSERT INTO tip (id, titel, termin_raw, termin_start) VALUES ('a', 'Konzert', '2026-12-20', '2026-12-20')").run();
  const now = new Date('2026-12-13T10:00:00Z');
  assert.equal(setBewertung(db, 'a', { bewertung: '👍', kommentar: 'schön' }, now), true);
  const t = getTip(db, 'a');
  assert.equal(t.bewertung, '👍');
  assert.equal(t.kommentar, 'schön');
  assert.equal(t.bewertet_am, now.toISOString());
  assert.equal(t.unread, 0);
});

test('setBewertung mit null löscht die Bewertung', () => {
  const db = tempDb();
  db.prepare("INSERT INTO tip (id, titel, bewertung, bewertet_am) VALUES ('a', 'X', '👎', '2026-12-01T00:00:00Z')").run();
  setBewertung(db, 'a', { bewertung: null, kommentar: '' });
  assert.equal(getTip(db, 'a').bewertet_am, null);
  assert.equal(getTip(db, 'a').bewertung, null);
});

test('setBewertung auf unbekannte id gibt false zurück', () => {
  const db = tempDb();
  assert.equal(setBewertung(db, 'gibt-es-nicht', { bewertung: '👍' }), false);
});

test('listTips blendet archivierte aus', () => {
  const db = tempDb();
  db.prepare("INSERT INTO tip (id, titel, archived) VALUES ('a', 'A', 0), ('b', 'B', 1)").run();
  assert.deepEqual(listTips(db).map((t) => t.id), ['a']);
});

test('buildFeedbackRows: nur Bewertungen der letzten 12 Monate, Spaltenreihenfolge stimmt', () => {
  const now = new Date('2026-12-13T00:00:00Z');
  const tips = [
    { id: 'neu', titel: 'Neu', termin_raw: '2026-12-20', bewertung: '👍', kommentar: null, bewertet_am: '2026-12-10T00:00:00Z' },
    { id: 'alt', titel: 'Alt', bewertung: '👎', bewertet_am: '2025-06-01T00:00:00Z' },
    { id: 'unbewertet', titel: 'U', bewertung: null, bewertet_am: null },
  ];
  const rows = buildFeedbackRows(tips, now);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].length, FEEDBACK_COLUMNS.length);
  assert.equal(rows[0][FEEDBACK_COLUMNS.indexOf('id')], 'neu');
  assert.equal(rows[0][FEEDBACK_COLUMNS.indexOf('bewertung')], '👍');
});
