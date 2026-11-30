<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="stomp-view tenfold-stomps" :class="{ 'with-song': songLoaded }">
    <SongStrip :setlist-name="tiles.neighbours.setlistName ?? null" />
    <!-- Tile i of page p is rig.switches[p * 10 + i]: what physical control i runs on that page. -->
    <PagedGrid kind="stomp" :with-song="songLoaded">
      <template #default="{ page }">
        <UIStompTile v-for="i in 10" :key="i" :index="page * 10 + i - 1" />
      </template>
    </PagedGrid>
  </div>
</template>

<script setup>
// Tenfold's Stomp mode: the unit's own stomp tiles (UIStompTile, useStompTiles) in Tenfold's paged
// grid. The unit keeps the page (ctx.pages): a rig load goes back to page 1, and the controls run
// the page shown here in every mode, so the switches need nothing from this view. A tile draws and
// taps exactly as on the built-in view.
import { computed } from 'vue';
import { useExtension, useStompTiles, UIStompTile, SongStrip, hasSong } from 'axionSDK';
import PagedGrid from './PagedGrid.vue';

const ctx = useExtension();
const tiles = useStompTiles();
const songLoaded = computed(() => hasSong(ctx.state.song));
</script>

<style scoped>
.stomp-view {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}
</style>
