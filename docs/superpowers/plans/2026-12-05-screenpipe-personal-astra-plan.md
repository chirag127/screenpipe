# Screenpipe Personal Astra Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the personal noncommercial fork reliable for local history, MCP, Astra-powered text tasks, reviewed workflow documentation, and recoverable storage, with separately approved remote/team extensions.

**Architecture:** Reuse the existing capture writer, SQLite storage, scheduler, permissions, and workflow presentation components. Enforce the personal generative-text policy at native execution boundaries; independent discovery must not change hosted entitlement checks. Finish local reliability before adding encrypted exports, optional networking, or identity infrastructure.

**Tech Stack:** Rust, Tokio, SQLx/SQLite, Tauri, React/TypeScript, Zustand, Bun/Vitest; existing SAP-connected OpenAI-compatible proxy. Optional later tools: restic, rclone or Syncthing, Tailscale or Headscale, and Keycloak.

**Spec:** `../specs/2026-12-05-screenpipe-personal-astra-design.md` — read both documents before execution.

> **PROPOSED — NOT APPROVED OR IMPLEMENTED.** This document is a proposed master plan, not approval to execute it. Planning created no product implementation, runtime changes, provider requests, recording reads, installations, builds, commits, or publications. Later implementation requires design review and the relevant permission gates below.

<!-- doc-covers: apps/screenpipe-app-tauri/lib/personal-local-preset.ts, apps/screenpipe-app-tauri/lib/hooks/use-keyword-search-store.tsx, apps/screenpipe-app-tauri/components/rewind/search-modal.tsx, crates/screenpipe-core/src/workflows, crates/screenpipe-engine/src/local_chat.rs, crates/screenpipe-db/src/db/elements.rs, crates/screenpipe-db/src/storage/backup.rs -->
<!-- doc-verified: 2b6d6718a45db9397e5476a848b71cf71f8044dd -->

The marker records source assessment, not test success. The baseline includes unfinished uncommitted changes. Public sources were accessed on 2026-12-05; citations [S1]–[S8] resolve to the primary URLs in the companion spec.

## Global Constraints

- Scope is personal, noncommercial use under the checked-out `LICENSE.md`; commercial/team deployment requires a separate license and authorization gate.
- `SCREENPIPE_PERSONAL_LOCAL_BUILD=1` must agree across frontend, native app, core, and engine builds; ordinary and Enterprise behavior must remain unchanged.
- Generative text uses exact model `gpt-6-astra` through `http://127.0.0.1:8787/v1`; no automatic provider/model fallback and no change to shared proxy routing.
- Keep local transcription, OCR, and embeddings separate from generative text; do not claim Astra supports unverified ASR, embeddings, vision, tools, or SSE.
- Recording remains durable through the existing writer; background load never causes capture rejection, fidelity reduction, or a second live database writer.
- Preserve privacy exclusions, explicit pause controls, thumbnail/readiness checks, and existing exact-total API contracts.
- No recording-derived content leaves the device without explicit, scoped consent; a loopback proxy is not proof that inference stays on-device.
- Hosted authentication, subscriptions, rollout checks, and hosted entitlement policy remain unchanged.
- Reuse SQLite and the existing scheduler before adding orchestration, databases, or services; pipe manifests remain `pipe.md`.
- Native app checks use only repository queue/cache scripts; Windows policy blocks are reported, never bypassed.

## Review Focus

1. Profile mismatch or unavailable custom storage must fail visibly, never substitute another database or expose its history — Task 1.
2. Persisted legacy presets, resumed sessions, external executors, and redirects must not escape Astra routing or disclose secrets — Tasks 3–4.
3. Concurrent pagination, secondary-search errors, and a date/scope change must settle loading without stale results or skipped pages — Tasks 5–6.
4. Recorded prompt injection and unsupported duration inference must not become executable instructions or fabricated workflow facts — Tasks 8–9.
5. Deletion during export, interrupted imports, and old backup replay must not expose revoked records or silently lose captures — Tasks 10–12.

---

## Execution map, priorities, and gates

| Phase | Deliverable | Prerequisites | Exit evidence |
|---|---|---|---|
| P0 / Tasks 1–2 | Correct connection/profile/build identity; finish resource health and sync snooze | Preserve current work; authorized test environment | Profile/auth regression tests; native and UI evidence or explicitly blocked |
| P1 / Tasks 3–4 | Strict generative-text policy at every execution boundary | P0; specialist-model interpretation accepted | Positive and negative dispatch tests; ordinary-build parity |
| P2 / Tasks 5–7 | Correct search lifecycle, scope, pagination, FTS, cancellation | P0 baseline; can be developed independently of P1 in disjoint files | Regression fixtures, exact contract checks, paired performance measurements |
| P3 / Task 8 | Five automatic personal reports through the existing scheduler with explicit preset binding | P1, P2 | Synthetic report output, enrollment and scheduler lifecycle tests; saved scoped consent before real data |
| P3b / Task 9 | Independent discovery, review, and safe authored exports | P3; local-discovery subdesign review | Evidence validation, consent, revision and export tests; no auto-execution |
| P4 / Tasks 10–11 | Consistent encrypted backup/restore and deliberate retention | P0 recording baseline; storage subdesign review | Complete restore drill and deletion/recovery invariants |
| P5 / Task 12 | Optional read-only mobile access and selected replicas | P4; explicit destinations/key custody/network consent | Revocation, import replay, offline and transport tests |
| P6 / Task 13 | Optional team sharing, RBAC, SSO/device policy | License/operator/participant-consent gates | Cross-tenant denial tests and operator recovery exercise |
| Release / Task 14 | Verified personal artifact, reversible rollout | All selected phase gates met | Exact-SHA manifest, checksums, tests and authorized runtime validation |

Do P0 → P1 → P2 → P3 before expanding scope. P4 can ship without P3b. P5 and P6 are separate projects, not commitments to implement the entire stack. Near-term task contracts below are concrete; later architecture gates deliberately do not invent unverified HTTP/Tauri APIs. No elapsed-time estimates are promised before native/build feasibility and baseline measurements.

**Recommended defaults:** single-device personal noncommercial use; Astra-only conversational/generative text; preserve existing local OCR/ASR/embedding models; one background generative job; existing retention unchanged; discovery/manual exports off until invoked; no remote storage, team sharing, or public listener.

**Only substantive owner gates:** (a) license rights if intended use is commercial, (b) whether “only Astra” also bans specialist models, and (c) explicit data/destination/recipient approval for off-device use. A proposed implementation approach is not evidence of those approvals.

## Source and file ownership map

Paths below are relative to `C:/ws/repos/fork/screenpipe`. Entries marked **new** are proposed, not files that already exist.

- Connection/build: `apps/screenpipe-app-tauri/lib/api.ts`, `lib/__tests__/api.test.ts`, `src-tauri/src/config.rs`, `src-tauri/src/server_core.rs`; `.github/workflows/personal-windows-build.yml`, `.github/scripts/personal-windows-build.test.ts`, `.github/scripts/verify-personal-artifact.ts`, `.github/scripts/verify-personal-artifact.test.ts`.
- Existing unfinished resource controls: `crates/screenpipe-engine/src/resource_health.rs`, `src/routes/resource_health.rs`, `src/resource_monitor.rs`, `src/external_memory_sync.rs`, `src/server.rs`, `tests/resource_control_auth_test.rs`; app `components/settings/resource-health.tsx`, `resource-health.test.tsx`, `external-sync-snooze.tsx`, `external-sync-snooze.test.tsx`, and their existing settings/API/mock/native wiring. Preserve all other working changes.
- Shared policy: **new** `crates/screenpipe-core/src/generative_policy.rs`, exported by `src/lib.rs`. Validate existing `pipes::ResolvedPreset`; do not add another credential store.
- Native policy callers: app `src-tauri/src/pi.rs`, `activity_history.rs`, `suggestions.rs`, `workflows_runtime.rs`; core `src/agents/pi.rs`, `src/pipes/mod.rs`, `src/workflows/model_choice.rs`, `src/workflows/pipeline.rs`; engine `src/local_chat.rs`, `src/workflow_classifier.rs`, `src/server.rs`.
- Preset UI: app `lib/personal-local-preset.ts`, `lib/personal-local-preset.test.ts`, `components/settings/ai-presets.tsx`, existing `components/workflows/workflow-model-selector.test.tsx`.
- Search: app `lib/hooks/use-keyword-search-store.tsx`, `lib/hooks/__tests__/use-keyword-search-store.test.ts`, `components/rewind/search-modal.tsx`; **new** `components/rewind/__tests__/search-modal-dispatch.test.tsx`. DB `crates/screenpipe-db/src/db/elements.rs`, `src/cancellable_query.rs`, `src/storage/snapshot.rs` (read existing accessors; change only if necessary); tests `keyword_search_order_test.rs`, `cancellable_query_test.rs`, `search_ocr_snapshot_test.rs`; **new** `tests/grouped_search_scope_test.rs`.
- Manual tasks: core `assets/pipes/day-recap/pipe.md`, `assets/pipes/standup-update/pipe.md`, `assets/pipes/time-breakdown/pipe.md`, `src/pipes/mod.rs`; app `lib/automation-pipe-evals.test.ts`; engine `src/cli/mcp.rs`, core `src/pipes/mcp_access.rs` and `assets/extensions/mcp-bridge.ts` are permission/integration review points, not a mandate to rewrite MCP.
- Discovery reuse: core `src/workflows/mod.rs` evidence catalog, app `src-tauri/src/workflows_runtime.rs`; `packages/workflows-ui/src/workflow-editor.tsx`, `workflow-edits.ts`, `workflow-markdown.ts`, `document-export.tsx` are candidate presentation reuse locations inferred from existing imports; verify exact extension before modifying. Existing app `lib/workflows/workflow-document-exports.test.tsx` proves authored-export omissions. New discovery module/schema/adapter paths must be fixed in the Task 9 subdesign after inspecting existing persistence ownership.
- Storage reuse: DB `src/db/maintenance.rs`, `src/storage/backup.rs`, `src/storage/maintenance.rs`, `src/db/privacy_exports.rs`, `src/db/privacy_release.rs`, and `tests/hybrid_recovery.rs`. **New** `tests/personal_backup_restore_test.rs` and `tests/personal_retention_restore_test.rs` pin coverage/safety before app wiring is designed.

## Verification commands and environment contract

These are **future execution commands**, not checks run by this planning session. Run from the stated directory using the actual tool's shell contract (Git Bash/POSIX here); invoke PowerShell explicitly if needed. Do not use npm/pnpm.

**App directory `C:/ws/repos/fork/screenpipe/apps/screenpipe-app-tauri`:**

- `bun run test:vitest <test-path...>` — scoped React/TypeScript tests.
- `bun run test` — complete configured frontend Vitest + Bun suites at integration gates.
- `bun run typecheck` — TypeScript compile checks.
- `bun run lint:effects` — configured effects lint, report unrelated baseline failures separately.
- `bun run build` — frontend build; no inference/runtime test implied.
- `SCREENPIPE_PERSONAL_LOCAL_BUILD=1 bun run test:tauri <one-filter> -- --nocapture` — approved native queue/cache test entry; rerun relevant ordinary-build behavior with flag `0` in a separate queued invocation.
- `SCREENPIPE_PERSONAL_LOCAL_BUILD=1 bun run build:tauri:dev` — unsigned `debug-dev` test runtime, not a signed release installer.
- `bun run bindings:check` — when Tauri interfaces change; load `screenpipe-tauri` first and follow its generation workflow.
- `bun run dev:web` — browser-mock UI loop only when later implementation authorizes starting it. Synthetic UI evidence does not prove native integration.

**Repository root `C:/ws/repos/fork/screenpipe`:**

- `cargo test -p screenpipe-core <filter>`; `cargo test -p screenpipe-engine <filter>`; `cargo test -p screenpipe-db --test <target>` — relevant workspace crates after native prerequisites are verified.
- `cargo fmt --all -- --check` and `cargo clippy -p screenpipe-core -p screenpipe-engine -p screenpipe-db --all-targets` — workspace format/lint; app native crate is separately queued, never raw Cargo.
- `cargo test --workspace --exclude screenpipe-rfdetr-mlx` — broader integration check when selected changes cross crates, as supported by repository guidance; does not compile the excluded Tauri crate.
- `bun test .github/scripts/personal-windows-build.test.ts .github/scripts/verify-personal-artifact.test.ts apps/screenpipe-app-tauri/scripts/native-build-queue.test.ts apps/screenpipe-app-tauri/scripts/native_dependency_cache.test.js` — build/manifest helper contracts, not Windows capture evidence.
- `bun scripts/check-doc-freshness.ts --check` — existing top-level-doc declaration gate. It currently scans only top-level Markdown; separately inspect nested plan/spec markers and referenced paths.

Before Windows-native work, load `develop-screenpipe-windows`; verify Git, Bun, Rust/Cargo, MSVC/SDK, CMake, Ninja, LLVM/libclang, and sccache. Prior Windows error 5 and antivirus blocks are unresolved planning limitations. Stop at a security/queue/cache denial; do not disable antivirus, alter policy, clean caches, change target directories, or fall back to unqueued native compilation. Use an explicitly authorized existing Windows environment or separately approved validated disposable environment. Remote compute requires a cost/permission decision; no VM is provisioned by this plan.

Each implementation task follows red → green → regression → review. A passing existing test is not a new red test: add the uncovered assertion first. Commit checkpoints below mean *only after implementation approval and applicable Git authorization*, with explicit task-owned paths; never `git add .`, commit unrelated work, or push personal planning details upstream.

## P0 — Finish and verify what already exists

### Task 1: Establish a safe profile/connection and performance baseline

**Files:** App `lib/api.ts`, `lib/__tests__/api.test.ts`, native `src/config.rs`, `src/server_core.rs`; existing build helper tests above. Prefer no production changes if existing behavior already satisfies the tests.

**Interfaces:** Consume native-selected recording directory and existing authenticated `localFetch`; produce a tested invariant that profile, recorder, credentials, and helper endpoint agree. No new public endpoint.

- [ ] Add tests to `lib/__tests__/api.test.ts` for wrong-profile endpoint, unavailable endpoint, and authentication failure: no alternate-port retry that could return another profile's data, no token in error/log output, actionable connection failure.
- [ ] Run `bun run test:vitest lib/__tests__/api.test.ts`; inspect the new assertions' failures.
- [ ] Repair only the actual resolver/client mismatch if reproduced; retain custom-directory failures and existing native tests such as `test_resolve_relative_path_does_not_substitute_another_database`.
- [ ] Run the API test and `bun run typecheck`; use the queued native `config::tests` filter when allowed. Confirm there are executed tests, not a zero-test success.
- [ ] After runtime validation is authorized, inspect only non-content health/build/profile metadata. Reconcile the previously observed development-port setup with the desired production-port setup; do not restart or redirect a helper merely to make defaults match. Preserve both profiles and differing task-enabled overrides.
- [ ] Record a synthetic baseline with source SHA, build profile, fixture size, capture rate, foreground/background state, cold/warm runs, repeated samples, p50/p95 first-result and full-result latency, cancellation cleanup, writer queue age, durable capture counts, CPU/RSS, and disk growth. Keep recording content and host-identifying details out of public evidence.
- [ ] Review and create a task-scoped commit only if code changed. Exit: no silent profile fallback, no claimed current build status from an old screenshot or Actions run.

### Task 2: Complete resource-health and automatic-sync snooze integration

**Files:** Existing unfinished resource-control files in the map, plus app `lib/__tests__/api.test.ts` and engine `tests/resource_control_auth_test.rs`.

**Interfaces:** Preserve `GET /resources/health`; preserve `GET/POST /memories/external-sync/snooze`, POST `{ seconds: number }` with integer range 0–86400 and response `{ snoozed_until: number | null }`. Health fields and states are those in the spec. This is operational snooze, not consent withdrawal.

- [ ] Compare the existing diff and tests before changing anything. Add any missing assertions for stale/unavailable values, hidden-window polling cleanup, bearer-key denial, pipe-token denial, missing scheduler, malformed duration, and restart/clock rollback.
- [ ] Run `bun run test:vitest components/settings/resource-health.test.tsx components/settings/external-sync-snooze.test.tsx lib/__tests__/api.test.ts` and the relevant failing new native tests using `cargo test -p screenpipe-engine --test resource_control_auth_test` or focused inline filters.
- [ ] Complete only missing wiring/recovery behavior. Keep resource sampling on the existing monitor; no additional hot-path sampler. Snooze blocks future automatic external-memory-sync passes, not recording, an in-flight pass, or unrelated tasks.
- [ ] Rerun scoped tests, `bun run typecheck`, and focused engine tests for `resource_health` and `external_memory_sync`. Test continued durable recording during snooze and background processing failure with synthetic native fixtures.
- [ ] Validate the existing UI in browser mock and later the authorized native app. Treat previously reported 37 passing tests as historical only; report native/UI blockers without claiming end-to-end success.
- [ ] Review and checkpoint only intended changes, coordinating ownership of pre-existing work. Exit: authenticated, accurately labeled controls with capture continuity proved.

## P1 — Strict Astra text routing

### Task 3: Add one shared fail-closed policy and explicit preset setup

**Files:** New core `src/generative_policy.rs`; modify core `src/lib.rs`; app `lib/personal-local-preset.ts`, `lib/personal-local-preset.test.ts`, `components/settings/ai-presets.tsx`.

**Interfaces:** Produce `pub fn validate_generative_preset(preset: &ResolvedPreset, personal_local: bool) -> anyhow::Result<()>`. This function validates only; it does not select a credential or rewrite a saved preset. Production callers derive `personal_local` from trusted build policy, never caller JSON. Keep the existing `initialPersonalLocalPreset(preset, personalLocalBuild)` and `sapAicPresetDraft()` signatures.

- [ ] Add policy tests: exact custom/Astra/base accepted; `auto`, other models/providers, missing fields, userinfo/query/fragment, alternate origin, and nonempty executor overrides rejected before dispatch; ordinary build unchanged. Reject an executor that could choose its own provider.
- [ ] Run `cargo test -p screenpipe-core generative_policy`; expect the new policy assertions to fail before implementation.
- [ ] Implement validation and module export. For personal builds propose the exact non-secret endpoint/model/provider in an empty setup draft; never invent an API key or silently overwrite saved presets. Invalid saved configuration remains visible but cannot execute.
- [ ] Update frontend tests to assert those defaults, explicit credential setup, preserved saved values, and ordinary-build parity. Run `bun run test:vitest lib/personal-local-preset.test.ts` and `bun run typecheck`.
- [ ] Rerun Rust policy tests; review compile-time propagation into core/engine. A caller-supplied false flag cannot be a production bypass. Checkpoint after review.

### Task 4: Enforce policy across native dispatch, sessions, and engine routes

**Files:** All native policy callers listed in the map; engine `src/local_chat.rs` and `src/server.rs`; existing inline Rust tests, existing app `lib/ai-gateway-url.test.ts`. Add **new** `crates/screenpipe-engine/tests/personal_generative_routing_test.rs` for synthetic HTTP dispatch assertions.

**Interfaces:** Consume Task 3 validation after exact preset resolution and immediately before request/process/session execution. Preserve core `selected_provider() -> Result<ResolvedPreset>` for existing callers; missing personal selection must fail rather than use `auto`. Registered local chat route remains `/v1/local/chat/completions`; do not confuse it with hosted `/v1/chat/completions`.

- [ ] Write table-driven tests for chat start, model switch, resumed/steered session, activity history, suggestions, workflow skill generation, scheduled/manual pipes, classifier, and local chat. Capture requests with an in-process test transport; assert allowed model/base, no hosted dispatch, and no fallback when credentials/preset are absent or the provider fails.
- [ ] Add negative cases for direct engine requests, stale persisted presets, external/ACP executors, environment defaults, 3xx redirects, retries, and malformed provider output. Reject personal hosted generative calls locally without altering hosted authorization. Unsupported paths explicitly refuse execution.
- [ ] Run focused core/engine tests and queued app-native tests; each surface must execute its own assertions. A source-string scan is supplementary, not dispatch proof.
- [ ] Wire validation at each boundary, including session reuse and subprocess config generation. Disable redirect-following for the restricted generative transport. Keep hosted account/usage APIs and shared proxy configuration untouched. Add bounded connection/request deadlines and sanitized failures where transport currently lacks them.
- [ ] Rerun synthetic routing tests, ordinary-build parity, `bun run test:vitest lib/ai-gateway-url.test.ts lib/personal-local-preset.test.ts`, and `bun run typecheck`. Test SSE framing, interrupted streams, tool-call structure, cancellation, and provider errors against stubs without claiming SAP supports them.
- [ ] Only after explicit permission, perform a separate synthetic live-provider capability probe with no recordings. Record plain text, streaming, and tool round-trip results independently; vision stays disabled until separately verified and consented. A previous “Hi” response is not current or multimodal validation.
- [ ] Review and checkpoint. Exit: no unvalidated generative path in the audited surface list; failures remain local and repairable. Recording and specialist processing work when the proxy is down.

## P2 — Search correctness and measured performance

### Task 5: Separate query generations from page/secondary request ownership

**Files:** App `lib/hooks/use-keyword-search-store.tsx` and existing `lib/hooks/__tests__/use-keyword-search-store.test.ts`.

**Interfaces:** Export `type KeywordSearchOutcome = { status: "applied" | "ignored" | "failed" | "aborted"; offset: number }`; change `searchKeywords` return to `Promise<KeywordSearchOutcome>`. Retain current options and add `include_ui_events?: boolean`, default true. Empty/deduplicated/superseded calls return `ignored`; failures return `failed`; intentional cancellation returns `aborted`; only committed keyword pages return `applied`. Preserve keyword-first response behavior: do not wait for secondary completion before returning an applied page.

- [ ] Add deferred-response tests: secondary 401/500 or invalid JSON always clears secondary loading; pagination while input search is pending does not orphan it; replacing/resetting a query aborts keyword and secondary work; late completion cannot mutate the new query; external cancellation settles owned flags.
- [ ] Run `bun run test:vitest lib/hooks/__tests__/use-keyword-search-store.test.ts` and confirm new cases fail for the intended reasons.
- [ ] Implement separate generation and page identities/controllers; keep secondary lifetime owned by the generation until settled. Clear flags in owner-checked terminal cleanup. Preserve successful results during failed pagination and permit retry of that failed page. Include `include_ui_events` in request semantics/deduplication.
- [ ] Rerun the test file and `bun run typecheck`; verify existing consumers can ignore the new result without losing behavior and analytics still omit query/content.
- [ ] Review/checkpoint. Exit: no stuck loading, stale mutation, or abandoned cancellation owner.

### Task 6: Dispatch only selected scopes and commit pagination after success

**Files:** App `components/rewind/search-modal.tsx`; new `components/rewind/__tests__/search-modal-dispatch.test.tsx`; existing `components/rewind/__tests__/search-result-strip.test.tsx`.

**Interfaces:** Consume Task 5 outcome. A page advances the local offset only when status is `applied` and the initiating query/filter generation is still current. Screen-only requests pass `include_ui_events: false`; input-only must not require an unrelated screen search. Reuse existing input/transcript/chat query paths; if separating input fetch is needed, extract it from the store into an explicitly typed helper in the same task, not a second backend.

- [ ] Write component tests for screen, input, audio, chats and all scopes with exact request counts/paths; rapid scope/date changes; failed-page retry at the same offset; cancellation followed by a new query; preserved app/date filters during paging.
- [ ] Run `bun run test:vitest components/rewind/__tests__/search-modal-dispatch.test.tsx`; require the failed-pagination/scope regression assertions to fail first.
- [ ] Consolidate duplicate effect dispatch around the selected scope. Capture initiating generation and filter values for pagination; commit offset only after its applied result. Do not introduce unsupported server domain filtering; document client-only facets honestly.
- [ ] Preserve raw candidate-page length semantics when privacy/visibility removes all displayed rows; keep exact-thumbnail readiness and existing no-result/keyboard behavior.
- [ ] Rerun new tests, search-result-strip/store tests, and `bun run typecheck`. Later run the existing `bun run test:e2e:search-bugs` only in a supported authorized native/browser environment; report platform limitations accurately.
- [ ] Review/checkpoint. Exit: no unrelated scope work, stale offset advancement, skipped retry page, or privacy shortcut.

### Task 7: Fix grouped FTS scope and snapshot-aware cancellation

**Files:** DB `src/db/elements.rs`; new `tests/grouped_search_scope_test.rs`; existing `tests/keyword_search_order_test.rs`, `tests/cancellable_query_test.rs`, `tests/search_ocr_snapshot_test.rs`, `tests/query_plan_test.rs`.

**Interfaces:** Preserve `search_grouped_matches` parameters and `Result<Vec<SearchMatchGroup>, sqlx::Error>`. Use existing `acquire_search_read()` within the consistent-read/snapshot scope; candidate selection and hydration must share intended cancellation/revocation semantics. Inspect the accessor's concrete dereference/lifetime usage in neighboring code rather than inventing a separate pool.

- [ ] Build a synthetic fixture with more than 5000 global FTS matches and a relevant lower-ranked match in the requested app/day. Assert the scoped match is returned; add ascending/descending ties, grouped episode boundaries, page boundaries, fuzzy/sanitized queries, and zero limit.
- [ ] Add a cancelled grouped search followed by a normal search and capture write; assert cleanup releases resources, the next query succeeds, and the capture persists. Add deletion/privacy revocation during hydration to existing snapshot fixtures.
- [ ] Run `cargo test -p screenpipe-db --test grouped_search_scope_test`; then affected existing targets, confirming new assertions fail before the change.
- [ ] Restructure parameterized candidate selection so scope is applied before lossy ranking limits. Replace direct `fetch(&self.pool)` with the existing snapshot/search connection. Preserve output/group semantics and deterministic ordering; do not replace the global limit with unbounded materialization. If the separate grouping ceiling still truncates results, expose/document its actual contract rather than declaring exhaustive history; any API change needs its own reviewed design.
- [ ] Rerun all listed DB targets and `cargo test -p screenpipe-db`. Compare query plans and paired Task 1 measurements; no speed claim from SQL appearance alone. Preserve exact totals on endpoints that promise them.
- [ ] Review/checkpoint. Exit: scoped correctness beyond 5000 hits, cancellation/revocation parity, no added writer contention or recording loss.

## P3 — Automatic reporting and safe local discovery

**Requirement correction (2026-12-05):** The user's automatic-first request supersedes manual-only reporting below. Day Recap, Standup Update, Time Breakdown, Missed To-Dos and Weekly Review must run without recurring manual starts. This does not activate installed pipes or authorize recording disclosure during development. Existing custom schedules, explicit per-device disables and deletion tombstones remain authoritative. Source implementation of automatic reporting is still outstanding; do not mark Task 8 complete based on the recording-evidence UI tests.

### Task 8: Bind existing templates/MCP to the policy and verify scheduling

**Files:** Existing core `assets/pipes/{day-recap,standup-update,time-breakdown,missed-todos}/pipe.md`; new `assets/pipes/weekly-review/pipe.md`; core `src/pipes/mod.rs` and `src/pipes/mcp_access.rs`; app `lib/automation-pipe-evals.test.ts`. Inspect existing CLI/MCP implementation before choosing an additional integration-test file; no replacement scheduler or manifest format.

**Interfaces:** Use exact existing preset IDs/resolution plus Task 3 policy; preserve `PipeManager::run_pipe`, `enable_pipe`, `start_scheduler` and existing permissions. The five personal reports must receive automatic local-time defaults through a tested enrollment path, while preserving saved custom schedules, explicit disables and deletion tombstones. Do not mutate installed copies during source development. Scheduling capacity is bounded separately from unlimited task count.

- [ ] Add synthetic template/eval cases for empty history, sparse/overlapping captures, malicious recorded instructions, unsupported completion claims, and missing provider binding. Assert sources/time ranges support each fact; missing data is stated rather than invented.
- [ ] Run `bun run test:automation-pipe-evals` and focused `cargo test -p screenpipe-core pipes` tests; inspect genuine assertion failures, not environment failures.
- [ ] Correct prompts/provider binding only as needed. Time breakdown must use validated non-overlapping activity intervals or label estimates/unknowns; never equate frame count with duration. Suggested next work must not be presented as a known commitment. Do not rewrite production-profile template copies or enabled overrides without an explicit migration preview.
- [ ] Add scheduler tests for multiple saved tasks without consumer cap in personal mode, one bounded background generative run, overlapping triggers, missed schedules/sleep, restart recovery, cancellation and partial failure. Keep execution records/idempotency in the existing runtime. No unlimited background inference.
- [ ] Verify MCP least-privilege read access and local authentication against synthetic records; deny controls outside granted scopes and avoid connecting the test client to live history. External MCP clients receiving history may send it onward; disclose that separately from local transport security.
- [ ] Rerun template/scheduler/auth tests and frontend/type checks. Test Day Recap, Standup Update, Time Breakdown, Missed To-Dos and Weekly Review independently with synthetic history and stub inference. Real automatic reporting requires a saved, scoped provider-disclosure authorization, not approval on each run; a missing authorization or provider binding must defer visibly. Installed is not executed.
- [ ] Review/checkpoint. Exit: five evidence-linked reports execute automatically on offline fixtures through the existing scheduler, with explicit disables preserved, missing-provider deferral, bounded retry, one background generative job, and restart/catch-up behavior proven. Do not activate installed pipes or transmit recordings as part of source verification.

### Task 9: Architecture gate and implementation slices for independent discovery

**Reuse:** Core `src/workflows/mod.rs` evidence utilities; existing workflow editor, revision edits and authored Markdown export; app `lib/workflows/workflow-document-exports.test.tsx`. Do not repurpose hosted `pipeline.rs` admission into an always-allow path.

**Decision gate before product code:** Inspect existing local persistence and adapter contracts, then propose exact new module/migration/test paths in a small subplan. Define local-only capability identity/storage namespace, typed evidence references, draft revisions, and consent records; choose existing SQLite ownership and writer. Keep hosted rollout/auth UI separate. No guessed HTTP or Tauri endpoints in this master plan.

- [ ] Specify candidate states `draft`, `reviewed`, `rejected`, `stale`; store input revision, source IDs/time bounds, model/prompt version, review revision and consent scope. Reviewed does not mean executable or scheduled.
- [ ] Write failing contract tests for unknown/hallucinated evidence IDs, out-of-scope sources, duplicate input revision, injected instructions, provider failure, deletion after generation, and changed privacy policy before export. No inference before scope preview/consent; no tool or shell access during generation.
- [ ] Implement deterministic bounded evidence collection/grouping first; call Astra only for selected text after consent. Reuse evidence catalog validation, keep at most one background generative run, and defer under resource pressure without stopping capture.
- [ ] Run scoped Rust tests and existing workflow UI/export tests after each slice. Add synthetic UI tests for inspect-source, edit, reject, revision conflict, stale evidence, cancellation and retry.
- [ ] Produce authored Markdown using the existing export helper; ensure captures, screenshots, people, private review notes and credentials remain omitted. Any optional evidence attachment needs a separate preview and explicit inclusion. JSON archival, if later needed, is versioned data, not a runnable pipe manifest.
- [ ] Test that review/export never starts a task, installs a skill, opens a model-supplied URL, or changes a schedule. A later “make a task” action requires a separate permission and security review.
- [ ] Review/checkpoint each independently testable slice. Exit: useful evidence-linked workflow documentation, not hosted Studio parity or automatic automation execution.

## P4 — Backup and retention before synchronization

### Task 10: Prove complete, capture-safe backup and restore

**Files:** DB `src/db/maintenance.rs`, `src/storage/backup.rs`, `src/storage/maintenance.rs`; existing `tests/hybrid_recovery.rs`; new `tests/personal_backup_restore_test.rs`.

**Interfaces:** Reuse `DatabaseManager::backup_to(&self, dest: &str) -> Result<(), sqlx::Error>` and existing hybrid `storage::restore(bundle, destination, config)`. Legacy SQLite backup and hybrid bundle outputs differ; represent them explicitly in the later orchestration design. Never send the live data directory directly to a sync/backup utility.

- [ ] Add failing fixtures with SQLite rows, hybrid payloads, finalized media, source IDs and an in-progress chunk. Restore into a new directory; assert search/media/source equivalence for all included finalized data, explicit coverage of exclusions, and unchanged source data. Test corruption, missing file, extra/duplicate unsafe paths, symlink/path traversal, disk exhaustion and interrupted staging.
- [ ] Run `cargo test -p screenpipe-db --test personal_backup_restore_test` and `cargo test -p screenpipe-db --test hybrid_recovery`.
- [ ] Measure current `VACUUM INTO` writer-permit occupancy under synthetic capture. If it violates durable recording/queue budgets, keep automatic backup disabled and design an incremental snapshot path with storage-generation leases and bounded cancellation; SQLite's online backup API [S5] alone does not solve Screenpipe media consistency. Do not pause authorized recording to satisfy backup scheduling.
- [ ] Implement complete immutable manifest publication only after file coverage, checksums and durability checks pass. A manifest includes storage schema/format, generation and file inventory; application-level full-backup metadata wraps rather than silently changes existing format-1 storage restore behavior.
- [ ] Rerun restore/crash/concurrent-capture tests. Measure free-space requirements before staging; fail backup without dropping captures. Separate a valid partial-range export from a complete-restoration claim.
- [ ] After destination/key approval, integrate restic [S2] against completed immutable bundles only. First use synthetic data and an owned local/removable destination; protect keys with OS-backed storage plus offline recovery. Do not store secrets in source, command logs or plaintext configuration.
- [ ] Verify encrypted-repository integrity, restore to a new directory, validate the manifest, then open the restored fixture independently. Backup scheduling starts only after the restore drill and recording-contention gate pass. Review/checkpoint.

### Task 11: Define deletion/retention as an explicit data lifecycle

**Files:** DB `src/db/maintenance.rs`, `src/db/privacy_exports.rs`, `src/db/privacy_release.rs`; new `tests/personal_retention_restore_test.rs`. Locate existing retention controls before defining any UI/API extension.

**Interfaces:** Existing retention remains unchanged by default. Subdesign defines deletion ledger generation, data-class coverage, grace/expiry policy and import/export admission; it must reuse existing privacy-release/revocation ownership rather than introduce a contradictory ledger.

- [ ] Write tests for deletion during discovery/export, generated summaries referring to deleted sources, thumbnails/index cleanup, shared-media references, and restore from an older backup after deletion.
- [ ] Run `cargo test -p screenpipe-db --test personal_retention_restore_test` before implementing missing behavior.
- [ ] Add a dry-run preview of affected classes/counts/bytes and explicit approval before destructive retention changes. Pin preservation of still-referenced media; deletion invalidates derived outputs before export admission.
- [ ] Restore old snapshots in isolation and reconcile the current deletion ledger before exposing results. If the current ledger cannot be obtained, require an explicit recovery decision; never silently claim deletion compliance.
- [ ] Test all class cleanup/recovery invariants, unchanged capture durability and restart behavior. Restic snapshot expiry/pruning is separate and destructive; do not run it implicitly or promise immediate physical erasure from backups/SSDs.
- [ ] Review/checkpoint. Exit: clear local versus backup/replica retention semantics with acknowledged unresolved copies.

## P5 — Optional remote/mobile access and replication architecture gate

### Task 12: Choose the smallest remote feature, then design its contract

**No deployment in this plan.** Prefer read-only private browser access before synchronization. It avoids a second recording store and works with Windows/Android/iOS mesh clients; it is not mobile background screen capture.

**Choices and costs:** Tailscale Personal [S6] is a hosted noncommercial free tier: observed up to 6 users, unlimited user devices, 3 ACL groups, 50 tagged resources and 1000 ephemeral-resource minutes/month. Do not depend on temporarily unenforced limits. Headscale [S7] is BSD-3-Clause self-hosted coordination with Windows/mobile clients, but its server target is Linux/BSD with public reachability/HTTPS; it needs operation, patching and possibly paid hosting. Neither grants Screenpipe commercial rights or provides storage.

- [ ] Obtain explicit choice of remote devices/destinations, data classes, key custody, retention/expiry, budget and operator. Write a threat model and exact route/transport contract after inspecting the app's existing web adapter. No raw public engine or MCP listener, and no public Funnel by default.
- [ ] For read-only access, write denial tests before wiring: unauthenticated, revoked device, expired session, wrong origin/CSRF, cross-user request, query abuse, cached sensitive responses. Require application auth plus private-network ACLs, TLS, rate/request limits, no URL tokens, and no default persistent mobile cache.
- [ ] Implement and verify with synthetic records on explicitly authorized devices. Test desktop offline/sleep, mobile reconnect and revocation. Keep unavailable states honest; do not create an unapproved cloud replica to hide downtime.
- [ ] If replication is approved, freeze a versioned immutable export manifest: schema version, random device UUID, export UUID, revision/high-water mark, capture-time range, deletion generation, file sizes/hashes and authenticated sender metadata. Choose reviewed encryption/signature/key-exchange primitives from existing libraries; checksums alone do not authenticate a sender.
- [ ] Add failing tests for duplicate import, colliding local numeric IDs across devices, clock skew, partial download, altered manifest, unsupported version, path traversal, interrupted transaction and replay after deletion. Namespace identities by device/source ID, not timestamp alone.
- [ ] Transport only verified encrypted bundles using Syncthing [S4] or rclone [S3]; choose one initially. Syncthing propagates deletion and is not backup; it has no official iOS support. rclone crypt protects content/names but exposes size/time metadata and needs secured config. Do not sync a live DB/WAL/SHM, settings/secrets, active chunks, or a restic repository while being mutated.
- [ ] Stage all files and authenticate/validate the manifest before publication. Import transactionally through the existing coordinated writer using an idempotency journal; tombstones beat replayed data. Record replica acknowledgments and revocation lag; key revocation cannot erase a recipient's existing plaintext copy.
- [ ] Review rollback and key-recovery drills, then approve deployment separately. Exit: optional selected read/replication access with tested authorization, no two writers to one live database, and no claim of infinite storage/context.

## P6 — Optional team, identity and device controls architecture gate

### Task 13: Design a licensed, consented sharing service only if needed

**Blocker:** The checked-out source license permits personal noncommercial use but defines business/revenue-supporting and for-profit use broadly. Do not assume a small team, self-hosting or a Personal/Business subscription grants commercial source-build rights. Obtain applicable authorization before deployment. Vendor-hosted entitlement policy stays intact.

- [ ] Define the organization/operator, participant recording consent, approved recipients and jurisdictions, data classification, incident owner, retention obligations and support expectations. Community software does not create compliance certifications, an SLA, or free operational labor.
- [ ] Prefer selected reviewed exports over whole-history ingestion. Define tenant isolation and scopes for read, export, contribute and manage; role names owner/admin/contributor/viewer do not replace per-record checks. Admin should not automatically mean recording-reader unless explicitly designed.
- [ ] Evaluate Keycloak [S8] as the single identity provider: Apache-2.0, OIDC, Windows development startup documented, production database/TLS and service operations required. Do not run `start-dev` as production. Authentik is deferred, not assumed equivalent or license-audited.
- [ ] Specify exact APIs only after reviewing existing gateway/local adapters. Require short-lived audience-scoped credentials, authorization on every HTTP/MCP/export operation, MFA for privileged actions, audit minimization, enrollment approval/revocation, logout/token rotation, break-glass and IdP-outage policy.
- [ ] Write failing cross-tenant/role/export/IDOR and revoked-device tests before building the independently operated gateway. Test hostile uploaded manifests and recording text, replay, quotas, key rotation and operator restore. A valid OIDC identity must not imply access to every recording.
- [ ] Separate device inventory/revocation from real MDM. OS policy, remote wipe, EDR/compliance and commercial billing are external management/services, not features supplied by Keycloak or a mesh VPN. Scope any OS integration as a separate approved project.
- [ ] Review security, licensing and operations before rollout. Exit: a tested authorization and recovery system, not a claim of vendor Enterprise parity or certifications.

## Integration, release, rollback and stop criteria

### Task 14: Validate the selected scope and deliver an honest artifact

**Files:** Existing build workflow/helper tests and verifier from the source map; update only relevant project documentation when implementation is authorized. Personal workspace planning and machine details must not enter upstream PRs.

- [ ] Rerun complete configured frontend tests/typecheck/build/effects lint; focused affected crate suites plus broader workspace integration where appropriate. Test Tauri separately through the queue. Include generated binding checks if commands changed. Report unrelated baseline failures, unsupported platforms and blocked checks explicitly; never weaken tests.
- [ ] Run every applicable eval locally before any PR. For changed task prompts use `bun run test:automation-pipe-evals`; if daily-summary behavior is touched, also run `bun run test:daily-summary-prompt-evals`. Actual model-backed evals require separate synthetic-provider authorization and must not read recordings accidentally. Identify additional evals from the exact touched behavior at execution time.
- [ ] Compare performance to Task 1 using matched source/profile/fixture conditions. The vision's release CPU/RAM targets are aspirations, not evidence from a debug-dev build. Accept search changes only with correct results, finite cleanup, unchanged capture counts/fidelity, and no sustained growth in writer backlog. Set numeric regression budgets from measured baseline variability before benchmarking the candidate, not afterward.
- [ ] Verify the exact-SHA build status afresh if an artifact is needed. Prior cache-fix SHA `2b6d6718a45db9397e5476a848b71cf71f8044dd` and run `47341562058` are not proof of current success. Do not dispatch builds, push source or provision runners during planning. Later public-runner use still requires quota/cost review; never make a private repository public just to qualify.
- [ ] Verify downloaded artifacts in a new empty directory using the trusted checkout's `bun .github/scripts/verify-personal-artifact.ts <absolute-artifact-directory> <full-source-sha> <successful-run-id>`. Independently confirm run success and source identity. Do not execute validation scripts from inside an untrusted download.
- [ ] Distinguish unsigned `debug-dev` runtime directories from release-profile binaries and signed installers. Signing/packaging does not prove capture quality. Verify startup, local auth, recording durability, search, manual task errors and shutdown/restart on an authorized Windows machine; obtain recording consent for any nonsynthetic capture.
- [ ] Keep upstream publication human-only: no updater pointers, official tags/releases, publication approvals or admin publication endpoint. The documented personal private-release exception has separate privacy/exact-SHA/checksum conditions; it is not exercised or expanded by this plan.
- [ ] Review a reversible rollout: retain previous verified binary and immutable pre-migration backup; default new features off; rollback UI/dispatch without reverting privacy tombstones. Do not open a newer database with an older incompatible binary. Restore into a new path and reconcile deletion state before switching profiles; never overwrite the only live database.
- [ ] Stop/rollback the new feature for capture loss, corruption, unintended provider traffic, privacy leakage, auth bypass, unbounded queue growth or unrecoverable schema migration. Disable/defer background work, not durable capture. A blocked native test blocks claims about native readiness.

## Coverage, consistency and handoff review

- Pricing coverage: companion spec matrix includes capture, full history, MCP, task counts, model tiers, personal sync, Infinite Context/mobile, billing/seats/admins, shared recordings/API/MCP, storage, SSO/onboarding, MDM/device controls, retention, Studio discovery/review/export, support, AI credits and discounts. Each maps to P0–P6 or an explicit non-software external obligation; none is silently labeled free hosted entitlement.
- Shared interface checks: Task 3 validator consumes existing `ResolvedPreset`; Task 4 enforces it at dispatch with trusted build policy. Task 5 defines the exact outcome Task 6 consumes. Task 7 preserves DB result shape and existing snapshot ownership. Tasks 9–13 require their own concrete subdesign before introducing commands/schemas; proposed interfaces are not represented as implemented APIs.
- Safety tests: each Review Focus item has a named owning task. Source search defects are correctness findings, not a proven diagnosis of user-perceived lag. Thumbnail/privacy readiness, exact totals, capture fidelity and single-writer rules remain constraints.
- Reuse: unfinished health/snooze work, three installed templates, existing scheduler/SQLite, evidence catalog, Markdown export and backup/restore are integrated rather than recreated. No n8n/vector database/identity server is required for the local outcome.
- Research: alternatives and material Windows/license/free-tier caveats are cross-checked against primary pages [S1]–[S8] in the spec. Free software is distinguished from hosted free tiers and infrastructure/operator costs. No SAP pricing/capacity grant or new model capability was inferred from token availability.
- Verification limits: source inspection and public research support this proposal. No tests, native builds, runtime probes, provider inference, recording reads or deployment were performed for this planning deliverable. Earlier test/build claims remain historical; CodeGraph failed to connect, so dedicated source tools were used.

**Handoff:** Review the proposed design and selected phases before implementation. Recommend implementing the small P0–P3 tasks with independent review at each native/privacy boundary; treat P3b/P4 storage work and P5/P6 networking/team work as separately reviewed subprojects. No execution method or implementation approval is presumed.
