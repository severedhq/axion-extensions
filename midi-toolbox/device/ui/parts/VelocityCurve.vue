<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <path :d="unity" class="mt-unity" />
  <path :d="curve" class="mt-live" :class="{ off }" data-testid="midi-toolbox-velocity-curve" />
  <template v-if="dot">
    <circle :cx="dot.x" :cy="dot.y" r="11" class="mt-dot" data-testid="midi-toolbox-velocity-dot" />
    <text :x="dot.lx" :y="dot.ly" :text-anchor="dot.anchor" class="mt-t">{{ dot.label }}</text>
  </template>
</template>

<script setup>
// A velocity transfer curve drawn into an SVG picture: the unity line, the
// curve (faint while the tool is off) and a dot for the last note. The paths
// come from velocityPicture() in lib/velocity.mjs.
defineProps({
  curve: { type: String, required: true },   // SVG path of the curve
  unity: { type: String, required: true },   // SVG path of out = in
  dot: { type: Object, default: null },      // x, y, label, lx, ly, anchor; null: no note yet
  off: { type: Boolean, default: false },
});
</script>

<style scoped>
.midi-toolbox .mt-unity {
  fill: none;
  stroke: #676767;
  stroke-width: 2.5;
  stroke-dasharray: 8 8;
}

.midi-toolbox .mt-live {
  fill: none;
  stroke: var(--sec);
  stroke-width: 4;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.midi-toolbox .mt-live.off {
  stroke-opacity: 0.4;
}

.midi-toolbox .mt-dot {
  fill: var(--sec);
  stroke: #080808;
  stroke-width: 4;
}
</style>
