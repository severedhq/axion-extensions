# A self-contained LV2 device with a drawn panel

The folder is the device: `manifest.json` names the LV2 bundle that sits beside
it and declares its parameters, `ui/Device.vue` draws the panel in CSS with no
image files, and `presets/` holds its presets.

The plugin itself is not here. Put the built bundle in the folder as
`my-verb.lv2/` (the name `backend.lv2.bundle` gives), and make the manifest's
`uri`, parameter keys and ranges equal to the bundle's `.ttl`.

`ui/Device.vue` is not tied to this plugin: it draws whatever `SECTIONS` lists,
so it is also the starting point for a drawn panel over a VST3, with
`vst3.<8 hex digits>` keys in place of the names used here.
