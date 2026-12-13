import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities, cleanText } from '../src/text.mjs';

test('decodeEntities: numerisch (hex und dezimal) und benannt', () => {
  assert.equal(decodeEntities('&#xD6;sterreich'), 'Österreich');
  assert.equal(decodeEntities('B&#xFC;hnenpr&#xE4;senz'), 'Bühnenpräsenz');
  assert.equal(decodeEntities('Tom &#38; Jerry &amp; &quot;Co&quot;'), 'Tom & Jerry & "Co"');
  assert.equal(decodeEntities('&#x201E;Champions&#x201C;'), '„Champions“');
});

test('cleanText: "null", leer und nur Leerzeichen werden zu null', () => {
  assert.equal(cleanText('null'), null);
  assert.equal(cleanText('  '), null);
  assert.equal(cleanText(undefined), null);
  assert.equal(cleanText('  Hallo   Welt '), 'Hallo Welt');
});
