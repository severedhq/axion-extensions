<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="scene-view tenfold-scenes" :class="{ 'with-song': songLoaded }">
    <SongStrip />
    <!-- Page p: scenes 10p + 1 to 10p + 10, one per control (page 1 is scenes 1 to 10). -->
    <PagedGrid kind="scene" :with-song="songLoaded">
      <template #default="{ page }">
        <UISceneTile v-for="scene in scenesOnPage(page)" :key="scene" :scene="scene" />
      </template>
    </PagedGrid>
  </div>
</template>

<script setup>
// Tenfold's Scene mode: we'll use the factory scene tiles (UISceneTile) for UI consistency, but feel free
// to modify these if you want a different look and feel.
import { computed } from 'vue';
import { useExtension, useSceneSwitches, scenesOnPage, UISceneTile, SongStrip, hasSong } from 'axionSDK';
import PagedGrid from './PagedGrid.vue';

const ctx = useExtension();

// Which scene page is currently showing?
// Note: For your own extensions, you could replace with a more compact version:
//     useSceneSwitches(() => Math.min(ctx.pages.scene, ctx.pages.count.scene - 1))
// This method is broken out just to make the code more readable as an example.

function scenePageOnScreen() {
  const lastPage = ctx.pages.count.scene - 1;
  return Math.min(ctx.pages.scene, lastPage);
}

// Switch assignments for this page:
useSceneSwitches(scenePageOnScreen);

const songLoaded = computed(() => hasSong(ctx.state.song));
</script>

<style scoped>
.scene-view {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}
</style>
