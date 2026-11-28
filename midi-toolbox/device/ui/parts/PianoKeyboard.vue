<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <template v-for="(it, k) in picture.legend" :key="'l' + k">
    <circle v-if="it.dot" :cx="it.x + 12" :cy="it.y - 5" r="10" class="mt-played-dot" />
    <rect v-else :x="it.x" :y="it.y - 17" width="24" height="24" rx="4" :class="it.cls" />
    <text :x="it.x + 34" :y="it.y" class="mt-t">{{ it.label }}</text>
  </template>
  <rect
    v-for="key in picture.white"
    :key="'w' + key.pitch"
    :x="key.x" :y="KB_Y" :width="key.w" :height="KB_WHITE_H" rx="3"
    class="mt-key white"
    :class="key.cls"
    :data-testid="'midi-toolbox-key-' + key.pitch"
    :data-role="key.role"
  />
  <rect
    v-for="key in picture.black"
    :key="'b' + key.pitch"
    :x="key.x" :y="KB_Y" :width="key.w" :height="KB_BLACK_H" rx="2"
    class="mt-key black"
    :class="key.cls"
    :data-testid="'midi-toolbox-key-' + key.pitch"
    :data-role="key.role"
  />
  <text v-for="c in picture.cLabels" :key="'c' + c.pitch" :x="c.x" :y="KB_Y + KB_WHITE_H + 30" text-anchor="middle" class="mt-t mt-t-mute">{{ c.label }}</text>
  <circle :cx="picture.dot.x" :cy="picture.dot.y" r="10" class="mt-played-dot" data-testid="midi-toolbox-played-dot" />
  <path v-if="picture.arc" :d="picture.arc" class="mt-arc" data-testid="midi-toolbox-shift-arc" />
  <path v-if="picture.head" :d="picture.head" class="mt-arc-head" />
</template>

<script setup>
// A keyboard drawn into an SVG picture: its legend, the keys (each with the
// roles the picture gives it), the C labels, a dot on the played key and an
// arc to where it lands. The picture comes from keyboardPicture() in
// lib/keyboard.mjs.
import { KB_Y, KB_WHITE_H, KB_BLACK_H } from '../lib/keyboard.mjs';

defineProps({
  picture: { type: Object, required: true },
});
</script>

<style scoped>
/* Keyboard keys: played = the dot, after Transpose = stage colour, sent
   (after Random / Scale moved it on) = white in a stage-colour frame. */
.midi-toolbox .mt-key.white {
  fill: #d6d6d6;
}

.midi-toolbox .mt-key.black {
  fill: #1f1f1f;
  stroke: #080808;
  stroke-width: 2;
}

.midi-toolbox .mt-key.outside {
  fill-opacity: 0.25;
}

.midi-toolbox .mt-key.target {
  fill: var(--sec);
}

.midi-toolbox .mt-key.sent {
  fill: #ffffff;
  stroke: var(--sec);
  stroke-width: 4;
}

.midi-toolbox .mt-played-dot {
  fill: #ff7a4d;
  stroke: #080808;
  stroke-width: 3;
}

.midi-toolbox .mt-key-target {
  fill: var(--sec);
}

.midi-toolbox .mt-key-outside {
  fill: #303030;
}

.midi-toolbox .mt-key-sent {
  fill: #ffffff;
  stroke: var(--sec);
  stroke-width: 4;
}

.midi-toolbox .mt-arc,
.midi-toolbox .mt-arc-head {
  fill: none;
  stroke: var(--sec);
  stroke-width: 4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
