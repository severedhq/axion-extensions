// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// The rules Severed Cloud checks an extension zip against, written a second
// time so a mistake shows up before anything is uploaded. The cloud's dry run
// has the last word; when the two disagree, this file is the one to fix.

import { ZipError, readZip, head, contentsOf } from './zip.mjs';

const MIB = 1024 * 1024;
export const MAX_UPLOAD_BYTES = 200 * MIB;
const MAX_ENTRIES = 20_000;
const MAX_EXPANDED_BYTES = 2048 * MIB;
const MAX_FILE_BYTES = 512 * MIB;
const MAX_RATIO = 200;
const MAX_PATH_BYTES = 240;
const MAX_DEPTH = 12;
const MAX_PRESETS = 4096;

export const TOP_FOLDERS = ['Devices', 'Presets', 'Models', 'IRs', 'Reverbs', 'Cabinets', 'Images', 'Media', 'Setlists', 'Songs', 'ui'];
const RESERVED_PREFIXES = ['com.severedcircuits.', 'com.severed.', 'axion.', 'core.', 'user.', 'factory.'];

const reject = message => { throw new ZipError(message); };
const manifestError = message => reject(`extension.json ${message}`);
const quote = name => `"${name}"`;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isInt = value => Number.isInteger(value);
const bytesOf = text => Buffer.byteLength(text, 'utf8');
const lower = text => text.toLowerCase();

// Files an extension may have at its top, besides the folders above.
export const isTopFile = name => name === 'extension.json' || name === 'image.png' || /^(README|LICENSE|LICENCE)/i.test(name);

// Checks a zip (a Buffer) and says what it holds. Throws a ZipError with a
// reason a person can act on.
export function inspect(buf) {
  if (buf.length === 0) reject('That file is empty.');
  if (buf.length > MAX_UPLOAD_BYTES) reject(`That zip is larger than the ${MAX_UPLOAD_BYTES / MIB} MB limit for an extension.`);

  const zipEntries = readZip(buf);
  if (zipEntries.length > MAX_ENTRIES) reject(`That zip holds more than ${MAX_ENTRIES.toLocaleString('en')} files and folders, the most an extension may have.`);

  const entries = new Map();   // path => { entry, isDir, size }
  const seen = new Map();      // lower-case path => path
  let expanded = 0;

  for (const entry of zipEntries) {
    const shown = entry.raw.toString('utf8');
    if (entry.flags & 0x0001) reject('That zip is password-protected. Upload a zip without a password.');
    if (entry.method !== 0 && entry.method !== 8) reject(`${quote(shown)} is compressed with a method extensions cannot use. Zip the folder again with standard (Deflate) compression.`);
    const type = entryType(entry, shown);

    if (entry.size > MAX_FILE_BYTES) reject(`${quote(shown)} is larger than the ${MAX_FILE_BYTES / MIB} MB limit for one file in an extension.`);
    if (entry.size >= MIB && entry.size > entry.comp * MAX_RATIO) reject(`${quote(shown)} is compressed more than ${MAX_RATIO} to 1, which extensions may not be. Zip the folder again with standard compression.`);
    expanded += entry.size;
    if (expanded > MAX_EXPANDED_BYTES) reject(`That extension is larger than ${MAX_EXPANDED_BYTES / MIB / 1024} GB once unzipped, the most an extension may be.`);

    // What Finder's "Compress" adds is skipped, as the unit skips it.
    if (isMacMetadata(shown)) continue;

    const [name, slash] = entryName(entry.raw);
    const isDir = slash || type === 0o040000;
    if (slash && type === 0o100000) reject(`That zip marks the folder ${quote(name)} as a file.`);
    if (isDir && entry.size > 0) reject(`That zip is damaged (${quote(name)} is a folder with content). Zip the extension folder again.`);

    const key = lower(name);
    if (seen.has(key)) {
      reject(seen.get(key) === name
        ? `That zip holds ${quote(name)} twice. Zip the extension folder again.`
        : `That zip holds both ${quote(seen.get(key))} and ${quote(name)}, which differ only in upper and lower case. Rename one of them.`);
    }
    seen.set(key, name);
    entries.set(name, { entry, isDir, size: entry.size });
  }

  // A folder has one spelling, and no name is both a file and a folder.
  const folders = new Map();
  for (const [name, { isDir }] of entries) {
    const parts = name.split('/');
    for (let n = 1; n <= (isDir ? parts.length : parts.length - 1); n++) {
      const folder = parts.slice(0, n).join('/');
      const spelt = folders.get(lower(folder));
      if (spelt !== undefined && spelt !== folder) reject(`That zip holds both ${quote(spelt)} and ${quote(folder)}, which differ only in upper and lower case. Rename one of them.`);
      folders.set(lower(folder), folder);
    }
  }
  for (const [name, { isDir }] of entries) {
    if (!isDir && folders.has(lower(name))) reject(`${quote(name)} is both a file and a folder in that zip. Rename one of them.`);
  }

  // The extension starts at the top of the zip, or in the one folder it holds.
  const root = rootOf(entries);
  const files = new Map();   // path inside the extension => { entry, size }
  for (const [name, { entry, isDir, size }] of entries) {
    const rel = name.slice(root.length);
    if (rel === '') continue;
    if (bytesOf(rel) > MAX_PATH_BYTES) reject(`${quote(rel)} has a path longer than ${MAX_PATH_BYTES} bytes, counted from the folder that holds extension.json. Use shorter folder or file names.`);
    if (rel.split('/').length > MAX_DEPTH) reject(`${quote(rel)} is nested more than ${MAX_DEPTH} levels deep, the most an extension may use.`);
    checkTopLevel(rel, isDir);
    if (!isDir) files.set(rel, { entry, size });
  }
  if ((files.get('extension.sig')?.size ?? 0) > 64 * 1024) reject('extension.sig is too large (64 KB at most).');

  const executables = [...files].filter(([rel, file]) => checkProgram(buf, file, rel)).map(([rel]) => rel);

  const image = files.get('image.png');
  if (image && !head(buf, image.entry, 8).equals(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'))) reject('image.png is not a PNG image.');

  const manifest = checkManifest(readJson(buf, files.get('extension.json'), 'extension.json', 256 * 1024), files);
  checkContent(buf, files);

  return { manifest, executables, files: [...files.keys()], expandedBytes: expanded, contents: contentsOf(zipEntries) };
}

// ---- names and entries -------------------------------------------------------

function entryType(entry, shown) {
  const mode = (entry.attributes >>> 16) & 0xFFFF;
  const type = entry.attributes === 0 ? 0
    : entry.system === 0 ? (entry.attributes & 0x10 ? 0o040000 : 0o100000)
    : mode & 0o170000;
  if (type === 0o120000) reject(`${quote(shown)} is a symbolic link. Extensions cannot contain links; put the real file there instead.`);
  if (![0, 0o100000, 0o040000].includes(type)) reject(`${quote(shown)} is not an ordinary file or folder. Extensions cannot contain links, devices or other special files.`);
  return type;
}

function isMacMetadata(name) {
  const parts = name.replace(/\/+$/, '').split('/');
  const last = parts.at(-1);
  return parts[0] === '__MACOSX' || last === '.DS_Store' || last.startsWith('._');
}

// An entry's name without a folder's trailing slash, and whether it had one.
function entryName(raw) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch {
    reject(`A name in that zip is not UTF-8 (${quote(raw.toString('utf8'))}). Zip the folder again with a tool that writes UTF-8 names.`);
  }
  const shown = quote(text);
  if (text.includes('\0')) reject('A name in that zip contains a NUL character.');
  if (text.normalize('NFC') !== text) reject(`${shown} has a name that is not in normalised (NFC) UTF-8. Rename it and zip the folder again.`);
  if (text.includes('\\')) reject(`${shown} has a backslash in its name. Zip the folder again with a tool that uses "/" between folders.`);
  if (text.startsWith('/') || /^[A-Za-z]:/.test(text)) reject(`${shown} has an absolute path. Every name in an extension zip must be relative.`);

  const slash = text.endsWith('/');
  const name = slash ? text.slice(0, -1) : text;
  for (const part of name.split('/')) {
    if (part === '' || part === '.' || part === '..') reject(`${shown} has an empty, "." or ".." folder in its path, which extensions may not have.`);
    if (part.startsWith('.')) reject(`That zip holds a hidden file or folder (${quote(part)} in ${shown}). Remove hidden files such as .git and zip the folder again.`);
    if (/\p{Cc}/u.test(part)) reject(`${shown} has a control character in its name. Rename it and zip the folder again.`);
  }
  return [name, slash];
}

function rootOf(entries) {
  const isFile = name => entries.has(name) && !entries.get(name).isDir;
  if (isFile('extension.json')) return '';
  const tops = new Set([...entries.keys()].map(name => name.split('/')[0]));
  if (tops.size === 1) {
    const [top] = tops;
    if (isFile(`${top}/extension.json`)) return `${top}/`;
  }
  return reject('extension.json is missing. It must be at the top of the zip, or inside the one folder the zip holds.');
}

function checkTopLevel(rel, isDir) {
  const parts = rel.split('/');
  const top = parts[0];
  const isLeafFile = parts.length === 1 && !isDir;
  if (isLeafFile && (isTopFile(top) || top === 'extension.sig')) return;
  if (!isLeafFile && TOP_FOLDERS.includes(top)) return;
  reject(`${quote(top)} does not belong at the top of an extension. It may hold only extension.json, image.png, README and LICENSE files, and the folders ${TOP_FOLDERS.join(', ')} (with that spelling).`);
}

// ---- programs ----------------------------------------------------------------

export const isElf = bytes => bytes.length >= 4 && bytes[0] === 0x7F && bytes.toString('latin1', 1, 4) === 'ELF';

const insideBundle = rel => rel.split('/').slice(0, -1).some(folder => /\.(lv2|vst3)$/i.test(folder));
const inDeviceVst3 = rel => {
  const parts = rel.split('/');
  return parts.length >= 3 && parts[0] === 'Devices' && parts.slice(2).some(part => lower(part).endsWith('.vst3'));
};

// True for a program that may stay: part of a device's LV2 or VST3. Scripts
// and programs anywhere else are refused.
function checkProgram(buf, file, rel) {
  const start = file.size > 0 ? head(buf, file.entry, 64) : Buffer.alloc(0);

  if (start.toString('latin1', 0, 2) === '#!') reject(`${quote(rel)} is a script (it starts with "#!"). Extensions cannot carry scripts.`);
  if (start.toString('latin1', 0, 2) === 'MZ' && isPe(head(buf, file.entry, 4096), file.size)) {
    if (!inDeviceVst3(rel)) reject(`${quote(rel)} is a Windows program outside a device's VST3. A Windows program may only be part of a .vst3 inside a device folder under Devices.`);
    return true;
  }
  if (!isElf(start)) return false;

  if (!(rel.startsWith('Devices/') && insideBundle(rel))) reject(`${quote(rel)} is a Linux program outside a device's plugin bundle. Programs may only sit inside a .lv2 or .vst3 folder under Devices.`);
  const isX8664 = start.length >= 20 && start[4] === 2 && start[5] === 1 && start.readUInt16LE(18) === 0x3E;
  if (!isX8664) reject(`${quote(rel)} is a Linux program for a processor other than x86-64, which Axion cannot run.`);
  return true;
}

function isPe(header, size) {
  if (header.length < 0x40) return false;
  const end = header.readUInt32LE(0x3C) + 4;
  return end <= header.length ? header.toString('latin1', end - 4, end) === 'PE\0\0' : end <= size;
}

// ---- JSON files --------------------------------------------------------------

function readJson(buf, file, rel, max) {
  const tooLarge = () => reject(`${quote(rel)} is too large (${max / 1024} KB at most).`);
  if (file.size > max) tooLarge();
  const json = file.size === 0 ? '' : head(buf, file.entry, max + 1).toString('utf8');
  if (bytesOf(json) > max) tooLarge();

  let data;
  try {
    data = JSON.parse(json);
  } catch {
    reject(`${quote(rel)} is not valid JSON.`);
  }
  if (data === null || typeof data !== 'object' || !json.trimStart().startsWith('{')) reject(`${quote(rel)} must hold a JSON object.`);
  return data;
}

function checkManifest(m, files) {
  if (!isInt(m.format)) manifestError('needs "format": 1.');
  if (m.format !== 1) manifestError(`says "format": ${m.format}. Severed Cloud accepts extension format 1.`);

  const id = m.id;
  if (typeof id !== 'string' || id.length > 100 || !/^[a-z0-9]+(\.[a-z0-9-]+)+$/.test(id)) {
    manifestError('needs an "id" in reverse-DNS form, lower case, such as "com.example.my-extension" (100 characters at most).');
  }
  for (const prefix of RESERVED_PREFIXES) {
    if (id.startsWith(prefix)) manifestError(`uses the id "${id}". Ids starting with "${prefix}" are reserved; use your own domain, such as "com.example.my-extension".`);
  }

  const name = typeof m.name === 'string' ? m.name.trim() : '';
  if (name === '' || [...name].length > 60) manifestError('needs a "name" of 1 to 60 characters.');

  if (typeof m.version !== 'string' || !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(m.version)) manifestError('needs a "version" of three numbers, such as "1.2.0".');

  const license = typeof m.license === 'string' ? m.license.trim() : '';
  if (license === '') manifestError('needs a "license": an SPDX licence such as "MIT" or "GPL-3.0-or-later", or "Proprietary". Severed Cloud shows it on the extension\'s page.');
  if (license.length > 100 || !/^[A-Za-z0-9.+:()\- ]+$/.test(license)) manifestError('has a "license" that is not an SPDX licence expression or "Proprietary".');

  for (const key of ['author', 'description', 'homepage']) {
    if (m[key] != null && typeof m[key] !== 'string') manifestError(`has an "${key}" that is not text.`);
  }
  const homepage = (m.homepage ?? '').trim();
  if (homepage !== '' && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(homepage)) manifestError('has a "homepage" that is not a web address (http:// or https://).');

  const requires = m.requires ?? {};
  if (!isObject(requires) && !(Array.isArray(requires) && requires.length === 0)) manifestError('has a "requires" that is not an object.');
  if ('axion' in requires && !isBuildDate(requires.axion)) manifestError('has a "requires.axion" that is not an Axion build date written YYYY, YYYY.MM or YYYY.MM.DD, such as "2026.11".');
  if ('sdk' in requires && (!isInt(requires.sdk) || requires.sdk < 1)) manifestError('has a "requires.sdk" that is not a whole number such as 1.');
  if ('ui' in m && !('sdk' in requires)) manifestError('has a "ui" block, so it needs "requires": { "sdk": 1 }.');
  if ('ui' in m) checkUi(m.ui, files);

  return { id, name, version: m.version, license };
}

function isBuildDate(value) {
  const m = typeof value === 'string' && /^(\d{4})(?:\.(\d{1,2})(?:\.(\d{1,2}))?)?$/.exec(value);
  if (!m) return false;
  return (m[2] === undefined || (+m[2] >= 1 && +m[2] <= 12)) && (m[3] === undefined || (+m[3] >= 1 && +m[3] <= 31));
}

// Every screen, view mode and command needs an id and a title, and every file
// the ui block names has to be in the zip.
function checkUi(ui, files) {
  if (!isObject(ui) && !(Array.isArray(ui) && ui.length === 0)) manifestError('has a "ui" that is not an object.');

  const path = (value, what, extensions = []) => {
    if (typeof value !== 'string' || !value.startsWith('ui/') || !files.has(value)) {
      manifestError(`names ${what} ${typeof value === 'string' ? `"${value}"` : ''} that is not a file under ui/ in the zip.`);
    }
    if (extensions.length && !extensions.some(ext => lower(value).endsWith(ext))) manifestError(`names ${what} "${value}", which must be a ${extensions.join(' or ')} file.`);
  };
  if ('main' in ui) path(ui.main, '"ui.main"', ['.js', '.mjs']);

  const kinds = {
    screens: ['component', 'dock'],
    viewModes: ['component', 'icon', 'dock'],
    commands: ['category', 'assignable', 'momentary'],
  };
  let screens = new Set();
  for (const [kind, fields] of Object.entries(kinds)) {
    if (!(kind in ui)) continue;
    const list = ui[kind];
    if (!Array.isArray(list) || list.length > 64) manifestError(`has a "ui.${kind}" that is not a list of at most 64 entries.`);

    const ids = new Set();
    list.forEach((entry, n) => {
      const where = `"ui.${kind}[${n}]"`;
      if (!isObject(entry)) manifestError(`has an entry in "ui.${kind}" that is not an object.`);
      if (typeof entry.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(entry.id)) manifestError(`needs an "id" of lower-case letters, digits and dashes for ${where}.`);
      if (ids.has(entry.id)) manifestError(`has two ${kind} with the id "${entry.id}".`);
      ids.add(entry.id);
      const title = typeof entry.title === 'string' ? entry.title.trim() : '';
      if (title === '' || [...title].length > 60) manifestError(`needs a "title" of 1 to 60 characters for ${where}.`);

      if (fields.includes('component')) path(entry.component, `a "component" for ${where}`, ['.vue']);
      if (fields.includes('icon') && entry.icon != null) path(entry.icon, `an "icon" for ${where}`);
      if (fields.includes('category') && entry.category != null && typeof entry.category !== 'string') manifestError(`has a "category" that is not text for ${where}.`);
      for (const flag of ['dock', 'assignable', 'momentary']) {
        if (fields.includes(flag) && flag in entry && typeof entry[flag] !== 'boolean') manifestError(`has a "${flag}" that is not true or false for ${where}.`);
      }
      if (kind === 'commands') checkCommand(entry, where, screens, path);
    });
    if (kind === 'screens') screens = ids;
  }
}

function checkCommand(entry, where, screens, path) {
  if ('opens' in entry) {
    if (typeof entry.opens !== 'string') manifestError(`has an "opens" that is not the id of a screen in "ui.screens" for ${where}.`);
    if (!screens.has(entry.opens)) manifestError(`has ${where} opening the screen "${entry.opens}", which this extension does not declare.`);
  }
  if ('menu' in entry && typeof entry.menu !== 'boolean') manifestError(`has a "menu" that is not true or false for ${where}.`);
  if ('icon' in entry) {
    if (entry.menu !== true) manifestError(`has an "icon" without "menu": true for ${where}. The icon is the image of its main-menu tile.`);
    path(entry.icon, `an "icon" for ${where}`);
  }
  if ('overrides' in entry && !(typeof entry.overrides === 'string' && /^[a-z0-9._-]{1,100}$/.test(entry.overrides) && entry.overrides.includes('.'))) {
    manifestError(`has an "overrides" that is not the id of a system command, like "tuner.open", for ${where}.`);
  }
}

// Device manifests, presets and setlists: the JSON the unit will read.
function checkContent(buf, files) {
  const base = rel => rel.split('/').at(-1);
  const isPreset = rel => rel.startsWith('Presets/') && lower(rel).endsWith('.json');
  const isDevicePreset = rel => /^Devices\/[^/]+\/presets\/[^/]+\.json$/i.test(rel);

  for (const [rel, file] of files) {
    if (rel.startsWith('Devices/') && base(rel) === 'manifest.json') {
      const problem = deviceProblem(readJson(buf, file, rel, MIB));
      if (problem) reject(`The device in ${quote(rel.split('/').slice(0, -1).join('/'))} ${problem}`);
    }
  }

  const presets = [...files.keys()].filter(rel => isPreset(rel) || isDevicePreset(rel));
  if (presets.length > MAX_PRESETS) reject(`That extension holds more than ${MAX_PRESETS.toLocaleString('en')} presets, the most an extension may have.`);
  for (const rel of presets) {
    const preset = readJson(buf, files.get(rel), rel, MIB);
    const valid = isDevicePreset(rel) || (typeof preset.presetName === 'string'
      && typeof preset.deviceId === 'string' && /^[A-Za-z0-9._-]{3,120}$/.test(preset.deviceId)
      && preset.params !== null && typeof preset.params === 'object');
    if (!valid) reject(`${quote(rel)} is not an Axion device preset.`);
  }

  for (const [rel, file] of files) {
    const match = /^Setlists\/([^/]+)\/(setlist\.json|rig-[^/]*\.json)$/i.exec(rel);
    if (!match) continue;
    const json = readJson(buf, file, rel, 2 * MIB);
    if (lower(match[2]) !== 'setlist.json' && (typeof json.name !== 'string' || !Array.isArray(json.graph?.nodes) && !isObject(json.graph?.nodes))) {
      reject(`${quote(rel)} is not an Axion rig.`);
    }
  }
}

// Only Severed's own devices may run code inside the engine.
function deviceProblem(device) {
  const backend = device.backend;
  if (backend === null || typeof backend !== 'object') return null;
  const instead = ' Package it as an LV2 or VST3 bundle, or borrow an installed device with backend.device.';
  if (backend.native != null) return `uses a native backend, which only Severed's own devices may use.${instead}`;
  if (backend.builtin != null) return `uses a builtin backend, which only Severed's own devices may use.${instead}`;
  if (isObject(backend.device) && backend.device.factory != null) return 'overrides the factory function of the device it borrows, which only Severed\'s own devices may do. Remove "factory" from backend.device.';
  return null;
}
