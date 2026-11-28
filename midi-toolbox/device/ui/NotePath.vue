<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="mt-strip" role="tablist" aria-label="MIDI Toolbox note path">
    <!-- MIDI IN, the four tools in the order a note meets them, MIDI OUT.
         The tiles are also the navigation (= dock pages 1-4). -->
    <div
      class="mt-io"
      :class="{ lit: live.held > 0 }"
      :style="{ left: '16px' }"
      data-testid="midi-toolbox-in"
      :data-note="String(live.noteIn)"
      :data-lit="live.held > 0 ? 'true' : 'false'"
    >
      <span class="mt-io-label">MIDI IN</span>
      <span class="mt-io-note" data-testid="midi-toolbox-in-note">{{ live.seen ? formatNote(live.noteIn) : DASH }}</span>
      <span class="mt-io-sub">{{ live.seen ? 'Vel ' + live.velIn : 'No notes yet' }}</span>
    </div>
    <span v-for="x in ARROW_LEFT" :key="'a' + x" class="mt-arrow" :style="{ left: x + 'px' }" aria-hidden="true" />
    <button
      v-for="(s, i) in stages"
      :key="s.id"
      type="button"
      role="tab"
      class="mt-tile"
      :class="{ selected: i === selected, off: !tiles[i].on }"
      :style="{ left: TILE_LEFT[i] + 'px', '--tile': s.color }"
      :aria-selected="i === selected ? 'true' : 'false'"
      :aria-label="s.name"
      :data-testid="'midi-toolbox-tile-' + s.id"
      :data-on="tiles[i].on ? 'true' : 'false'"
      @click="emit('select', i)"
    >
      <span class="mt-tile-top" />
      <span class="mt-tile-body">
        <span class="mt-tile-name">{{ s.name }}</span>
        <span class="mt-tile-dot" />
        <span class="mt-tile-sub" :data-testid="'midi-toolbox-tile-sub-' + s.id">{{ tiles[i].sub }}</span>
        <span class="mt-mini" aria-hidden="true">
          <span
            v-for="(seg, k) in tiles[i].mini"
            :key="k"
            class="mt-mini-seg"
            :class="seg.cls"
            :style="{ left: seg.left + 'px', width: seg.width + 'px', background: seg.color || null }"
          />
        </span>
      </span>
    </button>
    <div
      class="mt-io"
      :class="{ lit: live.held > 0 }"
      :style="{ left: '1592px' }"
      data-testid="midi-toolbox-out"
      :data-note="String(live.noteOut)"
      :data-lit="live.held > 0 ? 'true' : 'false'"
    >
      <span class="mt-io-label">MIDI OUT</span>
      <span class="mt-io-note" data-testid="midi-toolbox-out-note">{{ live.seen ? formatNote(live.noteOut) : DASH }}</span>
      <span class="mt-io-sub">{{ !live.seen ? '' : live.noteOut >= 0 ? 'Vel ' + live.velOut : 'Not sent' }}</span>
    </div>
  </div>
</template>

<script setup>
// The strip across the top: the last note in and out, and one tile per tool
// showing what it is set to. Tapping a tile selects that tool.
import { ARROW_LEFT, TILE_LEFT } from './lib/geometry.mjs';
import { DASH, formatNote } from './lib/notes.mjs';

defineProps({
  stages: { type: Array, required: true },    // id, name, color of each tool
  tiles: { type: Array, required: true },     // per tool: on, sub (a line of text), mini (bar segments)
  selected: { type: Number, required: true }, // index of the tool shown
  live: { type: Object, required: true },     // the last note, from the meters
});
const emit = defineEmits(['select']);
</script>

<style scoped>
/* ── Note path strip: y 12-128 ─────────────────────────────────────────── */
.midi-toolbox .mt-strip {
  position: absolute;
  left: 0;
  top: 12px;
  width: 1768px;
  height: 116px;
  opacity: var(--mt-bypassed-opacity, 1);
}

/* MIDI IN / OUT: the last note in and out; lit while notes are held. */
.midi-toolbox .mt-io {
  position: absolute;
  top: 0;
  width: 160px;
  height: 116px;
  border-radius: 8px;
  background: #1a1a1a;
  box-shadow: inset 0 0 0 2px #303030;
  transition: background-color 120ms ease-out;
}

.midi-toolbox .mt-io.lit {
  background: #232323;
  box-shadow: inset 0 0 0 3px #f1f1f1;
}

.midi-toolbox .mt-io-label {
  position: absolute;
  left: 0;
  top: 8px;
  width: 160px;
  height: 24px;
  text-align: center;
  font-size: 20px;
  line-height: 24px;
  font-weight: 600;
  color: #a3a3a3;
}

.midi-toolbox .mt-io-note {
  position: absolute;
  left: 0;
  top: 36px;
  width: 160px;
  height: 40px;
  text-align: center;
  font-size: 34px;
  line-height: 40px;
  font-weight: 700;
  color: #f1f1f1;
}

.midi-toolbox .mt-io-sub {
  position: absolute;
  left: 0;
  top: 82px;
  width: 160px;
  height: 24px;
  text-align: center;
  font-size: 20px;
  line-height: 24px;
  white-space: nowrap;
  color: #a3a3a3;
}

.midi-toolbox .mt-arrow {
  position: absolute;
  top: 50px;
  width: 0;
  height: 0;
  border-left: 9px solid #a3a3a3;
  border-top: 8px solid transparent;
  border-bottom: 8px solid transparent;
}

.midi-toolbox .mt-tile {
  position: absolute;
  top: 0;
  width: 319px;
  height: 116px;
  border-radius: 8px;
  overflow: hidden;
  background: #1a1a1a;
  box-shadow: inset 0 0 0 2px #303030;
  transition: background-color 120ms ease-out;
}

.midi-toolbox .mt-tile:active {
  background: #232323;
}

.midi-toolbox .mt-tile.selected {
  background: #232323;
  box-shadow: inset 0 0 0 2px var(--tile);
}

.midi-toolbox .mt-tile-top {
  position: absolute;
  left: 0;
  top: 0;
  width: 319px;
  height: 5px;
  background: var(--tile);
  opacity: 0;
  transition: opacity 120ms ease-out;
}

.midi-toolbox .mt-tile.selected .mt-tile-top {
  opacity: 1;
}

/* A tool that is off: dimmed, so the working path reads at a glance. */
.midi-toolbox .mt-tile-body {
  position: absolute;
  inset: 0;
  transition: opacity 120ms ease-out;
}

.midi-toolbox .mt-tile.off .mt-tile-body {
  opacity: 0.4;
}

.midi-toolbox .mt-tile-name {
  position: absolute;
  left: 16px;
  top: 16px;
  height: 30px;
  font-size: 24px;
  line-height: 30px;
  font-weight: 600;
  white-space: nowrap;
  color: #f1f1f1;
}

.midi-toolbox .mt-tile-dot {
  position: absolute;
  left: 289px;
  top: 21px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--tile);
}

.midi-toolbox .mt-tile.off .mt-tile-dot {
  background: #303030;
}

.midi-toolbox .mt-tile-sub {
  position: absolute;
  left: 16px;
  top: 52px;
  width: 287px;
  height: 26px;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 20px;
  line-height: 26px;
  white-space: nowrap;
  color: #a3a3a3;
}

.midi-toolbox .mt-mini {
  position: absolute;
  left: 16px;
  top: 88px;
  width: 287px;
  height: 14px;
}

.midi-toolbox .mt-mini-seg {
  position: absolute;
  top: 0;
  height: 14px;
}

.midi-toolbox .mt-mini-seg.track {
  border-radius: 4px;
  background: #080808;
}

.midi-toolbox .mt-mini-seg.mid {
  background: #676767;
}

.midi-toolbox .mt-mini-seg.fill {
  background: var(--tile);
}

.midi-toolbox .mt-mini-seg.pc {
  border-radius: 3px;
  background: #080808;
}

.midi-toolbox .mt-mini-seg.pc.in {
  background: var(--tile);
}
</style>
