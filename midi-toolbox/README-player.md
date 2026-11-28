# MIDI Toolbox

A MIDI device for your rigs. Put it in a chain in front of an instrument (Asunder, The Reverend,
Basic Synth or any VST instrument) and it changes the notes on their way there, with four tools a
note meets in turn:

- **Transpose** moves every note up or down by semitones and octaves.
- **Random** now and then moves a note by an interval you choose. Up to eight shifts, each with
  its own chance: an octave up one note in ten, a fifth down one in five.
- **Scale** keeps what you play in a key: pick a root and a scale, and every note outside it
  plays the nearest note inside. Or tell each of the twelve notes what to play.
- **Velocity** changes how hard notes arrive: lift soft notes, even out your playing, or play
  every note at one velocity.

A note always ends at the pitch it started on, even if you change a setting while holding it.
Only the chain MIDI Toolbox sits in hears the changed notes; other chains hear what you played.
Audio passes through untouched, with no added latency. Bypassed, notes pass through unchanged.

## Installing

On your Axion: **Library › Cloud**, find MIDI Toolbox and tap **Install**. It then shows in the
device browser under **MIDI**, with its twelve presets (Octave Up, C Major, Thirds Above in C,
Fixed Velocity and more).

Turning the extension off in **Settings › Extensions**, or uninstalling it, takes the device away;
rigs that use it still load and play, without it.

MIDI Toolbox's page on Severed Cloud covers every control.
