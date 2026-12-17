<!-- screenpipe — AI that knows everything you've seen, said, or heard -->
<!-- https://screenpipe.com -->

# Personal Windows Actions build

<!-- doc-covers: none -->

The fork-only **Personal Windows build** workflow runs automatically on pushes
to `main` and supports manual dispatch on `chirag127/screenpipe`. It only runs
when that repository is public, using the standard `windows-2022` runner rather
than paid larger runners or the upstream release builder. Review the integrated
source before pushing; private delivery accepts successful builds of `main` only.

Remote run [46688705277](https://github.com/chirag127/screenpipe/actions/runs/46688705277)
succeeded at source `32423438e4fb2e6d4844495a68cac44324aa785e`.
Run [46869092593](https://github.com/chirag127/screenpipe/actions/runs/46869092593)
at the same source failed during native-test preparation, before Rust compilation:
Bun 1.3.10 reported `EFAULT` while recursively removing the empty
`.personal-native-cache/ffmpeg-windows-x64-ffmpeg-8.0.1-full_build-shared.lock`
directory. That run skipped the app build and artifact upload; it produced no
replacement runtime. The lock-cleanup fix needs a new run of the reviewed source,
not a rerun of that older revision.

`SCREENPIPE_PERSONAL_LOCAL_BUILD=1` is job-wide, so frontend tests, the frontend
build invoked by Tauri, and native compilation see the same policy. Hosted
service authorization remains enforced by the application; this workflow neither
provides hosted credentials nor changes entitlement policy.

## Build and evidence

The job installs Bun 1.3.10, Node 22, Rust 1.94.0, MSVC and sccache 0.16.0.
Repository scripts configure Ninja and Vulkan, stage the Windows frontend local
package, and populate the native dependency cache. A dedicated prerequisite
script stages ONNX Runtime 1.24.2 and DirectML 1.15.4 and verifies required tools.
The repository's queue remains authoritative: `bun run test:tauri` uses the
debug-dev test profile and `bun run build:personal-installer` builds an optimized
release-profile x64 NSIS installer. Both retain the queue lock and mandatory
sccache checks. The installer disables default Cargo features and explicitly
selects `custom-protocol,qwen3-asr,parakeet`, without official, enterprise or
persistence features. Personal policy flags apply to both native and frontend
builds; the frontend is rebuilt rather than accepting a shared release snapshot.

The job runs as two parallel matrix legs on separate runners: `test` runs the
frontend and native tests, and `installer` builds and uploads the installer.
sccache stores compile results in the GitHub Actions cache
(`SCCACHE_GHA_ENABLED`), so unchanged crates are reused between runs. Delivery
and the install test start only when both legs succeed. Download
`personal-windows-x64-<full source SHA>` from the successful run's Artifacts
section within three days. The artifact contains an **unsigned optimized release
NSIS installer**, `source.json`, and `SHA256SUMS`, not a portable runtime directory.
NSIS requests per-machine installation under Program Files with UAC. The recorder
still runs in the interactive user's session, not as an administrator or SYSTEM
service; recordings and settings remain per-user. Close the running app before
installation and launch it normally from the Start menu afterward. Validate clean
install, upgrade, uninstall/data retention, UAC, and non-elevated launch on an
authorized Windows test machine; a successful compile is not that evidence.

### Personal installer lifecycle boundaries

The personal overlay uses `windows/personal-hooks.nsh`, not the enterprise hooks.
It replaces Tauri's machine-wide basename process check with a recursive,
non-destructive exclusive-write probe of installation files, including bundled
`bun.exe`, DLLs, nested resources, and legacy `.sp-old-*` images. Both install and
uninstall refuse to continue when a probed file is locked; the hooks never kill
processes, move files aside, or delete files. Other installations are not targeted.

During Tauri's `_?=` upgrade uninstall, the executing `uninstall.exe` is itself
mapped inside the installation. Only the uninstall hook supplies its own Windows
process ID; the preflight resolves that live process image and exempts it only
when it is exactly the installation-root `uninstall.exe`. The install hook clears
this identity, and no basename-wide exception applies to other locked resources.
Normal temp-copy uninstall receives no in-directory image exception. Windows
fixtures exercise the embedded PowerShell with a mapped local executable and
additional file locks; static tests check NSIS wiring. Neither is end-to-end NSIS
lifecycle evidence. These protections still require native lifecycle testing.
The probe releases its handles before replacement, so keep applications closed
throughout setup; it is not a transaction or protection against later file opens.

Default, silent, and update uninstalls retain recordings and settings. **Selecting
“delete app data” currently aborts uninstall before removing anything.** Tauri's
stock per-machine template elevates before hooks run and supplies no authenticated
originating-user identity. The hook deliberately does not infer that identity
from the elevated account, environment, shell-session owner, or a supplied path.
It also blocks Tauri's built-in elevated-account AppData deletion. To uninstall
while keeping data, leave the checkbox unchecked; any separate manual cleanup
must be done from the data owner's normal, non-elevated account.

Automatic consented cleanup remains unsupported until there is a securely
verified pre-elevation user handoff (or a separate non-elevated cleanup flow).
The checked-box refusal is intentional, not evidence that deletion succeeded.
Native acceptance must cover same-account UAC, alternate-admin credentials,
independent bundled MCP, another installation's runtimes, locked files, and
retention on default/update/silent uninstall. Source-contract tests are not
native install/uninstall evidence.

Signing is not configured in this lane. Requests with `SCREENPIPE_PERSONAL_SIGN=1`
fail rather than silently producing unsigned output. Existing certificate secret
names alone do not establish usable or authorized signing. Neither an installer
nor code signing bypasses corporate ASR, WDAC, AppLocker, or Defender policy.

`source.json` records the checked-out full commit SHA, run ID, build flag, profile
and signing status. `SHA256SUMS` covers every staged file including that manifest
(excluding the checksum list itself). Compare the manifest SHA to the Actions
run commit and verify file hashes before running the download. Checksums detect
corruption; they are not a publisher signature. The dependency install action
stages its local package and rewrites dependency paths in the runner checkout;
the SHA identifies the source revision, not a claim of byte-identical checkout
files after build preparation.

## Boundaries and remaining integration

The build job has read-only permissions and no release credentials. A separate
**Personal Windows private delivery** workflow handles successful main builds.
It runs trusted default-branch scripts, checks the exact source SHA/run/attempt,
requires exactly one build artifact, verifies its manifest and all hashes, and
rechecks target privacy before every write. Only `personal-*` prereleases in
`chirag127/screenpipe-releases` are allowed. It resumes matching draft uploads,
never overwrites assets, and leaves an already complete matching release alone.
Public releases, upstream signing identities, updater pointers and publication
approvals remain prohibited.

Before enabling delivery, the owner must review the existing `RELEASES_PAT`:
use a fine-grained token restricted to Contents:write on the private target only,
with no source-repository write permission. Then set repository variable
`PERSONAL_RELEASES_CREDENTIAL_REVIEWED=true`. Until that review is recorded,
delivery fails closed. Secret names alone do not prove usable permissions; no
credential values or permission settings were changed by this implementation.

The artifact has exactly three files. Verify it from the trusted source checkout,
not from inside the download:

```text
bun .github/scripts/verify-personal-artifact.ts <absolute-artifact-directory> <full-source-sha> <successful-run-id> nsis
```

The MCP server already resolves bundled Bun under `C:\\Program Files\\screenpipe`
and uses the current user's profile and local API port 3030. No MCP protocol or
source change is required for this default installation layout. Custom install
locations can use the existing `SCREENPIPE_BUN_PATH` override. This work does not
change storage, upload recordings or summaries, configure a CDN, or implement
vault plugins; those require a separate privacy and storage design.

Standard public-repository runners avoid paid runner provisioning. Artifact and
cache storage remain subject to GitHub account quotas; short retention limits
storage but is not a guarantee against account-level charges. Review account
storage/billing policy before dispatch. The successful remote run demonstrated
build feasibility for its revision; a cold build or a different revision may still
exceed runner disk or the 180-minute budget.

## Upstream sync

The fork-only **Personal upstream sync** workflow runs daily at 03:17 UTC and
on manual dispatch. It merges `screenpipe/screenpipe` `main` into this fork's
`main` with a merge commit and pushes it. It never force-pushes, rewrites
history, or publishes anything.

It needs repository secret `UPSTREAM_SYNC_PAT`. Use a fine-grained token for
`chirag127/screenpipe` only, with Contents: read and write and Workflows: read
and write. The default `GITHUB_TOKEN` cannot be used: it cannot push upstream
changes to `.github/workflows/`, and its pushes do not start the
**Personal Windows build**. Without the secret the sync fails with a clear error.

If the merge conflicts, nothing is pushed. The workflow opens one issue titled
`Upstream sync conflict` (later conflicts add a comment) that lists the files.
Resolve locally with `git fetch upstream && git merge upstream/main`, keep the
personal-local-build checks, run the tests, and push.

## Local support validation (no native builds)

From the repository root:

```text
bun test .github/scripts/personal-windows-build.test.ts apps/screenpipe-app-tauri/scripts/native-build-queue.test.ts apps/screenpipe-app-tauri/scripts/native_dependency_cache.test.js
```

These tests validate artifact staging/checksums, workflow policy and existing
queue/cache helpers, not remote Actions execution or installed-app behavior.
