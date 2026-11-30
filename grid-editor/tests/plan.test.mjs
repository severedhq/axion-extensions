// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SPLIT, MERGE, PREVIEW_ANCHOR, NEW_CHAIN, gridRows, isLeftover, combinable, pruneLeftovers,
  plannedMove, plannedRemove, plannedRemoveChain, plannedRoute, plannedUnroute, plannedJoin, plannedSeparate,
} from '../ui/lib/plan.mjs';

const fx = (id, column) => ({ instanceId: id, column });
const anchor = (id, kind, column) => ({ instanceId: id, deviceId: kind, anchor: true, column });
const chain = (id, devices, extra = {}) => ({
  inputNodeId: id, devices, input: { route: null, label: 'IN 1' }, output: { route: null, label: 'OUT', destination: '1 + 2' }, ...extra,
});
const blank = { blank: true, devices: [], inputNodeId: null };
const ids = rows => rows.map(r => (r.blank ? 'blank' : r.inputNodeId));
const at = (rows, chainId) => rows.find(r => r.inputNodeId === chainId);
const cols = row => Object.fromEntries(row.devices.map(d => [d.instanceId, d.column]));

test('the main grid ends with the blank row, unless its only chain is empty', () => {
  assert.deepEqual(ids(gridRows([chain('a', [fx('x', 0)]), chain('b', [])])), ['a', 'b', 'blank']);
  assert.deepEqual(ids(gridRows([chain('only', [])])), ['only']);
  assert.deepEqual(ids(gridRows([chain('p1', [fx('x', 0)]), chain('p2', [])], { inStack: true })), ['p1', 'p2'], "a Stack's empty last path is its new-path row");
});

test('a leftover is an empty chain on its own jacks; a routed or keying one is not', () => {
  assert.equal(isLeftover(chain('a', [])), true);
  assert.equal(isLeftover(chain('a', [fx('x', 0)])), false);
  assert.equal(isLeftover(chain('a', [], { input: { route: 'split' } })), false, 'a dry parallel path');
  assert.equal(isLeftover(chain('a', [], { input: { route: null, keys: ['#f00'] } })), false, 'keys a device');
  assert.equal(isLeftover(blank), false);
  assert.equal(combinable(chain('a', [], { input: { route: 'split' } })), false, 'fed by a Split');
  assert.equal(combinable(chain('a', [])), true);
});

test('leftovers go after an edit, one chain stays, and the blank row ends the grid', () => {
  assert.deepEqual(ids(pruneLeftovers([chain('a', [fx('x', 0)]), chain('e1', []), chain('e2', []), blank])), ['a', 'blank']);
  assert.deepEqual(ids(pruneLeftovers([chain('e1', []), chain('e2', [])])), ['e2']);
  assert.deepEqual(ids(pruneLeftovers([chain('a', [fx('x', 0)]), chain('e', [])], { inStack: true })), ['a', 'e'], 'not in a Stack');
});

test('a move into an empty slot, a swap and an insert', () => {
  const rows = [chain('a', [fx('x', 0), fx('y', 1), fx('z', 2)]), chain('b', [fx('w', 0)]), blank];
  assert.deepEqual(cols(at(plannedMove(rows, 'x', 'a', 5), 'a')), { y: 1, z: 2, x: 5 });
  const swapped = plannedMove(rows, 'x', 'b', 0);
  assert.deepEqual([cols(at(swapped, 'a')), cols(at(swapped, 'b'))], [{ y: 1, z: 2, w: 0 }, { x: 0 }]);
  assert.deepEqual(cols(at(plannedMove(rows, 'w', 'a', 1, true), 'a')), { x: 0, y: 2, z: 3, w: 1 }, 'the run from slot 1 shifts right');
  assert.equal(rows[0].devices[0].column, 0, 'the rows given are left as they were');
  assert.equal(plannedMove(rows, 'x', 'a', 0), null, 'onto itself changes nothing');
});

test('a move to the blank row makes a chain there and a new blank row under it', () => {
  const moved = plannedMove([chain('a', [fx('x', 0), fx('y', 1)]), blank], 'y', null, 3);
  assert.deepEqual(ids(moved), ['a', NEW_CHAIN, 'blank']);
  assert.deepEqual(cols(at(moved, NEW_CHAIN)), { y: 3 });
});

test('a chain a move or removal empties goes, but not the first one', () => {
  assert.deepEqual(ids(plannedMove([chain('a', [fx('x', 0)]), chain('b', [fx('y', 0)]), blank], 'y', 'a', 4)), ['a', 'blank']);
  assert.deepEqual(ids(plannedRemove([chain('a', [fx('x', 0)]), blank], 'x')), ['a', 'blank']);
  assert.deepEqual(ids(plannedRemove([chain('a', [fx('x', 0)]), chain('b', [fx('y', 0)]), blank], 'y')), ['a', 'blank']);
});

test('routing puts a Split just before the slot, reusing one already there', () => {
  const rows = [chain('main', [fx('x', 0), anchor('split', SPLIT, 2.5), fx('y', 3)]), chain('b', [fx('z', 0)]), blank];
  const fresh = plannedRoute(rows, 'b', false, 'main', 6);
  assert.deepEqual(at(fresh, 'main').devices.find(d => d.anchor && d.instanceId === PREVIEW_ANCHOR).column, 5.5);
  assert.equal(at(fresh, 'b').input.route, PREVIEW_ANCHOR);
  assert.equal(at(fresh, 'main').devices.some(d => d.instanceId === 'split'), false, 'the Split nothing routes to goes');
  const reused = plannedRoute(rows, 'b', false, 'main', 3);
  assert.equal(at(reused, 'b').input.route, 'split');
  const merged = plannedRoute(rows, 'b', true, 'main', 6);
  assert.equal(at(merged, 'main').devices.find(d => d.instanceId === PREVIEW_ANCHOR).deviceId, MERGE);
});

test("routing onto the blank row's slots makes it the chain with the Merge, its own IN unconnected", () => {
  const rows = [chain('a', [fx('x', 0)]), blank];
  const merged = plannedRoute(rows, 'a', true, null, 3);
  assert.equal(merged.length, 3, 'a, the new chain, a new blank row');
  const made = merged[1];
  assert.deepEqual([made.optimistic, made.input.route, made.devices[0].deviceId, made.devices[0].column, at(merged, 'a').output.route],
    [true, '', MERGE, 2.5, PREVIEW_ANCHOR]);
  assert.equal(merged[2].blank, true);
  const split = plannedRoute(rows, 'a', false, null, 0);
  assert.equal(split[1].input.route, null, 'a chain made to feed a Split reads its own jacks');
  assert.equal(plannedRoute(rows, null, true, null, 3), null, 'the blank row cannot route into itself');
});

test('routing the blank row makes its chain; un-routing takes the Split away', () => {
  const rows = [chain('main', [fx('x', 0), fx('y', 1)]), blank];
  assert.deepEqual(ids(plannedRoute(rows, null, false, 'main', 1)), ['main', NEW_CHAIN, 'blank']);
  const routed = [chain('main', [fx('x', 0), anchor('split', SPLIT, 0.5)]), chain('b', [fx('z', 0)], { input: { route: 'split' } }), blank];
  const back = plannedUnroute(routed, 'b', false);
  assert.equal(at(back, 'b').input.route, null);
  assert.equal(at(back, 'main').devices.some(d => d.anchor), false);
});

test("removing a chain takes the Splits and Merges only it used, and keeps the blank row", () => {
  const rows = [chain('main', [fx('x', 0), anchor('split', SPLIT, 0.5), anchor('merge', MERGE, 4.5)]),
    chain('b', [], { input: { route: 'split' }, output: { route: 'merge' } }), blank];
  const after = plannedRemoveChain(rows, 'b');
  assert.deepEqual(ids(after), ['main', 'blank']);
  assert.deepEqual(at(after, 'main').devices.map(d => d.instanceId), ['x']);
});

test("combining: B's devices start on A's next line, A keeps its IN and takes B's OUT", () => {
  const rows = [chain('a', [fx('x', 0), fx('y', 13)]), chain('b', [fx('z', 1)], { input: { route: null, label: 'IN 2' }, output: { route: null, destination: '3 + 4' } }), blank];
  const joined = plannedJoin(rows, 'a', 'b');
  assert.deepEqual(ids(joined), ['a', 'blank']);
  const a = at(joined, 'a');
  assert.deepEqual([cols(a), a.lines, a.output.destination, a.input.label], [{ x: 0, y: 13, z: 25 }, 3, '3 + 4', 'IN 1']);
});

test('combining with the blank row gives the chain one empty line and keeps its OUT', () => {
  const joined = plannedJoin([chain('a', [fx('x', 0)]), blank], 'a', null);
  assert.deepEqual(ids(joined), ['a', 'blank']);
  assert.deepEqual([at(joined, 'a').lines, at(joined, 'a').output.destination], [2, '1 + 2']);
});

test('separating at a wrap: the rest becomes the chain under it, on the same jacks and OUT', () => {
  const rows = [chain('a', [fx('x', 0), anchor('s', SPLIT, 11.5), fx('y', 12), fx('z', 25)], { lines: 3 }), blank];
  const split = plannedSeparate(rows, 'a', 12);
  assert.deepEqual(ids(split), ['a', NEW_CHAIN, 'blank']);
  const next = at(split, NEW_CHAIN);
  assert.deepEqual([cols(at(split, 'a')), at(split, 'a').lines], [{ x: 0 }, 1]);
  assert.deepEqual([cols(next), next.lines, next.input.label, next.output.destination], [{ s: -0.5, y: 0, z: 13 }, 2, 'IN 1', '1 + 2']);
});

test('separating empty lines just removes them', () => {
  const split = plannedSeparate([chain('a', [fx('x', 0)], { lines: 2 }), blank], 'a', 12);
  assert.deepEqual([ids(split), at(split, 'a').lines], [['a', 'blank'], 1]);
});

for (const perLine of [8, 10, 12]) {
  test(`${perLine} a line: combining starts B on A's next line, separating at the wrap undoes it`, () => {
    const rows = [chain('a', [fx('x', 0), fx('y', perLine + 1)]), chain('b', [fx('z', 1)], { output: { route: null, destination: '3 + 4' } }), blank];
    const joined = plannedJoin(rows, 'a', 'b', perLine);
    const a = at(joined, 'a');
    assert.deepEqual([cols(a), a.lines], [{ x: 0, y: perLine + 1, z: 2 * perLine + 1 }, 3]);
    assert.equal(at(plannedJoin([chain('a', [fx('x', 0)]), blank], 'a', null, perLine), 'a').lines, 2);

    const split = plannedSeparate(joined, 'a', 2 * perLine, perLine);
    assert.deepEqual(ids(split), ['a', NEW_CHAIN, 'blank']);
    assert.deepEqual([cols(at(split, 'a')), at(split, 'a').lines], [{ x: 0, y: perLine + 1 }, 2]);
    assert.deepEqual([cols(at(split, NEW_CHAIN)), at(split, NEW_CHAIN).lines, at(split, NEW_CHAIN).output.destination], [{ z: 1 }, 1, '3 + 4']);
  });
}
