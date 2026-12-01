#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// Checks, packs and publishes an Axion extension to Severed Cloud.
// See README.md beside this file.

import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { ZipError, readZip, contentsOf } from './lib/zip.mjs';
import { inspect } from './lib/archive.mjs';
import { PackError, loadSource, build, pack, listing, sourceOf } from './lib/pack.mjs';
import { DEFAULT_URL, CloudError, publish, status } from './lib/cloud.mjs';

const USAGE = `Usage: axion-publish <command> <extension folder> [options]

  check <folder>     Check the extension against Severed Cloud's rules, with no network.
                     Also takes a .zip, to check one made another way.
  pack <folder>      Write <id>-<version>.zip and print its SHA-256.
  publish <folder>   Pack, then publish to Severed Cloud.
  status <folder>    Show which versions Severed Cloud has: live, and waiting for review.

  --dry-run          publish: ask the cloud what would happen, and store nothing.
  --no-build         Do not run cloud.json's build command; pack what is already built.
  --out <folder>     pack: where to write the zip (default: here).

  SEVERED_CLOUD_TOKEN   your publisher token (publish, status)
  SEVERED_CLOUD_URL     default ${DEFAULT_URL}`;

class Refused extends Error {}

const out = line => console.log(line);
const note = line => console.error(line);
const short = digest => (digest ? digest.slice(0, 12) : '');
const kb = bytes => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function parseArgs(argv) {
  const args = { flags: new Set(), positional: [] };
  for (let n = 0; n < argv.length; n++) {
    if (argv[n] === '--out') args.out = argv[++n];
    else if (argv[n].startsWith('--')) args.flags.add(argv[n]);
    else args.positional.push(argv[n]);
  }
  return args;
}

// Builds (unless told not to) and packs, and says what was left out.
function packSource(folder, args) {
  const src = loadSource(folder);
  if (!args.flags.has('--no-build')) build(src);
  const packed = pack(src);
  if (packed.leftOut.length) note(`Left out of the zip: ${packed.leftOut.join(', ')}`);
  return { src, packed };
}

function cloud() {
  const token = process.env.SEVERED_CLOUD_TOKEN;
  if (!token) throw new Refused('Set SEVERED_CLOUD_TOKEN to your publisher token.');
  return { token, url: process.env.SEVERED_CLOUD_URL || DEFAULT_URL };
}

function describe(found, packed) {
  return `${found.manifest.id} ${found.manifest.version}: ${found.files.length} files, ${kb(packed.length)} zipped\n`
    + `  contents ${found.contents}`;
}

function check(target, args) {
  if (existsSync(target) && statSync(target).isFile()) {
    const zip = readFileSync(target);
    out(`${describe(inspect(zip), zip)}\nNothing here that Severed Cloud's rules refuse.`);
    return;
  }
  const { src, packed } = packSource(target, args);
  const found = inspect(packed.zip);
  const { warnings } = listing(src, packed.version);
  warnings.forEach(note);
  out(`${describe(found, packed.zip)}\nNothing here that Severed Cloud's rules refuse. A dry run (publish --dry-run) is the cloud's own answer.`);
}

function packCommand(folder, args) {
  const { packed } = packSource(folder, args);
  const file = path.join(args.out ?? '.', packed.zipName);
  writeFileSync(file, packed.zip);
  out(`${file}\nsha256   ${packed.sha256}\ncontents ${contentsOf(readZip(packed.zip))}`);
}

// The live and pending versions, as the cloud gave them.
function showItem(data) {
  const { live, pending, item } = data;
  out(`  live     ${live ? `${live.version}  contents ${short(live.contents)}  published ${live.published_at ?? ''}` : 'none'}`);
  out(`  pending  ${pending ? `${pending.version}  contents ${short(pending.contents)}  ${pending.status}` : 'none'}`);
  if (pending?.review_note) out(`  reviewer's note: ${pending.review_note}`);
  if (item?.withdrawn) out(`  taken down by Severed${item.withdrawn.at ? ` on ${item.withdrawn.at}` : ''}${item.withdrawn.note ? `: ${item.withdrawn.note}` : ''}`);
  if (item?.url) out(`  ${item.url}`);
}

const RESULTS = {
  in_review: ['sent to review', 'would go to review'],
  published: ['published, and live now', 'would be published, live at once'],
  unchanged: ['unchanged: Severed Cloud already has this', 'would change nothing: Severed Cloud already has this'],
};

function refusal({ status: code, body }) {
  const lines = [];
  // A 422 lists every part that needs fixing, so show them all.
  for (const [part, reasons] of Object.entries(body.errors ?? {})) {
    for (const reason of [].concat(reasons)) lines.push(`${part}: ${reason}`);
  }
  if (!lines.length) lines.push(body.message || `Severed Cloud answered ${code}.`);
  if (code === 401) lines.push('The token in SEVERED_CLOUD_TOKEN is missing, wrong, revoked or past its end date.');
  if (code === 429) lines.push('Too many requests: wait a minute and try again.');
  return lines.join('\n');
}

async function publishCommand(folder, args) {
  const { token, url } = cloud();
  const dryRun = args.flags.has('--dry-run');
  const { src, packed } = packSource(folder, args);
  const { parts, warnings } = listing(src, packed.version);
  warnings.forEach(note);
  const source = sourceOf(src.source);
  if (source.dirty) note('This folder has uncommitted changes, so no source commit is sent with it.');

  const send = () => publish({ url, token, packed, parts, source, dryRun });
  let answer = await send();
  // Two publishes of one extension ran into each other: once more is safe.
  if (answer.status === 409 && answer.body.error === 'conflict') {
    await sleep(2000);
    answer = await send();
  }

  if (answer.status === 200 || answer.status === 201) {
    const data = answer.body.data ?? {};
    const [did, would] = RESULTS[data.would ?? data.result] ?? [data.result, data.would];
    out(`${packed.id} ${packed.version}: ${data.result === 'valid' ? `${would} (dry run, nothing stored)` : did}`);
    out(`  sent     contents ${short(data.contents)}  sha256 ${short(data.sha256)}`);
    showItem(data);
    return;
  }

  let message = refusal(answer);
  if (answer.body.error === 'version_exists') {
    // Say what is live, so it is clear whether this version already went out.
    const now = await status({ url, token, id: packed.id }).catch(() => null);
    const live = now?.body?.data?.live;
    if (live) message += `\n  live: ${live.version}, contents ${short(live.contents)}; yours: contents ${short(contentsOf(readZip(packed.zip)))}`;
  }
  throw new Refused(`${packed.id} ${packed.version} was not ${dryRun ? 'accepted' : 'published'}.\n${message}`);
}

async function statusCommand(folder) {
  const { token, url } = cloud();
  const src = loadSource(folder);
  // The built folder's extension.json if it is there, else the source's.
  const manifestFile = [src.packFolder, src.source].map(dir => path.join(dir, 'extension.json')).find(existsSync);
  if (!manifestFile) throw new Refused(`There is no extension.json in ${folder}.`);
  const { id } = JSON.parse(readFileSync(manifestFile, 'utf8'));

  const answer = await status({ url, token, id });
  if (answer.status === 404) {
    out(`${id}: Severed Cloud has no extension with this id from your account.`);
    return;
  }
  if (answer.status !== 200) throw new Refused(refusal(answer));
  out(`${id}${answer.body.data?.item?.official ? '  (official)' : ''}`);
  showItem(answer.body.data ?? {});

  // What this folder would send, if it is built, to compare with what is live.
  if (existsSync(path.join(src.packFolder, 'extension.json'))) {
    const packed = pack(src);
    const mine = contentsOf(readZip(packed.zip));
    const same = [['live', answer.body.data?.live], ['pending', answer.body.data?.pending]].find(([, version]) => version?.contents === mine);
    out(`  here     ${packed.version}  contents ${short(mine)}  ${same ? `the same files as the ${same[0]} version` : 'not the files of any version above'}`);
  }
}

const COMMANDS = { check, pack: packCommand, publish: publishCommand, status: statusCommand };

const args = parseArgs(process.argv.slice(2));
const [command, target] = args.positional;
if (!COMMANDS[command] || !target || args.flags.has('--help')) {
  console.error(USAGE);
  process.exit(command === undefined || args.flags.has('--help') ? 0 : 2);
}

try {
  await COMMANDS[command](target, args);
} catch (error) {
  if (![Refused, ZipError, PackError, CloudError].some(kind => error instanceof kind)) throw error;
  console.error(error.message);
  process.exit(1);
}
