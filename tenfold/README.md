# Tenfold

Tenfold gives an Axion rig 100 scenes and 100 stomps, in ten pages of ten, for Axion, the guitar
amp modeler and multi-fx unit by Severed. Each stomp page is a full set of the unit's ten controls
(knobs A to E pressed, footswitches 1 to 5), so a rig can hold ten complete stomp layouts and switch
between them on the fly. Each scene page puts ten more scenes under the same ten controls.

> The Image (`image.png`) is a placeholder until the real artwork is made.

Download the extension from Axion's "Cloud" tab in the Library, then switch it on or off in
Settings > Extensions. With Tenfold off, rigs keep every page; the unit's own Stomp and Scene
views show page 1, and with a scene of a later page in effect no scene tile is lit.

## Using it

- **The pages you use, and one more.** The page bar above the tiles has a numbered button for
  every page up to the last one with something on it, then one empty page, the current one lit (up
  to ten). Page 1 is always there, so a rig with nothing on its pages shows page 1 and a **+**. A page with nothing on it (no switch
  assignment on a stomp page, no scene stored on a scene page) is drawn faint, with a dashed
  outline: an empty page between used ones keeps its place. The empty page at the end is a faint
  **+** after the numbers, and is how you start the next one: tap it and fill it, and a new **+**
  appears after it. The numbered pages stay centred (the **+** sits outside the centring), so the
  bar shifts a little when a page comes or goes.
- **Stomp mode** shows the stomp page in effect, with the unit's own tiles at their usual size.
- **Scene mode** shows a scene page the same way. Page 1 holds scenes 1 to 10, page 2 scenes 11
  to 20, and so on up to page 10 (scenes 91 to 100), one per control, as the unit's own Scene mode
  (where footswitch 5 is scene 10). The knobs and footswitches apply the scenes on screen, and their
  LEDs show the scenes' colours, the one in effect bright. Tapping the scene in effect, or pressing
  its control, goes back to Rig Default. A tile's pencil names and colours its scene. Rig Default
  is also the Base button of the top bar's scene popup.
- **Change page** with a numbered button, or swipe the tiles sideways: the grid follows your finger
  and settles on the next or previous page, as the parameter dock does. A swipe stops at page 1 and
  at the last page with something on it; the empty page after it is a tap away only. On a page past
  that (you tapped it, or a Stomp Page or Scene Page action sent you there), the bar and the swipe
  reach it until you leave it.
- **Hold knob A** for the previous page and **hold knob B** for the next one: in Scene mode the
  scene pages, in every other mode the stomp pages. Like a swipe they skip the empty page at the
  end, and they wrap around: left of page 1 is the last page with something on it. A hold the rig
  itself assigns to knob A or B wins over these.
- **The page is in effect everywhere.** The controls run the page Stomp mode shows, in Rig mode
  too, until you change page or load a rig. Loading a rig (the same one again included) goes back
  to page 1, for stomps and scenes. The pages shown are never saved; stomp and scene pages are
  separate.
- **The Switches screen** edits the page in effect. A page bar above the controls changes it (the
  same buttons, empty pages faint), and the title names the page (Footswitches › Page 3 ›
  Switch 2).
- **Footswitch actions** (under Tenfold in the action list): Page Left and Page Right (with Wrap
  Around; scene pages in Scene mode, stomp pages elsewhere), Scene Page, which opens Scene mode on a
  page, and Stomp Page, which opens Stomp mode on a page (any of the ten, empty or not). The
  unit's own Change Scene reaches every scene: its picker pages while Tenfold is on, and has a Base
  button for Rig Default.
- **Saving:** as with any rig edit, save the rig to keep new scenes and assignments. There is
  nothing to add or remove: the pages shown follow what is on them.

Holding a footswitch with a momentary action across a page change still lets go of what it
pressed.

## What it demonstrates

- **Replacing built-in modes.** `extension.json` declares two screens and commands that
  `override` `ui.open_mode_scene` and `ui.open_mode_stomp`, so every way into Scene or Stomp mode
  (the mode buttons, Cycle View, a footswitch) shows Tenfold's view under the unit's own top bar and
  mode buttons. If a screen fails, the built-in view shows in its place.
- **Drawing and behaving exactly as the unit does.** The views draw the unit's own tiles,
  `UIStompTile` (with `useStompTiles`) and `UISceneTile`, so labels, hold bars, device art, scene
  colours, taps and pencils match the built-in views. `useSceneSwitches` gives Scene mode's
  footswitches and LEDs to the scene page on screen, and lets go whenever another screen is in
  front. The page row is the unit's `UIPageNumbers`, `ctx.pages.count` pages with their `empty`
  ones from `emptyStompPages` / `emptyScenePages`, and the swipe is the unit's `UISwipePages`, the
  same swipe as the parameter dock, over `ctx.pages.navigable` pages.
- **Paging through the SDK.** `ctx.pages` keeps the page and the page counts in the unit (the
  pages a bar shows, and the pages a swipe or step moves among), so the unit's own screens,
  footswitches and LEDs follow the page with no help from the extension.
- **Commands with params** (`wrap`, `page`), and **default bindings** (`footswitchDefaults`) that
  sit below the rig's own assignments.
- **A place on a built-in screen.** `ui.slots` puts `ui/PageBar.vue` on the Switches screen.
- **Logic apart from the components.** The page steps and wrapping of the commands are plain
  functions in `ui/lib/paging.mjs`, tested without a browser or a unit.
- **Only the SDK.** Everything goes through `ctx` and `axionSDK`: the rig is read from
  `ctx.state.rig`, the Switches screen opens through Open Switches with `{ switch }`.

## Layout

```
extension.json      the id, name, version, licence, the two screens, commands, holds and slot
LICENSE             MIT
image.png           the extension's Image (placeholder)
ui/main.js          takes paging and handles Page Left, Page Right, Scene Page and Stomp Page
ui/SceneView.vue    Scene mode: the scene tiles of the page shown, and its switches and LEDs
ui/StompView.vue    Stomp mode: the stomp tiles of the page in effect
ui/PagedGrid.vue    what both share: the page bar and the swipe between pages
ui/PageBar.vue      the page bar on the Switches screen
ui/lib/paging.mjs   page steps and wrap for the commands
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
