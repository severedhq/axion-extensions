// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// ── Stages: tile order = the order a note meets them = the dock pages ────
import { DASH, PC_IDS, IDENTITY, formatNote, signedInt } from './notes.mjs';
import { transposeText } from './params.mjs';
import { MINI_W } from './geometry.mjs';
import { SLOT_COLORS, slotsOf, randomShares } from './random.mjs';
import { mapOf, matchScale } from './scale.mjs';

const knobs = (...pairs) => pairs.map(([param, label]) => ({ param, label }));
export const STAGES = [
  {
    id: 'transpose', name: 'Transpose', color: '#6fa9f2', title: 'Transpose', switch: null,
    caption: ['Moves every note by Semitones plus', 'Octave. Notes past 0-127 are not played.'],
    knobs: knobs(['semitones', 'Semitones'], ['octave', 'Octave']),
  },
  {
    id: 'random', name: 'Random', color: '#e6a54e', title: 'Random shifts', switch: 'random_on',
    caption: ['Each note rolls once and gets one shift,', 'each as often as its chance says.'],
    knobs: [],
  },
  {
    id: 'scale', name: 'Scale', color: '#b895ea', title: 'Scale', switch: 'scale_on',
    caption: ['Columns: the note played. Rows: the', 'nearest note it sounds as instead.'],
    knobs: [],
  },
  {
    id: 'velocity', name: 'Velocity', color: '#5fc2ad', title: 'Velocity', switch: 'velocity_on',
    caption: ['Drive lifts soft notes, Compress evens', 'them out, Out Low and High set the range.'],
    knobs: knobs(['velocity_drive', 'Drive'], ['velocity_compress', 'Compress'], ['velocity_out_low', 'Out Low'], ['velocity_out_high', 'Out High']),
  },
];

// The dock's first four pages are the four tiles. Random's page turns the
// slot touched last (Shift, Chance) and Scale's page the column touched
// last; the manifest's customUI.parameterPages carries the same layout for
// slot 1 and column C, for when the panel is not up.
export function dockPages(slot, pc) {
  return [
    ['semitones', 'octave', null, null, null],
    [`random_${slot}_shift`, `random_${slot}_chance`, null, null, null],
    [`scale_${PC_IDS[pc]}`, null, null, null, null],
    ['velocity_drive', 'velocity_compress', 'velocity_out_low', 'velocity_out_high', null],
  ];
}

// ── Tiles: on or off, a line of what the tool is set to, and a bar ───────
// The bar (287 px): Transpose the shift from the middle (48 st to an end),
// Random the share bar, Scale the twelve pitch classes it can sound, and
// Velocity the output range on 1..127. `r` reads a parameter by name;
// `chosenRoot` is the root picker's last choice (it names a scale shared by
// two roots).
export function tileState(id, r, chosenRoot = null) {
  switch (id) {
    case 'transpose': {
      const st = r('semitones');
      const oct = r('octave');
      const shift = st + 12 * oct;
      const half = MINI_W / 2;
      const w = Math.round((half * Math.min(48, Math.abs(shift))) / 48 * 10) / 10;
      const mini = [{ cls: 'track', left: 0, width: MINI_W }, { cls: 'mid', left: half - 1, width: 2 }];
      if (shift) mini.push({ cls: 'fill', left: shift > 0 ? half : half - w, width: w });
      return { on: shift !== 0, sub: transposeText(st, oct), mini };
    }
    case 'random': {
      const s = slotsOf(r);
      const count = s.filter(x => x.on).length;
      const on = r('random_on') >= 0.5;
      const mini = [{ cls: 'track', left: 0, width: MINI_W }];
      let x = 0;
      for (const { n, share } of randomShares(s).shares) {
        const w = Math.round((MINI_W * share) / 100 * 10) / 10;
        mini.push({ cls: 'seg', left: Math.round(x * 10) / 10, width: w, color: SLOT_COLORS[n - 1] });
        x += w;
      }
      return { on, sub: !on ? 'Off' : count ? `${count} ${count === 1 ? 'shift' : 'shifts'}` : 'No shifts', mini };
    }
    case 'scale': {
      const on = r('scale_on') >= 0.5;
      const map = mapOf(r);
      const used = new Set(map);
      const cw = (MINI_W - 11 * 3) / 12;
      const mini = IDENTITY.map(pc => ({ cls: used.has(pc) ? 'pc in' : 'pc', left: Math.round(pc * (cw + 3) * 10) / 10, width: Math.round(cw * 10) / 10 }));
      return { on, sub: on ? matchScale(map, chosenRoot).name : 'Off', mini };
    }
    default: {
      const on = r('velocity_on') >= 0.5;
      const lo = r('velocity_out_low');
      const hi = r('velocity_out_high');
      const a = Math.min(lo, hi);
      const b = Math.max(lo, hi);
      const left = Math.round((MINI_W * (a - 1)) / 126 * 10) / 10;
      const width = Math.max(3, Math.round((MINI_W * (b - a)) / 126 * 10) / 10);
      return { on, sub: on ? `${lo} to ${hi}` : 'Off', mini: [{ cls: 'track', left: 0, width: MINI_W }, { cls: 'fill', left, width }] };
    }
  }
}

// Side readouts for Transpose (its total shift in semitones) and Velocity,
// with the last note `l` (the meters' reading).
export function sideRows(stageId, shift, l) {
  if (stageId === 'transpose') {
    return [
      { id: 'shift', label: 'Total shift', value: `${signedInt(shift)} st` },
      { id: 'last', label: 'Last note', value: l.seen ? `${formatNote(l.noteIn)} ${'→'} ${l.noteOut >= 0 ? formatNote(l.noteOut) : 'not sent'}` : DASH },
    ];
  }
  return [
    { id: 'vel-in', label: 'Last velocity in', value: l.seen ? String(l.velIn) : DASH },
    { id: 'vel-out', label: 'Last velocity out', value: l.seen && l.noteOut >= 0 ? String(l.velOut) : DASH },
  ];
}
