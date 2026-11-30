---
name: axion-device
description: Give a VST3 or LV2 plugin its own touch-screen UI on Axion. Interviews the developer or player (where the plugin is, how to package it, which parameters matter, how the panel should look), then writes the device folder (manifest, a Vue single-file panel, presets) ready to drag onto the Axion share, with the plugin bundled in, beside it, or wrapped as an extension. Use this whenever someone wants a custom or native-looking UI for their VST or LV2 on Axion, wants to replace a plugin's own editor with an Axion panel, skin a commercial VST, make presets for a plugin, turn a NAM capture into a pedal or amp with its own panel, or asks about Axion device folders, manifests, custom UIs, parameter docks, encoders or Content/Devices, even if they do not say "device" or "skill".
---

# Axion device builder

A plugin dropped into `Content/Devices/` on an Axion's share works as it is,
with the plugin's own editor or a generic parameter list. This skill adds what
Axion's own devices have: a panel drawn for the unit's touch screen, the right
knobs on the five encoders, presets, a name and a category.

The result is a **device folder**. Nothing is compiled and nothing is
installed: the player drags the folder onto the share, the device is in the
device browser a few seconds later, and changing it is the same drag again.

```
<Name>/
├── manifest.json        who this device is, and which plugin makes its sound
├── ui/<Name>.vue        the panel: one Vue single-file component, shipped as source
├── ui/*.jpg|png         artwork the panel draws (optional)
├── presets/*.json       presets (optional)
├── resources/           files presets or the plugin need: captures, IRs, licences
└── <plugin>.vst3|.lv2   the plugin itself, when it travels in the folder
```

References, each read when its step is reached:

- `references/packaging.md`: the three shapes the folder ships in, and what
  each manifest looks like.
- `references/device-folder.md`: everything the unit reads from the folder.
- `references/screen-and-sdk.md`: the screen, how the panel loads, the SDK.
- `references/control-plane.md`: asking the unit what is installed.

Examples: `examples/starter/` is a panel over a photo of hardware, borrowing an
installed plugin. `examples/lv2-device/` is a self-contained LV2 device with a
panel drawn in CSS; its panel serves a VST3 as well. `examples/device-list-client.py` is one working client for
the unit's device list, there to show the protocol, not to dictate the tool.

## How to run it

This is an interview followed by a build. The person may know plugins well and
Axion not at all, so lead: ask, propose, then write.

- Ask one topic at a time, in the order below. Where the client has a
  multiple-choice question tool, use it for the choices and put the
  recommended one first; otherwise ask in plain text.
- Never ask what the files or the unit can tell you. Look first (the working
  folder, a path they gave, the unit's device list), then confirm what you
  found instead of asking.
- Skip a question the person has already answered, including in the message
  that started the skill.
- Propose, do not quiz: "these seven parameters on the panel, the rest on the
  encoder pages" beats "which parameters do you want?".
- Before writing the panel, show the plan in a few lines (shape, id, the
  controls and where they sit) and get a yes.

## The interview

### 1. "Where can I find your plugin?"

Three answers, and what each means:

- **It is on my Axion** (dropped into `Content/Devices/`, or installed by a
  vendor's installer). The unit's device list has everything; go to step 2.
- **It is a file here** (a `.lv2` folder or a `.vst3`). Read it to learn its
  kind:
  - a folder with `manifest.ttl`: an LV2;
  - a `.vst3` folder with `Contents/x86_64-linux/`: a Linux VST3;
  - a `.vst3` folder with `Contents/x86_64-win/`, or a single `.vst3` file:
    a Windows VST3. Axion runs these too.
- **It is source code here.** Find the build output and treat it as the file
  case. Read the source for what the plugin *is* (what each parameter does,
  which belong together, what the author calls them); that shapes the panel.
  Do not take parameter keys from it.

Also settle whether an Axion is on the network now (`axion.local`, or the IP
shown in Settings on the unit). It decides how the parameters are read, and
whether the result can be tried today.

### 2. Read the parameters

A panel addresses parameters by exact keys, and they come from one of two
places:

- **The unit's device list** (`references/control-plane.md`), for any plugin
  that is on the unit. Save the answer as `axion-devices.json` in the working
  folder; later steps and later sessions read that file. If the plugin is not
  on the unit yet, have the user drop it into `Content/Devices/` (the unit
  imports it within a minute) and ask again. A commercial plugin with an
  installer is installed from the unit's own installer flow first.
- **An LV2's `.ttl` files**, with no unit at all: each control input port is a
  parameter whose key is the port's `lv2:symbol`, with the port's minimum,
  maximum and default in real units.

A VST3's keys are `vst3.<8 hex digits>`, the plugin's compiled parameter ids.
Frameworks generate those (JUCE hashes the parameter's string id), so neither
the source nor the plugin's own UI tells you the key; only the unit does. A
VST3 with no unit to ask means stopping here: say so, and offer to continue
once the plugin is on a unit.

Show the user what was found: the plugin's name, its id on the unit, how many
parameters.

### 3. "How would you like to package it?"

Read `references/packaging.md`. Offer only the shapes that fit the plugin, the
recommended one first:

| Plugin | Recommended | Also possible |
|---|---|---|
| Their own LV2 | **One folder with the plugin inside**: one device, nothing else needed | Panel folder beside the plugin; extension |
| Their own VST3, Linux or Windows build | **One folder with the plugin inside** | Panel folder beside the plugin; extension |
| A plugin that is not theirs to hand out, a vendor-installed one, or Axion's NAM | **Panel folder** | Panel folder inside an extension |

Say what each means for the person in a sentence: the folder with the plugin
inside is one drag and one device; a panel folder leaves the plugin where it
is, can be added later without touching it, and the browser then lists the
plugin and the new device; an extension is one zip that installs itself and
can be published on Severed Cloud.

### 4. What the device is

- **Name**, and the folder's name with it. Artwork paths contain the folder
  name, so it is chosen once.
- **Id**: reverse-DNS under a name the user controls (`com.jane.my-verb`).
  Never the plugin's id, never under `com.severedcircuits.`, `com.severed.`,
  `axion.`, `core.`, `user.` or `factory.`. Rigs record it, so it does not
  change once people use the device.
- **Category**: Amp, Cab, Distortion, Overdrive, Fuzz, Boost, Compressor,
  Dynamics, EQ, Filter, Modulation, Delay, Reverb, Pitch, Instrument, MIDI,
  Vocals, Utility, Plugins. Players scroll by category; propose the plugin's
  real kind.

### 5. "Which parameters do you want to include?"

Propose a split of the plugin's parameters, then let the user move things:

- **On the panel:** what a player reaches for while playing. Five to eight
  controls read well; past twelve, group them into sections or pages.
- **First on the encoders:** the same controls in the same left-to-right
  order, so the five physical encoders match what is drawn.
- **Left off:** everything else. Nothing is lost: every parameter stays on the
  encoder dock's later pages and in the unit's parameter list.

Say how each chosen parameter will be drawn, from what the list says about it:
a knob for a continuous value, a switch for two positions, a row of buttons
for a short list of choices. A plugin's own bypass, mix and output usually
give way to the unit's (`device.bypassed`, `device.mix`, `device.volume`),
which the footswitches and the mixer already drive.

### 6. "Any design preferences for your UI?"

Ask for what exists rather than for adjectives:

- **A photo or render** of hardware, or a screenshot of the plugin's own
  editor to echo. A photo of a real panel is the strongest start: the UI is
  drawn over it.
- **Otherwise a drawn panel:** colours (or a brand to match), dark or light,
  plain or skeuomorphic, how the controls group, a logo file.
- **Anything the plugin's editor shows that must survive:** a meter, a curve,
  a mode display. Check `references/screen-and-sdk.md` for what a panel can
  read before promising it.

With no preferences, choose: a dark drawn panel in the plugin's own colours,
controls grouped as its editor groups them.

### 7. Presets

Offer, do not insist. If wanted, each in the player's words ("big dark hall,
long tail"), which you translate into values. Always ship a `Default`.

## The build

Read `references/device-folder.md` and `references/screen-and-sdk.md`, then:

1. **`manifest.json`** in the chosen shape (`references/packaging.md`).
2. **`ui/<Name>.vue`**, from `examples/starter/ui/Device.vue` (over artwork)
   or `examples/lv2-device/ui/Device.vue` (drawn). Real keys only. Lay the
   panel out for 1768 × 728 with every touchable thing above the encoder dock.
3. **`customUI.parameterPages`** (or `useParameterDock` in the panel): the
   panel's controls first, in panel order.
4. **`presets/Default.json`**, and the others. `deviceId` is the folder's id.
   VST3 values are 0–1 whatever the plugin's editor displays; LV2 values are
   real units. Tell the user presets are a starting point: tuned by ear on the
   unit and saved there.
5. **The plugin**, when it travels in the folder: copy the built `.lv2` or
   `.vst3` into the folder under the name the manifest gives.
6. **For an extension:** hand the folder to the axion-extension skill, which
   writes `extension.json`, the Image and the zip. It is a separate skill; if
   it is not installed, say so, and deliver the device folder, which works on
   its own in `Content/Devices/` and can be wrapped in an extension later.

Write the folder into the working directory, under the exact name it will have
on the unit. If the share is mounted on this machine and the user says so,
copy it there; otherwise tell them where the folder is and where it goes.

## Hand it over

Tell the user, briefly:

- **What to drag where**: the folder into `Content/Devices/` (for a panel
  folder, with the plugin if it is not on the unit yet), or the zip into
  `Content/Extensions/`.
- **What they will see**: the device in the browser under its category,
  within seconds, or after about a minute the first time for a folder that
  carries a VST3; and for a panel folder, the plugin's own entry still beside
  it.
- **How to read a failure**, because the unit shows no error messages. Not in
  the browser: the manifest did not parse, or the plugin it names is not
  installed. There, but with the generic parameter list: the `.vue` did not
  compile; the desktop app's developer console has the error.
- **How to change it**: edit, drag again. A saved `.vue` is recompiled the
  next time the device is opened.

There is no preview off the unit, so the first version is checked on the
screen. Ask for a photo of it, then adjust positions and sizes from the photo.

To share the device: zip the folder so the zip holds `<Name>/manifest.json`.
For a panel folder, say which plugin it needs.

## Easy to get wrong

- **Two ids.** `backend.device.id` is the plugin's, from the unit. The
  manifest's `id` and every preset's `deviceId` are the folder's own.
- **Keys are exact strings.** `vst3.00000003`, not `vst3.3`, not the display
  name. An LV2 key is the port symbol, not the port's name.
- **`params` only for an LV2 in the folder.** A panel folder and a folder
  carrying a VST3 leave `params` out and take the plugin's; a folder carrying
  an LV2 declares them, equal to the `.ttl`.
- **A plugin in the folder and the same one bare beside it are two entries.**
  Once the folder is in, the bare copy goes.
- **An extension wraps the device folder, it does not replace it.** The
  plugin stays in the device folder under `Devices/`, with the same manifest.
  A Windows program is accepted there only as part of that `.vst3`, on the
  unit and on Severed Cloud alike.
- **Artwork paths follow the folder.** Renaming the folder, putting it in a
  category folder, or wrapping it in an extension changes them
  (`references/packaging.md`).
- **Nothing touchable near the dock.** The bottom 110 px of the device area
  belongs to the unit's encoder dock; a touch there opens the parameter
  editor.
- **Silence on failure.** Axion shows no notifications. A missing UI means the
  generic list; a bad preset is simply absent.
