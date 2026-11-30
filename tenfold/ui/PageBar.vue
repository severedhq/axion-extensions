<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <!-- On the Switches screen, above "Select a footswitch to configure" (the
       footswitch-assignment.selection-header slot; the screen leaves 40 px between them). The
       screen shows the stomp page in effect, so a tap here changes which page is edited, and what
       the controls run. The pages the unit shows (up to the last one with an assignment, one
       empty page after it, and the page in effect), the empty ones ghosted. Drawn only while
       Tenfold pages the unit. -->
  <div v-if="owner" class="tenfold-page-bar">
    <span class="bar-label">Stomp Page</span>
    <UIPageNumbers :count="count" :current="current" :empty="empty" add-last label="Stomp pages" @select="goTo" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useExtension, UIPageNumbers, emptyStompPages } from 'axionSDK';

const ctx = useExtension();
const owner = computed(() => ctx.pages.isOwner);
const count = computed(() => ctx.pages.count.stomp);
// The page the controls run, kept inside the pages there are (as the screen itself shows it).
const current = computed(() => Math.max(0, Math.min(ctx.pages.stomp, count.value - 1)));
const empty = computed(() => emptyStompPages(ctx.state.rig));

function goTo(page) {
  ctx.pages.set('stomp', page);
}
</script>

<style scoped>
.tenfold-page-bar {
  display: flex;
  align-items: center;
  gap: 24px;
  padding-bottom: 4px;
}

.bar-label {
  flex: none;
  font-size: 24px;
  font-weight: 600;
  color: #a1a1aa;
}
</style>
