// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { stageArtifact, sha256 } from './personal-windows-artifact';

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

test('workflow is manual fork-only, read-only, queued and never publishes releases', () => {
  const workflow = Bun.YAML.parse(readFileSync(resolve(import.meta.dir, '../workflows/personal-windows-build.yml'), 'utf8')) as any;
  expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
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
  expect(commands).toContain('bun run build:tauri:dev');
  for (const command of ['bun run test:tauri', 'bun run build:tauri:dev']) {
    expect(job.steps.find((s: any) => s.run === command).env.CMAKE_GENERATOR).toBe('Ninja Multi-Config');
  }
  expect(commands).not.toMatch(/cargo build|cargo test|gh release|git push|latest\.json/);
  expect(job.steps.find((s: any) => s.uses === 'actions/upload-artifact@v4').with['if-no-files-found']).toBe('error');
});
