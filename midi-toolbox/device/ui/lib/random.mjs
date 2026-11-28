// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// ── Random: eight slots, one roll per note ───────────────────────────────
export const SLOT_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8];
// One colour per random slot, on its card and in the share bar.
export const SLOT_COLORS = ['#e6a54e', '#ea8573', '#efc44b', '#7fd18b', '#5fc2ad', '#6fa9f2', '#b895ea', '#e57fb7'];
export const REST_COLOR = '#303030';

// The eight slots as set now; `r` reads a parameter by name.
export function slotsOf(r) {
  return SLOT_NUMBERS.map(n => ({
    n,
    on: r(`random_${n}_on`) >= 0.5,
    shift: r(`random_${n}_shift`),
    chance: r(`random_${n}_chance`),
  }));
}

// The slots that are on each own a slice `chance` % wide, in slot order;
// over 100 % in all, every slice is scaled by 100 / total. Outside them the
// note is unchanged. Shares in %, unrounded.
export function randomShares(slots) {
  const on = slots.filter(s => s.on);
  const total = on.reduce((sum, s) => sum + s.chance, 0);
  const k = total > 100 ? 100 / total : 1;
  return {
    total,
    scaled: total > 100,
    shares: on.map(s => ({ n: s.n, share: s.chance * k })),
    unchanged: total >= 100 ? 0 : 100 - total,
  };
}

export function firstFreeSlot(slots) {
  return slots.find(s => !s.on)?.n ?? 0;
}

// Chance steps of 5 % by touch, landing on the 5 % grid first (12 -> 15 / 10).
export function stepChance(v, dir) {
  const next = dir > 0 ? Math.floor(v / 5) * 5 + 5 : Math.ceil(v / 5) * 5 - 5;
  return Math.min(100, Math.max(0, next));
}

// The share bar (446 px): one segment per slot in the list, then Unchanged.
// `litSlot` is the slot the last note rolled (0: unchanged, -1: none).
export const SHARE_W = 446;
export function shareSegments(sh, litSlot) {
  const out = [];
  let x = 0;
  for (const { n, share } of sh.shares) {
    const w = Math.round((SHARE_W * share) / 100 * 10) / 10;
    out.push({ key: String(n), left: Math.round(x * 10) / 10, width: w, share: Math.round(share * 10) / 10, color: SLOT_COLORS[n - 1], lit: litSlot === n, rest: false });
    x += w;
  }
  if (sh.unchanged > 0) {
    out.push({ key: 'unchanged', left: Math.round(x * 10) / 10, width: Math.round((SHARE_W - x) * 10) / 10, share: sh.unchanged, color: REST_COLOR, lit: litSlot === 0, rest: true });
  }
  return out;
}
