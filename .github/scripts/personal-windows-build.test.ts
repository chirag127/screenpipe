// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { stageArtifact, stageInstaller, sha256 } from './personal-windows-artifact';
import { verifyPersonalArtifact } from './verify-personal-artifact';

test('stages only one release installer and verifies its exact build identity', () => {
  const repo = mkdtempSync(join(tmpdir(), 'personal-installer-'));
  const bundle = join(repo, 'apps/screenpipe-app-tauri/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis');
  try {
    mkdirSync(bundle, { recursive: true });
    writeFileSync(join(bundle, 'screenpipe_2.7.203_x64-setup.exe'), 'installer');
    stageInstaller(repo, 'a'.repeat(40), '123');
    const output = join(repo, 'personal-windows-artifact');
    expect(() => verifyPersonalArtifact(output, 'a'.repeat(40), '123', 'nsis')).not.toThrow();
    const manifest = JSON.parse(readFileSync(join(output, 'source.json'), 'utf8'));
    expect(manifest).toMatchObject({ profile: 'release', format: 'nsis', installMode: 'perMachine', signed: false, runAttempt: 1 });
    expect(readFileSync(join(output, 'screenpipe-unsigned-x64-setup.exe'), 'utf8')).toBe('installer');
    writeFileSync(join(output, 'secret.env'), 'do not ship');
    expect(() => verifyPersonalArtifact(output, 'a'.repeat(40), '123', 'nsis')).toThrow();
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('refuses missing and ambiguous installer output or invalid run identity', () => {
  const repo = mkdtempSync(join(tmpdir(), 'personal-installer-'));
  const bundle = join(repo, 'apps/screenpipe-app-tauri/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis');
  try {
    expect(() => stageInstaller(repo, 'a'.repeat(40), '0')).toThrow('run ID');
    mkdirSync(bundle, { recursive: true });
    expect(() => stageInstaller(repo, 'a'.repeat(40), '123')).toThrow('exactly one');
    writeFileSync(join(bundle, 'one.exe'), 'one');
    writeFileSync(join(bundle, 'two.exe'), 'two');
    expect(() => stageInstaller(repo, 'a'.repeat(40), '123')).toThrow('exactly one');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('stages runtime resources and checksums every artifact with exact source identity', () => {
  const repo = mkdtempSync(join(tmpdir(), 'personal-build-'));
  const native = join(repo, 'apps/screenpipe-app-tauri/src-tauri');
  const files = ['target/debug-dev/screenpipe-app.exe', 'bun-x86_64-pc-windows-msvc.exe', 'ffmpeg/bin/ffmpeg.exe', 'onnxruntime-win-x64-1.24.2/lib/onnxruntime.dll', 'openblas/bin/openblas.dll', 'vcredist/msvcp.dll', 'wer/wer.dll', 'assets/test.txt', 'VulkanRT-License.txt'];
  try {
    for (const file of files) {
      mkdirSync(join(native, file, '..'), { recursive: true });
      writeFileSync(join(native, file), file);
    }
    const sha = 'a'.repeat(40);
    stageArtifact(repo, sha);
    const output = join(repo, 'personal-windows-artifact');
    expect(JSON.parse(readFileSync(join(output, 'source.json'), 'utf8')).sourceSha).toBe(sha);
    const sums = readFileSync(join(output, 'SHA256SUMS'), 'utf8').trim().split('\n');
    expect(sums.length).toBe(files.length + 1);
    for (const line of sums) {
      const [hash, name] = line.split('  ');
      expect(sha256(readFileSync(join(output, name)))).toBe(hash);
    }
    expect(() => stageArtifact(repo, sha)).toThrow('must not already exist');
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('rejects invalid source identity and missing binary', () => {
  expect(() => stageArtifact(tmpdir(), 'main')).toThrow('40-character');
  const repo = mkdtempSync(join(tmpdir(), 'personal-missing-'));
  try { expect(() => stageArtifact(repo, 'b'.repeat(40))).toThrow('Missing queued'); }
  finally { rmSync(repo, { recursive: true, force: true }); }
});

test('Windows integration stages the pinned official NuGet runtime with checksum verification', () => {
  const workflow = Bun.YAML.parse(readFileSync(resolve(import.meta.dir, '../workflows/windows-integration-test.yml'), 'utf8')) as any;
  const step = workflow.jobs['test-windows'].steps.find((s: any) => s.name === 'Download ONNX Runtime (CPU)');
  expect(step.run).toContain('https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/1.24.2/microsoft.ml.onnxruntime.1.24.2.nupkg');
  expect(step.run).toContain('782564d3d68e87269ea1812cc94710ad06fe014faf093f01a6f89d0bd58719d3');
  expect(step.run.indexOf('Get-FileHash')).toBeLessThan(step.run.indexOf('Expand-Archive'));
  expect(step.run).toContain("throw 'ONNX Runtime package checksum mismatch'");
  expect(step.run).toContain('runtimes/win-x64/native/onnxruntime.dll');
  expect(step.run).toContain('onnxruntime-win-x64-1.24.2/lib');
  expect(step.run).not.toContain('releases/download');
});

test('debug-dev aligns the KNF build script with the release C++ runtime without disabling app assertions', () => {
  const manifest = readFileSync(resolve(import.meta.dir, '../../apps/screenpipe-app-tauri/src-tauri/Cargo.toml'), 'utf8');
  const section = (name: string) => manifest.split(`[${name}]`)[1]?.split(/\r?\n\[/)[0];
  expect(section('profile.debug-dev.package.knf-rs-sys')).toMatch(/^debug-assertions\s*=\s*false\s*$/m);
  expect(section('profile.debug-dev')).not.toMatch(/^debug-assertions\s*=\s*false/m);
  expect(section('profile.debug-dev.build-override')).not.toMatch(/^debug-assertions\s*=\s*false/m);
});

test('personal installer generates the MinSizeRel configuration required by size-optimized native dependencies', () => {
  const workflow = Bun.YAML.parse(readFileSync(resolve(import.meta.dir, '../workflows/personal-windows-build.yml'), 'utf8')) as any;
  const job = workflow.jobs.build;
  const step = job.steps.find((s: any) => s.run === 'bun run build:personal-installer');
  const env = { ...job.env, ...step.env };
  expect(env.CMAKE_GENERATOR).toBe('Ninja Multi-Config');
  expect(env.CMAKE_CONFIGURATION_TYPES?.split(';')).toEqual(['Debug', 'Release', 'RelWithDebInfo', 'MinSizeRel']);
});

test('workflow automatically builds main in the fork with read-only queued build permissions', () => {
  const workflow = Bun.YAML.parse(readFileSync(resolve(import.meta.dir, '../workflows/personal-windows-build.yml'), 'utf8')) as any;
  expect(workflow.on.push.branches).toEqual(['main']);
  expect(workflow.on.workflow_dispatch).toBeDefined();
  expect(workflow.permissions).toEqual({ contents: 'read' });
  const job = workflow.jobs.build;
  expect(job.if).toContain("github.repository == 'chirag127/screenpipe'");
  expect(job.if).toContain('private == false');
  expect(job['runs-on']).toBe('windows-2022');
  expect(job.env.SCREENPIPE_PERSONAL_LOCAL_BUILD).toBe('1');
  expect(job.env.CMAKE_POLICY_DEFAULT_CMP0141).toBe('NEW');
  expect(job.env.CMAKE_MSVC_DEBUG_INFORMATION_FORMAT).toBe('Embedded');
  expect(job.steps.some((s: any) => s.uses === 'mozilla-actions/sccache-action@v0.0.9')).toBe(true);
  const commands = job.steps.map((s: any) => s.run ?? '').join('\n');
  expect(commands).toContain('bun run test:tauri');
  expect(commands).toContain('bun run build:personal-installer');
  for (const command of ['bun run test:tauri', 'bun run build:personal-installer']) {
    expect(job.steps.find((s: any) => s.run === command).env.CMAKE_GENERATOR).toBe('Ninja Multi-Config');
  }
  expect(commands).not.toMatch(/cargo build|cargo test|gh release|git push|latest\.json/);
  expect(job.steps.find((s: any) => s.uses === 'actions/upload-artifact@v4').with['if-no-files-found']).toBe('error');
});

test('tests and installer run as parallel legs with a persistent compile cache', () => {
  const workflow = Bun.YAML.parse(readFileSync(resolve(import.meta.dir, '../workflows/personal-windows-build.yml'), 'utf8')) as any;
  const job = workflow.jobs.build;
  expect(job.strategy.matrix.task).toEqual(['test', 'installer']);
  expect(job.env.SCCACHE_GHA_ENABLED).toBe('true');
  const step = (run: string) => job.steps.find((s: any) => s.run === run);
  expect(step('bun run test:tauri').if).toBe("matrix.task == 'test'");
  expect(step('bun run build:personal-installer').if).toBe("matrix.task == 'installer'");
  expect(job.steps.find((s: any) => s.uses === 'actions/upload-artifact@v4').if).toBe("matrix.task == 'installer'");
});

test('install test runs after successful builds with read-only permissions and never publishes', () => {
  const workflow = Bun.YAML.parse(readFileSync(resolve(import.meta.dir, '../workflows/personal-windows-install-test.yml'), 'utf8')) as any;
  expect(workflow.on.workflow_run.workflows).toEqual(['Personal Windows build']);
  expect(workflow.permissions).toEqual({ contents: 'read', actions: 'read' });
  const job = workflow.jobs['install-test'];
  expect(job.if).toContain("github.repository == 'chirag127/screenpipe'");
  expect(job.if).toContain("conclusion == 'success'");
  expect(job['runs-on']).toBe('windows-2022');
  const commands = job.steps.map((s: any) => s.run ?? '').join('\n');
  expect(commands).toContain('verify-personal-artifact.ts');
  expect(commands).toContain("-ArgumentList '/S'");
  expect(commands).toContain('3030/search');
  expect(commands).not.toMatch(/gh release|git push|latest\.json|app-v/);
});

test('daily upstream sync merges only upstream main into fork main and never publishes', () => {
  const workflow = Bun.YAML.parse(readFileSync(resolve(import.meta.dir, '../workflows/personal-upstream-sync.yml'), 'utf8')) as any;
  expect(workflow.on.schedule).toHaveLength(1);
  expect(workflow.on.workflow_dispatch).toBeDefined();
  expect(workflow.permissions).toEqual({ contents: 'read', issues: 'write' });
  const job = workflow.jobs.sync;
  expect(job.if).toContain("github.repository == 'chirag127/screenpipe'");
  const checkout = job.steps.find((s: any) => s.uses === 'actions/checkout@v4');
  expect(checkout.with.ref).toBe('main');
  expect(checkout.with.token).toBe('${{ secrets.UPSTREAM_SYNC_PAT }}');
  const commands = job.steps.map((s: any) => s.run ?? '').join('\n');
  expect(commands).toContain('https://github.com/screenpipe/screenpipe.git');
  expect(commands).toContain('git merge --no-ff --no-edit');
  expect(commands).toContain('git merge --abort');
  expect(commands).toContain('git push origin HEAD:main');
  expect(commands).not.toMatch(/--force|-f\b|reset --hard|gh release|latest\.json|app-v/);
});
