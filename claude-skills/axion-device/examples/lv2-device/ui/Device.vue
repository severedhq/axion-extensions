<template>
  <!--
    Drawn panel: no image files, everything in CSS, so it works wherever the
    device folder is put. Replace:
      - SECTIONS   the groups, and the parameter keys in each, as the unit
                   (or the LV2's .ttl) reports them
      - the colours at the top of <style>
    Each key is drawn from what the unit says about it: a row of buttons for a
    short list of choices, a switch for two positions, a knob for the rest.
    Device area is 1768 x 728 px, rendered 1:1. The unit's encoder dock covers
    the bottom 110 px, so everything touchable ends by y = 570.
  -->
  <div class="drawn-device" :class="{ bypassed }">
    <div class="top">
      <div class="name">{{ deviceInfo?.displayName }}</div>
      <button class="power" :class="{ on: !bypassed }" @click="toggleBypass">
        {{ bypassed ? 'Off' : 'On' }}
      </button>
    </div>

    <div class="sections">
      <div v-for="section in SECTIONS" :key="section.title" class="section"
        :style="{ flexGrow: section.controls.length }">
        <div class="section-title">{{ section.title }}</div>
        <div class="controls">
          <div v-for="c in section.controls" :key="c.key" class="control" :class="'is-' + kind(c)">
            <div class="label">{{ c.label }}</div>

            <div v-if="kind(c) === 'choice'" class="choice">
              <button v-for="o in options(c)" :key="o.value" class="choice-button"
                :class="{ on: isChosen(c, o) }" @click="write(c.key, Number(o.value))">
                {{ o.label }}
              </button>
            </div>

            <button v-else-if="kind(c) === 'switch'" class="switch"
              :class="{ on: isOn(c) }" @click="write(c.key, isOn(c) ? range(c).min : range(c).max)">
              {{ isOn(c) ? 'On' : 'Off' }}
            </button>

            <template v-else>
              <UIKnob class="knob" :parameter="c.key" :size="KNOB" :hit-padding="22"
                :model-value="value(c)" :min="range(c).min" :max="range(c).max"
                @change="e => write(c.key, e.value)" />
              <div class="readout">{{ readout(c) }}</div>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useDeviceInstance, useParameterDock } from 'axionSDK';

const props = defineProps({
  instanceId: String,
  deviceInfo: Object,
});

// The panel, left to right. Keys exactly as the unit reports them.
// `kind` ('knob' | 'switch' | 'choice') overrides what the panel would pick.
const SECTIONS = [
  { title: 'Space', controls: [
    { key: 'mode', label: 'Mode' },
    { key: 'freeze', label: 'Freeze' },
  ] },
  { title: 'Time', controls: [
    { key: 'decay', label: 'Decay' },
    { key: 'predelay', label: 'Pre-Delay' },
    { key: 'size', label: 'Size' },
  ] },
  { title: 'Tone', controls: [
    { key: 'low_cut', label: 'Low Cut' },
    { key: 'high_cut', label: 'High Cut' },
  ] },
];
// One row holds about eight controls. For more, make two rows (KNOB 96 and
// --control-gap 14px) or split the panel into pages.
const KNOB = 124;           // knob diameter in px
const MAX_CHOICES = 4;      // longer lists are drawn as a knob

const device = useDeviceInstance(props.instanceId);

// What the unit says about a parameter: ranges, units, choices.
function info(key) {
  return props.deviceInfo?.parameters?.find(p => p.id === key) ?? {};
}
function range(c) {
  const m = device.getParameterMetadata(c.key);
  return { min: m?.min ?? info(c.key).min ?? 0, max: m?.max ?? info(c.key).max ?? 1 };
}
function options(c) {
  return Array.isArray(info(c.key).options) ? info(c.key).options : [];
}
function kind(c) {
  if (c.kind) return c.kind;
  const count = options(c).length;
  if (count >= 2 && count <= MAX_CHOICES) return 'choice';
  const { min, max } = range(c);
  const i = info(c.key);
  if (i.type === 'boolean' || (i.increment && max - min === i.increment)) return 'switch';
  return 'knob';
}

function value(c) {
  const v = device.getParameter(c.key);
  return v === undefined || v === null ? (info(c.key).default ?? range(c).min) : Number(v);
}
// Stepped parameters (whole numbers, modes) only ever get their step values.
function step(key) {
  const i = info(key);
  return i.increment || (i.type === 'integer' || i.type === 'int' || i.type === 'enum' ? 1 : 0);
}
function write(key, v) {
  const s = step(key);
  device.setParameter(key, s ? Math.round(v / s) * s : v);
}

function isOn(c) {
  const { min, max } = range(c);
  return value(c) >= (min + max) / 2;
}
function isChosen(c, option) {
  return Math.abs(value(c) - Number(option.value)) < 1e-3;
}

// The value under a knob: real units when the unit knows them, otherwise
// 0-100 for a 0-1 parameter (every VST3 parameter is 0-1 on Axion).
function readout(c) {
  const v = value(c);
  const unit = info(c.key).unit ?? '';
  const { min, max } = range(c);
  if (!unit && min === 0 && max === 1) return String(Math.round(v * 100));
  const span = Math.abs(max - min);
  const text = span >= 100 ? String(Math.round(v)) : v.toFixed(span >= 10 ? 1 : 2);
  return unit ? `${text} ${unit}` : text;
}

const bypassed = computed(() => Number(device.getParameter('device.bypassed') ?? 0) >= 0.5);
function toggleBypass() { write('device.bypassed', bypassed.value ? 0 : 1); }

// Physical encoders follow the panel: its knobs first, in panel order.
// Everything else the plugin has follows on the dock's later pages.
useParameterDock(() => props.instanceId, {
  first: SECTIONS.flatMap(s => s.controls).filter(c => kind(c) === 'knob').map(c => c.key),
});
</script>

<style>
/* Every selector sits under .drawn-device so nothing leaks into the rest of
   the screen. Change the look here. */
.drawn-device {
  --panel: #17191d;
  --panel-raised: #22262c;
  --line: #343a43;
  --text: #f2f4f7;
  --text-dim: #a4acb8;
  --accent: #5ad1c0;
  --accent-glow: rgba(90, 209, 192, 0.5);
  --control-gap: 22px;

  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  box-sizing: border-box;
  background: linear-gradient(180deg, #1d2025 0%, var(--panel) 100%);
  color: var(--text);
  font-family: system-ui, sans-serif;
  user-select: none;
  -webkit-user-select: none;
}
.drawn-device button {
  font: inherit;
  color: inherit;
  border: none;
  cursor: pointer;
  touch-action: manipulation;
}

/* Top strip: the name, and the bypass switch. */
.drawn-device .top {
  position: absolute;
  left: 40px;
  right: 40px;
  top: 0;
  height: 96px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.drawn-device .name {
  font-size: 40px;
  font-weight: 700;
  letter-spacing: 0.04em;
}
.drawn-device .power {
  width: 140px;
  height: 64px;
  border-radius: 32px;
  background: var(--panel-raised);
  box-shadow: inset 0 0 0 2px var(--line);
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-dim);
}
.drawn-device .power.on {
  color: #0d1114;
  background: var(--accent);
  box-shadow: 0 0 18px var(--accent-glow);
}

/* Sections fill the space between the top strip and the encoder dock,
   ending 48 px above the dock (y = 570). */
.drawn-device .sections {
  position: absolute;
  left: 40px;
  right: 40px;
  top: 104px;
  height: 462px;
  display: flex;
  gap: 20px;
}
.drawn-device .section {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  background: var(--panel-raised);
  box-shadow: inset 0 0 0 1px var(--line);
  transition: opacity 200ms ease;
}
.drawn-device.bypassed .section { opacity: 0.45; }
.drawn-device .section-title {
  padding: 16px 24px 0;
  font-size: 20px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text-dim);
}
.drawn-device .controls {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  align-content: center;
  justify-content: space-evenly;
  gap: 18px 12px;
  padding: 8px 16px 16px;
}
.drawn-device .control {
  min-width: 170px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--control-gap);
}
.drawn-device .label {
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 0.04em;
}
.drawn-device .readout {
  font-size: 22px;
  font-variant-numeric: tabular-nums;
  color: var(--text-dim);
}

/* The shared knob, in the panel's colours. */
.drawn-device .knob .arc-active { stroke: var(--accent); }
.drawn-device .knob .knob-indicator { background-color: var(--text); width: 4px; border-radius: 2px; }

/* Two-position switch. */
.drawn-device .switch {
  width: 150px;
  height: 124px;
  border-radius: 16px;
  background: var(--panel);
  box-shadow: inset 0 0 0 2px var(--line);
  font-size: 24px;
  font-weight: 600;
  text-transform: uppercase;
  color: var(--text-dim);
}
.drawn-device .switch.on {
  color: var(--accent);
  box-shadow: inset 0 0 0 2px var(--accent);
}

/* A short list of choices: one button each, the chosen one lit. */
.drawn-device .choice {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.drawn-device .choice-button {
  min-width: 170px;
  height: 64px;
  padding: 0 20px;
  border-radius: 12px;
  background: var(--panel);
  box-shadow: inset 0 0 0 2px var(--line);
  font-size: 22px;
  color: var(--text-dim);
}
.drawn-device .choice-button.on {
  color: #0d1114;
  background: var(--accent);
  box-shadow: none;
}
</style>
