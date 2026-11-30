// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Page arithmetic for Tenfold's commands: no Vue, no Axion device, can be tested on its own
// (tests/paging.test.mjs).
// NOTE: Pages are 0-based here, as ctx.pages has them; the player sees them 1-based. Counts are 1 to 10.

/** Switches on one stomp page, scenes on one scene page: one per physical control. */
export const PAGE_SIZE = 10;

// Axion does not limit the number of switches, scenes, or pages. Only putting a limit of 10 here because
// at some point, how the heck would anyone navigate any more pages and buttons? Also "Tenfold" sounded like
// a good name. :)

export const MAX_PAGES = 10;

const count1 = (count) => (Number.isFinite(count) ? Math.min(MAX_PAGES, Math.max(1, Math.trunc(count))) : 1);

/**
 * Some quick logic to figure out which page # is "next" depending on which direction the user wants
 * to go, and whether we should reach^H^H^H^H^H wrap around.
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
