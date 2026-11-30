// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Tenfold's start: take paging (ctx.pages) and handle the page commands. The Stomp and Scene views
// (StompView.vue, SceneView.vue) replace Stomp and Scene mode through the `stomp-mode` and
// `scene-mode` commands in extension.json, and the knob A / B holds are declared there too
// (footswitchDefaults), so none of them needs code here.

import { MAX_PAGES, pageFromParam, steppedPage } from './lib/paging.mjs';

// What this build of Axion must offer in order for Tenfold to work (see docs/extensions spec, ctx.sdk.has).
export const NEEDS = [
  'modes.replace', 'commands.params', 'footswitch.defaults', 'pages', 'slots',
  'tiles', 'state.rigSwitches', 'sceneSwitches', 'pages.empty', 'swipePages',
];

export function activate(ctx) {
  const missing = NEEDS.filter((feature) => !ctx.sdk.has(feature));
  if (missing.length) {
      throw new Error(`Womp, womp! Tenfold needs a newer Axion version.`);
  }

  // True when Tenfold pages the unit; false while an extension higher in Settings › Extensions
  // has paging (Tenfold gets it if that one stops). Either way, the commands below are handled:
  // without paging, ctx.pages.set will just do a whole lot of nothing.
  ctx.pages.enable();

  // Number of navigable pages: basically all of them, minus the empty ones on the right.
  const navigable = (kind) => ctx.pages.navigable?.[kind] ?? ctx.pages.count[kind];

  // Page Left / Page Right: scene pages in Scene mode, stomp pages everywhere else.
  const step = (dir) => (params) => {
    const wrap = params?.wrap !== false;
    const kind = ctx.state.viewMode === 'scene' ? 'scene' : 'stomp';
    const to = steppedPage(ctx.pages[kind], navigable(kind), dir, wrap);
    if (to !== null) ctx.pages.set(kind, to);
  };
  ctx.commands.handle('page-left', step(-1));
  ctx.commands.handle('page-right', step(1));

  // Opens the scene or stomp mode, then jumps to the page asked for (even an empty one).
  const loadPage = (kind, command) => async (params) => {
    await ctx.commands.run(command);
    ctx.pages.set(kind, pageFromParam(params?.page ?? 1, MAX_PAGES));
  };
  ctx.commands.handle('load-stomp-page', loadPage('stomp', 'ui.open_mode_stomp'));
  ctx.commands.handle('load-scene-page', loadPage('scene', 'ui.open_mode_scene'));
}
