// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

#pragma once

#include <cstdint>

#include "midi_toolbox_core.hpp"

// MIDI Toolbox as an LV2 plugin (src/midi_toolbox_lv2.cpp): the core
// (midi_toolbox_core.hpp) behind LV2 ports, so it runs on Axion as an LV2
// device and ships in an extension.
//
// Ports, in lv2:index order (lv2/midi-toolbox.lv2/midi-toolbox.ttl):
//   0..44   control inputs, one per parameter, in the core's Param order; the
//           symbol is the manifest's parameter id, the value is in manifest
//           units (the host passes plain values, as for every LV2 device).
//   45..51  control outputs read by the panel: Axion shows an output
//           control port with the symbol meter_<key> as the meter <key>.
//   52..55  audio in L, in R, out L, out R: a bit-for-bit copy, no latency.
//   56      MIDI in:  atom:Sequence of midi:MidiEvent.
//   57      MIDI out: atom:Sequence of midi:MidiEvent, written over the
//           atom:Chunk the host puts there (its size is the capacity).
//
// Controls come first so a parameter's port index is its core index.

namespace midi_toolbox::lv2 {

inline constexpr const char* kUri = "https://severedcircuits.com/axion/lv2/midi-toolbox";

enum Port : uint32_t {
    kFirstControl = 0,  // + Param
    kMeterNoteCount = kParamCount,
    kMeterNoteIn,
    kMeterNoteOut,
    kMeterVelocityIn,
    kMeterVelocityOut,
    kMeterRandomSlot,
    kMeterHeld,
    kAudioInL,
    kAudioInR,
    kAudioOutL,
    kAudioOutR,
    kMidiIn,
    kMidiOut,
    kPortCount,
};
static_assert(kMeterNoteCount == 45 && kAudioInL == 52 && kMidiOut == 57, "the ttl's port indices");

inline constexpr int kMeterCount = kAudioInL - kMeterNoteCount;

/// The meter ports' symbols, in port order.
inline constexpr const char* kMeterSymbols[kMeterCount] = {
    "meter_note_count", "meter_note_in", "meter_note_out", "meter_velocity_in",
    "meter_velocity_out", "meter_random_slot", "meter_held",
};

/// The most MIDI events Axion takes from a plugin in one block (its limit in
/// each direction). On a block that has more, the plugin writes one more, so
/// Axion sees the overrun, and stops.
inline constexpr uint32_t kMaxEventsOut = 128;

}  // namespace midi_toolbox::lv2

// For tests linked with the plugin's source (not exported from the shipped
// binary), between run() calls: the core inside an instance (to seed Random
// and read the table) and the settings it took from the controls.
midi_toolbox::Core* midi_toolbox_lv2_core(void* instance);
const midi_toolbox::Settings* midi_toolbox_lv2_settings(void* instance);
