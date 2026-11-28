<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="mt-gridwrap" :class="{ disabled }" data-testid="midi-toolbox-display" data-stage="scale">
    <span
      v-for="row in IDENTITY"
      :key="'y' + row"
      class="mt-ylabel"
      :class="{ hot: hot.row === row }"
      :style="{ top: (GRID.top - 142 + (11 - row) * GRID.rowH) + 'px' }"
      :data-testid="'midi-toolbox-grid-row-' + row"
    >{{ NOTE_NAMES[row] }}</span>
    <div
      class="mt-grid"
      :class="{ dragging: !!drag }"
      data-testid="midi-toolbox-grid"
      @pointerdown="onGridDown"
      @pointermove="onGridMove"
      @pointerup="onGridUp"
      @pointercancel="onGridUp"
      @lostpointercapture="onGridUp"
    >
      <template v-for="row in IDENTITY" :key="'r' + row">
        <span
          v-for="col in IDENTITY"
          :key="col"
          class="mt-cell"
          :class="cellClass(col, row)"
          :style="{ left: col * GRID.colW + 'px', top: (11 - row) * GRID.rowH + 'px' }"
          :data-testid="`midi-toolbox-grid-cell-${col}-${row}`"
          :data-lit="map[col] === row ? 'true' : 'false'"
        >{{ map[col] === row ? NOTE_NAMES[row] : '' }}</span>
      </template>
    </div>
    <span
      v-for="col in IDENTITY"
      :key="'x' + col"
      class="mt-xlabel"
      :class="{ hot: hot.col === col }"
      :style="{ left: (GRID.left - 16 + col * GRID.colW) + 'px' }"
      :data-testid="'midi-toolbox-grid-col-' + col"
    >{{ NOTE_NAMES[col] }}</span>
  </div>
</template>

<script setup>
// The 12 x 12 scale grid: column = note played (C left), row = note heard
// (C bottom); one cell lit per column. A touch on a column sets the note it
// sounds as.
import { computed, ref } from 'vue';
import { GRID } from '../lib/geometry.mjs';
import { BLACK, IDENTITY, NOTE_NAMES } from '../lib/notes.mjs';
import { cellFromPoint } from '../lib/scale.mjs';

const props = defineProps({
  map: { type: Array, required: true },        // per column, the row it sounds as
  inputPc: { type: Number, default: -1 },      // the last note's column, -1 for none
  disabled: { type: Boolean, default: false },
});
// touchColumn(col): a finger came down on a column. setCell(col, row): that
// column should now sound as `row`.
const emit = defineEmits(['touchColumn', 'setCell']);

// A touch picks its column and keeps it until the finger lifts: moving up
// and down then sets that column's row, whatever the finger drifts across.
const drag = ref(null);
function onGridDown(e) {
  if (props.disabled || drag.value) return;
  const rect = e.currentTarget?.getBoundingClientRect?.();
  if (!rect || !(rect.width > 0) || !(rect.height > 0)) return;
  const { col, row } = cellFromPoint(e.clientX, e.clientY, rect);
  try {
    e.currentTarget.setPointerCapture?.(e.pointerId);
  } catch {
    // A finished pointer cannot be captured; the drag still works inside the grid.
  }
  drag.value = { id: e.pointerId, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, col, row };
  emit('touchColumn', col);
  emit('setCell', col, row);
}

function onGridMove(e) {
  const d = drag.value;
  if (!d || e.pointerId !== d.id || props.disabled) return;
  const { row } = cellFromPoint(e.clientX, e.clientY, d.rect);
  if (row === d.row) return;
  drag.value = { ...d, row };
  emit('setCell', d.col, row);
}

function onGridUp(e) {
  if (drag.value && (e?.pointerId === undefined || e.pointerId === drag.value.id)) drag.value = null;
}

// The column and row lit at the grid's edges: the dragged cell while a finger
// is down, else the last note's column and the row it was mapped to.
const hot = computed(() => {
  if (drag.value) return { col: drag.value.col, row: drag.value.row };
  const col = props.inputPc;
  return col >= 0 ? { col, row: props.map[col] } : { col: -1, row: -1 };
});

function cellClass(col, row) {
  const lit = props.map[col] === row;
  return {
    lit,
    diag: !lit && col === row,
    bcol: BLACK.has(col),
    played: col === props.inputPc,
    playedlit: lit && col === props.inputPc,
    under: !!drag.value && drag.value.col === col && drag.value.row === row,
  };
}
</script>

<style scoped>
/* ── Scale: grid x 16-834 (labels + 12 x 64), y 146-606; buttons x 852-1290 */
.midi-toolbox .mt-gridwrap {
  position: absolute;
  left: 16px;
  top: 142px;
  width: 820px;
  height: 464px;
  opacity: var(--mt-bypassed-opacity, 1);
}

.midi-toolbox .mt-grid {
  position: absolute;
  left: 50px;
  top: 4px;
  width: 768px;
  height: 432px;
  touch-action: none;
  cursor: pointer;
}

.midi-toolbox .mt-gridwrap.disabled .mt-grid {
  opacity: 0.4;
  cursor: default;
}

.midi-toolbox .mt-cell {
  position: absolute;
  width: 64px;
  height: 36px;
  box-sizing: border-box;
  background: #1c1c1c;
  box-shadow: inset 0 0 0 1px #0d0d0d;
  text-align: center;
  font-size: 20px;
  line-height: 36px;
  font-weight: 700;
  color: #080808;
  pointer-events: none;
}

.midi-toolbox .mt-cell.bcol {
  background: #151515;
}

.midi-toolbox .mt-cell.diag {
  background: #2a2a2a;
}

.midi-toolbox .mt-cell.played {
  background: #262626;
}

.midi-toolbox .mt-cell.lit {
  background: var(--sec);
}

.midi-toolbox .mt-cell.playedlit {
  box-shadow: inset 0 0 0 4px #f1f1f1;
}

/* The cell under the finger: a thick white frame, so it shows round a fingertip. */
.midi-toolbox .mt-cell.under {
  background: #ffffff;
  box-shadow: inset 0 0 0 4px var(--sec);
}

.midi-toolbox .mt-ylabel {
  position: absolute;
  left: 0;
  width: 42px;
  height: 36px;
  text-align: right;
  font-size: 20px;
  line-height: 36px;
  color: #a3a3a3;
}

.midi-toolbox .mt-xlabel {
  position: absolute;
  top: 440px;
  width: 64px;
  height: 24px;
  text-align: center;
  font-size: 20px;
  line-height: 24px;
  color: #a3a3a3;
}

.midi-toolbox .mt-ylabel.hot,
.midi-toolbox .mt-xlabel.hot {
  color: #ffffff;
  font-weight: 700;
}
</style>
