// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Tenfold's start: take paging (ctx.pages) and handle the page commands. The Stomp view
// (StompView.vue) replaces Stomp mode through the `stomp-mode` command in extension.json, and the
// knob A / B holds are declared there too (footswitchDefaults), so neither needs code here.

import { pageFromParam, steppedPage } from './lib/paging.mjs';

// What this build of Axion has to offer for Tenfold to work (docs/extensions spec, ctx.sdk.has).
const NEEDS = ['modes.replace', 'commands.params', 'footswitch.defaults', 'pages', 'slots'];

export function activate(ctx) {
  const missing = NEEDS.filter((feature) => !ctx.sdk.has(feature));
  if (missing.length) {
    throw new Error(`Tenfold needs a newer Axion: this build does not provide ${missing.join(', ')}`);
  }

  // True when Tenfold pages the unit; false while an extension higher in Settings › Extensions
  // has paging (Tenfold gets it if that one stops). Either way the commands below are handled:
  // without paging, ctx.pages.set does nothing.
  ctx.pages.enable();

  const step = (dir) => (params) => {
    const wrap = params?.wrap !== false;
    if (ctx.state.viewMode === 'scene') {
      // Scene mode pages the scenes. Phase 2 (scene pages) fills this in; until then the knob
      // holds do nothing in Scene mode.
      return;
    }
    // Everywhere else the stomp page: it is what the controls run in every mode.
    const to = steppedPage(ctx.pages.stomp, ctx.pages.count.stomp, dir, wrap);
    if (to !== null) ctx.pages.set('stomp', to);
  };
  ctx.commands.handle('page-left', step(-1));
  ctx.commands.handle('page-right', step(1));

  // Stomp mode (Tenfold's, through the override), then the page asked for, clamped to the count.
  ctx.commands.handle('load-stomp-page', async (params) => {
    await ctx.commands.run('ui.open_mode_stomp');
    ctx.pages.set('stomp', pageFromParam(params?.page ?? 1, ctx.pages.count.stomp));
  });
}
