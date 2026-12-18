import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDb } from '../src/db.mjs';
import { listTips, setGemerkt, dedupeTips, isRecent } from '../src/tips.mjs';

const tempDb = () => openDb(join(tmpdir(), `kultur-dur-${randomUUID()}.db`));
const now = new Date('2026-12-18T09:00:00Z');

test('Durchsehen: gemerkte Tipps fehlen im Feed, stehen in der Merkliste', () => {
  const db = tempDb();
  db.prepare("INSERT INTO tip (id, titel, venue, termin_start) VALUES ('a', 'A', 'V1', '2099-01-10T20:00'), ('b', 'B', 'V2', '2099-01-11T20:00')").run();
  setGemerkt(db, 'a', true, now);
  assert.deepEqual(listTips(db, {}, now).map((t) => t.id), ['b']);
  assert.deepEqual(listTips(db, { view: 'merkliste' }, now).map((t) => t.id), ['a']);
});

test('Durchsehen: undatierte Tipps verschwinden nach einer Woche', () => {
  const db = tempDb();
  db.prepare("INSERT INTO tip (id, titel, venue, created_at) VALUES ('alt', 'Alt', 'V', '2026-12-01 10:00:00'), ('neu', 'Neu', 'V', '2026-12-17 10:00:00')").run();
  assert.deepEqual(listTips(db, {}, now).map((t) => t.id), ['neu']);
});

test('Dubletten: gleicher Titel, Ort und Start werden zu einem Tipp', () => {
  const db = tempDb();
  db.prepare(`INSERT INTO tip (id, titel, venue, termin_raw, termin_start) VALUES
    ('x1', 'Jazz im Rössle', 'Rössle', 'Sa 29.11.2099', '2099-11-29T20:00'),
    ('x2', 'Jazz im Rössle', 'Rössle', 'Sa. 29.11.2099 20:00', '2099-11-29T20:00')`).run();
  assert.equal(listTips(db, {}, now).length, 1);
});

test('Dubletten: der bereits bewertete bleibt', () => {
  const list = [
    { id: 'a', titel: 'X', venue: 'V', termin_start: '2099-01-01T20:00', termin_raw: '', bewertung: null, gemerkt: false },
    { id: 'b', titel: 'X', venue: 'V', termin_start: '2099-01-01T20:00', termin_raw: '', bewertung: '👍', gemerkt: false },
  ];
  assert.deepEqual(dedupeTips(list).map((t) => t.id), ['b']);
});

test('isRecent: innerhalb von 7 Tagen ja, danach nein', () => {
  assert.equal(isRecent('2026-12-15 10:00:00', now), true);
  assert.equal(isRecent('2026-12-01 10:00:00', now), false);
});
