// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PAGE_SIZE, MAX_PAGES, SWIPE_MIN_PX,
  steppedPage, pageFromParam, swipeOf, pageHoldsAnything, removalNeedsConfirm, pageButtons, canAddPage, canRemovePage,
} from '../ui/lib/paging.mjs';

const action = (commandId = 'rig.toggle_device_bypass') => ({ id: 'a', label: 'x', commandId, params: {}, enabled: true });
const pressOn = (switches, index) => { switches[index] = { press: [action()], hold: [] }; return switches; };

test('pages of ten, at most ten of them, a swipe past 80 px', () => {
  assert.equal(PAGE_SIZE, 10);
  assert.equal(MAX_PAGES, 10);
  assert.equal(SWIPE_MIN_PX, 80);
});

test('stepping right and left inside the pages', () => {
  assert.equal(steppedPage(0, 3, 1), 1);
  assert.equal(steppedPage(1, 3, 1), 2);
  assert.equal(steppedPage(2, 3, -1), 1);
  assert.equal(steppedPage(1, 3, -1), 0);
});

test('at an end, wrap goes round and no wrap does nothing', () => {
  assert.equal(steppedPage(2, 3, 1, true), 0);
  assert.equal(steppedPage(0, 3, -1, true), 2);
  assert.equal(steppedPage(2, 3, 1, false), null);
  assert.equal(steppedPage(0, 3, -1, false), null);
  assert.equal(steppedPage(9, 10, 1), 0);
});

test('one page: nothing to step to, wrap or not', () => {
  assert.equal(steppedPage(0, 1, 1, true), null);
  assert.equal(steppedPage(0, 1, -1, true), null);
  assert.equal(steppedPage(0, 0, 1), null);
});

test('a page outside the count is treated as the nearest real page; a bad direction does nothing', () => {
  assert.equal(steppedPage(7, 3, -1), 1);
  assert.equal(steppedPage(-4, 3, 1), 1);
  assert.equal(steppedPage(Number.NaN, 3, 1), 1);
  assert.equal(steppedPage(0, 3, 0), null);
  assert.equal(steppedPage(0, 3, 2), null);
});

test('a command page param is 1-based, clamped to the pages there are', () => {
  assert.equal(pageFromParam(1, 3), 0);
  assert.equal(pageFromParam(3, 3), 2);
  assert.equal(pageFromParam(10, 3), 2);
  assert.equal(pageFromParam(0, 3), 0);
  assert.equal(pageFromParam(-2, 3), 0);
  assert.equal(pageFromParam(2.6, 5), 2);
  assert.equal(pageFromParam('4', 5), 3);
  assert.equal(pageFromParam(undefined, 5), 0);
  assert.equal(pageFromParam('x', 5), 0);
  assert.equal(pageFromParam(5, 1), 0);
});

test('a swipe is over 80 px sideways and more sideways than up or down', () => {
  assert.equal(swipeOf(-120, 10), 'next');
  assert.equal(swipeOf(120, -30), 'previous');
  assert.equal(swipeOf(-80, 0), null, '80 px is still a tap');
  assert.equal(swipeOf(-81, 0), 'next');
  assert.equal(swipeOf(40, 2), null);
  assert.equal(swipeOf(-100, 100), null, 'diagonal is not sideways enough');
  assert.equal(swipeOf(-100, -140), null, 'mostly vertical');
  assert.equal(swipeOf(Number.NaN, 0), null);
});

test('a page holds something when any of its ten switches has a press or a hold', () => {
  const switches = Array(30).fill(null);
  assert.equal(pageHoldsAnything(switches, 2), false);
  pressOn(switches, 27);
  assert.equal(pageHoldsAnything(switches, 2), true);
  assert.equal(pageHoldsAnything(switches, 1), false);
  switches[13] = { press: [], hold: [action('metronome.tap_tempo')] };
  assert.equal(pageHoldsAnything(switches, 1), true, 'a hold counts');
  switches[13] = { press: [], hold: [] };
  assert.equal(pageHoldsAnything(switches, 1), false, 'an emptied entry does not');
});

test('a page past the end of a short list holds nothing; bad input holds nothing', () => {
  assert.equal(pageHoldsAnything(Array(10).fill(null), 3), false);
  assert.equal(pageHoldsAnything(null, 0), false);
  assert.equal(pageHoldsAnything([], -1), false);
  assert.equal(pageHoldsAnything([{ press: [action()] }], 0.5), false);
});

test('removing the last page asks first only when that page holds something', () => {
  const switches = Array(20).fill(null);
  assert.equal(removalNeedsConfirm(switches, 2), false);
  pressOn(switches, 5);
  assert.equal(removalNeedsConfirm(switches, 2), false, 'page 1 holding something does not matter');
  pressOn(switches, 19);
  assert.equal(removalNeedsConfirm(switches, 2), true);
  assert.equal(removalNeedsConfirm(switches, 1), false, 'a single page is never removed');
});

test('the page bar has one numbered button per page; + off at ten pages, - off on one', () => {
  assert.deepEqual(pageButtons(3), [{ page: 0, label: '1' }, { page: 1, label: '2' }, { page: 2, label: '3' }]);
  assert.equal(pageButtons(0).length, 1);
  assert.equal(pageButtons(14).length, 10);
  assert.deepEqual([canAddPage(1), canAddPage(9), canAddPage(10)], [true, true, false]);
  assert.deepEqual([canRemovePage(1), canRemovePage(2), canRemovePage(10)], [false, true, true]);
});
