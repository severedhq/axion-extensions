<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <!-- Stomp page picker on the Switches screen. Tapping a page changes which page you're editing
       and what the footswitches run. Only shown while Tenfold is in charge of paging. -->
  <div v-if="owner" class="tenfold-page-bar">
    <span class="bar-label">Stomp Page</span>
    <UIPageNumbers :count="count" :current="currentPage" :empty="empty" add-last label="Stomp pages" @select="goTo" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useExtension, UIPageNumbers, emptyStompPages } from 'axionSDK';

const ctx = useExtension();
const owner = computed(() => ctx.pages.isOwner);
const count = computed(() => ctx.pages.count.stomp);

// Current stomp page, kept in range (same as the Switches screen shows it).
const currentPage = computed(() => Math.max(0, Math.min(ctx.pages.stomp, count.value - 1)));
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
