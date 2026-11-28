<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <PictureFrame stage="velocity">
    <template v-for="g in pic.grid" :key="'g' + g.v">
      <line :x1="g.x" :x2="g.x" :y1="PY" :y2="PY + PH" class="mt-grid-line" />
      <line :x1="PX" :x2="PX + PW" :y1="g.y" :y2="g.y" class="mt-grid-line" />
      <text :x="g.x" :y="PY + PH + 30" text-anchor="middle" class="mt-t mt-t-mute">{{ g.v }}</text>
      <text :x="PX - 12" :y="g.y + 7" text-anchor="end" class="mt-t mt-t-mute">{{ g.v }}</text>
    </template>
    <text :x="PX + 16" :y="PY + 26" class="mt-t mt-t-mute">velocity out against velocity in</text>
    <text v-if="!on" :x="PX + PW - 16" :y="PY + PH - 14" text-anchor="end" class="mt-t mt-t-mute">Off: velocities pass unchanged</text>
    <VelocityCurve :curve="pic.curve" :unity="pic.unity" :dot="pic.dot" :off="!on" />
  </PictureFrame>
</template>

<script setup>
// Velocity: the transfer curve on a 1..127 grid, and the last note on it.
import { computed } from 'vue';
import PictureFrame from '../parts/PictureFrame.vue';
import VelocityCurve from '../parts/VelocityCurve.vue';
import { PX, PY, PW, PH } from '../lib/geometry.mjs';
import { velocityPicture } from '../lib/velocity.mjs';

const props = defineProps({
  settings: { type: Object, required: true },   // drive, compress, low, high
  on: { type: Boolean, required: true },
  live: { type: Object, required: true },       // the last note, from the meters
});

const pic = computed(() => velocityPicture(
  props.settings,
  props.live.seen ? props.live.velIn : 0,
  props.live.seen ? props.live.velOut : 0,
));
</script>

<style scoped>
.midi-toolbox .mt-grid-line {
  stroke: #242424;
  stroke-width: 2;
}
</style>
