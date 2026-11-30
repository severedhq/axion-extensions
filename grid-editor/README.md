# Grid Rig Editor

This is a grid-based rig editor for Axion, the guitar amp modeler and muilt-fx unit by Severed. It replaces the factory rig editor with with a grid, wherein each chain is a row of slots (twelve, or 8 or 10 if you choose) between its IN and OUT, every block is the same size, and
everything is edited by dragging. 

![The Grid Rig Editor on Axion: chains of devices on a twelve-slot grid, with splits, merges and routing lines between them](screenshot.jpg)

This editor is for users who might find a grid-based editor more familiar and intuitive than the factory rig editor, and is also provided as a working example of an extension that takes over a built-in screen, for developers who wish to extend Axion.

Download the extension from Axion's "Cloud" tab on the library. Then switch it on/off in Settings > Extensions to change which editor is used. Plug & Play rigs keep their Stage view.

Tap Grid Rig Editor in Settings > Extensions to choose **Slots Per Row**: 8, 10 or 12 (the default). The grid lays itself out again at once, and each chain keeps its devices in order; fewer slots a row means bigger gaps between blocks and longer chains wrapping sooner.

## Using it

- **Add** a device by tapping an empty slot. The last row is always free for a new chain: putting
  something on it makes the chain.
- **Scroll** with a swipe up or down that starts anywhere, even on a block. To pick a block up,
  slide it sideways, or press and hold it and then drag it any way.
- **Move** a device by dragging it to an empty slot, **swap** it by dropping it on another device,
  or **insert** it by dropping it in the gap between two slots. A blue arrow above the drop point
  shows where it will go. Drag a device to the delete zone at the bottom to remove it.
- **Open** a device's settings with a tap; a double tap bypasses it.
- **Parallel paths:** drag a chain's IN or OUT onto a slot of any other chain. A Split (from an
  IN) or a Merge (into an OUT) appears just before that slot, and the lines show the result
  before you let go. The last, empty row works too: it becomes a new chain holding the Split or
  Merge (one made for a Merge carries only what is merged into it). A slot where the route would
  feed a chain's sound back into itself is not offered. Drag a routed IN or OUT back onto its own circle to put it back on
  its own jacks.
- **Longer chains:** a chain can have any number of slots. Past the end of a row it wraps onto the next one,
  joined by a line from an OUT at the end of one row to an IN at the start of the next.
  - Drag a chain's OUT onto another chain's IN, or that IN onto the first chain's OUT, to combine
    the two. The second chain's devices continue on the first one's next row, and the combined
    chain keeps the first chain's input and the second chain's output. A chain fed by a Split
    cannot be the second one.
  - Drag a chain's OUT onto the IN of the last, empty row to give it one more empty row of
    slots.
  - Drag the OUT or IN of a wrap back onto itself to separate the chain there: what follows
    becomes a chain of its own, on the same jacks.
- **Tidying up:** a Split or Merge nothing is connected to any more is removed, and so is a chain
  an edit leaves with no devices and nothing connected. A chain can be removed by dragging its IN
  to the delete zone once it is empty.
- **Stacks:** tap a Stack to open its grid. The top bar shows the Stack's name, its Settings and a
  close button; hold a dragged device over Main rig to take it out of the Stack, or over a Stack
  block to take it in.

Every edit is drawn as soon as you let go, and the grid stays as drawn while the unit applies it.
As with any rig edit, save the rig to keep the changes.

## What it demonstrates

- **Taking over a built-in screen.** `extension.json` declares a screen and a command that
  `overrides` `ui.open_mode_rig`, so every way of opening Rig mode (the mode button, a footswitch)
  opens the grid instead. If the screen fails, the built-in editor shows in its
  place.
- **A new look over the built-in editing rules.** `ui/GridEditor.vue` wraps its grid in the SDK's
  `RigEditorSurface`. The surface keeps the editor's own behaviour (the device browser, checks,
  undo on failure) and hands the grid an `editor` object: the rig's chains and devices to draw,
  and actions to call (`move`, `remove`, `add`, `routeEndpoint`, `joinChains`, `separateChain`
  and so on). The grid only draws and handles gestures.
- **Drawing the result first.** While an action is on its way to the unit, the grid draws the
  rows it expects back (worked out in `ui/lib/plan.mjs`), so nothing flickers between the drop
  and the unit's answer.
- **Logic apart from the component.** The rules (lines, what each edit leads to, and which
  routes would loop) are plain modules that take the rows as arguments, so they are tested
  without a browser or a unit.
- **Touch gestures without a library.** Press and hold to pick something up, drag, and drop:
  pointer events, a drop target found under the finger, and auto-scroll near the top and
  bottom. The grid scrolls itself on a swipe that starts on a block (blocks are
  `touch-action: none`), so the browser never takes over a touch that is about to be a drag.
- **Settings drawn by the unit.** `extension.json` declares `slotsPerRow` under `settings`; the unit
  draws it on the extension's page in Settings > Extensions and stores it. `ui/GridEditor.vue` reads
  `ctx.settings.values.slotsPerRow`, which is reactive, so the grid follows a change at once (an
  older unit without settings gets twelve).
- **The shell's top bar.** Inside a Stack the grid puts its own title, Settings and close button
  in the top bar.

## Layout

```
extension.json      the extension's id, name, version, licence, its setting, its screen and Rig mode command
LICENSE             MIT
ui/GridEditor.vue   the screen: the rig editor surface around the grid
ui/GridCanvas.vue   the grid: rows, wraps, routing lines and every gesture
ui/GridBlock.vue    one device or Stack block
ui/lib/lines.mjs    which line a column is drawn on (for 8, 10 or 12 slots a line), and each line's slots
ui/lib/plan.mjs     the rows after each edit, drawn while the unit applies it
ui/lib/routing.mjs  whether a route would feed a chain back into itself
tests/              node --test suites for the three modules
```

There is no build step: Axion compiles the `.vue` files when the screen is first shown, and
the components import the plain modules in `ui/lib/` by relative path. Run the tests with
`node --test` in this folder (Node 18 or newer).

## Installing

Zip the folder's contents with `extension.json` at the root of the archive and copy the zip into the unit's `Content/Extensions/`, or copy the folder there as it is. Then switch it on in Settings > Extensions. The Axion version it needs is in `requires` in `extension.json`.

## License

MIT. See [LICENSE](LICENSE).
