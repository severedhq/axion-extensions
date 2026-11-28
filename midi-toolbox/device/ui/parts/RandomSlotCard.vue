<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div
    class="mt-card"
    :class="{ empty: !card.on, focus: card.focus, applied: card.applied }"
    :style="{ left: card.left + 'px', top: card.top + 'px', '--slot': card.color }"
    :data-testid="'midi-toolbox-random-slot-' + card.n"
    :data-on="card.on ? 'true' : 'false'"
    :data-applied="card.applied ? 'true' : 'false'"
  >
    <template v-if="card.on">
      <span class="mt-card-top" />
      <span class="mt-card-swatch" />
      <span class="mt-card-name">Slot {{ card.n }}</span>
      <button
        type="button"
        class="mt-btn mt-card-remove"
        :disabled="disabled"
        :data-testid="'midi-toolbox-random-remove-' + card.n"
        @click="emit('remove', card.n)"
      >Remove</button>
      <div v-for="row in card.rows" :key="row.kind" class="mt-step-row" :class="row.kind">
        <button
          type="button"
          class="mt-btn mt-step"
          :disabled="disabled || !row.canDown"
          :aria-label="row.label + ' down'"
          :data-testid="`midi-toolbox-random-${card.n}-${row.kind}-down`"
          @click="emit('step', card.n, row.kind, -1)"
        >{{ MINUS }}</button>
        <span class="mt-step-label">{{ row.label }}</span>
        <span class="mt-step-value" :data-testid="`midi-toolbox-random-${card.n}-${row.kind}`">{{ row.text }}</span>
        <button
          type="button"
          class="mt-btn mt-step up"
          :disabled="disabled || !row.canUp"
          :aria-label="row.label + ' up'"
          :data-testid="`midi-toolbox-random-${card.n}-${row.kind}-up`"
          @click="emit('step', card.n, row.kind, 1)"
        >+</button>
      </div>
    </template>
    <template v-else>
      <span class="mt-card-empty-name">Slot {{ card.n }}</span>
      <span class="mt-card-empty-text">Empty</span>
    </template>
  </div>
</template>

<script setup>
// One random slot's card: its shift and chance with steppers and a Remove
// button, or an empty place when the slot is not in the list.
import { MINUS } from '../lib/notes.mjs';

defineProps({
  // n, on, focus (has the encoders), applied (the last note rolled it),
  // left, top, color, and rows: Shift and Chance with text, canDown, canUp.
  card: { type: Object, required: true },
  disabled: { type: Boolean, default: false },
});
// remove(n); step(n, 'shift' | 'chance', -1 | 1)
const emit = defineEmits(['remove', 'step']);
</script>

<style scoped>
.midi-toolbox .mt-card {
  position: absolute;
  width: 306px;
  height: 224px;
  border-radius: 10px;
  overflow: hidden;
  background: #1a1a1a;
  box-shadow: inset 0 0 0 2px #303030;
}

.midi-toolbox .mt-card.applied {
  box-shadow: inset 0 0 0 4px var(--slot);
}

.midi-toolbox .mt-card.empty {
  background: transparent;
  box-shadow: none;
  border: 3px dashed #2a2a2a;
  box-sizing: border-box;
}

.midi-toolbox .mt-card-top {
  position: absolute;
  left: 0;
  top: 0;
  width: 306px;
  height: 5px;
  background: var(--sec);
  opacity: 0;
}

.midi-toolbox .mt-card.focus .mt-card-top {
  opacity: 1;
}

.midi-toolbox .mt-card-swatch {
  position: absolute;
  left: 16px;
  top: 22px;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  background: var(--slot);
}

.midi-toolbox .mt-card-name {
  position: absolute;
  left: 46px;
  top: 17px;
  height: 30px;
  font-size: 24px;
  line-height: 30px;
  font-weight: 600;
  white-space: nowrap;
}

.midi-toolbox .mt-card-remove {
  position: absolute;
  left: 176px;
  top: 8px;
  width: 118px;
  height: 52px;
  font-size: 20px;
  line-height: 52px;
}

.midi-toolbox .mt-step-row {
  position: absolute;
  left: 0;
  width: 306px;
  height: 72px;
}

.midi-toolbox .mt-step-row.shift {
  top: 68px;
}

.midi-toolbox .mt-step-row.chance {
  top: 146px;
}

.midi-toolbox .mt-step {
  position: absolute;
  left: 12px;
  top: 0;
  width: 72px;
  height: 72px;
  font-size: 36px;
  line-height: 72px;
  font-weight: 600;
}

.midi-toolbox .mt-step.up {
  left: 222px;
}

.midi-toolbox .mt-step-label {
  position: absolute;
  left: 84px;
  top: 4px;
  width: 138px;
  height: 24px;
  text-align: center;
  font-size: 20px;
  line-height: 24px;
  color: #a3a3a3;
}

.midi-toolbox .mt-step-value {
  position: absolute;
  left: 84px;
  top: 30px;
  width: 138px;
  height: 36px;
  text-align: center;
  font-size: 30px;
  line-height: 36px;
  font-weight: 600;
  white-space: nowrap;
}

.midi-toolbox .mt-card-empty-name {
  position: absolute;
  left: 0;
  top: 70px;
  width: 300px;
  text-align: center;
  font-size: 22px;
  line-height: 28px;
  color: #838383;
}

.midi-toolbox .mt-card-empty-text {
  position: absolute;
  left: 0;
  top: 102px;
  width: 300px;
  text-align: center;
  font-size: 20px;
  line-height: 24px;
  color: #676767;
}
</style>
