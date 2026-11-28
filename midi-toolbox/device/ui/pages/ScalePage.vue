<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <ScaleGrid
    :map="map"
    :input-pc="inputPc"
    :disabled="disabled"
    @touch-column="col => emit('touchColumn', col)"
    @set-cell="(col, row) => emit('setCell', col, row)"
  />
  <div class="mt-scales" role="group" aria-label="Scales">
    <button
      v-for="sc in SCALES"
      :key="sc.id"
      type="button"
      class="mt-btn mt-choice"
      :class="{ selected: selected === sc.id }"
      :disabled="disabled"
      :aria-pressed="selected === sc.id ? 'true' : 'false'"
      :data-testid="'midi-toolbox-scale-' + sc.id"
      @click="emit('apply', sc.id)"
    >{{ sc.name }}</button>
  </div>
</template>

<script setup>
// Scale: the 12 x 12 grid and the quick choices beside it.
import ScaleGrid from '../parts/ScaleGrid.vue';
import { SCALES } from '../lib/scale.mjs';

defineProps({
  map: { type: Array, required: true },        // the twelve scale_* values
  inputPc: { type: Number, default: -1 },      // the last note's column, -1 for none
  selected: { type: String, default: null },   // the scale the map is, if any
  disabled: { type: Boolean, default: false },
});
const emit = defineEmits(['apply', 'touchColumn', 'setCell']);
</script>

<style scoped>
.midi-toolbox .mt-scales {
  position: absolute;
  left: 852px;
  top: 146px;
  width: 438px;
  height: 460px;
  display: grid;
  grid-template-columns: repeat(3, 140px);
  grid-auto-rows: 84px;
  column-gap: 9px;
  row-gap: 10px;
}
</style>
