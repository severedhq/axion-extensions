<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="midi-toolbox" :class="{ bypassed: isBypassed }" :style="rootStyle" data-testid="midi-toolbox-panel">
    <NotePath :stages="STAGES" :tiles="tiles" :selected="selectedIndex" :live="live" @select="selectStage" />

    <TransposePage v-if="stage.id === 'transpose'" :shift="transposeShift" :live="live" />
    <RandomPage
      v-else-if="stage.id === 'random'"
      :slots="randomSlots"
      :disabled="!randomOn"
      @remove="removeSlot"
      @step="stepSlot"
    />
    <ScalePage
      v-else-if="stage.id === 'scale'"
      :map="scaleMapNow"
      :input-pc="scaleInputPc"
      :selected="scaleMatch.scale"
      :disabled="!scaleOn"
      @apply="applyScale"
      @touch-column="col => (focusPc = col)"
      @set-cell="setCell"
    />
    <VelocityPage v-else :settings="velocitySettings" :on="velocityOn" :live="live" />

    <SidePanel
      :stage="stage"
      :switch-on="switchOn"
      :rows="sideRows"
      :free-slots="freeSlots"
      :can-add="canAdd"
      :share-bar="shareBar"
      :shares="shares"
      :random-on="randomOn"
      :scale-name="scaleMatch.name"
      :shown-root="shownRoot"
      :scale-on="scaleOn"
      @toggle="pressSwitch"
      @add="addSlot"
      @pick-root="pickRoot"
    />

    <KnobRow v-if="stage.knobs.length" :knobs="knobRow" @change="onKnob" />
  </div>
</template>

<script setup>
// MIDI Toolbox: four tools a note meets in turn (Transpose, Random, Scale,
// Velocity). This file is the only one that talks to the device: it reads
// and writes the device instance's parameters, lays out the parameter dock
// and reads the meters. The page and parts below it get plain values as
// props and report touches as events; the rules they share are in lib/.
import { computed, ref, shallowRef, watch, effectScope, onScopeDispose } from 'vue';
import { useParameterDock, useMeterData } from 'axionSDK';
import NotePath from './NotePath.vue';
import SidePanel from './SidePanel.vue';
import TransposePage from './pages/TransposePage.vue';
import RandomPage from './pages/RandomPage.vue';
import ScalePage from './pages/ScalePage.vue';
import VelocityPage from './pages/VelocityPage.vue';
import KnobRow from './parts/KnobRow.vue';
import { SLOT_X } from './lib/geometry.mjs';
import { PC_IDS } from './lib/notes.mjs';
import { METER_NAMES, metasFrom, metaOf, finiteOr, toKnob, fromKnob, formatValue, liveOf } from './lib/params.mjs';
import { slotsOf, randomShares, firstFreeSlot, stepChance, shareSegments } from './lib/random.mjs';
import { SCALES, scaleMap, mapOf, matchScale } from './lib/scale.mjs';
import { STAGES, dockPages, tileState, sideRows as sideRowsOf } from './lib/stages.mjs';

const props = defineProps({
  instanceId: String,
  deviceInfo: Object,
});

// ── Live device instance (never latched) ─────────────────────────────────
function lookUp(id) {
  if (typeof id !== 'string' || !id) return null;
  try {
    return window.axionSDK?.getDeviceInstance?.(id) ?? null;
  } catch {
    return null;
  }
}
const instance = computed(() => lookUp(props.instanceId));

// Parameter metadata: deviceInfo.parameters, falling back per field to the
// contract in lib/params.mjs.
const metas = computed(() => metasFrom(props.deviceInfo?.parameters));

function meta(name) {
  return metaOf(metas.value, name);
}

// Current value in plain units, clamped to the range and rounded (every
// parameter is a whole number); the manifest default when the instance has
// none yet.
function read(name) {
  const m = meta(name);
  const raw = instance.value?.parameterValues?.[name];
  const v = Math.round(finiteOr(raw, m.default));
  return Math.min(m.max, Math.max(m.min, v));
}

function isOn(name) {
  return read(name) >= 0.5;
}

function write(name, value) {
  const m = meta(name);
  let v = Number(value);
  if (!Number.isFinite(v)) return;
  v = Math.round(Math.min(m.max, Math.max(m.min, v))) + 0;
  const pv = instance.value?.parameterValues;
  if (!pv) return;
  if (pv[name] !== v) pv[name] = v;
}

const isBypassed = computed(() => Number(instance.value?.parameterValues?.['device.bypassed'] ?? 0) >= 0.5);
const randomOn = computed(() => isOn('random_on'));
const scaleOn = computed(() => isOn('scale_on'));
const velocityOn = computed(() => isOn('velocity_on'));

function pressSwitch(param) {
  write(param, isOn(param) ? 0 : 1);
}

function onKnob(name, pos) {
  write(name, fromKnob(meta(name), pos));
}

// ── Meters: they change only when a note is played (a write of the same
// number does not re-render), so the panel reads them directly. ─────────
function meterRef(name) {
  try {
    return useMeterData(name, props.instanceId || undefined);
  } catch {
    return ref(0);
  }
}
const meters = shallowRef({});
let meterScope = null;
watch(() => props.instanceId, () => {
  meterScope?.stop();
  meterScope = effectScope(true);
  meters.value = meterScope.run(() => Object.fromEntries(METER_NAMES.map(name => [name, meterRef(name)])));
}, { immediate: true, flush: 'sync' });
onScopeDispose(() => meterScope?.stop());

const live = computed(() => liveOf(meters.value));

// ── Transpose ────────────────────────────────────────────────────────────
const transposeShift = computed(() => read('semitones') + 12 * read('octave'));

// ── Random: eight slots, one roll per note ───────────────────────────────
const slots = computed(() => slotsOf(read));
const shares = computed(() => randomShares(slots.value));
const freeSlots = computed(() => slots.value.filter(s => !s.on).length);
const canAdd = computed(() => randomOn.value && freeSlots.value > 0);

// The slot the encoders turn on the Random page: the one touched last (Add,
// a stepper), and slot 1 whenever the panel opens. Only a touch here moves
// it, so a value changed elsewhere (the details list, a preset) never
// rearranges the dock, with the panel up or reopened after; Remove hands it
// to the first slot left in the list.
const focusSlot = ref(1);

function addSlot() {
  if (!canAdd.value) return;
  const n = firstFreeSlot(slots.value);
  if (!n) return;
  write(`random_${n}_on`, 1);
  focusSlot.value = n;
}

function removeSlot(n) {
  if (!randomOn.value) return;
  write(`random_${n}_on`, 0);
  if (focusSlot.value === n) focusSlot.value = slotsOf(read).find(s => s.on)?.n ?? n;
}

function stepSlot(n, kind, dir) {
  if (!randomOn.value) return;
  focusSlot.value = n;
  if (kind === 'shift') write(`random_${n}_shift`, read(`random_${n}_shift`) + dir);
  else write(`random_${n}_chance`, stepChance(read(`random_${n}_chance`), dir));
}

// What each slot's card shows: its values, whether it has the encoders and
// whether the last note rolled it, and how far each stepper can go.
const randomSlots = computed(() => slots.value.map(s => {
  const shiftMeta = meta(`random_${s.n}_shift`);
  const chanceMeta = meta(`random_${s.n}_chance`);
  return {
    ...s,
    focus: s.on && focusSlot.value === s.n,
    applied: s.on && live.value.seen && randomOn.value && live.value.slot === s.n,
    rows: [
      { kind: 'shift', label: 'Shift', text: formatValue('random_1_shift', s.shift), canDown: s.shift > shiftMeta.min, canUp: s.shift < shiftMeta.max },
      { kind: 'chance', label: 'Chance', text: formatValue('random_1_chance', s.chance), canDown: s.chance > chanceMeta.min, canUp: s.chance < chanceMeta.max },
    ],
  };
}));

const shareBar = computed(() => {
  const lit = live.value.seen && randomOn.value ? live.value.slot : -1;
  return shareSegments(shares.value, lit);
});

// ── Scale ────────────────────────────────────────────────────────────────
// The root picker's own last choice: breaks ties and is what a scale button
// builds on. Kept in the panel, not saved.
const chosenRoot = ref(null);
const scaleMapNow = computed(() => mapOf(read));
const scaleMatch = computed(() => matchScale(scaleMapNow.value, chosenRoot.value));
const shownRoot = computed(() => scaleMatch.value.root ?? chosenRoot.value ?? 0);

// The column the encoder turns on the Scale page: the one touched last.
const focusPc = ref(0);

function writeMap(map) {
  map.forEach((v, pc) => write(`scale_${PC_IDS[pc]}`, v));
}

function applyScale(id) {
  if (!scaleOn.value) return;
  const sc = SCALES.find(s => s.id === id);
  if (!sc) return;
  // Keep the root it was built on: a mode shares its map with another scale
  // a few semitones away (C Locrian is C# Major), and the read-back must
  // show the one tapped, not the first in button order.
  const root = shownRoot.value;
  chosenRoot.value = root;
  writeMap(scaleMap(root, sc.steps));
}

// A new root keeps the scale shown and moves it there (C Major -> A Major);
// on Chromatic or Custom it is only remembered for the next scale button.
function pickRoot(pc) {
  if (!scaleOn.value) return;
  const current = scaleMatch.value.scale;
  chosenRoot.value = pc;
  if (current && current !== 'chromatic') writeMap(scaleMap(pc, SCALES.find(s => s.id === current).steps));
}

// A grid cell touched: the note played in `col` now sounds as `row`.
function setCell(col, row) {
  write(`scale_${PC_IDS[col]}`, row);
}

// Scale's own input for the last note: the note played, moved by Transpose
// and by the random shift it rolled (both read from the settings now).
const scaleInputPc = computed(() => {
  const l = live.value;
  if (!l.seen || l.noteIn < 0) return -1;
  let p = l.noteIn + transposeShift.value;
  if (randomOn.value && l.slot >= 1 && l.slot <= 8) p += read(`random_${l.slot}_shift`);
  return ((p % 12) + 12) % 12;
});

// ── Velocity ─────────────────────────────────────────────────────────────
const velocitySettings = computed(() => ({
  drive: read('velocity_drive'),
  compress: read('velocity_compress'),
  low: read('velocity_out_low'),
  high: read('velocity_out_high'),
}));

// ── Stage selection and the dock page (both ways) ────────────────────────
const dockLayout = computed(() => ({ first: dockPages(focusSlot.value, focusPc.value) }));

let dock = null;
try {
  dock = useParameterDock(() => props.instanceId, () => dockLayout.value);
} catch {
  dock = null;
}
const dockPage = dock?.currentPage ?? ref(0);

const selectedIndex = ref(0);
const stage = computed(() => STAGES[selectedIndex.value] ?? STAGES[0]);

// The panel opens on Transpose, so the encoders start on its page too.
if (props.instanceId) dockPage.value = 0;

watch(() => dockPage.value, page => {
  const p = Number(page);
  if (Number.isInteger(p) && p >= 0 && p < STAGES.length) selectedIndex.value = p;
}, { flush: 'sync' });

function selectStage(index) {
  if (!(index >= 0 && index < STAGES.length)) return;
  selectedIndex.value = index;
  if (dockPage.value !== index) dockPage.value = index;
}

// The selected stage's colour, for this panel's accents (--sec) and the
// knobs' own accent.
const rootStyle = computed(() => ({
  '--sec': stage.value.color,
  '--accent-primary': stage.value.color,
  '--accent-primary-glow': `color-mix(in srgb, ${stage.value.color} 45%, transparent)`,
}));

const tiles = computed(() => STAGES.map(s => tileState(s.id, read, chosenRoot.value)));
const switchOn = computed(() => !!stage.value.switch && isOn(stage.value.switch));
const sideRows = computed(() => sideRowsOf(stage.value.id, transposeShift.value, live.value));

// ── Knob row of the selected stage: five slots, empty ones null ──────────
function isDisabled(name) {
  if (name.startsWith('velocity_') && name !== 'velocity_on') return !velocityOn.value;
  return false;
}
const knobRow = computed(() => {
  const row = stage.value.knobs.map(k => {
    const v = read(k.param);
    return { ...k, pos: toKnob(meta(k.param), v), text: formatValue(k.param, v), disabled: isDisabled(k.param) };
  });
  while (row.length < SLOT_X.length) row.push(null);
  return row;
});
</script>

<style scoped>
/* Device area 1768 x 728, rendered 1:1. The bottom 110 px (y 618-728) is
   background only: the unit draws the encoder dock there.
   Every rule in this panel's files starts with .midi-toolbox, so they all
   weigh the same against the button reset below. */
.midi-toolbox {
  position: relative;
  width: 1768px;
  height: 728px;
  overflow: hidden;
  background: #121212;
  color: #f1f1f1;
  font-family: 'Inter Tight', 'Inter', sans-serif;
  font-variant-numeric: tabular-nums;
  user-select: none;
  -webkit-user-select: none;
  --sec: #6fa9f2;
}

/* Bypassed: the strip and the pictures turn down; the controls stay usable.
   The parts that dim read this. */
.midi-toolbox.bypassed {
  --mt-bypassed-opacity: 0.45;
}

/* ── Shared by the parts: :deep() lets these reach every button below ─── */
.midi-toolbox :deep(button) {
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

.midi-toolbox :deep(.mt-btn) {
  border-radius: 8px;
  background: #232323;
  box-shadow: inset 0 0 0 2px #3a3a3a;
  color: #f1f1f1;
  text-align: center;
  transition: background-color 120ms ease-out, color 120ms ease-out;
}

.midi-toolbox :deep(.mt-btn:active) {
  background-color: #2e2e2e;
}

.midi-toolbox :deep(.mt-btn:disabled) {
  cursor: default;
  color: #676767;
  background-color: #1a1a1a;
  box-shadow: inset 0 0 0 2px #262626;
}

/* A choice among several (a scale, a root); the one in use is lit. */
.midi-toolbox :deep(.mt-choice) {
  font-size: 20px;
  line-height: 24px;
  font-weight: 500;
  padding: 0 8px;
}

.midi-toolbox :deep(.mt-choice.selected) {
  background: linear-gradient(90deg, color-mix(in srgb, var(--sec) 52%, #000), color-mix(in srgb, var(--sec) 38%, #000));
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--sec) 70%, #000);
  color: #fff;
  font-weight: 600;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
}

.midi-toolbox :deep(.mt-choice.selected:disabled) {
  color: #a3a3a3;
}
</style>
