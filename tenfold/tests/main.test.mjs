// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// ui/main.js against a stand-in for the unit's ctx: which features it needs, that it takes paging,
// and what each page command does.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activate } from '../ui/main.js';

const ALL = ['modes.replace', 'commands.params', 'footswitch.defaults', 'pages', 'slots'];

function fakeCtx({ features = ALL, count = 3, page = 0, viewMode = 'stomp', owner = true } = {}) {
  const handlers = {};
  const ran = [];
  const pages = {
    stomp: page,
    count: { stomp: count, scene: 1 },
    enabled: 0,
    enable() { this.enabled++; return owner; },
    set(kind, n) {
      assert.equal(kind, 'stomp');
      if (!owner) return null;
      this.stomp = Math.min(this.count.stomp - 1, Math.max(0, n));
      return this.stomp;
    },
  };
  const ctx = {
    sdk: { has: (f) => features.includes(f) },
    pages,
    state: { viewMode },
    commands: {
      handle: (id, fn) => { handlers[id] = fn; return () => {}; },
      run: async (id, args) => { ran.push([id, args]); },
    },
  };
  return { ctx, handlers, ran, pages };
}

test('a build without the paging SDK is refused with the features it lacks', () => {
  const { ctx } = fakeCtx({ features: ['modes.replace', 'pages'] });
  assert.throws(() => activate(ctx), /commands\.params, footswitch\.defaults, slots/);
});

test('it takes paging and handles the three page commands', () => {
  const { ctx, handlers, pages } = fakeCtx();
  activate(ctx);
  assert.equal(pages.enabled, 1);
  assert.deepEqual(Object.keys(handlers).sort(), ['load-stomp-page', 'page-left', 'page-right']);
});

test('page right and left step the stomp page and wrap by default', () => {
  const { ctx, handlers, pages } = fakeCtx({ count: 3, page: 2 });
  activate(ctx);
  handlers['page-right']({ wrap: true });
  assert.equal(pages.stomp, 0);
  handlers['page-left']({});
  assert.equal(pages.stomp, 2, 'no params: wrap is on');
  handlers['page-left']();
  assert.equal(pages.stomp, 1);
});

test('without wrap, the ends stay put', () => {
  const { ctx, handlers, pages } = fakeCtx({ count: 3, page: 2 });
  activate(ctx);
  handlers['page-right']({ wrap: false });
  assert.equal(pages.stomp, 2);
  pages.stomp = 0;
  handlers['page-left']({ wrap: false });
  assert.equal(pages.stomp, 0);
});

test('in Scene mode the page commands leave the stomp page alone (scene pages come later)', () => {
  const { ctx, handlers, pages } = fakeCtx({ count: 3, page: 1, viewMode: 'scene' });
  activate(ctx);
  handlers['page-right']({ wrap: true });
  handlers['page-left']({ wrap: true });
  assert.equal(pages.stomp, 1);
});

test('in every other mode they page the stomps', () => {
  for (const viewMode of ['rig', 'lyrics', 'daw', 'com.example/x']) {
    const { ctx, handlers, pages } = fakeCtx({ count: 2, viewMode });
    activate(ctx);
    handlers['page-right']({ wrap: true });
    assert.equal(pages.stomp, 1, viewMode);
  }
});

test('Stomp Page opens Stomp mode, then the page asked for, clamped to the count', async () => {
  const { ctx, handlers, ran, pages } = fakeCtx({ count: 3, viewMode: 'rig' });
  activate(ctx);
  await handlers['load-stomp-page']({ page: 3 });
  assert.deepEqual(ran, [['ui.open_mode_stomp', undefined]]);
  assert.equal(pages.stomp, 2);
  await handlers['load-stomp-page']({ page: 9 });
  assert.equal(pages.stomp, 2, 'past the last page: the last page');
  await handlers['load-stomp-page']({});
  assert.equal(pages.stomp, 0, 'no page: page 1');
});

test('without paging (another extension has it) the commands run and change nothing', async () => {
  const { ctx, handlers, pages } = fakeCtx({ owner: false, count: 3 });
  activate(ctx);
  handlers['page-right']({ wrap: true });
  await handlers['load-stomp-page']({ page: 2 });
  assert.equal(pages.stomp, 0);
});
