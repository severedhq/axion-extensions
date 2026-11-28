// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Lines: a chain is drawn as rows of twelve slots. A longer chain wraps onto
// as many lines as it needs. Columns are the chain's own, counted from 0 across
// all its lines; a Split or Merge sits half a column before its slot.

export const PER_LINE = 12;

// The line a column is drawn on. A Split or Merge just before the first slot of
// a line (column 11.5 before slot 12) is drawn on that line.
export const lineOf = column => Math.max(0, Math.floor(Math.ceil(column) / PER_LINE));

// A chain's lines: as many as its devices reach, or as many as it was given
// (an empty extra line is kept in `row.lines`). Never fewer than one.
export const linesOf = row => Math.max(1, row.lines || 0, ...row.devices.map(d => lineOf(d.column) + 1));

export const rowKey = row => row.inputNodeId || 'blank';

// The device (not a Split or Merge) in a slot.
export const deviceAt = (row, column) => row.devices.find(d => !d.anchor && d.column === column);

// Every row's lines in order: { row, part, parts, offset, key }. `part` counts
// from 0 within its chain and `offset` is the column its first slot holds.
export function layoutLines(rows) {
  return rows.flatMap(row => {
    const parts = linesOf(row);
    return Array.from({ length: parts }, (_, part) => ({ row, part, parts, offset: part * PER_LINE, key: `${rowKey(row)}:${part}` }));
  });
}

// A line's twelve slots: { local, column, device }.
export const cellsOf = line => Array.from({ length: PER_LINE }, (_, local) => ({ local, column: line.offset + local, device: deviceAt(line.row, line.offset + local) }));

// The Splits and Merges drawn on a line.
export const anchorsOn = line => line.row.devices.filter(d => d.anchor && lineOf(d.column) === line.part);
