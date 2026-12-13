import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db.mjs';
import { loadKategorien, replaceKategorien, listKategorien } from '../src/kategorien.mjs';
import { kategorieFor, getKategorien } from '../src/categories.mjs';

const tempDb = () => openDb(join(tmpdir(), `kultur-kat-${randomUUID()}.db`));

test('loadKategorien legt beim ersten Start den Standard an', () => {
  const db = tempDb();
  const rows = loadKategorien(db);
  assert.ok(rows.some((r) => r.name === 'Konzerte'));
  assert.equal(kategorieFor('Konzert'), 'Konzerte');
});

test('replaceKategorien: neue Kategorie wirkt sofort auf die Einordnung', () => {
  const db = tempDb();
  loadKategorien(db);
  replaceKategorien(db, [
    { name: 'Kabarett', woerter: ['kabarett', 'comedy'] },
    { name: 'Sonstiges', woerter: [] },
  ]);
  assert.equal(kategorieFor('Kabarett'), 'Kabarett');
  assert.equal(kategorieFor('Konzert'), 'Sonstiges');
  assert.deepEqual(getKategorien(), ['Kabarett', 'Sonstiges']);
  assert.equal(listKategorien(db).length, 2);
});

test('replaceKategorien: lehnt Dubletten, leere Liste und zu lange Namen ab', () => {
  const db = tempDb();
  loadKategorien(db);
  assert.throws(() => replaceKategorien(db, [{ name: 'A' }, { name: 'a' }]), RangeError);
  assert.throws(() => replaceKategorien(db, [{ name: '  ' }]), RangeError);
  assert.throws(() => replaceKategorien(db, [{ name: 'x'.repeat(41) }]), RangeError);
  assert.throws(() => replaceKategorien(db, 'nein'), RangeError);
  // a failed save leaves the old list in place
  assert.ok(listKategorien(db).some((r) => r.name === 'Konzerte'));
});

test('replaceKategorien: Schlüsselwörter werden getrimmt, klein geschrieben, leere verworfen', () => {
  const db = tempDb();
  loadKategorien(db);
  const rows = replaceKategorien(db, [{ name: 'Film', woerter: ' Kino , , FILM ' }]);
  assert.deepEqual(rows[0].woerter, ['kino', 'film']);
});
