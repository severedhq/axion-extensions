<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="mt-display" data-testid="midi-toolbox-display" :data-stage="stage">
    <svg class="mt-svg" :width="PIC_W" :height="PIC_H" :viewBox="`0 0 ${PIC_W} ${PIC_H}`" aria-hidden="true">
      <slot />
    </svg>
  </div>
</template>

<script setup>
// The dark display a page draws its picture in: an SVG at the display's real
// pixel size, so the picture's numbers are screen pixels.
import { PIC_W, PIC_H } from '../lib/geometry.mjs';

defineProps({
  stage: { type: String, required: true },   // the page shown, for data-stage
});
</script>

<style scoped>
/* ── Display: x 16-1290, y 142-452 ─────────────────────────────────────── */
.midi-toolbox .mt-display {
  position: absolute;
  left: 16px;
  top: 142px;
  width: 1274px;
  height: 310px;
  border-radius: 10px;
  background: #080808;
  box-shadow: inset 0 0 0 1px #2c2c2c;
  opacity: var(--mt-bypassed-opacity, 1);
}

.midi-toolbox .mt-svg {
  display: block;
  overflow: hidden;
}

/* Text drawn in the picture, by the page or a part inside it (hence :deep).
   A dark halo painted under each glyph keeps labels readable where they cross
   a curve or grid line (SVG's counterpart of the stacked text-shadow). */
.midi-toolbox .mt-svg :deep(.mt-t) {
  font-size: 20px;
  fill: #f1f1f1;
  stroke: #080808;
  stroke-width: 6px;
  stroke-linejoin: round;
  paint-order: stroke;
}

.midi-toolbox .mt-svg :deep(.mt-t-mute) {
  fill: #a3a3a3;
}
</style>
