<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="block" :class="{ bypassed: device.bypassed, selected, stack: device.sectionId, image: showImage }" :style="{ '--category': device.category?.color || '#888' }">
    <div v-if="showImage" class="image" :style="{ backgroundImage: device.backgroundImage }" />
    <svg v-else class="icon" viewBox="0 0 32 30" aria-hidden="true"><path :d="path" /></svg>
    <span class="label">{{ device.sectionId ? device.name : device.shortName }}</span>
    <span v-if="device.sectionId" class="paths">{{ paths }} {{ paths === 1 ? 'path' : 'paths' }}</span>
    <RigEditorDeviceStatus v-if="!device.optimistic" :device="device" :editor="editor" />
  </div>
</template>
<script setup>
import { computed } from 'vue';
import { RigEditorDeviceStatus } from 'axionSDK';
const props = defineProps({ device: Object, editor: Object, blockStyle: String, selected: Boolean, paths: Number });
const showImage = computed(() => props.blockStyle === 'images' && !props.device.sectionId);
const icons = {
  amp: 'M4 5h24v20H4zM8 9h16M9 20h14', cab: 'M6 3h20v24H6zM21 11a5 5 0 1 1-10 0 5 5 0 1 1 10 0M10 23h12',
  gate: 'M4 14h7l4-9v18l4-9h8', dynamics: 'M5 7h7m-7 14h7m7-14h7m-7 14h7M12 4v20m7-20v20',
  drive: 'M4 21 12 6l6 15 5-10 5 10', modulation: 'M3 14q5-13 10 0t16 0M3 20q5-13 10 0t16 0',
  delay: 'M4 8v13m7-17v20m7-14v12m7-9v6', reverb: 'M4 8q22-8 24 6Q23 28 4 20m3-9q14-5 16 3-4 8-16 3',
  eq: 'M6 4v22m10-22v22M26 4v22M3 10h6m4 9h6m4-6h6',
  stack: 'M3 14h6V5h14v9h6M9 14v10h14V14M12 5h8m-8 19h8',
  utility: 'M5 11h6l9-7v23l-9-7H5z',
};
const path = computed(() => {
  if (props.device.sectionId) return icons.stack;
  const category = String(props.device.category?.name || '').toLowerCase();
  return icons[category] || (/drive|distortion|fuzz|boost/.test(category) ? icons.drive : icons.utility);
});
</script>
<style scoped>
/* One size for every block (and the empty cells beside them): 100 × 100, as the flow
   editor's blocks: a category-coloured border, rounded 12, dark fill. */
.block {
  position: relative;
  box-sizing: border-box;
  width: 100px;
  height: 100px;
  border: 3px solid var(--category);
  border-radius: 12px;
  background: rgba(20, 20, 20, 0.9);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  overflow: hidden;
  font-family: 'Lexend', 'Segoe UI', sans-serif;
  pointer-events: none;
}
.image { position: absolute; inset: 0; background-size: cover; background-position: center; }
.icon { width: 36px; height: 32px; fill: none; stroke: var(--category); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.label {
  position: relative;
  max-width: 90px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 15px;
  font-weight: 600;
  line-height: 18px;
  color: #fff;
}
/* Over a picture the name sits on the block's bottom edge, on a dark strip. */
.image .label, .block.image .label {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  max-width: none;
  padding: 0 4px;
  text-align: center;
  background: rgba(0, 0, 0, 0.7);
}
.paths { font-size: 20px; line-height: 24px; color: #ccc; }
.selected { outline: 3px solid var(--accent-primary, #4895ef); outline-offset: 4px; }
.bypassed { border-color: #666; }
.bypassed .image, .bypassed .icon { opacity: 0.35; }
</style>
