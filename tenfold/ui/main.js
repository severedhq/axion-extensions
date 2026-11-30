// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Tenfold's start: take paging (ctx.pages) and handle the page commands. The Stomp and Scene views
// (StompView.vue, SceneView.vue) replace Stomp and Scene mode through the `stomp-mode` and
// `scene-mode` commands in extension.json, and the knob A / B holds are declared there too
// (footswitchDefaults), so none of them needs code here.

import { pageFromParam, steppedPage } from './lib/paging.mjs';

// What this build of Axion has to offer for Tenfold to work (docs/extensions spec, ctx.sdk.has).
export const NEEDS = [
  'modes.replace', 'commands.params', 'footswitch.defaults', 'pages', 'slots',
  'tiles', 'state.rigSwitches', 'sceneSwitches', 'pages.empty', 'swipePages',
];

export function activate(ctx) {
  const missing = NEEDS.filter((feature) => !ctx.sdk.has(feature));
  if (missing.length) {
    throw new Error(`Tenfold needs a newer Axion: this build does not provide ${missing.join(', ')}`);
  }

  // True when Tenfold pages the unit; false while an extension higher in Settings › Extensions
  // has paging (Tenfold gets it if that one stops). Either way the commands below are handled:
  // without paging, ctx.pages.set does nothing.
  ctx.pages.enable();

  // In Scene mode the scene pages; everywhere else the stomp page, which is what the controls run
  // in every mode.
  const step = (dir) => (params) => {
    const wrap = params?.wrap !== false;
    const kind = ctx.state.viewMode === 'scene' ? 'scene' : 'stomp';
    const to = steppedPage(ctx.pages[kind], ctx.pages.count[kind], dir, wrap);
    if (to !== null) ctx.pages.set(kind, to);
  };
  ctx.commands.handle('page-left', step(-1));
  ctx.commands.handle('page-right', step(1));

  // The mode (Tenfold's, through the override), then the page asked for (1 to 10).
  const loadPage = (kind, command) => async (params) => {
    await ctx.commands.run(command);
    ctx.pages.set(kind, pageFromParam(params?.page ?? 1, ctx.pages.count[kind]));
  };
  ctx.commands.handle('load-stomp-page', loadPage('stomp', 'ui.open_mode_stomp'));
  ctx.commands.handle('load-scene-page', loadPage('scene', 'ui.open_mode_scene'));
}
