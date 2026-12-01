// SPDX-FileCopyrightText: 2026 Severed Inc.
// SPDX-License-Identifier: MIT

// The two requests the tool makes to Severed Cloud: publish a version, and ask
// how an extension stands.

export const DEFAULT_URL = 'https://cloud.severedcircuits.com';

export class CloudError extends Error {}

const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000;

async function request(url, token, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
  } catch (error) {
    throw new CloudError(`Could not reach ${new URL(url).origin}: ${error.cause?.message ?? error.message}`);
  }
  const text = await response.text();
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: a proxy's error page, say. The status says enough.
  }
  return { status: response.status, body };
}

const endpoint = base => `${base.replace(/\/+$/, '')}/api/v1/publish/extensions`;

// Sends one version: the zip, its pictures and its listing, in one request.
export function publish({ url, token, packed, parts, source = {}, dryRun = false }) {
  const form = new FormData();
  form.append('file', new Blob([packed.zip], { type: 'application/zip' }), packed.zipName);
  form.append('image', new Blob([parts.image.data]), parts.image.name);
  if (parts.screenshot) form.append('screenshot', new Blob([parts.screenshot.data]), parts.screenshot.name);
  // An empty part counts as left out on the cloud, so only send what there is.
  if (parts.description) form.append('description', parts.description);
  for (const tag of parts.tags ?? []) form.append('tags[]', tag);
  if (parts.changelog) form.append('changelog', parts.changelog);
  if (source.repo) form.append('source_repo', source.repo);
  if (source.commit) form.append('source_commit', source.commit);
  if (dryRun) form.append('dry_run', '1');

  return request(endpoint(url), token, { method: 'POST', body: form });
}

export function status({ url, token, id }) {
  return request(`${endpoint(url)}/${encodeURIComponent(id)}`, token);
}
