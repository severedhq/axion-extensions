// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// The test zips are a copy of Severed Cloud's, with what the cloud says about
// each one. Our local check has to give the same answer for every zip.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { inspect } from '../lib/archive.mjs';
import { ZipError } from '../lib/zip.mjs';

const folder = new URL('./extension-zips/', import.meta.url);
const { zips } = JSON.parse(readFileSync(new URL('verdicts.json', folder)));

test('every test zip has a verdict, and every verdict a zip', () => {
  const here = readdirSync(folder).filter(name => name.endsWith('.zip')).sort();
  assert.deepEqual(here, Object.keys(zips).sort());
});

for (const [name, expected] of Object.entries(zips)) {
  test(`${name} is ${expected.verdict}`, () => {
    const buf = readFileSync(new URL(name, folder));
    if (expected.verdict === 'refused') {
      assert.throws(() => inspect(buf), ZipError);
      return;
    }
    const found = inspect(buf);
    assert.equal(found.manifest.id, expected.id);
    assert.equal(found.manifest.version, expected.version);
    assert.deepEqual(found.executables, expected.executables);
  });
}
