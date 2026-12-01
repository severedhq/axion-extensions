// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// A small zip reader and writer, enough for extension zips. The writer always
// gives the same bytes for the same files; the reader is picky about layout in
// the same way Severed Cloud is.

import zlib from 'node:zlib';
import { createHash } from 'node:crypto';

export class ZipError extends Error {}

const REDO = "Re-create the zip with your system's Compress command.";
const unreadable = () => { throw new ZipError('That is not a zip file we can read. Zip the extension folder again and upload the new zip.'); };
const bad = why => { throw new ZipError(`That zip is not laid out the way an extension zip must be: ${why}. ${REDO}`); };
const split = () => { throw new ZipError('That zip is split over several files. Upload the extension as one zip.'); };

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

export function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// ---- writing ---------------------------------------------------------------

// Every entry gets this time, so a zip never depends on when it was made.
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
const DOS_TIME = 0;
const MIB = 1024 * 1024;

// Writes a zip from [{ name, data, mode }], in the order given.
export function writeZip(files) {
  const locals = [];
  const central = [];
  let offset = 0;

  for (const { name, data, mode } of files) {
    const nameBytes = Buffer.from(name, 'utf8');
    let packed = zlib.deflateRawSync(data, { level: 9 });
    // Store what does not shrink, and big files that shrink so much the cloud
    // would take them for a zip bomb.
    const store = packed.length >= data.length || (data.length >= MIB && data.length > packed.length * 200);
    if (store) packed = data;

    const header = Buffer.alloc(26);
    header.writeUInt16LE(20, 0);                                  // version needed
    header.writeUInt16LE(/[^\x00-\x7f]/.test(name) ? 0x0800 : 0, 2); // UTF-8 name
    header.writeUInt16LE(store ? 0 : 8, 4);
    header.writeUInt16LE(DOS_TIME, 6);
    header.writeUInt16LE(DOS_DATE, 8);
    header.writeUInt32LE(crc32(data), 10);
    header.writeUInt32LE(packed.length, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt16LE(nameBytes.length, 22);
    header.writeUInt16LE(0, 24);                                  // no extra field

    locals.push(Buffer.from('PK\x03\x04', 'latin1'), header, nameBytes, packed);

    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(((0o100000 | mode) << 16) >>> 0, 6);       // a Unix file with this mode
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from('PK\x01\x02', 'latin1'), Buffer.from([20, 3]), header, tail, nameBytes);

    offset += 30 + nameBytes.length + packed.length;
  }

  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);

  if (files.length > 0xFFFE || offset + directory.length > 0xFFFFFFFE) {
    throw new ZipError('That extension is too large to zip.');
  }
  return Buffer.concat([...locals, directory, end]);
}

// ---- reading ---------------------------------------------------------------

const u16 = (buf, at) => buf.readUInt16LE(at);
const u32 = (buf, at) => buf.readUInt32LE(at);
const u64 = (buf, at) => Number(buf.readBigUInt64LE(at));

// An extra field as { id: bytes }, or null when it is not well-formed.
function extraRecords(extra) {
  const records = new Map();
  let at = 0;
  while (at + 4 <= extra.length) {
    const id = u16(extra, at), size = u16(extra, at + 2);
    if (at + 4 + size > extra.length || records.has(id)) return null;
    records.set(id, extra.subarray(at + 4, at + 4 + size));
    at += 4 + size;
  }
  return at === extra.length ? records : null;
}

function checkExtra(extra, name, shown) {
  if (!extra.length) return new Map();
  const records = extraRecords(extra);
  if (!records) bad(`${shown} has a damaged extra field`);
  // A Unicode Path field must not give the entry another name.
  const path = records.get(0x7075);
  if (path && (path.length < 5 || !path.subarray(5).equals(name))) bad(`${shown} carries a second, different name (a Unicode path field)`);
  return records;
}

const quoteRaw = name => `"${name.toString('utf8')}"`;

// Reads a zip's list of files, refusing any layout two zip programs could read
// differently. Returns [{ raw, flags, method, crc, comp, size, system, attributes, dataAt }].
export function readZip(buf) {
  if (buf.length < 22) unreadable();
  const eocdAt = buf.length - 22;
  if (buf.toString('latin1', eocdAt, eocdAt + 4) !== 'PK\x05\x06') {
    if (!buf.subarray(Math.max(0, buf.length - 22 - 0xFFFF)).includes('PK\x05\x06', 0, 'latin1')) unreadable();
    bad('it has a comment or other data after its list of files');
  }
  if (u16(buf, eocdAt + 20) !== 0) bad('it has a comment');

  let count = u16(buf, eocdAt + 10), cdSize = u32(buf, eocdAt + 12), cdOffset = u32(buf, eocdAt + 16), cdEnd = eocdAt;
  const disks = [u16(buf, eocdAt + 4), u16(buf, eocdAt + 6)];
  const locatorAt = eocdAt - 20;
  if (locatorAt >= 0 && buf.toString('latin1', locatorAt, locatorAt + 4) === 'PK\x06\x07') {
    // zip64: the real numbers are in a record right before the locator.
    const recordAt = locatorAt - 56;
    if (u32(buf, locatorAt + 4) !== 0 || u32(buf, locatorAt + 16) > 1) split();
    if (recordAt < 0 || u64(buf, locatorAt + 8) !== recordAt || buf.toString('latin1', recordAt, recordAt + 4) !== 'PK\x06\x06' || u64(buf, recordAt + 4) !== 44) {
      bad('its zip64 end record is not right before its locator');
    }
    if (u32(buf, recordAt + 16) !== 0 || u32(buf, recordAt + 20) !== 0 || u64(buf, recordAt + 24) !== u64(buf, recordAt + 32)) split();
    count = u64(buf, recordAt + 32);
    cdSize = u64(buf, recordAt + 40);
    cdOffset = u64(buf, recordAt + 48);
    cdEnd = recordAt;
  } else {
    if (count === 0xFFFF || cdSize === 0xFFFFFFFF || cdOffset === 0xFFFFFFFF) bad('its end record points at zip64 records that are not there');
    if (disks[0] !== 0 || disks[1] !== 0 || u16(buf, eocdAt + 8) !== count) split();
  }
  if (cdOffset + cdSize !== cdEnd) bad('its list of files does not end where its end record begins');
  if (count === 0) throw new ZipError('That zip is empty.');

  const entries = [];
  let at = cdOffset;
  for (let n = 0; n < count; n++) {
    if (at + 46 > cdEnd || buf.toString('latin1', at, at + 4) !== 'PK\x01\x02') bad('its list of files holds fewer entries than it says, or is damaged');
    const nameLen = u16(buf, at + 28), extraLen = u16(buf, at + 30), commentLen = u16(buf, at + 32);
    if (at + 46 + nameLen + extraLen + commentLen > cdEnd) bad('an entry in its list of files runs past the end of the list');
    if (u16(buf, at + 34) !== 0) split();
    const raw = buf.subarray(at + 46, at + 46 + nameLen);
    const records = checkExtra(buf.subarray(at + 46 + nameLen, at + 46 + nameLen + extraLen), raw, quoteRaw(raw));

    let comp = u32(buf, at + 20), size = u32(buf, at + 24), offset = u32(buf, at + 42);
    const wide = records.get(0x0001);
    let w = 0;
    const take = () => {
      if (!wide || w + 8 > wide.length) bad(`${quoteRaw(raw)} has a damaged zip64 field`);
      const value = u64(wide, w);
      w += 8;
      return value;
    };
    if (size === 0xFFFFFFFF) size = take();
    if (comp === 0xFFFFFFFF) comp = take();
    if (offset === 0xFFFFFFFF) offset = take();

    entries.push({
      raw, flags: u16(buf, at + 8), method: u16(buf, at + 10), crc: u32(buf, at + 16), comp, size, offset,
      system: buf[at + 5], attributes: u32(buf, at + 38),
    });
    at += 46 + nameLen + extraLen + commentLen;
  }
  if (at !== cdEnd) bad('its list of files holds more entries than it says');

  // The files themselves must sit one after another, in the same order.
  at = 0;
  entries.forEach((entry, n) => {
    const shown = quoteRaw(entry.raw);
    if (entry.offset !== at) bad(`its files are not stored one right after another, in the order of its list of files (at ${shown})`);
    if (at + 30 > cdOffset) bad(`${shown} runs into the list of files`);
    if (buf.toString('latin1', at, at + 4) !== 'PK\x03\x04') bad(`the list of files does not point at ${shown}`);
    const nameLen = u16(buf, at + 26), extraLen = u16(buf, at + 28);
    const dataAt = at + 30 + nameLen + extraLen;
    const dataEnd = dataAt + entry.comp;
    if (dataAt > cdOffset || dataEnd > cdOffset) bad(`${shown} runs into the list of files`);
    if (!buf.subarray(at + 30, at + 30 + nameLen).equals(entry.raw)) bad(`${shown} has a different name in its own header than in the list of files`);
    if (u16(buf, at + 8) !== entry.method) bad(`${shown} has a different compression in its own header than in the list of files`);
    const records = checkExtra(buf.subarray(at + 30 + nameLen, dataAt), entry.raw, shown);
    entry.dataAt = dataAt;

    if ((u16(buf, at + 6) & 0x0008) === 0) {
      let comp = u32(buf, at + 18), size = u32(buf, at + 22);
      if (comp === 0xFFFFFFFF || size === 0xFFFFFFFF) {
        const wide = records.get(0x0001);
        if (!wide || wide.length < 16) bad(`${shown} has a damaged zip64 field`);
        size = u64(wide, 0);
        comp = u64(wide, 8);
      }
      if (u32(buf, at + 14) !== entry.crc || comp !== entry.comp || size !== entry.size) bad(`${shown} has different sizes in its own header than in the list of files`);
      at = dataEnd;
      return;
    }
    // Sizes written after the data instead: they must say the same.
    const next = entries[n + 1]?.offset ?? cdOffset;
    const length = next - dataEnd;
    if (![12, 16, 20, 24].includes(length)) bad(`the data descriptor after ${shown} is not a valid size`);
    const signed = length === 16 || length === 24;
    if (signed && buf.toString('latin1', dataEnd, dataEnd + 4) !== 'PK\x07\x08') bad(`the data descriptor after ${shown} is not a valid size`);
    const d = dataEnd + (signed ? 4 : 0);
    const [comp, size] = length <= 16 ? [u32(buf, d + 4), u32(buf, d + 8)] : [u64(buf, d + 4), u64(buf, d + 12)];
    if (u32(buf, d) !== entry.crc || comp !== entry.comp || size !== entry.size) bad(`the data descriptor after ${shown} does not match the list of files`);
    at = next;
  });
  if (at !== cdOffset) bad('there are stray bytes before its list of files');

  return entries;
}

// The first `bytes` bytes of an entry, unpacked. Does not unpack the rest.
export function head(buf, entry, bytes) {
  const packed = buf.subarray(entry.dataAt, entry.dataAt + entry.comp);
  if (entry.method === 0) return packed.subarray(0, bytes);
  const damaged = () => { throw new ZipError('That zip is damaged and part of it cannot be read. Zip the extension folder again.'); };
  for (const take of [Math.min(packed.length, bytes + 64 * 1024), packed.length]) {
    let out;
    try {
      out = zlib.inflateRawSync(packed.subarray(0, take), { finishFlush: zlib.constants.Z_SYNC_FLUSH });
    } catch {
      damaged();
    }
    if (out.length >= bytes || take === packed.length) return out.subarray(0, bytes);
  }
  return damaged();
}

// The Unix mode an entry carries, or null (a zip made on Windows has none).
export function unixMode(entry) {
  const mode = (entry.attributes >>> 16) & 0xFFFF;
  return entry.system === 0 || mode === 0 ? null : mode;
}

export function isFolder(entry) {
  const mode = unixMode(entry);
  return entry.raw.at(-1) === 0x2F
    || (mode !== null && (mode & 0o170000) === 0o040000)
    || (entry.system === 0 && (entry.attributes & 0x10) !== 0);
}

// What a zip holds, as one digest: the same files give the same digest however
// they were compressed. Severed Cloud compares publishes by this.
export function contentsOf(entries) {
  const lines = entries.filter(entry => !isFolder(entry)).sort((a, b) => Buffer.compare(a.raw, b.raw)).map(entry => {
    const mode = (unixMode(entry) ?? 0o644) & 0o7777;
    return Buffer.concat([entry.raw, Buffer.from(`\t${entry.size}\t${entry.crc.toString(16).padStart(8, '0')}\t${mode.toString(8).padStart(4, '0')}\n`)]);
  });
  return sha256(Buffer.concat(lines));
}
