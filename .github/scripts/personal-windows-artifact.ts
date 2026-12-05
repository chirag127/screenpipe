// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { copyFileSync, lstatSync, mkdirSync, readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

export function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function stageArtifact(repo: string, sha: string): void {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('Expected exact 40-character source SHA');
  const native = join(repo, 'apps/screenpipe-app-tauri/src-tauri');
  const output = join(repo, 'personal-windows-artifact');
  if (existsSync(output)) throw new Error('Artifact output must not already exist');
  const binary = join(native, 'target/debug-dev/screenpipe-app.exe');
  if (!existsSync(binary)) throw new Error('Missing queued debug-dev build');
  mkdirSync(output);
  const copy = (source: string, name: string) => copyFileSync(source, join(output, name));
  copy(binary, 'screenpipe-app.exe');
  copy(join(native, 'bun-x86_64-pc-windows-msvc.exe'), 'bun.exe');
  for (const directory of ['ffmpeg/bin', 'onnxruntime-win-x64-1.24.2/lib', 'openblas/bin', 'vcredist', 'wer']) {
    const files = readdirSync(join(native, directory)).filter(f => /\.(dll|exe)$/i.test(f));
    if (!files.length) throw new Error(`Missing runtime files: ${directory}`);
    for (const file of files) {
      const destination = join(output, file);
      const source = join(native, directory, file);
      if (existsSync(destination) && sha256(readFileSync(destination)) !== sha256(readFileSync(source))) {
        throw new Error(`Conflicting runtime file: ${file}`);
      }
      copy(source, file);
    }
  }
  const copyTree = (source: string, destination: string) => {
    mkdirSync(destination, { recursive: true });
    for (const entry of readdirSync(source, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('Artifact resources must not contain symlinks');
      if (entry.isDirectory()) copyTree(join(source, entry.name), join(destination, entry.name));
      else copyFileSync(join(source, entry.name), join(destination, entry.name));
    }
  };
  copyTree(join(native, 'assets'), join(output, 'assets'));
  copy(join(native, 'VulkanRT-License.txt'), 'VulkanRT-License.txt');
  writeFileSync(join(output, 'source.json'), JSON.stringify({ sourceSha: sha, personalLocalBuild: true, profile: 'debug-dev', signed: false, runId: process.env.GITHUB_RUN_ID ?? null }, null, 2) + '\n');
  const checksums: string[] = [];
  const walk = (directory: string, prefix = '') => {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) {
      const name = prefix + entry.name;
      if (entry.isDirectory()) walk(join(directory, entry.name), name + '/');
      else checksums.push(`${sha256(readFileSync(join(directory, entry.name)))}  ${name}`);
    }
  };
  walk(output);
  writeFileSync(join(output, 'SHA256SUMS'), checksums.join('\n') + '\n');
}

export function stageInstaller(repo: string, sha: string, runId: string, runAttempt = 1): void {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('Expected exact 40-character source SHA');
  if (!/^[1-9][0-9]*$/.test(runId)) throw new Error('Expected numeric run ID');
  if (!Number.isSafeInteger(runAttempt) || runAttempt < 1) throw new Error('Expected positive run attempt');
  const bundle = join(repo, 'apps/screenpipe-app-tauri/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis');
  const output = join(repo, 'personal-windows-artifact');
  if (existsSync(output)) throw new Error('Artifact output must not already exist');
  const installers = existsSync(bundle) ? readdirSync(bundle).filter(name => name.endsWith('.exe')) : [];
  if (installers.length !== 1) throw new Error('Expected exactly one queued release installer');
  const source = join(bundle, installers[0]);
  if (lstatSync(source).isSymbolicLink() || !lstatSync(source).isFile()) throw new Error('Installer must be a regular file');
  mkdirSync(output);
  const installer = 'screenpipe-unsigned-x64-setup.exe';
  copyFileSync(source, join(output, installer));
  writeFileSync(join(output, 'source.json'), JSON.stringify({
    sourceSha: sha, runId, runAttempt, personalLocalBuild: true, profile: 'release',
    format: 'nsis', installMode: 'perMachine', signed: false, installer,
  }, null, 2) + '\n');
  writeFileSync(join(output, 'SHA256SUMS'), [installer, 'source.json'].map(name =>
    `${sha256(readFileSync(join(output, name)))}  ${name}`).join('\n') + '\n');
}

if (import.meta.main) {
  if (process.env.SCREENPIPE_PERSONAL_LOCAL_BUILD !== '1') throw new Error('Personal build flag required');
  const repo = resolve(import.meta.dir, '../..');
  const git = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: repo });
  const sha = git.stdout.toString().trim();
  if (git.exitCode !== 0 || sha !== process.env.GITHUB_SHA) throw new Error('Checkout does not match Actions source SHA');
  stageInstaller(repo, sha, process.env.GITHUB_RUN_ID ?? '', Number(process.env.GITHUB_RUN_ATTEMPT));
}
