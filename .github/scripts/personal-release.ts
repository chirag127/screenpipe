// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { sha256 } from './personal-windows-artifact';
import { verifyPersonalArtifact } from './verify-personal-artifact';

const SOURCE = 'chirag127/screenpipe';
const TARGET = 'chirag127/screenpipe-releases';

export function releaseTag(sha: string, runId: string, attempt: number): string {
  if (!/^[a-f0-9]{40}$/.test(sha) || !/^[1-9][0-9]*$/.test(runId) || !Number.isSafeInteger(attempt) || attempt < 1) {
    throw new Error('Exact source SHA, run ID and attempt required');
  }
  return `personal-${sha}-${runId}-${attempt}`;
}

export function validateBuild(run: any, sha: string, runId: string): void {
  releaseTag(sha, runId, run.run_attempt);
  if (String(run.id) !== runId || run.head_sha !== sha || run.head_branch !== 'main' ||
      !['push', 'workflow_dispatch'].includes(run.event) || run.status !== 'completed' ||
      run.conclusion !== 'success' || run.path !== '.github/workflows/personal-windows-build.yml' ||
      run.repository?.full_name !== SOURCE || run.head_repository?.full_name !== SOURCE) {
    throw new Error('Not an exact successful main personal build');
  }
}

export function validateTarget(repository: any): void {
  if (repository.full_name !== TARGET || repository.private !== true || repository.archived !== false) {
    throw new Error('Private release target identity/privacy mismatch');
  }
}

export function planAssets(assets: any[], expected: Record<string, string>, draft: boolean): string[] {
  const seen = new Set<string>();
  for (const asset of assets) {
    if (!Object.hasOwn(expected, asset.name) || seen.has(asset.name) || asset.state !== 'uploaded' ||
        asset.digest !== `sha256:${expected[asset.name]}`) throw new Error('Unexpected or mismatched release asset');
    seen.add(asset.name);
  }
  const missing = Object.keys(expected).filter(name => !seen.has(name));
  if (!draft && missing.length) throw new Error('Published release is incomplete; refusing mutation');
  return missing;
}

// No shell interpolation and no execution of downloaded artifact content.
async function request(path: string, token: string, method = 'GET', body?: unknown): Promise<any> {
  const response = await fetch(`https://api.github.com/${path}`, {
    method, redirect: 'error',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 404 && method === 'GET') return null;
  if (!response.ok) throw new Error(`GitHub ${method} failed (${response.status})`);
  return response.json();
}

export async function deliver(directory: string, sha: string, runId: string, environment: Record<string, string | undefined> = process.env): Promise<void> {
  // Secret existence does not establish scope. An owner must first review the
  // existing fine-grained token and restrict it to Contents:write on TARGET.
  if (environment.PERSONAL_RELEASES_CREDENTIAL_REVIEWED !== 'true') {
    throw new Error('Review target-only RELEASES_PAT permissions before enabling private delivery');
  }
  const sourceToken = environment.SOURCE_TOKEN;
  const releaseToken = environment.RELEASES_TOKEN;
  if (!sourceToken || !releaseToken) throw new Error('Separate source-read and target-write credentials required');
  const run = await request(`repos/${SOURCE}/actions/runs/${runId}`, sourceToken);
  validateBuild(run, sha, runId);
  const artifacts = await request(`repos/${SOURCE}/actions/runs/${runId}/artifacts?per_page=100`, sourceToken);
  if (artifacts.total_count !== 1 || artifacts.artifacts.length !== 1 || artifacts.artifacts[0].expired ||
      artifacts.artifacts[0].name !== `personal-windows-x64-${sha}`) throw new Error('Unexpected build artifacts');
  verifyPersonalArtifact(directory, sha, runId, 'nsis');
  const manifest = JSON.parse(readFileSync(join(directory, 'source.json'), 'utf8'));
  if (manifest.runAttempt !== run.run_attempt) throw new Error('Artifact run attempt mismatch');
  const names = ['screenpipe-unsigned-x64-setup.exe', 'source.json', 'SHA256SUMS'];
  const expected = Object.fromEntries(names.map(name => [name, sha256(readFileSync(join(directory, name)))]));
  const tag = releaseTag(sha, runId, run.run_attempt);
  const body = `Personal Windows x64 NSIS installer. Unsigned release build; installation requires UAC.\nSource: ${SOURCE}@${sha}\nBuild: https://github.com/${SOURCE}/actions/runs/${runId}/attempts/${run.run_attempt}\nChecksums are not a publisher signature. Windows security policy still applies.`;
  const guard = async () => validateTarget(await request(`repos/${TARGET}`, releaseToken));
  await guard();
  // The tag endpoint does not find unpublished drafts. Include drafts when
  // resuming an interrupted upload rather than creating a duplicate release.
  let release: any;
  for (let page = 1; ; page++) {
    const releases = await request(`repos/${TARGET}/releases?per_page=100&page=${page}`, releaseToken);
    if (!Array.isArray(releases)) throw new Error('Release listing unavailable');
    const matches = releases.filter(candidate => candidate.tag_name === tag);
    if (matches.length > 1 || (release && matches.length)) throw new Error('Duplicate personal release');
    if (matches.length) release = matches[0];
    if (releases.length < 100) break;
  }
  if (!release) {
    const target = await request(`repos/${TARGET}`, releaseToken);
    validateTarget(target);
    // Target repository has independent history; never pretend the source SHA
    // exists there. Pin the target tag to its current default-branch commit.
    const commit = await request(`repos/${TARGET}/commits/${encodeURIComponent(target.default_branch)}`, releaseToken);
    if (!/^[a-f0-9]{40}$/.test(commit?.sha)) throw new Error('Target commit unavailable');
    const ref = await request(`repos/${TARGET}/git/ref/tags/${tag}`, releaseToken);
    if (ref) throw new Error('Unexpected pre-existing release tag');
    await guard();
    release = await request(`repos/${TARGET}/releases`, releaseToken, 'POST', {
      tag_name: tag, target_commitish: commit.sha, name: tag, body, draft: true, prerelease: true, make_latest: 'false',
    });
  }
  if (release.tag_name !== tag || release.body !== body || release.prerelease !== true ||
      !Number.isSafeInteger(release.id) || release.assets.length > 3) throw new Error('Existing release identity mismatch');
  const missing = planAssets(release.assets, expected, release.draft);
  for (const name of missing) {
    await guard();
    const response = await fetch(`https://uploads.github.com/repos/${TARGET}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, {
      method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${releaseToken}`, 'Content-Type': 'application/octet-stream' },
      body: readFileSync(join(directory, name)),
    });
    if (!response.ok) throw new Error(`Release asset upload failed (${response.status})`);
  }
  const refreshed = await request(`repos/${TARGET}/releases/${release.id}`, releaseToken);
  planAssets(refreshed.assets, expected, false);
  if (release.draft) {
    await guard();
    await request(`repos/${TARGET}/releases/${release.id}`, releaseToken, 'PATCH', { draft: false, make_latest: 'false' });
  }
  console.log(`Verified private release ${tag}`);
}

if (import.meta.main) {
  const [directory, sha, runId] = process.argv.slice(2);
  if (!directory || !sha || !runId) throw new Error('Usage: personal-release.ts DIRECTORY SHA RUN_ID');
  releaseTag(sha, runId, 1);
  await deliver(resolve(directory), sha, runId);
}
