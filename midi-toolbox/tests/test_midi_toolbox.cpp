// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// MIDI Toolbox: the core LV2 plugin for Axion's midi effect stack. 
// The plugin is driven through its descriptor as a host drives it 
// (instantiate, connect ports, forge an input sequence, run, parse the output 
// sequence); its source is compiled into this test so the core inside an 
// instance can be seeded and read between blocks. tests/test_package.py checks 
// the shipped binary, the ttl and the manifest.

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <limits>
#include <map>
#include <new>
#include <random>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <lv2/atom/atom.h>
#include <lv2/atom/util.h>
#include <lv2/core/lv2.h>
#include <lv2/midi/midi.h>
#include <lv2/state/state.h>
#include <lv2/urid/urid.h>
#include <lv2/worker/worker.h>

#include "midi_toolbox_lv2.hpp"

namespace mt = midi_toolbox;
namespace lv = midi_toolbox::lv2;

// Counts heap allocations so run() can be shown to make none.
namespace allocation_probe {
std::atomic<long> count{0};
}

void* operator new(std::size_t size) {
    allocation_probe::count.fetch_add(1, std::memory_order_relaxed);
    if (void* memory = std::malloc(size)) return memory;
    throw std::bad_alloc();
}
void* operator new[](std::size_t size) {
    allocation_probe::count.fetch_add(1, std::memory_order_relaxed);
    if (void* memory = std::malloc(size)) return memory;
    throw std::bad_alloc();
}
void* operator new(std::size_t size, const std::nothrow_t&) noexcept {
    allocation_probe::count.fetch_add(1, std::memory_order_relaxed);
    return std::malloc(size);
}
void operator delete(void* memory) noexcept { std::free(memory); }
void operator delete[](void* memory) noexcept { std::free(memory); }
void operator delete(void* memory, std::size_t) noexcept { std::free(memory); }
void operator delete[](void* memory, std::size_t) noexcept { std::free(memory); }

#define TEST_ASSERT(cond, msg) \
    do { \
        if (!(cond)) { \
            std::cerr << "FAILED: " << msg << " at " << __FILE__ << ":" << __LINE__ << std::endl; \
            return false; \
        } \
    } while(0)

namespace {

constexpr int kFrames = 64;
// One three-byte (or two-byte) MIDI event in a sequence: the event header,
// the message, padded to 8 bytes.
constexpr uint32_t padded(uint32_t size) { return (size + 7u) & ~7u; }
constexpr uint32_t kEventBytes = padded(sizeof(LV2_Atom_Event) + 3);
static_assert(kEventBytes == padded(sizeof(LV2_Atom_Event) + 2), "two- and three-byte events take one slot");

using Ev = mt::Event;

Ev ev(uint32_t offset, uint8_t status, uint8_t d1, uint8_t d2 = 0) {
    const uint8_t kind = status & 0xF0;
    return Ev{offset, status, d1, d2, static_cast<uint8_t>((kind == 0xC0 || kind == 0xD0) ? 2 : 3)};
}
Ev on(int ch, int pitch, int vel = 100, uint32_t off = 0) {
    return ev(off, static_cast<uint8_t>(0x90 | ch), static_cast<uint8_t>(pitch), static_cast<uint8_t>(vel));
}
Ev noteOff(int ch, int pitch, int vel = 64, uint32_t off = 0) {
    return ev(off, static_cast<uint8_t>(0x80 | ch), static_cast<uint8_t>(pitch), static_cast<uint8_t>(vel));
}
Ev cc(int ch, int number, int value, uint32_t off = 0) {
    return ev(off, static_cast<uint8_t>(0xB0 | ch), static_cast<uint8_t>(number), static_cast<uint8_t>(value));
}
Ev polyAt(int ch, int pitch, int value, uint32_t off = 0) {
    return ev(off, static_cast<uint8_t>(0xA0 | ch), static_cast<uint8_t>(pitch), static_cast<uint8_t>(value));
}

bool same(const Ev& a, const Ev& b) {
    return a.sampleOffset == b.sampleOffset && a.status == b.status && a.data1 == b.data1 &&
           a.data2 == b.data2 && a.length == b.length;
}

// =============================================================================
// A host: a URID map, and the plugin instantiated through its descriptor
// =============================================================================

class UridMap {
public:
    UridMap() {
        uris_.reserve(64);
        feature_ = {LV2_URID__map, &map_};
        features_[0] = &feature_;
    }
    LV2_URID id(const char* uri) {
        for (size_t i = 0; i < uris_.size(); ++i)
            if (uris_[i] == uri) return static_cast<LV2_URID>(i + 1);
        uris_.emplace_back(uri);
        return static_cast<LV2_URID>(uris_.size());
    }
    const LV2_Feature* const* features() const { return features_; }

private:
    static LV2_URID map(LV2_URID_Map_Handle handle, const char* uri) { return static_cast<UridMap*>(handle)->id(uri); }
    std::vector<std::string> uris_;
    LV2_URID_Map map_{this, &UridMap::map};
    LV2_Feature feature_{};
    const LV2_Feature* features_[2] = {nullptr, nullptr};
};

UridMap& urids() {
    static UridMap map;
    return map;
}

const LV2_Descriptor* descriptor() { return lv2_descriptor(0); }

// The plugin with its control, meter and MIDI buffers. The output buffer
// holds `capacity` events' worth after its header, then sentinel bytes that
// must never be written. All buffers are allocated up front, so a block run
// with runPrepared() allocates nothing on this side either.
class Device {
public:
    static constexpr uint32_t kMaxCapacity = 512;  // events the output buffer can be set to hold
    static constexpr uint8_t kSentinel = 0xF7;

    explicit Device(uint32_t capacity = lv::kMaxEventsOut)
        : in_(2 + (kMaxCapacity * kEventBytes) / 8 + 64), out_(2 + (kMaxCapacity * kEventBytes) / 8 + 64) {
        handle_ = descriptor()->instantiate(descriptor(), 96000.0, "/nonexistent/midi-toolbox.lv2/", urids().features());
        const mt::Settings defaults = mt::defaultSettings();
        for (int i = 0; i < mt::kParamCount; ++i) {
            controls_[i] = static_cast<float>(defaults[static_cast<size_t>(i)]);
            connect(lv::kFirstControl + static_cast<uint32_t>(i), &controls_[i]);
        }
        for (int i = 0; i < lv::kMeterCount; ++i) {
            meters_[i] = -9999.0f;
            connect(lv::kMeterNoteCount + static_cast<uint32_t>(i), &meters_[i]);
        }
        connectMidi(true, true);
        setCapacity(capacity);
        if (handle_) descriptor()->activate(handle_);
    }
    ~Device() {
        if (handle_) {
            descriptor()->deactivate(handle_);
            descriptor()->cleanup(handle_);
        }
    }
    Device(const Device&) = delete;
    Device& operator=(const Device&) = delete;

    bool ok() const { return handle_ != nullptr; }
    void restart() {
        descriptor()->deactivate(handle_);
        descriptor()->activate(handle_);
    }
    void connect(uint32_t port, void* data) { descriptor()->connect_port(handle_, port, data); }
    void connectMidi(bool in, bool out) {
        connect(lv::kMidiIn, in ? in_.data() : nullptr);
        connect(lv::kMidiOut, out ? out_.data() : nullptr);
    }
    void connectAudio(const float* inL, const float* inR, float* outL, float* outR) {
        connect(lv::kAudioInL, const_cast<float*>(inL));
        connect(lv::kAudioInR, const_cast<float*>(inR));
        connect(lv::kAudioOutL, outL);
        connect(lv::kAudioOutR, outR);
    }

    /// A control value in manifest units, taken at the next block.
    void setParameter(int index, float value) { controls_[index] = value; }
    /// The setting the plugin took for a parameter (an empty block first,
    /// so the controls as they are now are read).
    int setting(int index) {
        run({});
        return (*midi_toolbox_lv2_settings(handle_))[static_cast<size_t>(index)];
    }
    void set(int semitones, int octave) {
        setParameter(mt::Semitones, static_cast<float>(semitones));
        setParameter(mt::Octave, static_cast<float>(octave));
    }

    float meter(const char* name) const {
        for (int i = 0; i < lv::kMeterCount; ++i)
            if (std::string("meter_") + name == lv::kMeterSymbols[i]) return meters_[i];
        return -9999.0f;
    }
    float meterPort(int i) const { return meters_[i]; }

    // The core, between blocks.
    mt::Core& core() { return *midi_toolbox_lv2_core(handle_); }
    void seedRandom(uint32_t seed) { core().seedRandom(seed); }
    int heldOutputCount(int channel) { return core().heldOutputCount(channel); }
    int heldOutputCount() { return core().heldOutputCount(); }
    bool isHeld(int channel, int pitch) { return core().isHeld(channel, pitch); }

    /// The events the output may hold this block (its chunk's size).
    void setCapacity(uint32_t events) { capacityBytes_ = sizeof(LV2_Atom_Sequence_Body) + events * kEventBytes; }
    void setCapacityBytes(uint32_t bytes) { capacityBytes_ = bytes; }

    /// The input sequence for the next block, forged as a host does.
    void prepare(const std::vector<Ev>& events) {
        auto* seq = reinterpret_cast<LV2_Atom_Sequence*>(in_.data());
        seq->atom.type = urids().id(LV2_ATOM__Sequence);
        seq->body.unit = 0;
        seq->body.pad = 0;
        uint32_t used = sizeof(LV2_Atom_Sequence_Body);
        for (const Ev& e : events) {
            auto* out = reinterpret_cast<LV2_Atom_Event*>(reinterpret_cast<uint8_t*>(&seq->body) + used);
            out->time.frames = e.sampleOffset;
            out->body.type = urids().id(LV2_MIDI__MidiEvent);
            out->body.size = e.length;
            const uint8_t bytes[3] = {e.status, e.data1, e.data2};
            std::memcpy(out + 1, bytes, e.length);
            used += lv2_atom_pad_size(sizeof(LV2_Atom_Event) + e.length);
        }
        seq->atom.size = used;
    }
    /// Raw bytes for the input buffer (a malformed sequence).
    uint8_t* inputBytes() { return reinterpret_cast<uint8_t*>(in_.data()); }

    /// One block on the prepared input. Allocates nothing.
    void runPrepared(uint32_t frames = kFrames) {
        auto* bytes = reinterpret_cast<uint8_t*>(out_.data());
        std::fill(bytes, bytes + out_.size() * sizeof(uint64_t), kSentinel);
        auto* chunk = reinterpret_cast<LV2_Atom*>(out_.data());
        chunk->type = urids().id(LV2_ATOM__Chunk);
        chunk->size = capacityBytes_;
        descriptor()->run(handle_, frames);
    }

    std::vector<Ev> run(const std::vector<Ev>& events, uint32_t frames = kFrames) {
        prepare(events);
        runPrepared(frames);
        return output();
    }

    // An overrun as Axion sees it: a sequence too short to hold its own body header.
    bool outputOverrun() const {
        const auto* atom = reinterpret_cast<const LV2_Atom*>(out_.data());
        return atom->type == urids().id(LV2_ATOM__Sequence) &&
               atom->size < sizeof(LV2_Atom_Sequence_Body);
    }

    /// The output sequence as events; checks it is well formed.
    std::vector<Ev> output() {
        std::vector<Ev> events;
        wellFormed_ = true;
        if (outputOverrun()) { wellFormed_ = false; return events; }
        const auto* atom = reinterpret_cast<const LV2_Atom*>(out_.data());
        if (atom->type == urids().id(LV2_ATOM__Chunk)) {
            wellFormed_ = atom->size == 0 && capacityBytes_ < sizeof(LV2_Atom_Sequence_Body);
            return events;
        }
        const auto* seq = reinterpret_cast<const LV2_Atom_Sequence*>(out_.data());
        if (atom->type != urids().id(LV2_ATOM__Sequence) || atom->size > capacityBytes_ || seq->body.unit != 0) {
            wellFormed_ = false;
            return events;
        }
        LV2_ATOM_SEQUENCE_FOREACH(seq, e) {
            const auto* data = reinterpret_cast<const uint8_t*>(e + 1);
            if (e->body.type != urids().id(LV2_MIDI__MidiEvent) || (e->body.size != 2 && e->body.size != 3) ||
                e->time.frames < 0 || e->time.frames >= kFrames)
                wellFormed_ = false;
            events.push_back(Ev{static_cast<uint32_t>(e->time.frames), data[0], data[1],
                                e->body.size == 3 ? data[2] : uint8_t{0}, static_cast<uint8_t>(e->body.size)});
        }
        return events;
    }
    bool wellFormed() const { return wellFormed_; }

    bool sentinelsIntact() const {
        const auto* bytes = reinterpret_cast<const uint8_t*>(out_.data());
        const size_t from = sizeof(LV2_Atom) + capacityBytes_;
        for (size_t i = from; i < out_.size() * sizeof(uint64_t); ++i)
            if (bytes[i] != kSentinel) return false;
        return true;
    }

private:
    LV2_Handle handle_ = nullptr;
    float controls_[mt::kParamCount] = {};
    float meters_[lv::kMeterCount] = {};
    std::vector<uint64_t> in_, out_;  // 8-byte aligned atom buffers
    uint32_t capacityBytes_ = 0;
    bool wellFormed_ = true;
};

// One device with audio buffers, run block by block with a MIDI list.
struct Rig {
    Device dev;
    std::vector<float> inL, inR, outL, outR;
    size_t outCount = 0;  // events in the last block's output

    explicit Rig(uint32_t capacity = lv::kMaxEventsOut)
        : dev(capacity), inL(kFrames, 0.25f), inR(kFrames, -0.5f), outL(kFrames), outR(kFrames) {
        dev.connectAudio(inL.data(), inR.data(), outL.data(), outR.data());
    }

    void set(int semitones, int octave) { dev.set(semitones, octave); }

    std::vector<Ev> run(const std::vector<Ev>& events) {
        auto out = dev.run(events);
        outCount = out.size();
        return out;
    }
};

bool nonDecreasing(const std::vector<Ev>& events) {
    for (size_t i = 1; i < events.size(); ++i)
        if (events[i].sampleOffset < events[i - 1].sampleOffset) return false;
    return true;
}

// =============================================================================
// Tests
// =============================================================================

bool test_descriptor() {
    TEST_ASSERT(descriptor() && std::strcmp(descriptor()->URI, lv::kUri) == 0, "lv2_descriptor(0) is MIDI Toolbox");
    TEST_ASSERT(lv2_descriptor(1) == nullptr, "One plugin in the binary");
    TEST_ASSERT(descriptor()->extension_data(LV2_STATE__interface) == nullptr, "No state extension: the host keeps the controls");
    TEST_ASSERT(descriptor()->extension_data(LV2_WORKER__interface) == nullptr, "No worker");
    const LV2_Feature* none[] = {nullptr};
    TEST_ASSERT(descriptor()->instantiate(descriptor(), 48000.0, "/", none) == nullptr, "urid:map is required");
    TEST_ASSERT(descriptor()->instantiate(descriptor(), 48000.0, "/", nullptr) == nullptr, "No features at all");
    Device d;
    TEST_ASSERT(d.ok(), "Instantiates with urid:map");
    TEST_ASSERT(lv::kPortCount == 58 && lv::kMeterCount == 7, "58 ports, 7 meters");
    return true;
}

bool test_parameters() {
    Device d;
    TEST_ASSERT(mt::paramSpec(0).key == std::string("semitones") && mt::paramSpec(1).key == std::string("octave"), "Parameter names");
    TEST_ASSERT(d.setting(0) == 0 && d.setting(1) == 0, "Defaults 0 / 0");

    d.setParameter(0, 30.0f);  TEST_ASSERT(d.setting(0) == 12, "Semitones clamp to +12");
    d.setParameter(0, -30.0f); TEST_ASSERT(d.setting(0) == -12, "Semitones clamp to -12");
    d.setParameter(0, 2.6f);   TEST_ASSERT(d.setting(0) == 3, "Semitones round to an integer");
    d.setParameter(0, -1.4f);  TEST_ASSERT(d.setting(0) == -1, "Semitones round toward the nearest");
    d.setParameter(1, 9.0f);   TEST_ASSERT(d.setting(1) == 3, "Octave clamps to +3");
    d.setParameter(1, -9.0f);  TEST_ASSERT(d.setting(1) == -3, "Octave clamps to -3");
    d.setParameter(1, 1e30f);  TEST_ASSERT(d.setting(1) == 3, "Huge values clamp");
    d.setParameter(1, -1.0f);
    auto out = d.run({on(0, 60)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 60 - 1 - 12, "Shift = semitones + 12 * octave");
    d.run({noteOff(0, 60)});
    d.setParameter(0, std::numeric_limits<float>::quiet_NaN());
    d.setParameter(1, std::numeric_limits<float>::infinity());
    TEST_ASSERT(d.setting(0) == -1 && d.setting(1) == -1, "NaN / Inf keep the setting");
    d.setParameter(1, -std::numeric_limits<float>::infinity());
    TEST_ASSERT(d.setting(1) == -1, "-Inf keeps the setting");

    // The core's own conversion: a value that is not finite is the default.
    TEST_ASSERT(mt::toSetting(0, std::numeric_limits<float>::quiet_NaN()) == 0, "toSetting(NaN) is the default");
    TEST_ASSERT(mt::toSetting(mt::VelocityOutHigh, std::numeric_limits<float>::infinity()) == 127, "toSetting(Inf) is the default");

    // A control the host never connected keeps the default.
    Device unconnected;
    unconnected.connect(lv::kFirstControl + static_cast<uint32_t>(mt::Semitones), nullptr);
    unconnected.setParameter(mt::Semitones, 7.0f);
    TEST_ASSERT(unconnected.setting(mt::Semitones) == 0, "Unconnected control: the default");
    return true;
}

// The contract the manifest, the ttl and the panel are written against.
bool test_parameter_contract() {
    struct Spec { const char* key; int min, max, def; };
    std::vector<Spec> specs = {{"semitones", -12, 12, 0}, {"octave", -3, 3, 0}, {"random_on", 0, 1, 0}};
    const int shifts[8] = {12, -12, 7, -7, 5, -5, 3, -3};
    static std::vector<std::string> names;  // keeps the c_str()s alive
    names.clear();
    names.reserve(64);
    for (int n = 1; n <= 8; ++n) {
        for (const char* field : {"on", "shift", "chance"})
            names.push_back("random_" + std::to_string(n) + "_" + field);
    }
    for (int n = 0; n < 8; ++n) {
        specs.push_back({names[static_cast<size_t>(3 * n)].c_str(), 0, 1, 0});
        specs.push_back({names[static_cast<size_t>(3 * n + 1)].c_str(), -24, 24, shifts[n]});
        specs.push_back({names[static_cast<size_t>(3 * n + 2)].c_str(), 0, 100, 10});
    }
    specs.push_back({"scale_on", 0, 1, 0});
    const char* classes[12] = {"c", "cs", "d", "ds", "e", "f", "fs", "g", "gs", "a", "as", "b"};
    for (int pc = 0; pc < 12; ++pc) {
        names.push_back(std::string("scale_") + classes[pc]);
        specs.push_back({names.back().c_str(), 0, 11, pc});
    }
    specs.push_back({"velocity_on", 0, 1, 0});
    specs.push_back({"velocity_drive", -100, 100, 0});
    specs.push_back({"velocity_compress", -100, 100, 0});
    specs.push_back({"velocity_out_low", 1, 127, 1});
    specs.push_back({"velocity_out_high", 1, 127, 127});
    TEST_ASSERT(specs.size() == 45, "45 specs");

    Device d;
    for (int i = 0; i < 45; ++i) {
        const Spec& s = specs[static_cast<size_t>(i)];
        const auto& core = mt::paramSpec(i);
        TEST_ASSERT(core.key == std::string(s.key), "Index " << i << " is " << s.key << ", not " << core.key);
        TEST_ASSERT(core.min == s.min && core.max == s.max && core.def == s.def, s.key << " core spec");
        TEST_ASSERT(d.setting(i) == s.def, s.key << " defaults to " << s.def);
        d.setParameter(i, 1000.0f);
        TEST_ASSERT(d.setting(i) == s.max, s.key << " clamps to " << s.max);
        d.setParameter(i, -1000.0f);
        TEST_ASSERT(d.setting(i) == s.min, s.key << " clamps to " << s.min);
        d.setParameter(i, static_cast<float>(s.def) + 0.4f);
        TEST_ASSERT(d.setting(i) == std::min(s.def, s.max), s.key << " rounds to a whole number");
    }
    return true;
}

bool test_audio_bit_exact() {
    // Every bit pattern class: NaN, infinities, denormals, -0, extremes, noise.
    std::mt19937 rng(7);
    std::vector<float> l(kFrames), r(kFrames);
    for (int i = 0; i < kFrames; ++i) {
        uint32_t a = rng(), b = rng();
        std::memcpy(&l[i], &a, 4);
        std::memcpy(&r[i], &b, 4);
    }
    l[0] = std::numeric_limits<float>::quiet_NaN();
    l[1] = std::numeric_limits<float>::infinity();
    l[2] = std::numeric_limits<float>::denorm_min();
    l[3] = -0.0f;
    r[0] = -std::numeric_limits<float>::infinity();
    r[1] = std::numeric_limits<float>::max();
    r[2] = -std::numeric_limits<float>::denorm_min();
    const size_t bytes = kFrames * sizeof(float);

    for (int withMidi = 0; withMidi < 2; ++withMidi) {
        for (int shift : {0, 7, -24}) {
            Rig rig;
            rig.set(shift % 12, shift / 12);
            rig.inL = l;
            rig.inR = r;
            rig.dev.connectAudio(rig.inL.data(), rig.inR.data(), rig.outL.data(), rig.outR.data());
            rig.run(withMidi ? std::vector<Ev>{on(0, 60, 100, 3), cc(0, 1, 64, 10)} : std::vector<Ev>{});
            TEST_ASSERT(std::memcmp(rig.outL.data(), l.data(), bytes) == 0 &&
                        std::memcmp(rig.outR.data(), r.data(), bytes) == 0,
                        "Audio must be copied bit for bit, same sample positions (no latency)");
            TEST_ASSERT(std::memcmp(rig.inL.data(), l.data(), bytes) == 0, "Input untouched");

            // In place: the host gives each output its input's buffer.
            std::vector<float> bl = l, br = r;
            rig.dev.connectAudio(bl.data(), br.data(), bl.data(), br.data());
            rig.run(withMidi ? std::vector<Ev>{on(1, 61, 90, 5)} : std::vector<Ev>{});
            TEST_ASSERT(std::memcmp(bl.data(), l.data(), bytes) == 0 &&
                        std::memcmp(br.data(), r.data(), bytes) == 0, "In-place processing is bit-exact");

            // In place on one channel, the other two buffers apart.
            std::vector<float> cl = l, outR(kFrames, 3.0f);
            rig.dev.connectAudio(cl.data(), r.data(), cl.data(), outR.data());
            rig.run({});
            TEST_ASSERT(std::memcmp(cl.data(), l.data(), bytes) == 0 &&
                        std::memcmp(outR.data(), r.data(), bytes) == 0, "Mixed in-place and apart");
        }
    }

    // A missing input channel yields silence there, not garbage.
    Rig rig;
    std::fill(rig.outR.begin(), rig.outR.end(), 9.0f);
    rig.dev.connectAudio(rig.inL.data(), nullptr, rig.outL.data(), rig.outR.data());
    rig.run({});
    TEST_ASSERT(std::all_of(rig.outR.begin(), rig.outR.end(), [](float x) { return x == 0.0f; }),
                "Null input channel gives silence");
    // A missing output is left alone; a zero-length block touches nothing.
    rig.dev.connectAudio(rig.inL.data(), rig.inR.data(), rig.outL.data(), nullptr);
    rig.run({});
    std::fill(rig.outL.begin(), rig.outL.end(), 5.0f);
    rig.dev.connectAudio(rig.inL.data(), rig.inR.data(), rig.outL.data(), rig.outR.data());
    rig.dev.run({}, 0);
    TEST_ASSERT(rig.outL[0] == 5.0f, "A zero-frame block writes no audio");
    return true;
}

bool test_note_on_shift() {
    struct Case { int semitones, octave, expected; };
    const Case cases[] = { {0, 0, 0}, {7, 0, 7}, {-5, 0, -5}, {0, 1, 12}, {0, -2, -24},
                           {12, 3, 48}, {-12, -3, -48}, {3, -1, -9} };
    for (const Case& c : cases) {
        Rig rig;
        rig.set(c.semitones, c.octave);
        const auto out = rig.run({on(4, 64, 91, 17)});
        TEST_ASSERT(out.size() == 1, "One note in, one note out");
        TEST_ASSERT(same(out[0], ev(17, 0x94, static_cast<uint8_t>(64 + c.expected), 91)),
                    "Note On moved by " << c.expected << ", channel, velocity and offset kept");
    }
    return true;
}

bool test_out_of_range_dropped() {
    Rig rig;
    rig.set(0, 3);  // +36
    auto out = rig.run({on(0, 91), on(0, 92), on(0, 100)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 127, "91 + 36 = 127 plays; 92 and 100 are dropped");
    out = rig.run({noteOff(0, 92), noteOff(0, 100)});
    TEST_ASSERT(out.empty(), "The Note Off of a dropped note is dropped too");
    out = rig.run({noteOff(0, 91)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 127 && (out[0].status & 0xF0) == 0x80, "127 is released");
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "Nothing held");

    rig.set(0, -3);  // -36
    out = rig.run({on(1, 36), on(1, 35), on(1, 0)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 0, "36 - 36 = 0 plays; below 0 is dropped");
    out = rig.run({noteOff(1, 35), noteOff(1, 0), noteOff(1, 36)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 0, "Only the started note is released");

    // A retrigger that lands off the keyboard does not cost the note that did start.
    rig.set(0, 0);
    rig.run({on(2, 120)});
    rig.set(0, 1);
    out = rig.run({on(2, 120)});
    TEST_ASSERT(out.empty(), "120 + 12 is dropped");
    out = rig.run({noteOff(2, 120)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 120, "The Note Off releases the 120 that was started");
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "Nothing held");
    return true;
}

bool test_note_off_uses_start_shift() {
    Rig rig;
    rig.set(5, 0);
    auto out = rig.run({on(0, 60, 100, 0), on(0, 64, 100, 1)});
    TEST_ASSERT(out.size() == 2 && out[0].data1 == 65 && out[1].data1 == 69, "Started at +5");

    // Turning the knob while held sends nothing: no retrigger, no strand.
    rig.set(-7, 2);  // +17
    out = rig.run({});
    TEST_ASSERT(out.empty(), "A knob change emits nothing");
    TEST_ASSERT(rig.dev.isHeld(0, 60) && rig.dev.isHeld(0, 64), "Held notes are still held");

    out = rig.run({noteOff(0, 60, 33, 5)});
    TEST_ASSERT(out.size() == 1 && same(out[0], ev(5, 0x80, 65, 33)),
                "Note Off at the start pitch, release velocity and offset kept");

    // Note On velocity 0 is a Note Off, and keeps its form.
    out = rig.run({on(0, 64, 0, 9)});
    TEST_ASSERT(out.size() == 1 && same(out[0], ev(9, 0x90, 69, 0)), "Velocity-0 Note On releases at the start pitch");

    // The new shift applies to the next note.
    out = rig.run({on(0, 60)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 60 - 7 + 24, "New notes use the new shift");
    out = rig.run({noteOff(0, 60)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 77, "And end at it");
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "Nothing held");

    // A Note Off for a note never started is dropped.
    out = rig.run({noteOff(0, 50), on(0, 51, 0)});
    TEST_ASSERT(out.empty(), "Unmatched Note Offs are dropped");
    return true;
}

bool test_shared_output_pitch() {
    // Two keys land on one output pitch when the knob moves between them.
    Rig rig;
    rig.set(0, 0);
    auto out = rig.run({on(0, 60)});
    rig.set(-2, 0);
    out = rig.run({on(0, 62)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 60, "62 - 2 plays 60 again");
    TEST_ASSERT(rig.dev.heldOutputCount(0) == 1, "One output pitch, two holders");

    out = rig.run({noteOff(0, 62)});
    TEST_ASSERT(out.empty(), "Lifting one key does not cut the note the other key still holds");
    out = rig.run({noteOff(0, 60)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 60, "The last key releases it");
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "Nothing held");
    return true;
}

bool test_retrigger() {
    Rig rig;
    // The same shift twice: one output pitch, one Note Off.
    auto out = rig.run({on(0, 60), on(0, 60, 80, 4)});
    TEST_ASSERT(out.size() == 2 && out[1].data1 == 60 && out[1].data2 == 80, "The retrigger is passed on");
    out = rig.run({noteOff(0, 60)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 60, "One Note Off releases it");
    out = rig.run({noteOff(0, 60)});
    TEST_ASSERT(out.empty(), "A second Note Off has nothing left to release");

    // Different shifts: one Note Off releases every pitch that was started.
    rig.run({on(3, 60)});
    rig.set(0, 1);
    rig.run({on(3, 60)});
    rig.set(7, 0);
    out = rig.run({on(3, 60)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 67, "Third start at +7");
    TEST_ASSERT(rig.dev.heldOutputCount(3) == 3, "Three output pitches held from one key");
    out = rig.run({noteOff(3, 60, 10, 2)});
    TEST_ASSERT(out.size() == 3, "All three released");
    std::vector<int> pitches;
    for (const auto& e : out) {
        TEST_ASSERT(e.status == 0x83 && e.data2 == 10 && e.sampleOffset == 2, "Same form, velocity and offset");
        pitches.push_back(e.data1);
    }
    std::sort(pitches.begin(), pitches.end());
    TEST_ASSERT((pitches == std::vector<int>{60, 67, 72}), "Exactly the started pitches");
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "Nothing held");
    out = rig.run({noteOff(3, 60)});
    TEST_ASSERT(out.empty(), "Nothing more to release");
    return true;
}

bool test_poly_pressure() {
    Rig rig;
    rig.set(0, -1);
    rig.run({on(5, 70)});
    rig.set(2, 0);
    rig.run({on(5, 70)});  // retrigger at another shift: two pitches
    auto out = rig.run({polyAt(5, 70, 99, 6)});
    TEST_ASSERT(out.size() == 2, "Pressure goes to each pitch its key holds");
    std::vector<int> pitches{out[0].data1, out[1].data1};
    std::sort(pitches.begin(), pitches.end());
    TEST_ASSERT((pitches == std::vector<int>{58, 72}), "At the pitches they were started at");
    TEST_ASSERT(out[0].status == 0xA5 && out[0].data2 == 99 && out[0].sampleOffset == 6, "Value, channel and offset kept");
    out = rig.run({polyAt(5, 71, 99), polyAt(6, 70, 99)});
    TEST_ASSERT(out.empty(), "Pressure for a key that holds nothing is dropped");
    rig.run({noteOff(5, 70)});
    out = rig.run({polyAt(5, 70, 50)});
    TEST_ASSERT(out.empty(), "Pressure after the release is dropped");
    return true;
}

bool test_other_messages_pass() {
    Rig rig;
    rig.set(5, 1);
    std::vector<Ev> in;
    for (int ch = 0; ch < 16; ++ch) {
        const uint32_t o = static_cast<uint32_t>(ch * 3);
        in.push_back(cc(ch, 1, 64, o));
        in.push_back(cc(ch, 64, 127, o));
        in.push_back(ev(o, static_cast<uint8_t>(0xC0 | ch), 17));       // program change
        in.push_back(ev(o + 1, static_cast<uint8_t>(0xD0 | ch), 88));   // channel pressure
        in.push_back(ev(o + 2, static_cast<uint8_t>(0xE0 | ch), 0x11, 0x50));  // bend
    }
    const auto out = rig.run(in);
    TEST_ASSERT(rig.dev.wellFormed(), "Well-formed output");
    TEST_ASSERT(out.size() == in.size(), "Every other channel message passes");
    for (size_t i = 0; i < in.size(); ++i)
        TEST_ASSERT(same(out[i], in[i]), "Unchanged, in order, event " << i);
    TEST_ASSERT(out[2].length == 2 && out[3].length == 2, "Two-byte messages keep their length");
    return true;
}

bool test_offsets() {
    Rig rig;
    rig.run({on(0, 50)});
    rig.set(0, 1);
    rig.run({on(0, 50)});  // 50 holds 50 and 62
    const std::vector<Ev> in = {
        on(0, 40, 100, 0), cc(0, 7, 90, 3), noteOff(0, 50, 64, 3), polyAt(0, 40, 5, 20),
        on(1, 40, 100, 20), ev(31, 0xE1, 0, 64), noteOff(0, 40, 64, 63),
    };
    const auto out = rig.run(in);
    TEST_ASSERT(nonDecreasing(out), "Offsets stay non-decreasing");
    const std::vector<uint32_t> expected = {0, 3, 3, 3, 20, 20, 31, 63};
    TEST_ASSERT(out.size() == expected.size(), "Fan-out counted: " << out.size());
    for (size_t i = 0; i < out.size(); ++i)
        TEST_ASSERT(out[i].sampleOffset == expected[i], "Event " << i << " keeps its source's offset");

    // A malformed list that goes backwards still comes out non-decreasing.
    const auto out2 = rig.run({cc(0, 1, 1, 30), cc(0, 1, 2, 10), cc(0, 1, 3, 40)});
    TEST_ASSERT(nonDecreasing(out2) && out2[1].sampleOffset == 30 && out2[2].sampleOffset == 40,
                "Backward offsets are held at the previous one");
    return true;
}

bool test_channels_independent() {
    Rig rig;
    rig.set(2, 0);
    rig.run({on(0, 60), on(9, 60)});
    rig.set(-3, 0);
    rig.run({on(1, 60)});
    auto out = rig.run({noteOff(9, 60)});
    TEST_ASSERT(out.size() == 1 && out[0].status == 0x89 && out[0].data1 == 62, "Channel 10 releases its own note");
    TEST_ASSERT(rig.dev.isHeld(0, 60) && rig.dev.isHeld(1, 60) && !rig.dev.isHeld(9, 60), "Other channels untouched");
    out = rig.run({noteOff(1, 60), noteOff(0, 60)});
    TEST_ASSERT(out.size() == 2 && out[0].data1 == 57 && out[1].data1 == 62, "Each at its own start pitch");
    return true;
}

bool test_host_flush() {
    Rig rig;
    rig.set(4, 0);
    rig.run({on(0, 60), on(0, 64), on(2, 40)});
    rig.set(0, 0);
    rig.run({on(0, 60)});  // retrigger at another shift
    rig.run({on(0, 67)});
    TEST_ASSERT(rig.dev.heldOutputCount() == 5, "Five output pitches held");

    // A host clearing a device may send Note Offs for what is sounding, and
    // controllers such as CC 123 / CC 120 on the channels in use.
    std::vector<Ev> flush = {noteOff(0, 60, 0), noteOff(0, 64, 0), noteOff(0, 67, 0), noteOff(2, 40, 0)};
    for (int ch : {0, 2}) {
        flush.push_back(cc(ch, 64, 0));
        flush.push_back(ev(0, static_cast<uint8_t>(0xE0 | ch), 0, 64));
        flush.push_back(cc(ch, 123, 0));
        flush.push_back(cc(ch, 120, 0));
    }
    const auto out = rig.run(flush);
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "After a flush the table is empty");
    int offs = 0, ccs = 0;
    for (const auto& e : out) {
        if ((e.status & 0xF0) == 0x80) ++offs;
        if ((e.status & 0xF0) == 0xB0 || (e.status & 0xF0) == 0xE0) ++ccs;
    }
    TEST_ASSERT(offs == 5, "Every held output pitch got its Note Off: " << offs);
    TEST_ASSERT(ccs == 8, "Sustain, bend, CC 123 and CC 120 pass on");

    // The same flush when the note-offs were already lost: CC 123 alone clears.
    rig.run({on(0, 60), on(2, 40)});
    rig.run({cc(0, 123, 0), cc(2, 120, 0)});
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "CC 123 / CC 120 release the table");
    return true;
}

bool test_all_notes_off_per_channel() {
    Rig rig;
    rig.run({on(0, 60), on(1, 60)});
    auto out = rig.run({cc(0, 123, 0, 7)});
    TEST_ASSERT(out.size() == 1 && same(out[0], cc(0, 123, 0, 7)), "CC 123 is passed on");
    TEST_ASSERT(!rig.dev.isHeld(0, 60) && rig.dev.isHeld(1, 60), "CC 123 clears only its own channel");
    out = rig.run({noteOff(0, 60)});
    TEST_ASSERT(out.empty(), "A Note Off after CC 123 has nothing to release");
    out = rig.run({cc(1, 120, 0)});
    TEST_ASSERT(out.size() == 1 && rig.dev.heldOutputCount() == 0, "CC 120 likewise");

    // Other controllers do not clear.
    rig.run({on(3, 50)});
    rig.run({cc(3, 121, 0), cc(3, 64, 0), cc(3, 122, 0)});
    TEST_ASSERT(rig.dev.isHeld(3, 50), "Reset All Controllers, sustain and local control do not release");
    return true;
}

bool test_null_midi() {
    // A MIDI port the host left unconnected: audio passes, MIDI and the
    // table are left alone.
    Rig rig;
    rig.set(3, 0);
    rig.run({on(0, 60)});

    rig.dev.connectMidi(true, false);  // no output
    std::fill(rig.outL.begin(), rig.outL.end(), 0.0f);
    rig.dev.run({noteOff(0, 60), on(0, 70)});
    TEST_ASSERT(rig.outL == rig.inL && rig.outR == rig.inR, "Audio passes without an output port");
    TEST_ASSERT(rig.dev.isHeld(0, 60) && !rig.dev.isHeld(0, 70), "MIDI untouched without an output port");

    rig.dev.connectMidi(false, true);  // no input
    std::fill(rig.outR.begin(), rig.outR.end(), 0.0f);
    rig.dev.prepare({});
    rig.dev.runPrepared();
    TEST_ASSERT(rig.outR == rig.inR, "Audio passes without an input port");
    TEST_ASSERT(rig.dev.isHeld(0, 60), "Table untouched");

    rig.dev.connectMidi(false, false);
    rig.dev.runPrepared();
    TEST_ASSERT(rig.dev.isHeld(0, 60), "Neither port: table untouched");

    rig.dev.connectMidi(true, true);
    const auto out = rig.run({noteOff(0, 60)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 63, "Connected again: the held note ends where it started");
    return true;
}

bool test_full_sink() {
    // Three slots, six events in.
    Rig rig(3);
    auto out = rig.run({on(0, 60), on(0, 61), on(0, 62), on(0, 63), on(0, 64), cc(0, 1, 1)});
    TEST_ASSERT(out.empty() && rig.dev.outputOverrun(), "Capacity failure signals host cleanup, not a partial list");
    TEST_ASSERT(rig.dev.sentinelsIntact(), "Nothing written past capacity");
    // Axion releases everything this device held downstream and drops this
    // block: the table matches that.
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "Table is empty and consistent after an overrun");
    out = rig.run({noteOff(0, 60), noteOff(0, 63)});
    TEST_ASSERT(out.empty(), "Late Note Offs are dropped, nothing stranded");
    out = rig.run({on(0, 60), on(0, 61)});
    TEST_ASSERT(out.size() == 2 && rig.dev.heldOutputCount() == 2, "Normal service the next block");

    // A Note Off that fans out past capacity.
    Rig fan(1);
    fan.run({on(0, 60)});
    fan.set(1, 0);
    fan.run({on(0, 60)});
    fan.set(2, 0);
    fan.run({on(0, 60)});
    TEST_ASSERT(fan.dev.heldOutputCount() == 3, "Three pitches from one key");
    out = fan.run({noteOff(0, 60)});
    TEST_ASSERT(out.empty() && fan.dev.outputOverrun() && fan.dev.sentinelsIntact(), "Fan-out loss signals host cleanup");
    TEST_ASSERT(fan.dev.heldOutputCount() == 0, "Table empty after a fan-out overrun");
    out = fan.run({on(0, 70)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 72, "Plays again");
    out = fan.run({noteOff(0, 70)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 72, "And releases again");

    // Zero capacity (room for the sequence header only): nothing, cleanly.
    Rig zero(0);
    out = zero.run({on(0, 60), polyAt(0, 60, 1), cc(0, 1, 1)});
    TEST_ASSERT(out.empty() && zero.dev.outputOverrun() && zero.dev.sentinelsIntact(), "Zero-capacity output");
    TEST_ASSERT(zero.dev.heldOutputCount() == 0, "Nothing recorded for a note that never went out");
    return true;
}

bool test_output_too_small() {
    // Even without room for a sequence body, signal host cleanup using only
    // the atom header. No bytes beyond the supplied capacity are touched.
    for (uint32_t bytes : {0u, 4u, 7u}) {
        Rig rig;
        rig.run({on(0, 60)});  // sounding before the capacity shrinks
        rig.dev.setCapacityBytes(bytes);
        auto out = rig.run({noteOff(0, 60)});
        TEST_ASSERT(out.empty() && rig.dev.outputOverrun(), bytes << " bytes: host cleanup signalled");
        TEST_ASSERT(rig.dev.sentinelsIntact(), bytes << " bytes: nothing written past it");
        TEST_ASSERT(rig.dev.heldOutputCount() == 0, bytes << " bytes: nothing held");
        TEST_ASSERT(rig.dev.meter("note_count") == 1, "Only the original Note On was counted");
        rig.dev.setCapacity(4);
        out = rig.run({on(0, 61)});
        TEST_ASSERT(out.size() == 1 && rig.dev.heldOutputCount() == 1, "Room again: plays");
    }

    // A capacity that is not a whole number of events: the last part unused.
    Rig odd;
    odd.dev.setCapacityBytes(sizeof(LV2_Atom_Sequence_Body) + kEventBytes + kEventBytes - 1);
    auto out = odd.run({on(0, 60), on(0, 62)});
    TEST_ASSERT(out.empty() && odd.dev.sentinelsIntact() && odd.dev.outputOverrun(), "Partial list discarded when second event does not fit");
    TEST_ASSERT(odd.dev.heldOutputCount() == 0, "The second did not: table cleared");

    // More room than kMaxEventsOut events: the 129th is written, so the
    // host sees an overrun, and the block stops there with the table cleared.
    Rig big(Device::kMaxCapacity);
    std::vector<Ev> many;
    for (int i = 0; i < 140; ++i) many.push_back(cc(i % 16, 1, i % 128, static_cast<uint32_t>(i % kFrames)));
    big.run({on(0, 60)});
    out = big.run(many);
    TEST_ASSERT(out.size() == lv::kMaxEventsOut + 1 && big.dev.wellFormed() && big.dev.sentinelsIntact(),
                "128 events and the one that overran: " << out.size());
    TEST_ASSERT(out[128].status == many[128].status && out[128].data2 == many[128].data2 && big.dev.heldOutputCount() == 0,
                "The 129th is a full sink: table cleared");
    many.resize(128);
    big.run({on(0, 60)});
    out = big.run(many);
    TEST_ASSERT(out.size() == 128 && big.dev.heldOutputCount() == 1, "Exactly 128 is no overrun");

    // Room for 128 events and no more: the 129th cannot be written, the block
    // signals an overrun instead of disguising the loss as an exactly full list.
    Rig tight(lv::kMaxEventsOut);
    tight.run({on(0, 60)});
    many.assign(130, cc(0, 7, 1));
    out = tight.run(many);
    TEST_ASSERT(out.empty() && tight.dev.outputOverrun() && tight.dev.sentinelsIntact() && tight.dev.heldOutputCount() == 0,
                "No room for overflow event: truncated header signals cleanup");
    return true;
}

bool test_full_block() {
    // 128 events in (the most a block carries), 128 out.
    Rig rig;
    std::vector<Ev> in;
    for (int i = 0; i < 64; ++i) in.push_back(on(i % 16, 30 + i, 100, static_cast<uint32_t>(i)));
    for (int i = 0; i < 64; ++i) in.push_back(noteOff(i % 16, 30 + i, 0, 63));
    rig.set(0, 1);
    const auto out = rig.run(in);
    TEST_ASSERT(out.size() == 128 && rig.dev.wellFormed() && rig.dev.sentinelsIntact(), "A full block fits");
    TEST_ASSERT(nonDecreasing(out) && rig.dev.heldOutputCount() == 0, "In order, nothing held after");
    return true;
}

// Raw input sequences: what the walk accepts and what it skips.
struct RawSequence {
    std::vector<uint8_t> bytes;
    explicit RawSequence(LV2_URID type = urids().id(LV2_ATOM__Sequence)) {
        LV2_Atom_Sequence seq{};
        seq.atom.type = type;
        bytes.resize(sizeof(seq));
        std::memcpy(bytes.data(), &seq, sizeof(seq));
    }
    RawSequence& event(int64_t frames, LV2_URID type, std::vector<uint8_t> data, uint32_t claimed = UINT32_MAX) {
        LV2_Atom_Event e{};
        e.time.frames = frames;
        e.body.type = type;
        e.body.size = claimed == UINT32_MAX ? static_cast<uint32_t>(data.size()) : claimed;
        const size_t at = bytes.size();
        bytes.resize(at + lv2_atom_pad_size(static_cast<uint32_t>(sizeof(e) + data.size())), 0);
        std::memcpy(bytes.data() + at, &e, sizeof(e));
        if (!data.empty()) std::memcpy(bytes.data() + at + sizeof(e), data.data(), data.size());
        return *this;
    }
    // The sequence atom's size: the body as built, unless set.
    void write(uint8_t* to, int64_t size = -1) const {
        std::memcpy(to, bytes.data(), bytes.size());
        auto* atom = reinterpret_cast<LV2_Atom*>(to);
        atom->size = size >= 0 ? static_cast<uint32_t>(size) : static_cast<uint32_t>(bytes.size() - sizeof(LV2_Atom));
    }
};

std::vector<Ev> runRaw(Rig& rig, const RawSequence& raw, int64_t size = -1) {
    raw.write(rig.dev.inputBytes(), size);
    rig.dev.runPrepared();
    auto out = rig.dev.output();
    rig.outCount = out.size();
    return out;
}

bool test_malformed_input() {
    const LV2_URID midi = urids().id(LV2_MIDI__MidiEvent);
    const LV2_URID other = urids().id("http://example.org/not-midi");
    Rig rig;
    rig.set(2, 0);

    // Not a sequence, or one too short for its header: nothing is read.
    auto out = runRaw(rig, RawSequence(urids().id(LV2_ATOM__Chunk)).event(0, midi, {0x90, 60, 100}));
    TEST_ASSERT(out.empty() && rig.dev.wellFormed() && !rig.dev.isHeld(0, 60), "A chunk is not a sequence");
    out = runRaw(rig, RawSequence().event(0, midi, {0x90, 60, 100}), 4);
    TEST_ASSERT(out.empty() && !rig.dev.isHeld(0, 60), "A size below the body header");

    // Skipped, the walk going on: other atom types, a message too short for
    // its status, running status, system messages, data bytes of 0x80 and up,
    // an empty event.
    RawSequence mixed;
    mixed.event(0, other, {0x90, 61, 100})
         .event(1, midi, {0x90, 62})
         .event(2, midi, {62, 100})
         .event(3, midi, {0xF8})
         .event(4, midi, {0xF0, 0x7E, 0x7F, 0xF7})
         .event(5, midi, {0x90, 0x80, 100})
         .event(6, midi, {0xB0, 1, 0xFF})
         .event(7, midi, {0xC0})
         .event(8, midi, {})
         .event(9, midi, {0x90, 64, 100})
         .event(10, midi, {0xC3, 5, 0x55})  // a trailing byte: the message is the first two
         .event(11, midi, {0xD1, 40});
    out = runRaw(rig, mixed);
    TEST_ASSERT(rig.dev.wellFormed(), "Well-formed output");
    TEST_ASSERT(out.size() == 3, "Three messages taken: " << out.size());
    TEST_ASSERT(same(out[0], ev(9, 0x90, 66, 100)) && same(out[1], ev(10, 0xC3, 5)) && same(out[2], ev(11, 0xD1, 40)),
                "Only the well-formed channel messages, at their times");
    TEST_ASSERT(rig.dev.heldOutputCount() == 1, "One note held");

    // Times outside the block are held to it.
    out = runRaw(rig, RawSequence().event(-5, midi, {0xB0, 1, 1}).event(1000, midi, {0xB0, 1, 2}));
    TEST_ASSERT(out.size() == 2 && out[0].sampleOffset == 0 && out[1].sampleOffset == kFrames - 1, "Times held to 0 .. frames - 1");

    // An event whose body runs past the sequence ends the walk; what came
    // before it is played.
    RawSequence torn;
    torn.event(0, midi, {0x80, 64, 0}).event(1, midi, {0x90, 70, 100}, 4096).event(2, midi, {0x90, 71, 100});
    out = runRaw(rig, torn);
    TEST_ASSERT(out.size() == 1 && same(out[0], ev(0, 0x80, 66, 0)), "Stops at the torn event");
    TEST_ASSERT(!rig.dev.isHeld(0, 70) && !rig.dev.isHeld(0, 71), "Nothing after it");

    // A size that cuts an event's header, or its message, short.
    RawSequence cut;
    cut.event(0, midi, {0x90, 72, 100});
    out = runRaw(rig, cut, sizeof(LV2_Atom_Sequence_Body) + 12);
    TEST_ASSERT(out.empty(), "Half an event header");
    out = runRaw(rig, cut, sizeof(LV2_Atom_Sequence_Body) + sizeof(LV2_Atom_Event) + 2);
    TEST_ASSERT(out.empty() && !rig.dev.isHeld(0, 72), "Two of three bytes inside the size");
    out = runRaw(rig, cut, sizeof(LV2_Atom_Sequence_Body) + sizeof(LV2_Atom_Event) + 3);
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 74, "Exactly the event, unpadded: taken");

    // Huge sizes do not wrap.
    RawSequence huge;
    huge.event(0, midi, {0x90, 73, 100}, UINT32_MAX - 4);
    out = runRaw(rig, huge);
    TEST_ASSERT(out.empty() && !rig.dev.isHeld(0, 73), "A 4 GB event body");
    return true;
}

bool test_no_allocation() {
    Rig rig;
    std::vector<Ev> heavy;
    for (int i = 0; i < 40; ++i) heavy.push_back(on(i % 16, 20 + i, 100, static_cast<uint32_t>(i)));
    heavy.push_back(polyAt(0, 20, 9, 50));
    heavy.push_back(cc(1, 123, 0, 50));
    for (int i = 0; i < 40; ++i) heavy.push_back(noteOff(i % 16, 20 + i, 0, 60));
    const std::vector<Ev> light = {on(0, 60), on(0, 60), cc(0, 120, 0)};

    const long before = allocation_probe::count.load();
    for (int block = 0; block < 200; ++block) {
        rig.dev.prepare(block % 2 ? heavy : light);
        rig.dev.setCapacity(block % 3 == 0 ? 4 : lv::kMaxEventsOut);  // every third block overruns
        rig.dev.setParameter(mt::Semitones, static_cast<float>(block % 25 - 12));
        rig.dev.runPrepared();
    }
    const long after = allocation_probe::count.load();
    TEST_ASSERT(after == before, "run() allocated " << (after - before) << " times");
    return true;
}

bool test_settings_reload_keeps_held_notes() {
    // A host restoring a rig writes every control at once (there is no state
    // blob): a note held across it ends where it started.
    Rig rig;
    rig.run({on(0, 60)});
    for (int i = 0; i < mt::kParamCount; ++i) {
        const auto& s = mt::paramSpec(i);
        rig.dev.setParameter(i, static_cast<float>(s.def == s.max ? s.min : s.max));
    }
    TEST_ASSERT(rig.run({}).empty(), "The new settings send nothing");
    for (int i = 0; i < mt::kParamCount; ++i) {
        const auto& s = mt::paramSpec(i);
        TEST_ASSERT(rig.dev.setting(i) == (s.def == s.max ? s.min : s.max), "Param " << i << " taken");
    }
    auto out = rig.run({noteOff(0, 60)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 60, "Held note ends where it started");

    // activate() after deactivate() (the host restarting the plugin) keeps
    // the table as well.
    rig.set(0, 0);
    rig.run({on(1, 50)});
    rig.dev.restart();
    TEST_ASSERT(rig.dev.isHeld(1, 50), "Kept across deactivate / activate");
    return true;
}

// =============================================================================
// The tools
// =============================================================================

// C major: each out-of-scale class to the nearest scale note, a tie going down.
const int kCMajor[12] = {0, 0, 2, 2, 4, 5, 5, 7, 7, 9, 9, 11};

void setScale(Device& d, const int (&map)[12]) {
    d.setParameter(mt::ScaleOn, 1.0f);
    for (int pc = 0; pc < 12; ++pc) d.setParameter(mt::ScaleC + pc, static_cast<float>(map[pc]));
}

// Plays one Note On and its Note Off in a block; returns the pitch it was sent
// at (-1 dropped) after checking that the Note Off released exactly that.
int playOne(Rig& rig, int pitch, int velocity = 100, int* sentVelocity = nullptr) {
    const auto out = rig.run({on(0, pitch, velocity, 1), noteOff(0, pitch, 64, 2)});
    if (out.empty()) return -1;
    if (out.size() != 2 || (out[0].status & 0xF0) != 0x90 || (out[1].status & 0xF0) != 0x80 ||
        out[0].data1 != out[1].data1 || out[1].data2 != 64)
        return -1000;
    if (sentVelocity) *sentVelocity = out[0].data2;
    return out[0].data1;
}

bool test_scale() {
    Rig rig;
    // Scale on with the identity map: nothing moves.
    rig.dev.setParameter(mt::ScaleOn, 1.0f);
    for (int p = 0; p < 128; ++p) TEST_ASSERT(playOne(rig, p) == p, "Identity map keeps " << p);

    // C major: in-scale pitches stay, the others move to the nearest scale
    // pitch, a tie (a semitone either way) going down.
    setScale(rig.dev, kCMajor);
    const int expected[12] = {60, 60, 62, 62, 64, 65, 65, 67, 67, 69, 69, 71};
    for (int pc = 0; pc < 12; ++pc)
        TEST_ASSERT(playOne(rig, 60 + pc) == expected[pc], "C major sends " << 60 + pc << " to " << expected[pc]);

    // Nearest of the class, not the one above: F# plays C goes down 6 (a
    // tritone tie goes down), G plays C goes up 5, D plays A goes down 5.
    int toC[12];
    for (int& v : toC) v = 0;
    setScale(rig.dev, toC);
    TEST_ASSERT(playOne(rig, 66) == 60, "F# to C: the tie goes down");
    TEST_ASSERT(playOne(rig, 67) == 72, "G to C: up a fourth");
    TEST_ASSERT(playOne(rig, 65) == 60, "F to C: down a fourth");
    TEST_ASSERT(playOne(rig, 61) == 60, "C# to C: down a semitone");
    TEST_ASSERT(playOne(rig, 71) == 72, "B to C: up a semitone");

    // Octave boundaries, everything to C: 0-5 land on 0; 122-126 on 120; 127
    // (G) would be 132 and is dropped.
    for (int p = 0; p <= 5; ++p) TEST_ASSERT(playOne(rig, p) == 0, p << " plays 0");
    for (int p = 122; p <= 126; ++p) TEST_ASSERT(playOne(rig, p) == 120, p << " plays 120");
    TEST_ASSERT(playOne(rig, 127) == -1, "127 to C is 132: dropped");

    // Everything to B: 0-5 would land on -1 (dropped), 6 plays 11; 122-125
    // play 119, 126 and 127 would be 131 (dropped).
    int toB[12];
    for (int& v : toB) v = 11;
    setScale(rig.dev, toB);
    for (int p = 0; p <= 5; ++p) TEST_ASSERT(playOne(rig, p) == -1, p << " to B is -1: dropped");
    TEST_ASSERT(playOne(rig, 6) == 11, "6 to B plays 11");
    for (int p = 122; p <= 125; ++p) TEST_ASSERT(playOne(rig, p) == 119, p << " plays 119");
    TEST_ASSERT(playOne(rig, 126) == -1 && playOne(rig, 127) == -1, "126 and 127 to B are 131: dropped");
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "Nothing held, nothing dropped recorded");

    // Scale off: the map is ignored.
    rig.dev.setParameter(mt::ScaleOn, 0.0f);
    TEST_ASSERT(playOne(rig, 66) == 66, "Scale off ignores the map");
    return true;
}

bool test_scale_after_transpose() {
    // Thirds Above in C: +4 into C major is a diatonic third above each scale note.
    Rig rig;
    rig.set(4, 0);
    setScale(rig.dev, kCMajor);
    const int in[7] = {60, 62, 64, 65, 67, 69, 71};
    const int third[7] = {64, 65, 67, 69, 71, 72, 74};
    for (int i = 0; i < 7; ++i)
        TEST_ASSERT(playOne(rig, in[i]) == third[i], in[i] << " plays its diatonic third " << third[i]);

    // The range is checked once, after the scale: 127 + 1 = 128 (G#) plays G
    // 127; 0 - 1 = -1 (B) plays C 0.
    Rig edge;
    int map[12] = {0, 1, 2, 3, 4, 5, 6, 7, 7, 9, 10, 0};
    setScale(edge.dev, map);
    edge.set(1, 0);
    TEST_ASSERT(playOne(edge, 127) == 127, "128 comes back to 127 through the scale");
    edge.set(-1, 0);
    TEST_ASSERT(playOne(edge, 0) == 0, "-1 comes back to 0 through the scale");
    return true;
}

// Random on and the given slots (slot, shift, chance) on.
void setRandom(Device& d, const std::vector<std::array<int, 3>>& slots) {
    d.setParameter(mt::RandomOn, 1.0f);
    for (int n = 1; n <= 8; ++n) d.setParameter(mt::randomSlotOn(n), 0.0f);
    for (const auto& s : slots) {
        d.setParameter(mt::randomSlotOn(s[0]), 1.0f);
        d.setParameter(mt::randomSlotShift(s[0]), static_cast<float>(s[1]));
        d.setParameter(mt::randomSlotChance(s[0]), static_cast<float>(s[2]));
    }
}

// Plays `notes` single notes at 60; counts each output pitch's shift. Checks
// each Note Off releases its own Note On and the meter names the slot.
bool countShifts(Rig& rig, int notes, std::map<int, int>& counts,
                 const std::map<int, int>& slotOfShift) {
    counts.clear();
    for (int i = 0; i < notes; ++i) {
        const int out = playOne(rig, 60);
        TEST_ASSERT(out >= 0, "Note " << i << " played and released at one pitch");
        ++counts[out - 60];
        const int slot = static_cast<int>(rig.dev.meter("random_slot"));
        if (out != 60) {
            auto it = slotOfShift.find(out - 60);
            TEST_ASSERT(it != slotOfShift.end() && it->second == slot, "Meter names the slot of shift " << out - 60);
        }
    }
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "Nothing held");
    return true;
}

bool near(int count, double expected, double tolerance) {
    return std::abs(count - expected) <= tolerance;
}

bool test_random_distribution() {
    constexpr int kNotes = 20000;
    std::map<int, int> counts;
    // ~4.5 standard deviations at p = 0.5: never fails with a fixed seed, and
    // catches a slice of the wrong width.
    const double tol = 320;

    {   // One slot, 10 %.
        Rig rig;
        rig.dev.seedRandom(1);
        setRandom(rig.dev, {{1, 12, 10}});
        if (!countShifts(rig, kNotes, counts, {{12, 1}})) return false;
        TEST_ASSERT(counts.size() <= 2 && near(counts[12], 2000, tol), "10 %: " << counts[12]);
        TEST_ASSERT(counts[0] + counts[12] == kNotes, "Every other note unchanged");
    }
    {   // Two slots, 30 % and 20 %.
        Rig rig;
        rig.dev.seedRandom(2);
        setRandom(rig.dev, {{1, 12, 30}, {3, 7, 20}});
        if (!countShifts(rig, kNotes, counts, {{12, 1}, {7, 3}})) return false;
        TEST_ASSERT(near(counts[12], 6000, tol) && near(counts[7], 4000, tol) && near(counts[0], 10000, tol),
                    "30 / 20 / 50 %: " << counts[12] << " " << counts[7] << " " << counts[0]);
    }
    {   // Eight slots, 10 % each, distinct shifts: at most one applies per note.
        Rig rig;
        rig.dev.seedRandom(3);
        const int shifts[8] = {12, -12, 7, -7, 5, -5, 3, -3};
        std::vector<std::array<int, 3>> slots;
        std::map<int, int> slotOf;
        for (int n = 1; n <= 8; ++n) {
            slots.push_back({n, shifts[n - 1], 10});
            slotOf[shifts[n - 1]] = n;
        }
        setRandom(rig.dev, slots);
        if (!countShifts(rig, kNotes, counts, slotOf)) return false;
        int total = 0;
        for (const auto& [shift, n] : counts) {
            total += n;
            TEST_ASSERT(shift == 0 || slotOf.count(shift), "Only a slot's own shift, never a sum: " << shift);
            if (shift != 0) TEST_ASSERT(near(n, 2000, tol), "Slot shift " << shift << " at 10 %: " << n);
        }
        TEST_ASSERT(total == kNotes && near(counts[0], 4000, tol), "20 % unchanged: " << counts[0]);
    }
    {   // 60 + 60 + 30 = 150 %: scaled to 40 / 40 / 20, none unchanged.
        Rig rig;
        rig.dev.seedRandom(4);
        setRandom(rig.dev, {{2, 12, 60}, {5, -12, 60}, {8, 7, 30}});
        if (!countShifts(rig, kNotes, counts, {{12, 2}, {-12, 5}, {7, 8}})) return false;
        TEST_ASSERT(counts[0] == 0, "Over 100 %: every note takes a slot");
        TEST_ASSERT(near(counts[12], 8000, tol) && near(counts[-12], 8000, tol) && near(counts[7], 4000, tol),
                    "Scaled slices: " << counts[12] << " " << counts[-12] << " " << counts[7]);
    }
    {   // Chances add up to 0: nothing applies.
        Rig rig;
        setRandom(rig.dev, {{1, 12, 0}, {2, 7, 0}});
        if (!countShifts(rig, 2000, counts, {})) return false;
        TEST_ASSERT(counts.size() == 1 && counts[0] == 2000, "0 %: every note unchanged");
    }
    {   // A slot that is off has no slice, whatever its chance.
        Rig rig;
        setRandom(rig.dev, {{1, 12, 50}});
        rig.dev.setParameter(mt::randomSlotChance(2), 100.0f);  // slot 2 stays off
        if (!countShifts(rig, kNotes, counts, {{12, 1}})) return false;
        TEST_ASSERT(counts.size() == 2 && near(counts[12], 10000, tol), "Off slot ignored: " << counts[12]);
    }
    {   // Random off: the slots are ignored and the meter says none.
        Rig rig;
        setRandom(rig.dev, {{1, 12, 100}});
        rig.dev.setParameter(mt::RandomOn, 0.0f);
        TEST_ASSERT(playOne(rig, 60) == 60, "Random off");
        TEST_ASSERT(rig.dev.meter("random_slot") == 0.0f, "No slot applied");
        rig.dev.setParameter(mt::RandomOn, 1.0f);
        TEST_ASSERT(playOne(rig, 60) == 72, "100 % always applies");
        TEST_ASSERT(rig.dev.meter("random_slot") == 1.0f, "Slot 1 applied");
    }
    return true;
}

bool test_random_seed_and_release() {
    // The same seed, the same notes.
    auto sequence = [](uint32_t seed) {
        Rig rig;
        rig.dev.seedRandom(seed);
        setRandom(rig.dev, {{1, 12, 30}, {2, -12, 30}});
        std::vector<int> out;
        for (int i = 0; i < 200; ++i) out.push_back(playOne(rig, 60));
        return out;
    };
    TEST_ASSERT(sequence(11) == sequence(11), "A seed repeats its sequence");
    TEST_ASSERT(sequence(11) != sequence(12), "Another seed differs");

    // Retriggers that roll differently: one Note Off releases every pitch the
    // key started, and later rolls never touch it.
    Rig rig;
    rig.dev.seedRandom(5);
    setRandom(rig.dev, {{1, 12, 33}, {2, -12, 33}});
    std::set<int> started;
    for (int i = 0; i < 30; ++i) {
        const auto out = rig.run({on(0, 60)});
        TEST_ASSERT(out.size() == 1, "Each retrigger is sent");
        started.insert(out[0].data1);
    }
    TEST_ASSERT(started == (std::set<int>{48, 60, 72}), "Rolls landed on all three pitches");
    TEST_ASSERT(rig.dev.heldOutputCount(0) == 3, "Three pitches held from one key");
    const auto off = rig.run({noteOff(0, 60, 9, 4)});
    std::set<int> released;
    for (const auto& e : off) {
        TEST_ASSERT(e.status == 0x80 && e.data2 == 9 && e.sampleOffset == 4, "Same form, velocity, offset");
        released.insert(e.data1);
    }
    TEST_ASSERT(off.size() == 3 && released == started, "The Note Off releases exactly what was started");
    TEST_ASSERT(rig.dev.heldOutputCount() == 0, "Nothing held");

    // A held note survives Random being turned off and its slots changed.
    rig.run({on(1, 50), on(1, 51), on(1, 52)});
    for (int p : {50, 51, 52}) TEST_ASSERT(rig.dev.isHeld(1, p), "Held");
    setRandom(rig.dev, {{5, 24, 100}});
    rig.dev.setParameter(mt::RandomOn, 0.0f);
    TEST_ASSERT(rig.run({}).empty(), "Changing Random sends nothing");
    const auto offs = rig.run({noteOff(1, 50), noteOff(1, 51), noteOff(1, 52)});
    TEST_ASSERT(offs.size() == 3 && rig.dev.heldOutputCount() == 0, "Each key releases what it started");
    return true;
}

// The reference points of the velocity curve (the panel draws the same curve).
struct VelocityRow { int drive, compress, low, high, in, out; };

std::vector<VelocityRow> readVelocityReference() {
    std::ifstream file(VELOCITY_REFERENCE_JSON);
    std::stringstream text;
    text << file.rdbuf();
    const std::string s = text.str();
    std::vector<VelocityRow> rows;
    auto field = [](const std::string& obj, const char* key) {
        const std::string tag = std::string("\"") + key + "\":";
        const size_t at = obj.find(tag);
        if (at == std::string::npos) return -10000;
        return static_cast<int>(std::strtol(obj.c_str() + at + tag.size(), nullptr, 10));
    };
    for (size_t open = s.find('{'); open != std::string::npos; open = s.find('{', open + 1)) {
        const size_t close = s.find('}', open);
        if (close == std::string::npos) break;
        const std::string obj = s.substr(open, close - open + 1);
        rows.push_back({field(obj, "drive"), field(obj, "compress"), field(obj, "low"),
                        field(obj, "high"), field(obj, "in"), field(obj, "out")});
    }
    return rows;
}

void setVelocity(Device& d, int drive, int compress, int low, int high) {
    d.setParameter(mt::VelocityOn, 1.0f);
    d.setParameter(mt::VelocityDrive, static_cast<float>(drive));
    d.setParameter(mt::VelocityCompress, static_cast<float>(compress));
    d.setParameter(mt::VelocityOutLow, static_cast<float>(low));
    d.setParameter(mt::VelocityOutHigh, static_cast<float>(high));
}

bool test_velocity_curve() {
    // Identity: drive 0, compress 0, 1..127.
    for (int v = 1; v <= 127; ++v) TEST_ASSERT(mt::velocityCurve(v, 0, 0, 1, 127) == v, "Identity at " << v);
    // Drive +100 (x^0.25), worked out by hand from the formula.
    TEST_ASSERT(mt::velocityCurve(1, 100, 0, 1, 127) == 1, "Drive +100 at 1");
    TEST_ASSERT(mt::velocityCurve(32, 100, 0, 1, 127) == 90, "Drive +100 at 32");
    TEST_ASSERT(mt::velocityCurve(64, 100, 0, 1, 127) == 107, "Drive +100 at 64");
    TEST_ASSERT(mt::velocityCurve(127, 100, 0, 1, 127) == 127, "Drive +100 at 127");
    // Compress +100 pulls to the middle, -100 pushes to the ends.
    TEST_ASSERT(mt::velocityCurve(32, 0, 100, 1, 127) == 60 && mt::velocityCurve(64, 0, 100, 1, 127) == 64 &&
                mt::velocityCurve(96, 0, 100, 1, 127) == 68, "Compress +100");
    TEST_ASSERT(mt::velocityCurve(32, 0, -100, 1, 127) == 11 && mt::velocityCurve(64, 0, -100, 1, 127) == 64 &&
                mt::velocityCurve(96, 0, -100, 1, 127) == 117, "Compress -100");
    // Out range 40..90, inverted 127..1, and one value.
    TEST_ASSERT(mt::velocityCurve(1, 0, 0, 40, 90) == 40 && mt::velocityCurve(64, 0, 0, 40, 90) == 65 &&
                mt::velocityCurve(127, 0, 0, 40, 90) == 90, "Out 40..90");
    TEST_ASSERT(mt::velocityCurve(1, 0, 0, 127, 1) == 127 && mt::velocityCurve(32, 0, 0, 127, 1) == 96 &&
                mt::velocityCurve(127, 0, 0, 127, 1) == 1, "Inverted");
    for (int v = 1; v <= 127; ++v) TEST_ASSERT(mt::velocityCurve(v, 0, 0, 100, 100) == 100, "Low = high");
    // Never 0 (a Note Off), never above 127, monotonic for low < high.
    for (int d : {-100, -37, 0, 64, 100})
        for (int c : {-100, -20, 0, 50, 100}) {
            int prev = 0;
            for (int v = 1; v <= 127; ++v) {
                const int o = mt::velocityCurve(v, d, c, 1, 127);
                TEST_ASSERT(o >= 1 && o <= 127 && o >= prev, "In range and rising: d " << d << " c " << c << " v " << v);
                prev = o;
            }
        }

    // The shared reference file: the core's formula and the plugin both.
    const auto rows = readVelocityReference();
    TEST_ASSERT(rows.size() >= 40, "Reference rows read: " << rows.size());
    for (const auto& r : rows) {
        TEST_ASSERT(r.out != -10000 && r.in != -10000, "Row complete");
        TEST_ASSERT(mt::velocityCurve(r.in, r.drive, r.compress, r.low, r.high) == r.out,
                    "Curve d " << r.drive << " c " << r.compress << " " << r.low << ".." << r.high << " at " << r.in
                    << " is " << r.out);
        Rig rig;
        setVelocity(rig.dev, r.drive, r.compress, r.low, r.high);
        int sent = -1;
        TEST_ASSERT(playOne(rig, 60, r.in, &sent) == 60 && sent == r.out, "Plugin sends velocity " << r.out);
    }
    return true;
}

bool test_velocity_device() {
    Rig rig;
    // On with the defaults: the identity.
    rig.dev.setParameter(mt::VelocityOn, 1.0f);
    for (int v = 1; v <= 127; ++v) {
        int sent = -1;
        playOne(rig, 60, v, &sent);
        TEST_ASSERT(sent == v, "Default curve keeps " << v);
    }
    // Only the Note On velocity: release velocity and pressure pass as they are.
    setVelocity(rig.dev, 0, 0, 100, 100);
    auto out = rig.run({on(2, 50, 7), polyAt(2, 50, 33), ev(0, 0xD2, 44), noteOff(2, 50, 5)});
    TEST_ASSERT(out.size() == 4, "Four events");
    TEST_ASSERT(out[0].data2 == 100 && out[1].data2 == 33 && out[2].data1 == 44 && out[3].data2 == 5,
                "Note On 100; pressure, channel pressure and release velocity untouched");
    // Velocity-0 Note On stays a Note Off, even with a fixed out velocity.
    rig.run({on(2, 50, 90)});
    out = rig.run({on(2, 50, 0)});
    TEST_ASSERT(out.size() == 1 && same(out[0], ev(0, 0x92, 50, 0)), "Velocity 0 is a release, untouched");
    // Off: the curve is ignored.
    rig.dev.setParameter(mt::VelocityOn, 0.0f);
    int sent = -1;
    playOne(rig, 60, 23, &sent);
    TEST_ASSERT(sent == 23, "Velocity off");
    return true;
}

bool test_tools_together() {
    // Transpose -> Random -> Scale -> Velocity. Random +1 at 100 % and a map
    // that sends C# to D: 60 -> 61 -> 62 (Scale before Random would give 61).
    Rig rig;
    setRandom(rig.dev, {{4, 1, 100}});
    int map[12] = {0, 2, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11};
    setScale(rig.dev, map);
    setVelocity(rig.dev, 0, 0, 127, 1);
    int sent = -1;
    TEST_ASSERT(playOne(rig, 60, 1, &sent) == 62 && sent == 127, "Random, then Scale, then Velocity");
    // Transpose first: 59 + 12 = 71, + 1 = 72 (C, stays).
    rig.set(0, 1);
    TEST_ASSERT(playOne(rig, 59, 127, &sent) == 72 && sent == 1, "Transpose, then Random");

    // Hold, change every tool, release: each key ends where it started.
    rig.run({on(0, 40, 64), on(0, 45, 64)});  // 40+12+1=53 (F), 45+12+1=58 (A#)
    TEST_ASSERT(rig.dev.isHeld(0, 40) && rig.dev.isHeld(0, 45), "Held");
    rig.set(-5, -2);
    setRandom(rig.dev, {{2, -7, 100}});
    setScale(rig.dev, kCMajor);
    setVelocity(rig.dev, 100, 100, 1, 2);
    TEST_ASSERT(rig.run({}).empty(), "Changing every tool sends nothing");
    auto out = rig.run({noteOff(0, 45), noteOff(0, 40)});
    TEST_ASSERT(out.size() == 2 && out[0].data1 == 58 && out[1].data1 == 53, "Released at their start pitches");

    // Two keys on one output pitch through the scale: the last one releases it.
    Rig shared;
    setScale(shared.dev, kCMajor);
    shared.run({on(0, 60)});
    out = shared.run({on(0, 61)});  // C# plays C too
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 60 && shared.dev.heldOutputCount() == 1, "One pitch, two holders");
    TEST_ASSERT(shared.run({noteOff(0, 61)}).empty(), "Lifting one key keeps the note");
    out = shared.run({noteOff(0, 60)});
    TEST_ASSERT(out.size() == 1 && out[0].data1 == 60, "The last key releases it");
    return true;
}

bool test_meters() {
    Rig rig;
    const std::vector<std::string> ports = {"meter_note_count", "meter_note_in", "meter_note_out", "meter_velocity_in",
                                            "meter_velocity_out", "meter_random_slot", "meter_held"};
    TEST_ASSERT(lv::kMeterCount == static_cast<int>(ports.size()), "Seven meter ports");
    for (int i = 0; i < lv::kMeterCount; ++i)
        TEST_ASSERT(lv::kMeterSymbols[i] == ports[static_cast<size_t>(i)], "Port " << i << " symbol");

    // Written on the first block (the host reads them after every run()).
    rig.run({});
    TEST_ASSERT(rig.dev.meter("note_in") == -1 && rig.dev.meter("note_out") == -1 && rig.dev.meter("velocity_in") == 0 &&
                rig.dev.meter("velocity_out") == 0 && rig.dev.meter("random_slot") == 0 &&
                rig.dev.meter("note_count") == 0 && rig.dev.meter("held") == 0, "Rest values before any note");

    rig.set(2, 0);
    setVelocity(rig.dev, 0, 0, 100, 100);
    rig.run({on(0, 60, 80), on(3, 70, 90)});  // the last Note On of the block is shown
    TEST_ASSERT(rig.dev.meter("note_in") == 70 && rig.dev.meter("note_out") == 72 && rig.dev.meter("velocity_in") == 90 &&
                rig.dev.meter("velocity_out") == 100 && rig.dev.meter("random_slot") == 0 &&
                rig.dev.meter("note_count") == 2 && rig.dev.meter("held") == 2, "Last Note On of the block");

    // A repeat of the same note shows as a new count.
    rig.run({on(3, 70, 90)});
    TEST_ASSERT(rig.dev.meter("note_count") == 3 && rig.dev.meter("held") == 2, "Retrigger counts, holds nothing new");

    // A dropped note: out -1, velocity out 0.
    rig.set(12, 3);
    rig.run({on(0, 100, 50)});
    TEST_ASSERT(rig.dev.meter("note_in") == 100 && rig.dev.meter("note_out") == -1 && rig.dev.meter("velocity_in") == 50 &&
                rig.dev.meter("velocity_out") == 0 && rig.dev.meter("note_count") == 4, "Dropped note");

    // Releases, other messages and an empty block leave the note meters alone.
    rig.run({noteOff(0, 60), cc(0, 1, 2), polyAt(3, 70, 1)});
    TEST_ASSERT(rig.dev.meter("note_in") == 100 && rig.dev.meter("note_count") == 4 && rig.dev.meter("held") == 1,
                "Note Off lowers held only");
    rig.run({cc(3, 123, 0)});
    TEST_ASSERT(rig.dev.meter("held") == 0, "CC 123 clears held");

    // Random slot.
    setRandom(rig.dev, {{6, -5, 100}});
    rig.set(0, 0);
    rig.run({on(0, 60)});
    TEST_ASSERT(rig.dev.meter("random_slot") == 6 && rig.dev.meter("note_out") == 55, "Slot 6 applied");

    // A block with the MIDI ports unconnected changes nothing.
    rig.dev.connectMidi(false, false);
    rig.dev.runPrepared();
    TEST_ASSERT(rig.dev.meter("note_count") == 5 && rig.dev.meter("held") == 1, "No MIDI ports");
    rig.dev.connectMidi(true, true);

    // An unconnected meter port is not written; the others still are.
    rig.dev.connect(lv::kMeterHeld, nullptr);
    rig.run({on(0, 61)});
    TEST_ASSERT(rig.dev.meter("note_count") == 6 && rig.dev.meter("held") == 1, "Held port left as it was");

    // A full sink: the table is cleared, held reads 0.
    Rig full(1);
    full.run({on(0, 60), on(0, 61)});
    TEST_ASSERT(full.dev.meter("held") == 0 && full.dev.heldOutputCount() == 0, "Held 0 after an overrun");
    return true;
}

// A plain sink for the core alone.
struct CoreSink final : mt::EventSink {
    std::vector<mt::Event> events;
    size_t capacity = 1024;
    bool push(const mt::Event& e) override {
        if (events.size() >= capacity) return false;
        events.push_back(e);
        return true;
    }
};

bool test_core_alone() {
    // The core with its own event type and sink, as another host drives it.
    mt::Core core;
    mt::Settings s = mt::defaultSettings();
    s[mt::Semitones] = 7;
    CoreSink sink;
    const mt::Event in[2] = {{3, 0x90, 60, 100, 3}, {9, 0x80, 60, 0, 3}};
    TEST_ASSERT(core.processBlock(s, in, 2, sink), "Block fits");
    TEST_ASSERT(sink.events.size() == 2 && sink.events[0].data1 == 67 && sink.events[1].data1 == 67 &&
                sink.events[0].sampleOffset == 3 && sink.events[1].sampleOffset == 9, "Moved by +7");

    // Out-of-range settings are clamped by the core itself.
    s[mt::Semitones] = 99;
    s[mt::ScaleOn] = 5;
    s[mt::ScaleC] = -40;
    sink.events.clear();
    const mt::Event c4 = {0, 0x90, 60, 100, 3};
    core.processBlock(s, &c4, 1, sink);
    TEST_ASSERT(sink.events.size() == 1 && sink.events[0].data1 == 72, "Semitones +12, C to C");

    // The note count wraps at 1,000,000 and stays exact.
    mt::Core counter;
    std::vector<mt::Event> block;
    for (int i = 0; i < 100; ++i) {
        block.push_back({0, 0x90, static_cast<uint8_t>(i), 100, 3});
        block.push_back({0, 0x80, static_cast<uint8_t>(i), 0, 3});
    }
    const mt::Settings defaults = mt::defaultSettings();
    CoreSink drain;
    for (int b = 0; b < 10000; ++b) {
        drain.events.clear();
        counter.processBlock(defaults, block.data(), static_cast<uint32_t>(block.size()), drain);
        if (b == 9998) TEST_ASSERT(counter.meters().noteCount == 999900, "Counts up");
    }
    TEST_ASSERT(counter.meters().noteCount == 0, "Wraps at 1,000,000: " << counter.meters().noteCount);
    drain.events.clear();
    counter.processBlock(defaults, block.data(), 1, drain);
    TEST_ASSERT(counter.meters().noteCount == 1 && counter.meters().held == 1, "And counts on");
    TEST_ASSERT(static_cast<float>(mt::kNoteCountWrap - 1) == 999999.0f, "Exact in a float");
    return true;
}

bool test_no_allocation_tools() {
    // Every tool on, settings moving each block (the velocity table rebuilt).
    Rig rig;
    setRandom(rig.dev, {{1, 12, 30}, {2, -12, 30}, {3, 7, 30}});
    setScale(rig.dev, kCMajor);
    std::vector<Ev> heavy;
    for (int i = 0; i < 40; ++i) heavy.push_back(on(i % 16, 20 + i, 1 + 3 * i, static_cast<uint32_t>(i)));
    heavy.push_back(polyAt(0, 20, 9, 50));
    heavy.push_back(cc(1, 123, 0, 50));
    for (int i = 0; i < 40; ++i) heavy.push_back(noteOff(i % 16, 20 + i, 0, 60));
    rig.dev.prepare(heavy);

    const long before = allocation_probe::count.load();
    bool intact = true;
    for (int block = 0; block < 200; ++block) {
        rig.dev.setCapacity(block % 3 == 0 ? 6 : lv::kMaxEventsOut);  // every third block overruns
        rig.dev.setParameter(mt::VelocityOn, static_cast<float>(block & 1));
        rig.dev.setParameter(mt::VelocityDrive, static_cast<float>(block % 201 - 100));
        rig.dev.setParameter(mt::VelocityCompress, static_cast<float>(100 - block % 201));
        rig.dev.setParameter(mt::randomSlotChance(1), static_cast<float>(block % 101));
        rig.dev.runPrepared();
        intact = intact && rig.dev.sentinelsIntact();
        for (int i = 0; i < lv::kMeterCount; ++i) (void)rig.dev.meterPort(i);
    }
    const long after = allocation_probe::count.load();
    TEST_ASSERT(after == before, "run() allocated " << (after - before) << " times");
    TEST_ASSERT(intact, "Nothing written past capacity");
    return true;
}

bool test_full_sink_with_tools() {
    // A random retrigger fan-out past capacity: the table empties, nothing strands.
    Rig rig(2);
    rig.dev.seedRandom(9);
    setRandom(rig.dev, {{1, 12, 33}, {2, -12, 33}});
    for (int i = 0; i < 20 && rig.dev.heldOutputCount(0) < 3; ++i) rig.run({on(0, 60)});
    TEST_ASSERT(rig.dev.heldOutputCount(0) == 3, "Three pitches from one key");
    const auto out = rig.run({noteOff(0, 60)});
    TEST_ASSERT(out.empty() && rig.dev.outputOverrun() && rig.dev.sentinelsIntact(), "Signals cleanup at capacity");
    TEST_ASSERT(rig.dev.heldOutputCount() == 0 && rig.dev.meter("held") == 0, "Table empty");
    TEST_ASSERT(rig.run({noteOff(0, 60)}).empty(), "Late Note Off dropped");
    return true;
}

}  // namespace

int main() {
    std::cout << "\n========================================" << std::endl;
    std::cout << "midi-toolbox LV2 plugin and core tests" << std::endl;
    std::cout << "========================================\n" << std::endl;

    int passed = 0, failed = 0;
    auto runTest = [&](const char* name, bool (*test)()) {
        std::cout << "Running: " << name << std::endl;
        try {
            if (test()) {
                std::cout << "  PASSED\n" << std::endl;
                passed++;
            } else {
                std::cout << "  FAILED\n" << std::endl;
                failed++;
            }
        } catch (const std::exception& e) {
            std::cout << "  EXCEPTION: " << e.what() << "\n" << std::endl;
            failed++;
        }
    };

    runTest("Descriptor",                     test_descriptor);
    runTest("Parameters",                     test_parameters);
    runTest("Parameter contract",             test_parameter_contract);
    runTest("Audio is bit-exact",             test_audio_bit_exact);
    runTest("Note On shift",                  test_note_on_shift);
    runTest("Out of range is dropped",        test_out_of_range_dropped);
    runTest("Note Off uses the start shift",  test_note_off_uses_start_shift);
    runTest("Two keys on one pitch",          test_shared_output_pitch);
    runTest("Retrigger",                      test_retrigger);
    runTest("Polyphonic pressure",            test_poly_pressure);
    runTest("Other messages pass",            test_other_messages_pass);
    runTest("Sample offsets",                 test_offsets);
    runTest("Channels are independent",       test_channels_independent);
    runTest("Host flush",                     test_host_flush);
    runTest("All Notes Off per channel",      test_all_notes_off_per_channel);
    runTest("MIDI ports not connected",       test_null_midi);
    runTest("Full sink",                      test_full_sink);
    runTest("Output buffer too small",        test_output_too_small);
    runTest("Full block",                     test_full_block);
    runTest("Malformed input sequence",       test_malformed_input);
    runTest("No allocation in run()",         test_no_allocation);
    runTest("Settings reload keeps held notes", test_settings_reload_keeps_held_notes);
    runTest("Scale",                          test_scale);
    runTest("Scale after Transpose",          test_scale_after_transpose);
    runTest("Random distribution",            test_random_distribution);
    runTest("Random seed and release",        test_random_seed_and_release);
    runTest("Velocity curve",                 test_velocity_curve);
    runTest("Velocity on the device",         test_velocity_device);
    runTest("Tools together",                 test_tools_together);
    runTest("Meters",                         test_meters);
    runTest("Core alone",                     test_core_alone);
    runTest("No allocation, every tool on",   test_no_allocation_tools);
    runTest("Full sink with tools",           test_full_sink_with_tools);

    std::cout << "========================================" << std::endl;
    std::cout << "Results: " << passed << " passed, " << failed << " failed" << std::endl;
    std::cout << "========================================\n" << std::endl;
    return failed > 0 ? 1 : 0;
}
