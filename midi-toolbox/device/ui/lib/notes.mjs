// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Note names and the number text every part of the panel shares.

export const MINUS = '−';   // U+2212: the minus sign, not a hyphen
export const DASH = '—';
export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// The parameter-name suffix of each pitch class: scale_c ... scale_b.
export const PC_IDS = ['c', 'cs', 'd', 'ds', 'e', 'f', 'fs', 'g', 'gs', 'a', 'as', 'b'];
// The pitch classes of the black keys.
export const BLACK = new Set([1, 3, 6, 8, 10]);
// Every pitch class mapped to itself: 0, 1, ... 11.
export const IDENTITY = NOTE_NAMES.map((_, pc) => pc);

// A whole number with a real minus sign: "7", "−7".
export function plain(n) {
  const s = String(Math.round(Number(n) || 0));
  return s.replace('-', MINUS);
}

// A whole number with its sign: "+7", "−7", "0".
export function signedInt(n) {
  const v = Math.round(Number(n) || 0);
  if (v === 0) return '0';
  return v > 0 ? `+${v}` : `${MINUS}${-v}`;
}

// MIDI 60 is C4, as everywhere else in the UI; -1 (none) and anything off
// the keyboard read as a dash.
export function formatNote(p) {
  const n = Math.round(Number(p));
  if (!Number.isFinite(n) || n < 0 || n > 127) return DASH;
  return NOTE_NAMES[n % 12] + plain(Math.floor(n / 12) - 1);
}
