# The screen, the loader, and the SDK

## Geometry

The unit's touch screen is 1768 × 828. The unit draws a 100 px bar across the
top (device name, presets, navigation) and gives the device the rest: the
device area is **1768 × 728 px**, rendered 1:1, so author at those pixels
with full-bleed artwork of exactly that size and controls positioned
absolutely over it.

The unit also draws the **encoder dock** over the bottom **110 px** of the
device area: five parameter readouts bound to the five physical encoders
under the screen, swipeable to further pages. It is translucent, so artwork
may continue beneath it, but nothing touchable goes below y ≈ 570: a control
closer than about 48 px to the dock gets touches meant for it taken by the
dock, which opens the parameter editor.

```
y=0    ┌──────────────────────────────────────────┐
       │  device area, yours: 1768 × 728          │
       │                                          │
y≈570  │  ........ last touchable row ........... │
y≈618  ├──────────────────────────────────────────┤
       │  encoder dock, the unit's: 110 px        │
y=728  └──────────────────────────────────────────┘
```

Touch rules, because this is played standing up, often with a pick in hand:

- Knobs 110–160 px across. Buttons and switches at least 120 px wide and
  64 px tall, with 10 px or more between neighbours.
- No text under **20 px**. If the real pedal's legends are tiny, scale them
  up; the panel is the stage version of the pedal, not a photograph of it.
- Labels over artwork stay readable with stacked text shadows
  (`text-shadow: 0 0 4px #000, 0 0 8px #000, 0 2px 2px #000`), never a box
  or gradient behind the text.
- Nothing pops up: no toasts, alerts or notifications. State lives in the
  panel: an LED, a lit switch, a value under a knob.
- Keep styles to the component: `<style scoped>`, or every selector under
  the root class (the starter does the latter so it can restyle the shared
  knob).

## How the UI loads

The UI is one Vue 3 single-file component shipped as the raw `.vue`. When a
player opens the device, the unit fetches the file and compiles it on the
spot; there is no build step, no npm, no `index.js`, no imports from
packages. If the file fails to compile, the unit shows its generic parameter
list instead and logs the error to the developer console (visible from the
desktop app), never on the screen.

The manifest points at it:

```json
"customUI": { "enabled": true, "path": "ui/MyDevice.vue" }
```

The component receives two props:

```js
const props = defineProps({ instanceId: String, deviceInfo: Object });
```

`instanceId` identifies this instance of the device in the rig (a rig may
hold two). `deviceInfo` carries the device's `id`, `displayName` and
`parameters`: an array of `{ id, displayName, min, max, type, default, unit,
increment, options }` with the same keys the unit's device list reported.
`increment` is set for a stepped parameter, and `options` (`[{ value, label }]`)
for one that is a list of choices. Use the keys (`vst3.00000003`), never
display names.

A panel may be split over several files: `import Page from './pages/Page.vue'`
and `import { scale } from './lib/scale.mjs'` load from the folder's `ui/`,
again with no build step. Only relative imports, `'vue'` and `'axionSDK'`
resolve.

Artwork lives in the folder's `ui/` and is referenced by its path on the
unit, which includes the folder's exact name and place:

```html
<img src="/Content/Devices/Lead Stage/ui/panel.jpg" class="panel" />
```

In a category folder or inside an extension the path is longer
(`packaging.md` has the table). Keep it in one constant.

Prepare the panel at 1768 × 728 (crop or letterbox a photo; JPEG for photos,
PNG where transparency is needed). A second image with the LED dark makes a
bypass crossfade cheap: draw it on top and fade `opacity` 0 → 1.

With no artwork, draw the panel in CSS: a dark metal or painted-enclosure
gradient, the shared knob's own body with its arc ring, labels above, the
device's name in a 36–48 px display face. Plain and legible beats clever.
`examples/lv2-device/ui/Device.vue` is such a panel: it lists the parameter
keys in sections and draws a knob, a switch or a row of choice buttons for
each from what `deviceInfo` says about it. One row holds about eight
controls; beyond that use two rows of smaller knobs, or pages. A drawn panel
has no image paths, so it keeps working wherever the folder is put.

## The `axionSDK` module

Import from `'axionSDK'`; the unit provides it to the compiled component.

```js
import { useDeviceInstance, useParameterDock, useMeterData, useHardware, pushLedLayer } from 'axionSDK';
```

### Parameters: `useDeviceInstance`

```js
const device = useDeviceInstance(props.instanceId);

device.getParameter(key)            // current value, or undefined
device.setParameter(key, value)     // reaches the audio engine within milliseconds
device.getParameterMetadata(key)    // { min, max, default, units, ... }
device.getStateProperty(key)        // non-numeric state, e.g. NAM's model path
```

Read inside a `computed` so the panel follows presets, encoders and
footswitches; write from the control's event:

```js
const drive = computed(() => device.getParameter('vst3.00000003') ?? 0.5);
function setDrive(v) { device.setParameter('vst3.00000003', v); }
```

Ranges come from `getParameterMetadata`, not from assumptions: VST3
parameters are `0..1`, LV2 and Axion's own devices use real units (NAM's
`input_level` is `-20..20` dB).

Every device also has `device.bypassed` (`1` = bypassed, the footswitch
writes it), `device.mix`, `device.gain` and `device.volume`, added by the
unit. A panel usually draws the bypass and leaves the other three to the
dock.

### The shared knob: `UIKnob`

Available by tag name, no import. It draws an indicator and optionally an
arc ring, handles drag and touch, and gives the knob the unit's
**tap-to-assign** gesture: a quick tap (no drag) opens the assignment screen
where the player binds the parameter to a footswitch, encoder or expression
pedal. That is why `parameter` must be the parameter key.

```vue
<UIKnob class="knob knob-drive" parameter="vst3.00000003" :size="150"
  :indicator-length="48" :indicator-offset="2" :hit-padding="24"
  :model-value="drive" :min="driveMeta.min" :max="driveMeta.max"
  @change="e => setDrive(e.value)" />
```

- `size`: diameter of the painted cap in artwork pixels; position the knob
  so its bounding square sits on the cap.
- `@change` fires with `{ value }` in `min..max`.
- Over a photo of a real knob, hide the drawn body and keep the indicator
  (`.knob-arc, .knob-base { display: none }`), as the starter does. Without
  artwork, leave the body and ring on.
- `disabled` greys it out and swallows input; use it for a control that
  does not apply in the current mode rather than removing it, so the panel
  does not jump.

Switches and buttons are plain elements with `@click` writing `0` or `1`.

### The encoder dock: `useParameterDock`

The dock binds the five encoders to five parameters per page and owns the
encoder LEDs. By default it lists every numeric parameter in the unit's
order, plus Mix, Gain and Volume. A panel's only job is to put its own
knobs first so the physical encoders match what the player sees:

```js
useParameterDock(() => props.instanceId, {
  first: ['vst3.00000003', 'vst3.00000004', 'vst3.00000005', 'vst3.00000002', 'device.mix'],
});
```

Everything not in `first` follows on later pages; `null` leaves an encoder
empty; nested arrays pin whole pages of five. The manifest can declare the
same list as `customUI.parameterPages` when the UI has no code reason to
compute it. An `order` function receives the list after `first` and returns
the final order, for dropping a parameter the panel replaces (a plugin's own
Mix in favour of `device.mix`, say).

None of Axion's forty factory device UIs write encoder code; the dock does
it. Reach past it only for a device whose whole point is a different
encoder behaviour (a looper's transport, a tuner), by passing `false`:
the dock hides, the encoders are yours, and you take on everything below.

### Hardware, when you have taken it over: `useHardware`, `pushLedLayer`

```js
const hw = useHardware();
const stopRotate = hw.onEncoderRotate(encoderId, (e) => { /* e.delta: ± pulses; 96 per revolution */ });
const stopButton = hw.onEncoderButton(encoderId, (e) => { /* e.pressed */ });
const stopPedal  = hw.onAnalogValue((e) => { /* expression pedal, e.value 0..4095 raw */ });
hw.setEncoderLeds([{ encoder_id: 0, r, g, b }]);
onUnmounted(() => { stopRotate(); stopButton(); stopPedal(); });
```

Encoders are numbered 0–4 left to right. Each `on*` call returns the
function that removes it; call those in `onUnmounted`, because the
subscriptions are not tied to the component. `scaleEncoderValue(current,
delta, min, max)` and `scaleEncoderValueStepped` turn pulses into parameter
movement at the speed the rest of the unit uses.

LEDs are shared, so writing them goes through ownership:
`pushLedLayer('my-device', restore)` returns a handle whose `setEncoderLed`
and `setEncoderLeds` only take effect while the layer is on top; when the
layer is released (`handle.release()` on unmount) the previous owner's
`restore` repaints. Encoder LEDs are ids 0–4. Footswitch LEDs (5–9) belong
to the rig's footswitch assignments and are not a device panel's to paint.

### Meters: `useMeterData`

`useMeterData('in')` and `useMeterData('out')` return the device's input and
output peak level as a reactive number (linear, 1.0 = 0 dBFS), updated about
16 times a second.

An LV2 can add meters of its own: an output control port whose symbol starts
with `meter_` reaches the panel under the rest of its name, so the port
`meter_gain_reduction` is read with
`useMeterData('gain_reduction', props.instanceId)`, in whatever unit the
plugin writes. Publish only what a panel draws. A VST3's output values do not
reach the panel, and nor does anything a plugin's own editor draws from inside
(a spectrum, a waveform); a device built on a VST3 has `in` and `out` only.
Omit meters by default.

## Checking it

There is no local preview; the first render is on the unit. Keep the first
version to artwork, the chosen knobs and bypass, copy it over, open the
device, then iterate from a photo of the screen: a saved `.vue` is recompiled
the next time the device is opened. If the generic list appears instead of the panel, the component
did not compile; the desktop app's developer console has the error.
