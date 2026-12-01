// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { test, expect } from 'bun:test';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { verifyPersonalArtifact } from './verify-personal-artifact';

const sha = 'a'.repeat(40);
function fixture(check: (directory: string) => void) {
  const directory = mkdtempSync(join(tmpdir(), 'personal-verify-'));
  const files: Record<string, string> = {
    'source.json': JSON.stringify({ sourceSha: sha, runId: '123', personalLocalBuild: true, profile: 'debug-dev', signed: false }),
    'screenpipe-app.exe': 'test binary',
    'bun.exe': 'test runtime',
  };
  try {
    for (const [name, content] of Object.entries(files)) writeFileSync(join(directory, name), content);
    writeFileSync(join(directory, 'SHA256SUMS'), Object.entries(files).map(([name, content]) => `${createHash('sha256').update(content).digest('hex')}  ${name}`).join('\n') + '\n');
    check(directory);
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

test('accepts exact build identity and complete matching checksums', () => fixture(directory => {
  expect(() => verifyPersonalArtifact(directory, sha, '123')).not.toThrow();
}));
test('rejects a different source revision or run', () => fixture(directory => {
  expect(() => verifyPersonalArtifact(directory, 'b'.repeat(40), '123')).toThrow('identity mismatch');
  expect(() => verifyPersonalArtifact(directory, sha, '124')).toThrow('identity mismatch');
}));
test('rejects tampered binaries', () => fixture(directory => {
  writeFileSync(join(directory, 'screenpipe-app.exe'), 'changed');
  expect(() => verifyPersonalArtifact(directory, sha, '123')).toThrow('Checksum mismatch');
}));
test('rejects extra unchecksummed files', () => fixture(directory => {
  writeFileSync(join(directory, 'unexpected.txt'), 'extra');
  expect(() => verifyPersonalArtifact(directory, sha, '123')).toThrow('Unchecksummed');
}));
test('rejects invalid source and run identifiers', () => fixture(directory => {
  expect(() => verifyPersonalArtifact(directory, 'main', '123')).toThrow('Exact source SHA');
  expect(() => verifyPersonalArtifact(directory, sha, '0')).toThrow('numeric successful run ID');
}));
test('rejects an artifact claiming signed or nonpersonal provenance', () => fixture(directory => {
  writeFileSync(join(directory, 'source.json'), JSON.stringify({ sourceSha: sha, runId: '123', personalLocalBuild: false, profile: 'release', signed: true }));
  expect(() => verifyPersonalArtifact(directory, sha, '123')).toThrow('identity mismatch');
}));
test('rejects malformed checksum records', () => fixture(directory => {
  writeFileSync(join(directory, 'SHA256SUMS'), 'invalid checksum\n');
  expect(() => verifyPersonalArtifact(directory, sha, '123')).toThrow('Invalid checksum record');
}));
test('rejects duplicate checksum entries', () => fixture(directory => {
  const path = join(directory, 'SHA256SUMS');
  const contents = readFileSync(path, 'utf8');
  writeFileSync(path, contents + contents.split('\n')[0] + '\n');
  expect(() => verifyPersonalArtifact(directory, sha, '123')).toThrow('Invalid checksum path');
}));
test('rejects missing required runtime even with consistent checksums', () => fixture(directory => {
  rmSync(join(directory, 'bun.exe'));
  const path = join(directory, 'SHA256SUMS');
  writeFileSync(path, readFileSync(path, 'utf8').split('\n').filter(line => !line.endsWith('  bun.exe')).join('\n'));
  expect(() => verifyPersonalArtifact(directory, sha, '123')).toThrow('Required artifact missing: bun.exe');
}));
test('rejects traversal checksum paths', () => fixture(directory => {
  writeFileSync(join(directory, 'SHA256SUMS'), `${'a'.repeat(64)}  ../outside\n`);
  expect(() => verifyPersonalArtifact(directory, sha, '123')).toThrow('Invalid checksum path');
}));
