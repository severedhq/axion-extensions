// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// ── Velocity: the device's curve, v = 1..127 ─────────────────────────────
import { PX, PY, PW, PH, fmtN, clamp } from './geometry.mjs';

// x = (v-1)/126; y = x^(4^(-drive/100)); t = 2y-1; t' = sign(t)|t|^(4^(compress/100));
// out = round(lo + (t'+1)/2 * (hi-lo)), clamped 1..127 (lo > hi inverts).
export function velocityOut(v, drive, compress, lo, hi) {
  const x = (Math.min(127, Math.max(1, v)) - 1) / 126;
  const y = Math.pow(x, Math.pow(4, -drive / 100));
  const t = 2 * y - 1;
  const g = Math.pow(4, compress / 100);
  const shaped = t < 0 ? -Math.pow(-t, g) : Math.pow(t, g);
  const z = (shaped + 1) / 2;
  return Math.min(127, Math.max(1, Math.floor(lo + z * (hi - lo) + 0.5)));
}

// The picture: the curve, the unity line, the grid and a dot for the last
// note (velIn and velOut 1..127; anything else draws no dot), in the plot
// area's pixels.
export function velocityPicture({ drive, compress, low, high }, velIn, velOut) {
  const X = v => PX + (PW * (clamp(v, 1, 127) - 1)) / 126;
  const Y = v => PY + (PH * (127 - clamp(v, 1, 127))) / 126;
  let curve = '';
  for (let v = 1; v <= 127; v++) curve += (v > 1 ? 'L' : 'M') + fmtN(X(v)) + ' ' + fmtN(Y(velocityOut(v, drive, compress, low, high)));
  let dot = null;
  if (velIn >= 1 && velIn <= 127 && velOut >= 1 && velOut <= 127) {
    const x = Math.round(X(velIn) * 10) / 10;
    const y = Math.round(Y(velOut) * 10) / 10;
    const left = x < PX + 260;
    const above = y > PY + 60;
    dot = { x, y, label: `last note ${velIn} ${'→'} ${velOut}`, lx: left ? x + 22 : x - 22, ly: above ? y - 18 : y + 36, anchor: left ? 'start' : 'end' };
  }
  return {
    curve,
    unity: `M${fmtN(X(1))} ${fmtN(Y(1))}L${fmtN(X(127))} ${fmtN(Y(127))}`,
    grid: [1, 32, 64, 96, 127].map(v => ({ v, x: Math.round(X(v) * 10) / 10, y: Math.round(Y(v) * 10) / 10 })),
    dot,
  };
}
