# Tenfold

Tenfold extends Axion's scene and stomp modes to support 100 scenes and 100 stomps, in ten pages of ten.
Each stomp page is a full set of the unit's ten controls (knobs A to E pressed, footswitches 1 to 5),
so a rig can hold up to ten complete stomp layouts, and ten pages of scenes.

Examples: Organize scenes by song, create a unique virtual pedal board per page.

Download the extension from Axion's "Cloud" tab in the Library, then switch it on or off in
Settings > Extensions. With Tenfold turned off, rigs retain their pages but only the first page
will be viewable in the factory mode.

## Using it

- **Pagination** The page bar above the tiles has numbered buttons for each page, with a + button
  to add a new page. 
- **Stomp mode** shows the stomp page in effect, with the unit's own tiles at their usual size.
- **Scene mode** shows a scene page the same way, similarly paginated.
- **Change page** with a numbered button, or swipe the screen left/right.
- **Hold knob A** for the previous page and **hold knob B** for the next one.
- **Page selection remains in effect** throughout Axion, until you change pags or load a rig.
- **Switch assignments** support paginated switches. "Switch 1" becomes "Page {n} > Switch 1".
- **Footswitch actions** are added to support page navigation.
- **Saving:** as with any rig edit, save the rig to keep new scenes and assignments.

## For developers: What it demonstrates

- **Replacing built-in modes.** `extension.json` declares two screens and commands that
  `override` `ui.open_mode_scene` and `ui.open_mode_stomp`, so every way into Scene or Stomp mode
  (the mode buttons, Cycle View, a footswitch) shows Tenfold's view under the unit's own top bar and
  mode buttons. If a screen fails, the built-in view shows in its place.
- **Drawing and behaving exactly as the unit does.** The views draw the unit's own tiles,
  `UIStompTile` (with `useStompTiles`) and `UISceneTile`, so that labels, hold bars, device art, scene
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
