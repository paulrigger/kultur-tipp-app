// Catches missing packages or broken imports before a deploy (the server itself is not started here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

for (const f of readdirSync(SRC).filter((n) => n.endsWith('.mjs') && n !== 'server.mjs')) {
  test(`import ${f}`, async () => {
    const mod = await import(join(SRC, f));
    assert.ok(mod);
  });
}
