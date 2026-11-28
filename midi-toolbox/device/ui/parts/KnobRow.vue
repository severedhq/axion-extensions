<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="mt-knobs">
    <div
      v-for="(k, slot) in knobs"
      :key="k ? k.param : 'empty' + slot"
      class="mt-slot"
      :class="{ empty: !k, disabled: !!k && k.disabled }"
      :style="{ left: (SLOT_X[slot] - SLOT_OFFSET) + 'px' }"
      :data-testid="k ? 'midi-toolbox-knob-' + k.param : 'midi-toolbox-slot-empty-' + slot"
    >
      <template v-if="k">
        <UIKnob
          :parameter="k.param"
          :size="100"
          :indicator-length="16"
          :indicator-offset="4"
          :hit-padding="22"
          :model-value="k.pos"
          :min="0"
          :max="1"
          :disabled="k.disabled"
          @change="e => emit('change', k.param, e.value)"
        />
        <div class="mt-knob-label">{{ k.label }}</div>
        <div class="mt-knob-value" :data-testid="'midi-toolbox-value-' + k.param">{{ k.text }}</div>
      </template>
      <span v-else class="mt-slot-ring" aria-hidden="true" />
    </div>
  </div>
</template>

<script setup>
// The knob row: one slot above each physical encoder, so a knob on screen
// sits over the encoder that turns it. An empty slot shows a dashed ring.
import { SLOT_X, SLOT_OFFSET } from '../lib/geometry.mjs';

defineProps({
  // Five entries, null for an empty slot: param, label, pos (0..1), text, disabled.
  knobs: { type: Array, required: true },
});
// change(param, pos): a knob turned on screen, pos 0..1.
const emit = defineEmits(['change']);
</script>

<style scoped>
/* ── Knob row: knob centres on the encoders at y 536 ───────────────────── */
.midi-toolbox .mt-knobs {
  position: absolute;
  left: 0;
  top: 466px;
  width: 1768px;
  height: 140px;
}

.midi-toolbox .mt-slot {
  position: absolute;
  top: 0;
  width: 300px;
  height: 140px;
}

/* Knob body 100 px at slot x 20-120, y 20-120 (device y 486-586); the arc
   ring is at radius 58 (y 478-594), the 22 px touch pad reaches y 608. */
.midi-toolbox .mt-slot :deep(.knob-container) {
  position: absolute;
  left: 20px;
  top: 20px;
}

.midi-toolbox .mt-slot :deep(.knob-base circle:nth-of-type(1)) {
  fill: #1f1f1f;
  filter: none;
}

.midi-toolbox .mt-slot :deep(.knob-base circle:nth-of-type(2)) {
  stroke: rgba(255, 255, 255, 0.08);
  stroke-width: 1;
}

.midi-toolbox .mt-slot :deep(.arc-active) {
  stroke: var(--sec);
  stroke-width: 8;
}

.midi-toolbox .mt-slot :deep(.arc-inactive) {
  stroke: #303030;
  stroke-width: 8;
}

.midi-toolbox .mt-slot :deep(.knob-indicator) {
  width: 5px;
  border-radius: 3px;
  background: #f1f1f1;
}

.midi-toolbox .mt-knob-label {
  position: absolute;
  left: 150px;
  top: 40px;
  height: 26px;
  font-size: 20px;
  line-height: 26px;
  white-space: nowrap;
  color: #a3a3a3;
}

.midi-toolbox .mt-knob-value {
  position: absolute;
  left: 150px;
  top: 68px;
  height: 34px;
  font-size: 28px;
  line-height: 34px;
  font-weight: 600;
  white-space: nowrap;
  color: #f1f1f1;
}

.midi-toolbox .mt-slot.disabled .mt-knob-label,
.midi-toolbox .mt-slot.disabled .mt-knob-value {
  /* Still readable (4.8:1): the knob says what it is and where it sits. */
  color: #838383;
}

.midi-toolbox .mt-slot-ring {
  position: absolute;
  left: 12px;
  top: 12px;
  width: 116px;
  height: 116px;
  box-sizing: border-box;
  border-radius: 50%;
  border: 3px dashed #242424;
}
</style>
