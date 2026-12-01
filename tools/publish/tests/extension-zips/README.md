# Extension test zips

Zips that Severed Cloud's extension rules (`app/Uploads/ExtensionArchive.php`
and `CanonicalZip.php`) must accept or refuse, and `verdicts.json`, the list
of what each one must get.

## verdicts.json

For every zip in this folder, one entry under `zips`, by file name:

- `"verdict": "accepted"`, with the extension's `id` and `version` and the
  paths of the programs it carries (`executables`);
- `"verdict": "refused"`, with the exact `reason` the cloud gives.

`tests/Feature/ExtensionZipVerdictsTest.php` checks each zip as an upload is
checked and fails if a zip is missing from the list or the list names a zip
that is not here.

The publish tool in `axion-extensions` re-implements these rules for its
local `check`. Its tests run over a copy of this folder, so both are held to
the same answers (docs/extension-publishing.md §6). When a rule or a reason
changes here, update `verdicts.json` and copy the folder there too.

## Where the zips come from

- `infozip.zip`, `python-*.zip`: made once by those tools, see
  `tests/Feature/ExtensionZipLayoutTest.php`. They cannot be made again here.
- `accepted-*.zip`, `refused-*.zip`: written by
  `tests/Support/ExtensionZipFixtures.php`. Each refused zip breaks one rule,
  named by its file name. Run from the repository's root:

  ```
  docker compose exec -T api php tests/Support/make-extension-zips.php
  ```

  The output is the same bytes every time; a test fails if the zips here differ
  from what the generator writes. Add a zip by adding it to the generator,
  running it, and adding its verdict to `verdicts.json`.
