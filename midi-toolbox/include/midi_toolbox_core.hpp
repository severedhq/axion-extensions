// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

#pragma once

#include <array>
#include <cstdint>

// The MIDI Toolbox core: the note rules, the four tools and the panel meters,
// with no dependency on any host or on LV2. The LV2 plugin
// (midi_toolbox_lv2.hpp) wraps it: it feeds it events, gives it a sink, and
// passes it the settings and publishes its meters.
//
// Each Note On (velocity > 0) goes through the tools in this order:
//   Transpose  pitch + semitones + 12 * octave.
//   Random     when on: one roll per note. The slots that are on, in slot
//              order, each own a slice `chance` % wide of the roll; when their
//              chances add up to more than 100, every slice is scaled by
//              100 / total. A roll inside a slice adds that slot's shift; a
//              roll outside every slice leaves the note alone. At most one
//              slot applies to a note.
//   Scale      when on: pitch class `in` = p mod 12 plays the class its
//              setting names (`out`); the note moves by d = (out - in) mod 12,
//              less 12 when d >= 6, so it goes to the nearest pitch of that
//              class and a tritone tie goes down.
//   Velocity   when on: the Note On velocity through the curve of
//              velocityCurve() (release velocities and pressure untouched).
// A pitch outside 0..127 after the three pitch tools is dropped and not
// recorded, so its Note Off has nothing to release.
//
// MIDI rules, per event in input order, offsets kept (held non-decreasing):
//   - Note Off, or Note On with velocity 0: releases the output pitches its
//     input pitch was started at (whatever the settings are now), in the same
//     form and with the same release velocity. With nothing recorded it is
//     dropped.
//   - Polyphonic pressure: sent to each output pitch its input pitch holds;
//     dropped when it holds none.
//   - CC 123 (All Notes Off) and CC 120 (All Sound Off): forget everything
//     held on that channel, and pass the CC on.
//   - Anything else passes unchanged.
//
// The table, per channel:
//   held[in]   the set of output pitches started from input pitch `in` and not
//              yet released (a 128-bit mask). A retrigger (the same input
//              pitch again before its release) adds to the set, so one Note
//              Off releases every note that was started from it, whatever
//              each start's settings or random roll were.
//   holders[o] how many input pitches hold output pitch `o`. Two keys can land
//              on one output pitch (a scale, a random shift, a setting moved
//              between them); the output Note Off is sent only when the last
//              of them is released, so lifting one key never cuts a note
//              another key still holds.
//
// Changing a setting sends nothing: held notes keep sounding at their pitch
// until released, and nothing retriggers. Settings are taken once per block
// (beginBlock).
//
// A full sink: when push() returns false the host has lost what this block
// sent and the notes already sounding (Axion then releases every note this
// device holds in the devices after it). processEvent() then clears the whole
// table, which is exactly what is sounding downstream (nothing), and returns
// false; the
// caller stops the block. Later Note Offs for keys still down are dropped.
//
// Real time: no member function allocates, locks, logs or makes a system
// call. The table is a fixed member array (~34 KB).

namespace midi_toolbox {

/// One channel-voice MIDI message inside the current block.
struct Event {
    uint32_t sampleOffset = 0;
    uint8_t status = 0;  // 0x80..0xEF
    uint8_t data1 = 0;
    uint8_t data2 = 0;
    uint8_t length = 3;  // 2 for Program Change / Channel Pressure
};

/// Where the core writes what it sends.
class EventSink {
public:
    /// Append an event; false when the sink is full (the event is lost).
    virtual bool push(const Event& event) = 0;

protected:
    ~EventSink() = default;
};

enum Param : int {
    Semitones = 0,
    Octave = 1,
    RandomOn = 2,
    // Random slot n (1..8): RandomSlotOn(n), RandomSlotShift(n), RandomSlotChance(n).
    Random1On = 3,
    ScaleOn = 27,
    ScaleC = 28,  // ScaleC + pitch class (0 = C .. 11 = B): the class it plays
    VelocityOn = 40,
    VelocityDrive = 41,
    VelocityCompress = 42,
    VelocityOutLow = 43,
    VelocityOutHigh = 44,
    kParamCount = 45,
};

inline constexpr int kRandomSlots = 8;
constexpr int randomSlotOn(int slot) { return Random1On + 3 * (slot - 1); }
constexpr int randomSlotShift(int slot) { return Random1On + 1 + 3 * (slot - 1); }
constexpr int randomSlotChance(int slot) { return Random1On + 2 + 3 * (slot - 1); }
static_assert(randomSlotChance(kRandomSlots) + 1 == ScaleOn, "slots fill 3..26");
static_assert(ScaleC + 12 == VelocityOn, "one scale setting per pitch class");

/// A parameter in plain manifest units; every one is a whole number.
struct ParamSpec {
    const char* key;  // manifest id
    int min;
    int max;
    int def;
};

/// The spec of each parameter, in index order (= the manifest's).
const ParamSpec& paramSpec(int index);

/// The setting a plain value gives: rounded to the nearest whole number and
/// clamped to the range. Not finite: the default.
int toSetting(int index, float value);

/// Every parameter's setting, in index order.
using Settings = std::array<int, kParamCount>;

/// The defaults: every tool off, the scale map the identity.
Settings defaultSettings();

/// Velocity's curve, in double precision; the panel's drawing uses the same
/// formula. For a Note On velocity v (1..127):
///   x  = (v - 1) / 126
///   y  = x ^ (4 ^ (-drive / 100))      drive +100 lifts soft notes (x^0.25)
///   t  = 2y - 1,  g = 4 ^ (compress / 100),  t' = sign(t) * |t| ^ g
///   z  = (t' + 1) / 2                  compress > 0 pulls to the middle
///   out = round(low + z * (high - low)), clamped to 1..127
/// low > high inverts. Rounding is half up, as JavaScript's Math.round.
int velocityCurve(int velocity, int drive, int compress, int low, int high);

/// Values the panel reads (the device's meter.<key> ports). Every one is a
/// whole number, exact in a float.
struct Meters {
    int noteIn = -1;      // pitch of the last Note On received, -1 before any
    int noteOut = -1;     // the pitch it was sent at, -1 if dropped or none yet
    int velocityIn = 0;   // its velocity, 0 before any
    int velocityOut = 0;  // the velocity it was sent at, 0 if dropped or none
    int randomSlot = 0;   // 1..8: the Random slot applied to it; 0 = none
    int noteCount = 0;    // Note Ons received, wrapping at kNoteCountWrap
    int held = 0;         // output pitches held now, every channel
};
inline constexpr int kNoteCountWrap = 1000000;

class Core {
public:
    Core();

    /// Take the settings for the block (clamped again here). Rebuilds the
    /// velocity table only when a curve setting changed.
    void beginBlock(const Settings& settings);

    /// One input event. False when the sink was full: the table is cleared
    /// and the caller stops the block.
    bool processEvent(const Event& event, EventSink& sink);

    /// beginBlock(), then every event in order until the sink is full.
    /// False when it was.
    bool processBlock(const Settings& settings, const Event* events, uint32_t count, EventSink& sink);

    /// Restart the Random tool's sequence (0 picks a fixed nonzero seed).
    void seedRandom(uint32_t seed);

    const Meters& meters() const { return meters_; }

    // Between blocks only.
    /** Output pitches currently held on a channel (0..15). */
    int heldOutputCount(int channel) const;
    /** Output pitches currently held on every channel. */
    int heldOutputCount() const { return meters_.held; }
    /** Whether input pitch `pitch` on `channel` holds any output pitch. */
    bool isHeld(int channel, int pitch) const;

private:
    struct Mask {
        uint64_t bits[2] = {0, 0};
        bool empty() const { return (bits[0] | bits[1]) == 0; }
        bool test(int p) const { return (bits[p >> 6] >> (p & 63)) & 1u; }
        void set(int p) { bits[p >> 6] |= uint64_t{1} << (p & 63); }
    };
    struct Channel {
        std::array<Mask, 128> held{};
        std::array<uint8_t, 128> holders{};
    };

    bool noteOn(EventSink& out, const Event& in, uint32_t offset);
    bool noteOff(EventSink& out, const Event& in, uint32_t offset);
    bool polyPressure(EventSink& out, const Event& in, uint32_t offset);
    int rollSlot();  // 0 = none, else the slot (1..8)
    void clearChannel(int channel);
    void clearAll();

    // Taken by beginBlock().
    int shift_ = 0;
    bool randomOn_ = false;
    int slotShift_[kRandomSlots] = {};
    int slotEnd_[kRandomSlots] = {};  // cumulative chance at each slot's slice end
    int rollRange_ = 100;             // max(100, the chances of the slots that are on)
    bool scaleOn_ = false;
    int scaleMove_[12] = {};          // semitones each pitch class moves
    bool velocityOn_ = false;
    int curve_[4] = {-1, -1, -1, -1}; // drive, compress, low, high of velocity_ (none yet)
    std::array<uint8_t, 128> velocity_{};  // [0] unused: velocity 0 is a Note Off

    uint32_t rng_ = 0;
    Meters meters_;
    uint32_t last_ = 0;  // keeps offsets non-decreasing within a block
    std::array<Channel, 16> channels_{};
};

}  // namespace midi_toolbox
