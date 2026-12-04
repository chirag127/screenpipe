# Personal Windows Actions build

<!-- doc-covers: none -->

The fork-only **Personal Windows build** workflow is manually dispatched from
GitHub Actions on `chirag127/screenpipe`. It only runs when that repository is
public, using the standard `windows-2022` runner rather than paid larger runners
or the upstream release builder. Enable Actions in the fork, review and push the
integrated source, then select its reviewed branch in **Run workflow**. The
coordinator owns pushing and dispatching.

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
The repository's queue remains authoritative: `bun run test:tauri` and
`bun run build:tauri:dev` retain its lock, debug-dev profile and mandatory sccache
checks. No native compilation on the local development machine is necessary.

The job runs frontend tests and native tests before uploading anything. Download
`personal-windows-x64-<full source SHA>` from the successful run's Artifacts
section within three days. Extract all files together; do not copy only the EXE.
This is an **unsigned debug-dev runtime directory**, not an installer or a signed
production release. Windows may warn about an unsigned executable. Runtime UI,
capture and hardware behavior still require testing on an authorized Windows
machine; a successful compile is not that evidence.

`source.json` records the checked-out full commit SHA, run ID, build flag, profile
and signing status. `SHA256SUMS` covers every staged file including that manifest
(excluding the checksum list itself). Compare the manifest SHA to the Actions
run commit and verify file hashes before running the download. Checksums detect
corruption; they are not a publisher signature. The dependency install action
stages its local package and rewrites dependency paths in the runner checkout;
the SHA identifies the source revision, not a claim of byte-identical checkout
files after build preparation.

## Boundaries and remaining integration

There are no repository secrets, release credentials, GitHub releases, official
tags, updater pointers or publication approvals in this workflow. It does not
publish to the private `chirag127/screenpipe-releases` repository. Any future
private distribution integration needs separate human approval, a reviewed
credential/permission design and a separate implementation; no secrets have
been configured. Human-only publication rules continue to apply.

Standard public-repository runners avoid paid runner provisioning. Artifact and
cache storage remain subject to GitHub account quotas; short retention limits
storage but is not a guarantee against account-level charges. Review account
storage/billing policy before dispatch. The successful remote run demonstrated
build feasibility for its revision; a cold build or a different revision may still
exceed runner disk or the 180-minute budget.

## Local support validation (no native builds)

From the repository root:

```text
bun test .github/scripts/personal-windows-build.test.ts apps/screenpipe-app-tauri/scripts/native-build-queue.test.ts apps/screenpipe-app-tauri/scripts/native_dependency_cache.test.js
```

These tests validate artifact staging/checksums, workflow policy and existing
queue/cache helpers, not remote Actions execution or installed-app behavior.
