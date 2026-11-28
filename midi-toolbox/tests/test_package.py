# SPDX-FileCopyrightText: 2026 Severed Inc.
# SPDX-License-Identifier: MIT

"""Check the manifest, the LV2 bundle's ttl, the presets and the built binary.

Usage: test_package.py <this extension's source folder> <built midi-toolbox.lv2 bundle>
"""
import ctypes
import json
import pathlib
import re
import subprocess
import sys

root, bundle = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
preset_dir = root / "device" / "presets"
manifest = json.loads((root / "device" / "manifest.json").read_text())
assert manifest["id"] == "com.severedcircuits.midi-toolbox"
assert manifest["category"] == "MIDI" and manifest["audio"]["channels"] == "stereo"
assert manifest["version"] == 2
# An LV2 device: the bundle sits in the device folder under the name the
# manifest gives it.
URI = "https://severedcircuits.com/axion/lv2/midi-toolbox"
lv2 = manifest["backend"]["lv2"]
assert set(manifest["backend"]) == {"lv2"}, manifest["backend"]
assert lv2 == {"bundle": "midi-toolbox.lv2", "uri": URI, "audio_config": "stereo",
               "audio_inputs": 2, "audio_outputs": 2}, lv2
assert bundle.name == lv2["bundle"], bundle
# MIDI in and out: a through device, whose output replaces its chain's stream.
assert manifest["midiInput"] is True and manifest["midiOutput"] is True
# Never read as the audio Transpose on a chain block.
assert manifest["blockName"] == "MIDI Tools"
assert "transpose" not in manifest["blockName"].lower()

# The parameter contract (index order = the core's Param, and the panel's).
NOTE_KEYS = ["c", "cs", "d", "ds", "e", "f", "fs", "g", "gs", "a", "as", "b"]
NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
SHIFTS = [12, -12, 7, -7, 5, -5, 3, -3]
expected = [("semitones", "integer", -12, 12, 0), ("octave", "integer", -3, 3, 0), ("random_on", "boolean", 0, 1, 0)]
for n in range(1, 9):
    expected += [(f"random_{n}_on", "boolean", 0, 1, 0), (f"random_{n}_shift", "integer", -24, 24, SHIFTS[n - 1]),
                 (f"random_{n}_chance", "integer", 0, 100, 10)]
expected.append(("scale_on", "boolean", 0, 1, 0))
expected += [(f"scale_{k}", "enum", 0, 11, pc) for pc, k in enumerate(NOTE_KEYS)]
expected += [("velocity_on", "boolean", 0, 1, 0), ("velocity_drive", "integer", -100, 100, 0),
             ("velocity_compress", "integer", -100, 100, 0), ("velocity_out_low", "integer", 1, 127, 1),
             ("velocity_out_high", "integer", 1, 127, 127)]
params = manifest["params"]
assert list(params) == [e[0] for e in expected], list(params)
for index, (key, kind, lo, hi, default) in enumerate(expected):
    p = params[key]
    assert "index" not in p, key
    assert p["sourcePortURI"] == f"{URI}#{key}", key
    assert (p["type"], p["min"], p["max"], p["default"]) == (kind, lo, hi, default), key
    assert p["displayName"] and p["description"], key
    if kind == "enum":
        assert p["enumValues"] == NOTE_NAMES, key
        assert p["displayName"] == NOTE_NAMES[NOTE_KEYS.index(key[len("scale_"):])] + " plays", key
for key in ["semitones"] + [f"random_{n}_shift" for n in range(1, 9)]:
    assert params[key]["unit"] == "st", key
for key in [f"random_{n}_chance" for n in range(1, 9)] + ["velocity_drive", "velocity_compress"]:
    assert params[key]["unit"] == "%", key

# The generic list: four groups in tool order, every param in exactly one.
groups = manifest["ui"]["groups"]
assert [g["displayName"] for g in groups] == ["Transpose", "Random", "Scale", "Velocity"]
grouped = [k for g in groups for k in g["params"]]
assert grouped == list(params), grouped

# The custom panel: one dock page per tile, in tile order.
custom = manifest["customUI"]
assert custom["enabled"] is True and custom["path"] == "ui/MidiToolbox.vue"
pages = custom["parameterPages"]
assert pages == [
    ["semitones", "octave", None, None, None],
    ["random_1_shift", "random_1_chance", None, None, None],
    ["scale_c", None, None, None, None],
    ["velocity_drive", "velocity_compress", "velocity_out_low", "velocity_out_high", None],
], pages
assert all(k in params for page in pages for k in page if k)


def nearest(pc, scale):
    """The scale class nearest pitch class pc, a tie going down."""
    best = None
    for s in scale:
        d = (s - pc) % 12
        if d >= 6:
            d -= 12
        if best is None or abs(d) < abs(best) or (abs(d) == abs(best) and d < best):
            best = d
    return (pc + best) % 12


assert (preset_dir / (manifest["defaultPreset"] + ".json")).is_file()
presets = sorted(preset_dir.glob("*.json"))
assert len(presets) == 12, presets
names = set()
TYPES = {"Transpose", "Random", "Scale", "Velocity"}
for path in presets:
    preset = json.loads(path.read_text())
    assert preset["deviceId"] == manifest["id"] and preset["version"] == 2, path
    assert list(preset["params"]) == list(params), path
    for key, meta in params.items():
        value = preset["params"][key]
        assert isinstance(value, int) and meta["min"] <= value <= meta["max"], (path, key)
    tags = preset["metadata"]["tags"]
    assert tags["category"] == ["MIDI"] and tags["type"] and set(tags["type"]) <= TYPES, path
    assert preset["metadata"]["description"], path
    names.add(preset["presetName"])
    values = preset["params"]
    # A scale map sends each class outside the scale (the classes that play
    # themselves) to the nearest one in it, a tie going down.
    if values["scale_on"]:
        mapping = [values[f"scale_{k}"] for k in NOTE_KEYS]
        scale = [pc for pc in range(12) if mapping[pc] == pc]
        assert scale and all(mapping[pc] == nearest(pc, scale) for pc in range(12)), (path, mapping)
assert len(names) == len(presets), "preset names must differ"
for stem in ("default", "octave-up", "octave-down", "whole-step-down"):
    assert (preset_dir / f"{stem}.json").is_file(), stem
default = json.loads((preset_dir / "default.json").read_text())
assert default["params"] == {key: meta["default"] for key, meta in params.items()}


# The ttl: one port block per lv2:port, read as text (no RDF library
# needed). Each parameter is the control input of the same index and
# symbol, with the manifest's range and default; then the meters, audio and
# MIDI ports of include/midi_toolbox_lv2.hpp.
ttl = (bundle / "midi-toolbox.ttl").read_text()
assert ttl == (root / "lv2/midi-toolbox.lv2/midi-toolbox.ttl").read_text(), "the built bundle has the source ttl"
assert f"<{URI}>" in ttl and "lv2:requiredFeature urid:map ;" in ttl
assert ttl.count("lv2:requiredFeature") == 1, "urid:map is the only required feature"
blocks = re.findall(r"\[\n\s+(a lv2:(?:Input|Output)Port.*?)\n    \]", ttl, re.S)
ports = {}
for block in blocks:
    index = int(re.search(r"lv2:index (\d+) ;", block).group(1))
    symbol = re.search(r'lv2:symbol "([^"]+)"', block).group(1)
    number = lambda name: (lambda m: float(m.group(1)) if m else None)(re.search(rf"lv2:{name} (-?[\d.]+)", block))
    ports[index] = {"symbol": symbol, "head": block.split(";")[0].strip(), "min": number("minimum"), "max": number("maximum"),
                    "default": number("default"), "block": block}
assert sorted(ports) == list(range(58)), sorted(ports)
for index, (key, meta) in enumerate(params.items()):
    port = ports[index]
    assert port["symbol"] == key and port["head"] == "a lv2:InputPort , lv2:ControlPort", (index, port["symbol"])
    assert (port["min"], port["max"], port["default"]) == (meta["min"], meta["max"], meta["default"]), key
    assert "lv2:integer" in port["block"], key
    assert ("lv2:toggled" in port["block"]) == (meta["type"] == "boolean"), key
    if meta["type"] == "enum":
        labels = re.findall(r'rdfs:label "([^"]+)" ; rdf:value (\d+)', port["block"])
        assert [(l, int(v)) for l, v in labels] == [(l, v) for v, l in enumerate(meta["enumValues"])], key
METERS = ["note_count", "note_in", "note_out", "velocity_in", "velocity_out", "random_slot", "held"]
for n, meter in enumerate(METERS):
    port = ports[len(params) + n]
    assert port["symbol"] == f"meter_{meter}" and port["head"] == "a lv2:OutputPort , lv2:ControlPort", port["symbol"]
TAIL = [("in_l", "a lv2:InputPort , lv2:AudioPort"), ("in_r", "a lv2:InputPort , lv2:AudioPort"),
        ("out_l", "a lv2:OutputPort , lv2:AudioPort"), ("out_r", "a lv2:OutputPort , lv2:AudioPort"),
        ("midi_in", "a lv2:InputPort , atom:AtomPort"), ("midi_out", "a lv2:OutputPort , atom:AtomPort")]
for n, (symbol, head) in enumerate(TAIL):
    port = ports[52 + n]
    assert (port["symbol"], port["head"]) == (symbol, head), port
    if symbol.startswith("midi_"):
        assert "atom:bufferType atom:Sequence" in port["block"] and "atom:supports midi:MidiEvent" in port["block"]
manifest_ttl = (bundle / "manifest.ttl").read_text()
assert manifest_ttl == (root / "lv2/midi-toolbox.lv2/manifest.ttl").read_text()
assert f"<{URI}>" in manifest_ttl and "lv2:binary <midi-toolbox.so>" in manifest_ttl

# The binary: an x86-64 ELF that exports lv2_descriptor alone and needs only
# libc and libm, with no glibc symbol version newer than the oldest one Axion
# loads extensions with (2.36), so it loads whatever machine built it.
binary = bundle / "midi-toolbox.so"
elf = binary.read_bytes()[:20]
assert elf[:4] == b"\x7fELF" and elf[4] == 2 and int.from_bytes(elf[18:20], "little") == 62, "x86-64 ELF"
dynamic = subprocess.run(["readelf", "-dW", str(binary)], capture_output=True, text=True, check=True).stdout
needed = sorted(re.findall(r"\(NEEDED\)\s+Shared library: \[([^\]]+)\]", dynamic))
assert set(needed) <= {"libc.so.6", "libm.so.6"}, needed
symbols = subprocess.run(["readelf", "--dyn-syms", "-W", str(binary)], capture_output=True, text=True, check=True).stdout
exported = sorted({line.split()[7].split("@")[0] for line in symbols.splitlines()
                   if len(line.split()) >= 8 and line.split()[6] != "UND" and line.split()[4] in ("GLOBAL", "WEAK")
                   and line.split()[3] in ("FUNC", "OBJECT")})
assert exported == ["lv2_descriptor"], exported
versions = {tuple(int(x) for x in v.split(".")) for v in re.findall(r"GLIBC_([\d.]+)", symbols)}
assert versions and max(versions) <= (2, 36), sorted(versions)

lib = ctypes.CDLL(str(binary))
lib.lv2_descriptor.restype = ctypes.POINTER(ctypes.c_char_p)  # the descriptor's first field is its URI
lib.lv2_descriptor.argtypes = [ctypes.c_uint32]
assert lib.lv2_descriptor(0).contents.value == URI.encode()
assert not lib.lv2_descriptor(1)
print(f"midi-toolbox manifest, ttl, {len(presets)} presets and LV2 binary ({', '.join(needed)}; "
      f"GLIBC <= {'.'.join(map(str, max(versions)))}) passed")
