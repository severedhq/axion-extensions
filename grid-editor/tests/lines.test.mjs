// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PER_LINE, lineOf, linesOf, layoutLines, cellsOf, anchorsOn, deviceAt } from '../ui/lib/lines.mjs';

const fx = (id, column) => ({ instanceId: id, column });
const anchor = (id, column) => ({ instanceId: id, column, anchor: true });
const chain = (id, devices, extra = {}) => ({ inputNodeId: id, devices, ...extra });

test('a line holds twelve slots; a Split before the first slot of a line is drawn on that line', () => {
  assert.equal(PER_LINE, 12);
  assert.deepEqual([0, 11, 12, 23, 24].map(lineOf), [0, 0, 1, 1, 2]);
  assert.deepEqual([-0.5, 10.5, 11.5, 12.5].map(lineOf), [0, 0, 1, 1]);
});

test('a chain uses the lines its devices reach, or the lines it was given, never fewer than one', () => {
  assert.equal(linesOf(chain('a', [])), 1);
  assert.equal(linesOf(chain('a', [fx('x', 11)])), 1);
  assert.equal(linesOf(chain('a', [fx('x', 12)])), 2);
  assert.equal(linesOf(chain('a', [anchor('s', 11.5)])), 2);
  assert.equal(linesOf(chain('a', [fx('x', 3)], { lines: 3 })), 3, 'empty lines it was given stay');
  assert.equal(linesOf(chain('a', [fx('x', 30)], { lines: 2 })), 3, 'devices past them still count');
});

test('lines lay out every chain in order, each line knowing its chain, place and first column', () => {
  const rows = [chain('long', [fx('a', 0), fx('b', 13)]), chain('short', [fx('c', 2)]), { blank: true, devices: [], inputNodeId: null }];
  const lines = layoutLines(rows);
  assert.deepEqual(lines.map(l => [l.key, l.part, l.parts, l.offset]), [
    ['long:0', 0, 2, 0], ['long:1', 1, 2, 12], ['short:0', 0, 1, 0], ['blank:0', 0, 1, 0],
  ]);
  assert.equal(lines[1].row, rows[0]);
});

test("a line's slots and Split/Merge dots are its own", () => {
  const row = chain('a', [fx('a', 0), anchor('s', 11.5), fx('b', 13), anchor('m', 2.5)]);
  const [first, second] = layoutLines([row]);
  const cells = cellsOf(second);
  assert.equal(cells.length, 12);
  assert.deepEqual([cells[0].column, cells[1].device?.instanceId, cells[1].local], [12, 'b', 1]);
  assert.deepEqual(anchorsOn(first).map(d => d.instanceId), ['m']);
  assert.deepEqual(anchorsOn(second).map(d => d.instanceId), ['s']);
  assert.equal(deviceAt(row, 2.5), undefined, 'a Split or Merge is never the device in a slot');
});
