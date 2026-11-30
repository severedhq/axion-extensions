# The device folder

A third-party device is a folder under `Content/Devices/` on the unit's SMB
share. The unit watches that tree: a new or changed folder is read within
seconds, a deleted folder's device disappears. Nothing is copied anywhere;
the folder is the installed device. Its name is part of the artwork and
resource paths, so choose it once.

```
Content/Devices/<Name>/
├── manifest.json
├── ui/
│   ├── <Name>.vue
│   └── panel.jpg, panel-off.jpg, ...
├── presets/
│   ├── Default.json
│   └── <preset>.json
├── resources/
│   └── captures, IRs, licence text, ...
└── <plugin>.vst3|.lv2   only when the plugin travels in the folder
```

The folder comes in two forms, which differ only in `backend` and `params`:
a **panel folder** borrows a plugin that is installed on the unit, and a
**self-contained folder** carries its plugin, a VST3 or an LV2.
`packaging.md` has the manifests in full, and how either is wrapped in an
extension. The manifest below is a panel folder.

Field names in every JSON file are camelCase. Unknown fields are ignored, so
`description` or notes may be added anywhere.

## manifest.json

```json
{
  "id": "com.jane.lead-stage",
  "displayName": "Lead Stage",
  "vendorName": "Jane",
  "category": "Amp",
  "version": "1",
  "defaultPreset": "Default",
  "backend": { "device": { "id": "user.vst3.windows.00112233445566778899aabbccddeeff" } },
  "customUI": {
    "enabled": true,
    "path": "ui/LeadStage.vue",
    "parameterPages": ["vst3.00000002", "vst3.00000003", "vst3.00000004", "vst3.00000005", "device.mix"]
  }
}
```

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | The folder's own id, reverse-DNS, unique on the unit. Never the plugin's id, never under `com.severedcircuits.`, `com.severed.`, `axion.`, `core.`, `user.` or `factory.`. Rigs saved with this device record this id, so it does not change once people use it. |
| `displayName` | yes | Shown in the device browser and the top bar. |
| `vendorName` | no | Shown with the device. |
| `category` | yes | One of the unit's categories (SKILL.md step 4). |
| `version` | yes | String or integer. Bump it when the folder changes in a way players should notice. |
| `defaultPreset` | no | Name (without `.json`) of the preset loaded when the device is added to a rig. |
| `backend` | yes | Panel folder: `{ "device": { "id": "<installed plugin's id>" } }`, the device uses that plugin's audio. Self-contained folder: `{ "vst3": { "path": "<plugin>.vst3" } }` or `{ "lv2": { "bundle", "uri", ... } }`, naming the plugin in the folder (`packaging.md`). |
| `params` | see right | Panel folder, and a folder carrying a VST3: **leave it out.** The device then has every parameter of the plugin under the keys the unit uses for it; declaring `params` would replace that set. A folder carrying an LV2: required, one entry per control input port (`packaging.md`). |
| `customUI` | no | `enabled` and `path` to the `.vue` inside the folder. `parameterPages` pins parameters to the front of the encoder dock (screen-and-sdk.md). |

A panel folder's plugin may be a VST3 (Windows or Linux build), an LV2, or one
of Axion's own devices, most usefully NAM, `com.severedcircuits.neural_amp_modeler`.
If it is not installed the device is hidden rather than shown broken, and
appears as soon as the plugin is there.

## presets/*.json

One file per preset; the file name is free, the preset's name is inside.

```json
{
  "presetName": "Edge of breakup",
  "deviceId": "com.jane.lead-stage",
  "version": 2,
  "params": {
    "vst3.00000002": 0.55,
    "vst3.00000003": 0.7,
    "vst3.00000004": 0.4,
    "device.mix": 1.0
  },
  "metadata": {
    "author": "Jane",
    "description": "Rhythm sound: just breaking up under a hard pick, cleans up from the guitar volume.",
    "tags": { "category": ["Amp"], "type": ["Tube", "Amp Head"] }
  }
}
```

- `deviceId` is the **folder's** id, the same as the manifest's `id`.
- `version` is `2`.
- `params` are keyed by the parameter keys from the unit's device list. A
  parameter left out keeps whatever value it had, so include every one the
  preset cares about and loading it is a known state.
- **Values.** VST3 parameters are normalized `0.0`–`1.0` on Axion whatever
  the plugin's own UI displays; `min`/`max` in the device list confirm the
  range for each key. Stepped parameters (`increment` set: switches, modes)
  take their step values, a two-position switch `0` or `1`. LV2 and Axion's
  own devices use real units; NAM's `input_level` is dB.
- `metadata` is free-form; `author`, `description` and `tags` are shown by
  the unit's preset browser.

Presets in the folder are read-only on the unit, like factory presets. When
a player edits one and saves, the unit stores their copy separately, so
replacing the folder with a new version never touches a player's tweaks.

## resources/

Files the presets or the plugin need that are not UI artwork: NAM captures,
impulse responses, licence text, documentation. Layout is free. Presets
reference a file by its full path on the unit:

```json
"params": {
  "model": "Content/Devices/Green Drive/resources/drive-noon.nam",
  "input_level": 0.0,
  "bass": 0.0, "mid": 0.0, "treble": 0.0
}
```

That is how a NAM capture becomes a device of its own: the folder borrows
NAM (`backend.device` → `com.severedcircuits.neural_amp_modeler`), each
preset points its `model` parameter at a capture in `resources/`, and the
UI shows the two or three knobs the real pedal had. The unit's model browser
does not list files inside device folders; they belong to this device and
leave with it. Artwork the UI draws goes in `ui/`, because only `ui/` is
served to the screen.

NAM's parameters, for reference: `model` (path), `input_level` (dB),
`bass`, `mid`, `treble` (0 is flat) with their `*_freq` centres, `hpf_freq`,
`lpf_freq`, `squish`, and `model_param_1..10` for captures trained with
knobs.

## Install, update, remove

- **Install:** copy the folder into `Content/Devices/` on the share. The
  device is in the browser within seconds.
- **Update:** replace the folder (or just the changed files). A changed
  `.vue` is recompiled the next time the device is opened; manifest and
  presets are re-read on rescan. Keep the `id`; rigs point at it.
- **Remove:** delete the folder. Rigs that used the device show it as
  missing until the folder returns, and nothing else on the unit is
  affected; the player's own saved presets for it stay in their own space.

## Sharing

Zip the folder so the archive contains `<Name>/manifest.json`, not a loose
`manifest.json`, and share the zip. The receiver unzips into
`Content/Devices/` keeping the folder name, since the `.vue` and the presets
refer to it in their paths. A panel folder needs its plugin on the receiving
unit; say which one, or put the plugin beside the folder in the zip
(`packaging.md`). For one zip that installs itself, or to publish on Severed
Cloud, wrap the folder in an extension (`packaging.md`, shape C).
