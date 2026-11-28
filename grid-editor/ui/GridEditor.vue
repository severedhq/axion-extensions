<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <RigEditorSurface v-slot="{ editor }">
    <GridCanvas :editor="editor" :block-style="blockStyle" />
  </RigEditorSurface>
</template>
<script setup>
import { ref, onMounted } from 'vue';
import { RigEditorSurface, useExtension } from 'axionSDK';
import GridCanvas from './GridCanvas.vue';
const ctx = useExtension();
if (!ctx.sdk.has('rigEditor.presentation')) throw new Error('This Axion build does not provide the custom rig editor presentation API');
const blockStyle = ref('images');
onMounted(async () => {
  try { const saved = await ctx.storage.get('block-style'); if (saved === 'icons') blockStyle.value = saved; } catch {}
});
</script>
