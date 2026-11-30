// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Page arithmetic for Tenfold's commands: no Vue, no unit, so it is tested on its own
// (tests/paging.test.mjs). Pages are 0-based here, as ctx.pages has them; the player sees them
// 1-based. Counts are counts, 1 to 10.
//
// The core owns the page numbers (ctx.pages), how many pages a bar shows (ctx.pages.count) and how
// many a swipe or step moves among (ctx.pages.navigable), which pages are empty (emptyStompPages,
// emptyScenePages) and the swipe (UISwipePages); these only work out what Page Left, Page Right
// and the Scene Page / Stomp Page commands ask for.

/** Switches on one stomp page, scenes on one scene page: one per physical control. */
export const PAGE_SIZE = 10;

/** There are at most this many stomp pages (and scene pages). */
export const MAX_PAGES = 10;

const count1 = (count) => (Number.isFinite(count) ? Math.min(MAX_PAGES, Math.max(1, Math.trunc(count))) : 1);

/**
 * The page one step from `page` (dir -1 left, +1 right) among `count` pages (the navigable ones:
 * up to the last used page), or null when nothing should happen: at an end without `wrap`, or
 * with a single page.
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
 * The 0-based page a command's `page` param (1-10, as the player sets it) names, clamped to
 * `count` pages (all ten by default: a command opens the page it names, used or not). Anything
 * that is not a number is page 1.
 */
export function pageFromParam(value, count = MAX_PAGES) {
  const n = count1(count);
  const asked = Number(value);
  if (!Number.isFinite(asked)) return 0;
  return Math.min(n - 1, Math.max(0, Math.round(asked) - 1));
}
