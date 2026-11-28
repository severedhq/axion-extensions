// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// ── The keyboard picture on the Transpose page ───────────────────────────
import { BLACK, formatNote } from './notes.mjs';
import { PX, fmtN, clamp } from './geometry.mjs';

// The keyboard: five octaves and a C (61 keys), placed on a C so the notes it
// shows sit as near its middle as they can: the played note, where Transpose
// puts it and the note sent when the three fit; else the first two, which
// always fit (the shift is at most 48), and the sent note is named but not
// drawn. Keys past 127 are drawn, dimmed.
export function keyboardStart(notes) {
  const lo = Math.min(...notes);
  const hi = Math.max(...notes);
  if (hi - Math.floor(lo / 12) * 12 > 60) return null;
  let start = Math.max(0, Math.floor(((lo + hi) / 2 - 30) / 12) * 12);
  while (start + 60 < hi) start += 12;
  return Math.min(start, Math.floor(lo / 12) * 12);
}
export const KB_X = 47;
export const KB_Y = 112;
export const KB_WHITE_W = 1180 / 36;
export const KB_WHITE_H = 140;
export const KB_BLACK_H = 86;
const WHITE_INDEX = [0, null, 1, null, 2, 3, null, 4, null, 5, null, 6];

// Everything the page draws for a shift (semitones) and the last note (the
// meters' reading): the keys with their roles, the C labels, the played
// note's dot, the arc to where Transpose puts it, and the legend above.
export function keyboardPicture(shift, l) {
  const played = l.seen && l.noteIn >= 0 ? l.noteIn : 60;
  const target = played + shift;
  const sent = l.seen ? l.noteOut : -1;
  const ends = [played, clamp(target, 0, 127)];
  const start = (sent >= 0 ? keyboardStart([...ends, sent]) : null) ?? keyboardStart(ends);
  const white = [];
  const black = [];
  const cLabels = [];
  const centre = {};
  for (let p = start; p <= start + 60; p++) {
    const pc = p % 12;
    const oct = Math.floor((p - start) / 12);
    const roles = [];
    if (p === played) roles.push('played');
    if (p === target) roles.push('target');
    if (p === sent && sent !== target) roles.push('sent');
    const role = roles.join(' ');
    const cls = { target: p === target, sent: roles.includes('sent'), outside: p > 127 };
    if (BLACK.has(pc)) {
      const w = KB_WHITE_W * 0.6;
      const x = KB_X + (oct * 7 + WHITE_INDEX[pc - 1] + 1) * KB_WHITE_W - w / 2;
      black.push({ pitch: p, x: fmtN(x), w: fmtN(w), cls, role });
      centre[p] = { x: x + w / 2, dotY: KB_Y + KB_BLACK_H - 20 };
    } else {
      const x = KB_X + (oct * 7 + WHITE_INDEX[pc]) * KB_WHITE_W;
      white.push({ pitch: p, x: fmtN(x + 1), w: fmtN(KB_WHITE_W - 2), cls, role });
      centre[p] = { x: x + KB_WHITE_W / 2, dotY: KB_Y + KB_WHITE_H - 22 };
      if (pc === 0) cLabels.push({ pitch: p, x: fmtN(x + KB_WHITE_W / 2), label: formatNote(p) });
    }
  }
  let arc = '';
  let head = '';
  if (shift !== 0 && centre[target]) {
    const a = centre[played];
    const b = centre[target];
    const y0 = KB_Y - 8;
    arc = `M${fmtN(a.x)} ${y0}Q${fmtN((a.x + b.x) / 2)} ${y0 - 70} ${fmtN(b.x)} ${y0}`;
    head = `M${fmtN(b.x - 9)} ${y0 - 12}L${fmtN(b.x)} ${y0}L${fmtN(b.x + 9)} ${y0 - 12}`;
  }
  const playedText = formatNote(played);
  const dot = { x: fmtN(centre[played].x), y: fmtN(centre[played].dotY) };
  const legend = [{ x: PX - 30, y: 40, dot: true, label: l.seen ? `${playedText} played` : `${playedText} played (example)` }];
  if (target < 0 || target > 127) legend.push({ x: PX + 230, y: 40, cls: 'mt-key-outside', label: 'lands off the keyboard: not played' });
  else legend.push({ x: PX + 230, y: 40, cls: 'mt-key-target', label: shift ? `${formatNote(target)} after Transpose` : `${playedText}, no shift` });
  if (sent >= 0 && sent !== target) {
    const shown = sent >= start && sent <= start + 60;
    legend.push({ x: PX + 620, y: 40, cls: 'mt-key-sent', label: `${formatNote(sent)} sent, after the later tools${shown ? '' : ' (off the picture)'}` });
  }
  return { white, black, cLabels, arc, head, legend, dot, played, target };
}
