# axion-extensions
Extensions for the Axion guitar amp modeler and multi-effects by Severed.

Browse these extensions and more at [Severed Cloud](https://cloud.severedcircuits.com/axion/extensions).

| Folder | Extension | What it shows |
|---|---|---|
| [midi-toolbox](midi-toolbox/) | MIDI Toolbox | A device: an LV2 plugin that changes MIDI, a custom touch panel, presets |
| [grid-editor](grid-editor/) | Grid Rig Editor | A screen that takes over Rig mode: a touch grid over the built-in rig editing |
| [tenfold](tenfold/) | Tenfold | Expands Axion to 100 scenes and 100 stomps per rig in ten pages of ten, paged by tapping, swiping, the Switches screen and knob holds |

## Publishing

[tools/publish](tools/publish/) is the command-line tool that checks, packs and publishes an extension to Severed Cloud. It works for your own extensions too.

## Claude skills

Skills for [Claude Code](https://claude.com/claude-code) that build Axion content with you.

| Folder | Skill | What it does |
|---|---|---|
| [claude-skills/axion-device](claude-skills/axion-device/) | axion-device | Gives a VST3 or LV2 plugin its own touch-screen panel on Axion: asks about the plugin and the look you want, then writes the device folder (manifest, panel, presets) ready to drag onto the unit's share |

To install one in Claude Code, copy its folder into `~/.claude/skills/`, so that `~/.claude/skills/axion-device/SKILL.md` exists.
