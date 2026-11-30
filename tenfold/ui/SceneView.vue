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
// Tenfold's Scene mode: the unit's own scene tiles (UISceneTile) in Tenfold's paged grid.
// useSceneSwitches gives the ten controls the scenes of the page shown and their LEDs the scenes'
// colours, as in the built-in Scene mode, and holds them only while this view is on screen
// (presses only: the knob A and B holds still page). A tap or a press on the scene in effect goes
// back to Rig Default, as on the built-in view.
import { computed } from 'vue';
import { useExtension, useSceneSwitches, scenesOnPage, UISceneTile, SongStrip, hasSong } from 'axionSDK';
import PagedGrid from './PagedGrid.vue';

const ctx = useExtension();
useSceneSwitches(() => Math.min(ctx.pages.scene, ctx.pages.count.scene - 1));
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
