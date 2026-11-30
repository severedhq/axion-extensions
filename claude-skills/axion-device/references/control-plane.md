# What the unit tells you

The unit's control plane is a WebSocket on port **9001**, reachable from any
machine on the same network, with no login step. Every unit answers to
`axion.local`; a unit on a network without mDNS is reached by its IP, shown
in Settings on the unit. The interface is documented in Axion's public API
docs; this page is the two messages a device builder needs.

## Envelope

Every message, both directions, travels in this envelope:

```json
{ "version": 2, "timestamp": 0, "messages": [ { "type": "<name>", "payload": { } } ] }
```

Replies arrive in the same envelope, one `messages` entry per answer, in the
order the requests were sent. The unit also sends unasked **broadcasts** on
the same connection (`meter_frame`, `rta_snapshot`, `tuner_snapshot`,
`param_changed`, `param_state_changed`); skip those when matching replies.
An answer of type `error` carries the reason in its payload.

## The two messages

1. `hello`, payload `{ "client": "<anything>", "protocol": 1 }`. Say this
   first; the unit answers with its own `hello`.
2. `device_list`, empty payload. The unit answers with every device it
   knows, grouped by category:

```json
{ "type": "device_list", "payload": { "categories": [
  { "name": "Distortion", "devices": [
    { "id": "user.vst3.windows.0123456789abcdef0123456789abcdef",
      "displayName": "Grit Box", "category": "Distortion", "vendorName": "...",
      "customUI": { "enabled": false },
      "presets": [ { "presetName": "Default", "...": "..." } ],
      "parameters": {
        "vst3.00000000": { "displayName": "Bypass", "type": "float", "min": 0, "max": 1, "default": 0, "increment": 1 },
        "vst3.00000001": { "displayName": "Drive", "type": "float", "min": 0, "max": 1, "default": 0.5 },
        "device.mix":    { "displayName": "Mix", "type": "float", "min": 0, "max": 1, "default": 1, "units": "%" }
      } } ] } ] } }
```

The answer is a few hundred kilobytes for a unit with many plugins and may
arrive in several WebSocket frames.

## What to keep

For each device: `id`, `displayName`, `category`, the preset names, and the
whole `parameters` map. The parameter **keys** are what a device folder's
UI and presets use; `displayName`, `min`, `max`, `default`, `increment`
(set for stepped parameters: switches, modes) and `units` tell you what
each one is. The `device.*` entries (`mix`, `gain`, `volume`) are added by
the unit to every device and are fine to leave to the encoder dock.

Save the answer as JSON in the working folder (`axion-devices.json`) so the
rest of the work, and later sessions, read it instead of asking the unit
again.

## Getting it

Use whatever the machine has. A WebSocket client is a few lines in Node 22+
(built-in `WebSocket`), Python 3 (standard library only; see
`examples/device-list-client.py` for a complete one), PowerShell
(`System.Net.WebSockets.ClientWebSocket`), or a tool such as `websocat`. If
nothing on the machine can open a WebSocket, say so and let the user decide
what to install; do not guess parameter keys from anything else.
