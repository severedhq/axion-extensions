# Tenfold

Tenfold gives an Axion rig up to 100 stomps, in pages of ten, for Axion, the guitar amp modeler
and multi-fx unit by Severed. Each page is a full set of the unit's ten controls (knobs A to E
pressed, footswitches 1 to 5), so a rig can hold ten complete stomp layouts and switch between
them on the fly. Scene pages (up to 99 scenes) come in a later version.

> The Image (`image.png`) is a placeholder until the real artwork is made.

Download the extension from Axion's "Cloud" tab in the Library, then switch it on or off in
Settings > Extensions. With Tenfold off, rigs keep every page; the unit's own Stomp view shows
page 1.

## Using it

- **Stomp mode** shows the stomp page in effect. Its page bar has a numbered button for each page
  (the current one lit), then **+** to add a page after the last one and **-** to remove the last
  page. Removing a page that holds any assignment asks first. A rig starts with one page and holds
  up to ten.
- **Change page** with a numbered button, the **<** and **>** buttons at the screen's edges, or
  a sideways swipe across the tiles. The edges and swipes wrap around.
- **Hold knob A** for the previous page and **hold knob B** for the next one, in every mode but
  Scene mode. A hold the rig itself assigns to knob A or B wins over these.
- **The page is in effect everywhere.** The controls run the page Stomp mode shows, in Rig mode
  too, until you change page or load a rig. Loading a rig (the same one again included) goes back
  to page 1. The page itself is never saved.
- **The Switches screen** edits the page in effect. A page bar above the controls changes it, and
  the title names the page (Footswitches › Page 3 › Switch 2).
- **Footswitch actions** (under Tenfold in the action list): Page Left and Page Right (with Wrap
  Around), and Stomp Page, which opens Stomp mode on a page.
- **Saving:** the number of pages is kept in the rig, so a blank page survives a save. As with any
  rig edit, save the rig to keep added or removed pages and new assignments.

Holding a footswitch with a momentary action across a page change still lets go of what it
pressed.

## What it demonstrates

- **Replacing a built-in mode.** `extension.json` declares a screen and a command that `overrides`
  `ui.open_mode_stomp`, so every way into Stomp mode (the mode button, Cycle View, a footswitch)
  shows Tenfold's view under the unit's own top bar and mode buttons. If the screen fails, the
  built-in Stomp view shows in its place.
- **Drawing exactly what the unit draws.** `ui/StompView.vue` builds its tiles from the helpers the
  built-in Stomp view uses, exported by `axionSDK`: `describeSwitchAction`, `holdSummary`,
  `stompBypassDeviceInfo`, the scene colours, the control icons and the song strip.
- **Paging through the SDK.** `ctx.pages` keeps the page and the page counts in the unit, so the
  unit's own screens, footswitches and LEDs follow the page with no help from the extension.
- **Commands with params** (`wrap`, `page`), and **default bindings** (`footswitchDefaults`) that
  sit below the rig's own assignments.
- **A place on a built-in screen.** `ui.slots` puts `ui/PageBar.vue` on the Switches screen.
- **Logic apart from the components.** Page arithmetic, wrapping, telling a swipe from a tap and
  whether the last page holds anything are plain functions in `ui/lib/paging.mjs`, tested
  without a browser or a unit.

## Layout

```
extension.json      the id, name, version, licence, the Stomp screen, commands, holds and slot
LICENSE             MIT
image.png           the extension's Image (placeholder)
ui/main.js          takes paging and handles Page Left, Page Right and Stomp Page
ui/StompView.vue    Stomp mode: the page bar, < >, swipes and the tiles
ui/PageNumbers.vue  the numbered page buttons
ui/PageBar.vue      the page bar on the Switches screen
ui/lib/paging.mjs   page steps, wrap, swipes, what a page holds
tests/              node --test suites for paging.mjs and main.js
```

There is no build step: Axion compiles the `.vue` files when they are first shown. Run the tests
with `node --test` in this folder (Node 22 or newer).

## Installing

Zip the folder's contents with `extension.json` at the root of the archive and copy the zip into
the unit's `Content/Extensions/`, or copy the folder there as it is. Then switch it on in
Settings > Extensions. The Axion version it needs is in `requires` in `extension.json`.

## License

MIT. See [LICENSE](LICENSE).
