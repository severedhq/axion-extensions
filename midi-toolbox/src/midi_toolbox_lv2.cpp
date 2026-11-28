// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// MIDI Toolbox is an LV2 plugin for the Axion amp modeler and multi-fx by
// Severed, but should be usable elsewehere too. 
// This is the core (midi_toolbox_core.hpp) behind the
// ports listed in midi_toolbox_lv2.hpp. Audio is copied through;
// each block's MIDI input sequence goes through the core and what it sends is
// written to the MIDI output sequence.
//
// The manifest declares midiInput and midiOutput, so Axion runs the device
// as a through device: its output replaces the MIDI stream for the devices
// after it in its chain.
//
// Input: The sequence is walked within the size its atom states; an event
// whose body runs past it ends the walk. Only midi:MidiEvent atoms that hold
// one channel-voice message (status 0x80..0xEF, data bytes below 0x80, at
// least as many bytes as the status needs; bytes past them are ignored) reach
// the core: Axion sends a plugin nothing else, so anything else is dropped.
// Times outside the block are held to its first and last frame; the core
// keeps the offsets it is given, held non-decreasing.
//
// Output. The host puts an atom:Chunk on the port whose size is the
// capacity. The plugin writes a sequence over it, never past the capacity. An
// event that would not fit, or one past the kMaxEventsOut the host takes, is
// the core's full sink (midi_toolbox_core.hpp): the core clears its table and
// the block stops there, leaving the events written so far. The event past
// kMaxEventsOut is written when there is room for it, so the host sees the
// overrun (Axion reads more than kMaxEventsOut as one) and releases what the
// device holds in the devices after it, as the full-sink rule expects.
//
// If the bytes run out before that extra event fits, the output is instead
// a sequence of size 0 (only its atom header): Axion cannot read it to its
// end, which it also treats as an overrun.
//
// A MIDI port the host left unconnected: MIDI and the note table are left
// alone for the block; audio passes.
//
// Settings are read once per block, in manifest units, rounded and clamped by
// toSetting(). A control that is not connected or not a finite number keeps
// the setting it had (the defaults before any).
//
// No state extension: the host saves and restores the control ports. The
// note table survives deactivate() and activate(): a note still sounding must
// get its Note Off at the pitch it started on.
//
// VERY IMPORTANT: run() never allocates, locks, logs or makes a system call. It is
// called on the audio thread, and must not block it. 

#include "midi_toolbox_lv2.hpp"

#include <lv2/atom/atom.h>
#include <lv2/atom/util.h>
#include <lv2/core/lv2.h>
#include <lv2/midi/midi.h>
#include <lv2/urid/urid.h>

#include <cmath>
#include <cstdlib>
#include <cstring>
#include <new>

namespace {

using midi_toolbox::Event;
using namespace midi_toolbox::lv2;

struct Plugin {
    LV2_URID atomSequence = 0;
    LV2_URID atomChunk = 0;
    LV2_URID midiEvent = 0;

    const float* controls[midi_toolbox::kParamCount] = {};
    float* meters[kMeterCount] = {};
    const float* in[2] = {};
    float* out[2] = {};
    const LV2_Atom_Sequence* midiIn = nullptr;
    LV2_Atom_Sequence* midiOut = nullptr;

    midi_toolbox::Settings settings = midi_toolbox::defaultSettings();
    midi_toolbox::Core core;
};

// Writes the core's events into the output sequence.
class SequenceSink final : public midi_toolbox::EventSink {
public:
    SequenceSink(LV2_Atom_Sequence* seq, uint32_t capacity, LV2_URID midiEvent)
        : seq_(seq), capacity_(capacity), midiEvent_(midiEvent) {}

    bool push(const Event& e) override {
        if (!seq_) { capacityExceeded_ = true; return false; }
        if (count_ > kMaxEventsOut) return false;
        const uint32_t length = e.length == 2 ? 2 : 3;
        const uint32_t need = lv2_atom_pad_size(static_cast<uint32_t>(sizeof(LV2_Atom_Event)) + length);
        if (need > capacity_ - used_) { capacityExceeded_ = true; return false; }
        auto* ev = reinterpret_cast<LV2_Atom_Event*>(reinterpret_cast<uint8_t*>(&seq_->body) + used_);
        ev->time.frames = e.sampleOffset;
        ev->body.type = midiEvent_;
        ev->body.size = length;
        auto* bytes = reinterpret_cast<uint8_t*>(ev + 1);
        const uint8_t message[3] = {e.status, e.data1, e.data2};
        std::memcpy(bytes, message, length);
        std::memset(bytes + length, 0, need - sizeof(LV2_Atom_Event) - length);  // the padding
        used_ += need;
        // One past the host's limit is written (room allowing) and then the
        // sink is full: the host sees more than it takes, an overrun, and
        // releases what this device holds downstream, which is what the
        // core's full-sink rule expects.
        return ++count_ <= kMaxEventsOut;
    }

    /// The body size written so far (the sequence header included).
    uint32_t used() const { return used_; }
    bool capacityExceeded() const { return capacityExceeded_; }

private:
    LV2_Atom_Sequence* seq_;
    uint32_t capacity_;  // bytes the body may take
    LV2_URID midiEvent_;
    uint32_t used_ = sizeof(LV2_Atom_Sequence_Body);
    uint32_t count_ = 0;
    bool capacityExceeded_ = false;
};

// One channel-voice message from a MIDI event atom; false when it is not one.
bool readMessage(const uint8_t* data, uint32_t size, uint32_t offset, Event& out) {
    if (size < 1) return false;
    const uint8_t status = data[0];
    if (status < 0x80 || status >= 0xF0) return false;
    const uint8_t kind = status & 0xF0;
    const uint8_t length = (kind == 0xC0 || kind == 0xD0) ? 2 : 3;
    if (size < length) return false;
    if (data[1] >= 0x80 || (length == 3 && data[2] >= 0x80)) return false;
    out = Event{offset, status, data[1], length == 3 ? data[2] : uint8_t{0}, length};
    return true;
}

void copyAudio(const float* in, float* out, uint32_t frames) {
    if (!out || frames == 0) return;
    const size_t bytes = static_cast<size_t>(frames) * sizeof(float);
    if (!in) std::memset(out, 0, bytes);
    else if (in != out) std::memmove(out, in, bytes);
}

LV2_Handle instantiate(const LV2_Descriptor*, double, const char*, const LV2_Feature* const* features) {
    const LV2_URID_Map* map = nullptr;
    for (int i = 0; features && features[i]; ++i)
        if (std::strcmp(features[i]->URI, LV2_URID__map) == 0) map = static_cast<const LV2_URID_Map*>(features[i]->data);
    if (!map) return nullptr;  // urid:map is the one required feature

    // malloc and placement new: the binary does without the C++ runtime.
    void* memory = std::malloc(sizeof(Plugin));
    if (!memory) return nullptr;
    auto* p = new (memory) Plugin();
    p->atomSequence = map->map(map->handle, LV2_ATOM__Sequence);
    p->atomChunk = map->map(map->handle, LV2_ATOM__Chunk);
    p->midiEvent = map->map(map->handle, LV2_MIDI__MidiEvent);
    return p;
}

void connectPort(LV2_Handle instance, uint32_t port, void* data) {
    auto* p = static_cast<Plugin*>(instance);
    if (port < static_cast<uint32_t>(midi_toolbox::kParamCount)) {
        p->controls[port] = static_cast<const float*>(data);
    } else if (port >= kMeterNoteCount && port < kAudioInL) {
        p->meters[port - kMeterNoteCount] = static_cast<float*>(data);
    } else {
        switch (port) {
            case kAudioInL: p->in[0] = static_cast<const float*>(data); break;
            case kAudioInR: p->in[1] = static_cast<const float*>(data); break;
            case kAudioOutL: p->out[0] = static_cast<float*>(data); break;
            case kAudioOutR: p->out[1] = static_cast<float*>(data); break;
            case kMidiIn: p->midiIn = static_cast<const LV2_Atom_Sequence*>(data); break;
            case kMidiOut: p->midiOut = static_cast<LV2_Atom_Sequence*>(data); break;
            default: break;
        }
    }
}

void publishMeters(Plugin& p) {
    const midi_toolbox::Meters& m = p.core.meters();
    const int values[kMeterCount] = {m.noteCount, m.noteIn, m.noteOut, m.velocityIn, m.velocityOut, m.randomSlot, m.held};
    for (int i = 0; i < kMeterCount; ++i)
        if (p.meters[i]) *p.meters[i] = static_cast<float>(values[i]);
}

void activate(LV2_Handle) {}

void run(LV2_Handle instance, uint32_t frames) {
    auto* p = static_cast<Plugin*>(instance);
    for (int ch = 0; ch < 2; ++ch) copyAudio(p->in[ch], p->out[ch], frames);

    for (int i = 0; i < midi_toolbox::kParamCount; ++i) {
        const float* control = p->controls[i];
        if (control && std::isfinite(*control))
            p->settings[static_cast<size_t>(i)] = midi_toolbox::toSetting(i, *control);
    }
    p->core.beginBlock(p->settings);

    // A MIDI port not connected: MIDI is left alone, the table too.
    LV2_Atom_Sequence* out = p->midiOut;
    const LV2_Atom_Sequence* in = p->midiIn;
    if (!in || !out) {
        publishMeters(*p);
        return;
    }

    // The output: an empty sequence over the host's chunk, or, if there is no room
    // for even that, an empty chunk and a sink that is full from the start.
    uint32_t capacity = out->atom.size;
    if (capacity >= sizeof(LV2_Atom_Sequence_Body)) {
        out->atom.type = p->atomSequence;
        out->body.unit = 0;
        out->body.pad = 0;
    } else {
        out->atom.type = p->atomChunk;
        out->atom.size = 0;
        capacity = 0;
    }
    SequenceSink sink(capacity ? out : nullptr, capacity, p->midiEvent);

    if (in->atom.type == p->atomSequence && in->atom.size >= sizeof(LV2_Atom_Sequence_Body)) {
        const auto* body = reinterpret_cast<const uint8_t*>(&in->body);
        const uint64_t size = in->atom.size;
        const uint32_t last = frames > 0 ? frames - 1 : 0;
        uint64_t at = sizeof(LV2_Atom_Sequence_Body);
        while (at + sizeof(LV2_Atom_Event) <= size) {
            const auto* ev = reinterpret_cast<const LV2_Atom_Event*>(body + at);
            const uint64_t span = sizeof(LV2_Atom_Event) + uint64_t{ev->body.size};
            if (span > size - at) break;  // runs past the sequence: malformed, stop
            at += (span + 7) & ~uint64_t{7};
            if (ev->body.type != p->midiEvent) continue;
            const int64_t t = ev->time.frames;
            const uint32_t offset = t <= 0 ? 0 : (t >= static_cast<int64_t>(last) ? last : static_cast<uint32_t>(t));
            Event e;
            if (!readMessage(reinterpret_cast<const uint8_t*>(ev + 1), ev->body.size, offset, e)) continue;
            if (!p->core.processEvent(e, sink)) break;  // the sink is full: the core has cleared its table
        }
    }
    if (sink.capacityExceeded()) {
        // A sequence of size 0 is an overrun to Axion, which then releases
        // the device's notes downstream. A valid shorter list would hide
        // the loss after the core has cleared its note table. Only the atom
        // header is written, even when there is no room for a body.
        out->atom.type = p->atomSequence;
        out->atom.size = 0;
    } else if (capacity) out->atom.size = sink.used();
    publishMeters(*p);
}

void deactivate(LV2_Handle) {}

void cleanup(LV2_Handle instance) {
    auto* p = static_cast<Plugin*>(instance);
    p->~Plugin();
    std::free(p);
}

const void* extensionData(const char*) { return nullptr; }

const LV2_Descriptor kDescriptor = {kUri, instantiate, connectPort, activate, run, deactivate, cleanup, extensionData};

}  // namespace

midi_toolbox::Core* midi_toolbox_lv2_core(void* instance) {
    return instance ? &static_cast<Plugin*>(instance)->core : nullptr;
}

const midi_toolbox::Settings* midi_toolbox_lv2_settings(void* instance) {
    return instance ? &static_cast<Plugin*>(instance)->settings : nullptr;
}

LV2_SYMBOL_EXPORT const LV2_Descriptor* lv2_descriptor(uint32_t index) {
    return index == 0 ? &kDescriptor : nullptr;
}
