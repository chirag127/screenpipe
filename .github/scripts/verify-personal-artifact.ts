// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

export function verifyPersonalArtifact(directory: string, sha: string, runId: string, format?: 'nsis'): void {
  if (!/^[a-f0-9]{40}$/.test(sha) || !/^[1-9][0-9]*$/.test(runId)) {
    throw new Error('Exact source SHA and numeric successful run ID required');
  }
  const files = new Set<string>();
  const walk = (root: string, prefix = '') => {
    for (const entry of readdirSync(root)) {
      const name = prefix + entry;
      const path = join(root, entry);
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) throw new Error(`Symlink rejected: ${name}`);
      if (stat.isDirectory()) walk(path, name + '/');
      else if (stat.isFile()) files.add(name);
      else throw new Error(`Nonregular file rejected: ${name}`);
    }
  };
  if (!lstatSync(directory).isDirectory() || lstatSync(directory).isSymbolicLink()) throw new Error('Artifact must be a real directory');
  walk(directory);
  const manifest = JSON.parse(readFileSync(join(directory, 'source.json'), 'utf8'));
  if (manifest.sourceSha !== sha || String(manifest.runId) !== runId ||
      manifest.personalLocalBuild !== true || manifest.signed !== false ||
      (format === 'nsis'
        ? manifest.profile !== 'release' || manifest.format !== 'nsis' || manifest.installMode !== 'perMachine' || manifest.installer !== 'screenpipe-unsigned-x64-setup.exe'
        : manifest.profile !== 'debug-dev')) {
    throw new Error('Artifact source/build identity mismatch');
  }
  const checked = new Set<string>();
  for (const line of readFileSync(join(directory, 'SHA256SUMS'), 'utf8').trimEnd().split('\n')) {
    const match = /^([a-f0-9]{64})  ([^\r\n]+)$/.exec(line);
    if (!match) throw new Error('Invalid checksum record');
    const [, expected, name] = match;
    if (name.includes('\\') || name.split('/').some(p => !p || p === '.' || p === '..') ||
        name.includes(':') || name === 'SHA256SUMS' || checked.has(name) || !files.has(name)) {
      throw new Error(`Invalid checksum path: ${name}`);
    }
    const actual = createHash('sha256').update(readFileSync(join(directory, name))).digest('hex');
    if (actual !== expected) throw new Error(`Checksum mismatch: ${name}`);
    checked.add(name);
  }
  files.delete('SHA256SUMS');
  if (files.size !== checked.size) throw new Error('Unchecksummed artifact files');
  const requiredFiles = format === 'nsis'
    ? ['source.json', 'screenpipe-unsigned-x64-setup.exe']
    : ['source.json', 'screenpipe-app.exe', 'bun.exe'];
  for (const required of requiredFiles) {
    if (!checked.has(required)) throw new Error(`Required artifact missing: ${required}`);
  }
  if (format === 'nsis' && (checked.size !== requiredFiles.length || readdirSync(directory).length !== 3)) {
    throw new Error('Unexpected installer artifact entries');
  }
}

if (import.meta.main) {
  const [directory, sha, runId, format] = process.argv.slice(2);
  if (!directory || !sha || !runId || (format !== undefined && format !== 'nsis')) throw new Error('Usage: verify-personal-artifact.ts DIRECTORY SHA RUN_ID [nsis]');
  verifyPersonalArtifact(resolve(directory), sha, runId, format);
  console.log('Artifact identity and all file checksums verified; GitHub run success and target privacy must be checked separately.');
}
