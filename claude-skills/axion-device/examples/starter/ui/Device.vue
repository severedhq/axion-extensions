<template>
  <!--
    Starter device UI. Replace:
      - FOLDER       the device folder's exact name (in the image paths)
      - P.*          the parameter keys from axion-devices.json
      - the positions in <style> to match the artwork
    Device area is 1768 x 728 px, rendered 1:1.
  -->
  <div class="my-device">
    <img src="/Content/Devices/FOLDER/ui/panel.jpg" class="panel" alt="" />
    <!-- Optional: same panel with the LED dark, faded in while bypassed. -->
    <img src="/Content/Devices/FOLDER/ui/panel-off.jpg" class="panel off" :class="{ active: bypassed }" alt="" />

    <!-- Knobs: indicator only, over the caps painted in the artwork. -->
    <UIKnob class="knob knob-drive" :parameter="P.drive" :size="150"
      :indicator-length="48" :indicator-offset="2" :hit-padding="24"
      :model-value="drive" :min="driveMeta.min" :max="driveMeta.max"
      @change="e => write(P.drive, e.value)" />
    <UIKnob class="knob knob-tone" :parameter="P.tone" :size="150"
      :indicator-length="48" :indicator-offset="2" :hit-padding="24"
      :model-value="tone" :min="toneMeta.min" :max="toneMeta.max"
      @change="e => write(P.tone, e.value)" />
    <UIKnob class="knob knob-level" :parameter="P.level" :size="150"
      :indicator-length="48" :indicator-offset="2" :hit-padding="24"
      :model-value="level" :min="levelMeta.min" :max="levelMeta.max"
      @change="e => write(P.level, e.value)" />

    <!-- Labels only when the artwork has none or they are too small to read. -->
    <div class="label label-drive">Drive</div>
    <div class="label label-tone">Tone</div>
    <div class="label label-level">Level</div>

    <!-- Footswitch: toggles bypass. -->
    <div class="footswitch" @click="toggleBypass" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useDeviceInstance, useParameterDock } from 'axionSDK';

const props = defineProps({
  instanceId: String,
  deviceInfo: Object,
});

// Parameter keys exactly as the unit reports them (axion-devices.json).
const P = {
  drive: 'vst3.00000003',
  tone: 'vst3.00000004',
  level: 'vst3.00000002',
  bypass: 'device.bypassed',
};

const device = useDeviceInstance(props.instanceId);

// Physical encoders match the panel: these first, everything else follows.
useParameterDock(() => props.instanceId, { first: [P.drive, P.tone, P.level, 'device.mix'] });

function read(key, fallback = 0) {
  const v = device.getParameter(key);
  return v === undefined || v === null ? fallback : Number(v);
}
function write(key, value) { device.setParameter(key, value); }
function meta(key) {
  const m = device.getParameterMetadata(key);
  return { min: m?.min ?? 0, max: m?.max ?? 1 };
}

const drive = computed(() => read(P.drive, 0.5));
const tone = computed(() => read(P.tone, 0.5));
const level = computed(() => read(P.level, 0.5));
const driveMeta = computed(() => meta(P.drive));
const toneMeta = computed(() => meta(P.tone));
const levelMeta = computed(() => meta(P.level));

const bypassed = computed(() => read(P.bypass, 0) >= 0.5);
function toggleBypass() { write(P.bypass, bypassed.value ? 0 : 1); }
</script>

<style>
/* Every selector sits under .my-device so nothing leaks into the rest of the
   screen. Positions are artwork pixels on the 1768 x 728 panel image. */
.my-device {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
}
.my-device .panel {
  position: absolute;
  inset: 0;
  width: 1768px;
  height: 728px;
  pointer-events: none;
  -webkit-user-drag: none;
}
.my-device .panel.off { opacity: 0; transition: opacity 250ms ease; z-index: 1; }
.my-device .panel.off.active { opacity: 1; }

/* Knob: hide the drawn body, keep the indicator over the painted cap.
   left/top = top-left of the cap's bounding square. */
.my-device .knob { position: absolute; z-index: 2; }
.my-device .knob .knob-arc,
.my-device .knob .knob-base { display: none; }
.my-device .knob .knob-indicator { background-color: #f2ead8; width: 4px; border-radius: 2px; }
.my-device .knob-drive { left: 520px; top: 120px; }
.my-device .knob-tone  { left: 810px; top: 120px; }
.my-device .knob-level { left: 1100px; top: 120px; }

/* Labels: 20 px minimum, shadows for contrast over artwork, no boxes. */
.my-device .label {
  position: absolute;
  z-index: 2;
  width: 150px;
  text-align: center;
  font: 600 24px/1 system-ui, sans-serif;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #fff;
  text-shadow: 0 0 4px #000, 0 0 8px #000, 0 2px 2px #000;
  pointer-events: none;
}
.my-device .label-drive { left: 520px; top: 290px; }
.my-device .label-tone  { left: 810px; top: 290px; }
.my-device .label-level { left: 1100px; top: 290px; }

/* Footswitch hitbox over the switch in the artwork. */
.my-device .footswitch {
  position: absolute;
  left: 795px;
  top: 450px;
  width: 180px;
  height: 180px;
  z-index: 3;
  cursor: pointer;
}
</style>
