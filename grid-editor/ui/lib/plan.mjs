// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// The rows the grid draws, and what they will be after an edit. While an edit
// is on its way to the unit the grid draws its result from here, then the rig
// that comes back, which is the same picture.
//
// A row is a chain as the rig editor gives it ({ inputNodeId, devices, input,
// output, ... }), or the display-only blank row at the end for a new chain.
// Every planned*() takes the rows as they are and returns new ones, or null
// when the edit would change nothing.

import { PER_LINE, linesFor } from './lines.mjs';

export const SPLIT = 'com.severedcircuits.split';
export const MERGE = 'com.severedcircuits.merge';
// Ids for what the unit has not made yet.
export const PREVIEW_ANCHOR = '__grid-preview-anchor';
export const NEW_CHAIN = '__grid-new-chain';

export const blankRow = () => ({ blank: true, devices: [], inputNodeId: null });

// An empty chain on its own jacks: what the editor removes after an edit. One
// routed to a Split or Merge (a dry blend) or keying a device is not one.
export const isLeftover = c => !c.blank && !c.devices.length && c.input?.route == null && c.output?.route == null && !c.keyOnly && !c.input?.keys?.length;

// A chain another can be combined into: its IN reads its own jacks, not a Split.
export const combinable = row => !!row && !row.optimistic && !row.keyOnly && row.input?.route == null;

// The rows for a group of chains. The main grid always ends with the
// display-only row for a new chain, unless the rig's only chain is empty (it
// is that row). In a Stack, an empty last path is its new-path row.
export function gridRows(chains, { inStack = false } = {}) {
  const last = chains.at(-1);
  const foldLast = inStack ? last && isLeftover(last) && !last.muted : chains.length === 1 && isLeftover(last);
  return foldLast ? chains : [...chains, blankRow()];
}

export function cloneRows(list) {
  return list.map(r => ({ ...r, devices: r.devices.map(d => ({ ...d })), input: r.input && { ...r.input }, output: r.output && { ...r.output } }));
}

const sameChain = (row, chainId) => (row.inputNodeId || '') === (chainId || '');

// A blank row used by an edit becomes a chain; a new blank row follows it.
function claimRow(list, chainId) {
  const row = list.find(r => sameChain(r, chainId));
  if (!row?.blank) return row;
  Object.assign(row, { blank: false, optimistic: true, inputNodeId: NEW_CHAIN, input: { route: null, label: 'IN' }, output: { route: null, label: 'OUT' } });
  list.push(blankRow());
  return row;
}
// The unit drops a chain a device leaves empty (not the first of its group, not routed).
function collapseIfEmpty(list, row) {
  const index = list.indexOf(row);
  if (index <= 0 || row.blank || row.devices.length || row.input?.route != null || row.output?.route != null) return;
  list.splice(index, 1);
  if (!list.at(-1)?.blank) list.push(blankRow());
}
// A Split or Merge dot that nothing routes to any more goes with the edit.
function dropOrphanAnchors(list) {
  const routed = new Set(list.flatMap(r => [r.input?.route, r.output?.route]).filter(Boolean));
  for (const row of list) row.devices = row.devices.filter(d => !d.anchor || routed.has(d.instanceId));
}

// After every edit the editor removes the main chains it left empty on their
// own jacks, keeping one; the main grid then ends with the blank row.
export function pruneLeftovers(list, { inStack = false } = {}) {
  if (inStack) return list;
  const chains = [];
  let main = list.filter(r => !r.blank).length;
  for (const row of list) {
    if (row.blank) continue;
    if (isLeftover(row) && !row.optimistic && main > 1) { main--; continue; }
    chains.push(row);
  }
  return chains.length === 1 && isLeftover(chains[0]) ? chains : [...chains, blankRow()];
}

// A device into an empty slot, onto another device (a swap) or into a gap
// (`insert`: the run of devices from that slot shifts right). A device carried
// in from another view (into or out of a Stack) only arrives: `carriedDevice`.
export function plannedMove(rows, id, chainId, column, insert, carriedDevice) {
  const list = cloneRows(rows);
  const from = list.find(r => r.devices.some(d => d.instanceId === id));
  const device = from ? from.devices.find(d => d.instanceId === id) : carriedDevice && { ...carriedDevice };
  const target = claimRow(list, chainId);
  if (!device || !target) return null;
  const other = target.devices.find(d => !d.anchor && d.column === column);
  if (other === device) return null;
  if (from) from.devices = from.devices.filter(d => d !== device);
  if (other && !insert) {
    target.devices = target.devices.filter(d => d !== other);
    if (from) { other.column = device.column; from.devices.push(other); }
  } else if (insert) {
    let empty = column;
    while (target.devices.some(d => d.column === empty)) empty++;
    for (const d of target.devices) if (d.column >= column && d.column < empty) d.column++;
  }
  target.devices.push({ ...device, column });
  if (from && from !== target && !(other && !insert)) collapseIfEmpty(list, from);
  return list;
}

export function plannedRemove(rows, id) {
  const list = cloneRows(rows);
  const row = list.find(r => r.devices.some(d => d.instanceId === id));
  if (!row) return null;
  row.devices = row.devices.filter(d => d.instanceId !== id);
  collapseIfEmpty(list, row);
  return list;
}

export function plannedRemoveChain(rows, chainId) {
  const list = cloneRows(rows);
  const index = list.findIndex(r => r.inputNodeId === chainId);
  if (index < 0) return null;
  list.splice(index, 1);
  dropOrphanAnchors(list);
  if (!list.at(-1)?.blank) list.push(blankRow());
  return list;
}

// A chain's IN (or OUT) through a Split (or Merge) just before `column` of
// another chain, one already there or a new one. A target of null is the blank
// row: it becomes a chain holding the Split or Merge. One made for a Merge
// carries only what is merged into it, so its own IN is left unconnected.
export function plannedRoute(rows, chainId, output, targetChainId, column) {
  if ((chainId || null) === (targetChainId || null)) return null;
  const list = cloneRows(rows);
  const row = claimRow(list, chainId);
  const target = targetChainId ? list.find(r => r.inputNodeId === targetChainId) : list.find(r => r.blank);
  if (!row || !target) return null;
  if (target.blank) {
    claimRow(list, null);
    target.inputNodeId = `${NEW_CHAIN}-target`;
    if (output) target.input = { route: '', label: 'IN' };
  }
  const kind = output ? MERGE : SPLIT;
  let anchor = target.devices.find(d => d.anchor && d.deviceId === kind && d.column === column - .5);
  if (!anchor) {
    anchor = { instanceId: PREVIEW_ANCHOR, deviceId: kind, anchor: true, optimistic: true, column: column - .5, name: output ? 'Merge' : 'Split' };
    target.devices.push(anchor);
  }
  row[output ? 'output' : 'input'] = { ...row[output ? 'output' : 'input'], route: anchor.instanceId };
  dropOrphanAnchors(list);
  return list;
}

// Back to its own jacks.
export function plannedUnroute(rows, chainId, output) {
  const list = cloneRows(rows);
  const row = list.find(r => r.inputNodeId === chainId);
  if (!row) return null;
  row[output ? 'output' : 'input'] = { ...row[output ? 'output' : 'input'], route: null };
  dropOrphanAnchors(list);
  return list;
}

// Chain B continues chain A: B's devices start on the line after A's last, and
// A keeps its IN and takes B's OUT. B null (the blank row) gives A one more,
// empty, line and keeps A's OUT. `perLine`: slots per line.
export function plannedJoin(rows, chainId, targetChainId, perLine = PER_LINE) {
  const { linesOf } = linesFor(perLine);
  const list = cloneRows(rows);
  const a = list.find(r => r.inputNodeId === chainId), b = list.find(r => (r.inputNodeId || null) === targetChainId);
  if (!a || !b) return null;
  const offset = linesOf(a) * perLine;
  a.lines = linesOf(a) + linesOf(b);
  a.devices.push(...b.devices.map(d => ({ ...d, column: d.column + offset })));
  if (!b.blank) a.output = { ...b.output };
  list.splice(list.indexOf(b), 1);
  dropOrphanAnchors(list);
  if (!list.at(-1)?.blank) list.push(blankRow());
  return list;
}

// The reverse at a wrap: everything from column `at` on becomes a chain of its
// own just under this one, reading the same jacks and playing where it played.
// Empty lines after the wrap just go. `perLine`: slots per line.
export function plannedSeparate(rows, chainId, at, perLine = PER_LINE) {
  const { linesOf } = linesFor(perLine);
  const list = cloneRows(rows);
  const a = list.find(r => r.inputNodeId === chainId);
  if (!a) return null;
  const moving = a.devices.filter(d => Math.ceil(d.column) >= at), lines = linesOf(a);
  a.lines = Math.max(1, Math.round(at / perLine));
  a.devices = a.devices.filter(d => !moving.includes(d));
  if (moving.length) list.splice(list.indexOf(a) + 1, 0, { optimistic: true, inputNodeId: NEW_CHAIN, sectionId: a.sectionId ?? null, lines: lines - a.lines,
    devices: moving.map(d => ({ ...d, column: d.column - at })), input: { ...a.input, route: null }, output: { ...a.output } });
  return list;
}
