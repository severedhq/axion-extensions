// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

#include "midi_toolbox_core.hpp"

#include <algorithm>
#include <cmath>

namespace midi_toolbox {

namespace {
constexpr uint8_t kNoteOff = 0x80;
constexpr uint8_t kNoteOn = 0x90;
constexpr uint8_t kPolyPressure = 0xA0;
constexpr uint8_t kControlChange = 0xB0;
constexpr uint8_t kAllSoundOff = 120;
constexpr uint8_t kAllNotesOff = 123;

constexpr uint32_t kDefaultSeed = 0x9E3779B9u;

constexpr ParamSpec kSpecs[kParamCount] = {
    {"semitones", -12, 12, 0},
    {"octave", -3, 3, 0},
    {"random_on", 0, 1, 0},
    {"random_1_on", 0, 1, 0}, {"random_1_shift", -24, 24, 12},  {"random_1_chance", 0, 100, 10},
    {"random_2_on", 0, 1, 0}, {"random_2_shift", -24, 24, -12}, {"random_2_chance", 0, 100, 10},
    {"random_3_on", 0, 1, 0}, {"random_3_shift", -24, 24, 7},   {"random_3_chance", 0, 100, 10},
    {"random_4_on", 0, 1, 0}, {"random_4_shift", -24, 24, -7},  {"random_4_chance", 0, 100, 10},
    {"random_5_on", 0, 1, 0}, {"random_5_shift", -24, 24, 5},   {"random_5_chance", 0, 100, 10},
    {"random_6_on", 0, 1, 0}, {"random_6_shift", -24, 24, -5},  {"random_6_chance", 0, 100, 10},
    {"random_7_on", 0, 1, 0}, {"random_7_shift", -24, 24, 3},   {"random_7_chance", 0, 100, 10},
    {"random_8_on", 0, 1, 0}, {"random_8_shift", -24, 24, -3},  {"random_8_chance", 0, 100, 10},
    {"scale_on", 0, 1, 0},
    {"scale_c", 0, 11, 0},  {"scale_cs", 0, 11, 1}, {"scale_d", 0, 11, 2},   {"scale_ds", 0, 11, 3},
    {"scale_e", 0, 11, 4},  {"scale_f", 0, 11, 5},  {"scale_fs", 0, 11, 6},  {"scale_g", 0, 11, 7},
    {"scale_gs", 0, 11, 8}, {"scale_a", 0, 11, 9},  {"scale_as", 0, 11, 10}, {"scale_b", 0, 11, 11},
    {"velocity_on", 0, 1, 0},
    {"velocity_drive", -100, 100, 0},
    {"velocity_compress", -100, 100, 0},
    {"velocity_out_low", 1, 127, 1},
    {"velocity_out_high", 1, 127, 127},
};
}  // namespace

const ParamSpec& paramSpec(int index) {
    return kSpecs[std::clamp(index, 0, kParamCount - 1)];
}

int toSetting(int index, float value) {
    const ParamSpec& s = paramSpec(index);
    if (!std::isfinite(value)) return s.def;
    // Clamp before rounding: lround of a huge float is undefined.
    const float v = std::clamp(value, static_cast<float>(s.min), static_cast<float>(s.max));
    return static_cast<int>(std::lround(v));
}

Settings defaultSettings() {
    Settings s{};
    for (int i = 0; i < kParamCount; ++i) s[static_cast<size_t>(i)] = kSpecs[i].def;
    return s;
}

namespace {
// The curve with its two exponents already worked out: 4 ^ (-drive / 100) and
// 4 ^ (compress / 100) are the same for a whole table.
int shapeVelocity(int velocity, double driveExp, double compressExp, int low, int high) {
    const double x = (std::clamp(velocity, 1, 127) - 1) / 126.0;
    const double y = std::pow(x, driveExp);
    const double t = 2.0 * y - 1.0;
    const double shaped = t < 0.0 ? -std::pow(-t, compressExp) : std::pow(t, compressExp);
    const double z = (shaped + 1.0) / 2.0;
    // Half up: the value is never negative here, so std::floor(v + 0.5) is
    // what Math.round gives.
    const double out = std::floor(low + z * (high - low) + 0.5);
    return static_cast<int>(std::clamp(out, 1.0, 127.0));
}
}  // namespace

int velocityCurve(int velocity, int drive, int compress, int low, int high) {
    return shapeVelocity(velocity, std::pow(4.0, -drive / 100.0), std::pow(4.0, compress / 100.0), low, high);
}

Core::Core() {
    seedRandom(0);
    beginBlock(defaultSettings());
}

void Core::seedRandom(uint32_t seed) {
    rng_ = seed != 0 ? seed : kDefaultSeed;
}

void Core::beginBlock(const Settings& in) {
    auto get = [&](int i) {
        const ParamSpec& s = kSpecs[i];
        return std::clamp(in[static_cast<size_t>(i)], s.min, s.max);
    };

    shift_ = get(Semitones) + 12 * get(Octave);

    randomOn_ = get(RandomOn) != 0;
    int total = 0;
    for (int n = 1; n <= kRandomSlots; ++n) {
        if (get(randomSlotOn(n)) != 0) total += get(randomSlotChance(n));
        slotEnd_[n - 1] = total;
        slotShift_[n - 1] = get(randomSlotShift(n));
    }
    rollRange_ = std::max(100, total);

    scaleOn_ = get(ScaleOn) != 0;
    for (int pc = 0; pc < 12; ++pc) {
        int d = ((get(ScaleC + pc) - pc) % 12 + 12) % 12;
        if (d >= 6) d -= 12;
        scaleMove_[pc] = d;
    }

    velocityOn_ = get(VelocityOn) != 0;
    const int curve[4] = {get(VelocityDrive), get(VelocityCompress), get(VelocityOutLow), get(VelocityOutHigh)};
    if (!std::equal(curve, curve + 4, curve_)) {
        std::copy(curve, curve + 4, curve_);
        // A knob turning rebuilds this every block, on the audio thread:
        // two pow() per entry, the exponents taken once.
        const double driveExp = std::pow(4.0, -curve_[0] / 100.0);
        const double compressExp = std::pow(4.0, curve_[1] / 100.0);
        for (int v = 1; v < 128; ++v)
            velocity_[static_cast<size_t>(v)] =
                static_cast<uint8_t>(shapeVelocity(v, driveExp, compressExp, curve_[2], curve_[3]));
    }

    last_ = 0;
}

bool Core::processBlock(const Settings& settings, const Event* events, uint32_t count, EventSink& sink) {
    beginBlock(settings);
    for (uint32_t i = 0; i < count; ++i)
        if (!processEvent(events[i], sink)) return false;
    return true;
}

bool Core::processEvent(const Event& event, EventSink& sink) {
    const uint32_t offset = std::max(event.sampleOffset, last_);
    last_ = offset;
    const uint8_t kind = event.status & 0xF0;
    bool ok = true;
    if (kind == kNoteOn && event.data2 > 0) {
        ok = noteOn(sink, event, offset);
    } else if (kind == kNoteOff || kind == kNoteOn) {
        ok = noteOff(sink, event, offset);
    } else if (kind == kPolyPressure) {
        ok = polyPressure(sink, event, offset);
    } else {
        if (kind == kControlChange && (event.data1 == kAllNotesOff || event.data1 == kAllSoundOff))
            clearChannel(event.status & 0x0F);
        Event copy = event;
        copy.sampleOffset = offset;
        ok = sink.push(copy);
    }
    if (!ok) clearAll();
    return ok;
}

int Core::rollSlot() {
    // xorshift32: voodoo prng w/ fixed sequence per seed, good for deterministic randomizing so presets are consistent between loads.
    rng_ ^= rng_ << 13;
    rng_ ^= rng_ >> 17;
    rng_ ^= rng_ << 5;
    // A roll in [0, rollRange_): 24 bits of the word, scaled.
    const double roll = (rng_ >> 8) * (1.0 / 16777216.0) * rollRange_;
    for (int n = 0; n < kRandomSlots; ++n)
        if (roll < slotEnd_[n]) return n + 1;  // an off slot or a 0 % one has no width
    return 0;
}

bool Core::noteOn(EventSink& out, const Event& in, uint32_t offset) {
    if (in.data1 > 127) return true;  // malformed: not a pitch

    meters_.noteIn = in.data1;
    meters_.velocityIn = in.data2;
    meters_.noteCount = (meters_.noteCount + 1) % kNoteCountWrap;
    meters_.noteOut = -1;
    meters_.velocityOut = 0;
    meters_.randomSlot = 0;

    int to = in.data1 + shift_;
    if (randomOn_) {
        const int slot = rollSlot();
        meters_.randomSlot = slot;
        if (slot > 0) to += slotShift_[slot - 1];
    }
    if (scaleOn_) to += scaleMove_[((to % 12) + 12) % 12];
    if (to < 0 || to > 127) return true;  // off the keyboard: dropped, not recorded

    Event e = in;
    e.sampleOffset = offset;
    e.data1 = static_cast<uint8_t>(to);
    if (velocityOn_ && in.data2 <= 127) e.data2 = velocity_[in.data2];
    if (!out.push(e)) return false;
    meters_.noteOut = to;
    meters_.velocityOut = e.data2;

    Channel& c = channels_[in.status & 0x0F];
    Mask& m = c.held[in.data1];
    if (!m.test(to)) {
        m.set(to);
        if (c.holders[static_cast<size_t>(to)]++ == 0) ++meters_.held;
    }
    return true;
}

bool Core::noteOff(EventSink& out, const Event& in, uint32_t offset) {
    if (in.data1 > 127) return true;
    Channel& c = channels_[in.status & 0x0F];
    Mask& m = c.held[in.data1];
    if (m.empty()) return true;  // nothing was started from it
    Event e = in;                // same form (0x80, or 0x90 velocity 0), same release velocity
    e.sampleOffset = offset;
    for (int word = 0; word < 2; ++word) {
        uint64_t bits = m.bits[word];
        while (bits) {
            const int to = word * 64 + __builtin_ctzll(bits);
            bits &= bits - 1;
            uint8_t& n = c.holders[static_cast<size_t>(to)];
            if (n > 0 && --n == 0) --meters_.held;
            if (n != 0) continue;  // another key still holds this pitch
            e.data1 = static_cast<uint8_t>(to);
            if (!out.push(e)) return false;
        }
    }
    m = Mask{};
    return true;
}

bool Core::polyPressure(EventSink& out, const Event& in, uint32_t offset) {
    if (in.data1 > 127) return true;
    const Mask& m = channels_[in.status & 0x0F].held[in.data1];
    Event e = in;
    e.sampleOffset = offset;
    for (int word = 0; word < 2; ++word) {
        uint64_t bits = m.bits[word];
        while (bits) {
            e.data1 = static_cast<uint8_t>(word * 64 + __builtin_ctzll(bits));
            bits &= bits - 1;
            if (!out.push(e)) return false;
        }
    }
    return true;
}

void Core::clearChannel(int channel) {
    Channel& c = channels_[static_cast<size_t>(channel & 0x0F)];
    meters_.held -= heldOutputCount(channel);
    c = Channel{};
}

void Core::clearAll() {
    for (Channel& c : channels_) c = Channel{};
    meters_.held = 0;
}

int Core::heldOutputCount(int channel) const {
    const Channel& c = channels_[static_cast<size_t>(channel & 0x0F)];
    return static_cast<int>(std::count_if(c.holders.begin(), c.holders.end(), [](uint8_t n) { return n > 0; }));
}

bool Core::isHeld(int channel, int pitch) const {
    if (pitch < 0 || pitch > 127) return false;
    return !channels_[static_cast<size_t>(channel & 0x0F)].held[static_cast<size_t>(pitch)].empty();
}

}  // namespace midi_toolbox
