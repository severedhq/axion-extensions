// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// ── Geometry (device area 1768 x 728; the dock owns y 618-728) ───────────
// Strip y 12-128: MIDI IN at x 16, four 319 px tiles from x 204 every 347 px,
// MIDI OUT at x 1592. Transpose and Velocity: display x 16-1290, y 142-452,
// knobs centred on the encoders (x 158 ... 1610) at y 536. Random and Scale
// have no knobs: their slots and grid run down to y 606. Side x 1306-1752.
export const TILE_LEFT = [0, 1, 2, 3].map(i => 204 + i * 347);
export const TILE_W = 319;
export const ARROW_LEFT = [186, 533, 880, 1227, 1574];
export const SLOT_X = [158, 521, 884, 1247, 1610];
export const SLOT_OFFSET = 70;               // slot box left = knob centre - 70
// The bar along the bottom of a tile.
export const MINI_W = TILE_W - 32;

// The pictures (Transpose, Velocity) are drawn at the display's real pixel
// size, 1274 x 310; PX, PY, PW, PH are the plot area inside it.
export const PIC_W = 1274;
export const PIC_H = 310;
export const PX = 76;
export const PY = 18;
export const PW = PIC_W - 100;
export const PH = PIC_H - 66;

// Random's cards: two rows of four, x 16-1288, y 142-606; 306 x 224 each.
export function cardPosition(i) {
  return { left: (i % 4) * 322, top: Math.floor(i / 4) * 240 };
}

// Scale's grid on the device area: 12 columns of 64 px from x 66, 12 rows of
// 36 px from y 146.
export const GRID = { left: 66, top: 146, colW: 64, rowH: 36 };

// A coordinate as SVG text, to 0.1 px.
export function fmtN(n) {
  return String(Math.round(n * 10) / 10);
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
