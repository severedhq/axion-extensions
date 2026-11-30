# Packaging: three shapes

A custom UI reaches the unit in one of three shapes. All three are plain
folders the player drags onto the unit's share; none needs a build step or an
installer, and the `ui/` and `presets/` inside are the same files in each.

| | A. Panel folder | B. Device folder with the plugin inside | C. Extension |
|---|---|---|---|
| Holds | `manifest.json`, `ui/`, `presets/` | the same, plus the plugin (`.lv2` or `.vst3`) | A or B inside `Devices/`, plus `extension.json` |
| Plugin | already on the unit, or dropped beside it | travels in the folder | in the device folder (B) or already on the unit (A) |
| Works for | every plugin, vendor-installed ones included | LV2, Linux VST3, Windows VST3 | the same as A and B |
| Goes into | `Content/Devices/` | `Content/Devices/` | `Content/Extensions/`, or Severed Cloud |
| Device browser shows | the plugin **and** the new device | one device | as A or B |
| Install the UI later, on its own | yes | no, it is one thing | yes |

Pick with the user. What usually decides:

- **Their own plugin, LV2 or VST3, a Windows build included:** B. One folder,
  one device, and nothing depends on what else is on the unit.
- **A plugin that is not theirs to hand out, or that a vendor's installer put
  on the unit, or Axion's NAM:** A. The plugin stays exactly as it is
  installed and the panel is added beside it, now or months later, without
  touching the plugin.
- **A panel to offer for a plugin people already have:** A.
- **Publishing on Severed Cloud, or one file that installs itself:** C.

## A. Panel folder

```
Content/Devices/
├── MyVerb.vst3            the plugin, dropped in as usual (or vendor-installed)
└── My Verb/               the panel folder
    ├── manifest.json      backend.device -> the plugin's id on the unit
    ├── ui/MyVerb.vue
    └── presets/Default.json
```

```json
{
  "id": "com.jane.my-verb",
  "displayName": "My Verb",
  "vendorName": "Jane",
  "category": "Reverb",
  "version": "1",
  "defaultPreset": "Default",
  "backend": { "device": { "id": "user.vst3.windows.ffeeddccbbaa99887766554433221100" } },
  "customUI": { "enabled": true, "path": "ui/MyVerb.vue" }
}
```

`params` is left out: the device inherits every parameter of the plugin under
the keys the unit already uses.

The plugin's id on the unit comes from the unit's device list
(`control-plane.md`). It is the same on every unit, which is what lets a panel
folder be shared:

- VST3: `user.vst3.windows.<class id>` for a Windows build,
  `user.vst3.native.<class id>` for a Linux build. The class id is the 32 hex
  digits compiled into the plugin, lower case.
- LV2: `user.lv2.<name>.<hash>`, where `<name>` is the plugin URI in lower case
  with every run of other characters turned into `_` (ends trimmed, at most 80
  characters) and `<hash>` is the SHA-256 of the exact URI in hex.
- Axion's own devices: their manifest id, e.g.
  `com.severedcircuits.neural_amp_modeler`.

Order does not matter. A panel folder whose plugin is missing is hidden, not
broken, and appears the moment the plugin is there. So "plugin first, panel
later", "both at once" and "panel waiting for the plugin" all work.

To hand both over together, zip the plugin and the panel folder side by side
at the top of the zip. The receiver unzips into `Content/Devices/` and both
land at the top level. Do not wrap them in one more folder: the first folder
under `Content/Devices/` is read as a category name, and the panel's artwork
paths would change with it.

What the player sees: two entries, the plugin under the category the unit gave
it (with its own editor or the generic parameter list) and the new device
under the category the manifest names. Rigs saved with the new device name its
id, so deleting the panel folder marks those rigs' device as missing; the
plugin's own entry is unaffected.

## B. Device folder with the plugin inside

The plugin sits in the folder beside `manifest.json`, and the folder is one
device in the browser. The manifest differs by plugin format.

### A VST3 inside

```
Content/Devices/My Verb/
├── manifest.json      backend.vst3 -> the plugin below
├── MyVerb.vst3        the plugin: a Linux or Windows build, a bundle folder
│                      or a single Windows file, exactly as it would be dropped
├── ui/MyVerb.vue
└── presets/Default.json
```

```json
{
  "id": "com.jane.my-verb",
  "displayName": "My Verb",
  "vendorName": "Jane",
  "category": "Reverb",
  "version": "1",
  "defaultPreset": "Default",
  "backend": { "vst3": { "path": "MyVerb.vst3" } },
  "customUI": { "enabled": true, "path": "ui/MyVerb.vue" }
}
```

That is the whole manifest. The unit imports the plugin for the folder, as it
would if the `.vst3` were dropped in on its own, and the device takes the
plugin's parameters under their `vst3.<8 hex digits>` keys; so `params` is left
out. The plugin does not get an entry of its own.

- `path` names the `.vst3` inside the folder, at any depth, never outside it.
- A file holding more than one plugin needs `"classId": "<32 hex digits>"`
  beside `path`, naming the one this device is.
- The keys the panel and presets use still come from the unit's device list.
  Either the plugin was dropped in bare before (same plugin, same keys), or
  drop the folder with only `manifest.json` and the plugin first, ask the
  unit, then add `ui/` and `presets/`.
- The first time, the device takes longer to appear than an edit does: the
  unit waits until the files have been still for 15 seconds, then copies and
  examines the plugin. Allow a minute; a Windows build can take a few. After
  that, changes to `ui/`, `presets/` and the manifest show within seconds.
- If the same plugin is also in `Content/Devices/` as a bare `.vst3`, the
  browser lists both; remove the bare copy once the folder is in.

### An LV2 inside

```
Content/Devices/My Verb/
├── manifest.json      backend.lv2 -> the bundle below, and the parameters
├── my-verb.lv2/       the built bundle: .ttl files and the .so
├── ui/MyVerb.vue
└── presets/Default.json
```

```json
{
  "id": "com.jane.my-verb",
  "displayName": "My Verb",
  "vendorName": "Jane",
  "category": "Reverb",
  "version": "1",
  "audio": { "channels": "stereo" },
  "defaultPreset": "Default",
  "backend": {
    "lv2": {
      "bundle": "my-verb.lv2",
      "uri": "https://jane.example/lv2/my-verb",
      "audio_config": "stereo",
      "audio_inputs": 2,
      "audio_outputs": 2
    }
  },
  "params": {
    "decay": {
      "sourcePortURI": "https://jane.example/lv2/my-verb#decay",
      "type": "float", "min": 0.1, "max": 20, "default": 2.5,
      "unit": "s", "displayName": "Decay"
    },
    "freeze": {
      "sourcePortURI": "https://jane.example/lv2/my-verb#freeze",
      "type": "boolean", "min": 0, "max": 1, "default": 0,
      "displayName": "Freeze"
    },
    "mode": {
      "sourcePortURI": "https://jane.example/lv2/my-verb#mode",
      "type": "enum", "min": 0, "max": 2, "default": 0,
      "enumValues": ["Room", "Hall", "Plate"], "displayName": "Mode"
    }
  },
  "customUI": { "enabled": true, "path": "ui/MyVerb.vue", "parameterPages": ["decay", "device.mix"] }
}
```

Here the manifest declares the parameters, because no installed plugin is
there to inherit them from. Write one entry per control **input** port of the
plugin's `.ttl`:

- The key is the port's `lv2:symbol`, exactly. The UI and presets use the same
  key.
- `sourcePortURI` is the plugin URI, `#`, the symbol.
- `min`, `max` and `default` are the port's `lv2:minimum`, `lv2:maximum` and
  `lv2:default`, in the plugin's real units. They must equal the `.ttl`;
  nothing checks it, and a mismatch shows as a wrong knob range.
- `type`: `float`; `integer` for an `lv2:integer` port; `boolean` for
  `lv2:toggled` (0 and 1); `enum` for `lv2:enumeration`, with `enumValues`
  listing the scale-point labels in value order from `min`.
- `unit` and `displayName` are what the player reads.

Audio, atom and control **output** ports get no entry. `audio` and the
`audio_*` fields say mono (`"mono"`, 1, 1) or stereo (`"stereo"`, 2, 2).

A plugin that takes or sends MIDI adds `"midiInput": true` and/or
`"midiOutput": true`; one with an `lv2:isSideChain` input adds
`"sidechainInput": true`.

What the bundle must be: built for x86-64 Linux, and able to load on a machine
that has none of the build machine's libraries. Link everything but libc and
libm statically.

If the same plugin was dropped into `Content/Devices/` as a bare `.lv2`
before, remove that copy once the folder is in; otherwise the browser lists
the bare plugin as well.


## C. Extension

```
com.jane.my-verb/               zip this folder
├── extension.json
├── image.png
├── README.md
└── Devices/
    └── My Verb/                shape A or shape B, unchanged
```

An extension is a folder with an `extension.json`, travelling as one zip:
copied into `Content/Extensions/` it installs itself, and uploaded to Severed
Cloud it is offered to every Axion owner after review. The axion-extension
skill, a separate skill from this one, writes `extension.json`, the Image and
the zip; hand the finished device folder to it. Without that skill, stop at
the device folder: it installs as it is, and can be wrapped later.

The device folder is the one that works alone in `Content/Devices/`, with
the same manifest and the plugin in the same place; an extension is not
another way to install a device, only a wrapper around the folder. What
changes for it:

- Its artwork is served from
  `/Content/Extensions/<extension id>/Devices/<Name>/ui/...`.
- Its device id sits under the extension id (`com.jane.my-verb.device`).
- A VST3 must be in a device folder with a manifest. A bare `.vst3` put
  straight into `Devices/` is a device on the share but not in an extension;
  a bare `.lv2` is a device in both.
- Programs: Linux x86-64 inside a `.lv2` or `.vst3` bundle, and a Windows
  program only as part of the `.vst3` the device folder carries. Severed
  Cloud applies the same rule to uploads.

## Where artwork paths come from

A panel refers to its images by the folder's path below the share's root, so
the path is decided by the shape and the folder's name:

| Where the folder sits | Path of `ui/panel.jpg` |
|---|---|
| `Content/Devices/My Verb/` | `/Content/Devices/My Verb/ui/panel.jpg` |
| `Content/Devices/Reverb/My Verb/` | `/Content/Devices/Reverb/My Verb/ui/panel.jpg` |
| in an extension | `/Content/Extensions/com.jane.my-verb/Devices/My Verb/ui/panel.jpg` |

Keep the path in one constant at the top of the `.vue`, and tell the user the
folder must keep its name and place. A panel drawn in CSS with no image files
has no such tie and works wherever the folder is put.
