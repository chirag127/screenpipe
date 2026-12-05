// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { expect, test, spyOn } from 'bun:test';
import { validateBuild, validateTarget, planAssets, releaseTag, deliver } from './personal-release';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageInstaller, sha256 } from './personal-windows-artifact';
test('private delivery workflow only handles completed main builds with isolated credentials', async () => {
  const workflow: any = Bun.YAML.parse(await Bun.file(new URL('../workflows/personal-windows-delivery.yml', import.meta.url)).text());
  expect(workflow.on.workflow_run).toEqual({ workflows: ['Personal Windows build'], types: ['completed'], branches: ['main'] });
  expect(workflow.permissions).toEqual({ contents: 'read', actions: 'read' });
  const job = workflow.jobs.deliver;
  expect(job.if).toContain("github.repository == 'chirag127/screenpipe'");
  expect(job.if).toContain("conclusion == 'success'");
  const checkout = job.steps.find((s: any) => s.uses === 'actions/checkout@v4');
  expect(checkout.with.ref).toBe('${{ github.sha }}');
  expect(checkout.with['persist-credentials']).toBe(false);
  const download = job.steps.find((s: any) => s.uses === 'actions/download-artifact@v4');
  expect(download.with['run-id']).toBe('${{ github.event.workflow_run.id }}');
  expect(download.with.name).toBe('personal-windows-x64-${{ github.event.workflow_run.head_sha }}');
  const delivery = job.steps.find((s: any) => s.name === 'Verify and deliver private installer');
  expect(delivery.env.RELEASES_TOKEN).toBe('${{ secrets.RELEASES_PAT }}');
  expect(delivery.env.PERSONAL_RELEASES_CREDENTIAL_REVIEWED).toBe('${{ vars.PERSONAL_RELEASES_CREDENTIAL_REVIEWED }}');
});

test.each(['personal-windows-delivery', 'personal-windows-build'])('%s passes explicit file paths to Bun test, including hidden-directory guards', async (name) => {
  const workflow: any = Bun.YAML.parse(await Bun.file(new URL(`../workflows/${name}.yml`, import.meta.url)).text());
  const steps = Object.values(workflow.jobs).flatMap((job: any) => job.steps);
  const guard = steps.find((step: any) => step.run?.startsWith('bun test '));
  expect(guard).toBeDefined();
  const paths = guard.run.trim().split(/\s+/).slice(2);
  expect(paths).toContain('./.github/scripts/personal-release.test.ts');
  expect(paths).toContain('./.github/scripts/verify-personal-artifact.test.ts');
  expect(paths).toContain('./.github/scripts/personal-windows-build.test.ts');
  for (const path of paths) expect(path.startsWith('./')).toBe(true);
});

test('delivery resumes a draft and is idempotent after publishing without replacing assets', async () => {
  const root = mkdtempSync(join(tmpdir(), 'personal-delivery-'));
  const bundle = join(root, 'apps/screenpipe-app-tauri/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis');
  mkdirSync(bundle, { recursive: true });
  writeFileSync(join(bundle, 'setup.exe'), 'installer fixture');
  stageInstaller(root, 'a'.repeat(40), '123');
  const directory = join(root, 'personal-windows-artifact');
  const target = { full_name: 'chirag127/screenpipe-releases', private: true, archived: false, default_branch: 'main' };
  const assets: any[] = [{ name: 'source.json', state: 'uploaded', digest: `sha256:${sha256(readFileSync(join(directory, 'source.json')))}` }];
  const tag = `personal-${'a'.repeat(40)}-123-1`;
  const body = `Personal Windows x64 NSIS installer. Unsigned release build; installation requires UAC.\nSource: chirag127/screenpipe@${'a'.repeat(40)}\nBuild: https://github.com/chirag127/screenpipe/actions/runs/123/attempts/1\nChecksums are not a publisher signature. Windows security policy still applies.`;
  const release = { id: 77, tag_name: tag, body, draft: true, prerelease: true, assets };
  const writes: string[] = [];
  const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async (input: any, init: any = {}) => {
    const url = new URL(String(input));
    const route = url.pathname;
    const method = init.method ?? 'GET';
    if (method !== 'GET') writes.push(`${method} ${route}`);
    let value: any;
    if (route === '/repos/chirag127/screenpipe/actions/runs/123') value = run;
    else if (route.endsWith('/actions/runs/123/artifacts')) value = { total_count: 1, artifacts: [{ name: `personal-windows-x64-${'a'.repeat(40)}`, expired: false }] };
    else if (route === '/repos/chirag127/screenpipe-releases') value = target;
    else if (route === '/repos/chirag127/screenpipe-releases/releases' && method === 'GET') value = [release];
    else if (route.endsWith('/releases/77/assets') && method === 'POST') {
      const name = url.searchParams.get('name')!;
      expect(Buffer.from(init.body)).toEqual(readFileSync(join(directory, name)));
      value = { name, state: 'uploaded', digest: `sha256:${sha256(init.body)}` };
      assets.push(value);
    } else if (route.endsWith('/releases/77') && method === 'GET') value = release;
    else if (route.endsWith('/releases/77') && method === 'PATCH') {
      expect(JSON.parse(init.body)).toEqual({ draft: false, make_latest: 'false' });
      release.draft = false;
      value = release;
    } else throw new Error(`Unexpected request ${method} ${route}`);
    return Response.json(value);
  }) as any);
  try {
    const env = { PERSONAL_RELEASES_CREDENTIAL_REVIEWED: 'true', SOURCE_TOKEN: 'fixture-read', RELEASES_TOKEN: 'fixture-write' };
    await deliver(directory, 'a'.repeat(40), '123', env);
    expect(writes).toEqual(['POST /repos/chirag127/screenpipe-releases/releases/77/assets', 'POST /repos/chirag127/screenpipe-releases/releases/77/assets', 'PATCH /repos/chirag127/screenpipe-releases/releases/77']);
    writes.length = 0;
    await deliver(directory, 'a'.repeat(40), '123', env);
    expect(writes).toEqual([]);
    target.private = false;
    await expect(deliver(directory, 'a'.repeat(40), '123', env)).rejects.toThrow('privacy mismatch');
    expect(writes).toEqual([]);
  } finally { fetchSpy.mockRestore(); rmSync(root, { recursive: true, force: true }); }
});

test('delivery fails before network access when credential review is absent', async () => {
  await expect(deliver('unused', 'a'.repeat(40), '123', {})).rejects.toThrow('Review target-only');
});

const sha = 'a'.repeat(40);
const run = { id: 123, run_attempt: 1, head_sha: sha, head_branch: 'main', event: 'push', status: 'completed', conclusion: 'success', path: '.github/workflows/personal-windows-build.yml', repository: { full_name: 'chirag127/screenpipe' }, head_repository: { full_name: 'chirag127/screenpipe' } };
test('only exact successful main personal builds can be delivered', () => {
  expect(() => validateBuild(run, sha, '123')).not.toThrow();
  for (const change of [{ conclusion: 'failure' }, { status: 'in_progress' }, { head_sha: 'b'.repeat(40) }, { head_branch: 'other' }, { event: 'pull_request' }, { path: 'other.yml' }, { head_repository: { full_name: 'other/fork' } }, { run_attempt: 0 }]) {
    expect(() => validateBuild({ ...run, ...change }, sha, '123')).toThrow();
  }
  expect(() => validateBuild(run, sha, '124')).toThrow();
});
test('private target guard rejects public, renamed and archived targets', () => {
  expect(() => validateTarget({ full_name: 'chirag127/screenpipe-releases', private: true, archived: false })).not.toThrow();
  for (const change of [{ private: false }, { full_name: 'other/releases' }, { archived: true }]) {
    expect(() => validateTarget({ full_name: 'chirag127/screenpipe-releases', private: true, archived: false, ...change })).toThrow();
  }
});
test('release tags are deterministic and cannot enter upstream publication namespaces', () => {
  expect(releaseTag(sha, '123', 1)).toBe(`personal-${sha}-123-1`);
  expect(() => releaseTag('app-v1', '123', 1)).toThrow();
});
test('asset retries skip identical assets and resume only missing uploads', () => {
  const expected = { 'source.json': 'a'.repeat(64), 'setup.exe': 'b'.repeat(64) };
  expect(planAssets([], expected, true)).toEqual(['source.json', 'setup.exe']);
  const existing = [{ name: 'source.json', state: 'uploaded', digest: `sha256:${'a'.repeat(64)}` }];
  expect(planAssets(existing, expected, true)).toEqual(['setup.exe']);
  expect(() => planAssets(existing, expected, false)).toThrow('incomplete');
  const complete = [...existing, { name: 'setup.exe', state: 'uploaded', digest: `sha256:${'b'.repeat(64)}` }];
  expect(planAssets(complete, expected, false)).toEqual([]);
  for (const assets of [[...complete, { name: '.env' }], [existing[0], existing[0]], [{ ...existing[0], digest: 'sha256:wrong' }], [{ ...existing[0], state: 'starter' }]]) {
    expect(() => planAssets(assets, expected, true)).toThrow();
  }
});
