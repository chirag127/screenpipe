// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { expect, test } from 'bun:test';
import { personalInstallerPlan } from './native-build-queue';
import { copyFile, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// NSIS assertions are static packaging checks, not native installer proof.
// Windows fixture tests execute the embedded preflight without running an installer.
const hooksFile = new URL('../src-tauri/windows/personal-hooks.nsh', import.meta.url);

test('static NSIS: both lifecycle hooks require a non-destructive preflight', async () => {
  expect(await Bun.file(hooksFile).exists()).toBe(true);
  const hooks = await Bun.file(hooksFile).text();
  expect(hooks).toContain('!macroundef CheckIfAppIsRunning');
  expect(hooks).toContain('!macro CheckIfAppIsRunning executableName productName');
  expect(hooks).not.toMatch(/taskkill|::KillProcess|::FindProcess|Stop-Process|\.Kill\(/);
  expect(hooks).not.toMatch(/^\s*(?:Rename|Delete|RMDir)\s/gm);
  expect(hooks).toContain('SetEnvironmentVariableW');
  expect(hooks).not.toMatch(/FileWrite[^\n]*\$INSTDIR/);
  expect(hooks).not.toContain('-ExecutionPolicy');
  for (const [phase, mode] of [['PREINSTALL', 'install'], ['PREUNINSTALL', 'uninstall']]) {
    const body = hooks.split(`!macro NSIS_HOOK_${phase}`)[1]?.split('!macroend')[0] ?? '';
    expect(body).toContain(`!insertmacro _SP_PersonalRequireReleasedFiles "${mode}"`);
  }
  // The PowerShell fixture does not execute NSIS: guard the trusted identity
  // handoff separately so installer code cannot inherit an exemption.
  expect(hooks).toContain('!if "${phase}" == "uninstall"');
  expect(hooks).toContain("System::Call 'kernel32::GetCurrentProcessId()i.r0'");
  expect(hooks).toContain('SetEnvironmentVariableW(w "SCREENPIPE_PERSONAL_UNINSTALL_PID", w r0)');
  expect(hooks).toContain('SetEnvironmentVariableW(w "SCREENPIPE_PERSONAL_UNINSTALL_PID", w "")');
  const preflight = hooks.split('!macro _SP_PersonalRequireReleasedFiles')[1]?.split('!macroend')[0] ?? '';
  expect(preflight).toContain('${If} $0 != 0');
  expect(preflight).toContain('SetErrorLevel 2');
  expect(preflight).toContain('Abort');
  expect(preflight).toContain('[IO.FileMode]::Open');
  expect(preflight).toContain('[IO.FileAccess]::ReadWrite');
  expect(preflight).toContain('[IO.FileShare]::None');
});

test('static NSIS: personal uninstall blocks unsafe elevated-account cleanup before the stock template can delete data', async () => {
  expect(await Bun.file(hooksFile).exists()).toBe(true);
  const hooks = await Bun.file(hooksFile).text();
  const pre = hooks.split('!macro NSIS_HOOK_PREUNINSTALL')[1]?.split('!macroend')[0] ?? '';
  expect(pre).toContain('$DeleteAppDataCheckboxState = 1');
  expect(pre).toContain('$UpdateMode <> 1');
  expect(pre).toContain('StrCpy $DeleteAppDataCheckboxState 0');
  expect(pre).toContain('SetErrorLevel 2');
  expect(pre).toContain('Abort');
  expect(pre.indexOf('Abort')).toBeLessThan(pre.indexOf('_SP_PersonalRequireReleasedFiles'));
  expect(hooks).not.toMatch(/RMDir\s+\/r|\$PROFILE|\$APPDATA|\$LOCALAPPDATA|SCREENPIPE_DATA_DIR/i);
});

// Decode the actual PowerShell emitted by NSIS, not a test-side implementation.
async function embeddedPreflight() {
  const hooks = await Bun.file(hooksFile).text();
  const macro = hooks.split('!macro _SP_PersonalRequireReleasedFiles')[1]?.split('!macroend')[0] ?? '';
  const lines = [...macro.matchAll(/FileWriteUTF16LE(?: \/BOM)? \$1 '([^\n]*)'/g)];
  expect(lines.length).toBeGreaterThan(0);
  return lines.map((line) => line[1].replaceAll('$$', '$').replaceAll('$\\r$\\n', '\r\n')).join('');
}

const windowsTest = process.platform === 'win32' ? test : test.skip;

// A mapped executable cannot be opened for exclusive writes. Run the existing
// local Bun executable as the fixture parent, not an installer or downloaded app.
// Removing the self-image exception breaks the success cases; basename-only
// exclusions break the locked-resource cases.
for (const scenario of [
  { image: 'uninstall.exe', locked: '', want: 0 },
  { image: 'uninstall.exe', locked: 'runtime.dll', want: 2 },
  { image: 'uninstall.exe', locked: 'assets/uninstall.exe', want: 2 },
  { image: 'other.exe', locked: '', want: 0 },
  { image: 'other.exe', locked: 'uninstall.exe', want: 2 },
]) {
  windowsTest(`Windows preflight self-image: ${scenario.image}, extra lock ${scenario.locked || 'none'}`, async () => {
    const temp = await mkdtemp(join(tmpdir(), 'sp-self-image-'));
    const install = join(temp, "install's [personal]");
    try {
      await mkdir(join(install, 'assets'), { recursive: true });
      const image = join(scenario.image === 'uninstall.exe' ? install : temp, scenario.image);
      await copyFile(process.execPath, image);
      const files = ['runtime.dll', 'assets/uninstall.exe'];
      if (scenario.image !== 'uninstall.exe') files.push('uninstall.exe');
      for (const file of files) await writeFile(join(install, file), `original ${file}`);
      await writeFile(join(temp, 'preflight.ps1'), '\ufeff' + await embeddedPreflight(), 'utf8');
      await writeFile(join(temp, 'fixture.ps1'), `
$ErrorActionPreference = 'Stop'
$held = $null
try {
  if ($env:SP_FIXTURE_LOCK) {
    $held = [IO.File]::Open($env:SP_FIXTURE_LOCK, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  }
  & (Join-Path $PSScriptRoot 'preflight.ps1')
  $result = $LASTEXITCODE
} finally { if ($held) { $held.Dispose() } }
exit $result
`);
      await writeFile(join(temp, 'parent.js'), `
const result = Bun.spawnSync([process.argv[2], '-NoProfile', '-NonInteractive', '-File', process.argv[3]], {
  env: { ...process.env, SCREENPIPE_PERSONAL_UNINSTALL_PID: String(process.pid) }
});
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exit(result.exitCode);
`);
      const result = Bun.spawnSync([
        image, join(temp, 'parent.js'),
        join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
        join(temp, 'fixture.ps1'),
      ], { env: { ...process.env, SCREENPIPE_PERSONAL_INSTALL_DIR: install,
        SP_FIXTURE_LOCK: scenario.locked ? join(install, scenario.locked) : '' } });
      expect({ code: result.exitCode, stderr: result.stderr.toString() }).toEqual({ code: scenario.want, stderr: '' });
      for (const file of files) expect(await readFile(join(install, file), 'utf8')).toBe(`original ${file}`);
      expect(Bun.hash(await readFile(image))).toBe(Bun.hash(await readFile(process.execPath)));
    } finally { await rm(temp, { recursive: true, force: true }); }
  }, 30000);
}

for (const locked of [null, 'runtime.dll', 'bun.exe.sp-old-123', 'assets/model.bin']) {
  windowsTest(`preflight preserves every file when ${locked ?? 'nothing'} is locked`, async () => {
    const script = await embeddedPreflight();
    const temp = await mkdtemp(join(tmpdir(), 'sp-preflight-'));
    // Apostrophes and brackets must remain path data, not PowerShell syntax/globs.
    const install = join(temp, "install's [personal]");
    const files = ['bun.exe', 'screenpipe-app.exe', 'runtime.dll', 'bun.exe.sp-old-123', 'assets/model.bin'];
    try {
      await mkdir(join(install, 'assets'), { recursive: true });
      for (const file of files) await writeFile(join(install, file), `original ${file}`);
      await writeFile(join(temp, 'preflight.ps1'), '\ufeff' + script, 'utf8');
      await writeFile(join(temp, 'fixture.ps1'), `
$ErrorActionPreference = 'Stop'
$held = $null
try {
  if ($env:SP_FIXTURE_LOCK) {
    $held = [IO.File]::Open($env:SP_FIXTURE_LOCK, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  }
  & (Join-Path $PSScriptRoot 'preflight.ps1')
  $result = $LASTEXITCODE
} finally { if ($held) { $held.Dispose() } }
exit $result
`);
      const result = Bun.spawnSync([
        join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
        '-NoProfile', '-NonInteractive', '-File', join(temp, 'fixture.ps1'),
      ], { env: { ...process.env, SCREENPIPE_PERSONAL_INSTALL_DIR: install, SP_FIXTURE_LOCK: locked ? join(install, locked) : '' } });
      expect(result.exitCode).toBe(locked ? 2 : 0);
      for (const file of files) expect(await readFile(join(install, file), 'utf8')).toBe(`original ${file}`);
      expect((await readdir(install)).sort()).toEqual(['assets', 'bun.exe', 'bun.exe.sp-old-123', 'runtime.dll', 'screenpipe-app.exe']);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  }, 15000);
}

test('personal installer uses release NSIS without managed features or upstream signing', () => {
  const plan = personalInstallerPlan('win32', {});
  expect(plan.command).toEqual(['bun', 'tauri', 'build', '--target', 'x86_64-pc-windows-msvc', '--bundles', 'nsis', '--features', 'custom-protocol,qwen3-asr,parakeet', '--config', 'src-tauri/tauri.personal-windows.conf.json', '--', '--no-default-features']);
  expect(plan.env.SCREENPIPE_PERSONAL_LOCAL_BUILD).toBe('1');
  expect(plan.env.NEXT_PUBLIC_SCREENPIPE_PERSONAL_LOCAL_BUILD).toBe('1');
  expect(plan.env.SCREENPIPE_FORCE_FRONTEND_BUILD).toBe('1');
});

test('personal installer arguments are accepted by the installed Tauri parser', () => {
  const { command } = personalInstallerPlan('win32', {});
  const separator = command.indexOf('--');
  const tauriArgs = separator < 0 ? command.slice(2) : command.slice(2, separator);
  // Help exits in the argument parser: no frontend hooks, Cargo, or installer runs.
  // Keep it after the planned Tauri options so unsupported flags still fail.
  const result = Bun.spawnSync([
    process.execPath,
    join(import.meta.dir, '../node_modules/@tauri-apps/cli/tauri.js'),
    ...tauriArgs, '--help',
  ], { cwd: join(import.meta.dir, '..') });
  expect({ code: result.exitCode, stderr: result.stderr.toString() }).toEqual({ code: 0, stderr: '' });
  expect(result.stdout.toString()).toContain('--bundles');
  expect(separator).toBeGreaterThan(2);
  expect(command.slice(separator + 1)).toEqual(['--no-default-features']);
});

test('personal installer fails closed on unsupported platform, signing or injected frontend', () => {
  expect(() => personalInstallerPlan('linux', {})).toThrow('Windows');
  expect(() => personalInstallerPlan('win32', { SCREENPIPE_PERSONAL_SIGN: '1' })).toThrow('signing');
  expect(() => personalInstallerPlan('win32', { SCREENPIPE_PREBUILT_FRONTEND: 'other' })).toThrow('frontend');
});

test('personal overlay preserves base identity and runtime resources but requests per-machine NSIS', async () => {
  const { mergeConfig } = await import('./native-build-queue');
  const read = (name: string) => Bun.file(new URL('../src-tauri/' + name, import.meta.url)).json();
  const base = await read('tauri.conf.json');
  const windows = await read('tauri.windows.conf.json');
  const overlay = await read('tauri.personal-windows.conf.json');
  const merged: any = mergeConfig(mergeConfig(base, windows), overlay);
  expect(merged.identifier).toBe('screenpi.pe');
  expect(merged.productName).toBe('screenpipe');
  expect(merged.bundle.resources).toEqual(windows.bundle.resources);
  expect(merged.bundle.externalBin).toEqual(['bun']);
  expect(merged.bundle.windows.nsis.installMode).toBe('perMachine');
  expect(merged.bundle.windows.nsis.template).toBeNull();
  expect(merged.bundle.windows.nsis.installerHooks).toBe('windows/personal-hooks.nsh');
  expect(merged.bundle.windows.signCommand).toBeNull();
  expect(merged.bundle.publisher).not.toBe('Mediar, Inc.');
  expect(merged.plugins.updater).toEqual({ endpoints: [], pubkey: '' });
  expect(merged.bundle.createUpdaterArtifacts).toBe(false);
});
