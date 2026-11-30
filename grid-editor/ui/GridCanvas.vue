<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div ref="root" class="grid-editor" :class="{ 'in-stack': sectionId, dragging }" @contextmenu.prevent>
    <!-- Inside a Stack the top bar is the Stack's: its name, its settings and Close (back one level). -->
    <template v-if="sectionId && editor.active">
      <Teleport to=".topbar-center">
        <div class="grid-stack-title" data-testid="grid-stack-title">
          <span class="grid-stack-name"><span class="grid-stack-kind">Stack</span><span class="grid-stack-sep">|</span><span class="grid-stack-label">{{ currentStackName }}</span></span>
          <button class="grid-stack-settings" aria-label="Stack settings" @click="openStackSettings">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/></svg><span>Settings</span>
          </button>
        </div>
      </Teleport>
      <Teleport to=".topbar-right">
        <button class="close-x topbar-close-button" aria-label="Close Stack" @click="navigate(parentSectionId)">✕</button>
      </Teleport>
    </template>

    <!-- The way out of a Stack, and where a device is dragged to leave it. -->
    <div v-if="sectionId" class="grid-stack-bar">
      <button class="grid-nav" :class="{ 'drop-hover': targetKey === 'nav:' }" data-grid-target="nav" data-section="" @click="navigate(null)">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7M19 12H5"/></svg><span>Main rig</span>
      </button>
      <template v-for="crumb in parentCrumbs" :key="crumb.id">
        <svg class="grid-nav-sep" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
        <button class="grid-nav" :class="{ 'drop-hover': targetKey === `nav:${crumb.id}` }" data-grid-target="nav" :data-section="crumb.id" @click="navigate(crumb.id)">
          <span>{{ crumb.name }}</span>
        </button>
      </template>
    </div>

    <div v-if="editor.loading" class="grid-loading">Loading rig…</div>
    <div v-else ref="viewport" class="grid-viewport" @scroll="onScroll">
      <div ref="stage" class="grid-stage" :style="{ width: `${stageWidth}px`, height: `${stageHeight}px` }">
        <svg class="wires" :width="stageWidth" :height="stageHeight" :viewBox="`0 0 ${stageWidth} ${stageHeight}`" aria-hidden="true">
          <path v-for="(line, i) in lines" :key="`line-${line.key}`" :d="`M${inputX} ${rowY(i)}H${outputX}`" class="signal" :class="{ muted: line.row.muted }" />
          <path v-for="wire in shownWires" :key="wire.id" :d="wire.path" class="route" :class="{ wrap: wire.wrap, preview: wire.preview }" />
          <path v-if="preview?.path" :d="preview.path" class="route preview" />
          <circle v-for="dot in anchorDots" :key="dot.id" :cx="dot.x" :cy="dot.y" r="10" class="anchor" />
        </svg>

        <!-- One line per row of slots (Slots Per Row, twelve by default): a long chain wraps onto as many lines as it needs. -->
        <template v-for="(line, lineIndex) in lines" :key="line.key">
          <button v-if="!line.part" class="endpoint input" :class="{ muted: line.row.muted, blank: line.row.blank, routed: !!line.row.input?.route, 'drop-hover': targetKey === homeKey(line.row, false) || targetKey === joinKey(line.row, false) }"
            :style="position(inputX, rowY(lineIndex))" :aria-label="line.row.blank ? 'New chain input' : line.row.input.label"
            :data-grid-target="homeTarget(line.row, false) ? 'home' : joinTarget(line.row, false) ? 'join' : null" :data-chain="line.row.inputNodeId || ''" data-end="input"
            @click="openEndpoint(line.row, false)" @pointerdown="endpointDown($event, line.row, false)">
            <strong>IN</strong><span v-if="inputLabel(line.row)">{{ inputLabel(line.row) }}</span>
            <RigEditorEndpointStatus v-if="line.row.input && !line.row.optimistic" :endpoint="line.row.input" />
            <small v-if="line.row.input?.level != null">{{ line.row.input.level }}</small>
          </button>
          <!-- Where a chain wraps, its next line starts at a pseudo IN joined to the pseudo OUT above.
               Either carried back onto itself separates the chain there. -->
          <button v-else class="endpoint input wrap" :class="{ muted: line.row.muted, 'drop-hover': targetKey === wrapKey(line.row, line.offset, false) }"
            :style="position(inputX, rowY(lineIndex))" aria-label="Chain continues from the line above"
            :data-grid-target="wrapHome(line.row, line.offset, false) ? 'home' : null" :data-chain="line.row.inputNodeId || ''" data-end="input" :data-wrap="line.offset"
            @pointerdown="wrapDown($event, line.row, line.offset, false)"><strong>IN</strong></button>
          <span v-if="!line.part && (line.row.keyOnly || line.row.muted)" class="chain-state" :style="position(inputX, rowY(lineIndex) + CELL / 2 + 18)">{{ line.row.keyOnly ? 'Key only' : 'Muted' }}</span>

          <template v-for="cell in grid.cellsOf(line)" :key="cell.column">
            <button v-if="cell.device" class="cell device-cell" :class="{ 'drop-hover': targetKey === cellKey(line.row, cell.column) }"
              :style="position(cellX(cell.local), rowY(lineIndex))" data-grid-target="cell" :data-chain="line.row.inputNodeId || ''" :data-column="cell.column" :data-line="lineIndex"
              :data-device="cell.device.instanceId" :data-stack="cell.device.sectionId || ''"
              :aria-label="cell.device.name"
              @pointerdown="pointerDown($event, { id: cell.device.instanceId, name: cell.device.name })"
              @click="choose(line.row, cell.column)">
              <GridBlock :device="cell.device" :editor="editor" :block-style="blockStyle" :selected="selectedId === cell.device.instanceId"
                :paths="editor.sections.find(s => s.id === cell.device.sectionId)?.chains.length || 0" />
            </button>
            <button v-else class="cell empty-cell" :class="{ 'drop-hover': targetKey === cellKey(line.row, cell.column) }" :style="position(cellX(cell.local), rowY(lineIndex))"
              data-grid-target="cell" :data-chain="line.row.inputNodeId || ''" :data-column="cell.column" :data-line="lineIndex"
              :aria-label="`Add device, row ${lineIndex + 1}, column ${cell.local + 1}`" @click="choose(line.row, cell.column)">+</button>
          </template>

          <button v-for="anchor in grid.anchorsOn(line).filter(d => !d.optimistic)" :key="anchor.instanceId" class="routing-anchor"
            :style="position(cellX(anchor.column - line.offset), rowY(lineIndex))" :aria-label="anchor.name" @click="editor.open(anchor.instanceId)" />

          <!-- Gap targets exist only while a device is carried; they are never an extra button. -->
          <div v-for="boundary in grid.perLine + 1" :key="`gap-${boundary}`" class="insert-target" :class="{ enabled: dragging && !source?.endpoint }"
            :style="{ ...position(gapX(boundary - 1), rowY(lineIndex)), width: `${gapWidth}px` }"
            data-grid-target="gap" :data-chain="line.row.inputNodeId || ''" :data-column="line.offset + boundary - 1" :data-line="lineIndex" />

          <button v-if="line.part === line.parts - 1" class="endpoint output" :class="{ muted: line.row.muted, blank: line.row.blank, routed: !!line.row.output?.route, 'drop-hover': targetKey === homeKey(line.row, true) || targetKey === joinKey(line.row, true) }"
            :style="position(outputX, rowY(lineIndex))" :aria-label="line.row.blank ? 'New chain output' : line.row.output.label"
            :data-grid-target="homeTarget(line.row, true) ? 'home' : joinTarget(line.row, true) ? 'join' : null" :data-chain="line.row.inputNodeId || ''" data-end="output"
            @click="openEndpoint(line.row, true)" @pointerdown="endpointDown($event, line.row, true)">
            <strong>OUT</strong><span v-if="outputLabel(line.row)">{{ outputLabel(line.row) }}</span>
            <small v-if="line.row.output?.level != null">{{ line.row.output.level }}</small>
          </button>
          <button v-else class="endpoint output wrap" :class="{ muted: line.row.muted, 'drop-hover': targetKey === wrapKey(line.row, line.offset + grid.perLine, true) }"
            :style="position(outputX, rowY(lineIndex))" aria-label="Chain continues on the line below"
            :data-grid-target="wrapHome(line.row, line.offset + grid.perLine, true) ? 'home' : null" :data-chain="line.row.inputNodeId || ''" data-end="output" :data-wrap="line.offset + grid.perLine"
            @pointerdown="wrapDown($event, line.row, line.offset + grid.perLine, true)"><strong>OUT</strong></button>
        </template>

        <!-- Where a drop lands, drawn above it so the fingertip never covers it. -->
        <div v-if="indicator" class="drop-indicator" :class="indicator.kind" :style="position(indicator.x, indicator.y)">
          <svg v-if="indicator.kind === 'swap'" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>
          <svg v-else width="36" height="36" viewBox="0 0 24 24" fill="currentColor"><path d="M9 3h6v8h5l-8 10-8-10h5z"/></svg>
        </div>
        <div v-if="indicator?.line" class="insert-line" :style="{ ...position(indicator.x, indicator.lineY), height: `${CELL}px` }" />
      </div>
    </div>

    <div v-if="message || editor.error" class="grid-message" role="status">{{ message || editor.error }}</div>

    <Teleport to="body">
      <!-- A carried IN or OUT follows the finger as a ghost until it is over a place it can connect to. -->
      <div v-if="dragging && source?.endpoint && !preview && !endpointGap" class="grid-endpoint-ghost" :style="{ left: `${pointer.x}px`, top: `${pointer.y}px` }">
        <strong>{{ source.output ? 'OUT' : 'IN' }}</strong>
      </div>
      <div v-if="dragging && dragDevice" class="grid-drag-ghost" :style="{ left: `${pointer.x + 18}px`, top: `${pointer.y + 18}px` }">
        <GridBlock :device="dragDevice" :editor="editor" :block-style="blockStyle" />
      </div>
      <div v-if="dragging && (!source?.endpoint || source?.removable)" class="grid-trash" :class="{ active: targetKey === 'trash' }" data-grid-target="trash">
        <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
        <span>{{ source?.endpoint ? 'Remove Chain' : 'Remove Device' }}</span>
      </div>
    </Teleport>
  </div>
</template>
<script setup>
import { computed, ref, reactive, shallowRef, nextTick, watch, watchEffect, onMounted, onBeforeUnmount } from 'vue';
import { RigEditorEndpointStatus, useModuleConfig } from 'axionSDK';
import GridBlock from './GridBlock.vue';
import { PER_LINE, linesFor, rowKey, deviceAt } from './lib/lines.mjs';
import { NEW_CHAIN, gridRows, combinable, pruneLeftovers, plannedMove, plannedRemove, plannedRemoveChain, plannedRoute, plannedUnroute, plannedJoin, plannedSeparate } from './lib/plan.mjs';
import { routeLoops } from './lib/routing.mjs';

// perLine: slots on a line before a chain wraps (the Slots Per Row setting).
const props = defineProps({ editor: { type: Object, required: true }, blockStyle: { type: String, default: 'images' }, perLine: { type: Number, default: PER_LINE } });

// Geometry. Every cell (device, Stack, empty) is one CELL square, so columns line up.
const CELL = 100, ROW = 156, TOP = 116;

const root = ref(null), viewport = ref(null), stage = ref(null), width = ref(1600);
const sectionId = ref(null), selectedId = ref(null), carried = ref(null), dragging = ref(false), message = ref('');
const pointer = reactive({ x: 0, y: 0 }), local = reactive({ x: 0, y: 0 });
const targetKey = ref(''), hover = ref(null), source = ref(null);
// While an edit is on its way the grid shows its result, not the steps the
// unit takes to get there, and then the rig that comes back (the same picture).
const settling = shallowRef(null);
let pending = null, holdTimer = null, hoverTimer = null, hoverKey = '', scrollFrame = null, suppressClick = false, observer;
const scrollPositions = new Map();

const allDevices = computed(() => props.editor.chains.flatMap(c => c.devices));
const dragDevice = computed(() => allDevices.value.find(d => d.instanceId === carried.value?.id));
const stackBlock = id => allDevices.value.find(d => d.sectionId === id);
const sectionName = id => stackBlock(id)?.name || props.editor.sections.find(s => s.id === id)?.name || 'Stack';
const sectionParent = id => props.editor.chains.find(c => c.devices.some(d => d.sectionId === id))?.sectionId ?? null;
const currentStackName = computed(() => sectionName(sectionId.value));
const parentSectionId = computed(() => sectionParent(sectionId.value));
// Stacks between the main rig and this one (a nested Stack's parents).
const parentCrumbs = computed(() => {
  const result = [], seen = new Set();
  let id = parentSectionId.value;
  while (id && !seen.has(id)) { seen.add(id); result.unshift({ id, name: sectionName(id) }); id = sectionParent(id); }
  return result;
});

// Rows keep the rig's chain order, so routing a chain never moves it.
const visibleChains = computed(() => props.editor.chains.filter(c => (c.sectionId ?? null) === sectionId.value));
const inStack = () => !!sectionId.value;
const rows = computed(() => gridRows(visibleChains.value, { inStack: inStack() }));
const shownRows = computed(() => settling.value || rows.value);
const grid = computed(() => linesFor(props.perLine));
const lines = computed(() => grid.value.layoutLines(shownRows.value));
const firstLineOf = chainId => lines.value.findIndex(l => (l.row.inputNodeId || '') === (chainId || ''));
const lastLineOf = chainId => lines.value.findLastIndex(l => (l.row.inputNodeId || '') === (chainId || ''));
// A line's slots plus IN and OUT fill the width exactly: never wider, or a drag
// near either edge would slide the grid sideways.
const step = computed(() => Math.max(CELL + 12, width.value / (grid.value.perLine + 2)));
const gapWidth = computed(() => Math.max(28, step.value - CELL + 16));
const stageWidth = computed(() => (grid.value.perLine + 2) * step.value);
const inputX = computed(() => step.value / 2), outputX = computed(() => stageWidth.value - step.value / 2);
const rowY = index => TOP + index * ROW;
const stageHeight = computed(() => rowY(lines.value.length - 1) + CELL / 2 + 56);
const cellX = column => (column + 1.5) * step.value;
const gapX = boundary => cellX(boundary) - step.value / 2;
const position = (x, y) => ({ left: `${x}px`, top: `${y}px` });
const cellKey = (row, column) => `cell:${row.inputNodeId || ''}:${column}`;
const homeKey = (row, output) => `home:${row.inputNodeId || ''}:${output ? 'output' : 'input'}:`;
const wrapKey = (row, at, output) => `home:${row.inputNodeId || ''}:${output ? 'output' : 'input'}:${at}`;
const joinKey = (row, output) => `join:${row.inputNodeId || ''}:${output ? 'output' : 'input'}`;
const rowIndexOf = chainId => shownRows.value.findIndex(r => (r.inputNodeId || '') === (chainId || ''));

// IN / OUT carry only what fits the circle: the jacks, or nothing when routed.
function inputLabel(row) {
  if (row.blank || sectionId.value || row.input?.route != null) return '';
  // `jacks` names them whether or not the IN is routed, so an un-split draws them at once.
  return String(row.input?.jacks || row.input?.label || '').replace(/^IN\s*/, '');
}
function outputLabel(row) {
  if (sectionId.value || row.output?.route != null) return '';
  if (row.blank) return '1+2';
  return String(row.output?.label === 'OUT' ? (row.output.destination || '1 + 2') : '').replace(/\s/g, '');
}

// A routed endpoint's wire: down (or up) from its Split/Merge to the strip
// beside the endpoint's own row, along it, and into the endpoint. Each route
// running along a strip gets its own offset there (`shift`), so two never
// share a line, and a vertical run from far away passes other rows in the gap
// between two slots.
function routePath(fromX, fromRow, toRow, output, shift = 0) {
  const endX = output ? outputX.value : inputX.value;
  const lane = rowY(toRow) + (fromRow < toRow ? -ROW / 2 : ROW / 2) + shift;
  return `M${fromX} ${rowY(fromRow)}V${lane}H${endX}V${rowY(toRow)}`;
}
// From one line's OUT to another line's IN: a wrap, or a combine being shown.
function joinPath(from, to) {
  const lane = rowY(from) + (to > from ? ROW / 2 : -ROW / 2);
  return `M${outputX.value} ${rowY(from)}V${lane}H${inputX.value}V${rowY(to)}`;
}
// Offsets within a strip, either side of its middle (where wraps run).
const LANE_SHIFTS = [12, -12, 22, -22, 6, -6, 17, -17];
// Every wire for a set of rows: wraps and routes. `carried` lifts away the
// wire of the IN/OUT being dragged; `preview` marks the one being placed.
function wiresFor(rowList, { carried = null, preview = null } = {}) {
  const { perLine, lineOf, layoutLines, anchorsOn } = grid.value;
  const result = [], list = layoutLines(rowList), lanes = new Map();
  const same = (s, row, end) => s && (s.chainId || '') === (row.inputNodeId || '') && s.output === (end === 'output');
  // In a result, the blank row an IN or OUT is routed from is the chain it becomes.
  const placing = (s, row, end) => s && (s.chainId || NEW_CHAIN) === row.inputNodeId && s.output === (end === 'output');
  const where = id => {
    for (let i = 0; i < list.length; i++) {
      const d = list[i].row.devices.find(d => d.instanceId === id);
      if (d && lineOf(d.column) === list[i].part) return { line: i, x: cellX(d.column - list[i].offset) };
    }
    return null;
  };
  list.forEach((line, index) => {
    const row = line.row;
    // A wrap's connector lifts away while one of its pseudo ends is carried.
    if (line.part < line.parts - 1 && !(carried?.wrap && (carried.chainId || '') === (row.inputNodeId || '') && carried.at === line.offset + perLine)) {
      result.push({ id: `${line.key}:wrap`, wrap: true, path: joinPath(index, index + 1) });
    }
    for (const [end, endpoint] of [['input', row.input], ['output', row.output]]) {
      if (!endpoint?.route || (end === 'input' ? line.part !== 0 : line.part !== line.parts - 1)) continue;
      const anchor = where(endpoint.route);
      if (!anchor) continue;
      // Every route takes its place in its strip, drawn or not, so none moves when one lifts away.
      const strip = `${index}:${anchor.line < index ? 'above' : 'below'}`, n = lanes.get(strip) || 0;
      lanes.set(strip, n + 1);
      if (carried && !carried.wrap && same(carried, row, end)) continue;
      result.push({ id: `${rowKey(row)}:${end}`, preview: placing(preview, row, end), path: routePath(anchor.x, anchor.line, index, end === 'output', LANE_SHIFTS[n % LANE_SHIFTS.length]) });
    }
  });
  return { wires: result, dots: list.flatMap((line, index) => anchorsOn(line).map(d => ({ id: d.instanceId, x: cellX(d.column - line.offset), y: rowY(index) }))) };
}
// While a carried IN or OUT is over a slot it can route to, every wire and dot
// is drawn from the result, exactly as it will be once the unit has it.
const routePreview = computed(() => {
  const gap = endpointGap.value, s = source.value;
  return gap ? plannedRoute(rows.value, s.chainId, s.output, hover.value.chain || null, hover.value.column) : null;
});
const drawn = computed(() => routePreview.value
  ? wiresFor(routePreview.value, { preview: source.value })
  : wiresFor(shownRows.value, { carried: dragging.value ? source.value : null }));
const shownWires = computed(() => drawn.value.wires);
const anchorDots = computed(() => drawn.value.dots);

// A carried IN or OUT lands on a slot (empty or not) of any other main chain:
// its Split or Merge goes in the space just before that slot. Never where the
// route would feed a chain's sound back into itself.
// The blank row's slots (chain '') are targets too: it becomes the chain holding them.
function routesTo(s, kind, chain, column) {
  if (!s?.endpoint || s.wrap || sectionId.value || kind !== 'cell' || chain == null || chain === (s.chainId || '')) return false;
  if (rowIndexOf(chain) < 0 || !Number.isFinite(column)) return false;
  return !routeLoops(rows.value, { chainId: s.chainId || null, output: s.output, targetChainId: chain || null, column });
}
// What a drop would do, drawn while the finger moves.
const endpointGap = computed(() => {
  const s = source.value, h = hover.value;
  if (!dragging.value || !routesTo(s, h?.kind, h?.chain, h?.column)) return null;
  const line = lines.value[h.line];
  return line ? { line: h.line, x: gapX(h.column - line.offset) } : null;
});
const preview = computed(() => {
  const s = source.value;
  if (!dragging.value || !s?.endpoint || s.wrap || settling.value) return null;
  const from = s.output ? lastLineOf(s.chainId) : firstLineOf(s.chainId);
  if (from < 0) return null;
  // Over a chain's IN (or OUT), the carried OUT (or IN) shows the two joined.
  if (hover.value?.kind === 'join') {
    const [a, b] = s.output ? [from, firstLineOf(hover.value.chain)] : [lastLineOf(hover.value.chain), from];
    return a < 0 || b < 0 ? null : { path: joinPath(a, b) };
  }
  return null;
});
const indicator = computed(() => {
  const s = source.value, h = hover.value;
  if (!dragging.value || !h) return null;
  // A carried IN or OUT shows its Split/Merge dot and wire instead.
  if (s?.endpoint) return null;
  const line = lines.value[h.line];
  if (!line || !['cell', 'gap'].includes(h.kind)) return null;
  const y = rowY(h.line) - CELL / 2 - 8, local = h.column - line.offset;
  if (h.kind === 'gap') return { kind: 'insert', x: gapX(local), y, line: true, lineY: rowY(h.line) };
  const occupant = deviceAt(line.row, h.column);
  if (occupant?.instanceId === s?.id) return null;
  return { kind: occupant ? 'swap' : 'insert', x: cellX(local), y, line: false };
});
// While a routed endpoint is carried its own circle takes it home: back to its jacks.
function homeTarget(row, output) {
  const s = source.value;
  if (!dragging.value || !s?.endpoint || s.wrap || sectionId.value || !props.editor.unrouteEndpoint) return false;
  if ((s.chainId || '') !== (row.inputNodeId || '') || s.output !== output) return false;
  return (output ? row.output?.route : row.input?.route) != null;
}
// A carried pseudo IN or OUT goes home to itself: the chain separates there.
function wrapHome(row, at, output) {
  const s = source.value;
  return !!(dragging.value && s?.wrap && (s.chainId || '') === (row.inputNodeId || '') && s.at === at && s.output === output);
}
// Combining: a carried OUT onto another main chain's IN, or a carried IN onto
// another chain's OUT. The chain whose IN goes must read its own jacks (not a
// parallel path fed by a Split). The blank row's IN gives a chain an empty line.
function joinTarget(row, output) {
  const s = source.value;
  if (!dragging.value || !s?.endpoint || s.wrap || sectionId.value || !props.editor.joinChains || s.output === output) return false;
  if ((row.inputNodeId || null) === (s.chainId || null) || row.optimistic) return false;
  if (s.output) return !!s.chainId && combinable(row);
  // A carried IN: its own chain goes after this one.
  return !row.blank && combinable(rows.value.find(r => (r.inputNodeId || null) === (s.chainId || null)));
}

function updateSize() {
  const el = viewport.value; if (!el) return;
  const css = getComputedStyle(el);
  width.value = el.clientWidth - parseFloat(css.paddingLeft || '0') - parseFloat(css.paddingRight || '0');
}
function updateLocal() {
  const rect = stage.value?.getBoundingClientRect();
  if (!rect) return;
  local.x = pointer.x - rect.left; local.y = pointer.y - rect.top;
}
function onScroll() { updateSize(); if (dragging.value) updateLocal(); }
function navigate(id) {
  if (carried.value?.id && id && !props.editor.canEnter(carried.value.id, id)) return;
  if (viewport.value) scrollPositions.set(sectionId.value, { top: viewport.value.scrollTop, left: viewport.value.scrollLeft });
  sectionId.value = id || null;
  if (!carried.value) selectedId.value = null;
  clearHover();
  nextTick(() => { const pos = scrollPositions.get(sectionId.value); if (viewport.value) { viewport.value.scrollTop = pos?.top || 0; viewport.value.scrollLeft = pos?.left || 0; } });
}
function openStackSettings() { const block = stackBlock(sectionId.value); if (block) props.editor.open(block.instanceId); }
function openEndpoint(row, output) {
  if (suppressClick || pending || row.blank || row.optimistic) return;
  props.editor.openEndpoint(output ? row.outputNodeId : row.inputNodeId);
}
function endpointDown(event, row, output) {
  if (row.optimistic || (sectionId.value && !row.removable)) return;
  pointerDown(event, { endpoint: true, chainId: row.inputNodeId, sectionId: sectionId.value, output, removable: !!row.removable, routed: (output ? row.output?.route : row.input?.route) != null, name: output ? 'Output' : 'Input' });
}
function wrapDown(event, row, at, output) {
  if (row.optimistic || sectionId.value || !props.editor.separateChain) return;
  pointerDown(event, { endpoint: true, wrap: true, chainId: row.inputNodeId, at, output, name: output ? 'Output' : 'Input' });
}
function choose(row, column) {
  if (suppressClick || props.editor.busy || settling.value) return;
  const device = deviceAt(row, column);
  if (device?.optimistic) return;
  if (device?.sectionId) navigate(device.sectionId);
  else if (device) props.editor.tap(device.instanceId, device.name);
  else props.editor.add({ chainId: row.inputNodeId, sectionId: sectionId.value, column });
}

// ---- The result of an edit, drawn before the unit confirms it (lib/plan.mjs) ----
async function commit(planned, work, failure) {
  settling.value = planned && pruneLeftovers(planned, { inStack: inStack() });
  message.value = '';
  try { return await work(); }
  catch (error) { message.value = error.message || failure; }
  finally { await nextTick(); settling.value = null; }
}

// ---- Pointer gestures ------------------------------------------------------
function pointerDown(event, info) {
  if (props.editor.busy || settling.value || (event.button != null && event.button !== 0)) return;
  props.editor.beginGesture?.();
  pending = { ...info, x: event.clientX, y: event.clientY, pointerId: event.pointerId, touch: event.pointerType === 'touch', scrollTop: viewport.value?.scrollTop ?? 0 };
  pointer.x = event.clientX; pointer.y = event.clientY;
  holdTimer = setTimeout(beginDrag, 260);
}
function beginDrag() {
  if (!pending || dragging.value) return;
  clearTimeout(holdTimer);
  // Capture on the stable outer surface, not the block removed on Stack navigation.
  root.value?.setPointerCapture?.(pending.pointerId);
  source.value = { ...pending };
  dragging.value = true; suppressClick = true;
  carried.value = pending.id ? { id: pending.id, name: pending.name } : null;
  if (pending.id) selectedId.value = pending.id;
  updateLocal();
  if (typeof requestAnimationFrame === 'function') scrollFrame = requestAnimationFrame(autoScroll);
}
function clearHover() { clearTimeout(hoverTimer); hoverTimer = null; hoverKey = ''; }
function hitTest() {
  let element = document.elementsFromPoint?.(pointer.x, pointer.y).find(el => el.hasAttribute?.('data-grid-target'));
  // A carried IN or OUT only sees the slots it can route to (and its home and the delete zone).
  if (element && source.value?.endpoint && element.dataset.gridTarget === 'cell' && !routesTo(source.value, 'cell', element.dataset.chain, Number(element.dataset.column))) element = null;
  if (!element) { targetKey.value = ''; hover.value = null; clearHover(); return null; }
  const data = element.dataset, kind = data.gridTarget;
  targetKey.value = kind === 'trash' ? 'trash'
    : kind === 'nav' ? `nav:${data.section || ''}`
      : kind === 'home' ? `home:${data.chain || ''}:${data.end}:${data.wrap || ''}`
        : kind === 'join' ? `join:${data.chain || ''}:${data.end}`
          : `${kind}:${data.chain || ''}:${data.column || ''}`;
  hover.value = { kind, chain: data.chain || '', end: data.end, column: Number(data.column), line: Number(data.line), section: data.section };
  const enter = kind === 'nav' ? data.section || null : data.stack || undefined;
  const key = enter === undefined ? '' : `section:${enter}`;
  if (key !== hoverKey) {
    clearHover(); hoverKey = key;
    if (key && enter !== sectionId.value && pending?.id && (!enter || props.editor.canEnter(pending.id, enter))) hoverTimer = setTimeout(() => navigate(enter), 650);
  }
  return data;
}
function pointerMove(event) {
  if (!pending || event.pointerId !== pending.pointerId) return;
  pointer.x = event.clientX; pointer.y = event.clientY;
  // A finger that sets off up or down before the hold scrolls the grid, by exactly as far as it
  // moves; one that sets off sideways picks the block up at once, as a mouse does. The grid
  // scrolls itself (blocks are touch-action: none), so the browser never takes a touch over and
  // cancels a drag. A hold picks a block up for any direction.
  if (pending.scrolling) { scrollWith(event); return; }
  const dx = pointer.x - pending.x, dy = pointer.y - pending.y;
  if (!dragging.value && Math.hypot(dx, dy) > 10) {
    if (pending.touch && Math.abs(dy) > Math.abs(dx)) { clearTimeout(holdTimer); pending.scrolling = true; suppressClick = true; scrollWith(event); return; }
    beginDrag();
  }
  if (dragging.value) { event.preventDefault(); updateLocal(); hitTest(); }
}
function scrollWith(event) {
  event.preventDefault();
  if (viewport.value) viewport.value.scrollTop = pending.scrollTop - (pointer.y - pending.y);
}
function autoScroll() {
  if (!dragging.value) return;
  const el = viewport.value;
  if (el && targetKey.value !== 'trash') {
    const r = el.getBoundingClientRect();
    if (pointer.y >= r.top - 30 && pointer.y <= r.bottom + 30) {
      const dy = pointer.y < r.top + 45 ? -9 : pointer.y > r.bottom - 45 ? 9 : 0;
      el.scrollTop += dy;
      if (dy) { updateLocal(); hitTest(); }
    }
  }
  scrollFrame = requestAnimationFrame(autoScroll);
}
async function pointerUp(event) {
  if (!pending || event.pointerId !== pending.pointerId) return;
  const wasDragging = dragging.value, from = pending, target = wasDragging ? hitTest() : null;
  const kind = target?.gridTarget, column = Number(target?.column), carriedDevice = dragDevice.value;
  stopPointer();
  carried.value = null;
  setTimeout(() => { suppressClick = false; }, 0);
  if (!wasDragging || !target) return;
  const editor = props.editor, perLine = grid.value.perLine;
  if (kind === 'trash') {
    if (from.endpoint) {
      if (from.removable) await commit(plannedRemoveChain(rows.value, from.chainId), () => editor.removeChain(from.chainId), 'Could not remove the chain');
    } else {
      await commit(plannedRemove(rows.value, from.id), () => editor.remove(from.id), 'Could not remove the device');
      selectedId.value = null;
    }
  } else if (from.wrap) {
    const planned = kind === 'home' && plannedSeparate(rows.value, from.chainId, from.at, perLine);
    if (planned) await commit(planned, () => editor.separateChain({ chainId: from.chainId, column: from.at, perLine }), 'Could not separate the chain');
  } else if (from.endpoint && kind === 'join') {
    // OUT onto IN: this chain continues into that one. IN onto OUT: that one continues into this one.
    const [first, second] = from.output ? [from.chainId, target.chain || null] : [target.chain, from.chainId || null];
    await commit(plannedJoin(rows.value, first, second, perLine), () => editor.joinChains({ chainId: first, targetChainId: second, perLine }), 'Could not combine the chains');
  } else if (from.endpoint && kind === 'home') {
    if (from.routed) await commit(plannedUnroute(rows.value, from.chainId, from.output), () => editor.unrouteEndpoint({ chainId: from.chainId, output: from.output }), 'Could not reconnect the chain');
  } else if (kind === 'cell' && routesTo(from, kind, target.chain, column)) {
    await commit(plannedRoute(rows.value, from.chainId, from.output, target.chain || null, column), () => editor.routeEndpoint({ chainId: from.chainId, sectionId: from.sectionId, output: from.output, targetChainId: target.chain || null, column }), 'Could not connect the chain');
  } else if (from.id && (kind === 'cell' || kind === 'gap')) {
    const row = rows.value.find(r => (r.inputNodeId || '') === (target.chain || ''));
    if (!row) return;
    const insert = kind === 'gap';
    const planned = plannedMove(rows.value, from.id, row.inputNodeId, column, insert, carriedDevice);
    if (!planned) return;
    selectedId.value = from.id;
    await commit(planned, () => editor.move(from.id, { chainId: row.inputNodeId, sectionId: sectionId.value, column, insert }), 'Could not move the device');
  }
}
function stopPointer() {
  clearTimeout(holdTimer); clearHover();
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(scrollFrame);
  if (pending && root.value?.hasPointerCapture?.(pending.pointerId)) root.value.releasePointerCapture(pending.pointerId);
  pending = null; dragging.value = false; targetKey.value = ''; hover.value = null; source.value = null;
}
function cancelPointer() { stopPointer(); carried.value = null; suppressClick = false; }
function keydown(event) { if (event.key === 'Escape') cancelPointer(); }

// Inside a Stack the shell's rig title steps aside for the Stack's, as a device
// screen's does. Set again after a device screen closed and cleared it.
const { moduleConfig, setConfig } = useModuleConfig?.() || {};
let ownsTopBar = false;
watchEffect(() => {
  if (!setConfig) return;
  const want = !!sectionId.value && !!props.editor.active;
  if (want && !moduleConfig.value?.hideTopBarDefaults) { setConfig({ hideTopBarDefaults: true }); ownsTopBar = true; }
  else if (!want && ownsTopBar) { ownsTopBar = false; if (props.editor.active) setConfig({ hideTopBarDefaults: false }); }
});

// A new Slots Per Row lays the grid out again; a drag under way is dropped.
watch(() => grid.value.perLine, () => cancelPointer());
watch(() => props.editor.rigId, () => { cancelPointer(); sectionId.value = null; selectedId.value = null; scrollPositions.clear(); });
watch(viewport, el => { if (el && observer) { observer.observe(el); updateSize(); } });
watch(() => props.editor.active, active => { if (!active) cancelPointer(); });
watch(() => props.editor.sections, sections => { if (sectionId.value && !sections.some(s => s.id === sectionId.value)) navigate(null); });
onMounted(() => {
  observer = new ResizeObserver(updateSize); if (viewport.value) observer.observe(viewport.value); updateSize();
  window.addEventListener('pointermove', pointerMove, { passive: false }); window.addEventListener('pointerup', pointerUp); window.addEventListener('pointercancel', cancelPointer); window.addEventListener('keydown', keydown);
});
onBeforeUnmount(() => {
  cancelPointer(); observer?.disconnect();
  if (ownsTopBar) setConfig?.({ hideTopBarDefaults: false });
  window.removeEventListener('pointermove', pointerMove); window.removeEventListener('pointerup', pointerUp); window.removeEventListener('pointercancel', cancelPointer); window.removeEventListener('keydown', keydown);
});
</script>
<style scoped>
.grid-editor {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  min-width: 0;
  /* A quiet, modern backdrop: near-black with two faint glows of the accent colour
     from opposite corners. Static, and dim enough that blocks, lines and text keep
     their contrast. */
  background:
    radial-gradient(120% 90% at 0% 0%, color-mix(in srgb, var(--accent-primary, #4895ef) 9%, transparent), transparent 60%),
    radial-gradient(110% 90% at 100% 100%, color-mix(in srgb, var(--accent-primary, #4895ef) 6%, transparent), transparent 55%),
    linear-gradient(160deg, #0d0f14 0%, #0a0a0c 55%, #0b0c10 100%);
  color: #fff;
  overflow: hidden;
  font-family: 'Lexend', 'Segoe UI', sans-serif;
  font-size: 20px;
}
.grid-editor button { font: inherit; color: inherit; cursor: pointer; }
.dragging { user-select: none; -webkit-user-select: none; }

/* Inside a Stack: the way back to the main rig (also a drop target). */
.grid-stack-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 24px 0;
  flex-shrink: 0;
}
.grid-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 8px 20px 8px 14px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid #333;
  border-radius: 8px;
  font-size: 22px;
  white-space: nowrap;
}
.grid-nav.drop-hover { border-color: var(--accent-primary, #4895ef); background: var(--accent-background, rgba(72, 149, 239, 0.08)); }
.grid-nav-sep { color: #888; flex-shrink: 0; }

/* Long chains wrap onto more lines, so the grid only ever scrolls up and down. */
.grid-viewport { overflow-x: hidden; overflow-y: auto; flex: 1; min-height: 0; padding: 0 24px; overscroll-behavior: contain; }
.grid-stage { position: relative; min-height: 100%; }
.grid-loading { padding: 30px; color: #ccc; }
.grid-message {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  padding: 10px 20px;
  background: rgba(20, 20, 20, 0.95);
  border: 1px solid #555;
  border-radius: 8px;
  color: #f5c46b;
  pointer-events: none;
  white-space: nowrap;
}

.wires { position: absolute; inset: 0; pointer-events: none; }
.wires path { fill: none; stroke-width: 3; }
.wires .signal { stroke: rgba(255, 255, 255, 0.45); }
.wires .signal.muted { stroke: rgba(255, 255, 255, 0.18); }
/* Routing wires are chain lines too: one colour. */
.wires .route { stroke: rgba(255, 255, 255, 0.45); stroke-linejoin: round; }
.wires .anchor { fill: #fff; stroke: #0a0a0a; stroke-width: 3; }

.cell, .endpoint, .insert-target, .routing-anchor, .drop-indicator, .insert-line { position: absolute; transform: translate(-50%, -50%); }
/* Touch on a block is the grid's own: a swipe scrolls it (scrollWith), a hold picks it up. */
.cell { width: 100px; height: 100px; padding: 0; touch-action: none; }
.device-cell { border: 0; background: transparent; display: flex; align-items: center; justify-content: center; }
/* An empty slot is never picked up: a swipe that starts on it scrolls natively. */
.grid-editor .empty-cell {
  touch-action: pan-y;
  border: 2px dashed #3a3a3a;
  border-radius: 12px;
  background: rgba(13, 14, 19, 0.94);
  color: #777;
  font-size: 32px !important;
  font-weight: 300;
}
.grid-editor .empty-cell.drop-hover { border: 2px solid var(--accent-primary, #4895ef); color: var(--accent-primary, #4895ef); }
.device-cell.drop-hover :deep(.block) { outline: 3px solid var(--accent-primary, #4895ef); outline-offset: 4px; }

.endpoint {
  width: 84px;
  height: 84px;
  border-radius: 50%;
  border: 2px solid #888;
  background: rgba(40, 40, 40, 0.95);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0;
  line-height: 24px;
  touch-action: none;
  z-index: 2;
}
.endpoint strong { font-size: 20px; font-weight: 600; letter-spacing: 0.5px; }
.endpoint span { font-size: 20px; max-width: 76px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #ccc; }
.endpoint small { position: absolute; top: calc(100% + 4px); font-size: 20px; color: #ccc; white-space: nowrap; }
.endpoint.blank { border-style: dashed; border-color: #555; background: rgba(20, 20, 20, 0.95); }
.endpoint.drop-hover { border: 3px solid var(--accent-primary, #4895ef); }
/* A wrap's pseudo IN / OUT: only where the chain continues, so drawn quieter. */
.endpoint.wrap { border-color: #555; background: rgba(24, 24, 24, 0.95); color: #aaa; }
.endpoint.wrap.drop-hover { border: 3px solid var(--accent-primary, #4895ef); }
.muted { opacity: 0.5; }
.chain-state { position: absolute; transform: translate(-50%, 0); font-size: 20px; color: #f5c46b; white-space: nowrap; }

.routing-anchor { width: 44px; height: 44px; border: 0; border-radius: 50%; background: transparent; z-index: 2; }
.insert-target { pointer-events: none; height: 100px; z-index: 3; }
.insert-target.enabled { pointer-events: auto; }

/* As the flow editor's drop arrow: above the drop point, bobbing, in its blue. */
.drop-indicator {
  z-index: 6;
  color: #4895ef;
  filter: drop-shadow(0 0 8px rgba(72, 149, 239, 1)) drop-shadow(0 0 20px rgba(72, 149, 239, 0.6));
  pointer-events: none;
  transform: translate(-50%, -100%);
  animation: grid-drop-bob 500ms ease-in-out infinite alternate;
}
.drop-indicator.swap { animation: none; }
@keyframes grid-drop-bob {
  from { margin-top: -12px; }
  to { margin-top: 0; }
}
.insert-line {
  width: 4px;
  border-radius: 2px;
  background: #4895ef;
  box-shadow: 0 0 12px rgba(72, 149, 239, 0.9);
  z-index: 5;
  pointer-events: none;
}

.grid-drag-ghost { position: fixed; z-index: 30000; pointer-events: none; opacity: 0.85; }
.grid-endpoint-ghost {
  position: fixed;
  z-index: 30000;
  pointer-events: none;
  transform: translate(-50%, -50%);
  box-sizing: border-box;
  width: 84px;
  height: 84px;
  border-radius: 50%;
  border: 2px solid #888;
  background: rgba(40, 40, 40, 0.95);
  color: #fff;
  opacity: 0.85;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: 'Lexend', 'Segoe UI', sans-serif;
  font-size: 20px;
  font-weight: 600;
  letter-spacing: 0.5px;
}
.grid-trash {
  position: fixed;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 800px;
  height: 128px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: rgb(50, 15, 15);
  border: 2px dashed #b91c1c;
  border-radius: 12px 12px 0 0;
  color: #f87171;
  font-size: 22px;
  font-weight: 500;
  font-family: 'Lexend', 'Segoe UI', sans-serif;
  z-index: 101;
  pointer-events: auto;
  transition: all 0.2s;
  user-select: none;
  -webkit-user-select: none;
  box-sizing: border-box;
}
.grid-trash.active { border-color: #ef4444; background: rgb(80, 20, 20); color: #fca5a5; box-shadow: 0 0 30px rgba(239, 68, 68, 0.5), inset 0 0 20px rgba(239, 68, 68, 0.15); }
button:focus-visible { outline: 2px solid var(--accent-primary, #4895ef); outline-offset: 4px; }
</style>
<style>
/* Teleported into the top bar, so not scoped to the grid. As a device screen's name box. */
.grid-stack-title { display: flex; align-items: center; gap: 16px; height: 100%; min-width: 0; font-family: 'Lexend', 'Segoe UI', sans-serif; color: #fff; }
.grid-stack-name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 588px;
  padding: 10px 18px;
  border: 1px solid #333;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
  font-size: 26px;
  font-weight: 600;
  white-space: nowrap;
}
.grid-stack-kind { color: #ccc; font-weight: 500; }
.grid-stack-sep { color: #666; }
.grid-stack-label { overflow: hidden; text-overflow: ellipsis; }
.grid-stack-settings {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 8px 18px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid #333;
  border-radius: 8px;
  color: #fff;
  font: inherit;
  font-size: 22px;
  cursor: pointer;
  flex-shrink: 0;
}
</style>
