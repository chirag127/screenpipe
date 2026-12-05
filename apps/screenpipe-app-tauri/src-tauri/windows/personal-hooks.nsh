; screenpipe — AI that knows everything you've seen, said, or heard
; https://screenpipe.com
;
; Personal per-machine lifecycle hooks for Tauri CLI 2.11.2's stock template.
; Keep these separate from enterprise service, attribution, and user cleanup.
!include "LogicLib.nsh"
!include "x64.nsh"

; utils.nsh is included before installer_hooks. Its per-machine check kills by
; basename across the machine. Both PRE hooks below require released files
; instead; never let the stock template fall back to a name-only process kill.
!macroundef CheckIfAppIsRunning
!macro CheckIfAppIsRunning executableName productName
!macroend

; Probe every existing file, not only known executable names: DLLs, nested
; resources, and legacy .sp-old-* images can all remain in use independently.
; Open existing files exclusively for write without writing/truncating them.
; No process termination, rename, deletion, or partial preparation to roll back.
; This is a preflight, not a transaction: keep applications closed throughout
; setup. The stock template does not retain these handles during replacement.
!macro _SP_PersonalRequireReleasedFiles phase
  Push $0
  Push $1
  InitPluginsDir
  ; Never inherit an exception from the caller's environment. Only compiled
  ; uninstall code may identify its own running image, using the OS process ID.
  !if "${phase}" == "uninstall"
    System::Call 'kernel32::GetCurrentProcessId()i.r0'
    System::Call 'kernel32::SetEnvironmentVariableW(w "SCREENPIPE_PERSONAL_UNINSTALL_PID", w r0)i.r0'
  !else
    System::Call 'kernel32::SetEnvironmentVariableW(w "SCREENPIPE_PERSONAL_UNINSTALL_PID", w "")i.r0'
  !endif
  ${If} $0 == 0
    SetErrorLevel 2
    Abort "Could not prepare the uninstaller identity for the file preflight."
  ${EndIf}
  ; Pass the path as data, not PowerShell source or a command-line fragment.
  System::Call 'kernel32::SetEnvironmentVariableW(w "SCREENPIPE_PERSONAL_INSTALL_DIR", w "$INSTDIR")i.r0'
  ${If} $0 == 0
    SetErrorLevel 2
    Abort "Could not pass the installation directory to the file preflight."
  ${EndIf}
  ClearErrors
  FileOpen $1 "$PLUGINSDIR\screenpipe-personal-preflight.ps1" w
  ${IfNot} ${Errors}
    FileWriteUTF16LE /BOM $1 '$$ErrorActionPreference = "Stop"$\r$\n'
    FileWriteUTF16LE $1 '$$held = New-Object "System.Collections.Generic.List[System.IO.FileStream]"$\r$\n'
    FileWriteUTF16LE $1 '$$result = 2$\r$\n'
    FileWriteUTF16LE $1 'try {$\r$\n'
    FileWriteUTF16LE $1 '  $$dir = [Environment]::GetEnvironmentVariable("SCREENPIPE_PERSONAL_INSTALL_DIR")$\r$\n'
    FileWriteUTF16LE $1 '  if ([string]::IsNullOrWhiteSpace($$dir) -or $$dir -notmatch "^[a-zA-Z]:\\") { throw "Invalid installation directory." }$\r$\n'
    FileWriteUTF16LE $1 '  $$dir = [IO.Path]::GetFullPath($$dir).TrimEnd([char]92); if ($$dir.Length -le 3) { throw "Invalid installation directory." }$\r$\n'
    ; Reject directory junctions/symlinks, including ancestors, rather than probe
    ; files outside the selected installation. Missing ancestors are a fresh install.
    FileWriteUTF16LE $1 '  $$ancestor = $$dir$\r$\n'
    FileWriteUTF16LE $1 '  while ($$ancestor) {$\r$\n'
    FileWriteUTF16LE $1 '    if (Test-Path -LiteralPath $$ancestor) {$\r$\n'
    FileWriteUTF16LE $1 '      $$item = Get-Item -LiteralPath $$ancestor -Force$\r$\n'
    FileWriteUTF16LE $1 '      if (-not $$item.PSIsContainer -or ($$item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Installation path is not a plain directory." }$\r$\n'
    FileWriteUTF16LE $1 '    }$\r$\n'
    FileWriteUTF16LE $1 '    $$ancestor = [IO.Path]::GetDirectoryName($$ancestor)$\r$\n'
    FileWriteUTF16LE $1 '  }$\r$\n'
    ; The PID is overwritten by the compiled hook, never accepted from setup's
    ; caller. Resolve the live image through Windows, not a caller-supplied path.
    ; Tauri's _?= upgrade runs uninstall.exe in place; normal temp-copy uninstall
    ; has no image inside INSTDIR and therefore receives no file exception.
    FileWriteUTF16LE $1 '  $$selfImage = $$null$\r$\n'
    FileWriteUTF16LE $1 '  $$uninstallPid = [Environment]::GetEnvironmentVariable("SCREENPIPE_PERSONAL_UNINSTALL_PID")$\r$\n'
    FileWriteUTF16LE $1 '  if (-not [string]::IsNullOrEmpty($$uninstallPid)) {$\r$\n'
    FileWriteUTF16LE $1 '    $$owner = [Diagnostics.Process]::GetProcessById([int]$$uninstallPid)$\r$\n'
    FileWriteUTF16LE $1 '    try { $$image = [IO.Path]::GetFullPath($$owner.MainModule.FileName) } finally { $$owner.Dispose() }$\r$\n'
    FileWriteUTF16LE $1 '    $$expected = [IO.Path]::Combine($$dir, "uninstall.exe")$\r$\n'
    FileWriteUTF16LE $1 '    if ([string]::Equals($$image, $$expected, [StringComparison]::OrdinalIgnoreCase)) { $$selfImage = $$image }$\r$\n'
    FileWriteUTF16LE $1 '  }$\r$\n'
    FileWriteUTF16LE $1 '  $$pending = New-Object "System.Collections.Generic.Stack[string]"$\r$\n'
    FileWriteUTF16LE $1 '  if (Test-Path -LiteralPath $$dir) { $$pending.Push($$dir) }$\r$\n'
    FileWriteUTF16LE $1 '  while ($$pending.Count -gt 0) {$\r$\n'
    FileWriteUTF16LE $1 '    foreach ($$item in Get-ChildItem -LiteralPath $$pending.Pop() -Force) {$\r$\n'
    FileWriteUTF16LE $1 '      if ($$item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Installation contains a linked resource." }$\r$\n'
    FileWriteUTF16LE $1 '      if ($$item.PSIsContainer) { $$pending.Push($$item.FullName); continue }$\r$\n'
    FileWriteUTF16LE $1 '      if ($$selfImage -and [string]::Equals($$item.FullName, $$selfImage, [StringComparison]::OrdinalIgnoreCase)) { continue }; $$held.Add([IO.File]::Open($$item.FullName, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None))$\r$\n'
    FileWriteUTF16LE $1 '    }$\r$\n'
    FileWriteUTF16LE $1 '  }$\r$\n'
    FileWriteUTF16LE $1 '  $$result = 0$\r$\n'
    FileWriteUTF16LE $1 '} catch { Write-Output "Installation file preflight failed; close applications using this installation and retry." } finally {$\r$\n'
    FileWriteUTF16LE $1 '  foreach ($$stream in $$held) { $$stream.Dispose() }$\r$\n'
    FileWriteUTF16LE $1 '}$\r$\n'
    FileWriteUTF16LE $1 'exit $$result$\r$\n'
    FileClose $1
  ${EndIf}
  ${If} ${Errors}
    System::Call 'kernel32::SetEnvironmentVariableW(w "SCREENPIPE_PERSONAL_INSTALL_DIR", p 0)'
    System::Call 'kernel32::SetEnvironmentVariableW(w "SCREENPIPE_PERSONAL_UNINSTALL_PID", p 0)'
    SetErrorLevel 2
    Abort "Could not prepare the installation file preflight."
  ${EndIf}
  ${DisableX64FSRedirection}
  nsExec::ExecToLog /TIMEOUT=30000 '"$WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -InputFormat none -File "$PLUGINSDIR\screenpipe-personal-preflight.ps1"'
  Pop $0
  ${EnableX64FSRedirection}
  System::Call 'kernel32::SetEnvironmentVariableW(w "SCREENPIPE_PERSONAL_INSTALL_DIR", p 0)'
    System::Call 'kernel32::SetEnvironmentVariableW(w "SCREENPIPE_PERSONAL_UNINSTALL_PID", p 0)'
  ${If} $0 != 0
    DetailPrint "Installation file preflight failed (exit $0)."
    MessageBox MB_OK|MB_ICONSTOP "Setup could not verify that all installation files are released (exit $0). Close Screenpipe and any applications using its bundled runtimes or resources, then retry. Keep them closed until setup finishes. No installed files or app data were changed by this preflight." /SD IDOK
    SetErrorLevel 2
    Abort "Installation files are in use or could not be checked."
  ${EndIf}
  Pop $1
  Pop $0
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro _SP_PersonalRequireReleasedFiles "install"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; RequestExecutionLevel admin happens before any hook. The stock template
  ; provides no authenticated originating-user token or pre-elevation handoff.
  ; Shell session owners, environment strings, and the elevated account are
  ; not proof of who requested deletion. Do not guess or accept a path/SID flag.
  ; Abort BEFORE the stock template's own account-specific data deletion, too.
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    StrCpy $DeleteAppDataCheckboxState 0
    MessageBox MB_OK|MB_ICONSTOP "App data deletion was requested, but this per-machine uninstaller cannot securely identify the originating user after elevation. Nothing has been uninstalled or deleted. Run uninstall again with delete app data unchecked to keep recordings and settings. Remove your own data separately from your normal, non-elevated account if desired." /SD IDOK
    SetErrorLevel 2
    Abort "Data deletion refused: originating user is unavailable."
  ${EndIf}
  ; Updates and silent/default uninstalls never consent to data deletion.
  StrCpy $DeleteAppDataCheckboxState 0
  !insertmacro _SP_PersonalRequireReleasedFiles "uninstall"
!macroend
