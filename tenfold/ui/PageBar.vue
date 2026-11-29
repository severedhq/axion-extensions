<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <!-- On the Switches screen, above "Select a footswitch to configure" (the
       footswitch-assignment.selection-header slot). The screen shows the stomp page in effect, so
       a tap here changes which page is edited, and what the controls run. Drawn only while Tenfold
       pages the unit. -->
  <div v-if="owner" class="tenfold-page-bar">
    <span class="bar-label">Stomp Page</span>
    <PageNumbers :count="count" :current="current" @select="goTo" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useExtension, stompOffset, PAGE_SIZE } from 'axionSDK';
import PageNumbers from './PageNumbers.vue';

const ctx = useExtension();
const owner = computed(() => ctx.pages.isOwner);
const count = computed(() => ctx.pages.count.stomp);
// The page the controls run, kept inside the pages there are (as the screen itself shows it).
const current = computed(() => stompOffset() / PAGE_SIZE);

function goTo(page) {
  ctx.pages.set('stomp', page);
}
</script>

<style scoped>
.tenfold-page-bar {
  display: flex;
  align-items: center;
  gap: 24px;
}

.bar-label {
  font-size: 24px;
  font-weight: 600;
  color: #a1a1aa;
}
</style>
