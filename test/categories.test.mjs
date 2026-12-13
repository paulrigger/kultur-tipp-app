import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kategorieFor, regionFor } from '../src/categories.mjs';
import { decorate, listTips, setGemerkt, todayVienna } from '../src/tips.mjs';
import { openDb } from '../src/db.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

test('kategorieFor ordnet Sheet-Sparten den Brief-Kategorien zu', () => {
  assert.equal(kategorieFor('Konzert'), 'Konzerte');
  assert.equal(kategorieFor('Ausstellung'), 'Ausstellungen');
  assert.equal(kategorieFor('Theater'), 'Theater');
  assert.equal(kategorieFor('Kabarett'), 'Theater');
  assert.equal(kategorieFor('Tanz'), 'Tanz');
  assert.equal(kategorieFor('Irgendwas'), 'Sonstiges');
  assert.equal(kategorieFor(null), 'Sonstiges');
});

test('regionFor: Vorarlberg als Standard, CH und DE erkennbar', () => {
  assert.equal(regionFor('Bregenz'), 'Vorarlberg');
  assert.equal(regionFor('Zürich'), 'CH');
  assert.equal(regionFor('Lindau'), 'DE');
});

test('decorate markiert vergangene Termine', () => {
  const t = { id: 'a', termin_start: '2026-11-03T12:15', sparte: 'Konzert', ort: 'Bregenz', gemerkt: 0 };
  assert.equal(decorate(t, '2026-12-13').past, true);
  assert.equal(decorate({ ...t, termin_start: '2026-12-20T19:00' }, '2026-12-13').past, false);
  assert.equal(decorate({ ...t, termin_start: null }, '2026-12-13').past, false);
});

test('todayVienna liefert das lokale Datum', () => {
  assert.match(todayVienna(new Date('2026-12-13T23:30:00Z')), /^\d{4}-\d{2}-\d{2}$/);
});

test('listTips: Feed, Archiv, Merkliste und Filter', () => {
  const db = openDb(join(tmpdir(), `kultur-cat-${randomUUID()}.db`));
  db.prepare(`INSERT INTO tip (id, titel, sparte, ort, termin_start, bewertung) VALUES
    ('zukunft', 'Zukunft', 'Konzert', 'Bregenz', '2099-01-01T20:00', NULL),
    ('vergangen', 'Vergangen', 'Theater', 'Zürich', '2020-01-01T20:00', '👍')`).run();
  const now = new Date('2026-12-13T10:00:00Z');
  assert.deepEqual(listTips(db, {}, now).map((t) => t.id), ['zukunft']);
  assert.deepEqual(listTips(db, { view: 'archiv' }, now).map((t) => t.id), ['vergangen']);
  assert.equal(listTips(db, { kategorie: 'Konzerte' }, now).length, 1);
  assert.equal(listTips(db, { region: 'CH' }, now).length, 0);
  assert.equal(listTips(db, { unbewertet: true }, now).length, 1);
  setGemerkt(db, 'zukunft', true, now);
  assert.deepEqual(listTips(db, { view: 'merkliste' }, now).map((t) => t.id), ['zukunft']);
  setGemerkt(db, 'zukunft', false, now);
  assert.equal(listTips(db, { view: 'merkliste' }, now).length, 0);
});
