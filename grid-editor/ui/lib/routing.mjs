// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Feedback: a route the grid offers must never let a chain's sound come back
// into itself. Built from the rows the grid draws, so it can answer while a
// finger hovers, before the Split or Merge exists.

import { SPLIT, MERGE } from './plan.mjs';

const WOULD_BE = '__grid-would-be-anchor';

// Every chain as its signal runs: IN, then its devices and Splits/Merges in
// column order, then OUT. A Split feeds the INs routed from it; an OUT routed
// to a Merge feeds that Merge.
function signalEdges(rows) {
  const edges = new Map();
  const add = (from, to) => { if (!edges.has(from)) edges.set(from, []); edges.get(from).push(to); };
  for (const row of rows) {
    if (row.blank) continue;
    const path = [`${row.inputNodeId}:in`, ...[...row.devices].sort((a, b) => a.column - b.column).map(d => d.instanceId), `${row.inputNodeId}:out`];
    for (let i = 1; i < path.length; i++) add(path[i - 1], path[i]);
    if (row.input?.route) add(row.input.route, `${row.inputNodeId}:in`);
    if (row.output?.route) add(`${row.inputNodeId}:out`, row.output.route);
  }
  return edges;
}

function hasLoop(edges) {
  const state = new Map(); // 1: on the current path, 2: done
  const visit = node => {
    if (state.get(node) === 1) return true;
    if (state.get(node) === 2) return false;
    state.set(node, 1);
    for (const next of edges.get(node) || []) if (visit(next)) return true;
    state.set(node, 2);
    return false;
  };
  return [...edges.keys()].some(visit);
}

// Whether routing chain `chainId`'s IN (or OUT, `output`) through a Split (or
// Merge) just before `column` of chain `targetChainId` would feed a chain back
// into itself. The endpoint's current route, if any, is replaced. A chain made
// from the blank row (chainId null) is new and feeds nothing yet.
export function routeLoops(rows, { chainId, output, targetChainId, column }) {
  // A chain made from the blank row, either end, is new: nothing feeds it or comes from it yet.
  if (!chainId || !targetChainId) return false;
  if (chainId === targetChainId) return true;
  const kind = output ? MERGE : SPLIT;
  const end = output ? 'output' : 'input';
  const changed = rows.map(row => {
    let next = row;
    if (row.inputNodeId === targetChainId) {
      const existing = row.devices.find(d => d.anchor && d.deviceId === kind && d.column === column - .5);
      next = existing ? row : { ...row, devices: [...row.devices, { instanceId: WOULD_BE, deviceId: kind, anchor: true, column: column - .5 }] };
    }
    if (row.inputNodeId === chainId) {
      const target = rows.find(r => r.inputNodeId === targetChainId);
      const existing = target?.devices.find(d => d.anchor && d.deviceId === kind && d.column === column - .5);
      next = { ...next, [end]: { ...row[end], route: existing ? existing.instanceId : WOULD_BE } };
    }
    return next;
  });
  return hasLoop(signalEdges(changed));
}
