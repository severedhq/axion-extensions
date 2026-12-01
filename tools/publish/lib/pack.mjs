// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Turns an extension's source folder into the zip and the listing that go to
// Severed Cloud. cloud.json in the source folder says what the listing is and,
// for an extension that has to be built first, how to build it.

import { readFileSync, readdirSync, existsSync, lstatSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { writeZip, sha256 } from './zip.mjs';
import { TOP_FOLDERS, isTopFile, isElf } from './archive.mjs';

export class PackError extends Error {}
const fail = message => { throw new PackError(message); };

const CLOUD_FIELDS = ['tags', 'description', 'screenshot', 'build', 'folder'];
const MAX_TEXT = 5000;
const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

function readJsonFile(file, what) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    return fail(`${what} cannot be read as JSON: ${error.message}`);
  }
}

// A path named in cloud.json, which has to stay inside the source folder.
function inside(source, name, field) {
  const full = path.resolve(source, String(name));
  if (full !== source && !full.startsWith(source + path.sep)) fail(`cloud.json "${field}" points outside the extension's folder.`);
  return full;
}

// The source folder, its cloud.json (if any) and the folder to pack.
export function loadSource(folder) {
  const source = path.resolve(folder);
  if (!existsSync(source) || !lstatSync(source).isDirectory()) fail(`${folder} is not a folder.`);

  const configFile = path.join(source, 'cloud.json');
  const config = existsSync(configFile) ? readJsonFile(configFile, 'cloud.json') : {};
  if (config === null || typeof config !== 'object' || Array.isArray(config)) fail('cloud.json must hold a JSON object.');
  const unknown = Object.keys(config).filter(key => !CLOUD_FIELDS.includes(key));
  if (unknown.length) fail(`cloud.json has a field it does not know: ${unknown.join(', ')}. It takes ${CLOUD_FIELDS.join(', ')}.`);

  return { source, config, packFolder: config.folder ? inside(source, config.folder, 'folder') : source };
}

// Runs cloud.json's build command, if there is one. It never sees the token.
export function build({ source, config }) {
  if (!config.build) return;
  const env = { ...process.env };
  delete env.SEVERED_CLOUD_TOKEN;
  // The build's output goes to stderr, so ours stays readable by a script.
  const result = spawnSync(String(config.build), { cwd: source, shell: true, env, stdio: ['ignore', 2, 2] });
  if (result.status !== 0) fail(`The build failed (${config.build}).`);
}

// Every file under a folder, as paths with "/" between the parts. Hidden
// files and folders are left out; a link is an error.
function walk(folder, prefix = '') {
  const found = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const rel = prefix + entry.name;
    if (entry.isSymbolicLink()) fail(`${rel} is a symbolic link. Extensions cannot contain links; put the real file there instead.`);
    if (entry.isDirectory()) found.push(...walk(path.join(folder, entry.name), `${rel}/`));
    else if (entry.isFile()) found.push(rel);
    else fail(`${rel} is not an ordinary file or folder.`);
  }
  return found;
}

// The files that go in the zip, and what at the top of the folder was left out.
export function collect(packFolder) {
  if (!existsSync(path.join(packFolder, 'extension.json'))) fail(`There is no extension.json in ${packFolder}.`);

  const names = [];
  const leftOut = [];
  for (const entry of readdirSync(packFolder, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isSymbolicLink()) fail(`${entry.name} is a symbolic link. Extensions cannot contain links; put the real file there instead.`);
    if (entry.isDirectory() && TOP_FOLDERS.includes(entry.name)) names.push(...walk(path.join(packFolder, entry.name), `${entry.name}/`));
    else if (entry.isFile() && isTopFile(entry.name)) names.push(entry.name);
    else leftOut.push(entry.isDirectory() ? `${entry.name}/` : entry.name);
  }

  // Path order, and modes that never depend on the checkout: programs can run,
  // everything else is a plain file.
  const files = names.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))).map(name => {
    const data = readFileSync(path.join(packFolder, name));
    return { name, data, mode: isElf(data) ? 0o755 : 0o644 };
  });
  return { files, leftOut: leftOut.sort() };
}

// Packs the extension: { zip, zipName, id, version, sha256, leftOut }.
export function pack(src) {
  const { files, leftOut: all } = collect(src.packFolder);
  // The listing's own files are meant to stay out, so they are not news.
  const listingFiles = ['cloud.json', 'CHANGELOG.md', src.config.screenshot, src.config.description];
  const leftOut = src.packFolder === src.source ? all.filter(name => !listingFiles.includes(name)) : all;
  const manifest = readJsonFile(path.join(src.packFolder, 'extension.json'), 'extension.json');
  const zip = writeZip(files);
  return {
    zip, leftOut, sha256: sha256(zip), fileCount: files.length,
    id: String(manifest?.id ?? ''), version: String(manifest?.version ?? ''),
    zipName: `${manifest?.id}-${manifest?.version}.zip`,
  };
}

// The part of CHANGELOG.md under the heading for one version ("## 1.3.0").
export function changelogFor(text, version) {
  const lines = text.split(/\r?\n/);
  const heading = line => /^##\s+\[?v?(\d+\.\d+\.\d+)\]?/.exec(line)?.[1];
  const start = lines.findIndex(line => heading(line) === version);
  if (start < 0) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => /^##\s/.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
}

// A PNG's width and height, from its header.
function pngSize(data) {
  const isPng = data.length >= 24 && data.subarray(0, 8).equals(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'));
  return isPng ? [data.readUInt32BE(16), data.readUInt32BE(20)] : null;
}

// The listing that goes with the zip: the pictures, the text and the tags.
// Returns { parts, warnings }; a part that is not there is left out.
export function listing(src, version) {
  const { source, config, packFolder } = src;
  const parts = {};
  const warnings = [];
  const file = (field, name) => {
    const full = inside(source, name, field);
    if (!existsSync(full) || !lstatSync(full).isFile()) fail(`cloud.json "${field}" names ${name}, which is not a file in the extension's folder.`);
    return full;
  };

  const imageFile = path.join(packFolder, 'image.png');
  if (!existsSync(imageFile)) fail('image.png is missing. It is the picture on the extension\'s card, at least 1000 × 1000 pixels.');
  const image = readFileSync(imageFile);
  const size = pngSize(image);
  if (!size) fail('image.png is not a PNG image.');
  if (image.length > MAX_PICTURE_BYTES) fail('image.png is larger than 5 MB.');
  if (size[0] < 1000 || size[1] < 1000) fail(`image.png is ${size[0]} × ${size[1]} pixels. It must be at least 1000 × 1000.`);
  if (size[0] > 4096 || size[1] > 4096) fail(`image.png is ${size[0]} × ${size[1]} pixels. It can be at most 4096 on a side.`);
  if (size[0] !== size[1]) warnings.push(`image.png is ${size[0]} × ${size[1]}: square is best, since wide cards crop a band from the middle.`);
  parts.image = { name: 'image.png', data: image };

  if (config.screenshot != null) {
    const full = file('screenshot', config.screenshot);
    const data = readFileSync(full);
    if (data.length > MAX_PICTURE_BYTES) fail(`${config.screenshot} is larger than 5 MB.`);
    parts.screenshot = { name: path.basename(full), data };
  }

  if (config.description != null) {
    const text = readFileSync(file('description', config.description), 'utf8').trim();
    if ([...text].length > MAX_TEXT) fail(`${config.description} is longer than ${MAX_TEXT} characters, the most a description may be.`);
    if (text) parts.description = text;
  }

  if (config.tags != null) {
    const tags = config.tags;
    if (!Array.isArray(tags) || tags.some(tag => typeof tag !== 'string')) fail('cloud.json "tags" must be a list of tags.');
    // "MIDI" and "midi" are one tag, so they count once.
    const distinct = new Set(tags.map(tag => tag.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')));
    if (distinct.size > 5) fail('cloud.json "tags" must be a list of at most 5 tags.');
    // A tag is a short label, such as "rig editor".
    const odd = tags.find(tag => [...tag.trim()].length < 2 || [...tag.trim()].length > 24 || !/^[\p{L}\p{M}\p{N} \-+&.]+$/u.test(tag.trim()));
    if (odd !== undefined) fail(`cloud.json has the tag "${odd}". A tag is 2 to 24 characters: letters, digits, spaces and - + & . only.`);
    if (tags.length) parts.tags = tags;
  }

  const changelogFile = path.join(source, 'CHANGELOG.md');
  if (existsSync(changelogFile)) {
    const text = changelogFor(readFileSync(changelogFile, 'utf8'), version);
    if ([...text].length > MAX_TEXT) fail(`The CHANGELOG.md section for ${version} is longer than ${MAX_TEXT} characters.`);
    if (text) parts.changelog = text;
    else warnings.push(`CHANGELOG.md has no section headed "## ${version}", so no changelog is sent.`);
  }

  return { parts, warnings };
}

// A git remote as an https:// address, without any sign-in it carries.
export function httpsUrl(remote) {
  const text = String(remote ?? '').trim();
  const scp = /^[\w.-]+@([\w.-]+):(.+)$/.exec(text);
  let url;
  try {
    url = new URL(scp ? `https://${scp[1]}/${scp[2]}` : text);
  } catch {
    return null;
  }
  if (!['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol) || !url.hostname) return null;
  const address = `https://${url.hostname}${url.pathname.replace(/\.git$/, '').replace(/\/+$/, '')}`;
  return address.length <= 255 ? address : null;
}

// Where the zip was built from: { repo, commit }, each only when it is known.
// A folder with uncommitted changes is not what any commit holds, so it names none.
export function sourceOf(source, env = process.env) {
  const git = (...args) => {
    const result = spawnSync('git', ['-C', source, ...args], { encoding: 'utf8' });
    return result.status === 0 ? result.stdout.trim() : null;
  };
  const dirty = git('status', '--porcelain', '--', '.');
  if (dirty === null) return {};
  if (dirty !== '') return { dirty: true };

  const repo = env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY
    ? httpsUrl(`${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}`)
    : httpsUrl(git('remote', 'get-url', 'origin'));
  const commit = git('rev-parse', 'HEAD');
  return {
    ...(repo ? { repo } : {}),
    ...(commit && /^([0-9a-f]{40}|[0-9a-f]{64})$/.test(commit) ? { commit } : {}),
  };
}
