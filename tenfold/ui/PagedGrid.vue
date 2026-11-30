<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="paged-grid" :class="{ 'with-song': withSong }">
    <!-- The page bar: every page up to the last one with something on it, then one empty page
         (still a tap away: that is how the next page gets filled), and the page in effect; the
         empty ones ghosted. That last empty page is a "+" after the row (add-last), outside the
         centring, so the numbered pages are what sits centred. It re-centres when a page comes
         or goes, its height fixed. -->
    <div class="page-bar">
      <UIPageNumbers
        :count="count"
        :current="current"
        :empty="empty"
        :disabled="!owner"
        add-last
        :label="kind === 'scene' ? 'Scene pages' : 'Stomp pages'"
        @select="goTo"
      />
    </div>

    <!-- The pages side by side: the grid follows the finger and snaps to the next or previous page
         as the parameter dock does (UISwipePages). It stops at the last used page (or the page in
         effect, if later), so the empty page after it is only a tap away. It does not wrap; a tap
         stays a tap. A page change from a page button or a command (a held knob) slides the same
         way, so it is seen from across a stage; a rig load (jump-key) goes to page 1 at once. -->
    <UISwipePages
      class="pages"
      :count="navigable"
      :page="current"
      :disabled="!owner"
      :label="kind === 'scene' ? 'Scenes' : 'Stomps'"
      :jump-key="rigLoad"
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
// Tenfold's paged grid, the same for its Stomp and Scene views: the page bar (UIPageNumbers, the
// pages the unit shows, ctx.pages.count, the empty ones ghosted) and the unit's swipe between the
// pages it moves among (UISwipePages, ctx.pages.navigable). The unit keeps the pages (ctx.pages);
// `kind` says which. The slot draws one page's ten tiles for `page`.
import { computed } from 'vue';
import { useExtension, UIPageNumbers, UISwipePages, emptyStompPages, emptyScenePages } from 'axionSDK';

const props = defineProps({
  /** 'stomp' or 'scene': which pages this grid shows. */
  kind: { type: String, required: true },
  /** A song is loaded: the song strip sits above the page bar, which gives up some top space. */
  withSong: { type: Boolean, default: false },
});

// Go go gadget extension SDK!
const ctx = useExtension();

const owner = computed(() => ctx.pages.isOwner);
const count = computed(() => ctx.pages.count[props.kind]);

// An Axion without ctx.pages.navigable shows all ten pages: swipe among them all there.
const navigable = computed(() => ctx.pages.navigable?.[props.kind] ?? count.value);

// One load of one rig (even reloading the same rig) shows page 1 without sliding.
const rigLoad = computed(() => (ctx.state.rig ? `${ctx.state.rig.id ?? ''}#${ctx.state.rig.loadSeq ?? ''}` : null));

// Honey what page we on?
const current = computed(() => Math.max(0, Math.min(ctx.pages[props.kind], count.value - 1)));

// Empty pages (ones with no assignments) get rendered a little different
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

/* Under the song strip (only shown with a loaded song), there is less space so we need some breathing room */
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
