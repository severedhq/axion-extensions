// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Lines: a chain is drawn as rows of slots, twelve unless the Slots Per Row
// setting says 8 or 10. A longer chain wraps onto as many lines as it needs.
// Columns are the chain's own, counted from 0 across all its lines; a Split or
// Merge sits half a column before its slot.

export const PER_LINE = 12;

// The slots per line a setting value asks for: a whole number above 0, else twelve
// (an older unit without settings, or a value that is not one).
export function slotsPerLine(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : PER_LINE;
}

export const rowKey = row => row.inputNodeId || 'blank';

// The device (not a Split or Merge) in a slot.
export const deviceAt = (row, column) => row.devices.find(d => !d.anchor && d.column === column);

// The line helpers for `perLine` slots per line.
export function linesFor(perLine = PER_LINE) {
  perLine = slotsPerLine(perLine);

  // The line a column is drawn on. A Split or Merge just before the first slot of
  // a line (column 11.5 before slot 12, at twelve a line) is drawn on that line.
  const lineOf = column => Math.max(0, Math.floor(Math.ceil(column) / perLine));

  // A chain's lines: as many as its devices reach, or as many as it was given
  // (an empty extra line is kept in `row.lines`). Never fewer than one.
  const linesOf = row => Math.max(1, row.lines || 0, ...row.devices.map(d => lineOf(d.column) + 1));

  // Every row's lines in order: { row, part, parts, offset, key }. `part` counts
  // from 0 within its chain and `offset` is the column its first slot holds.
  const layoutLines = rows => rows.flatMap(row => {
    const parts = linesOf(row);
    return Array.from({ length: parts }, (_, part) => ({ row, part, parts, offset: part * perLine, key: `${rowKey(row)}:${part}` }));
  });

  // A line's slots: { local, column, device }.
  const cellsOf = line => Array.from({ length: perLine }, (_, local) => ({ local, column: line.offset + local, device: deviceAt(line.row, line.offset + local) }));

  // The Splits and Merges drawn on a line.
  const anchorsOn = line => line.row.devices.filter(d => d.anchor && lineOf(d.column) === line.part);

  return { perLine, lineOf, linesOf, layoutLines, cellsOf, anchorsOn };
}

// Twelve a line, for callers that do not pass a count.
export const { lineOf, linesOf, layoutLines, cellsOf, anchorsOn } = linesFor(PER_LINE);
