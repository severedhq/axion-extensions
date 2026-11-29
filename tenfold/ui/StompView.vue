<!-- SPDX-FileCopyrightText: 2026 Severed Inc. -->
<!-- SPDX-License-Identifier: MIT -->
<template>
  <div class="stomp-view tenfold-stomps" :class="{ 'with-song': songLoaded }">
    <SongStrip :setlist-name="neighbours.setlistName ?? null" />

    <!-- The page bar: a numbered button per page, then + and -. Nothing in it moves or goes away
         as pages come and go: the numbers have room for ten, and + / - are disabled, not hidden. -->
    <div class="page-bar">
      <PageNumbers fixed :count="count" :current="current" :disabled="!owner" @select="goTo" />
      <div class="page-edit">
        <button
          type="button"
          class="page-edit-btn page-add"
          aria-label="Add a page"
          :disabled="!owner || busy || !canAddPage(count)"
          @click="addPage"
        ><Plus :size="36" /></button>
        <button
          type="button"
          class="page-edit-btn page-remove"
          aria-label="Remove the last page"
          :disabled="!owner || busy || !canRemovePage(count)"
          @click="askRemove"
        ><Minus :size="36" /></button>
      </div>
    </div>

    <div class="stage">
      <button
        type="button"
        class="page-edge page-prev"
        aria-label="Previous page"
        :disabled="!canStep"
        @click="step(-1)"
      ><ChevronLeft :size="56" /></button>

      <!-- Tile i is rig.switches[page * 10 + i]: what physical control i runs on this page. A
           sideways swipe over 80 px pages; anything shorter stays a tap on the tile. -->
      <div
        class="stomp-grid"
        @pointerdown="onPointerDown"
        @click.capture="onClickCapture"
      >
        <div
          v-for="index in 10"
          :key="index"
          class="stomp-tile"
          :data-switch-index="offset + index - 1"
          :class="{
            active: isSwitchActive(index - 1) && !isBypassed(index - 1),
            bypassed: isSwitchActive(index - 1) && isBypassed(index - 1),
            unassigned: !isSwitchActive(index - 1),
            scene: !!getSceneInfo(index - 1),
            'active-scene': getSceneInfo(index - 1) && activeScene === getSceneInfo(index - 1)?.sceneIndex,
            'device-bg': !!getBypassDeviceInfo(index - 1),
            'has-hold': !!getHold(index - 1)
          }"
          :style="tileStyle(index - 1)"
          @click="handleStompPress(index - 1)"
        >
          <button class="edit-btn" @click.stop="openEdit(index - 1)">
            <SquarePen :size="40" />
          </button>
          <template v-if="!isSwitchActive(index - 1)">
            <img
              class="control-icon"
              :src="imageSrc(index - 1 < 5 ? ENCODER_ICON : SWITCH_ICON)"
              :alt="index - 1 < 5 ? 'Encoder' : 'Footswitch'"
              draggable="false"
            />
            <span class="control-label">{{ getControlLabel(index - 1) }}</span>
          </template>
          <span v-else class="tile-label" :class="{ 'song-step': isSongStep(switches[index - 1]?.press?.[0]) }">{{ getSwitchLabel(index - 1) }}</span>
          <div v-if="getHold(index - 1)" class="hold-bar">
            <span class="hold-text">{{ getHold(index - 1).text }}</span>
            <span v-if="getHold(index - 1).more" class="hold-more">+{{ getHold(index - 1).more }}</span>
          </div>
        </div>
      </div>

      <button
        type="button"
        class="page-edge page-next"
        aria-label="Next page"
        :disabled="!canStep"
        @click="step(1)"
      ><ChevronRight :size="56" /></button>
    </div>

    <!-- The unit's own confirmation, only when the last page holds an assignment. -->
    <UIConfirmationModal
      :visible="confirming"
      :message="`Remove page ${count}? Its switch assignments go with it.`"
      confirm-label="Remove Page"
      @confirm="confirmRemove"
      @cancel="confirming = false"
    />
  </div>
</template>

<script setup>
// Tenfold's Stomp mode: the built-in Stomp view's tiles, drawn with the same helpers the unit's
// own view uses (axionSDK), for the stomp page in effect, with a page bar, < > at the edges and
// swipes. The unit keeps the page (ctx.pages): a rig load goes back to page 1, and the controls
// run the page shown here in every mode.
import { computed, onBeforeUnmount, ref } from 'vue';
import { useRouter } from 'vue-router';
import { SquarePen, ChevronLeft, ChevronRight, Plus, Minus } from 'lucide-vue-next';
import {
  useExtension, globalState, songTransport, hasSong, useSongNeighbours, SongStrip,
  describeSwitchAction, deviceIsBypassed, firingActions, holdSummary, isSongStep, sceneName,
  BYPASS_COMMAND, SCENE_COMMAND, preloadedImageUrl, ENCODER_ICON, SWITCH_ICON, stompBypassDeviceInfo,
  SCENE_COLOR_HEX, darkenHex, stompOffset, PAGE_SIZE,
} from 'axionSDK';
import PageNumbers from './PageNumbers.vue';
import { canAddPage, canRemovePage, removalNeedsConfirm, steppedPage, swipeOf } from './lib/paging.mjs';

const ctx = useExtension();
const router = useRouter();

// ---- pages ---------------------------------------------------------------------------------

const owner = computed(() => ctx.pages.isOwner);
const count = computed(() => ctx.pages.count.stomp);
// Where this page starts in rig.switches, and so the page shown: kept inside the pages there are.
const offset = computed(() => stompOffset());
const current = computed(() => offset.value / PAGE_SIZE);
const canStep = computed(() => owner.value && count.value > 1);

function goTo(page) {
  ctx.pages.set('stomp', page);
}

/** < and >, and swipes: always wrapping. */
function step(dir) {
  const to = steppedPage(current.value, count.value, dir, true);
  if (to !== null) ctx.pages.set('stomp', to);
}

const busy = ref(false);
const confirming = ref(false);
let removeLoadSeq;

async function addPage() {
  busy.value = true;
  try {
    await ctx.pages.add('stomp');
  } catch (err) {
    console.warn('[Tenfold] add page refused:', err?.code ?? err);
  } finally {
    busy.value = false;
  }
}

function askRemove() {
  // The rig load this removal is for: a rig loaded while the question is up stops it.
  removeLoadSeq = ctx.state.rig?.loadSeq ?? undefined;
  if (removalNeedsConfirm(globalState.systemState?.rig?.switches, count.value)) {
    confirming.value = true;
    return;
  }
  removeLast();
}

function confirmRemove() {
  confirming.value = false;
  removeLast();
}

async function removeLast() {
  busy.value = true;
  try {
    await ctx.pages.removeLast('stomp', { loadSeq: removeLoadSeq });
  } catch (err) {
    console.warn('[Tenfold] remove page refused:', err?.code ?? err);
  } finally {
    busy.value = false;
  }
}

// Another rig: the question was about the last one's page.
ctx.on('rig-changed', () => { confirming.value = false; });

// ---- swipes --------------------------------------------------------------------------------
// Watched on the window from the finger going down, so a swipe that ends off the grid still
// counts. The click a swipe would end with is swallowed, so it never lands on a tile.

let gesture = null;
let swallowClickUntil = 0;

function endGesture(e) {
  const g = gesture;
  stopWatching();
  if (!g || e.pointerId !== g.id) return;
  const swipe = swipeOf(e.clientX - g.x, e.clientY - g.y);
  if (!swipe) return;
  swallowClickUntil = performance.now() + 500;
  step(swipe === 'next' ? 1 : -1);
}

function cancelGesture() {
  stopWatching();
}

function stopWatching() {
  gesture = null;
  window.removeEventListener('pointerup', endGesture);
  window.removeEventListener('pointercancel', cancelGesture);
}

function onPointerDown(e) {
  if (e.button !== undefined && e.button !== 0) return;
  stopWatching();
  gesture = { id: e.pointerId, x: e.clientX, y: e.clientY };
  window.addEventListener('pointerup', endGesture);
  window.addEventListener('pointercancel', cancelGesture);
}

function onClickCapture(e) {
  if (performance.now() < swallowClickUntil) {
    swallowClickUntil = 0;
    e.stopPropagation();
    e.preventDefault();
  }
}

onBeforeUnmount(stopWatching);

// ---- tiles: as the built-in Stomp view draws them --------------------------------------------

// Images are preloaded by the unit when the rig loads; paint from the preloaded copy.
function imageSrc(url) {
  return preloadedImageUrl(url) ?? url;
}

const switches = computed(() => {
  const rig = globalState.systemState?.rig;
  if (!rig?.switches) return [];
  return rig.switches.slice(offset.value, offset.value + PAGE_SIZE);
});

const activeScene = computed(() => globalState.systemState?.rig?.activeScene ?? null);

const songLoaded = computed(() => hasSong(songTransport.song));

// Next / Previous Song tiles name the song they would load; read only while one is on screen.
const namesSongStep = computed(() => switches.value.some((config) =>
  isSongStep(config?.press?.[0]) || isSongStep(firingActions(config?.hold)[0])));
const neighbours = useSongNeighbours({
  neighbours: () => namesSongStep.value,
  setlist: () => songLoaded.value && !!songTransport.song?.setlist_id,
});
const describeContext = { songNeighbours: neighbours };

function getSceneInfo(i) {
  const action = switches.value[i]?.press?.[0];
  if (!action || action.commandId !== SCENE_COMMAND) return null;
  const sceneIndex = action.params?.sceneIndex;
  if (sceneIndex == null) return null;
  const scene = globalState.systemState?.rig?.scenes?.[sceneIndex - 1];
  return { sceneIndex, name: sceneName(globalState.systemState, sceneIndex), color: scene?.color ?? null };
}

function getBypassDeviceInfo(i) {
  return stompBypassDeviceInfo(globalState.systemState, offset.value + i);
}

function isBypassed(i) {
  const action = switches.value[i]?.press?.[0];
  if (!action || action.commandId !== BYPASS_COMMAND) return false;
  const instanceId = action.params?.instanceId;
  if (!instanceId) return false;
  // A cab held by the mixer's Cab Bypass reads as off, like its block.
  return deviceIsBypassed(globalState.systemState, instanceId);
}

function tileStyle(i) {
  const info = getSceneInfo(i);
  if (info?.color && SCENE_COLOR_HEX[info.color]) {
    const hex = SCENE_COLOR_HEX[info.color];
    const dark = darkenHex(hex, 0.55);
    const isActive = activeScene.value === info.sceneIndex;
    const alpha = isActive ? '80' : '1A';
    return {
      borderColor: isActive ? hex : `${hex}66`,
      background: `linear-gradient(135deg, ${hex}${alpha} 0%, ${dark}${alpha} 100%)`,
    };
  }
  const deviceInfo = getBypassDeviceInfo(i);
  if (deviceInfo?.color) {
    const hex = deviceInfo.color;
    const bypassed = isBypassed(i);
    const thumb = deviceInfo.thumbnail;
    const bg = (thumb && preloadedImageUrl(thumb)) || imageSrc(deviceInfo.categoryBg);
    return {
      borderColor: bypassed ? `${hex}66` : hex,
      boxShadow: bypassed ? 'none' : `0 0 18px ${hex}99`,
      backgroundImage: `url('${bg}')`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  return {};
}

function isSwitchActive(i) {
  return (switches.value[i]?.press?.length ?? 0) > 0;
}

function getSwitchLabel(i) {
  const action = switches.value[i]?.press?.[0];
  if (!action) return 'Unassigned';
  return describeSwitchAction(action, globalState.systemState, window.axionSDK?.commands, describeContext);
}

function getHold(i) {
  return holdSummary(switches.value[i], globalState.systemState, window.axionSDK?.commands, describeContext);
}

// Knobs A-E (0-4), footswitches 1-5 (5-9), as the Switches screen names them.
function getControlLabel(i) {
  return i < 5 ? String.fromCharCode(65 + i) : i - 4;
}

// The Switches screen opens on the physical control; it edits the page in effect.
function openSwitches(i) {
  window.__footswitchAutoSelect = i;
  router.push({ path: '/footswitch-assignment' });
}

function openEdit(i) {
  openSwitches(i);
}

function tapOpensDevice() {
  return globalState.systemState?.ui?.stomp_tap_action !== 'toggle';
}

function firstDeviceInstanceId(config) {
  const nodes = globalState.systemState?.rig?.graph?.nodes ?? {};
  for (const action of config?.press ?? []) {
    const id = action.params?.instanceId;
    if (id && nodes[id]) return id;
  }
  return null;
}

function openDeviceView(instanceId) {
  // The looper has its own screen, opened through its command so an extension that takes it
  // over is not bypassed; everything else opens in the device view.
  const inst = window.axionSDK?.getDeviceInstance?.(instanceId);
  if (inst?.deviceId === 'com.severedcircuits.looper') {
    ctx.commands.run('looper.open');
    return;
  }
  router.push({ name: 'device-view', params: { deviceInstanceId: instanceId } });
}

function handleStompPress(i) {
  const config = switches.value[i];
  if (!config || !isSwitchActive(i)) {
    openSwitches(i);
    return;
  }
  // Preferences › "Tapping a Device in Stomp View": Open Device (the default) opens the first
  // device the switch acts on; the footswitch still toggles it.
  const instanceId = tapOpensDevice() ? firstDeviceInstanceId(config) : null;
  if (instanceId) {
    openDeviceView(instanceId);
    return;
  }
  const sceneInfo = getSceneInfo(i);
  if (sceneInfo) {
    ctx.commands.run('scenes.change', { sceneIndex: sceneInfo.sceneIndex });
    return;
  }
  // Anything else as a tap on the control itself: press then release, which the footswitch
  // service runs from the page in effect (and defers to the release when a hold exists).
  const footswitch = window.axionSDK?.footswitch;
  if (footswitch) {
    const ts = Date.now();
    footswitch.routeEvent({ switchId: i, edge: 'press', timestampMs: ts });
    footswitch.routeEvent({ switchId: i, edge: 'release', timestampMs: ts });
  }
}
</script>

<style scoped>
.stomp-view {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}

/* ---- the page bar ---- */
.page-bar {
  flex: none;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 32px;
  padding: 20px 40px 0;
}

.stomp-view.with-song .page-bar {
  padding-top: 4px;
}

.page-edit {
  display: flex;
  gap: 12px;
}

.page-edit-btn,
.page-edge {
  border: 2px solid #3f3f46;
  background: rgba(39, 39, 42, 0.8);
  color: #d4d4d8;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}

.page-edit-btn {
  width: 64px;
  height: 64px;
  border-radius: 14px;
}

.page-edit-btn:disabled,
.page-edge:disabled {
  opacity: 0.35;
  cursor: default;
}

.page-edit-btn:active:not(:disabled),
.page-edge:active:not(:disabled) {
  transform: scale(0.97);
}

/* ---- < grid > ---- */
.stage {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  gap: 16px;
  padding: 20px 16px 32px;
}

.page-edge {
  flex: none;
  width: 72px;
  border-radius: 16px;
}

/* The built-in grid, a little smaller: the page bar takes some height, the edges some width. */
.stomp-grid {
  flex: 1 1 0;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  grid-template-rows: 1fr 1fr;
  gap: 28px;
  /* A swipe is ours to read, not the browser's to scroll or zoom. */
  touch-action: none;
}

/* ---- the tiles (the built-in Stomp view's look) ---- */
.stomp-tile {
  --hold-bar-height: 38px;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 0;
  background: rgba(39, 39, 42, 0.8);
  border: 2px solid #3f3f46;
  border-radius: 16px;
  cursor: pointer;
  transition: all 0.2s ease;
  padding: 20px;
  overflow: hidden;
}

.stomp-tile.device-bg::before {
  content: '';
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.25);
  z-index: 1;
  border-radius: inherit;
}

.stomp-tile.device-bg.bypassed::before {
  background: rgba(0, 0, 0, 0.8);
}

.stomp-tile.device-bg .edit-btn {
  z-index: 2;
}

.stomp-tile.device-bg .tile-label {
  position: relative;
  z-index: 2;
  text-shadow:
    0 2px 4px #000000ff,
    0 0 8px #000000ff,
    0 0 8px #000000ff,
    0 0 16px #000000ee,
    0 0 28px #000000cc;
}

.edit-btn {
  position: absolute;
  top: 12px;
  right: 12px;
  background: none;
  border: none;
  color: #d4d4d8;
  cursor: pointer;
  padding: 6px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.stomp-tile:active {
  transform: scale(0.98);
}

.stomp-tile.unassigned {
  background: transparent;
  border: 2px dashed #333;
}

.stomp-tile.active {
  border-color: #3b82f6;
  background: rgba(59, 130, 246, 0.15);
}

.stomp-tile.bypassed {
  background: rgba(39, 39, 42, 0.8);
  border: 2px solid #3f3f46;
}

.stomp-tile.scene {
  background: rgba(39, 39, 42, 0.3);
  border: 2px solid #3f3f46;
}

.stomp-tile.active-scene {
  border-color: #888;
  background: rgba(39, 39, 42, 0.8);
  box-shadow: 0 0 12px rgba(255, 255, 255, 0.1);
}

.stomp-tile.active-scene[style] {
  box-shadow: 0 0 12px currentColor;
}

.tile-label {
  font-size: 29px;
  font-weight: 600;
  color: #fff;
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.tile-label.song-step {
  overflow-wrap: anywhere;
}

.stomp-tile.has-hold {
  padding-bottom: calc(var(--hold-bar-height) + 8px);
}

.hold-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 2;
  box-sizing: border-box;
  height: var(--hold-bar-height);
  padding: 0 14px;
  background: #00000088;
  color: #fff;
  font-size: 20px;
  font-weight: 600;
  line-height: var(--hold-bar-height);
  display: flex;
  justify-content: center;
  gap: 6px;
  white-space: nowrap;
  text-shadow: 0 1px 2px #000;
  pointer-events: none;
  user-select: none;
}

.hold-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hold-more {
  flex-shrink: 0;
}

.control-icon {
  width: 96px;
  height: 96px;
  object-fit: contain;
  pointer-events: none;
  user-select: none;
  opacity: 0.5;
}

.control-label {
  font-size: 30px;
  font-weight: 700;
  color: #ccc;
  line-height: 1;
  opacity: 0.5;
}
</style>
