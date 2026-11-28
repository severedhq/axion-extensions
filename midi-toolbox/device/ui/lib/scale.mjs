// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// ── Scale: twelve played notes, each mapped to a sounding pitch class ────
import { NOTE_NAMES, PC_IDS, IDENTITY } from './notes.mjs';

// Scales: semitones above the root. Chromatic is the identity (a reset).
export const SCALES = [
  { id: 'chromatic', name: 'Chromatic', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  { id: 'major', name: 'Major', steps: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'minor', name: 'Minor', steps: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'dorian', name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygian', name: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'lydian', name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolydian', name: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'locrian', name: 'Locrian', steps: [0, 1, 3, 5, 6, 8, 10] },
  { id: 'harmonic-minor', name: 'Harmonic Minor', steps: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'melodic-minor', name: 'Melodic Minor', steps: [0, 2, 3, 5, 7, 9, 11] },
  { id: 'major-pentatonic', name: 'Major Pentatonic', steps: [0, 2, 4, 7, 9] },
  { id: 'minor-pentatonic', name: 'Minor Pentatonic', steps: [0, 3, 5, 7, 10] },
  { id: 'blues', name: 'Blues', steps: [0, 3, 5, 6, 7, 10] },
];

// A pitch class in the scale maps to itself; one outside it to the nearest
// scale note, a tie (a tritone either way) going down, as the device moves.
export function scaleMap(root, steps) {
  const set = new Set(steps.map(s => (root + s) % 12));
  return IDENTITY.map(pc => {
    if (set.has(pc)) return pc;
    for (let d = 1; d <= 6; d++) {
      const down = (pc - d + 12) % 12;
      if (set.has(down)) return down;
      const up = (pc + d) % 12;
      if (set.has(up)) return up;
    }
    return pc;
  });
}
const SCALE_TABLE = SCALES.filter(s => s.id !== 'chromatic').flatMap(s => IDENTITY.map(root => ({ scale: s.id, root, map: scaleMap(root, s.steps) })));

// The twelve scale_* values as set now; `r` reads a parameter by name.
export function mapOf(r) {
  return PC_IDS.map(id => r(`scale_${id}`));
}

export function sameMap(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

// What the twelve values are: the identity reads Chromatic; else the first
// scale (in button order) whose map they equal, preferring `preferRoot`
// (C Major and A Minor are one map); else Custom.
export function matchScale(map, preferRoot = null) {
  if (sameMap(map, IDENTITY)) return { scale: 'chromatic', root: null, name: 'Chromatic' };
  const found = SCALE_TABLE.filter(e => sameMap(e.map, map));
  if (!found.length) return { scale: null, root: null, name: 'Custom' };
  const pick = found.find(e => e.root === preferRoot) ?? found[0];
  const sc = SCALES.find(s => s.id === pick.scale);
  return { scale: pick.scale, root: pick.root, name: `${NOTE_NAMES[pick.root]} ${sc.name}` };
}

// ── The grid: column = note played (C left), row = note heard (C bottom) ─
// A point inside the grid's box (its client rect) to { col, row }, clamped,
// so a finger that slides past the edge keeps the edge cell. A cell owns its
// top and left edges, as the screen draws it; row 11 (B) is the top one.
export function cellFromPoint(x, y, rect) {
  const w = rect.width / 12;
  const h = rect.height / 12;
  const col = Math.min(11, Math.max(0, Math.floor((x - rect.left) / w)));
  const row = 11 - Math.min(11, Math.max(0, Math.floor((y - rect.top) / h)));
  return { col, row };
}
