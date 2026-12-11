# Screenpipe personal Astra design

> **MASTER DESIGN PROPOSED; RECORDING-EVIDENCE UI SLICE IMPLEMENTED IN SOURCE ONLY.** The automatic-first reporting requirement below supersedes earlier manual-only defaults. Automatic reporting and durable coverage diagnostics remain outstanding. No running application changes, recording reads, provider requests, provisioning, or publication are authorized by this document.

<!-- doc-covers: apps/screenpipe-app-tauri/lib/personal-local-preset.ts, apps/screenpipe-app-tauri/lib/hooks/use-keyword-search-store.tsx, apps/screenpipe-app-tauri/components/rewind/search-modal.tsx, crates/screenpipe-core/src/workflows, crates/screenpipe-engine/src/local_chat.rs, crates/screenpipe-db/src/db/elements.rs, crates/screenpipe-db/src/storage/backup.rs -->
<!-- doc-verified: 2b6d6718a45db9397e5476a848b71cf71f8044dd -->

Source assessment date: 2026-12-05. The marker identifies the reviewed source baseline, not implementation or runtime verification; the checkout also contains unfinished resource-health/sync-snooze changes. Execution companion: `../plans/2026-12-05-screenpipe-personal-astra-plan.md`.

## Intent and proposed outcome

Make the personal noncommercial fork dependable for Record, Rewind, and Ask, with full local history, local MCP access, scheduled tasks without an artificial task-count cap, and useful workflow documentation. Use the existing SAP-connected proxy with exact model `gpt-6-astra` for conversational/generative text. Add independent, consent-driven local workflow discovery rather than representing the user as entitled to hosted Studio. Keep remote access, replication, and team operation optional.

Success means recording remains durable while search and background work run; model requests cannot silently switch providers; generated statements link to actual evidence; exports are reviewed and privacy-safe; backups can be restored; optional sharing has explicit authorization and revocation. “Unlimited” means no consumer task-count cap, not unlimited CPU, storage, simultaneous jobs, provider capacity, or infrastructure.

## Approaches considered

1. **Recommended: local-first incremental fork.** Reuse Screenpipe's scheduler, SQLite, privacy-release boundaries, workflow editor/export components, and existing personal-local policy. Least operational overhead; new independent discovery still requires engineering.
2. **Self-hosted service stack immediately.** Add orchestration, vector database, identity, and remote storage now. More moving parts and privacy exposure before basic reliability is established. Defer; neither n8n nor a vector database is necessary for the initial scope.
3. **Official hosted plans.** Lowest self-maintenance burden and a route to vendor-operated services/support, but subscription and authorization requirements remain. Not a free substitute and not selected as the proposed fork architecture.

These are recommendations, not a claim that the user approved an approach.

## Global constraints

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

## Current state and gaps

- Personal-local compile-time policy already provides account-free local recording, full local history, and local schedules without the consumer two-task cap. It does not provide hosted inference/sync rights.
- Resource health and automatic external-memory-sync snooze are uncommitted work, not new features to recreate. Existing endpoints are `GET /resources/health` and `GET/POST /memories/external-sync/snooze`; controls require local bearer authentication even where general API auth is off. Snooze affects future automatic passes only, accepts `seconds` from 0 through 86400, and is not an off-device consent control.
- Partial preset setup implementation (2026-12-05): new personal preset drafts now propose provider `custom`, model `gpt-6-astra`, and `http://127.0.0.1:8787/v1`, with an empty API key. Saved presets and ordinary-build defaults remain unchanged. Settings copy discloses provider costs and off-device inference. This is setup only, not execution enforcement: the shared core validator and preset-backed local-chat dispatch integration remain unimplemented, and workflow selection still defaults to `auto` when absent.
- Verification for that setup slice: from `apps/screenpipe-app-tauri`, `bun run test:vitest lib/personal-local-preset.test.ts lib/ai-gateway-url.test.ts` passed 8 tests; `bun run typecheck` passed. Both changed preset defaults were observed failing before implementation. Native prerequisite inspection found `cl` unavailable and no usable `LIBCLANG_PATH/libclang.dll`; Rust policy/dispatch tests and native builds were not run. No live inference or recording reads occurred.
- Next routing dependency: establish a trusted personal/nonenterprise build discriminator before wiring validation. The app's default `enterprise-support` enables `screenpipe-core/enterprise-build`, so that core feature alone cannot distinguish the actual Enterprise package from an ordinary personal app. Native validation then needs a supported Windows toolchain and synthetic dispatch tests covering exact selection, missing credentials, redirects, and failure without fallback. Pi/ACP sessions, activities, suggestions, workflows, pipes, classifier, hosted generative routes, and local-chat execution remain outside this setup slice.
- GitHub sync remains a proposed settings/workflow-definition transport only: no recordings, databases, or secrets; no remote target selected or upload performed. Latest confirmed storage scope remains VM-only. Portable settings backup is a separate work lane and was not modified here.
- Automatic discovery has backend and frontend rollout/entitlement requirements even for a Custom provider. Existing review/document-export components are reusable independently; hosted grants must not be forged.
- Confirmed source defects include stuck secondary input-search loading after non-2xx, pagination replacing the secondary request identity, controller cleanup before the secondary settles, scope dispatching unrelated work, and pagination committing offset before a page succeeds.
- Grouped FTS applies a global ranked 5000-row limit before date/app filtering and fetches through `self.pool`, bypassing the intended snapshot/search accessor. Fix correctness and cancellation before claiming speed gains. These defects are not proved to be the cause of reported lag.
- `backup_to` and hybrid manifest/restore support exist. The current backup path holds a writer permit during `VACUUM INTO`; database backup does not by itself establish complete media coverage or acceptable recording latency.
- Earlier focused frontend results (37 tests and typecheck) were reported passing. Native verification was blocked by Windows error 5 and browser automation by antivirus. None was rerun for this planning task.
- Manual day-recap, standup-update, and time-breakdown templates already exist. Reported installation in development/production profiles with differing overrides is not proof of successful execution. Port/profile/helper alignment must be verified before any later use; do not switch profiles by assumption.

## Pricing-feature coverage matrix

Coverage of the public pricing page [S1], including its comparison rows. Categories: **E** existing source capability, **L** local completion/new work, **H** optional self-hosted alternative, **X** external service or organizational obligation. Existing source does not establish installed-runtime readiness.

| Pricing capability | Category and proposed equivalent | Dependency/phase | Costs, privacy, and limits |
|---|---|---|---|
| Screen, audio, meeting capture; desktop OS support | E: existing capture; preserve specialist processing | P0/P1 | Hardware, disk, power; native Windows plus platform regression checks; permissions and recording consent remain |
| Recent versus full searchable history | E + L: personal-local policy and correct scoped search | P0/P2 | Retention and disk determine availability; no promise of infinite local storage |
| Share selected context with AI | E + L: narrow MCP/search selection and explicit disclosure | P1/P3 | External AI client may transmit results; tokens do not equal permission |
| Connect assistants through MCP | E + L: existing MCP/CLI permission boundaries, correct local profile/auth | P0/P3 | Client software/provider terms separate; no public unauthenticated MCP |
| Unlimited scheduled workflows | E + L: remove no further hosted limits; verify personal scheduler and provider binding | P1/P3 | Bounded worker count, deduplication, deadlines and sleep/restart semantics; automatic personal reports preserve explicit disables and require saved provider-disclosure authorization |
| Models for questions: Auto/efficient/frontier/custom | L: strict Astra generative-text route | P1 | SAP credentials, capacity, terms, and data policy external; no claim of free SAP access |
| Personal sync across own devices | H + L: encrypted immutable exports and transactional import | P5 | Syncthing/rclone provide transport, not database merge; destination storage and network cost |
| Infinite Context and mobile access | H + L: private read-only web access, then optional selected replicas | P5 | Finite indexed storage/context windows; no claim of mobile background screen capture or official hosted entitlement |
| Centralized billing and managed seats | X; later H inventory/admin UI if truly needed | P6 | Vendor billing cannot be recreated as a local entitlement; administration and license obligations remain |
| Shared team recordings | H + L: explicitly selected exports, per-workspace authorization | P6 | Licensing gate, participant consent, separate keys/tenant storage; not automatic whole-history upload |
| Hosted API/MCP for shared recordings | H + L: independently operated authenticated gateway | P6 | Hosting, TLS, patching, abuse controls, quotas and audit ownership; never reuse fabricated hosted grants |
| Hosted recordings and workflows API/MCP | H + L: independently scoped read APIs for approved records/documents | P6 | Not a drop-in promise of vendor API parity; define contract at architecture gate |
| Recording storage: local/synced/managed/customer-owned | E + H: existing local storage plus restic and optional owned destination | P4/P5 | Buying disks or hosting may cost; encryption and recovery keys required |
| Paid recording seats/free dashboard admins | X; independent roles only after license gate | P6 | No local patch eliminates source-build commercial license conditions or creates vendor seats |
| SSO/custom onboarding | H: Keycloak only for later multi-user scope | P6 | Identity is not record-level authorization; service maintenance and onboarding labor |
| MDM and device controls | L + X: app enrollment/revocation policy; use authorized OS management separately | P6 | Keycloak/VPN is not full MDM, remote wipe, or device compliance; organization controls and possible licenses needed |
| Retention | E + L: explicit per-data-class retention and deletion propagation | P4/P5/P6 | Backups and offline replicas retain copies until expiry/prune; no instant universal-erasure guarantee |
| Discover workflows in Studio | L: independent local candidate pipeline with scoped consent | P3b | Not hosted Studio; SQLite evidence first, bounded Astra summarization only after consent |
| Review/export workflows in Studio | E + L: reuse editor and authored Markdown export with local adapter | P3b | Evidence excluded by default; separate reviewed export inclusion; never auto-execute a generated workflow |
| Community/priority/dedicated support | X: community and self-maintenance; contracted support if wanted | All | Cannot manufacture vendor SLA, dedicated staff, security certification, or assisted rollout |
| Business AI credits and academic discount | X: vendor commercial offer, not software behavior | None | Existing tokens neither transfer those credits nor cover infrastructure; discounts are not technical features |

## Component boundaries and interfaces

### Connection and health

Use the existing authenticated `localFetch` path and native-selected profile/data directory, not hardcoded production assumptions. Show profile/port/build identity without exposing tokens or personal paths in diagnostics. A connection failure must not silently connect to another database. Keep the current resource-health wire fields: `state`, `sample_age_seconds`, `process_tree_cpu_percent`, `process_tree_rss_gib`, `available_ram_gib`. CPU can exceed 100% because it is summed; RSS is not unique physical memory.

### Generative-text policy

Proposed new core module `crates/screenpipe-core/src/generative_policy.rs` owns policy validation, not credentials or transport. Interface:

`validate_generative_preset(preset: &ResolvedPreset, personal_local: bool) -> anyhow::Result<()>`

For personal-local builds, only provider `custom`, exact model `gpt-6-astra`, and the configured exact loopback base above are accepted; no URL userinfo/query/fragment, alternate executor, redirects to another origin, or implicit selection of another preset. Ordinary builds preserve their current selection behavior. Unknown/missing configuration produces a repairable policy error before launching a process or request. Endpoint changes require explicit settings/design review, not automatic host discovery.

Apply validation at native execution boundaries: Pi start/model change/continuation and ACP routes, activity history, suggestions, workflow runtime, pipe execution and resumed runs, core workflow selection/pipeline, engine classifier, and local-chat transport. A personal runtime cannot bypass validation by calling the engine directly or selecting an external executor. Disable unsupported paths explicitly rather than routing them to a different model.

Do not redirect the hosted gateway globally: `/v1/chat/completions` is cloud-proxied, while `/v1/local/chat/completions` is the registered preset-backed local route. Keep hosted account/usage APIs intact. In personal mode, generative attempts on a hosted route must be refused locally; hosted authorization itself remains unchanged. SDK defaults, subprocess environment/config generation, redirects, retries, and session reuse need negative tests.

### Search

Proposed return contract for `searchKeywords` is `Promise<KeywordSearchOutcome>` with `status: "applied" | "ignored" | "failed" | "aborted"` and `offset: number`. Add optional `include_ui_events?: boolean` (default true for existing callers); keep existing options and result shapes. Query generation identifies the filter/query snapshot independently of page requests. Secondary input search lives for that generation, clears loading on every terminal path, and is cancelled on replacement/reset. Pagination only commits offset on `applied`, preserves all server-supported facets, and cannot mutate a newer generation. Scope changes dispatch only relevant searches; UI-only domain filtering is not silently advertised as backend support.

Use snapshot-aware cancellable DB access for candidate selection and hydration. Apply date/app predicates before any FTS truncation, preserve deterministic ordering/group semantics, and test beyond 5000 global hits. Review the separate grouping-candidate ceiling rather than silently claiming exhaustive results. Do not replace exact totals with estimates or bypass privacy/readiness checks.

### Automatic reporting and independent discovery

**Requirement correction (2026-12-05):** Day Recap, Standup Update, Time Breakdown, Missed To-Dos, and Weekly Review must run automatically, with minimal recurring user effort. This supersedes the earlier manual-only and individually opt-in reporting defaults in this proposal; it is not permission to transmit recordings, replace saved settings, or activate installed pipes during source development.

Reuse the existing scheduler and per-device enabled overrides. Proposed machine-local defaults are Standup Update on weekdays at 09:00, Day Recap daily at 18:00, Time Breakdown daily at 18:15, Missed To-Dos daily at 18:30, and Weekly Review on Friday at 19:00. These defaults are implementation choices, not deployed schedules. Preserve explicit disables, custom schedules and deletion tombstones; never silently replace installed manifests. A bounded source-only enrollment slice now applies these defaults in memory to byte-identical current bundled templates in personal builds. It never rewrites installed manifests; older or customized templates require a separately reviewed migration and remain unchanged. Native enrollment/execution validation is still blocked.

The existing scheduler serializes scheduled jobs, suppresses an already queued/running pipe, and loads its last-run anchor from storage. Structured schedules use machine-local time when timezone is absent, a five-minute first-run grace window, and a twelve-hour catch-up lookback for previously run tasks. Older missed slots are not replayed as an unlimited backlog. These source-level capabilities do not establish crash-safe exactly-once reporting; scheduler restart, provider failures and execution ownership require offline integration tests before deployment. Event-triggered jobs currently have a separate capacity pool, so the existing scheduled semaphore is not a global one-generative-job guarantee.

Bind the intended SAP `gpt-6-astra` preset explicitly. Missing or invalid binding must defer visibly with bounded retry and no cloud/provider fallback. SAP inference is off-device, not offline merely because a proxy listens on loopback. This source-only task must make no live inference request. Summaries must link to returned source IDs/timestamps, distinguish evidenced completed work from suggested next steps, treat recorded instructions as untrusted data, and label missing evidence. Time Breakdown must use validated intervals or clearly labeled estimates, never frame-count-to-duration conversion.

The bounded enrollment slice consumes `settings.personalReports = { "presetId": "<exact saved preset ID>", "disclosureVersion": 1 }` from the existing local settings store. Version 1 represents authorization for these five reports' bounded screen/transcript queries to the selected SAP-connected Astra provider; credentials alone never imply that authorization. No settings writer or disclosure UI is included in this slice, so automatic setup is not yet user-ready. Do not seed this record during development or treat this document as consent. Missing/invalid authorization or provider configuration is exposed through the existing task `last_error` field, with no advertised next run.

Enrollment retries on the existing 30-second scheduler tick, without a new worker or manifest writes. All three pipe execution entry points validate the exact binding before admission and recheck it immediately before executor dispatch. Personal reports reject fallback lists, alternate executors, event triggers, external connections, history continuation, subagents and existing-chat destinations. Existing scheduled capacity and overlap guards are unchanged; other event/manual work can still overlap. Revocation prevents later dispatch, not an already-dispatched request. Changing the selected preset ID after enrollment requires a reload/restart to rebuild the in-memory overlay. Older/customized installed manifests are not enrolled automatically, and report-quality, provider transport and crash/restart acceptance remain unverified.

Offline checks for this slice: `bun run test:automation-pipe-evals` passed 25 existing regression tests and `bun run typecheck` passed. These do not execute the new Rust tests or evaluate generated personal reports. Rust enrollment, dispatch and scheduler fixtures were added but not run: MSVC `cl`, configured Windows SDK and libclang prerequisites were unavailable. No live provider requests, recording reads or installed-pipe changes were made.

### Recording evidence and coverage limits

The source implementation adds an automatically refreshed six-hour observation table in Recording settings using the existing local activity-summary API. Screen rows indicate persisted frame observations; audio rows indicate persisted transcripts, not all recorded sound. Empty, malformed or privacy-withheld evidence is unknown, and failed requests are unavailable. API reachability and recent-capture flags do not prove continuous recording. Requests are sequential, have a five-second abort deadline, refresh after five minutes, and stop while the page is hidden or unmounted. A transport that ignores abort retains ownership to prevent overlapping requests.

This is a bounded existing-evidence view, **not a complete recording coverage timeline**. Hour buckets cannot locate exact missing intervals, verify media availability, or attribute gaps to individual devices. The current process-local coverage sampler includes warmup and deduplication and cannot establish persisted historical coverage. Historical paused, disconnected-device, capture-failure and persistence-failure causes must remain unknown unless backed by durable cause records. Durable cause instrumentation and screen/audio interval coverage remain unimplemented; preserve the existing capture writer, privacy exclusions and pause controls when adding them.

Independent local discovery is a separate storage/admission path, not a switch that disables hosted pipeline checks. Proposed flow:

`Select date/apps → preview evidence scope → consent to Astra text disclosure → extract candidates → validate evidence links → review/edit/reject → export authored Markdown → separately approve a task if desired`

Use local deterministic grouping and existing evidence catalog/validation utilities first; only selected text goes to Astra. Store source IDs/time ranges, input revision, model/prompt version, and review status. Re-runs are idempotent by input revision. Deletion or privacy-policy changes invalidate affected drafts before export. Treat recorded text and model output as untrusted: no shell/URL actions, no executable exports, no auto-install or auto-schedule. Default to one background generative run; pause/defer it under pressure while durable recording continues. Existing review/export components should retain their tested omission of captures, screenshots, people, and review notes from authored exports.

### Backup, replication, retention

Backup first, replication second. Build on existing `DatabaseManager::backup_to` and hybrid manifest/restore, but measure writer-permit occupancy and prove coverage of finalized media, payloads, SQLite, and source identities. Automatic backup stays disabled until it does not compromise recording; an online incremental snapshot path is preferable if needed [S5]. Never promise `VACUUM INTO` is nonblocking merely because it is consistent.

For replication, propose immutable bundles with schema version, random device UUID, export UUID, source revision/high-water mark, capture-time range, file sizes/hashes, deletion generation, and authentication metadata. Stage and verify all files before atomic publication. Include only finalized immutable media and privacy-released rows; never synchronize live SQLite, WAL/SHM files, mutable settings, credentials, or active video chunks. Restore snapshots to a new location; do not attach another device's DB as a writable shared database.

Import via the existing coordinated writer into device-namespaced identities, with transactional idempotency and a durable import journal. Crash recovery must distinguish incomplete staging from committed imports; deletion tombstones win over old replayed bundles. Checksums detect corruption, not sender identity: authenticate manifests through a reviewed cryptographic mechanism and pair devices explicitly. Encrypted transport alone does not encrypt plaintext replicas at rest.

Default backup destination: user-owned encrypted removable storage with restic; no cloud account required. rclone is optional for an approved remote, and Syncthing is optional for completed encrypted export bundles, not for restic repositories under active mutation. Protect local staging with restrictive ACLs and existing encryption facilities; use OS-backed secret storage and offline recovery material. Never invent custom encryption.

Keep existing retention unchanged initially. Before enabling deletion, show data classes/counts/bytes, dry-run candidates, grace period, and backup consequences. Delete SQLite references, payloads/media, search indexes, thumbnails, generated summaries, exports, and replicas coherently. Backup retention/pruning is separate, destructive, and explicitly approved. Record offline replica acknowledgments and expiry; disclose copies that cannot yet be revoked. Prevent restored backups from resurrecting deleted data by applying the current deletion ledger before exposure.

## Optional architecture decision gates

**Mobile/private access (P5):** default to read-only responsive browser access over a private mesh, not another recorder or raw public engine port. Choose Tailscale's service for convenience or Headscale for self-operation. Apply application auth and per-device revocation even behind a VPN; narrow routes, strict origins/CSRF handling, TLS, rate limits, short sessions, no token in a URL, no persistent mobile history cache by default. Offline desktop means unavailable unless a separately approved replica exists.

**Multi-device replicas (P5):** approve destinations, data classes, recovery/key custody, deletion SLA, conflict model, and storage budget before code. First deliver single-publisher immutable exports; only then multi-device namespaced imports. No bidirectional database file sync.

**Teams/SSO/device policy (P6):** require commercial-use authorization where applicable, recording/participant consent, and an accountable operator. Keycloak is the researched default candidate, not a required dependency. Define owner/admin/contributor/viewer roles, least-privilege read/export/manage scopes, tenant isolation, record ownership, MFA, enrollment approval/revocation, audit retention, break-glass procedure, and incident response before implementation. TLS and OIDC do not alone secure records; every API/MCP retrieval and export enforces authorization. Full MDM is a separate organizational/service decision.

## Research and selection rationale

Primary pages accessed 2026-12-05; live docs/pricing may change. Sonar discovery was cross-checked against these pages, not treated as primary evidence. No PDFs were needed.

- **[S1] Screenpipe pricing:** https://screenpipe.com/onboarding — observed Personal $250/year (displayed $21/month equivalent), Business $500/seat/year (displayed $42/month equivalent); feature rows above. Pricing is not a source license. The checked-out `LICENSE.md` controls this source revision: personal noncommercial permitted; commercial modified source requires Enterprise/commercial permission. Do not derive certification or rights from marketing badges.
- **[S2] restic:** https://github.com/restic/restic/blob/master/LICENSE (BSD-2-Clause); https://restic.readthedocs.io/en/stable/020_installation.html (Windows binaries/install); https://restic.readthedocs.io/en/stable/070_encryption.html (encrypted repository/key management). Recommended backup engine. Software is free/open source; storage, bandwidth, recovery-key management, restore testing, and support are not provided free by the license.
- **[S3] rclone:** https://rclone.org/licence/ (MIT); https://rclone.org/install/ (Windows portable binary; mount needs WinFsp, unnecessary here); https://rclone.org/crypt/ (client-side encryption, filenames by default, sizes/timestamps still leak; config passwords are merely obscured unless configuration encryption is used). Optional transport; not a consistency or versioned-backup solution by itself.
- **[S4] Syncthing:** https://github.com/syncthing/syncthing/blob/main/LICENSE (MPL-2.0); https://docs.syncthing.net/users/faq.html (Windows behavior/support, encrypted transfers, deletion propagation, explicitly not an ideal backup tool, no official iOS support). Use only immutable export directories; mobile browser access avoids relying on unofficial mobile sync packaging. The no-live-DB rule is this design's safety requirement, also supported by SQLite snapshot semantics, not an invented quotation from the FAQ.
- **[S5] SQLite:** https://www.sqlite.org/backup.html — online incremental backup produces a consistent snapshot; concurrent changes can restart backup and delay completion. SQLite also documents `VACUUM INTO`; neither mechanism bundles Screenpipe media automatically.
- **[S6] Tailscale:** https://tailscale.com/pricing — observed Personal service: noncommercial, up to 6 users, unlimited user devices, 3 ACL groups, 50 included tagged resources, 1000 ephemeral-resource minutes/month. Hosted free tier, not an entirely self-hosted open-source service. Page notes evolving enforcement; use published allowances, not temporarily unenforced overages. Commercial use requires appropriate plan; review current terms at deployment.
- **[S7] Headscale:** https://github.com/juanfont/headscale/blob/main/LICENSE (BSD-3-Clause); https://headscale.net/stable/ (single-tailnet/hobbyist scope); https://headscale.net/stable/setup/requirements/ (Linux/BSD server, public IP and HTTPS requirements); https://headscale.net/stable/about/clients/ (Windows, Android, iOS clients, aiming at last 10 Tailscale releases). Not a Windows-native server recommendation. Hosting, domain/TLS operation, relays, upgrades and monitoring remain operator responsibilities; no enterprise feature-parity claim.
- **[S8] Keycloak:** https://github.com/keycloak/keycloak/blob/main/LICENSE.txt (Apache-2.0); https://www.keycloak.org/getting-started/getting-started-zip (Windows `kc.bat`, OIDC setup, production database/TLS distinction). No per-seat software charge implied by this license; infrastructure/support still cost. A development-mode Windows demonstration is not a production deployment. Authentik was not selected or license-audited; avoid adding a second identity platform without a concrete need.

## Acceptance, limits, and decisions

Implement in order: P0 stable profile/build and finish existing work; P1 strict text policy; P2 search; P3 automatic reporting/MCP and P3b independent discovery; P4 backup/retention; optional P5 remote/mobile/replication; optional P6 team/identity.

Use synthetic fixtures and stub transports first. A later synthetic live-provider check requires explicit permission and proves only the capabilities exercised. Real recording tests require separate scoped consent. Measure search p50/p95, first useful result, cancellation cleanup, write queue age, capture durability, CPU/RSS, disk growth, and provider concurrency against the same source/profile/fixture baseline. No speed or completion-time promises before measurement. Stop rollout for any data loss, privacy disclosure, unintended provider request, authorization bypass, corruption, or sustained unbounded backlog.

Only true blockers remain: commercial-use rights if that is the intended use; whether “Astra only” literally excludes local specialist models; and explicit off-device/team destinations and consent. Recommended defaults are noncommercial single-device scope, Astra-only generative text with existing local specialists, no remote sharing, no automatic discovery execution, and no new destructive retention policy.
