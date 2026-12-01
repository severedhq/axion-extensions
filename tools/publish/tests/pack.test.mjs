// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { readZip, contentsOf, unixMode, crc32, sha256 } from '../lib/zip.mjs';
import { inspect } from '../lib/archive.mjs';
import { PackError, loadSource, pack, listing, changelogFor, httpsUrl } from '../lib/pack.mjs';

const repo = new URL('../../../', import.meta.url).pathname;

// A PNG header that says it is this wide and high. Enough for the size check.
function png(width, height) {
  const header = Buffer.alloc(24);
  Buffer.from('\x89PNG\r\n\x1a\n\0\0\0\rIHDR', 'latin1').copy(header);
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return header;
}

const ELF = Buffer.concat([Buffer.from('\x7fELF\x02\x01\x01', 'latin1'), Buffer.alloc(11), Buffer.from([0x3E, 0]), Buffer.alloc(44)]);

// Writes a small extension to a temp folder. `files` adds to or replaces the basics.
function extension(t, files = {}) {
  const folder = mkdtempSync(path.join(tmpdir(), 'axion-publish-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const all = {
    'extension.json': JSON.stringify({ format: 1, id: 'com.example.packed', name: 'Packed', version: '1.2.0', license: 'MIT', requires: { sdk: 1 }, ui: { main: 'ui/main.js' } }),
    'image.png': png(1000, 1000),
    'README.md': '# Packed\n',
    'LICENSE': 'MIT\n',
    'ui/main.js': 'export default {};\n',
    ...files,
  };
  for (const [name, data] of Object.entries(all)) {
    if (data === null) continue;
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), data);
  }
  return folder;
}

const names = zip => readZip(zip).map(entry => entry.raw.toString());

test('pack keeps what an extension is made of, and says what it left at the top', t => {
  const folder = extension(t, {
    'tests/a.test.mjs': '', 'screenshot.jpg': 'jpg', 'notes.txt': 'x', 'cloud.json': '{"screenshot": "screenshot.jpg"}',
    'CHANGELOG.md': '## 1.2.0\nNew.\n', '.gitignore': 'dist/', 'ui/.DS_Store': 'x', 'ui/.cache/x.js': 'x', 'Presets/b.json': '{}', 'Presets/a.json': '{}',
  });
  const packed = pack(loadSource(folder));

  assert.deepEqual(names(packed.zip), ['LICENSE', 'Presets/a.json', 'Presets/b.json', 'README.md', 'extension.json', 'image.png', 'ui/main.js']);
  assert.deepEqual(packed.leftOut, ['notes.txt', 'tests/']);
  assert.equal(packed.zipName, 'com.example.packed-1.2.0.zip');
});

test('the same files give the same zip, whatever the modes and times on disk', t => {
  const folder = extension(t);
  const first = pack(loadSource(folder));
  chmodSync(path.join(folder, 'ui/main.js'), 0o777);
  writeFileSync(path.join(folder, 'README.md'), '# Packed\n');
  assert.equal(pack(loadSource(folder)).sha256, first.sha256);
});

test('a program in a device bundle can run; everything else is a plain file', t => {
  const folder = extension(t, { 'Devices/Verb/manifest.json': '{}', 'Devices/Verb/Verb.lv2/verb.so': ELF });
  const { zip } = pack(loadSource(folder));
  const modes = Object.fromEntries(readZip(zip).map(entry => [entry.raw.toString(), unixMode(entry) & 0o7777]));

  assert.equal(modes['Devices/Verb/Verb.lv2/verb.so'], 0o755);
  assert.equal(modes['ui/main.js'], 0o644);
  assert.deepEqual(inspect(zip).executables, ['Devices/Verb/Verb.lv2/verb.so']);
});

test('the contents digest is the one Severed Cloud computes', t => {
  const folder = extension(t, { 'image.png': null, 'README.md': null, 'LICENSE': null, 'ui/main.js': null, 'extension.json': '{}' });
  const { zip } = pack(loadSource(folder));
  // One line per file: path, size, CRC-32 and mode, tab-separated.
  const line = `extension.json\t2\t${crc32(Buffer.from('{}')).toString(16).padStart(8, '0')}\t0644\n`;
  assert.equal(contentsOf(readZip(zip)), sha256(Buffer.from(line)));
  assert.equal(crc32(Buffer.from('{}')), zlib.crc32?.('{}') ?? crc32(Buffer.from('{}')));
});

test('a big file that shrinks to nearly nothing is stored, so it is not taken for a zip bomb', t => {
  const folder = extension(t, { 'Media/silence.wav': Buffer.alloc(2 * 1024 * 1024) });
  const { zip } = pack(loadSource(folder));
  assert.equal(readZip(zip).find(entry => entry.raw.toString() === 'Media/silence.wav').method, 0);
  inspect(zip);
});

test('a link is refused instead of followed', t => {
  const folder = extension(t);
  symlinkSync('/etc/hostname', path.join(folder, 'ui/linked.js'));
  assert.throws(() => pack(loadSource(folder)), PackError);
});

test('a folder that is built first is packed from where cloud.json says', t => {
  const folder = extension(t, {
    'extension.json': null, 'image.png': null, 'ui/main.js': null, 'README.md': null, 'LICENSE': null,
    'cloud.json': '{"folder": "dist/out", "description": "README-player.md", "tags": ["midi"]}',
    'README-player.md': 'For players.\n',
    'dist/out/extension.json': JSON.stringify({ format: 1, id: 'com.example.built', name: 'Built', version: '2.0.0', license: 'MIT' }),
    'dist/out/image.png': png(1200, 1000),
  });
  const src = loadSource(folder);
  const packed = pack(src);
  const { parts, warnings } = listing(src, packed.version);

  assert.deepEqual(names(packed.zip), ['extension.json', 'image.png']);
  assert.equal(packed.id, 'com.example.built');
  assert.equal(parts.description, 'For players.');
  assert.deepEqual(parts.tags, ['midi']);
  assert.match(warnings[0], /square is best/);
});

test('cloud.json is refused when it has a field we do not know, or points outside the folder', t => {
  assert.throws(() => loadSource(extension(t, { 'cloud.json': '{"official": true}' })), /does not know: official/);
  assert.throws(() => loadSource(extension(t, { 'cloud.json': '{"folder": "../elsewhere"}' })), /outside/);
  const src = loadSource(extension(t, { 'cloud.json': '{"screenshot": "missing.jpg"}' }));
  assert.throws(() => listing(src, '1.2.0'), /missing\.jpg/);
});

test('a tag is a short label', t => {
  const tagged = tags => listing(loadSource(extension(t, { 'cloud.json': JSON.stringify({ tags }) })), '1.2.0').parts.tags;
  assert.deepEqual(tagged(['midi', 'rig editor', 'Drum & Bass']), ['midi', 'rig editor', 'Drum & Bass']);
  assert.throws(() => tagged(['x']), /2 to 24 characters/);
  assert.throws(() => tagged(['no/slashes']), /2 to 24 characters/);
  assert.throws(() => tagged(['one', 'two', 'three', 'four', 'five', 'six']), /at most 5/);
  assert.equal(tagged(['one', 'two', 'three', 'four', 'MIDI', 'midi']).length, 6);
});

test('an Image that is too small is refused before anything is sent', t => {
  const src = loadSource(extension(t, { 'image.png': png(512, 512) }));
  assert.throws(() => listing(src, '1.2.0'), /at least 1000/);
});

test('the changelog sent is the section for the version', () => {
  const text = '# Changelog\n\n## 1.3.0\n\n- New pages.\n- Faster.\n\n## [1.2.0] - 2026-11-01\n\nOlder.\n';
  assert.equal(changelogFor(text, '1.3.0'), '- New pages.\n- Faster.');
  assert.equal(changelogFor(text, '1.2.0'), 'Older.');
  assert.equal(changelogFor(text, '1.1.0'), '');
});

test('a git remote becomes an https address without its sign-in', () => {
  assert.equal(httpsUrl('git@github.com:severedhq/axion-extensions.git'), 'https://github.com/severedhq/axion-extensions');
  assert.equal(httpsUrl('https://user:secret@github.com/severedhq/axion-extensions.git'), 'https://github.com/severedhq/axion-extensions');
  assert.equal(httpsUrl('ssh://git@github.com/severedhq/axion-extensions'), 'https://github.com/severedhq/axion-extensions');
  assert.equal(httpsUrl('/home/me/repo'), null);
});

for (const name of ['grid-editor', 'tenfold']) {
  test(`${name} packs into a zip the rules accept`, () => {
    const src = loadSource(path.join(repo, name));
    const packed = pack(src);
    assert.equal(inspect(packed.zip).manifest.id, packed.id);
    listing(src, packed.version);
  });
}
