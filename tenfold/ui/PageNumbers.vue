<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="page-numbers" :class="{ fixed }" role="group" :aria-label="label">
    <button
      v-for="b in buttons"
      :key="b.page"
      type="button"
      class="page-number"
      :class="{ current: b.page === current }"
      :data-page="b.label"
      :aria-pressed="b.page === current ? 'true' : 'false'"
      :aria-label="`Page ${b.label}`"
      :disabled="disabled"
      @click="$emit('select', b.page)"
    >{{ b.label }}</button>
  </div>
</template>

<script setup>
// One numbered button per page, the current one lit. `fixed` gives the row the width of ten
// buttons, so a page added or removed never moves what sits beside the row (the Stomp view's + and -).
import { computed } from 'vue';
import { pageButtons } from './lib/paging.mjs';

const props = defineProps({
  count: { type: Number, required: true },
  current: { type: Number, required: true },
  disabled: { type: Boolean, default: false },
  fixed: { type: Boolean, default: false },
  label: { type: String, default: 'Stomp pages' },
});
defineEmits(['select']);

const buttons = computed(() => pageButtons(props.count));
</script>

<style scoped>
.page-numbers {
  --page-button: 64px;
  --page-gap: 12px;
  display: flex;
  gap: var(--page-gap);
  justify-content: center;
}

/* Room for ten, filled from the left: adding a page draws its button in space already kept. */
.page-numbers.fixed {
  justify-content: flex-start;
  width: calc(var(--page-button) * 10 + var(--page-gap) * 9);
}

.page-number {
  flex: none;
  width: var(--page-button);
  height: var(--page-button);
  border-radius: 14px;
  border: 2px solid #3f3f46;
  background: rgba(39, 39, 42, 0.8);
  color: #d4d4d8;
  font-size: 26px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.page-number:active:not(:disabled) {
  transform: scale(0.97);
}

/* The page in effect: the unit's accent button (a darkened accent gradient, white text). */
.page-number.current {
  background: linear-gradient(90deg,
    color-mix(in srgb, var(--accent-primary) 52%, #000),
    color-mix(in srgb, var(--accent-primary) 38%, #000));
  border-color: color-mix(in srgb, var(--accent-primary) 70%, #000);
  color: #fff;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
}

.page-number:disabled {
  opacity: 0.4;
  cursor: default;
}
</style>
