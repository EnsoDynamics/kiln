# Technical Design: Kiln Fast Track

**PRD:** [Kiln Fast Track](kiln-fast-track-prd.md) · **Assumptions:** [Kiln Fast Track assumptions](kiln-fast-track-assumptions.md) · **Mockups:** [Kiln Fast Track mockups](mockups/kiln-fast-track.html)

## Overview

Kiln gains support for running any PRD on the Enso Method's **Full** or **Fast** track. Five decisions carry the design:

- **The PRD's `**Track:**` line is the repository source of truth.** Kiln parses the PRD's header line directly from Git or the worktree at enrollment, after every requirements session, and during home scans. Kiln never writes a Kiln-only file into a repository and never invents recommendation reasons when the PRD omits them.
- **Fast's route is learned from the installed method, not hardcoded.** The existing requirements-plan read extends its `kiln-plan` contract so one cached read per installed method returns both Full's sequence and how Fast runs, replaces, or skips each stage — or reports that the installed method defines no Fast track.
- **Requirements sessions follow the person's track choice through their prompt.** Each stage and feedback prompt tells the session the active track and whether Fast is held against a Full recommendation, so the method's own skills write and follow the PRD's Track line.
- **Per-track audit limits and Fast defaults stay separate from Full's.** Each PRD remembers its edited Full and Fast audit loop limits independently while keeping `settings.auditLoops` as the active track's limits for every existing audit consumer; `settings-defaults.json` adds a separate Fast audit-loop block without altering Full's defaults.
- **Fast builds use the existing build, review, and audit engine.** On Fast, Kiln skips early review, auto-starts the build when Final stakeholder review is set to Carry on without me, allows a Fast PRD with no technical design to pass start and plan checks, omits refinement confirmation on Fast, and evaluates hand-run Fast audits on the home screen against the PRD's Track line.

No new service, database, dependency, or Enso Method skill change is introduced.

## Existing Code

**Posture: Preserve.** Kiln is released; existing Full runs and records saved before this change continue on Full without change.

- **Reused:** the requirements plan read, lock, billing checks, and cache (`requirements-plan.json`); the requirements stage driver, review stop machinery, feedback queue, and session prompt templates; the Settings tab rows and `settings-defaults.json` lock/transactions; the Models tab and over-rows tracking; the start card, page header, and Plan tab; the audit loop ledger, audit routing, and home audit evaluation; the home screen's hand-run stage evaluator, hand-run audit evaluator, and progress track; the durable control journal (`kiln status`, `kiln settings`, `kiln start-build`, `kiln feedback`) and controller feature negotiation.
- **Kept, and not visible from the code alone:**
  - A Full PRD with phase documents still requires a technical design file during start checks, linked-document reads, immutable Git plan reads, and development-delivery digests; only a PRD whose `**Track:**` line puts it on Fast may omit a technical design.
  - A PRD built whole in one session (no phase documents) still runs neither audit on either track, and Kiln still builds only from phase documents (refusing auto-start when requirements finish without phase documents).
  - Pre-existing started records without a stored track read as Full and keep their existing audit limits and behavior.
- **Design to Build scope:** the mocked parts apply only on the screens the PRD's Design to Build section names (the start page and the run page, including their Settings, Plan, Models, and Review tabs). Shared components on unnamed screens keep their existing look (§Design Decisions): the page header on the session page and missing-folder page does not add the Track item, and the Models table on the global Model Defaults page and the missing-folder setup panel keeps **Refining the design** unchanged.

## Architecture

### Workload Type and Starting Point

The existing local Node/TypeScript application: the engine, its loopback HTTP server, the Svelte browser view, the home scanner, and the `kiln` command line. All patterns follow this repository's engineering standards (UTC ISO 8601 timestamps, externalized prompt templates under `prompts/`, no silent fallbacks).

### Storage

All persisted state stays under Kiln's private state root outside every repository:

- Per-PRD track state, latest Track-line reading, remembered per-track audit limits, and active offer/move notices live in the PRD record (`schemaVersion` 39).
- Computer-wide Fast audit-loop defaults live in `settings-defaults.json` (`schemaVersion` 2), beside Full's defaults.
- Learned Fast-track stage mappings and Fast support status live inside `bindings` (`version: 3`) in `requirements-plan.json` under the installed method's fingerprint.

### Dependencies

Git, the installed Enso Method skills, and the existing agent adapters (Claude Code, Codex, Cursor, Antigravity). No new external packages or services.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Single source of truth for a PRD's Track line | Parse `**Track:**` directly from the PRD file in Git or the worktree at enrollment, after every requirements/feedback session, and on every home scan — never from a new `kiln-report` field | Satisfies AC-METHOD-01, AC-LIVE-02, and Principle 1/3: Kiln honors the PRD file the method writes, works identically when stages run by hand or in Kiln, and avoids report/file drift |
| Representing Fast in `requirements-plan.json` | Extend the `kiln-plan` block (`evidence: 3`) so `PlanBindings` (`version: 3`) carries `tracks` — either `{ fastSupported: true, fast }` mapping each Full stage index to `run`, `replace`, or `skip` (plus optional `tag`, `optional`, and Fast evidence overrides), or `{ fastSupported: false }` when the installed method defines no Fast track | Satisfies AC-METHOD-02, AC-METHOD-04, AC-PLAN-01, and AC-HOME-01 from one cached read per method fingerprint and keeps `bindingsSettled()` as the single freshness predicate for both the requirements engine and home scanner without hardcoding skill names |
| Active vs remembered audit loop limits | Keep `settings.auditLoops` as the active track's limits and add `settings.auditLoopsByTrack` holding each track's edited limits for that PRD | Every existing audit consumer (limit enforcement, audit routing, home audit status, and `kiln status`) keeps reading `settings.auditLoops` unchanged while switching tracks preserves each track's edits (AC-FAST-03, AC-TRACK-03) |
| Optional technical design on Fast | Gate the `technical-design.md` requirement on whether the governing PRD's Track line puts it on Fast; allow absence on Fast across start checks, linked-document reads, immutable Git plan reads, development-delivery digests, and finished-documents snapshots | Fast explicitly allows skipping technical design when a PRD does not need one (AC-FAST-01), while existing Full-track checks and tests remain preserved |
| Fast auto-start when a build start hold blocks | On Fast with Final stakeholder review set to Carry on without me, invoke the existing build-start check path directly at `requirements_finished` without generating a stakeholder review package; if any start hold blocks starting, pause in `final_review` with `finalReviewSkipped: true` so the start card shows the holds and Start the build without a review tab, stale-review check, browser review open, or refinement checkbox | Honors AC-FAST-01, AC-FAST-02, and AC-CARD-04 without spending a session on a skipped stakeholder review package and without duplicating build-start checks |
| Excluding `refining_design` from Fast model readiness | Whenever a PRD is on Fast and design refinement has not run and is not currently running (`!designBefore(record)` and no completed or running `refining_design` stage), mark `refining_design` as `Not on Fast` on the Models tab and exclude it from model-change counts; always exclude `refining_design` from `plannedActivityKeys()` while on Fast (route and billing start holds) | A Fast run does not schedule design refinement (AC-PLAN-02); keeping a completed or running row truthful preserves history after a Full → Fast switch, while excluding it from `plannedActivityKeys()` prevents a missing agent or billing hold on that row alone from blocking a Fast run |
| Unified browser and CLI track mutations | Route post-start track switches, Fast final-review changes, and mid-run banner actions through the existing durable control journal (`settings` action), and apply pre-start track and final-review changes directly through the same engine validation path | Enforces identical refusals, status-token checks, and audit-limit swapping in both browser and terminal while matching Kiln's existing pre-start vs in-run settings lifecycle (AC-CLI-02) |
| Scope of Track header item and Fast Models row on shared components | Show the **Track** header item only on the finished-documents start page and the main run page (suppressing it on `SessionPage` via a prop on `RunHeader` and leaving `FolderMissing`'s `FeatureHeader` unchanged), and show **Not on Fast** on `ModelsTab` only on the active PRD's start/run pages (suppressing it when `framed={false}` in `FolderSetupPanel`, while global `ModelDefaults` has no active PRD per `AC-MODELS-06`) | Keeps secondary screens outside the PRD's Design to Build list unchanged under the Preserve posture (AC-CARD-03, AC-PLAN-02) without affecting global defaults. Beat inheriting `RunHeader` and `ModelsTab` unchanged onto `SessionPage` and `FolderSetupPanel` (per `AC-SAME-02`/`AC-KEEP-01`), because those secondary screens sit outside Design to Build and keeping them unchanged avoids unrequested UI drift |

## Reading the PRD's Track Line (AC-METHOD-01)

A shared pure parser reads the PRD header (lines before the first `## ` heading, outside fenced code blocks) for a line beginning with `**Track:**`.

Parsed shape (`PrdTrackLine`):

```
PrdTrackLine:
  present: boolean                 // true when a **Track:** header line exists
  track: "full" | "fast"           // "fast" only when text after **Track:** starts with the word Fast; otherwise "full"
  recommended?: "full" | "fast"    // from parenthetical:
                                   //   Full (Fast recommended) -> "fast"
                                   //   Full (recommended)      -> "full"
                                   //   Fast (recommended)      -> "fast"
                                   //   Fast (Full recommended) -> "full"
  reasons?: string                 // prose after the track-declaration sentence, trimmed; absent if empty
  extraAudits?:
    deliveryLimit?: number         // positive integer from ", with up to N delivery audit(s)" / "N delivery audit(s)"
    testAudit?: true               // present when the clause adds a test audit ("and a test audit" or count)
    testLimit?: number             // positive integer when the clause names a specific test audit count
```

Parsing rules:

- Missing, blank, or unrecognized lines yield `{ present: false, track: "full" }` (never Fast, no recommendation, no reasons).
- `reasons` carries only the PRD's own text after the track declaration sentence (the first sentence-ending period after the track/parenthetical/extra-audits clause). Kiln never substitutes generic text when `reasons` is absent.
- When `track === "fast"` and `recommended === "full"`, the PRD arrived on Fast against a Full recommendation (`AC-LIVE-03`).

## Learning Both Tracks From the Installed Method (AC-METHOD-02, AC-METHOD-04)

Extend the requirements plan read (`prompts/requirements-plan.txt`) and `PlanBindings` in `requirements-plan.json`:

- Bump `BINDINGS_VERSION` from `2` to `3` (`evidence: 3` in the `kiln-plan` block) and store `tracks` inside `PlanBindings`. Add optional `version?: number` to `PlanFailure`, set to `BINDINGS_VERSION` (`3`) whenever Kiln records `plan.bindingsFailure` (both in `planEntry()` when a fresh read returns valid `stages` without v3 bindings and on any upgrade-in-place failure; whole-plan entries in `file.failures` omit `version`). Define `bindingsSettled(plan)` in `src/requirements/plan.ts` as `plan.bindings?.version === BINDINGS_VERSION || plan.bindingsFailure?.version === BINDINGS_VERSION`: any cached plan from an earlier Kiln (`bindings` absent or `version < 3`, including one carrying a prior-version or unversioned `bindingsFailure`) is unsettled and triggers one automatic v3 upgrade attempt under `takePlanLock` and billing checks without looping on a genuine v3 `bindingsFailure`.
- The `kiln-plan` block adds a required `fast` property under `evidence: 3`:
  - `fast: null` when the installed Enso Method defines no Fast track. Kiln stores `bindings.tracks = { fastSupported: false }` so scans and opens do not re-read the method.
  - Otherwise, `fast` is stored as `bindings.tracks = { fastSupported: true, fast }`:

```
FastTrackPlan:
  stages: FastStageMapping[]       // exact same length and index order as RequirementsPlan.stages
  skipsEarlyReview: boolean
  skipsFinalReviewByDefault: boolean
  routes?: PlanRoute[]             // Fast-specific routing rules (e.g. pending feedback without Full-only staleness routes)

FastStageMapping (discriminated by action):
  - { action: "run", optional?: boolean, tag?: string, done?: Observation[], underway?: Observation[], fact?: string }
  - { action: "replace", skill: string, title: string, reaches: MilestoneName[], optional?: boolean, tag?: string, done?: Observation[], underway?: Observation[], fact?: string }
  - { action: "skip" }
```

Validation rules on decode (`readBindings` in `src/requirements/plan.ts`, `evidence: 3`):

- `fast` is required under `evidence: 3`: `null` decodes to `{ fastSupported: false }`; any non-object value fails bindings decode.
- `fast` allows only `stages`, `skipsEarlyReview` (`boolean`), `skipsFinalReviewByDefault` (`boolean`), and optional `routes`.
- `fast.stages` must have `fast.stages.length === stages.length` and at least one entry with `action !== "skip"`. Every entry must be an object with `action` in `"run" | "replace" | "skip"`:
  - `"skip"`: allows only `action` (no `skill`, `optional`, `tag`, `done`, `underway`, or `fact`).
  - `"run"`: allows only `action`, optional `optional` (`boolean`), `tag` (`phrase`), `done`/`underway` (nonempty `Observation[]` via `readObservations`), and `fact` (`phrase`).
  - `"replace"`: requires nonempty `skill`, nonempty `title`, and `reaches` (`MilestoneName[]`, every entry in `MILESTONES`), plus optional `optional`, `tag`, `done`, `underway`, and `fact` validated as above.
- `fast.routes`, when present, must be an array of `{ when, target }` entries validated by `readObservations` (the existing observation grammar and safe-pattern checks): every `{ skill, title }` target must have nonempty strings, and every `{ stage: i }` target must be an integer `0 <= i < stages.length` in Full's 0-based index space with `fast.stages[i].action !== "skip"`.
- Any decode failure returns `bindingsProblem` (recorded as `bindingsFailure`) while keeping Full's `stages` and `reviewSkill` intact.

Shared upgrade-in-place persistence (`src/requirements/plan.ts`):

- Both `src/home/home-plan.ts` and `src/engine/engine.ts` (`readPlanOn`) delegate saving a completed plan read to one shared helper under `updatePlanFile`. When a cached `RequirementsPlan` already exists for `(agentId, fingerprint)`:
  - On `result.ok` with matching `stages` (same length and skill sequence) and valid v3 `bindings`: attach `bindings` in place, delete `bindingsFailure`, and update `readAt`, `usedAt`, and `ranOn` while preserving cached `stages` rows/titles and any active PRD cursor.
  - On `result.ok` with divergent `stages` or missing/malformed v3 `bindings`, or on a launched read failure (`!result.ok && !result.stopped && !result.refused`): record `plan.bindingsFailure = { reason, at, ranOn, version: BINDINGS_VERSION }` on the cached plan entry (never writing to `file.failures`), preserving `stages` and any prior v2 `bindings` so Full runs and Full hand-run home evidence remain usable.
  - Only when no cached plan exists for `(agentId, fingerprint)` does a completed read write a new `planEntry()` (and clear `file.failures`) or record a whole-plan failure in `file.failures`. Pre-work refusals, stopped reads, and unlaunchable/unapproved routes save nothing.

Engine settlement, concurrent reads, and **Read again**:

- `src/engine/engine.ts` updates `planSettled`, `planAnswered`, and `planLanded` to check `bindingsSettled(plan)` using `landed = plan.bindings?.version === BINDINGS_VERSION ? plan.readAt : plan.bindingsFailure!.at`. When a cached plan for the current fingerprint is unsettled (`!force`), `planSettled` adopts its `stages` immediately so Full rows stay visible, follows an active `file.reading` lock holder if another Kiln or Home is already upgrading it (`followOtherRead` waits until `planAnswered` sees settled v3 bindings or failure), and otherwise runs one upgrade read. Post-lock re-checks (`savedAnswer` in `home-plan.ts`, `planAnswered` in `engine.ts`) prevent duplicate sessions when Home and Engine race. Because `adoptPlan()` returns early when `state.planFingerprint === method.fingerprint`, track reconciliation runs on plan-file updates even when the fingerprint is unchanged.
- **Read again** clears and retries a v3 `bindingsFailure` on both surfaces: Home (`POST /api/requirements-plan/read`) deletes `one.bindingsFailure` on entries where `one.bindings?.version !== BINDINGS_VERSION` alongside `file.failures`; Engine (`readPlanAgain` → `refreshRequirementsPlan({ force: true })`) bypasses cached settlement in `planSettled` and requires `landed >= since` in `planAnswered`, replacing any prior `bindingsFailure` with v3 `bindings` or a fresh `{ ..., at, version: 3 }` failure.

Deriving `fastSupport` states on requirements runs (`AC-METHOD-04`):

On requirements runs (`requirementsOpen`), derive 5 `fastSupport` states from the installed method's `planFile()` entry checked against `bindingsSettled(plan)`:

- **`supported` (`fastSupported: true`):** `bindings.version === 3` and `bindings.tracks.fastSupported === true` (remains `true` during a forced **Read again**).
- **`unsupported` (`fastSupported: false`):** `bindings.version === 3` and `bindings.tracks.fastSupported === false`. Requirements runs stay on Full, disable Fast in Settings, refuse `--track fast` and `POST /api/settings` `{ track: "fast" }` with `409` `setting_fixed` (`"Fast requires updating the installed Enso Method."`), and show that line in Settings (`AC-METHOD-04`). If a not-started PRD opened or toggled to Fast before `fastSupported === false` landed, `reconcileTrackWithPlan()` (called from `adoptPlan()`, `planSettled()`, `watchRequirementsPlan()`, and the start of `engine.start()`) switches `settings.track` to `"full"`, restores Full's starting audit limits, clears `fastHeldAgainstFull`, and clears the Fast start hold. Hand-run Fast PRDs still in requirements report `unknown` on Home (§Home Screen Routing and Audits).
- **`failed` (`fastSupported: null`):** no v3 `bindings` and either a whole-plan failure (`failures[agentId][fingerprint]`), a v3 `bindingsFailure` on a cached plan (even though `planView().status` stays `"read"` for Full's stages, with `ranOn` from the v3 `bindingsFailure` when present; in `home-plan.ts`, `planResult()` treats bindings as missing whenever `plan.bindings?.version !== BINDINGS_VERSION`, surfacing a v3 `bindingsFailure` with **Read again** even when older v2 `bindings` are kept), or a non-waiting `planHeld` `planProblem`. Full stays immediately startable; switching Full → Fast is refused with `409` `setting_fixed` naming the read failure and **Read again** (never claiming the method lacks Fast); a not-started PRD already on Fast stays on Fast with a non-waiting Start hold offering **Read again** (`POST /api/requirements-plan/read`) or switching to **Full** (always allowed, immediately clears the hold).
- **`checking` (`fastSupported: null`):** no v3 `bindings` yet and a read is in progress or queued (`planRun`, `planReadingSince`, live `file.reading` / `planFollowing`, startup before `planMethod` resolves, or waiting on model list). Before Start, the PRD may hold or select Fast while Start waits on a waiting hold; during a started Full run (`startedAt !== undefined`), switching to Fast is refused with `409` `setting_fixed` (`"Kiln is still checking whether the installed Enso Method supports Fast. Try again once the plan read finishes."`).
- **`billing` (`fastSupported: null`):** `planWaitsForBilling` is true. Start never shows a spinning `"Checking…"` hold; existing `models`/`billing` holds block Start, or if none is listed, a non-waiting `fast_support` hold directs the person to approve billing in Accounts or switch to Full.
- **Finished documents and final review:** Starting from finished documents (`!requirementsOpen`) never launches a plan-read session (`readFinishedRequirementsPlan()` stays cache-only) and never waits for or checks `fastSupported`; Track is read directly from the PRD's `**Track:**` line, is fixed, and sets audit limits only (`AC-CARD-03`, `HOME-001`). Likewise, `POST /api/build/start` and `kiln start-build` at `final_review` never hold on `fastSupported`.

## Track Lifecycle, Switching, and Live Signals

### Initial Track and Audit Limits (AC-TRACK-04, AC-FAST-03, AC-FAST-06)

When a PRD is enrolled (before the person changes Track):

| Starting from | Active track | Recommended badge | Held against Full | Initial `auditLoops` |
|---|---|---|---|---|
| Source material (no PRD yet) | `full` | None | No | Saved Full defaults (shipped 4 / 4) |
| Written PRD on `Full (Fast recommended)` | `fast` | `fast` | No | Saved Fast defaults (shipped 1 / 0) |
| Written PRD on `Full (recommended)` | `full` | `full` | No | Saved Full defaults |
| Written PRD on `Full` (no recommendation) | `full` | None | No | Saved Full defaults |
| Written PRD on `Fast` | `fast` | PRD's `recommended`, if any | Yes if `recommended === "full"` | Saved Fast defaults, overridden by `extraAudits` |
| Finished documents | PRD's `track` (fixed) | None | N/A (fixed) | Active track's saved defaults, overridden by `extraAudits` on Fast |

Track-line audit overrides on Fast (`AC-FAST-03`):

- If `extraAudits.deliveryLimit` is present, Fast's starting `deliveryLimit` is `extraAudits.deliveryLimit`.
- If `extraAudits.testAudit` is true, Fast's starting `testLimit` is `extraAudits.testLimit ?? savedFullDefaults.auditLoops.testLimit` (shipped `4`).
- If `bindings.tracks.fastSupported === false`, the fallback to `full` with Full's defaults applies only to requirements runs (`requirementsOpen`), not finished-documents builds (which fix Track from `prdTrack.track` and set starting audit limits only, preserving `AC-HAND-03` agreement with Home; `HOME-001`).

#### Refreshing Track Across Reopens, Check Again, Branch Switches, Reset, and Continuation

- **Pre-Start track ownership (`record.ownTrack`):** Setting `track` explicitly before Start (`POST /api/settings` `{ track }` or `kiln settings --track`) sets `record.ownTrack = true` on `PrdRecord`. `ownTrack` is deleted when Start sets `startedAt`, when `adoptBuild` transitions a not-started PRD to finished documents, when `reconcileTrackWithPlan()` forces Fast → Full on `fastSupported === false`, and on `kiln reset`.
- **Single pre-Start refresh helper (`applyPreStartTrack(record, nextPrdTrack, savedRead, fastSupported)`):** Runs only while `record.startedAt === undefined`:
  - **Source material (`origin && !prdDirectory`):** deletes `record.prdTrack`; if `!record.ownTrack` or `fastSupported === false`, sets `settings.track = "full"` and clears `fastHeldAgainstFull`.
  - **Finished documents (`!record.requirements`):** deletes `ownTrack`, `settings.fastHeldAgainstFull`, and `settings.waitAtFinalReviewOnFast`; updates `record.prdTrack` when read; sets `nextTrack = record.prdTrack?.track ?? "full"` (ignoring `fastSupported`, per `HOME-001` / `AC-CARD-03`).
  - **Written PRD with requirements open (`record.requirements && record.prdDirectory`):** updates `record.prdTrack` when read; picks `nextTrack = "full"` on `fastSupported === false`, keeps `activeTrack(record)` when `record.ownTrack` is true, or derives `(prdTrack.track === "fast" || prdTrack.recommended === "fast") ? "fast" : "full"` when `!record.ownTrack`. Always syncs `settings.fastHeldAgainstFull = true` iff `nextTrack === "fast" && record.prdTrack?.recommended === "full"` (clearing it otherwise) so `AC-LIVE-03` holds when a Full recommendation is shown before Start and `AC-LIVE-02` is never suppressed by a stale flag.
  - **`extraAudits` diffing and `auditLoops` sync:** on first enrollment (`oldPrdTrack === undefined`, including after reset), seeds `auditLoopsByTrack.fast` from `nextPrdTrack?.extraAudits` without setting `ownSettings`. On subsequent pre-Start reads, leaves unchanged `extraAudits` fields untouched (so reloads, reopens, and Check again never undo **Go back to my defaults** or manual edits); when a field's Track-line clause changes, updates/deletes `auditLoopsByTrack.fast[field]` only if it is `undefined` or still equals the prior Track-line value. Whenever `oldPrdTrack === undefined`, `nextTrack !== prevTrack`, or an `extraAudits` field changed on Fast, updates `settings.track = nextTrack`, loads `settings.auditLoops = { ...trackDefaults(saved, nextTrack), ...settings.auditLoopsByTrack?.[nextTrack] }`, and runs `followAgain(savedRead)` (or `followSavedSettings` during initial `kiln run` / `resetEngine` enrollment before `Engine` construction).
- **Where pre-Start `prdTrack` is read:**
  - `runStartChecks()` (`src/start-checks.ts`) and `inspectStartedPrd()` (`src/requirements/source.ts`) parse `report.prdTrack` from the already-read PRD markdown (`commit` from `holdingBranch.tip` / `startedRead.commit` when read from Git). Called on `notStarted` (`kiln run` first open / reopen), `resetEngine`, and `rerunStartChecks` (**Check again** / reset-page SSE reload). In `takeStartChecks()`, skip overwriting `record.prdTrack` when `startChoice.from === "existing"` unless `record.prdTrack` is absent or `adoptBuild` just closed `requirements` — preventing a checkout → existing-branch bounce before `refreshStartPreview()`.
  - `refreshStartPreview()` (`src/engine/engine.ts`) covers Start-from branch switches (`changeStart`, `openStartFrom`), `featureBranch` / `baseBranch` changes, Check again, and SSE page loads. Reads `prdTrack` at `preview.planSource.sha` (directly from `preview.documents.contents` for finished-docs existing-branch previews, from `documentsAtStart(preview)` for requirements previews, and from `git show ${planSource.sha}:${prdPath}` for finished-docs new-branch previews), skipping if `planSource.sha === record.prdTrack?.commit` or if unreadable (never clobbering the last valid reading). In `engine.start()`, re-check the Fast refinement-confirmation omission and `fastSupportHold()` right after `runFieldChecks()`.
- **Reset (`src/engine/reset.ts`, `src/kiln-command.ts`):** `freshResetRecord()` writes a clean `newPrdRecord()` with `defaultSettings()` and no Git reads, clearing `ownTrack`, `prdTrack`, `ownSettings`, `settingsChangedHere`, `savingSettingsOver`, `overBeforeStart`, `settings.track`, `settings.fastHeldAgainstFull`, `settings.waitAtFinalReviewOnFast`, `settings.auditLoopsByTrack`, `settings.auditLoops`, and `requirements` (`stages`, `fastResumeCursor`, `fastOfferSeen`, `trackNotice`, `finalReviewSkipped`), while retaining `origin` and written `prdDirectory`. Live reset (`afterReset` → `resetEngine`) and interrupted-reset recovery (`recoverReset` → `notStarted`) both re-initialize `prdTrack`, `settings.track`, and starting `auditLoops` through `runStartChecks` + `applyPreStartTrack` + `openStartFrom` + `refreshStartPreview()`.
- **Continue with new phases & Folder-missing base start (`activateExecution` in `src/engine/engine.ts`):** `newAcceptance()` and `folderSettings()` preserve fixed `settings.track`, active `settings.auditLoops` (including pre-Continue Settings edits used by `captureContinuedAudits`), and `settings.auditLoopsByTrack` via `structuredClone(record.settings)`. Extend `activateExecution()` to persist `prdTrack` (parsed from `source.documents` in `prepareContinuation()` / `activateFolderStart()` with `commit`, falling back to `old.prdTrack`), never carrying `ownTrack`, while `active.auditLoops` continues resetting to `startedLedger(...)`.

### Passing Track to Requirements Sessions (AC-METHOD-03)

`prompts/requirements-stage.txt` and `prompts/requirements-feedback.txt` add `Track: {{track}}` immediately after `Feature branch: {{branch}}` and before `Holds: {{holds}}`, passed through `requirementsPrompt()` (`src/session/prompts.ts`) from `Engine.requirementsStagePrompt(stage)`. `prompts/requirements-review.txt` omits `Track:` (it only builds or refreshes review artifacts), `prompts/carry-on.txt` and `prompts/terminal-go-on.txt` inherit `Track:` via `requirementsStagePrompt(stage)`, `resumePrompt()` leaves an already-started conversation on its original track, and build, audit, preflight, and PR prompts omit `Track:` because Track is fixed once requirements finish and Kiln enforces `settings.auditLoops` itself.

`Engine.requirementsStagePrompt(stage)` computes `track` and `holds` from `activeTrack = stage.track ?? (record.settings.track ?? "full")`, `prdExists = Boolean(record.prdDirectory)`, `prdIsFast = record.prdTrack?.track === "fast"`, and `heldAgainstFull = Boolean(record.settings.fastHeldAgainstFull)`:

- **Full, PRD on Full or not yet written** (`activeTrack === "full"` and `!(prdExists && prdIsFast)`): `Track: Full`; `Holds:` `state.earlyReviewHeld ? "requirements_finished" : "prd_refined without a technical design, and requirements_finished"`.
- **Full, PRD currently on Fast** (`activeTrack === "full"` and `prdExists && prdIsFast`): `Track: Full (chosen by the person; update the PRD's Track line from Fast to Full, keeping its recommendation and reasons and dropping any Fast-only extra-audits clause, before determining the next step, and commit it with this session's documents)`; same Full `Holds:`.
- **Fast, starting from source material** (`activeTrack === "fast"` and `!prdExists`): `Track: Fast (chosen by the person before the PRD is written; recommend Fast or Full on the PRD's merits — if Fast is recommended, write the Track line as Fast (recommended) and follow Fast; if Full is recommended, write it as Full (recommended) and follow Full)`; `Holds: requirements_finished`.
- **Fast, written PRD not yet on Fast, not held** (`activeTrack === "fast"` and `prdExists && !heldAgainstFull && !prdIsFast`): `Track: Fast (chosen by the person; update the PRD's Track line to Fast — keeping its recommendation and reasons, or adding **Track:** Fast if absent — before determining the next step, and commit it with this session's documents; if this PRD turns out not to fit Fast, follow the method's rule to move it to Full)`; `Holds: requirements_finished`.
- **Fast, PRD already on Fast, not held** (`activeTrack === "fast"` and `prdExists && !heldAgainstFull && prdIsFast`): `Track: Fast (chosen by the person; follow Fast, keeping the PRD's Track line — and if this PRD turns out not to fit Fast, follow the method's rule to move it to Full)`; `Holds: requirements_finished`.
- **Fast held against Full, PRD currently on Full** (`activeTrack === "fast"` and `prdExists && heldAgainstFull && !prdIsFast`): `Track: Fast (chosen by the person against the Full recommendation; update the PRD's Track line to Fast (Full recommended), keeping its reasons, before determining the next step, and commit it with this session's documents; follow Fast and do not move it to Full)`; `Holds: requirements_finished`.
- **Fast held against Full, PRD already on Fast** (`activeTrack === "fast"` and `prdExists && heldAgainstFull && prdIsFast`): `Track: Fast (chosen by the person against the Full recommendation; keep the PRD on Fast as Fast (Full recommended) and do not move it to Full)`; `Holds: requirements_finished`.

Kiln never passes its own `settings.auditLoops` on the `Track:` line: existing Track-line `extraAudits` stay untouched on Fast (and are dropped only when changing a PRD's Track line from `Fast` back to `Full`), while Kiln governs audit execution directly from `settings.auditLoops`.

### Switching Tracks and Mid-Run Banners (AC-TRACK-05, AC-LIVE-01, AC-LIVE-02, AC-LIVE-03)

**When Track can change:** Track is editable when `requirementsAhead` holds, the run is not setting up, and `fastSupported !== false` (`track.canChange = requirementsAhead && !settingUp && fastSupported !== false`), where `requirementsAhead` is `!standing.before && standing.final === "ahead"` from `requirementsStanding(record, atReview, ...)` (`src/engine/setting-moments.ts`) — equivalently `!!record.requirements && record.requirements.phase !== "closed" && !atFinalReview(record)` using the pure `atFinalReview(record)` helper extracted from `savedReview(record)` in `src/control/review-repositories.ts` (`state.phase === "final_review"`, or `state.phase === "stages"` with `review?.kind === "final"`, no `task === "stage"` started at or after `review.refreshedAt ?? review.readySince`, and not `review.feedbackSentAt !== undefined && afterFinalFeedback === undefined`). Track can therefore change before Start and while requirements stages are ahead, including at `early_review` (switching to `"full"` is always allowed while `requirementsAhead && !settingUp`; switching to `"fast"` is refused on `unsupported`, `failed`, or started-run `checking` per §Learning Both Tracks From the Installed Method and §Interfaces).

Once `final_review` is reached — including while final-review feedback is being worked in (`afterFinalFeedback === "review" | "build"`, paused before auto-build, or refreshing HTML), during Recheck (`refreshing: "recheck"`), while paused on a skipped-final-review build hold (`finalReviewSkipped: true`), once the build starts (`phase === "closed"`), or on finished documents (`!record.requirements`) — Track is fixed (`canChange: false`, `"Full, set when the PRD was written"` or `"Fast, set when the PRD was written"`), Fast's **Final stakeholder review** is fixed, and any open `moved_to_full` banner hides **Go back to Fast** (`canGoBackToFast: false`). If final-review feedback sends the PRD back to an earlier stage (or `unknown` standing) and no feedback remains `"waiting"`, `dropPassedFinalChoice()` clears `afterFinalFeedback`, clearing `atReview()` / `atFinalReview(record)` and returning `standing.final` to `"ahead"`: Track, Fast's **Final stakeholder review** (preserving `waitAtFinalReviewOnFast === true` until changed), and `canGoBackToFast` on any still-open `moved_to_full` notice all reopen immediately. If final-review feedback instead refreshes the review or proceeds directly to build, none of them reopens (and build start clears any remaining `moved_to_full` notice).

**Switching tracks:**

1. Before Start, `settings.auditLoopsByTrack[oldTrack]` already holds every explicitly edited or `extraAudits`-seeded field; after Start (`startedAt !== undefined`), snapshot current `loopSettings(settings)` into `settings.auditLoopsByTrack[oldTrack]`.
2. Set `settings.track = newTrack`.
3. Load `settings.auditLoops` as `{ ...trackDefaults(saved, newTrack), ...settings.auditLoopsByTrack?.[newTrack] }` and call `followAgain(read)`.
4. Update `settings.fastHeldAgainstFull`: set `true` when switching to `fast` while `prdTrack?.recommended === "full"`; clear it when switching to `full`.
5. Clear any open `requirements.trackNotice` (`fast_offer` or `moved_to_full`).
6. Track mutations (`POST /api/settings`, `POST /api/track-notice`, `kiln settings --track fast`, `kiln settings --track-notice ...`) remain pure `settings` control actions and never call `leaveRequirementsReview()`. Switching to Fast clears `state.designSpan` once no `design_ready` stage is running; between stages, Fast → Full and Full → Fast switches adjust `state.cursor`, `state.fastResumeCursor`, and `state.inserted` per the cursor rules below. If a requirements stage session is currently running, let it finish untouched and apply the new track at that stage boundary; if the run is paused at `early_review`, keep it paused until the person continues or sends feedback (SWITCH-002). In both cases, the requirements driver reads the updated `settings.track` for review eligibility, the next stage's `Track:`/`Holds:` prompt, and Fast's auto-start rule.

**Re-reading the PRD after every requirements or feedback session:**

After a stage or feedback session is committed and `prdDirectory` is known, Kiln reads the PRD file from the worktree and parses its `**Track:**` line into `record.prdTrack` (always writing `{ present: false, track: "full" }` when no Track line is present):

1. **Fast offer on a Full run (`AC-LIVE-01`):** if `origin.kind !== "prd"`, `settings.track === "full"`, `!requirements.fastOfferSeen`, and `prdTrack.recommended === "fast"`, set `requirements.fastOfferSeen = true` and `requirements.trackNotice = { kind: "fast_offer", at, reasons: prdTrack.reasons }`. If a later stage updates `prdTrack` so `recommended !== "fast"`, or requirements finish, clear any open `fast_offer`. Once `fastOfferSeen` is recorded (whether dismissed via **Stay on Full** or superseded), subsequent stages do not re-open the offer.
2. **Automatic move to Full on a Fast run (`AC-LIVE-02`, `AC-LIVE-03`):** if `settings.track === "fast"`, `!settings.fastHeldAgainstFull`, and `prdTrack.recommended === "full"` (written by PRD drafting or updated by any later requirements stage), Kiln immediately moves the run to Full without asking:
   - Snapshot current Fast `loopSettings(settings)` into `settings.auditLoopsByTrack.fast`.
   - Set `settings.track = "full"` and load Full's audit limits (`{ ...trackDefaults(saved, "full"), ...settings.auditLoopsByTrack?.full }`), then call `followAgain(read)`.
   - Set `requirements.trackNotice = { kind: "moved_to_full", at, reasons: prdTrack.reasons }`.
   - Because this runs before review eligibility and next-stage selection at the stage boundary, the driver immediately honors Full's skipped stages, early stakeholder review, and final stakeholder review.
   - Unlike `fast_offer`, an open `moved_to_full` notice persists across subsequent requirements stages and into `final_review` until the person clicks **Keep Full** or **Go back to Fast**, changes Track in Settings, or starts the build.
3. **Banner actions:**
   - `switch_to_fast` (valid only when `trackNotice.kind === "fast_offer"` and Track can change): switches the track to `fast` and closes the banner (without calling `leaveRequirementsReview()` if paused at `early_review`, per SWITCH-002). The `fast_offer` banner's skipped summary omits every requirements stage that has already completed, been reached (including an already-reached `early_review`), or is already behind the PRD, listing only what Fast still skips from that point (or `"Nothing"` when none remains).
   - `stay_on_full` (valid only when `trackNotice.kind === "fast_offer"`): clears `trackNotice`.
   - `keep_full` (valid when `trackNotice.kind === "moved_to_full"`, including at `final_review`): clears `trackNotice`.
   - `go_back_to_fast` (valid only when `trackNotice.kind === "moved_to_full"` and requirements are still ahead — refused once at `final_review` per AC-TRACK-05 and AC-LIVE-02): sets `settings.fastHeldAgainstFull = true`, switches back to `fast` (restoring `auditLoopsByTrack.fast`), and closes the banner.
   - Starting the build clears any remaining `moved_to_full` notice.

**Cursor advancement and warning handling across tracks (`AC-PLAN-01`):**

Each launched `RequirementsStage` records optional `track?: "full" | "fast"` (absent reads as `"full"` for pre-existing records). At settlement (`settleRequirementsStage`), after re-reading the PRD's `**Track:**` line and applying any auto-move, let `runTrack = stage.track ?? "full"` and `nextTrack = activeTrack(record)`:

- **Matching `ran` and expected-stage warnings (`src/requirements/rows.ts`):** `reportPlaces` matches `report.ran` against `runTrack`'s effective stages, and `expected` is resolved from `runTrack`'s effective next non-skipped stage at `pos` (`plannedNext` on `runTrack`, not raw `plan.stages[pos]`). A stage that ran what it was launched to run never emits `"The session ran X where the plan had Y next."` even when the track changed mid-session or at settlement, while genuine unexpected stages still warn. Settlement key reassignment resolves `firstSkill` against `runTrack`'s effective keys so a `kiln:next` Fast session running `deliverable-review` receives `deliverable-review#1`, never `autonomous-prd-refinement#1`.
- **Suppressing `"Passed …"` for Fast skips and optionals:** whenever `runTrack === "fast"` or `nextTrack === "fast"`, indices where `fast.stages[i]` has `action === "skip"` or (`action === "run"` && `optional === true`) are excluded from `"Passed …"` notices.
- **Fast → Full (`runTrack === "fast"`, `nextTrack === "full"`):**
  - **Method auto-move:** `advanceCursor` searches Full's `plan.stages` from `from = ranAt + 1` first; if not found, it searches Full's `plan.stages` from index `0`, preferring the first matching index whose Full key is not already completed in `state.stages` (falling back to the first matching index from `0`), with `passed = []` and no `state.inserted`. Pure Full runs (`runTrack === "full"`, `nextTrack === "full"`) keep the existing `from` / `pos` search so feedback-sent-back still uses `state.inserted`. Whenever auto-move leaves `state.cursor` behind Fast's next slot, record `state.fastResumeCursor = candidate` if `candidate > state.cursor`, where `candidate = ranAt + 1` when `ranAt >= 0 && fast.stages[ranAt]?.action === "replace"` (e.g., `deliverable-review#1` at slot 1 completed its Fast round → `2`) and `candidate = Math.max(cursorBefore, ranAt)` otherwise (e.g., `phase-split#1` at slot 7 or an uncompleted design draft at slot 2 rewound to slot 1 or 4 → `7` or `2`).
  - **User-driven Fast → Full switch:** between stages (when no unfinished `RequirementsStage` exists — no `last` in `state.stages` lacking ``record.phases[`req-${last.activityId}`].doneAt``) or at settlement of an unaware Fast stage (`runTrack === "fast"`, `nextTrack === "full"`), let `prev` be Fast's cursor before the rewind (current `state.cursor` between stages, or where Fast's cursor would land after the settled stage). Rewind `state.cursor` to the earliest index `i < prev` whose Full key is not completed in `state.stages` or `requirementsBefore` and where `fast.stages[i]` is `action === "skip"`, or (`action === "replace"` && `!hasRequirementsDesign()`), or (`action === "run"` && `optional` && `!hasRequirementsDesign()`). If `state.cursor < prev`, record `state.fastResumeCursor = prev`. If a user switched to Full mid-`deliverable-review` with no design yet and the unaware Fast session reported `milestones: [prd_refined]`, strip `prd_refined` from standing so Full runs `autonomous-prd-refinement` before holding early review.
  - **`fastResumeCursor` lifecycle:** `state.fastResumeCursor` lives on `RequirementsState` (not on `trackNotice`), so clicking **Keep Full** preserves it for a subsequent Settings switch back to Fast. Remap it with `remapCursor` in `adoptPlan()` (deleting it if `<= state.cursor`), and clear it when consumed by a Full → Fast switch, when any non-review Full stage (`runTrack === "full"`, `stage.task !== "review"`) settles, when `state.standing` becomes `{ unknown: true }`, or when requirements enter `final_review` or `closed`.
- **Full → Fast mid-run:**
  - **Between stages (Settings or `go_back_to_fast` when no unfinished `RequirementsStage` exists, `state.standing` is known, and `!state.cursorLost`):**
    1. If `state.fastResumeCursor !== undefined`, set `state.cursor = Math.max(state.cursor, Math.min(state.fastResumeCursor, plan.stages.length))` and delete `state.fastResumeCursor`.
    2. Handle `state.inserted`: if its skill matches a Fast-skipped Full slot (or Full's early review skill when `fast.skipsEarlyReview`), delete `state.inserted`; if it matches a Fast `replace` slot `j`, rewrite `state.inserted` to `fast.stages[j]`'s `{ skill, title, reaches }` with a `freeKey`.
    3. Advance `state.cursor` forward while `state.cursor < plan.stages.length` and slot `i = state.cursor` either has `fast.stages[i].action === "skip"` or is already completed for Fast — meaning either `fullKey = planKeys(plan.stages)[i]` or `fastKey = trackPlanKeys(plan, "fast")[i]` appears in `record.requirementsBefore` or on a completed stage `s` in `state.stages` (``s.task === "stage" && !!s.pushedSha && (s.ran.length > 0 || !!s.settledByHand || record.phases[`req-${s.activityId}`]?.waiverId !== undefined)``) that did not rewind backward (for `fast.stages[i].action !== "replace"`, exclude `s` when `s.report?.next?.kind === "requirements"` names a skill occurring at index `<= i` and not at any index `> i` in Full's or Fast's stages).
    4. `plannedNext` on Fast skips over any remaining `action === "skip"` indices and maps `action === "replace"` to its effective Fast key (e.g., `deliverable-review#1`).
  - **Mid-session (`runTrack === "full"`, `nextTrack === "fast"`):** Settings does not touch `state.cursor` while a stage is unfinished. At settlement, clear `state.fastResumeCursor`, match `ran` and `expected` against Full (`runTrack`), skip early review (`stopAt = undefined` on Fast), and resolve `report.next.skill` on `nextTrack = "fast"`; if `report.next.skill` does not match a Fast active skill from `from`, look it up in Full's `plan.stages` from `from` (then `pos`):
    - Full slot `j` has `action === "replace"` → set `cursor = j` (runs Fast's replacement skill without inserting the Full skill).
    - Full slot `j` has `action === "skip"` → advance `cursor` to the first non-skipped index `> j` with no `"Passed …"` or `"Kiln added …"` notice.
    - `report.next` is Full's review skill (`reaches.includes("review_made")`) while `fast.skipsEarlyReview` and `!atStop` → set `cursor` to the first non-skipped index `>= from` with no `state.inserted` or warning.

## Fast Requirements Execution and Build Start (AC-FAST-01 to AC-FAST-05, AC-CARD-04)

- **Early stakeholder review:** when `settings.track === "fast"`, the requirements driver never stops for or generates a new early stakeholder review. If the run was already paused at `early_review` when switched to Fast (SWITCH-002):
  - The run stays paused until the person continues or sends feedback, `CARDS.early_review.button` reads `"Continue the requirements"` (not `"Continue to the technical design"`), and any `fast_offer` banner shown on `early_review` omits the already-reached early review from its skipped summary.
  - Feedback sent at `early_review` after switching to Fast honors an explicit `stopAgain: true` (**Show me this review again**) once; otherwise it advances directly to the next Fast stage without refreshing or re-stopping at `early_review`.
- **Final stakeholder review and automatic build start:** when `settings.track === "fast"` and `requirements_finished` is reached:
  - If `settings.waitAtFinalReviewOnFast === true`: run the existing `review` task to generate the stakeholder review package, enter `phase = "final_review"`, and wait for the person.
  - If `settings.waitAtFinalReviewOnFast !== true` (**Carry on without me**):
    - Honor a pending pause-after request before starting the build (same as final-review feedback going on to the build).
    - Do not run a `review` session. Enter `phase = "final_review"` with `finalReviewSkipped: true` and invoke the existing build-start path without checking for stakeholder review staleness or refinement confirmation.
    - If build start succeeds, `phase` transitions to `"closed"` and Phase 1 (after preflight, if enabled) launches automatically.
    - If any build start hold blocks starting (missing repository, branch name in use, missing phase documents, billing/model hold), Kiln stays paused in `phase = "final_review"` with `finalReviewSkipped: true` and `finalBuildRefusal` populated (see below). Once settled, pressing **Start the build** or running `kiln start-build` starts the build.
- **Refinement confirmation (`AC-CARD-04`, `AC-CLI-02`):** refinement confirmation is never required whenever the active track is `fast` — on finished Fast documents (`POST /api/start`), at a Fast final stakeholder review (`POST /api/build/start`, `kiln start-build`), and when queuing build start after final-review feedback (`POST /api/feedback`, `POST /api/feedback/after`, `kiln feedback --start-build`), even when earlier stages ran before Kiln. Full keeps its existing confirmation rule unchanged.
- **Optional technical design on Fast:** start checks, linked-document reads, immutable Git plan reads, development-delivery document digests, and finished-documents snapshot builders (`documentsFound` / `checkedDocuments`) read the governing PRD's `**Track:**` line; when `track === "fast"`, an absent technical design file is accepted without error and omitted from the snapshot's document list. Two technical designs present remains an error on both tracks.
- **Build and audits (`AC-FAST-03`, `AC-FAST-04`, `AC-FAST-05`):** every phase runs with `deliverable_review`, `test_hardening`, and `refactor_pass` on by default on both tracks. Existing audit routing and home audit evaluation stay track-agnostic and read `settings.auditLoops` / `closedKinds(record)` unchanged — specifically `auditNext`, `runAudits`, `stepsAfter`/`nextStepsForecast`, `auditStepAfterSettled`, and `validateReport` (`AUDITS-001`). On Fast's default `deliveryLimit: 1, testLimit: 0`, Kiln runs one delivery audit loop, builds any completion phases it adds, and moves to final delivery without a second delivery audit or any test audit; when `deliveryLimit > 1` and `testLimit >= 1` are configured and a test audit changes implementation code while a delivery loop remains unused, Kiln runs another delivery audit up to `deliveryLimit`.

### Stage Keys, Slot Ordering, and Model Mapping on Fast

- **Effective stage keys (`trackPlanKeys`):** Full's `planKeys(plan.stages)` stays canonical for every `run` and `skip` slot so per-PRD model overrides in `modelChoices.stages` and `requirementsBefore` survive track switches. Each Fast `replace` slot `i` with skill `S` gets its own skill key `${S}#${n}` using the lowest `n >= 1` not present in Full's `planKeys(plan.stages)` or earlier `replace` slots (e.g., `deliverable-review#1` at Full slot 1, distinct from `autonomous-prd-refinement#1`). `freeKey` reserves both Full keys and Fast `replace` keys.
- **Coexistence (`ranAgain`):** because `deliverable-review#1 !== autonomous-prd-refinement#1`, if a Fast run moves to Full and later completes `autonomous-prd-refinement#1`, `ranAgain` (`src/engine/run-facts.ts`) returns `false` for `deliverable-review#1`, keeping both the done **Review the PRD** row and the upcoming/done **Refine the PRD** row visible on the Plan tab with independent `modelChoices.stages` and remembered skill entries.
- **Slot ordering (`planSlotOf` / `withRowsBefore`):** keep `planOrder(plan)` as Full's canonical key list and resolve any key via `planSlotOf(plan, key)`: Full keys and `kiln:early`/`kiln:final` map to their index in `planOrder(plan)`, and a Fast `replace` key at Full index `i` maps to `planOrder(plan).indexOf(fullKeys[i])`. `withRowsBefore` (`src/engine/run-facts.ts`) compares `planSlotOf` indices so `requirementsBefore` rows (and skipped Fast rows merged into the Plan tab) stay in Full slot order around `deliverable-review#1` both before and after a Fast → Full switch.
- **Key and model lookups:** extend `planStageInfo` (`src/engine/engine.ts`), `plannedStageTitle`, `requirementsView`'s `unmatched` remembered-skill filter (`src/engine/snapshot.ts`), `adoptPlan`, and settlement key reassignment to recognize Fast `replace` entries. `deliverable-review#1` resolves to `{ skill: "deliverable-review", design: false }`, mapping to the `requirements` (**Requirements stages**) model row (`src/engine/activity-models.ts`). While the active track is Fast, `rowOfActivity` and `stageInfo` ignore `state.designSpan` (cleared on switch to Fast once no `design_ready` stage is running), `plannedRows` marks the first non-skipped row `next` (`src/requirements/rows.ts`), `countedStages` (`src/engine/run-state.ts`) excludes `state === "skipped"`, and `unfinishedActivityKeys` (`src/engine/engine.ts`) and `requirementsView` (`src/engine/snapshot.ts`) omit skipped rows from model checks and `Change` controls.

### Skipped-Final-Review Build Hold (`finalReviewSkipped: true`)

When Fast pauses in `phase = "final_review"` with `finalReviewSkipped: true` (build start held with no stakeholder review), the engine, local server, and control server enforce these invariants:

- **Build-start machinery preserved (`src/engine/engine.ts`):** `engine.reviewStop` continues returning `"final"` so build-start checks and actions (`buildStage`, `requirementsBuildPlan`, `buildRouteHolds`, `buildRouteRecheck`, `startRequirementsBuild`, `rowsAhead`, `plannedActivityKeys`, `rerunStartChecks`, `reviewRepositories`, `controlRunState`, `POST /api/build/start`) operate without a parallel code path.
- **No active review state (`src/engine/engine.ts`):** `engine.atReview()` returns `undefined`, any earlier `state.review` is cleared on entry, `readReview()` skips `stalePages()` (`finalPagesStale` stays `undefined`), `openStakeholderReview` is not called, and `reviewHandBack()` returns `undefined`. When build start transitions `phase` to `"closed"`, `delete state.finalReviewSkipped` clears the flag.
- **Controls and refusals (`src/engine/engine.ts`, `src/server/local-server.ts`):** in `controlsNow()`, `start-build`, `check-again`, `locate-repository`, `settings`, and `model` remain available under normal build-start rules. `resume` (`resume()`, `leaveRequirementsReview()`) and **all** `feedback` paths (`addFeedback()`, admission, `local-server.ts`, and plain `kiln feedback`, `--start-build`, `--stop-again`) are unavailable and refused with HTTP 409 `feedback_unavailable`: `"Requirements finished without a final stakeholder review. Settle what holds the build, then run kiln start-build."`. `POST /api/feedback/after` remains refused (`afterFinalFeedback === undefined`).
- **Review routes and settlement (`src/control/server.ts`, `src/server/local-server.ts`):** `control/server.ts` awaits settlement for `locate-repository`, `check-again`, and `start-build` whenever `engine.reviewStop === "final" || engine.atReview()?.kind === "final"`. `local-server.ts` returns 404 on `/stakeholder-review` and `/technical-design-overview` whenever `!review` or `finalReviewSkipped`.
- **Build-start wording (`src/engine/engine.ts`):** review-worded engine messages (`settledByRecord`, `pause()`, `stopSummary`, `locateAtReview()`) switch to build-start wording when `finalReviewSkipped` is true.

## Settings, Defaults, Start Card, Plan, Models, and Header

### Settings Tab and Separate Fast Defaults (AC-TRACK-01 to AC-TRACK-03, AC-TRACK-05, AC-FAST-02, AC-FAST-07, DEFAULTS-001)

- **Track section (first on Settings):**
  - Editable state renders the optional recommendation callout (or no-PRD callout on source material; omitted on written PRD with no recommendation), the Full (**More to work out, or more at risk**) and Fast (**Clear, low-risk changes**) selectable column headers with the **Recommended** badge and top-to-bottom active-column highlight, the 9-row comparison table (**PRD review**, **Early stakeholder review**, **Technical design**, **Technical design overview**, **Design refinement**, **Final stakeholder review**, **Build, review and test**, **Delivery audit**, **Test audit**) staying the side-by-side reference comparison of Full vs Fast updated by the four live settings (and each track's live/remembered audit loop limits) until requirements finish, and the quiet note beneath it.
  - On Full, **Early stakeholder review** set to **Carry on without me** still displays a check mark with **Carries on without you**. Any audit limit at `0` displays a dash and **Skipped** in that track's column only.
  - Fixed state renders one row: **Full, set when the PRD was written** or **Fast, set when the PRD was written**.
- **Where Kiln stops for you:**
  - On Fast, `settingRows()` checks active and past `requirements.early` states (`"here"`, `"working"`, `"refreshing"`, `"before"`, `"passed"`, as well as `requirements.before`) before applying Fast's `"Skipped on Fast"` fallback, so an active or already-completed early review keeps its truthful label (such as `"Waiting for you now"` or `"Done"`) after switching to Fast (SWITCH-002), while `early_review` remains excluded from Fast `differentSettings` so Full's saved `waitAtEarlyReview` is untouched.
  - `requirementsStanding()` (`src/engine/setting-moments.ts`) sets `final` to `"skipped"` when `state.finalReviewSkipped` is true or when `state.phase === "closed"` on Fast with `state.review?.kind !== "final"`, `"done"` on `"closed"` otherwise, `"here" | "working" | "refreshing"` when `atReview?.kind === "final"`, and `"ahead"` otherwise.
  - On Fast, `settingRows()` (`src/engine/setting-rows.ts`) makes `final_review` editable (`choices: [true, false]`, `true` = Wait for me, `false` = Carry on without me, subject to `moments.settingUp`) strictly when `!requirements.before && requirements.final === "ahead"`; in all other states it is fixed with its existing label (`"Waiting for you now"`, `"Working your feedback in"`, `"Refreshing the review"`, `"Done"`, `"Done before Kiln"`, or `"Skipped on Fast"`). Because Fast's `finalReviewSkipped: true` entry clears any prior `state.review` (`delete state.review`) before invoking `startRequirementsBuild`, switching `final_review` to **Carry on without me** after feedback sent the PRD back still records `final: "skipped"` whether the subsequent auto-build pauses on a hold or closes straight into the build.
- **Separate saved Fast defaults (`settings-defaults.json` schema 2):**
  - Adds optional `fastAuditLoops: { deliveryLimit, testLimit }` (`deliveryLimit >= 1`, `testLimit >= 0`; shipped `{ deliveryLimit: 1, testLimit: 0 }`). `trackDefaults(saved, track)` returns `saved.fastAuditLoops` on Fast and `saved.auditLoops` on Full; `activeSavableRows(track)` returns `SAVABLE_ROWS` on Full and `SAVABLE_ROWS` minus `"early_review"` on Fast.
  - **Per-PRD `0` rule:** `isPerPrdZero(track, key, value)` is true for `delivery_audit_loops === 0` on both tracks and `test_audit_loops === 0` on Full only. On Fast, `test_audit_loops === 0` is a normal savable value.
  - **`differentSettings`, `settingsStanding`, and `view()`:**
    - `differentSettings` checks only `activeSavableRows(activeTrack)` against `trackDefaults(saved, activeTrack)` (excluding `isPerPrdZero`). Inactive-track edits in `auditLoopsByTrack[otherTrack]` never count as differences on the active track, so switching from an edited Full PRD to an unedited Fast PRD shows `"These are your defaults for Fast."` (`standing: "defaults"`, `canSave: false`, `canGoBack: false`).
    - `settingsStanding` marks `standing: "own"` when `different.length > 0`, `mergesAutomatically`, `stepsOff.length > 0`, `!offered && earlyMerges`, `deliveryLimit === 0`, `(track === "full" && testLimit === 0)`, or `(!offered && track === "fast" && waitAtFinalReviewOnFast)`. `canSave` and `canGoBack` remain `!closed && different.length > 0`.
    - `SettingsTab.view()` sets `newPrdLoops: trackDefaults(saved, activeTrack)` and includes `activeTrack` in the `revision` hash. When `standing === "defaults"` on Fast, the Settings tab line reads `"These are your defaults for Fast. A change saves right away, for this PRD only."`.
  - **Per-track memory (`auditLoopsByTrack`) and Track-line `extraAudits`:**
    - `settings.auditLoopsByTrack` stores `{ full?: Partial<AuditLoopSettings>; fast?: Partial<AuditLoopSettings> }`: only explicitly overridden fields (never unedited fields before Start).
    - At enrollment (and when a requirements session newly writes or changes `prdTrack.extraAudits` on a field with no prior override), Kiln seeds `auditLoopsByTrack.fast` with the specified fields (`deliveryLimit: extraAudits.deliveryLimit` if present; `testLimit: extraAudits.testLimit ?? saved.auditLoops.testLimit` if `extraAudits.testAudit` is true) without setting `ownSettings`. `extraAudits.deliveryLimit` is applied verbatim per `AC-FAST-03` (even if lower than `saved.fastAuditLoops.deliveryLimit`, leaving **Go back to my defaults** enabled).
    - Editing a loop limit updates `auditLoopsByTrack[activeTrack][field]` when `isPerPrdZero` or `value !== trackDefaults(saved, activeTrack)[field]`, and deletes that field when set back to the active track's saved default (not a per-PRD zero).
    - Switching `oldTrack → newTrack`: before Start, `auditLoopsByTrack[oldTrack]` already holds every edited/`extraAudits` field; after Start (`startedAt !== undefined`), Kiln snapshots current `loopSettings(settings)` into `auditLoopsByTrack[oldTrack]` so switching away (including auto-move to Full) and returning (**Go back to Fast**) restores the started run's exact limits even if saved defaults changed on disk. Kiln loads `settings.auditLoops` as `{ ...trackDefaults(saved, newTrack), ...auditLoopsByTrack?.[newTrack] }` (same merge used for the inactive column in the Track comparison table) and calls `followAgain(read)`.
  - **`followSavedSettings()`, `followAgain()`, Save, and Go back:**
    - `followSavedSettings(record, read)` (used live before Start and on a clone in offline/read `kiln settings`) leaves `startedAt !== undefined || record.ownSettings` untouched; otherwise updates shared defaults (`phasesRun`, `resumeAfterUsageLimit`, `keepAwake`), updates `waitAtEarlyReview` only when `track === "full" && !settingsChangedHere?.includes("early_review")`, and sets `deliveryLimit = limits.deliveryLimit === 0 ? 0 : override?.deliveryLimit ?? base.deliveryLimit` and `testLimit = (track === "full" && limits.testLimit === 0) ? 0 : override?.testLimit ?? base.testLimit` (where `override = auditLoopsByTrack?.[track]`, `base = trackDefaults(saved, track)`). Thus unedited `testLimit` on Fast tracks `saved.fastAuditLoops.testLimit` to/from `0` while `extraAudits.deliveryLimit` and remembered edits stay intact.
    - `followAgain(read)` clears `ownSettings` and removes `activeSavableRows(activeTrack)` from `settingsChangedHere` (preserving `"early_review"` while on Fast) when `different(read)` is empty, and never erases `auditLoopsByTrack`.
    - **Save as my defaults (`useDefaults("save")`):** writes `savedChange` to `fastAuditLoops` on Fast or `auditLoops` on Full (never writing `deliveryLimit: 0`, never touching Full's `auditLoops`/`waitAtEarlyReview` from Fast, and never saving `waitAtFinalReviewOnFast`). Clears saved loop fields from `auditLoopsByTrack[activeTrack]` (keeping any unsaved per-PRD `0` and `auditLoopsByTrack[otherTrack]` intact), removes `activeSavableRows(activeTrack)` from `settingsChangedHere`, and runs `followAgain()`. Right after saving with `deliveryLimit: 0`, `different` is `[]`, `canSave`/`canGoBack` are `false`, `standing` is `"own"`, and `stillSaved` shows confirmation until the next change. `finishCutOffSave()` applies the same cleanup for active-track fields matching the new saved defaults.
    - **Go back to my defaults (`useDefaults("go_back")`):** resets `activeSavableRows(activeTrack)` that can still change to `trackDefaults(saved, activeTrack)` (clamped by `loopFloor`, turning a `0` delivery audit back on) and leaves per-PRD settings (`waitAtFinalReviewOnFast`, `autoMerge`, `stepsOff`, `earlyMerges`, `branch`) untouched; deletes `auditLoopsByTrack[activeTrack]` only (preventing `extraAudits` from re-applying while keeping `auditLoopsByTrack[otherTrack]` intact), removes `activeSavableRows(activeTrack)` from `settingsChangedHere`, and runs `followAgain()`.
  - **CLI (`kiln settings`):** read mode and defaults commands share `followSavedSettings()` and `SettingsTab.useDefaults()` / `Engine.changeSettings()` with the browser; see §Command Line.

### Start Card, Page Header, Plan Tab, and Models Tab (AC-CARD-01 to AC-CARD-04, AC-PLAN-01 to AC-PLAN-03)

- **Start Card:**
  - Adds a top `track` block (`active`, `recommended`, `reasons`, `noPrdNote`, `fixed`, `canChange`) rendered above **This run** with **Change track** opening Settings scrolled to Track when editable and Settings is not open.
  - Replaces the flat `settings: string[]` list under **This run** with a structured 5-line summary (`summary`) in fixed order on both tracks:
    1. `requirements`: active track's requirements summary (or `Done before Kiln` / `Done`)
    2. `build`: phases at once (with time saved once phases are planned), any turned-off phase steps, and whether early merges are allowed
    3. `audits`: active audit loop limits (or `No audits`)
    4. `waitsForYou`: stops ahead (reviews, attended phases, disallowed early merges, final pull request), or none
    5. `skipped`: every stage of the full process still ahead that is left out by Fast, `0` audit limits, or turned-off phase steps — omitting every requirements stage that has already completed, been reached, or is already behind the PRD — or `"Nothing"` when none remains (while Settings' Track comparison table stays the side-by-side reference comparison of Full vs Fast updated by the four live settings until requirements finish)
  - When paused on a skipped-final-review build hold (`feature.state === "final_review" && requirements?.finalReviewSkipped`): `startsFrom()` (`src/engine/start-card.ts`) returns `"final_review"`; `startCard()` uses heading `"Ready to build?"`, button `"Start the build"`, and omits `refinement`; `startHolds()` emits `noPhasePlan` with `settle: { checkAgain: true }` (no `tab: "review"` link) and never emits `reviewStale`; `StartPage.svelte` omits the Review tab (`!atReview && !review`), so `PrdPage.svelte` opens on Models.
  - **`fast_support` start hold (`src/engine/start-card.ts`, `view/src/components/StartCard.svelte`, `view/src/components/PlanReading.svelte`):** emitted only on `source_material` and `requirements_begun` starts when `track.active === "fast"` and `track.fastSupported === null`:
    - `checking`: waiting hold `{ key: "fast_support", text: "Checking whether the installed Enso Method supports Fast…", waiting: true }` when no non-waiting `models` or `billing` hold already blocks Start.
    - `billing`: when `planWaitsForBilling` and no non-waiting `billing` hold is present, `{ key: "fast_support", text: "Approve billing in Accounts so Kiln can check whether the installed Enso Method supports Fast, or switch to Full.", settle: { accounts: true, tab: "settings", link: "Switch to Full" } }`.
    - `failed`: unless `settings.models.problem` already blocks Start for the same agent/model problem, `{ key: "fast_support", text: "Kiln couldn’t check whether the installed Enso Method supports Fast (<reason>). Read the plan again, or switch to Full.", settle: { readPlanAgain: true, tab: "settings", link: "Switch to Full" } }`.
    - Extend `StartHold["settle"]` with `readPlanAgain?: true` (rendered as a **Read again** button calling `POST /api/requirements-plan/read`) and honor `hold.settle.link` on non-repository `tab` links (scrolling to `[data-track]` on Settings). Keep `checkStartAgain()` (`POST /api/start/check`) free of LLM plan-read launches.
    - While `track.active === "fast"` and `track.fastSupported === null`, suppress Full-only *"you can start now"* / *"You can still start"* lines in `StartCard.svelte` and update `PlanReading.svelte` to Fast-accurate wording (*"Fast waits for this check to confirm the installed method supports Fast; Full can start now."* / *"Fast needs this check to confirm the installed method supports Fast. Read again, or switch to Full to start now."*). Full keeps existing wording unchanged.
- **Page Header, Run State, and Journey Bar:**
  - Shows **Track** (`Full` or `Fast`) beside Repository and Branch when starting from finished documents or on the run page (suppressed on `SessionPage` via a prop on `RunHeader`, leaving `FolderMissing`'s `FeatureHeader` unchanged; see §Design Decisions).
  - The header's **Next stop for you** and the Requirements section's progress rule account for Fast skipping early review, skipping final review when Carry on without me is set, and omitting skipped audits (`AC-PLAN-03`).
  - When `finalReviewSkipped` is true (`src/engine/run-state.ts`, `src/engine/run-view.ts`, `src/engine/run-words.ts`): `runWords()` returns `{ kind: "needs_you", label: "Needs you" }`; `reviewWaits()` returns `false`; `requirementsSection()` marks Requirements `done: true` (collapsed, `"Done"`); `neededFor()` describes the build start hold from `start.holds` / `requirements.build` (falling back to `"Settle what holds the build"`) instead of `"Your final stakeholder review"`; `markerOf()` / `markerNames()` show `"Needs you · <hold summary>"` with `target: { place: "start" }`.
- **Plan Tab:**
  - While requirements are ahead or running on Fast, lists every stage of Full's plan in order (ordered via `planSlotOf` / `withRowsBefore` with Fast `replace` coexistence per §Stage Keys, Slot Ordering, and Model Mapping on Fast). Already-completed Full-only stages (in `state.stages` or `requirementsBefore`) remain `Done` / `Done before Kiln` with their session links, runtimes, commits, feedback, and models used, and a currently running Full-only stage stays live until it finishes. Only unstarted Fast-skipped stages still ahead (`fast.stages[i].action === "skip"`, plus early review and, while Carry on without me, final review) are rendered with `state: "skipped"`, `pill: "Skipped"`, `uncounted: true`, and no `model`, and omitted from section counts and the overall progress bar (`countedStages`).
  - Active Fast stages carry their method tag (`One round`, `If it needs one`, `If there is one`) from `fast.stages[i].tag`. Next-row selection (`plannedRows`), non-skipped counts and Journey bar fill (`countedStages`), and `Change`-control / `unmatched` handling (`requirementsView`) follow §Stage Keys, Slot Ordering, and Model Mapping on Fast.
  - **Finished documents (`readFinishedRequirementsPlan` and `finishedRequirementRows`):** `readFinishedRequirementsPlan()` (`src/engine/engine.ts`) stays strictly cache-only (never launching a plan-read session). On Full (`activeTrack === "full"`), it keeps existing behavior — accepting any cached plan for the installed method fingerprint regardless of bindings version — and `finishedRequirementRows(plan)` returns `wholePlan(plan).map(before)`. On a finished Fast PRD (`!requirementsOpen`, `prdTrack.track === "fast"`):
    - **No v3 Fast-supported plan:** `readFinishedRequirementsPlan()` accepts a cached plan only when `plan.bindings?.version === BINDINGS_VERSION && plan.bindings.tracks.fastSupported === true`, continuing across fallback agents if an earlier agent holds only a v2 plan, a v3 `bindingsFailure`, or `fastSupported === false` (and clearing `finishedRequirementsPlan` on `watchRequirementsPlan()` reloads if no agent still matches). As defense in depth, `finishedRequirementRows(plan, { track: "fast", ... })` returns `[]` whenever `plan.bindings?.version !== BINDINGS_VERSION || !plan.bindings.tracks.fastSupported`. Both `requirementRows()` (`src/engine/run-facts.ts`) and `engine.start()` (`src/engine/engine.ts`) guard on `before.length > 0`, returning `undefined` (so `withRunView` falls back to the single **Requirements** · **Done before Kiln** row) and leaving `record.requirementsBefore` unset when empty.
    - **v3 plan with `fastSupported === true`:** `finishedRequirementRows(plan, { track: "fast", hasDesign, hasStakeholderReview })` builds `RequirementBefore[]` (`{ key, title, skill }`, no `Skipped` rows, rendered as `Done before Kiln`) in Full plan order:
      1. Walk `plan.stages` alongside `fast.stages`: omit every `action === "skip"` entry (including `technical-design-overview` and `autonomous-design-refinement`, even if a leftover `*-technical-design-overview.html` exists, matching §Home Screen Routing and Audits' rule for `action === "skip"` artifacts); include `action === "run"` (`fullKeys[i]`, Full title/skill) and `action === "replace"` (`trackPlanKeys` key such as `deliverable-review#1`, Fast title/skill) unless `optional === true && !hasDesign`.
      2. Omit early stakeholder review when `fast.skipsEarlyReview` is true (otherwise include `ownReview(plan, "early")` / `kiln:early` as on Full).
      3. Include at most one final stakeholder review row iff `!fast.skipsFinalReviewByDefault || hasStakeholderReview`: `ownReview(plan, "final")` if defined, otherwise `{ key: "kiln:final", title: "Final stakeholder review", skill: plan.reviewSkill.skill }`.
    - **Source of `hasDesign` and `hasStakeholderReview`:** expose all directory basenames (`directoryFiles`) from `readGitPlan()`'s existing `ls-tree` onto `StartPreview.documents` (`src/engine/completed-plan-sources.ts`, `src/engine/start-from.ts`), and pass the checkout/holding-branch directory file list from `startChecks` into `Engine` (falling back to `readdirSync` on the checkout's PRD folder when absent). Before Start, `requirementRows()` checks `technical-design.md` / `<folder>-technical-design.md` (`hasDesign`) and `<folder>-stakeholder-review.html` (`hasStakeholderReview`) against the active start source (`startPreview.documents.directoryFiles` when starting from an existing branch, otherwise the checkout/holding-branch list), updating automatically when Start From switches branches; `engine.start()` freezes `record.requirementsBefore` from the winning start source. `withRowsBefore()` orders rows via `planSlotOf(plan, key)` so Fast `replace` keys keep their slot order before Start.
- **Models Tab:**
  - **Contract extensions (`src/models/model-differences.ts`, `src/engine/models-tab.ts`):** extend `FixedRows` with optional `notOnTrack?: true` alongside `reason`, `first?`, and `fallbacks?`, and extend `ModelsRowView` with optional `notOnTrack?: string`.
  - **`notOnTrack` emission (`fixedRows()`):** whenever `activeTrack(record) === "fast"` and design refinement has not run (not completed on Full, not currently running, and not `designBefore(record)` — including finished Fast documents, during a Fast build, and during new-phases offers/acceptance), `fixedRows()` — shared by `ModelsTab.fixed()` and `recordedFixedRows()` — emits `refining_design: { reason: "Not on Fast", notOnTrack: true }` (no `first`/`fallbacks`), taking precedence over over/launch/offer reasons and `record.modelRowsOver`. If `refining_design` already ran on Full (or before Kiln via `designBefore(record)`) before switching to Fast, it keeps its truthful `Done` / `Done before Kiln` state (`canChange: false`, displaying its choices from `record.modelRowsOver.rows.refining_design`) rather than `notOnTrack`; if currently running when switched to Fast, it keeps its active live state until that session finishes and then transitions to `Done`.
  - **Comparison, provider, and save-helper exclusions (`src/models/model-differences.ts`, `src/engine/accounts.ts`):**
    - `shownKeys(own, lists, fixed)` omits rows where `fixed[row]?.notOnTrack` is true, so `differentModels()` excludes `refining_design` on Fast even when `own.changedHere` includes `"refining_design"` from an earlier Full edit (or is absent on a pre-schema-7 file).
    - `namedProviders(own, fixed)` skips `notOnTrack` rows so an agent used only by `refining_design` adds no threshold input (`table.marks`) on Fast and is excluded from `keyDiffers("thresholds", ...)` and `saveAsDefaults()` threshold writes; `tableAgents()` (`src/engine/accounts.ts`) likewise skips `row.notOnTrack` so that agent is not added to `accounts.named`.
    - `rowsChangedByFollowing()` skips `fixed[row]?.notOnTrack` rows so offline `kiln model-defaults save-as-defaults --prd` and `use-defaults --prd` never falsely refuse with `controller_unreachable` for `refining_design`.
    - `fixedReason()` and `fixedRefusal()` return `"Not on Fast"` / `"Refining the design can’t be changed now: Not on Fast."` (`409 setting_fixed`) for per-PRD saves naming `refining_design` on Fast (`POST /api/model-defaults` with `target: "this_prd"` and `kiln model-defaults set --row refining-design --prd`), while `target: "every_prd"` and global `kiln model-defaults` keep `refining_design` editable; non-row keys (`mode`, `one_model`, `fallback`, `thresholds`) lock under `fixed.pull_request.reason` once all 7 active Fast rows are fixed.
  - **Over-row snapshots and Full-choice preservation (`src/engine/models-tab.ts`, `src/models/rows-over.ts`):**
    - `keepRowsOver()` and `holdLaunching()` exclude `notOnTrack` rows so Kiln never snapshots a `notOnTrack` `refining_design` into `record.modelRowsOver.rows`; pass the excluded `notOnTrack` rows to `savedRowsOver()` so `record.modelRowsOver.all` still freezes `mode`, `oneModel`, `use`, and `thresholds` once all 7 active Fast rows are over.
    - Switching Full → Fast → Full before design refinement passes preserves an earlier `refining_design` edit in `model-settings.json` (including across edits to other Fast rows while `model-settings.json` stays in place) and re-enables the `refining_design` row via `keepRowsOver()`. Clicking **Save as my defaults** on Fast writes only active Fast differences to `model-defaults.json` (never writing the hidden `refining_design` choice or its exclusive provider's threshold) and removes `model-settings.json`; **Go back to my defaults** (and editing all active Fast rows back to match defaults) likewise removes `model-settings.json`, resetting `refining_design` to Model defaults if switched back to Full.
  - **UI rendering and Start holds (`view/src/components/ModelsTab.svelte`, `view/src/components/ModelsTable.svelte`):**
    - `ModelsTab.view()` sets `notOnTrack: "Not on Fast"` (`canChange: false`) on `table.rows.refining_design` when `fixed.refining_design?.notOnTrack` is true, and excludes `refining_design` from `plannedActivityKeys()` on Fast (so `spendingTargets()`, `neededBy()`, and `modelHolds()` never hold Start for it).
    - `ModelsTab.svelte` passes `showNotOnTrack={framed}` to `ModelsTable.svelte`. When `showNotOnTrack && view.notOnTrack`, `ModelsTable.svelte` renders **Not on Fast** in place of choices/editor (no choice problem alerts); under `mode === "one_model"`, `groups` filters out `row.notOnTrack` so no spurious **Requirements** section appears. When `framed={false}` (`FolderSetupPanel`), the **Not on Fast** display and help text are suppressed (and global `ModelDefaults` never sets `notOnTrack`, per `AC-MODELS-06`; see §Design Decisions).
  - Activity-row mapping for Fast `replace` keys, `state.designSpan` handling on switch to Fast, and omitting skipped rows from `unfinishedActivityKeys` follow §Stage Keys, Slot Ordering, and Model Mapping on Fast.

## Home Screen Routing and Audits (AC-HOME-01, AC-HOME-02)

### Fast Requirements Routing and Track Bar (AC-HOME-01)

During a repository scan (`src/home/scan.ts`), each PRD line determines its active track from `begun.settings.track ?? "full"` (for a started run, including source-started runs before a PRD exists) or `parsePrdTrackLine(prd).track` (for a hand-run PRD; `evidenceAt` parses each candidate branch's own PRD Track line and carries the winning branch's track). `evidenceFor` includes the active track in its cache key so mid-run track switches never hit a stale Full or Fast evidence cache entry.

When active track is `"fast"` and `method.plan?.bindings?.tracks.fastSupported === true`, Kiln projects a per-line Fast view (`projectFastPlan(plan)`) that preserves Full's exact `stages.length` and 0-based index space across `handRunStage`, `fast.routes`, `statusesOf`, `evidenceAt` ranking, `recordedStep`/`recordedDone`/`liveStepAt`, and `buildTrack`:

- **Projected stages and `barsOf` boundary preservation:**
  - `action: "run"`: keeps Full's `{ skill, title, reaches }`; evidence inherits Full's `done`, `underway`, and `fact` field-by-field when omitted on `fast.stages[i]`.
  - `action: "replace"`: substitutes `skill` and `title` in place, sets `reaches` to the union of `fast.stages[i].reaches` and any bar-boundary milestone (`prd_refined`, `design_ready`, `requirements_finished`) present on Full's slot, and uses only `fast.stages[i]`'s own `done`, `underway`, and `fact` (never inheriting Full's `underway` or `done`).
  - `action: "skip"`: keeps Full's `{ skill, title, reaches }` at its Full index (preserving `design_ready` on `autonomous-design-refinement` so `barsOf` keeps exact `prd` / `design` / `review_plan` boundaries and `keyOf` highlights remain valid), and sets `skipped[i] = true`.
- **Routes index space and fallback:** `fast.routes` uses Full's 0-based `{ stage: fullIndex }` indices (an empty `[]` is honored as no routes). When `fast.routes` is omitted (`undefined`), projection filters Full's `bindings.routes` to keep `{ skill, title }` targets (such as `assumptions-document-feedback` for `{name}-pending-feedback-changes.md`) and `{ stage: i }` targets only where `fast.stages[i].action === "run"` (dropping routes authored for skipped or replaced Full skills).
- **Hand-run stage evaluation (`handRunStage`):** `StageShows` adds `"skipped"`. Indices with `skipped[i] === true` record `"skipped"` without evaluating `done` or `underway`, so leftover Full artifacts neither advance `furthest` nor trigger conflicts. After routes and `underway`, advancement scans `next = furthest + 1` forward over `"skipped"` entries: if `next >= stages.length`, it returns `{ kind: "requirements_finished", done: stages.length, stages: shows }`; otherwise `{ kind: "stage", index: next, done: furthest + 1, stages: shows }` (or `unknown` if `shows[next] === "unbound"`). Because the method leaves no pre-`phase-split` marker for "no design needed," a reviewed Fast PRD with no technical design and no phase plan names `technical-design-writing-standards` next; with `technical-design.md` it names `review-technical-design`, and after design review it jumps over skipped stages directly to `phase-split`; once `phase-split` is done without a technical design, `furthest` lands on `phase-split` and returns `requirements_finished`.
- **Progress track (`statusesOf` and `buildTrack`):** Add `FAST_SKIPS = "Skipped on Fast."` beside `METHOD_SKIPS` and optional `skipReasons?: readonly (string | undefined)[]` on `TrackInput.requirements` (falling back to `METHOD_SKIPS`). In `statusesOf`, evaluate each index in order:
  1. `ran.has(i) || reviewMade(i)` → `"done"` (matching both projected and Full keys/skills at slot `i` so work finished before a Full↔Fast switch stays done);
  2. `skipped[i]` → `"skipped"` with `FAST_SKIPS` (before `shows`, `evidence.pending`, `covered`, and `frontier`, so Fast-skipped steps show `"Skipped on Fast."` immediately and `at: "frontier"` skips past them);
  3. `bypassed(i)` (bar 1 with `designAbsent`, widened to `(buildFrom || wholeNext || phased || begun?.requirements?.phase === "final_review") && !hasDesign`) → `"skipped"` with `METHOD_SKIPS`;
  4. remaining existing rules (`shows[i] === "not_done"` behind `frontier` → `"skipped"` with `METHOD_SKIPS`).

When a hand-run (unstarted) PRD has `trackLine.track === "fast"` and `method.plan?.bindings?.tracks.fastSupported === false` while still in requirements, `requirementsNext` / `handRunStage` returns `unknown` — carrying the last fact established from Full evidence / repository documents and the reason `"This PRD is on Fast, which requires updating the installed Enso Method."`, omitting the skill name and progress-track next-step highlight while keeping completed stages filled (`HOME-001`). A started Kiln run on Full continues to follow its own run record (`begun.settings.track`).

### Fast Audit Counting on Hand-Run Phased PRDs (AC-HOME-02)

Whole builds, started Kiln runs, and existing Full hand-run behavior (`track` absent or `"full"`, including rejecting `refactor(...)` commits after a clean delivery audit) keep their existing rules unchanged (started Fast runs already carry `deliveryLimit: 1, testLimit: 0` or the person's overrides in their audit loop limits in force).

Home, Start (finished documents), and Continue (finished run's branch) continue to share `handRunStanding()` → `handRunAudits()`, which operates solely on Git history and `parsePrdTrackLine(prd)` and therefore honors Fast audit counting independently of `fastSupported` (`HOME-001`). For a **hand-run phased Fast PRD** (`trackLine.track === "fast"`):

- **Limits:** `maxDelivery = trackLine.extraAudits?.deliveryLimit ?? 1`; `wantsTest = trackLine.extraAudits?.testAudit === true`; `effectiveWantsTest = wantsTest || input.wantsTestOverride === true`.
- **Default test status:** when `!effectiveWantsTest`, Test audit is `{ status: "skipped", reason: METHOD_SKIPS }` at every scan state (while phases are open, while Delivery audit is `to_come`, and if `unchangedElsewhere` returns `false`), unless a finished run's `0`-limit settings already mark it `TURNED_OFF`.
- **Counting delivery verdicts:** collect all commits in `own` matching `scoped(c) && DELIVERY_VERDICT.test(c.subject)`, newest first, that qualify as whole-PRD verdicts: `atVerdict.phased` is true and every open leaf `L` in `atVerdict.leaves` (its `completionRoots`) is a delivery-audit completion phase — either newly introduced in `verdict` (absent from `verdict^` and without a conflicting `addedBy` marker such as `stakeholder_feedback`, `test_audit`, or `implement_from_discovery`) or marked `**Added by delivery audit:**` in its preamble and not already open at an earlier verdict. Let `verdict` be the newest qualifying verdict (round `verdicts.length`).
- **Delivery audit evaluation (when every eligible leaf at `tip` is closed):**
  1. **Clean verdict (Case 1):** `!VERDICT_GAPS.test(verdict.subject)`, `completionRoots.length === 0`, every leaf in `input.leaves` was already in `atVerdict.leaves` (or, when `effectiveWantsTest` and `testRecorded` covers it, a closed leaf marked `**Added by test audit:**`), and no non-test/non-audit build change occurred after `verdict` (unless covered by `testRecorded` when `effectiveWantsTest` is true). Delivery audit is `done` with `verdict = auditCommit(verdict)` and `baseline = verdict`.
  2. **Capped after completion phases (Case 2):** `VERDICT_GAPS.test(verdict.subject)` and `verdicts.length >= maxDelivery`:
     - **Round-specific completion phase membership:** `closedAtVerdictIds` are the closed leaves in `atVerdict.leaves` (including completion phases from earlier rounds when `maxDelivery > 1`). Every eligible leaf `L` in `input.leaves` must be in `closedAtVerdictIds`, or equal to / a split descendant (`isAncestorOf`) of a `rootId` in `completionRoots` with no conflicting `addedBy` marker (or, when `effectiveWantsTest` and covered by `testRecorded`, marked `**Added by test audit:**`). Every `rootId` in `completionRoots` must still exist in `structureOf(planAtTip)` (deleted completion phases fail). Any non-completion phase added after `verdict` (`**Added by stakeholder feedback:**`, `**Added by implement-from-discovery:**`, or unmarked) fails Case 2 (`delivery: to_come`).
     - **Settling commits (closed, cancelled, or zero added):** collect every leaf `P` in `structureOf(planAtTip)` matching or descending from `completionRoots` (both closed and cancelled). For each `P`, find the newest commit in `afterVerdict` that transitioned `P` into its closed or cancelled state (checking `P`'s file and any split ancestor's file up to `rootId` for ancestor cancellation). If `completionRoots` is empty (0 added completion phases), `settlingCommits = [verdict]`; otherwise `settlingCommits` is the set of those settling commits (failing if any cannot be found).
     - **Post-close commits and `refactor-pass` handling:** read `afterBaseline = commitsIn(git, cwd, [tip, ...settlingCommits.map(c => '^' + c.sha), '^' + verdict.sha, ...notShared])` (handling both linear and parallel/merged completion branches). Compute `builtMarkdown` from `own` outside `afterBaseline`, and check new external Markdown notes against `baseline.sha` (the newest commit in `settlingCommits`). Let `hasClosedCompletion` be true iff at least one completion leaf under `completionRoots` is closed (not cancelled) at `tip`. A commit in `afterBaseline` is an allowed completion-phase `refactor-pass` commit iff `hasClosedCompletion` is true, `scoped(c)` is true, `/^refactor\(/i.test(c.subject)` matches, and `!c.files.some(inFolder)`. When `completionRoots` is empty or every completion phase was cancelled (`!hasClosedCompletion`), no `refactor(...)` commit is exempted.
     - If `!effectiveWantsTest` (or no `testRecorded` exists after `baseline`): every commit in `afterBaseline` must be either an allowed `refactor-pass` commit, an `auditRecord`, or have `!changesBuild(c)`. If so, Delivery audit is `done`; advance `baseline` to the newest commit among `settlingCommits` and any allowed `refactor-pass` commits.
  3. **Otherwise:** Delivery audit is `to_come`.
- **Test audit (`effectiveWantsTest === true`):**
  - Search `afterBaseline` (after all `settlingCommits` and any allowed pre-test `refactor-pass` commits) for `testRecorded`: newest commit touching `${directory}/test-audit.md`, or else newest `scoped(c) && /test audit/i.test(c.subject)` commit.
  - Read `afterTest = commitsIn(git, cwd, [tip, '^' + testRecorded.sha, ...notShared])`, applying strict `changesBuild` with **no** `refactor(...)` exemption.
  - If `testRecorded` exists and `!afterTest.some(changesBuild)`: Delivery audit stays `done` even if commits between `baseline` and `testRecorded` modified implementation files or built `**Added by test audit:**` completion phases, and Test audit is `done` (`recordedBy = auditCommit(testRecorded)`) when `/^\*\*Status:\*\*\s*Done\b/m.test(input.testAudit)` matches, or `to_come` while remediation is in progress.
- **Multi-repo staleness (`unchangedElsewhere`) and hand-run pickup:**
  - Effective staleness cutoff `since`: `testRecorded.committedAt` when `effectiveWantsTest && testRecorded` (no `refactor` exemption), otherwise `baseline.committedAt`. In Case 2 with `hasClosedCompletion && !testRecorded`, pass `allowRefactorScopes = scopes` to `unchangedElsewhere`.
  - `HandRunStanding.delivery` carries `verdict` (for `CountedAuditResult` / `byHandText` display per `AC-HAND-02`) and `baseline` (for the staleness cutoff). `captureCountedAudits` continues snapshotting `HEAD` at Start/Continue so later edits committed during the Kiln run trigger normal currentness checks.
- **Finished runs carrying settings over to hand-run work (`AC-HAND-03` agreement with Continue and Start):** whenever a finished run (`begun?.completedAt !== undefined`) reads hand-run audits on a branch — whether on its own branch with phases added since (`addedSinceRun`, `copy.kind === "run_branch"`) or on a newer `holding` branch cut after merge (`copy.kind === "holding"`) — Continue carries over `loopSettings(begun.settings)` (`newAcceptance`, `continueLabel`, `countedOnBranch`). To keep Home, Continue, and Start in exact agreement:
  - Add optional `wantsTestOverride?: boolean` to `HandRunStandingInput` (appended to `standingKey` as `"\0test"` when `true`, so `handRunStandingRead` and `cached()` stay separate from default Track-line reads), `handRunAudits`, and `handRunAt`. Inside `handRunAudits`, evaluate test audits using `effectiveWantsTest = wantsTest || input.wantsTestOverride === true`.
  - Pass `wantsTestOverride: true` when `loopSettings(record.settings).testLimit > 0` from Home (`src/home/scan.ts`, when `begun?.completedAt` is set), Continue (`countedOnBranch` in `src/engine/finished-start-from.ts`), and Start (`engine.handRunAudits` in `src/engine/engine.ts`). Thus if a finished Fast run enabled test audit in Settings (`testLimit > 0`) while the PRD's Track line omits it, Home shows Test audit owed (or Done if a qualifying hand-run `test-audit.md` `Done` exists after `baseline`) and Continue credits that hand-run test audit or runs `test_audit`, never falsely showing **Ready to merge**.
  - Broaden `scan.ts`'s finished-run `0`-limit check from `addedSinceRun` to `!!begun?.completedAt` using `finishedLimits = loopSettings(begun.settings)`: any kind with `limit === 0` maps to `{ status: "skipped", reason: TURNED_OFF }` in both the `handRun` result and the non-`handRun` fallback (open phases or `auditsPending`), so turning off `deliveryLimit` or `testLimit` on a finished run stays Skipped on both `run_branch` and `holding` branches, and a finished Fast run with `testLimit > 0` keeps Test audit `to_come` while added phases are open. When `testLimit === 0` on a PRD whose Track line adds a test audit, `wantsTestOverride` is omitted (not forced `false`) so a hand-run test audit following the Track line still protects the delivery audit while both Home (`TURNED_OFF`) and Continue (`countedWithin`) skip Test audit.
  - `maxDelivery` always comes from the PRD's Track line (`trackLine.extraAudits?.deliveryLimit ?? 1`, per `AC-HOME-02`) with no Settings override: if a finished Fast run has `deliveryLimit >= 2` while the Track line allows `1`, a capped hand-run delivery audit is credited by `countedOnBranch` as `counted_by_hand` (`effectiveAudit.outcome === "passed"`, current at `HEAD`), so Continue's `auditNext` skips `delivery_audit` and moves on to `test_audit` or `final_delivery`, matching Home; if `deliveryLimit === 1` while the Track line allows `2`, 1 gap-finding audit leaves `delivery: to_come` on Home and uncounted in Continue, so both run `delivery_audit`.

When both audits are `done` or `skipped` and every eligible phase is closed, the audits are settled and the home screen makes the merge the next step.

### Skipped-Final-Review Build Hold on Home

When a Fast run pauses in `final_review` with `finalReviewSkipped: true`, the home scanner classifies it as `"needs_you"` rather than `"review"`:

- `RunLine` (`src/control/run-line.ts`) adds `final_review_skipped?: true` and `build_hold?: string` (the first non-waiting build hold or `startRefusal`).
- `scan.ts` `facts()` sets `reviewReady: false` and `stoppedAtNeedsYou: true` whenever `finalReviewSkipped` is true (live via `live.line?.final_review_skipped || record?.requirements?.finalReviewSkipped`; offline via `running.requirements?.finalReviewSkipped`), so `place.ts` places the item in `"needs_you"` (`"Needs you"`).
- `scan.ts` formats `needsWords` from `probe?.line?.build_hold` (live) or `begun?.requirements?.finalBuildRefusal` (offline), falling back to `"The build couldn’t start automatically. Open it to settle what holds the build."`.

## Interfaces

`POST /api/settings`, `POST /api/track-notice`, `kiln settings`, `Snapshot.track.canChange`, `Snapshot.track.notice.canGoBackToFast`, `StartCard.track`, and offline `kiln status` / `kiln settings` all derive editability from the same `requirementsAhead` / shared `atFinalReview(record)` (`src/control/review-repositories.ts`) predicate (`canGoBackToFast = notice.kind === "moved_to_full" && track.canChange`), ensuring live and offline views never diverge during final-review feedback, Recheck, or feedback-sent-back pauses.

### HTTP

All routes keep existing token and same-origin checks.

| Route | Change |
|---|---|
| `POST /api/settings` | Accepts optional `track` (`"full" \| "fast"`) and `waitAtFinalReviewOnFast` (`boolean`). Before Start, applies directly through `changeSettings()`; during a run (`startedAt !== undefined`), routes `track` and `waitAtFinalReviewOnFast` (alongside other settings) through `legacyControl("settings", ...)`, sharing `settingsInstructionRefusal()` and `applySettings()` with the CLI (§Control Journal). Always allows switching to `"full"` while requirements are ahead and not setting up; refuses switching to `"fast"` with 409 `setting_fixed` on `unsupported` (`"Fast requires updating the installed Enso Method."`), `failed` (naming the read failure and **Read again**), or started-run `checking` (`"Kiln is still checking whether the installed Enso Method supports Fast. Try again once the plan read finishes."`), and refuses Track or Final stakeholder review changes with 409 `setting_fixed` and the row's reason when fixed or setting up. |
| `POST /api/track-notice` | New (`src/server/local-server.ts`). Body `{ action: "switch_to_fast" \| "stay_on_full" \| "keep_full" \| "go_back_to_fast" }`. Routes through `legacyControl("settings", { track_notice_action })`, handled in `applyInLane()` via `applyTrackNotice()` with one atomic `saveApplied("settings")` write to enforce identical serialization, refusals, and receipts as the CLI (§Control Journal): answers `{ ok: true }`, 409 `control_unavailable` when no matching notice is open, or 409 `setting_fixed` when `switch_to_fast` / `go_back_to_fast` fails `trackRefusal("fast")` (`keep_full` stays valid at `final_review`). |
| `POST /api/settings-defaults` | Existing `{ action: "save" \| "go_back", revision }` routes to Fast defaults when active track is Fast and Full defaults when Full. |
| `POST /api/start` | Omits the refinement-confirmation requirement on finished Fast documents (`AC-CARD-04`). In `engine.start()`, before setting `settingUp = true` (after `modelsProblem`) and again after `refreshBilling(true)` / `spendingHold()`, when `this.requirementsOpen && activeTrack === "fast"`: (1) reconcile against latest `planFile()` — if `fastSupported === false` just landed, run `reconcileTrackWithPlan()` and refuse this Start with HTTP 409 `{ ok: false, reason: "The installed Enso Method doesn’t support Fast, so Kiln switched this PRD to Full. Review the settings and press <Start button> again." }` so a Fast-intended click never silently starts Full; (2) otherwise if `fastSupportHold()` returns a hold (`checking`, `billing`, or `failed`), refuse with HTTP 409 `{ ok: false, reason: hold.text }`. Full starts and finished-documents starts never wait on `fastSupported`. |
| `POST /api/build/start`, `POST /api/feedback`, `POST /api/feedback/after` | Omit the refinement-confirmation requirement whenever active track is Fast — covering Fast final stakeholder reviews (`POST /api/build/start`) and build-after-feedback flows (`POST /api/feedback`, `POST /api/feedback/after`) (AC-CARD-04). `POST /api/build/start` at `final_review` never holds on `fastSupported`. When paused in `final_review` with `finalReviewSkipped: true`, `POST /api/feedback` is refused with 409 `feedback_unavailable` (`"Requirements finished without a final stakeholder review. Settle what holds the build, then run kiln start-build."`) and `POST /api/feedback/after` remains refused (`afterFinalFeedback === undefined`). |
| `POST /api/model` | `checkStageModelChange()` (`src/engine/engine.ts`) matches against all non-`build` rows in `requirementsView` before checking `state === "skipped"`. Targeting a requirements stage row whose state is `"skipped"` on Fast (such as `autonomous-design-refinement#1`, `technical-design-overview#1`, `kiln:early`, or `kiln:final` while Carry on without me is set) is refused with HTTP 409 (`"<row.title> is skipped on Fast; there is nothing to change."`, matching the `409` for `row.state === "done"`). The HTTP 422 unknown-stage message (`Stages: ...`) omits `state === "skipped"` rows so only non-skipped stages (including active Fast `replace` keys such as `deliverable-review#1`) are listed. Fast `replace` rows (`deliverable-review#1`) are accepted by `checkStageModelChange()` and `changeStageModel()`, storing per-PRD overrides or `"default"` under `modelChoices.stages["deliverable-review#1"]` and remembering `skills["deliverable-review"]` (deleting `modelChoices.stages["deliverable-review#1"]` in `recommended` mode) when `remember: true`. |
| `GET /api/control/v1/settings` | New (`src/control/server.ts`, gated on capability `"fast_track"`). Serves `settingsProjection(work, engine, engine.environment)` directly from the live engine — applying track-aware `followSavedSettings()` on a cloned record without running Git folder checks, session history scans, or full snapshot assembly — returning `state: "current"` and `observed_at`. |
| `GET /stakeholder-review`, `GET /technical-design-overview` | Return 404 when `!review` or `finalReviewSkipped` (`src/server/local-server.ts`). |

### Snapshot

| Field | Holds |
|---|---|
| `requirements` (`RequirementsView`) | Adds `finalReviewSkipped?: true`. When `finalReviewSkipped` is true, `requirementsView()` (`src/engine/snapshot.ts`) omits `atReview`, `reviewPages`, and `review`. `view.build` population is hoisted outside `if (review && engine.reviewStop)` so `view.build` populates whenever `engine.reviewStop === "final"` (with `refinementConfirmation: "not_needed"` and no `reviewStale`). |
| `track` | `{ active: "full" \| "fast", recommended?: "full" \| "fast", reasons?: string, canChange: boolean, fixedReason?: string, fastSupported: boolean \| null, heldAgainstFull: boolean, noPrd: boolean, finalReview: "wait" \| "carry_on" \| "skipped" \| "done" \| null, loopsByTrack: { full: AuditLoopSettings, fast: AuditLoopSettings }, comparison: TrackComparisonRow[], notice?: TrackNoticeView }` |
| `track.notice` | `{ kind: "fast_offer" \| "moved_to_full", at: string, reasons?: string, summary: string, canGoBackToFast: boolean }` |
| `start.track` | Track block for the start card (active track, badge flag, line text/prefix, fixed flag, Change track visibility) |
| `start.summary` | Structured 5-line **This run** summary (`requirements`, `build`, `audits`, `waitsForYou`, `skipped`) replacing the flat `settings` list |
| `start.refinement` | Omitted whenever `track.active === "fast"` |
| `settingsRows.track` | Track row state and defaults header label (`"These are your defaults for Fast. A change saves right away, for this PRD only."` when `standing === "defaults"` on Fast) |
| `plan.sections[requirements].rows[]` | Skipped Fast rows (`state: "skipped"`, `uncounted: true`, no `model`) and method tags (`One round`, `If it needs one`, `If there is one`) |
| `modelsTab.table.rows.refining_design` | Gains `notOnTrack?: "Not on Fast"` when active track is Fast and design refinement has not run (and is not currently running / not `designBefore(record)`) |

### Command Line (AC-CLI-01, AC-CLI-02, AC-CLI-03)

Controller advertises feature `"fast_track"`. Commands targeting a controller lacking `"fast_track"` refuse with `instance_incompatible`.

- **Shared track projection (online and offline):**
  - **Online (`engine` present):** `statusProjection()` (`GET /api/control/v1/status`) reads `track` from live `Snapshot.track` (falling back to live engine track state if `folder_missing` or snapshot assembly fails); `GET /api/control/v1/settings` runs `settingsProjection(work, engine, engine.environment)` directly from the live engine without Git folder checks, session history scans, or full snapshot assembly.
  - **Offline (`engine` absent, shared by offline `kiln status` and offline `kiln settings`):** one pure private-state projection over `work.record`, `inspection-view.json` (`cached(work)`), and `requirements-plan.json` (`planPath(work.root)` via `privateJson()`, never calling `resolveSkill()`/`methodOf()` or re-parsing the PRD from Git):
    - `active`: `record.settings.track ?? "full"`.
    - `recommended` / `reasons`: `record.prdTrack?.recommended ?? null` and `record.prdTrack?.reasons ?? null` (never re-parsed from Git offline; `null` on pre-schema-39 or pre-PRD records).
    - `held_against_full`: `record.settings.fastHeldAgainstFull === true`.
    - `fast_supported`: `null` when `!record.requirements || record.requirements.phase === "closed"`. While `record.requirements` is open (`phase !== "closed"`): (1) if `record.requirements.planFingerprint` is set and `requirements-plan.json` holds any agent's entry for that fingerprint with `bindings?.version === 3`, use `plan.bindings.tracks.fastSupported` (`true` or `false`); (2) else fall back to `cache?.snapshot.track?.fastSupported ?? null` from matching `inspection-view.json`; (3) else `null`.
    - `can_change` / `fixed_reason`: let `requirementsAhead = !!record.requirements && record.requirements.phase !== "closed" && !atFinalReview(record)` using the shared pure `atFinalReview(record)` helper (`src/control/review-repositories.ts`). If `!requirementsAhead`: `can_change = false`, `fixed_reason = active === "fast" ? "Fast, set when the PRD was written" : "Full, set when the PRD was written"`. Else if `fast_supported === false`: `can_change = false`, `fixed_reason = "Fast requires updating the installed Enso Method."`. Else `can_change = true`, `fixed_reason = null`.
    - `final_review`: `null` on Full or when `!record.requirements`; on Fast with `record.requirements`, `"skipped"` if `finalReviewSkipped` is set or (`phase === "closed"` and `review?.kind !== "final"`), `"done"` if `phase === "closed"` and `review?.kind === "final"`, `"wait"` if `atFinalReview(record)`, else `settings.waitAtFinalReviewOnFast === true ? "wait" : "carry_on"`.
    - `notice` / `track_notice`: from `record.requirements?.trackNotice` (`null` when absent): `{ kind, at, reasons: notice.reasons ?? null, can_go_back_to_fast: notice.kind === "moved_to_full" && can_change, actions }`, where `actions` is `can_change ? ["switch_to_fast", "stay_on_full"] : ["stay_on_full"]` for `fast_offer` and `can_go_back_to_fast ? ["keep_full", "go_back_to_fast"] : ["keep_full"]` for `moved_to_full`.
- **`kiln status [<PRD-path>] [--json]`:**
  - `--json` adds top-level `track`, populated through the shared online/offline projection above (including `folder_missing` and unreachable/incompatible offline fallbacks, with `facts.state: "stale"` on offline reads); `--detail full`'s `settings` object also includes `track` and (when non-null) `final_review`:
    ```json
    {
      "active": "fast",
      "recommended": "fast",
      "reasons": "The search and filter are settled...",
      "can_change": true,
      "fixed_reason": null,
      "fast_supported": true,
      "held_against_full": false,
      "final_review": "carry_on",
      "notice": {
        "kind": "fast_offer",
        "at": "2027-01-02T05:00:00.000Z",
        "reasons": "...",
        "can_go_back_to_fast": false,
        "actions": ["switch_to_fast", "stay_on_full"]
      }
    }
    ```
  - Text output displays `Track: Fast` (or `Full`), recommendation and reasons when present, fixed state when locked, and any active offer/move notice with the exact `kiln settings` commands to answer it.
  - `requirements.rows` continues exposing skipped Fast stages with `state: "skipped"` and no `model` field (rendered as `<title> · skipped` in text mode and preserved by `offlineView`).
  - When paused in `final_review` with `finalReviewSkipped: true` (`src/control/waiver-facts.ts`, `src/control/projection.ts`, `src/control/client.ts`):
    - `--json` reports `requirements.finalReviewSkipped: true`, `requirements.build`, `review_repositories`, `track.final_review: "skipped"`, omits `requirements.review`/`reviewPages`/`atReview`, and marks `feedback` and `resume` unavailable in `controls`.
    - Text output prints `"Needs you: build start is held (final stakeholder review skipped on Fast)."` plus build hold lines / `startRefusal` (and `reviewText` for multi-repo holds) instead of stakeholder-review text.
    - Inventory (`kiln status` with no PRD path) increments `counts.needs_you` instead of `counts.waiting` when `state === "final_review"` and `requirements.finalReviewSkipped === true`.
- **`kiln settings <PRD-path>`:**
  - Read mode (`src/control/client.ts`):
    - When `owner.state === "reachable" && owner.features?.includes("fast_track")`, fetches `GET /api/control/v1/settings` (`state: "current"`).
    - When `owner.state === "reachable"` without `"fast_track"` (older live controller), keeps the existing local-record read (`state: "current"`).
    - When `owner.state === "stopped"`, runs `settingsProjection(work, undefined, context.env)` (`state: "stale"`, `observed_at: work.observedAt`) after track-aware `followSavedSettings()` on a cloned record.
    - `--json` `data` adds `track`, `track_recommended`, `track_reasons`, `track_can_change`, `track_fixed_reason`, `fast_supported`, `held_against_full`, `final_review` (string on Fast requirements runs, `null` otherwise), and `track_notice` (object or `null`).
    - Text mode appends `Track: ...`, `Final stakeholder review: ...` (when non-null), and any active `track_notice` with its `kiln settings` answer commands **after** `loopLimitsLead`'s existing block (preserving existing text-prefix contracts).
  - All writes (`--save-as-defaults`, `--back-to-defaults`, `--track`, `--final-review`, `--track-notice`, loop flags) require a live controller (`controller_unreachable` offline), execute through `SettingsTab.useDefaults()` or the `settings` control journal (`Engine.changeSettings()` / `applyTrackNotice()`, §Control Journal), and (with `--only-if-status-matches` and `--command-id`) add:
    - `--track full|fast`
    - `--final-review wait|carry_on` (also accepting `carry-on`, normalized to `final_review: "carry_on"` in control inputs and JSON)
    - `--track-notice switch-to-fast|stay-on-full|keep-full|go-back-to-fast` (normalized to underscore `track_notice_action` values `switch_to_fast`, `stay_on_full`, `keep_full`, `go_back_to_fast`; must stand alone with no other setting flags)
  - `--save-as-defaults` and `--back-to-defaults` follow the active track's defaults rules (`AC-FAST-07`), allowing `0` for `--test-audit-loops` when saving Fast defaults.
- **`kiln start-build` and `kiln feedback`:**
  - On Fast, `kiln start-build` and `kiln feedback --start-build` succeed without `--refinement-confirmed` (accepting it harmlessly if passed), and `kiln start-build` at `final_review` never holds on `fastSupported`. On Full, preserve the existing `--refinement-confirmed` requirement.
  - When paused in `final_review` with `finalReviewSkipped: true`, **all** `kiln feedback` calls (plain, `--start-build`, `--stop-again`) are refused with `feedback_unavailable` (`"Requirements finished without a final stakeholder review. Settle what holds the build, then run kiln start-build."`), while `kiln start-build` remains available once holds are settled.
- **`kiln model --stage`:**
  - Routes through `checkStageModelChange()` at admission (`src/control/server.ts`), so targeting a skipped Fast stage refuses with HTTP 409, exit code `3`, and `code: "control_unavailable"` (`"<row.title> is skipped on Fast; there is nothing to change."`).
  - Targeting an unknown stage (including an unrun replaced key such as `autonomous-prd-refinement#1` on Fast) refuses with exit code `2` and `code: "target_not_found"`, omitting `state === "skipped"` rows from the `Stages:` list.
  - `kiln model --stage deliverable-review#1` (with `--agent`/`--model`, `--use-default`, or `--remember`) works identically to any Full stage.
- **`kiln model-defaults --prd`:**
  - Because `recordedFixedRows()` (`src/engine/models-tab.ts`) marks `refining_design` as `{ reason: "Not on Fast", notOnTrack: true }` whenever `activeTrack(work.record) === "fast"` and design refinement has not run (not completed on Full, not currently running, and not `designBefore(work.record)`), both online and offline `kiln model-defaults set --row refining-design --prd <PRD-path>` are refused with `setting_fixed` (`"Refining the design can’t be changed now: Not on Fast."`), matching `POST /api/model-defaults` (`target: "this_prd"`). Global `kiln model-defaults set --row refining-design` (without `--prd`) stays editable.
  - Online and offline `kiln model-defaults save-as-defaults --prd` and `use-defaults --prd` share `differentModels()`, `namedProviders()`, and `rowsChangedByFollowing()`: on Fast, `notOnTrack` `refining_design` never triggers offline `controller_unreachable`, is never written to `model-defaults.json`, and returns `nothing_to_save` if it was the only difference.
  - Read mode (`kiln model-defaults --prd <PRD-path>`) keeps `ModelDefaultsView` JSON unchanged and renders `Refining the design: Not on Fast` in `modelDefaultsText(view, fixed)` when `fixed.refining_design?.notOnTrack` is true.
- **Guides and contracts (`AC-CLI-03`):**
  - Update the command contracts, built-in CLI help, `README.md`, and `docs/kiln-command-line-and-bot-control.md`.

#### Control Journal (`settings` Instructions)

- **Input schema, flag conflicts, and receipts (`src/control/loop-text.ts`, `src/control/client.ts`, `src/control/commands.ts`, `src/state/records.ts`):**
  - Add `track`, `final-review`, and `track-notice` to `SETTING_FLAGS` (keeping `--save-as-defaults` and `--back-to-defaults` standalone), and add `track`, `final_review`, and `track_notice_action` to `validateInstruction()`'s `settings` allowlist (gated on capability `"fast_track"`).
  - Both `client.ts` and `validateInstruction()` enforce that `track_notice_action` stands alone with no other setting flags (`invalid_input`, exit 2).
  - `ControlSettingsEcho` (`src/state/records.ts`) and `validReceipt()` (`src/control/commands.ts`) accept optional `track`, `final_review`, and `track_notice_action` while preserving backward compatibility with older receipts.
- **Admission and target-track validation (`src/engine/engine.ts`, `src/control/server.ts`):**
  - `settingsInstructionRefusal()` returns `{ code: "setting_fixed" | "control_unavailable"; reason: string } | undefined` (shared with `changeSettings()` and `applyTrackNotice()`).
  - For `track_notice_action`: refuse with `control_unavailable` when no matching notice is open (`fast_offer` for `switch_to_fast` / `stay_on_full`; `moved_to_full` for `keep_full` / `go_back_to_fast`), and refuse `switch_to_fast` / `go_back_to_fast` with `setting_fixed` when `trackRefusal("fast")` fails (`keep_full` stays valid at `final_review`).
  - For regular `settings` inputs: validate `inputs.track` first (`"full"` allowed whenever requirements are ahead and not setting up; `"fast"` additionally requires `fastSupported` not `unsupported` / `failed` / started-run `checking`), then evaluate every accompanying row (`final_review`, `wait_at_early_review`, loop limits, optional steps) against `settingsTab.refusal(rowsNamed(...), targetTrack)` with `targetTrack = inputs.track ?? activeTrack(record)`. Thus `--track fast --final-review wait` from Full and `--track full --wait-at-early-review off` from Fast (before early review passes) are admitted, while `--track full --final-review wait` and `--track fast --wait-at-early-review on|off` are refused with `setting_fixed`.
- **Atomic application order (`src/engine/engine.ts`, `src/server/local-server.ts`):**
  - In `applySettings()`, keep `track` and `waitAtFinalReviewOnFast` on `change` so the `earlyMerges`, `steps`, and `loops` early-return fast paths never bypass them (and update `auditLoopsByTrack[activeTrack]` in the `loops`-only fast path as well).
  - Complete all validation (`loopLimitErrors`, `checking`, `billing.busy`, `phasesRun`, `earlyChoice`, `fixedBases`) before mutating `record`.
  - Apply mutations in order:
    1. Track switch (`auditLoopsByTrack[oldTrack]` snapshot if `startedAt`, or `record.ownTrack = true` if `!startedAt`; `settings.track`, target track's loaded `auditLoops`, `fastHeldAgainstFull`, clear `trackNotice`, `designSpan` / `inserted` / cursor rules).
    2. `waitAtFinalReviewOnFast` and remaining `change` fields.
    3. `loops` merged onto the post-switch `loopSettings(record.settings)` and recorded in `auditLoopsByTrack[activeTrack]` (so partial `--track fast --delivery-audit-loops 2` yields Fast's `2/0`, never Full's `2/4`).
    4. `steps`.
    5. `settingsTab.note(named)`.
    6. One atomic `saveApplied("settings")` write.
  - During a run (`startedAt !== undefined`), `POST /api/settings` routes `track` and `waitAtFinalReviewOnFast` through `legacyControl("settings", ...)` and `POST /api/track-notice` routes through `legacyControl("settings", { track_notice_action })`, handled in `applyInLane()` via `applyTrackNotice()` with one atomic `saveApplied("settings")` write.
- **Crash recovery (`settledByRecord()`, `src/engine/engine.ts`):**
  - `runtimeControlSettings(inputs?)` adds `track`, optional `final_review` (on Fast requirements runs), and optional `track_notice_action` (from the active instruction in `saveApplied("settings")` and `applyInLane()`).
  - In `settledByRecord()` for `case "settings":`:
    1. If `inputs.track_notice_action` is present, return `marked ? undefined : notApplied("Kiln stopped before the track notice action was saved.")` — an interrupted notice write settles `not_applied` cleanly instead of sticking as a held `indeterminate` instruction, while a post-save crash (`marked`) settles `completed` with `controlApplied.settings`.
    2. Add `"track"` and `"final_review"` to `writes`'s second group, and if `!marked && ("track" in inputs || "final_review" in inputs)` return `notApplied("Kiln stopped before the settings were saved. They are as they were.")` before the `!writes.some(differs)` check so an interrupted no-op `--track` or `--final-review` never sticks as `indeterminate`; when `marked` is true and all `writes` match `runtimeControlSettings()`, returning `undefined` settles `completed` via `persisted.controlApplied`.

## Data Models

### PRD Record (`schemaVersion: 39`)

All timestamps are UTC ISO 8601 (`Z`).

| Field | Type / Holds |
|---|---|
| `prdTrack` | `PrdTrackLine & { commit?: string }` (top-level so finished-documents PRDs and requirements runs share one persisted reading; populated at enrollment and refreshed after every requirements/feedback session and recheck) |
| `ownTrack` | `true` (optional; set when the person explicitly chooses Full or Fast before Start so pre-Start PRD re-reads keep `settings.track`; validated as `undefined \| true` on load; cleared on `start()`, `adoptBuild`, `fastSupported === false` reconciliation, and `kiln reset`) |
| `settings.track` | `"full" \| "fast"` (optional; absent reads as `"full"`) |
| `settings.waitAtFinalReviewOnFast` | `boolean` (optional; absent/false = Carry on without me) |
| `settings.auditLoopsByTrack` | `{ full?: Partial<AuditLoopSettings>; fast?: Partial<AuditLoopSettings> }` (optional; per-field overrides remembered per track for edited limits, Track-line `extraAudits` until cleared, and started-run snapshots on track switch; validated on load so every present value satisfies `validLimit`) |
| `settings.fastHeldAgainstFull` | `true` (optional; set when Fast is held against a Full recommendation per AC-LIVE-03) |
| `requirements.stages[].track` | `"full" \| "fast"` (optional; recorded on `RequirementsStage` at launch; absent reads as `"full"` for pre-existing records) |
| `requirements.fastResumeCursor` | `number` (optional; Fast cursor saved when a Fast → Full auto-move or user switch rewinds `state.cursor`; remapped on plan update, consumed on Full → Fast switch, and cleared when a non-review Full stage settles, standing becomes unknown, or requirements finish) |
| `requirements.fastOfferSeen` | `true` (optional; set once the newly drafted PRD's Fast offer has been observed so dismissing it with **Stay on Full** never re-shows it on later stages) |
| `requirements.trackNotice` | `{ kind: "fast_offer" \| "moved_to_full"; at: string; reasons?: string }` (active banner; deleted when answered/cleared) |
| `requirements.finalReviewSkipped` | `true` (optional; set when Fast reached `requirements_finished` under Carry on without me and paused on a build start hold without a stakeholder review; deleted when build start transitions `phase` to `"closed"`) |

**Migration on load:** records saved at schema `<= 38` load with `settings.track` absent (interpreted as `"full"`), leaving all existing in-flight and finished runs untouched.

### `settings-defaults.json` (`schemaVersion: 2`)

```json
{
  "schemaVersion": 2,
  "waitAtEarlyReview": true,
  "phasesRun": { "choice": "one_at_a_time" },
  "auditLoops": { "deliveryLimit": 4, "testLimit": 4 },
  "fastAuditLoops": { "deliveryLimit": 1, "testLimit": 0 },
  "resumeAfterUsageLimit": true,
  "keepAwake": true
}
```

- Schema `1` and `2` files are both readable; schema `1` files load with shipped `fastAuditLoops` (`{ deliveryLimit: 1, testLimit: 0 }`). Saves write `schemaVersion: 2`.
- Validation: `fastAuditLoops.deliveryLimit` is an integer `>= 1`; `fastAuditLoops.testLimit` is an integer `>= 0`.
- Files with `schemaVersion > 2` are refused as written by a newer Kiln (`canReplace: false`), matching existing behavior.

### `requirements-plan.json`

Retains `schemaVersion: 1`. Each cached `RequirementsPlan` upgrades `bindings.version` from `2` to `3` (`BINDINGS_VERSION = 3`), stores track metadata inside `PlanBindings`, and versions `plan.bindingsFailure` via optional `PlanFailure.version`:

```
PlanBindings (version: 3):
  version: 3
  stages: StageEvidence[]
  routes: PlanRoute[]
  tracks: { fastSupported: false } | { fastSupported: true; fast: FastTrackPlan }

PlanFailure:
  reason: string
  at: string                       // UTC ISO 8601 timestamp
  ranOn?: PlanRanOn
  version?: number                 // set to BINDINGS_VERSION (3) on plan.bindingsFailure; omitted on file.failures
```

`bindingsSettled(plan)` holds iff `plan.bindings?.version === BINDINGS_VERSION || plan.bindingsFailure?.version === BINDINGS_VERSION`. Older entries with `bindings` absent or `bindings.version < 3` (including entries carrying a prior-version or unversioned `bindingsFailure`) are unsettled and trigger one upgrade-in-place refresh through `takePlanLock` and billing checks in both the requirements engine and the home scanner.

### Runtime Projection and Home Line Contracts

| Type / Component | Contract Change |
|---|---|
| `StartHold` (`src/engine/start-card.ts`) | Extends `settle` with `readPlanAgain?: true` (rendered as a **Read again** button calling `POST /api/requirements-plan/read`) and honors `settle.link` on non-repository `tab` links (scrolling to `[data-track]` on Settings). |
| `RequirementsView` (`src/engine/snapshot.ts`) | Adds `finalReviewSkipped?: true`; omits `atReview`, `reviewPages`, and `review` when true while still populating `view.build` whenever `engine.reviewStop === "final"` (`refinementConfirmation: "not_needed"`, no `reviewStale`). |
| `RunLine` (`src/control/run-line.ts`) | Adds `final_review_skipped?: true` and `build_hold?: string` (first non-waiting hold or `startRefusal`). |

### Phase Plan and Hand-Run Audit Contracts

| Component | Contract Change |
|---|---|
| `src/plan/phase-document.ts` (`PhaseDocument`, `readPhaseDocument`) & `src/plan/phase-plan.ts` (`PlannedPhase`, `toPlannedPhase`) | Parse optional preamble `addedBy?: "delivery_audit" \| "test_audit" \| "stakeholder_feedback" \| "implement_from_discovery"`. |
| `src/requirements/commit-reads.ts` (`leavesAt`) | Return `{ phased, leaves, structure }` using `structureOf(plan)`. |
| `src/home/audits.ts` (`handRunAudits`, `unchangedElsewhere`) | Extend `handRunAudits` input with optional `track?: PrdTrackLine`, `wantsTestOverride?: boolean`, `structure?: readonly PlannedPhase[]`, and `leavesAt` returning optional `structure`; evaluate test audits with `effectiveWantsTest = wantsTest || input.wantsTestOverride === true`; return `{ ...AuditSteps, verdict?, baseline?, recordedBy?, testRecordedAt?, allowRefactorScopes? }`. Extend `unchangedElsewhere` with optional `allowRefactorScopes?: ReadonlySet<string>`. |
| `src/home/hand-run-standing.ts` (`HandRunStandingInput`, `HandRunStanding`, `handRunStanding`, `handRunStandingRead`) | Add optional `wantsTestOverride?: boolean` to `HandRunStandingInput` (appended to `standingKey` as `"\0test"` when `true`, keeping `handRunStandingRead` and `cached()` separate from default Track-line reads, and forwarded to `handRunAudits`). Extend `HandRunStanding.delivery` with optional `baseline?: AuditCommit` alongside `verdict?: AuditCommit`, and extend `HandRunStanding.test` to allow `{ status: "skipped"; reason: string }`. Parse `PrdTrackLine` from `showAt(git, cwd, tip, prdFile)` inside `cached(standingKey(input), ...)`, pass `baseline`/`testRecordedAt` and `allowRefactorScopes` to `unchangedElsewhere`, and keep `test: { status: "skipped", reason: METHOD_SKIPS }` on Fast `!effectiveWantsTest` across all scan states. |
| `src/home/scan.ts` | Pass `wantsTestOverride: true` to `handRunStanding` / `handRunStandingRead` when `begun?.completedAt` is set and `loopSettings(begun.settings).testLimit > 0` (omitting it when `testLimit === 0`). Broaden the finished-run `0`-limit `TURNED_OFF` check from `addedSinceRun` to `!!begun?.completedAt` using `finishedLimits = loopSettings(begun.settings)` across both the `handRun` result and the non-`handRun` fallback (open phases or `auditsPending`). Preserve `found.test` (including `{ status: "skipped", reason }`) instead of stripping `reason`, and return `test: { status: "skipped", reason: METHOD_SKIPS }` in the non-`handRun` fallback only for a hand-run Fast PRD with `!effectiveWantsTest` (keeping Test audit `to_come` while added phases are open when a finished Fast run has `testLimit > 0`). |
| `src/engine/counted-audits.ts` (`handRunAt`), `src/engine/finished-start-from.ts` (`countedOnBranch`), & `src/engine/engine.ts` (`handRunAudits`) | Add optional `wantsTestOverride?: boolean` to `handRunAt` (forwarded to `handRunStanding`), and pass `wantsTestOverride: true` when `loopSettings(record.settings).testLimit > 0` from `countedOnBranch` and `engine.handRunAudits` (leaving it omitted when `testLimit === 0` so Track-line test audits still protect delivery audit while `countedWithin` skips Test audit). |

## Integration Points

- Reads the installed Enso Method skills folder through the existing plan-read session and `using-the-enso-method` entry skill.
- Reads PRD headers, phase preamble `addedBy` markers, and scoped audit/completion commit history from Git repositories and worktrees via existing Git helpers.
- Communicates with local running Kiln controllers over the loopback HTTP API and durable control journal.

## Changes to Earlier Designs

- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §What Kiln Knows About the Method, §The Requirements Plan, §Stage Sessions, §The Two Reviews (AC-NOTE-01, AC-NOTE-02, AC-EARLY-01 to 05, AC-FINAL-01 to 03), and §Starting the Build (AC-FINAL-04 to 06) (adds the PRD `**Track:**` line, Fast stage mapping in `kiln-plan`, holding Fast requirements starts until the method plan confirms Fast support, `Track:` in session prompts, Fast cursor matching, skipping early/final reviews and auto-starting the build on Fast, and omitting refinement confirmation on Fast).
- Replaces in part: `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md`, §The Bar and the Header, §The Start Page, §Settings, §The Person's Defaults, §Models, §The Plan (AC-PLAN-01, AC-PLAN-02, AC-PLAN-03, AC-PLAN-04), §Interfaces, and §Data Models (adds Track to the page header, start card, Settings tab, and `settings-defaults.json` schema 2; replaces the flat settings list with the five-line **This run** summary; shows Fast's skipped stages and tags on Plan; marks `Refining the design` as `Not on Fast` on Models).
- Replaces in part: `docs/changes/kiln-home-next-step/kiln-home-next-step-technical-design.md`, §Reading the method and the repository, §Phase membership and audit decisions, and §The home list contract (evaluates Fast requirements routes and marks skipped stages on the home track; evaluates hand-run phased Fast delivery and test audits against the Track line).
- Replaces in part: `docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-technical-design.md`, §Counting Audits Run by Hand (AC-HAND-01 to 03) (extends `handRunStanding`, `handRunAudits`, `counted-audits.ts`, and `finished-start-from.ts` with Fast's capped delivery-audit counting — recording the delivery audit's own `verdict` commit for display while measuring post-close staleness from `baseline` or `testRecorded` with optional scoped completion-phase `refactor(...)` exemption, carrying finished-run `testLimit > 0` via `wantsTestOverride`, and skipping Test audit with `METHOD_SKIPS` when `!effectiveWantsTest`).
- Replaces in part: `docs/changes/kiln-linked-documents/technical-design.md`, §Following Links (AC-LINK-01, AC-LINK-02), and `docs/changes/kiln-development-deployments/kiln-development-deployments-technical-design.md`, §Evidence and Completion (allows an absent `technical-design.md` when the governing PRD's Track line puts it on Fast).
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §CLI and Help Contracts and §Status, Conversations and Handoff (adds `track` to `kiln status`, `--track` / `--final-review` / `--track-notice` to `kiln settings`, and Fast confirmation-free `kiln start-build` / `kiln feedback --start-build`).
- Replaces in part: `docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md`, §What the Person Can Change (AC-LIST-02 to 04, AC-HOLD-02 and 03, AC-SETUP-04) and §Starting the Build (AC-SETUP-01 to 04) (when Fast auto-starts the build under Carry on without me and no repository needs an answer, Kiln sets up the named repositories without stopping at final review; if a repository needs an answer, Kiln pauses in `final_review` with `finalReviewSkipped: true`).
- Replaces in part: `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-technical-design.md`, §Settings (AC-CHOICE-01, AC-CHOICE-02) (Fast starts at 1 delivery / 0 test audit loops, or saved Fast defaults / Track-line counts, instead of 4 / 4).
- Replaces in part: `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-technical-design.md`, §A Limit of 0 (AC-ZERO-01 to 03) (on Fast, `0` test audit loops is the built-in starting default and is savable in `settings-defaults.json` schema 2, while `0` delivery audit loops remains per-PRD only).

## Delivery

- **After the build:**
  1. Add user-facing `CHANGELOG.md` entries under `## [Unreleased]` (`Added` / `Changed` + `### Highlights`).
  2. Prepare a **minor** release (`npm run release:prepare -- minor`) because this adds public functionality with additive record/defaults migrations, and verify with `npm run test:release`.
  3. Merge the feature branch to `develop`, then release through the repository's GitHub Actions workflow when approved.

## Criteria Coverage

| Criterion | Covered by |
|---|---|
| AC-METHOD-01 | §Reading the PRD's Track Line |
| AC-METHOD-02 | §Learning Both Tracks From the Installed Method |
| AC-METHOD-03 | §Passing Track to Requirements Sessions |
| AC-METHOD-04 | §Learning Both Tracks From the Installed Method (`fastSupport` states); §Initial Track and Audit Limits; §Start Card, Page Header, Plan Tab, and Models Tab (`fast_support` start hold); §Interfaces (`HTTP`, `Command Line`) |
| AC-TRACK-01 | §Settings Tab and Separate Fast Defaults |
| AC-TRACK-02 | §Reading the PRD's Track Line; §Settings Tab and Separate Fast Defaults (recommendation callout and badge) |
| AC-TRACK-03 | §Design Decisions (`auditLoopsByTrack`); §Settings Tab and Separate Fast Defaults (live comparison table) |
| AC-TRACK-04 | §Initial Track and Audit Limits |
| AC-TRACK-05 | §Switching Tracks and Mid-Run Banners; §Fast Requirements Execution and Build Start (early-review continue label) |
| AC-CARD-01 | §Start Card, Page Header, Plan Tab, and Models Tab (`start.track`); §Interfaces (`Snapshot`) |
| AC-CARD-02 | §Start Card, Page Header, Plan Tab, and Models Tab (`start.summary` five-line **This run**); §Interfaces (`Snapshot`) |
| AC-CARD-03 | §Start Card, Page Header, Plan Tab, and Models Tab (Page Header); §Design Decisions |
| AC-CARD-04 | §Fast Requirements Execution and Build Start (Refinement confirmation); §Interfaces (`HTTP`, `Command Line`) |
| AC-FAST-01 | §Learning Both Tracks From the Installed Method; §Fast Requirements Execution and Build Start (including optional technical design) |
| AC-FAST-02 | §Fast Requirements Execution and Build Start (Early and final stakeholder review); §Skipped-Final-Review Build Hold; §Skipped-Final-Review Build Hold on Home; §Settings Tab and Separate Fast Defaults |
| AC-FAST-03 | §Initial Track and Audit Limits; §Design Decisions (`auditLoopsByTrack`); §Fast Requirements Execution and Build Start (Build and audits) |
| AC-FAST-04 | §Fast Requirements Execution and Build Start (Build and audits) |
| AC-FAST-05 | §Existing Code; §Fast Requirements Execution and Build Start (Build and audits) |
| AC-FAST-06 | §Initial Track and Audit Limits; §Settings Tab and Separate Fast Defaults |
| AC-FAST-07 | §Settings Tab and Separate Fast Defaults; §Data Models (`settings-defaults.json`); §Command Line |
| AC-PLAN-01 | §Start Card, Page Header, Plan Tab, and Models Tab (Plan Tab); §Stage Keys, Slot Ordering, and Model Mapping on Fast; §Switching Tracks and Mid-Run Banners (cursor advancement); §Interfaces (`HTTP` `POST /api/model`, `Command Line` `kiln model --stage`) |
| AC-PLAN-02 | §Start Card, Page Header, Plan Tab, and Models Tab (Models Tab); §Design Decisions (excluding `refining_design` from Fast start holds); §Command Line (`kiln model-defaults --prd`) |
| AC-PLAN-03 | §Start Card, Page Header, Plan Tab, and Models Tab (Page Header, Run State, and Journey Bar) |
| AC-LIVE-01 | §Switching Tracks and Mid-Run Banners (`fast_offer` and Banner actions); §Interfaces (`HTTP`, `Snapshot`, `Command Line`) |
| AC-LIVE-02 | §Switching Tracks and Mid-Run Banners (`moved_to_full` and Banner actions); §Interfaces (`HTTP`, `Snapshot`, `Command Line`) |
| AC-LIVE-03 | §Passing Track to Requirements Sessions; §Switching Tracks and Mid-Run Banners (`fastHeldAgainstFull`) |
| AC-HOME-01 | §Fast Requirements Routing and Track Bar |
| AC-HOME-02 | §Fast Audit Counting on Hand-Run Phased PRDs |
| AC-CLI-01 | §Command Line (`kiln status`) |
| AC-CLI-02 | §Command Line (`kiln settings`, `kiln start-build`, `kiln feedback`); §Control Journal |
| AC-CLI-03 | §Command Line (Guides and contracts) |

## Open Questions

None.
