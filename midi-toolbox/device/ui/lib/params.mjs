// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// The device's contract as the panel sees it: its parameters and meters,
// the knob tapers and the text a value is shown as.
import { NOTE_NAMES, plain, signedInt } from './notes.mjs';

// ── The parameter contract, used only when metadata is momentarily absent ─
// (manifest.json declares the same parameters; keep the two equal).
export const FALLBACK = {
  semitones: { min: -12, max: 12, default: 0, type: 'integer', unit: 'st' },
  octave: { min: -3, max: 3, default: 0, type: 'integer' },
  random_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  random_1_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  random_1_shift: { min: -24, max: 24, default: 12, type: 'integer', unit: 'st' },
  random_1_chance: { min: 0, max: 100, default: 10, type: 'integer', unit: '%' },
  random_2_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  random_2_shift: { min: -24, max: 24, default: -12, type: 'integer', unit: 'st' },
  random_2_chance: { min: 0, max: 100, default: 10, type: 'integer', unit: '%' },
  random_3_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  random_3_shift: { min: -24, max: 24, default: 7, type: 'integer', unit: 'st' },
  random_3_chance: { min: 0, max: 100, default: 10, type: 'integer', unit: '%' },
  random_4_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  random_4_shift: { min: -24, max: 24, default: -7, type: 'integer', unit: 'st' },
  random_4_chance: { min: 0, max: 100, default: 10, type: 'integer', unit: '%' },
  random_5_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  random_5_shift: { min: -24, max: 24, default: 5, type: 'integer', unit: 'st' },
  random_5_chance: { min: 0, max: 100, default: 10, type: 'integer', unit: '%' },
  random_6_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  random_6_shift: { min: -24, max: 24, default: -5, type: 'integer', unit: 'st' },
  random_6_chance: { min: 0, max: 100, default: 10, type: 'integer', unit: '%' },
  random_7_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  random_7_shift: { min: -24, max: 24, default: 3, type: 'integer', unit: 'st' },
  random_7_chance: { min: 0, max: 100, default: 10, type: 'integer', unit: '%' },
  random_8_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  random_8_shift: { min: -24, max: 24, default: -3, type: 'integer', unit: 'st' },
  random_8_chance: { min: 0, max: 100, default: 10, type: 'integer', unit: '%' },
  scale_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  scale_c: { min: 0, max: 11, default: 0, type: 'enum', labels: NOTE_NAMES },
  scale_cs: { min: 0, max: 11, default: 1, type: 'enum', labels: NOTE_NAMES },
  scale_d: { min: 0, max: 11, default: 2, type: 'enum', labels: NOTE_NAMES },
  scale_ds: { min: 0, max: 11, default: 3, type: 'enum', labels: NOTE_NAMES },
  scale_e: { min: 0, max: 11, default: 4, type: 'enum', labels: NOTE_NAMES },
  scale_f: { min: 0, max: 11, default: 5, type: 'enum', labels: NOTE_NAMES },
  scale_fs: { min: 0, max: 11, default: 6, type: 'enum', labels: NOTE_NAMES },
  scale_g: { min: 0, max: 11, default: 7, type: 'enum', labels: NOTE_NAMES },
  scale_gs: { min: 0, max: 11, default: 8, type: 'enum', labels: NOTE_NAMES },
  scale_a: { min: 0, max: 11, default: 9, type: 'enum', labels: NOTE_NAMES },
  scale_as: { min: 0, max: 11, default: 10, type: 'enum', labels: NOTE_NAMES },
  scale_b: { min: 0, max: 11, default: 11, type: 'enum', labels: NOTE_NAMES },
  velocity_on: { min: 0, max: 1, default: 0, type: 'boolean' },
  velocity_drive: { min: -100, max: 100, default: 0, type: 'integer', unit: '%' },
  velocity_compress: { min: -100, max: 100, default: 0, type: 'integer', unit: '%' },
  velocity_out_low: { min: 1, max: 127, default: 1, type: 'integer' },
  velocity_out_high: { min: 1, max: 127, default: 127, type: 'integer' },
};

// The meters the device reports about the last note.
export const METER_NAMES = ['note_in', 'note_out', 'velocity_in', 'velocity_out', 'random_slot', 'note_count', 'held'];

export function finiteOr(v, dflt) {
  const n = Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : dflt;
}

export function buildMeta(p, f) {
  let min = finiteOr(p?.min, f.min);
  let max = finiteOr(p?.max, f.max);
  if (!(max > min)) { min = f.min; max = f.max; }
  return {
    min,
    max,
    default: Math.min(max, Math.max(min, finiteOr(p?.default, f.default))),
    type: p?.type ?? f.type ?? 'integer',
    unit: String(p?.unit ?? f.unit ?? ''),
  };
}

// Parameter metadata from deviceInfo.parameters (an array of parameters, or
// an object keyed by name), falling back per field to the contract above.
export function metasFrom(list) {
  const given = {};
  if (Array.isArray(list)) {
    for (const p of list) {
      const id = p?.id ?? p?.name;
      if (id) given[id] = p;
    }
  } else if (list && typeof list === 'object') {
    Object.assign(given, list);
  }
  const out = {};
  for (const name of Object.keys(FALLBACK)) out[name] = buildMeta(given[name], FALLBACK[name]);
  return out;
}

export function metaOf(metas, name) {
  return metas[name] ?? buildMeta(null, FALLBACK[name] ?? { min: 0, max: 1, default: 0 });
}

// ── Knob tapers: linear. Knobs run 0..1, values are whole numbers. ───────
export function toKnob(m, value) {
  const v = Math.min(m.max, Math.max(m.min, finiteOr(value, m.default)));
  return (v - m.min) / (m.max - m.min);
}

export function fromKnob(m, pos) {
  const p = Math.min(1, Math.max(0, finiteOr(pos, 0)));
  return Math.round(m.min + p * (m.max - m.min));
}

// ── Value text ───────────────────────────────────────────────────────────
export function formatValue(name, value) {
  const v = Math.round(finiteOr(value, FALLBACK[name]?.default ?? 0));
  if (name === 'octave') return `${signedInt(v)} oct`;
  if (name === 'semitones' || name.endsWith('_shift')) return `${signedInt(v)} st`;
  if (name === 'velocity_drive' || name === 'velocity_compress') return `${signedInt(v)} %`;
  if (name.endsWith('_chance')) return `${plain(v)} %`;
  if (FALLBACK[name]?.type === 'enum') return NOTE_NAMES[((v % 12) + 12) % 12];
  if (FALLBACK[name]?.type === 'boolean') return v >= 0.5 ? 'On' : 'Off';
  return plain(v);
}

// "+7 st", "−1 oct", "+1 oct −5 st", or "No shift".
export function transposeText(st, oct) {
  if (!st && !oct) return 'No shift';
  const parts = [];
  if (oct) parts.push(`${signedInt(oct)} oct`);
  if (st) parts.push(`${signedInt(st)} st`);
  return parts.join(' ');
}

// ── The last note, from the meters (refs keyed by meter name) ────────────
// seen: a Note On has arrived since the panel opened (its velocity is 1..127).
export function liveOf(m) {
  const v = name => {
    const x = Math.round(Number(m?.[name]?.value));
    return Number.isFinite(x) ? x : 0;
  };
  const velIn = v('velocity_in');
  const count = v('note_count');
  const seen = velIn > 0 || count > 0;
  return {
    seen,
    noteIn: seen ? v('note_in') : -1,
    noteOut: seen ? v('note_out') : -1,
    velIn,
    velOut: v('velocity_out'),
    slot: v('random_slot'),
    count,
    held: Math.max(0, v('held')),
  };
}
