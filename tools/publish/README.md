# axion-publish

Checks, packs and publishes an Axion extension to
[Severed Cloud](https://cloud.severedcircuits.com) from the command line or a
CI job. It needs Node 18 or newer and nothing else.

```sh
node tools/publish/axion-publish.mjs check grid-editor
node tools/publish/axion-publish.mjs publish grid-editor --dry-run
node tools/publish/axion-publish.mjs publish grid-editor
node tools/publish/axion-publish.mjs status grid-editor
```

| Command | What it does |
|---|---|
| `check <folder>` | Packs the extension in memory and checks it against the cloud's rules, with no network. Also takes a `.zip` made some other way. |
| `pack <folder>` | Writes `<id>-<version>.zip` and prints its SHA-256. |
| `publish <folder>` | Packs, then sends the zip, its pictures and its listing in one request. With `--dry-run` the cloud says what would happen and stores nothing. |
| `status <folder>` | Shows the live version and any version waiting for review, and whether this folder holds the same files. |

`publish` and `status` read your publisher token from `SEVERED_CLOUD_TOKEN`.
Make one on Severed Cloud under Account › Developer. `SEVERED_CLOUD_URL` points
the tool at another cloud, such as a local one. The cloud's side of all this is
described at <https://cloud.severedcircuits.com/developers>.

A publish goes to Severed's review, and the version on the cloud stays live
until yours is approved. Publishing the same thing twice changes nothing, so a
CI job can be run again. A published version never changes: to publish a fix,
raise `version` in `extension.json`.

## What goes in the zip

Only what an extension is made of: `extension.json`, `image.png`, `README*`,
`LICENSE*` and the folders `Devices`, `Presets`, `Models`, `IRs`, `Reverbs`,
`Cabinets`, `Images`, `Media`, `Setlists`, `Songs` and `ui`. Anything else at
the top of the folder (tests, a screenshot) stays out, and the tool says what it
left out so a misspelt folder gets noticed. Hidden files stay out everywhere.

The same files always give the same zip, on any machine.

## cloud.json

Optional, beside `extension.json`. It says what goes on the extension's page,
and how to build an extension that has to be built first.

```json
{
  "tags": ["midi"],
  "description": "README-player.md",
  "screenshot": "screenshot.jpg",
  "build": "make package",
  "folder": "dist/com.severedinc.midi-toolbox"
}
```

| Field | |
|---|---|
| `tags` | Up to five short labels the extension is listed under, such as `midi` or `rig editor`. The first one is shown on its card. |
| `description` | A text file whose contents become the page's description. Without it, a new extension gets the `description` from `extension.json`. |
| `screenshot` | The picture at the top of the page. |
| `build` | A command to run in this folder before packing. It never sees your token. |
| `folder` | The folder to pack, if the build puts the extension somewhere else. |

`image.png` is the picture on the extension's card: at least 1000 × 1000,
square if you can. If there is a `CHANGELOG.md`, the section headed with the
version (`## 1.3.0`) is sent as what changed.

## Tests

```sh
cd tools/publish && node --test
```

`tests/extension-zips/` is a copy of Severed Cloud's own test zips, with the
answer the cloud gives for each. `check` has to agree with every one. Where
the tool and the cloud ever disagree, the cloud is right: `publish --dry-run`
is its own answer.
