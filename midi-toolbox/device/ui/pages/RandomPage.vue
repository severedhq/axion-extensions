<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="mt-cards" :class="{ disabled }" data-testid="midi-toolbox-display" data-stage="random">
    <RandomSlotCard
      v-for="c in cards"
      :key="c.n"
      :card="c"
      :disabled="disabled"
      @remove="n => emit('remove', n)"
      @step="(n, kind, dir) => emit('step', n, kind, dir)"
    />
  </div>
</template>

<script setup>
// Random: eight fixed slots, two rows of four. An empty slot keeps its
// place, so a slot is always in the same spot.
import { computed } from 'vue';
import RandomSlotCard from '../parts/RandomSlotCard.vue';
import { cardPosition } from '../lib/geometry.mjs';
import { SLOT_COLORS } from '../lib/random.mjs';

const props = defineProps({
  slots: { type: Array, required: true },    // per slot: n, on, focus, applied, rows
  disabled: { type: Boolean, default: false },
});
const emit = defineEmits(['remove', 'step']);

const cards = computed(() => props.slots.map((s, i) => ({ ...s, ...cardPosition(i), color: SLOT_COLORS[i] })));
</script>

<style scoped>
/* ── Random: cards x 16-1288, y 142-606 ────────────────────────────────── */
.midi-toolbox .mt-cards {
  position: absolute;
  left: 16px;
  top: 142px;
  width: 1274px;
  height: 464px;
}

/* Random off: the cards are drawn faint. A parent's scoped style reaches the
   root element of a child component, here each card. */
.midi-toolbox .mt-cards.disabled .mt-card {
  opacity: 0.45;
}
</style>
