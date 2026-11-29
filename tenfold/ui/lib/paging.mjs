// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Page arithmetic for Tenfold: no Vue, no unit, so it is tested on its own
// (tests/paging.test.mjs). Pages are 0-based here, as ctx.pages has them; the
// player sees them 1-based. Counts are counts (1 to 10).
//
// The core owns the page numbers and counts (ctx.pages); these only work out
// what a button, a swipe or a command asks for.

/** Switches on one stomp page: one per physical control (knobs A-E, footswitches 1-5). */
export const PAGE_SIZE = 10;

/** A rig has at most this many stomp pages (and scene pages). */
export const MAX_PAGES = 10;

/** A swipe has to travel this far sideways (px) to change the page; anything shorter is a tap. */
export const SWIPE_MIN_PX = 80;

const count1 = (count) => (Number.isFinite(count) ? Math.min(MAX_PAGES, Math.max(1, Math.trunc(count))) : 1);

/**
 * The page one step from `page` (dir -1 left, +1 right) among `count` pages, or null when
 * nothing should happen: at an end without `wrap`, or with a single page.
 */
export function steppedPage(page, count, dir, wrap = true) {
  const n = count1(count);
  if (n <= 1 || (dir !== -1 && dir !== 1)) return null;
  const at = Number.isFinite(page) ? Math.min(n - 1, Math.max(0, Math.trunc(page))) : 0;
  const to = at + dir;
  if (to >= 0 && to < n) return to;
  return wrap ? (to + n) % n : null;
}

/**
 * The 0-based page a command's `page` param (1-10, as the player sets it) names, clamped to the
 * pages there are. Anything that is not a number is page 1.
 */
export function pageFromParam(value, count) {
  const n = count1(count);
  const asked = Number(value);
  if (!Number.isFinite(asked)) return 0;
  return Math.min(n - 1, Math.max(0, Math.round(asked) - 1));
}

/**
 * What a finger that went down and came up `dx`, `dy` px apart meant: 'next' (a swipe to the
 * left, the page moving away like paper), 'previous' (to the right), or null (a tap, or a mostly
 * vertical move).
 */
export function swipeOf(dx, dy, min = SWIPE_MIN_PX) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (Math.abs(dx) <= min || Math.abs(dx) <= Math.abs(dy)) return null;
  return dx < 0 ? 'next' : 'previous';
}

const holdsSomething = (config) => !!config && ((config.press?.length ?? 0) > 0 || (config.hold?.length ?? 0) > 0);

/** Whether stomp page `page` (0-based) of a switch list holds any action, press or hold. */
export function pageHoldsAnything(switches, page) {
  if (!Array.isArray(switches) || !Number.isInteger(page) || page < 0) return false;
  return switches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).some(holdsSomething);
}

/** Whether removing the last of `count` pages should ask first: only when it holds something. */
export function removalNeedsConfirm(switches, count) {
  const n = count1(count);
  return n > 1 && pageHoldsAnything(switches, n - 1);
}

/** The page bar's numbered buttons: `[{ page, label }]`, page 0-based, label 1-based. */
export function pageButtons(count) {
  return Array.from({ length: count1(count) }, (_, page) => ({ page, label: String(page + 1) }));
}

/** + is off at the most pages there can be. */
export const canAddPage = (count) => count1(count) < MAX_PAGES;

/** - is off on a single page. */
export const canRemovePage = (count) => count1(count) > 1;
