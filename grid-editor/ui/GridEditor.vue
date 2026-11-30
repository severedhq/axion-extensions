<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <RigEditorSurface v-slot="{ editor }">
    <GridCanvas :editor="editor" :block-style="blockStyle" :per-line="perLine" />
  </RigEditorSurface>
</template>
<script setup>
import { ref, computed, onMounted } from 'vue';
import { RigEditorSurface, useExtension } from 'axionSDK';
import GridCanvas from './GridCanvas.vue';
import { slotsPerLine } from './lib/lines.mjs';
const ctx = useExtension();
if (!ctx.sdk.has('rigEditor.presentation')) throw new Error('This Axion build does not provide the custom rig editor presentation API');
const blockStyle = ref('images');
// Slots Per Row, from Settings › Extensions › Grid Rig Editor. `ctx.settings.values` is reactive,
// so the grid lays itself out again the moment it changes. A unit without settings gets twelve.
const perLine = computed(() => slotsPerLine(ctx.settings?.values?.slotsPerRow));
onMounted(async () => {
  try { const saved = await ctx.storage.get('block-style'); if (saved === 'icons') blockStyle.value = saved; } catch {}
});
</script>
