<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <PictureFrame stage="transpose">
    <PianoKeyboard :picture="keyboard" />
  </PictureFrame>
</template>

<script setup>
// Transpose: where a played note lands on the keyboard.
import { computed } from 'vue';
import PictureFrame from '../parts/PictureFrame.vue';
import PianoKeyboard from '../parts/PianoKeyboard.vue';
import { keyboardPicture } from '../lib/keyboard.mjs';

const props = defineProps({
  shift: { type: Number, required: true },   // Semitones + 12 x Octave
  live: { type: Object, required: true },    // the last note, from the meters
});

const keyboard = computed(() => keyboardPicture(props.shift, props.live));
</script>
