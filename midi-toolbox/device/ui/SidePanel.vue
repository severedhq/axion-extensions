<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="mt-side" :class="{ tall: !stage.knobs.length }">
    <!-- What the tool does, its switch, its readouts. -->
    <div class="mt-title">{{ stage.title }}</div>
    <div class="mt-caption">{{ stage.caption[0] }}</div>
    <div class="mt-caption mt-caption-2">{{ stage.caption[1] }}</div>

    <div v-if="stage.switch" class="mt-switches">
      <button
        type="button"
        role="switch"
        class="mt-sw"
        :class="{ lit: switchOn }"
        :aria-checked="switchOn ? 'true' : 'false'"
        :aria-label="stage.name"
        :data-testid="'midi-toolbox-switch-' + stage.switch"
        @click="emit('toggle', stage.switch)"
      >
        <span class="mt-sw-label">{{ stage.name }}</span>
        <span class="mt-sw-state">{{ switchOn ? 'On' : 'Off' }}</span>
      </button>
      <button
        v-if="stage.id === 'random'"
        type="button"
        class="mt-sw mt-add"
        :disabled="!canAdd"
        data-testid="midi-toolbox-random-add"
        @click="emit('add')"
      >
        <span class="mt-sw-state">+ Add shift</span>
        <span class="mt-sw-label">{{ freeSlots }} of 8 free</span>
      </button>
      <div v-else-if="stage.id === 'scale'" class="mt-now">
        <span class="mt-now-label">Now</span>
        <span class="mt-now-value" data-testid="midi-toolbox-scale-name">{{ scaleName }}</span>
      </div>
    </div>

    <!-- Random: each slot's share of the notes, then what is left unchanged. -->
    <ShareBar v-if="stage.id === 'random'" :segments="shareBar" :shares="shares" :disabled="!randomOn" />

    <!-- Scale: the root a scale button builds on. -->
    <div v-else-if="stage.id === 'scale'" class="mt-roots" role="group" aria-label="Root">
      <span class="mt-roots-label">Root</span>
      <button
        v-for="(name, pc) in NOTE_NAMES"
        :key="name"
        type="button"
        class="mt-btn mt-choice mt-root"
        :class="{ selected: shownRoot === pc }"
        :disabled="!scaleOn"
        :aria-pressed="shownRoot === pc ? 'true' : 'false'"
        :data-testid="'midi-toolbox-root-' + pc"
        :style="{ left: (pc % 6) * 74 + 'px', top: 30 + Math.floor(pc / 6) * 72 + 'px' }"
        @click="emit('pickRoot', pc)"
      >{{ name }}</button>
    </div>

    <div v-else class="mt-rows" :class="{ high: !stage.switch }">
      <div v-for="row in rows" :key="row.id" class="mt-row" :data-testid="'midi-toolbox-row-' + row.id">
        <span class="mt-row-label">{{ row.label }}</span>
        <span class="mt-row-value" :data-testid="'midi-toolbox-row-' + row.id + '-value'">{{ row.value }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
// The side column: the selected tool's title and caption, its On/Off switch
// and what it shows beside its page (Random's Add button and share bar,
// Scale's current scale and root picker, the last note's readouts).
import ShareBar from './parts/ShareBar.vue';
import { NOTE_NAMES } from './lib/notes.mjs';

defineProps({
  stage: { type: Object, required: true },        // the selected tool (lib/stages.mjs)
  switchOn: { type: Boolean, default: false },    // its switch, if it has one
  rows: { type: Array, default: () => [] },       // readouts: id, label, value
  // Random
  freeSlots: { type: Number, default: 0 },
  canAdd: { type: Boolean, default: false },
  shareBar: { type: Array, default: () => [] },
  shares: { type: Object, default: null },
  randomOn: { type: Boolean, default: false },
  // Scale
  scaleName: { type: String, default: '' },
  shownRoot: { type: Number, default: 0 },
  scaleOn: { type: Boolean, default: false },
});
// toggle(param): a switch tapped; add(): Add shift; pickRoot(pc): a root tapped.
const emit = defineEmits(['toggle', 'add', 'pickRoot']);
</script>

<style scoped>
/* ── Side: x 1306-1752, y 142-452 (to 606 with no knob row) ────────────── */
.midi-toolbox .mt-side {
  position: absolute;
  left: 1306px;
  top: 142px;
  width: 446px;
  height: 310px;
}

.midi-toolbox .mt-side.tall {
  height: 464px;
}

.midi-toolbox .mt-title {
  position: absolute;
  left: 0;
  top: 8px;
  height: 36px;
  font-family: 'Lexend', 'Inter Tight', sans-serif;
  font-size: 30px;
  line-height: 36px;
  font-weight: 600;
  white-space: nowrap;
  color: var(--sec);
}

.midi-toolbox .mt-caption {
  position: absolute;
  left: 0;
  top: 48px;
  height: 24px;
  font-size: 20px;
  line-height: 24px;
  white-space: nowrap;
  color: #a3a3a3;
}

.midi-toolbox .mt-caption-2 {
  top: 72px;
}

.midi-toolbox .mt-switches {
  position: absolute;
  left: 0;
  top: 104px;
  width: 446px;
  height: 110px;
}

.midi-toolbox .mt-sw {
  position: absolute;
  left: 0;
  top: 0;
  width: 215px;
  height: 110px;
  border-radius: 10px;
  background: #1a1a1a;
  box-shadow: inset 0 0 0 2px #303030;
  color: #a3a3a3;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: background-color 120ms ease-out, color 120ms ease-out;
}

.midi-toolbox .mt-sw:active {
  background-color: #232323;
}

.midi-toolbox .mt-sw.lit {
  background: linear-gradient(90deg, color-mix(in srgb, var(--sec) 52%, #000), color-mix(in srgb, var(--sec) 38%, #000));
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--sec) 70%, #000);
  color: #fff;
}

.midi-toolbox .mt-sw.mt-add {
  left: 231px;
  color: #f1f1f1;
  background: #232323;
  box-shadow: inset 0 0 0 2px #3a3a3a;
}

.midi-toolbox .mt-sw:disabled {
  cursor: default;
  color: #676767;
  background: #1a1a1a;
  box-shadow: inset 0 0 0 2px #242424;
}

.midi-toolbox .mt-sw-label {
  font-size: 20px;
  line-height: 24px;
  white-space: nowrap;
}

.midi-toolbox .mt-sw-state {
  font-size: 26px;
  line-height: 30px;
  font-weight: 600;
  white-space: nowrap;
}

.midi-toolbox .mt-now {
  position: absolute;
  left: 231px;
  top: 0;
  width: 215px;
  height: 110px;
}

.midi-toolbox .mt-now-label {
  position: absolute;
  left: 0;
  top: 18px;
  font-size: 20px;
  line-height: 24px;
  color: #a3a3a3;
}

.midi-toolbox .mt-now-value {
  position: absolute;
  left: 0;
  top: 46px;
  width: 215px;
  font-size: 24px;
  line-height: 28px;
  font-weight: 600;
  color: #f1f1f1;
}

/* Scale's root picker: two rows of six, y 378-550 on the screen. */
.midi-toolbox .mt-roots {
  position: absolute;
  left: 0;
  top: 236px;
  width: 446px;
  height: 176px;
}

.midi-toolbox .mt-roots-label {
  position: absolute;
  left: 0;
  top: 0;
  font-size: 20px;
  line-height: 24px;
  color: #a3a3a3;
}

/* Written under .mt-roots so it outweighs the shared .mt-choice size and
   padding whatever order the stylesheets load in. */
.midi-toolbox .mt-roots .mt-root {
  position: absolute;
  width: 68px;
  height: 64px;
  padding: 0;
  font-size: 22px;
  line-height: 64px;
}

/* Rows: centres at y 392 and 434 (below the switch), or 290 and 332. */
.midi-toolbox .mt-rows {
  position: absolute;
  left: 0;
  top: 234px;
  width: 446px;
}

.midi-toolbox .mt-rows.high {
  top: 132px;
}

.midi-toolbox .mt-row {
  position: relative;
  width: 446px;
  height: 32px;
  margin-bottom: 10px;
}

.midi-toolbox .mt-row-label {
  position: absolute;
  left: 0;
  top: 3px;
  font-size: 20px;
  line-height: 26px;
  white-space: nowrap;
  color: #a3a3a3;
}

.midi-toolbox .mt-row-value {
  position: absolute;
  right: 0;
  top: 1px;
  font-size: 22px;
  line-height: 30px;
  font-weight: 500;
  white-space: nowrap;
  color: #f1f1f1;
}
</style>
