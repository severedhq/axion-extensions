// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as paging from '../ui/lib/paging.mjs';

const { PAGE_SIZE, MAX_PAGES, steppedPage, pageFromParam } = paging;

test('pages of ten, at most ten of them', () => {
  assert.equal(PAGE_SIZE, 10);
  assert.equal(MAX_PAGES, 10);
});

test('only the page steps are left here: the swipe, the empty pages and adding or removing pages are gone', () => {
  assert.deepEqual(Object.keys(paging).sort(), ['MAX_PAGES', 'PAGE_SIZE', 'pageFromParam', 'steppedPage']);
});

test('stepping right and left inside the pages', () => {
  assert.equal(steppedPage(0, 10, 1), 1);
  assert.equal(steppedPage(1, 10, 1), 2);
  assert.equal(steppedPage(2, 10, -1), 1);
  assert.equal(steppedPage(1, 10, -1), 0);
});

test('at an end, wrap goes round and no wrap does nothing', () => {
  assert.equal(steppedPage(9, 10, 1, true), 0);
  assert.equal(steppedPage(0, 10, -1, true), 9);
  assert.equal(steppedPage(9, 10, 1, false), null);
  assert.equal(steppedPage(0, 10, -1, false), null);
  assert.equal(steppedPage(2, 3, 1, true), 0);
});

test('one page (Tenfold not paging the unit): nothing to step to, wrap or not', () => {
  assert.equal(steppedPage(0, 1, 1, true), null);
  assert.equal(steppedPage(0, 1, -1, true), null);
  assert.equal(steppedPage(0, 0, 1), null);
});

test('a page outside the count is treated as the nearest real page; a bad direction does nothing', () => {
  assert.equal(steppedPage(17, 10, -1), 8);
  assert.equal(steppedPage(-4, 10, 1), 1);
  assert.equal(steppedPage(Number.NaN, 10, 1), 1);
  assert.equal(steppedPage(0, 10, 0), null);
  assert.equal(steppedPage(0, 10, 2), null);
});

test('a command page param names any of the ten pages by default', () => {
  assert.equal(pageFromParam(7), 6);
  assert.equal(pageFromParam(10), 9);
  assert.equal(pageFromParam(12), 9);
  assert.equal(pageFromParam(0), 0);
});

test('stepping among the pages up to the last used one: the empty page after it is not a step', () => {
  // Pages 1-3 used: a step moves among 3, wrapping 3 to 1 and 1 to 3.
  assert.equal(steppedPage(2, 3, 1, true), 0);
  assert.equal(steppedPage(0, 3, -1, true), 2);
  assert.equal(steppedPage(2, 3, 1, false), null);
});

test('a command page param is 1-based, clamped to the count given', () => {
  assert.equal(pageFromParam(1, 10), 0);
  assert.equal(pageFromParam(3, 10), 2);
  assert.equal(pageFromParam(10, 10), 9);
  assert.equal(pageFromParam(12, 10), 9);
  assert.equal(pageFromParam(0, 10), 0);
  assert.equal(pageFromParam(-2, 10), 0);
  assert.equal(pageFromParam(2.6, 10), 2);
  assert.equal(pageFromParam('4', 10), 3);
  assert.equal(pageFromParam(undefined, 10), 0);
  assert.equal(pageFromParam('x', 10), 0);
  assert.equal(pageFromParam(5, 1), 0);
});
