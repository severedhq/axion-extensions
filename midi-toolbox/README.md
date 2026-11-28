# MIDI Toolbox

The source of MIDI Toolbox, an Axion extension published by Severed and available through Severed Cloud.
It is kept here as a complete, working example of an extension that adds a device that changes MIDI,
a custom touch panel for it, and a set of presets.

MIDI Toolbox sits in a chain in front of an instrument and changes the notes on their way there,
with four tools a note meets in turn: **Transpose**, **Random** (occasionally moves a note by an
interval you choose), **Scale** (keeps notes in a key, or swaps them for others) and **Velocity**
(changes how hard notes arrive). [README-player.md](README-player.md) is the player-facing
description that ships inside the extension.

## What it demonstrates

- **A MIDI through device.** The manifest declares `midiInput` and `midiOutput`, so the devices
  after it in its chain hear what it sends instead of what it heard. Audio passes through
  untouched.
- **An LV2 plugin built for Axion.** One `.so` that needs only libc and libm and exports only
  `lv2_descriptor`, so it loads whatever machine built it. `run()` never allocates, locks or
  makes a system call.
- **A host-agnostic core.** All the note logic is in `src/midi_toolbox_core.cpp`, which knows
  nothing about LV2; `src/midi_toolbox_lv2.cpp` is a thin wrapper around it.
- **Notes that never hang.** Each Note Off releases the pitches its Note On was sent at, even
  if a setting changed while the key was held, and two keys that land on one pitch share it.
- **Meters for a panel.** An LV2 output control port whose symbol starts with `meter_` reaches
  the panel as a meter: `meter_note_in` is read with `useMeterData('note_in', instanceId)`.
- **A custom panel split into components.** `device/ui/MidiToolbox.vue` draws the whole device
  area and is the only file that talks to the device: it reads and writes parameters through the
  device instance, drives the parameter dock's pages with `useParameterDock` and reads the
  meters. The pages and parts it imports take plain values as props and report touches as
  events, and the rules they share are plain JavaScript modules in `lib/`. Relative imports
  (`./pages/ScalePage.vue`, `../lib/scale.mjs`) load from the device's `ui/` folder; there is no
  build step.
- **Presets** in `device/presets/`, one JSON file each, with tags for the preset browser.

## Layout

```
extension.json          the extension's id, name, version, licence
image.png               the extension's Image
README-player.md        shipped in the zip as README.md
LICENSE                 MIT
device/                 becomes Devices/MIDI Toolbox/ in the zip
  manifest.json         the device: parameters, groups, panel, LV2 backend
  ui/MidiToolbox.vue    the panel: talks to the device, lays out the pages
  ui/NotePath.vue       the strip on top: MIDI IN, the four tools, MIDI OUT
  ui/SidePanel.vue      what the tool does, its switch, its readouts
  ui/pages/             one component per tool
  ui/parts/             the keyboard, the scale grid, the slot cards, the curve, the knobs
  ui/lib/               the panel's plain logic: parameters, scales, random shares, velocity
  presets/*.json        the presets
include/, src/          the core and the LV2 plugin
lv2/midi-toolbox.lv2/   the bundle's turtle files (ports, ranges, defaults)
tests/                  C++ tests of the core and the plugin; a check that the manifest,
                        ttl, presets and built binary agree
```

## Build, test and package

You need CMake 3.20 or newer, a C++20 compiler, the LV2 headers (`lv2-dev` on Debian and
Ubuntu, found through pkg-config), Python 3 and `readelf` (binutils). The plugin is built for
x86-64 Linux.

```
make            # build/midi-toolbox.lv2
make test       # build, then run the tests
make package    # test, then dist/com.severedinc.midi-toolbox/ and its zip
```

To try it, copy the folder `dist/com.severedinc.midi-toolbox/` (or the zip) into the
`Extensions` folder of your Axion's Content share. The device then shows in the device browser
under **MIDI**.

If you make your own extension from this one, give it your own extension id, device id, LV2
URI and name: ids are forever.

## Licence

MIT, see [LICENSE](LICENSE).
