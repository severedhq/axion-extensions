<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="mt-share" :class="{ disabled }" data-testid="midi-toolbox-random-share">
    <span class="mt-share-label">Share of notes</span>
    <span class="mt-share-track">
      <span
        v-for="seg in segments"
        :key="seg.key"
        class="mt-share-seg"
        :class="{ lit: seg.lit, rest: seg.rest }"
        :style="{ left: seg.left + 'px', width: seg.width + 'px', background: seg.color }"
        :data-testid="'midi-toolbox-share-' + seg.key"
        :data-share="String(seg.share)"
        :data-lit="seg.lit ? 'true' : 'false'"
      >{{ seg.width >= 30 && !seg.rest ? seg.key : '' }}</span>
    </span>
    <span class="mt-share-rest" data-testid="midi-toolbox-random-unchanged">Unchanged {{ plain(shares.unchanged) }} %</span>
    <span v-if="shares.scaled" class="mt-share-note">Chances add up to {{ shares.total }} %: each is scaled to fit</span>
  </div>
</template>

<script setup>
// Random's share bar: each slot's share of the notes, then what is left
// unchanged. The segments come from shareSegments() in lib/random.mjs.
import { plain } from '../lib/notes.mjs';

defineProps({
  segments: { type: Array, required: true },   // key, left, width, share, color, lit, rest
  shares: { type: Object, required: true },     // randomShares(): total, scaled, unchanged
  disabled: { type: Boolean, default: false },
});
</script>

<style scoped>
/* Random's share bar: y 378-512 on the screen. */
.midi-toolbox .mt-share {
  position: absolute;
  left: 0;
  top: 236px;
  width: 446px;
  height: 160px;
  opacity: var(--mt-bypassed-opacity, 1);
}

.midi-toolbox .mt-share.disabled {
  opacity: 0.45;
}

.midi-toolbox .mt-share-label {
  position: absolute;
  left: 0;
  top: 0;
  font-size: 20px;
  line-height: 24px;
  color: #a3a3a3;
}

.midi-toolbox .mt-share-track {
  position: absolute;
  left: 0;
  top: 32px;
  width: 446px;
  height: 40px;
  border-radius: 6px;
  overflow: hidden;
  background: #080808;
}

.midi-toolbox .mt-share-seg {
  position: absolute;
  top: 0;
  height: 40px;
  box-sizing: border-box;
  box-shadow: inset -2px 0 0 #121212;
  text-align: center;
  font-size: 20px;
  line-height: 40px;
  font-weight: 700;
  color: #080808;
}

.midi-toolbox .mt-share-seg.lit {
  box-shadow: inset 0 0 0 4px #ffffff;
}

.midi-toolbox .mt-share-rest {
  position: absolute;
  left: 0;
  top: 84px;
  font-size: 22px;
  line-height: 28px;
  font-weight: 500;
  white-space: nowrap;
  color: #f1f1f1;
}

.midi-toolbox .mt-share-note {
  position: absolute;
  left: 0;
  top: 118px;
  font-size: 20px;
  line-height: 24px;
  white-space: nowrap;
  color: #a3a3a3;
}
</style>
