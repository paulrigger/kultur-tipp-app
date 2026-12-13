import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db.mjs';
import { listTips, setUninteressant } from '../src/tips.mjs';
import { pickHighlights } from '../src/highlights.mjs';

test('ausgeblendete Tipps erscheinen nicht im Feed, aber in der Ausgeblendet-Ansicht', () => {
  const db = openDb(join(tmpdir(), `kultur-unint-${randomUUID()}.db`));
  db.prepare("INSERT INTO tip (id, titel, sparte, ort, termin_start) VALUES ('a', 'A', 'Konzert', 'Bregenz', '2099-01-01T20:00'), ('b', 'B', 'Theater', 'Bregenz', '2099-01-02T20:00')").run();
  const now = new Date('2026-12-13T10:00:00Z');
  setUninteressant(db, 'a', true, now);
  assert.deepEqual(listTips(db, {}, now).map((t) => t.id), ['b']);
  assert.deepEqual(listTips(db, { view: 'ausgeblendet' }, now).map((t) => t.id), ['a']);
  setUninteressant(db, 'a', false, now);
  assert.deepEqual(listTips(db, {}, now).map((t) => t.id), ['a', 'b']);
});

test('ausgeblendete Tipps tauchen nicht in den Highlights auf', () => {
  const base = { sparte: '', kategorie_brief: 'Konzerte', region: 'Vorarlberg', termin_start: '2026-12-20T20:00', past: false, archived: 0, bewertung: null, venue: 'V', uninteressant: false };
  const tips = [{ ...base, id: 'x', titel: 'Jazz X', venue: 'X', uninteressant: true }, { ...base, id: 'y', titel: 'Jazz Y', venue: 'Y' }];
  const out = pickHighlights(tips, { profil: [{ bereich: 'Musik', eintrag: 'Jazz' }], ratedTips: [], today: '2026-12-13', n: 5 });
  assert.deepEqual(out.map((t) => t.id), ['y']);
});
