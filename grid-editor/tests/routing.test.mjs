// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeLoops } from '../ui/lib/routing.mjs';
import { SPLIT, MERGE } from '../ui/lib/plan.mjs';

const fx = (id, column) => ({ instanceId: id, column });
const anchor = (id, kind, column) => ({ instanceId: id, deviceId: kind, anchor: true, column });
const chain = (id, devices, input = null, output = null) => ({ inputNodeId: id, devices, input: { route: input }, output: { route: output } });
const blank = { blank: true, devices: [], inputNodeId: null };

test('plain chains on their own jacks can route to any other chain, near or far', () => {
  const rows = [chain('a', [fx('a1', 0), fx('a2', 1)]), chain('b', [fx('b1', 0)]), chain('c', [fx('c1', 0)]), blank];
  assert.equal(routeLoops(rows, { chainId: 'c', output: false, targetChainId: 'a', column: 1 }), false, 'IN of c from a Split in a, two rows up');
  assert.equal(routeLoops(rows, { chainId: 'a', output: true, targetChainId: 'c', column: 0 }), false, 'OUT of a into a Merge in c, two rows down');
  assert.equal(routeLoops(rows, { chainId: null, output: false, targetChainId: 'c', column: 0 }), false, 'the blank row feeds nothing yet');
  assert.equal(routeLoops(rows, { chainId: 'a', output: true, targetChainId: null, column: 3 }), false, 'nor does a chain made on it');
});

test('a chain never routes into itself', () => {
  const rows = [chain('a', [fx('a1', 0)]), blank];
  assert.equal(routeLoops(rows, { chainId: 'a', output: false, targetChainId: 'a', column: 0 }), true);
});

test('an IN from a Split before the Merge its own OUT goes to is a parallel path; after it, a loop', () => {
  // b's OUT merges into a at 3.5.
  const rows = [chain('a', [fx('a1', 0), anchor('m', MERGE, 3.5), fx('a2', 4)]), chain('b', [fx('b1', 0)], null, 'm'), blank];
  assert.equal(routeLoops(rows, { chainId: 'b', output: false, targetChainId: 'a', column: 1 }), false);
  assert.equal(routeLoops(rows, { chainId: 'b', output: false, targetChainId: 'a', column: 5 }), true, 'a goes on into b, which comes back into a');
  assert.equal(routeLoops(rows, { chainId: 'b', output: false, targetChainId: 'a', column: 4 }), true, 'a new Split at the Merge\'s spot goes after it');
});

test('an OUT back into the chain that feeds it is a loop only before the Split it comes from', () => {
  // b's IN comes from a Split at 1.5 in a.
  const rows = [chain('a', [fx('a1', 0), anchor('s', SPLIT, 1.5), fx('a2', 2), fx('a3', 5)]), chain('b', [fx('b1', 0)], 's'), blank];
  assert.equal(routeLoops(rows, { chainId: 'b', output: true, targetChainId: 'a', column: 5 }), false, 'a Merge after the Split: a parallel path');
  assert.equal(routeLoops(rows, { chainId: 'b', output: true, targetChainId: 'a', column: 1 }), true, 'a Merge before the Split feeds it back');
});

test('a loop through a third chain is found', () => {
  // a splits into b at 0.5; c's OUT merges into a at -0.5. c's IN from a Split in b closes the circle.
  const rows = [
    chain('a', [anchor('m', MERGE, -0.5), fx('a1', 0), anchor('s', SPLIT, 0.5), fx('a2', 1)]),
    chain('b', [fx('b1', 0), fx('b2', 1)], 's'),
    chain('c', [fx('c1', 0)], null, 'm'),
    blank,
  ];
  assert.equal(routeLoops(rows, { chainId: 'c', output: false, targetChainId: 'b', column: 1 }), true);
  assert.equal(routeLoops(rows, { chainId: 'c', output: true, targetChainId: 'b', column: 1 }), false, 'c merging into b instead is fine');
});

test("re-routing replaces the endpoint's current route before checking", () => {
  // b merges back into a (3.5) after the Split it comes from (1.5): a parallel path.
  const rows = [chain('a', [fx('a1', 0), anchor('s', SPLIT, 1.5), fx('a2', 2), anchor('m', MERGE, 3.5), fx('a3', 4)]), chain('b', [fx('b1', 0)], 's', 'm'), blank];
  assert.equal(routeLoops(rows, { chainId: 'b', output: true, targetChainId: 'a', column: 3 }), false, 'its Merge moved, still after the Split');
  assert.equal(routeLoops(rows, { chainId: 'b', output: true, targetChainId: 'a', column: 1 }), true, 'its Merge moved before the Split');
  assert.equal(routeLoops(rows, { chainId: 'b', output: false, targetChainId: 'a', column: 3 }), false, 'its Split moved, still before the Merge');
  assert.equal(routeLoops(rows, { chainId: 'b', output: false, targetChainId: 'a', column: 4 }), true, 'its Split moved after the Merge');
});

test("reusing a Split or Merge already at that spot is checked as that one", () => {
  const rows = [chain('a', [fx('a1', 0), anchor('s', SPLIT, 0.5), fx('a2', 1)]), chain('b', [], 's'), chain('c', [fx('c1', 0)]), blank];
  assert.equal(routeLoops(rows, { chainId: 'c', output: false, targetChainId: 'a', column: 1 }), false);
});
