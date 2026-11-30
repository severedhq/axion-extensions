// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// ui/main.js against a stand-in for the unit's ctx: which features it needs, that it takes paging,
// and what each page command does in Scene mode and everywhere else.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activate, NEEDS } from '../ui/main.js';

const ALL = [
  'modes.replace', 'commands.params', 'footswitch.defaults', 'pages', 'slots',
  'tiles', 'state.rigSwitches', 'sceneSwitches', 'pages.empty', 'swipePages',
];

// `count` / `scenes`: the pages the bar shows; `navigable` / `navigableScenes`: the pages a step
// moves among (left out: an Axion without ctx.pages.navigable, where they are the count). As on
// the unit, set takes any of the ten pages, used or not.
function fakeCtx({
  features = ALL, count = 10, page = 0, scenes = 10, scene = 0, viewMode = 'stomp', owner = true,
  navigable, navigableScenes,
} = {}) {
  const handlers = {};
  const ran = [];
  const state = { viewMode };
  const pages = {
    stomp: page,
    scene,
    count: { stomp: count, scene: scenes },
    enabled: 0,
    enable() { this.enabled++; return owner; },
    set(kind, n) {
      assert.ok(kind === 'stomp' || kind === 'scene', kind);
      if (!owner) return null;
      this[kind] = Math.min(9, Math.max(0, n));
      return this[kind];
    },
  };
  if (navigable !== undefined || navigableScenes !== undefined) {
    pages.navigable = { stomp: navigable ?? count, scene: navigableScenes ?? scenes };
  }
  const ctx = {
    sdk: { has: (f) => features.includes(f) },
    pages,
    state,
    commands: {
      handle: (id, fn) => { handlers[id] = fn; return () => {}; },
      run: async (id, args) => {
        ran.push([id, args]);
        if (id === 'ui.open_mode_scene') state.viewMode = 'scene';
        if (id === 'ui.open_mode_stomp') state.viewMode = 'stomp';
      },
    },
  };
  return { ctx, handlers, ran, pages, state };
}

test('it needs the paging SDK, the shared tiles, the scene switches, the empty pages and the swipe', () => {
  assert.deepEqual([...NEEDS].sort(), [...ALL].sort());
});

test('a build without them is refused with the features it lacks', () => {
  const { ctx } = fakeCtx({ features: ['modes.replace', 'pages', 'tiles'] });
  assert.throws(() => activate(ctx), /commands\.params, footswitch\.defaults, slots, state\.rigSwitches, sceneSwitches, pages\.empty, swipePages/);
});

test('it takes paging and handles the four page commands', () => {
  const { ctx, handlers, pages } = fakeCtx();
  activate(ctx);
  assert.equal(pages.enabled, 1);
  assert.deepEqual(Object.keys(handlers).sort(), ['load-scene-page', 'load-stomp-page', 'page-left', 'page-right']);
});

test('page right and left step the stomp page through the pages there are and wrap by default', () => {
  const { ctx, handlers, pages } = fakeCtx({ page: 9 });
  activate(ctx);
  handlers['page-right']({ wrap: true });
  assert.equal(pages.stomp, 0);
  handlers['page-left']({});
  assert.equal(pages.stomp, 9, 'no params: wrap is on');
  handlers['page-left']();
  assert.equal(pages.stomp, 8);
});

test('without wrap, the ends stay put', () => {
  const { ctx, handlers, pages } = fakeCtx({ page: 9 });
  activate(ctx);
  handlers['page-right']({ wrap: false });
  assert.equal(pages.stomp, 9);
  pages.stomp = 0;
  handlers['page-left']({ wrap: false });
  assert.equal(pages.stomp, 0);
});

test('in Scene mode they page the scenes and leave the stomp page alone', () => {
  const { ctx, handlers, pages } = fakeCtx({ page: 1, scene: 0, viewMode: 'scene' });
  activate(ctx);
  handlers['page-right']({ wrap: true });
  assert.equal(pages.scene, 1);
  handlers['page-left']({ wrap: true });
  handlers['page-left']({ wrap: true });
  assert.equal(pages.scene, 9, 'before the first: the last');
  handlers['page-right']({ wrap: false });
  assert.equal(pages.scene, 9, 'without wrap the last page stays');
  assert.equal(pages.stomp, 1, 'the stomp page never moved');
});

test('they step among the navigable pages, not the empty page after the last used one', () => {
  // Pages 1-3 used: the bar shows 1-4, the steps go 1, 2, 3, 1.
  const { ctx, handlers, pages } = fakeCtx({ count: 4, navigable: 3 });
  activate(ctx);
  const seen = [];
  for (let i = 0; i < 4; i++) { handlers['page-right']({ wrap: true }); seen.push(pages.stomp); }
  assert.deepEqual(seen, [1, 2, 0, 1]);
  pages.stomp = 0;
  handlers['page-left']({ wrap: true });
  assert.equal(pages.stomp, 2, 'left of page 1: the last used page, not the empty one after it');
  handlers['page-right']({ wrap: false });
  assert.equal(pages.stomp, 2, 'without wrap: stays on the last used page');
});

test('in Scene mode they step among the navigable scene pages', () => {
  const { ctx, handlers, pages } = fakeCtx({ viewMode: 'scene', scenes: 3, navigableScenes: 2, count: 10, navigable: 10 });
  activate(ctx);
  handlers['page-left']({ wrap: true });
  assert.equal(pages.scene, 1);
  handlers['page-right']({ wrap: true });
  assert.equal(pages.scene, 0);
});

test('from a page past the last used one (tapped, or sent there), they step from it', () => {
  // Only pages 1-3 used, the player on page 7: the unit counts up to it.
  const { ctx, handlers, pages } = fakeCtx({ page: 6, count: 7, navigable: 7 });
  activate(ctx);
  handlers['page-left']({ wrap: true });
  assert.equal(pages.stomp, 5);
  pages.stomp = 6;
  handlers['page-right']({ wrap: true });
  assert.equal(pages.stomp, 0);
});

test('an Axion without ctx.pages.navigable: the steps use the count', () => {
  const { ctx, handlers, pages } = fakeCtx({ count: 4 });
  activate(ctx);
  assert.equal(pages.navigable, undefined);
  handlers['page-left']({ wrap: true });
  assert.equal(pages.stomp, 3);
});

test('one scene page (the unit not paged by Tenfold): nothing to page to', () => {
  const { ctx, handlers, pages } = fakeCtx({ scenes: 1, viewMode: 'scene' });
  activate(ctx);
  handlers['page-right']({ wrap: true });
  assert.equal(pages.scene, 0);
});

test('in every other mode they page the stomps, not the scenes', () => {
  for (const viewMode of ['rig', 'stomp', 'lyrics', 'daw', 'com.example/x']) {
    const { ctx, handlers, pages } = fakeCtx({ viewMode });
    activate(ctx);
    handlers['page-right']({ wrap: true });
    assert.equal(pages.stomp, 1, viewMode);
    assert.equal(pages.scene, 0, viewMode);
  }
});

test('Stomp Page opens Stomp mode, then the page asked for, clamped to the ten, whatever the pages shown', async () => {
  const { ctx, handlers, ran, pages } = fakeCtx({ viewMode: 'rig', count: 4, navigable: 3 });
  activate(ctx);
  await handlers['load-stomp-page']({ page: 3 });
  assert.deepEqual(ran, [['ui.open_mode_stomp', undefined]]);
  assert.equal(pages.stomp, 2);
  await handlers['load-stomp-page']({ page: 7 });
  assert.equal(pages.stomp, 6, 'a page past the ones shown: opened all the same');
  await handlers['load-stomp-page']({ page: 10 });
  assert.equal(pages.stomp, 9);
  await handlers['load-stomp-page']({ page: 14 });
  assert.equal(pages.stomp, 9, 'past the last page: the last page');
  await handlers['load-stomp-page']({});
  assert.equal(pages.stomp, 0, 'no page: page 1');
});

test('Scene Page opens Scene mode, then the scene page asked for, clamped to the ten, whatever the pages shown', async () => {
  const { ctx, handlers, ran, pages, state } = fakeCtx({ viewMode: 'stomp', scenes: 1, navigableScenes: 1 });
  activate(ctx);
  await handlers['load-scene-page']({ page: 5 });
  assert.deepEqual(ran, [['ui.open_mode_scene', undefined]]);
  assert.equal(state.viewMode, 'scene');
  assert.equal(pages.scene, 4);
  await handlers['load-scene-page']({ page: 11 });
  assert.equal(pages.scene, 9, 'past the last page: the last page');
  await handlers['load-scene-page']({ page: 'x' });
  assert.equal(pages.scene, 0, 'not a number: page 1');
  await handlers['load-scene-page']();
  assert.equal(pages.scene, 0, 'no params: page 1');
  assert.equal(pages.stomp, 0, 'the stomp page never moved');
});

test('the page is set after the mode opens', async () => {
  const { ctx, handlers, pages } = fakeCtx();
  const order = [];
  const run = ctx.commands.run;
  ctx.commands.run = async (id, args) => { await run(id, args); order.push(id); };
  const set = pages.set.bind(pages);
  pages.set = (kind, n) => { order.push(`set ${kind} ${n}`); return set(kind, n); };
  activate(ctx);
  await handlers['load-scene-page']({ page: 2 });
  assert.deepEqual(order, ['ui.open_mode_scene', 'set scene 1']);
});

test('without paging (another extension has it) the commands run and change nothing', async () => {
  const { ctx, handlers, pages } = fakeCtx({ owner: false });
  activate(ctx);
  handlers['page-right']({ wrap: true });
  await handlers['load-stomp-page']({ page: 2 });
  await handlers['load-scene-page']({ page: 2 });
  assert.equal(pages.stomp, 0);
  assert.equal(pages.scene, 0);
});
