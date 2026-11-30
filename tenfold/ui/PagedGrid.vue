<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="paged-grid" :class="{ 'with-song': withSong }">
    <!-- The page bar: all ten pages, always, the ones with nothing on them ghosted (still a tap
         away: that is how a page gets filled). It keeps its place and size whatever happens. -->
    <div class="page-bar">
      <UIPageNumbers
        :count="count"
        :current="current"
        :empty="empty"
        :disabled="!owner"
        :label="kind === 'scene' ? 'Scene pages' : 'Stomp pages'"
        @select="goTo"
      />
    </div>

    <!-- The pages side by side: the grid follows the finger and snaps to the next or previous page
         as the parameter dock does (UISwipePages). It does not wrap; a tap stays a tap. -->
    <UISwipePages
      class="pages"
      :count="count"
      :page="current"
      :disabled="!owner"
      :label="kind === 'scene' ? 'Scenes' : 'Stomps'"
      @update:page="goTo"
    >
      <template #default="{ page }">
        <div class="tile-grid" :class="`${kind}-grid`">
          <slot :page="page" />
        </div>
      </template>
    </UISwipePages>
  </div>
</template>

<script setup>
// Tenfold's paged grid, the same for its Stomp and Scene views: the page bar (UIPageNumbers, all ten
// pages, the empty ones ghosted) and the unit's swipe between pages (UISwipePages). The unit keeps
// the pages (ctx.pages); `kind` says which. The slot draws one page's ten tiles for `page`.
import { computed } from 'vue';
import { useExtension, UIPageNumbers, UISwipePages, emptyStompPages, emptyScenePages } from 'axionSDK';

const props = defineProps({
  /** 'stomp' or 'scene': which pages this grid shows. */
  kind: { type: String, required: true },
  /** A song is loaded: the song strip sits above the page bar, which gives up some top space. */
  withSong: { type: Boolean, default: false },
});

const ctx = useExtension();

const owner = computed(() => ctx.pages.isOwner);
const count = computed(() => ctx.pages.count[props.kind]);
// The page shown, kept inside the pages there are.
const current = computed(() => Math.max(0, Math.min(ctx.pages[props.kind], count.value - 1)));
// The pages with nothing on them: no switch assignment in their ten, or no scene stored in their ten.
const empty = computed(() => (props.kind === 'scene' ? emptyScenePages(ctx.state.rig) : emptyStompPages(ctx.state.rig)));

function goTo(page) {
  ctx.pages.set(props.kind, page);
}
</script>

<style scoped>
/* Top to bottom: (the view's song strip,) the page bar with clear space above and below, then the
   grid, which takes what is left. At 1768 x 828 with the top bar and the parameter dock the view
   is 618 px high: tile rows of about 217 px without a song and 193 px with one. */
.paged-grid {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.page-bar {
  flex: none;
  display: flex;
  justify-content: center;
  padding: 20px 40px 0;
}

/* Under the song strip: less space above, the strip itself has air around its line. */
.paged-grid.with-song .page-bar {
  padding-top: 12px;
}

.pages {
  flex: 1 1 0;
  min-height: 0;
}

/* The built-in views' grid: five by two, 40 px between tiles and at the sides and bottom; its top
   padding is the space under the page bar. The unit's tiles fill their cells. */
.tile-grid {
  flex: 1 1 0;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  grid-template-rows: 1fr 1fr;
  gap: 40px;
  padding: 20px 40px 40px;
}
</style>
