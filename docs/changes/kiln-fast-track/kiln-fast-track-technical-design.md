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
| Excluding `refining_design` from Fast model readiness | Whenever a PRD is on Fast, mark `refining_design` as `Not on Fast` on the Models tab, exclude it from model-change counts, and exclude it from planned activity keys (route and billing start holds) | A Fast run never runs design refinement (AC-PLAN-02); a missing agent or billing hold on that row alone must not block starting a Fast run |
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

**When Track can change:** while `record.requirements` exists and requirements are not finished (`phase` is `"stages"` or `"early_review"`), not setting up, and `fastSupported !== false` (switching to `"full"` is always allowed while requirements are ahead and not setting up; switching to `"fast"` is refused on `unsupported`, `failed`, or started-run `checking` per §Learning Both Tracks From the Installed Method and §Interfaces). Once requirements finish (`phase === "final_review"` or `"closed"`, or starting from finished documents), Track is fixed (`canChange: false`, reason `"Full, set when the PRD was written"` or `"Fast, set when the PRD was written"`).

**Switching tracks:**

1. Before Start, `settings.auditLoopsByTrack[oldTrack]` already holds every explicitly edited or `extraAudits`-seeded field; after Start (`startedAt !== undefined`), snapshot current `loopSettings(settings)` into `settings.auditLoopsByTrack[oldTrack]`.
2. Set `settings.track = newTrack`.
3. Load `settings.auditLoops` as `{ ...trackDefaults(saved, newTrack), ...settings.auditLoopsByTrack?.[newTrack] }` and call `followAgain(read)`.
4. Update `settings.fastHeldAgainstFull`: set `true` when switching to `fast` while `prdTrack?.recommended === "full"`; clear it when switching to `full`.
5. Clear any open `requirements.trackNotice` (`fast_offer` or `moved_to_full`).
6. Track mutations (`POST /api/settings`, `POST /api/track-notice`, `kiln settings --track fast`, `kiln settings --track-notice ...`) remain pure `settings` control actions and never call `leaveRequirementsReview()`. Switching to Fast clears `state.designSpan` once no `design_ready` stage is running and clears `state.inserted` if it names a Fast-skipped skill; a user-driven Fast → Full switch between stages rewinds `state.cursor` per the cursor rules below. If a requirements stage session is currently running, let it finish untouched and apply the new track at that stage boundary; if the run is paused at `early_review`, keep it paused until the person continues or sends feedback (SWITCH-002). In both cases, the requirements driver reads the updated `settings.track` for review eligibility, the next stage's `Track:`/`Holds:` prompt, and Fast's auto-start rule.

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
   - `switch_to_fast` (valid only when `trackNotice.kind === "fast_offer"` and Track can change): switches the track to `fast` and closes the banner (without calling `leaveRequirementsReview()` if paused at `early_review`, per SWITCH-002). When `fast_offer` is displayed on the `early_review` page, its skipped summary omits the already-reached early review and lists only what Fast still skips from that point.
   - `stay_on_full` (valid only when `trackNotice.kind === "fast_offer"`): clears `trackNotice`.
   - `keep_full` (valid when `trackNotice.kind === "moved_to_full"`, including at `final_review`): clears `trackNotice`.
   - `go_back_to_fast` (valid only when `trackNotice.kind === "moved_to_full"` and requirements are still ahead — refused once at `final_review` per AC-TRACK-05 and AC-LIVE-02): sets `settings.fastHeldAgainstFull = true`, switches back to `fast` (restoring `auditLoopsByTrack.fast`), and closes the banner.
   - Starting the build clears any remaining `moved_to_full` notice.

**Cursor advancement and warning handling across tracks (`AC-PLAN-01`):**

Each launched `RequirementsStage` records optional `track?: "full" | "fast"` (absent reads as `"full"` for pre-existing records). At settlement (`settleRequirementsStage`), after re-reading the PRD's `**Track:**` line and applying any auto-move, let `runTrack = stage.track ?? "full"` and `nextTrack = activeTrack(record)`:

- **Matching `ran` and expected-stage warnings (`src/requirements/rows.ts`):** `reportPlaces` matches `report.ran` against `runTrack`'s effective stages, and `expected` is resolved from `runTrack`'s effective next non-skipped stage at `pos` (`plannedNext` on `runTrack`, not raw `plan.stages[pos]`). A stage that ran what it was launched to run never emits `"The session ran X where the plan had Y next."` even when the track changed mid-session or at settlement, while genuine unexpected stages still warn. Settlement key reassignment resolves `firstSkill` against `runTrack`'s effective keys so a `kiln:next` Fast session running `deliverable-review` receives `deliverable-review#1`, never `autonomous-prd-refinement#1`.
- **Suppressing `"Passed …"` for Fast skips and optionals:** whenever `runTrack === "fast"` or `nextTrack === "fast"`, indices where `fast.stages[i]` has `action === "skip"` or (`action === "run"` && `optional === true`) are excluded from `"Passed …"` notices.
- **Fast → Full (`runTrack === "fast"`, `nextTrack === "full"`):**
  - **Method auto-move:** `advanceCursor` searches Full's `plan.stages` from `from = ranAt + 1` first; if not found, it searches Full's `plan.stages` from index `0`, preferring the first matching index whose Full key is not already completed in `state.stages` (falling back to the first matching index from `0`), with `passed = []` and no `state.inserted`. Pure Full runs (`runTrack === "full"`, `nextTrack === "full"`) keep the existing `from` / `pos` search so feedback-sent-back still uses `state.inserted`.
  - **User-driven Fast → Full switch (in Settings between stages, or mid-session while the running Fast stage was unaware):** rewind `state.cursor` to the earliest index `i < state.cursor` whose Full key is not completed in `state.stages` or `requirementsBefore` and where `fast.stages[i]` is `action === "skip"`, or (`action === "replace"` && `!hasRequirementsDesign()`), or (`action === "run"` && `optional` && `!hasRequirementsDesign()`). If a user switched to Full mid-`deliverable-review` with no design yet and the unaware Fast session reported `milestones: [prd_refined]`, strip `prd_refined` from standing so Full runs `autonomous-prd-refinement` before holding early review.
- **Full → Fast mid-run:**
  - **Between stages:** `plannedNext` on Fast skips over `action === "skip"` indices and maps `action === "replace"` to `deliverable-review#1`; if `state.inserted` names a Fast-skipped skill, clear it.
  - **Mid-session (`runTrack === "full"`, `nextTrack === "fast"`):** `ran` and `expected` match Full (`runTrack`), and early review is skipped (`stopAt = undefined` on Fast). When looking up `report.next.skill` on `nextTrack = "fast"`, if it does not match a Fast active skill from `from`, look it up in Full's `plan.stages` from `from` (then `pos`):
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
  - Editable state renders the optional recommendation callout (or no-PRD callout on source material; omitted on written PRD with no recommendation), the Full (**More to work out, or more at risk**) and Fast (**Clear, low-risk changes**) selectable column headers with the **Recommended** badge and top-to-bottom active-column highlight, the 9-row comparison table (**PRD review**, **Early stakeholder review**, **Technical design**, **Technical design overview**, **Design refinement**, **Final stakeholder review**, **Build, review and test**, **Delivery audit**, **Test audit**) driven from live settings and each track's live/remembered audit loop limits, and the quiet note beneath it.
  - On Full, **Early stakeholder review** set to **Carry on without me** still displays a check mark with **Carries on without you**. Any audit limit at `0` displays a dash and **Skipped** in that track's column only.
  - Fixed state renders one row: **Full, set when the PRD was written** or **Fast, set when the PRD was written**.
- **Where Kiln stops for you:**
  - On Fast, `settingRows()` checks active and past `requirements.early` states (`"here"`, `"working"`, `"refreshing"`, `"before"`, `"passed"`, as well as `requirements.before`) before applying Fast's `"Skipped on Fast"` fallback, so an active or already-completed early review keeps its truthful label (such as `"Waiting for you now"` or `"Done"`) after switching to Fast (SWITCH-002), while `early_review` remains excluded from Fast `differentSettings` so Full's saved `waitAtEarlyReview` is untouched.
  - On Fast, `final_review` is editable (`true` = Wait for me, `false` = Carry on without me) while requirements are ahead; once requirements are done without it — including when paused in `phase = "final_review"` with `finalReviewSkipped: true`, where `requirementsStanding()` (`src/engine/setting-moments.ts`) sets `final: "skipped"` — `setting-rows.ts` renders **Final stakeholder review** as `"Skipped on Fast"` (fixed) rather than `"Waiting for you now"` (or `"Done"` if Wait for me ran).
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
    5. `skipped`: every stage of the full process left out by Fast (omitting already-past requirements stages once requirements are done, such as on finished documents), `0` audit limits, or turned-off phase steps — or `Nothing`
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
  - While requirements are ahead or running on Fast, lists every stage of Full's plan in order (ordered via `planSlotOf` / `withRowsBefore` with Fast `replace` coexistence per §Stage Keys, Slot Ordering, and Model Mapping on Fast), marking stages where `fast.stages[i].action === "skip"` (plus early review and, while Carry on without me, final review) with `state: "skipped"`, `pill: "Skipped"`, `uncounted: true`, and no `model`.
  - Active Fast stages carry their method tag (`One round`, `If it needs one`, `If there is one`) from `fast.stages[i].tag`. Next-row selection (`plannedRows`), active-only counts and Journey bar fill (`countedStages`), and `Change`-control / `unmatched` handling (`requirementsView`) follow §Stage Keys, Slot Ordering, and Model Mapping on Fast.
  - On finished documents (`requirementsBefore`), Requirements lists only the stages that actually ran (filtered to Fast's active stages when the PRD is on Fast, omitting technical design and design review when no technical design file exists), marked `Done before Kiln`.
- **Models Tab:**
  - Whenever a PRD's active track is Fast (including finished Fast documents and during a Fast build), the `refining_design` row carries `notOnTrack: "Not on Fast"` (`canChange: false`), renders **Not on Fast** in place of choices/editor, is excluded from PRD model-change counts and Save/Go back comparisons, and is excluded from `plannedActivityKeys()` (so `spendingTargets()`, `neededBy()`, and `modelHolds()` never hold Start for it). Switching back to Full before design refinement passes restores its editable state and preserved choice. The **Not on Fast** display applies only on the active PRD's start and run pages (suppressed when `framed={false}` in `FolderSetupPanel`, while global `ModelDefaults` has no active PRD per `AC-MODELS-06`; see §Design Decisions).
  - Activity-row mapping for Fast `replace` keys, ignoring `state.designSpan` while on Fast, and omitting skipped rows from `unfinishedActivityKeys` follow §Stage Keys, Slot Ordering, and Model Mapping on Fast.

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

- **Limits:** `maxDelivery = trackLine.extraAudits?.deliveryLimit ?? 1`; `wantsTest = trackLine.extraAudits?.testAudit === true`.
- **Default test status:** when `!wantsTest`, Test audit is `{ status: "skipped", reason: METHOD_SKIPS }` at every scan state (while phases are open, while Delivery audit is `to_come`, and if `unchangedElsewhere` returns `false`), unless a finished run's `addedSinceRun` settings already mark it `TURNED_OFF`.
- **Counting delivery verdicts:** collect all commits in `own` matching `scoped(c) && DELIVERY_VERDICT.test(c.subject)`, newest first, that qualify as whole-PRD verdicts: `atVerdict.phased` is true and every open leaf `L` in `atVerdict.leaves` (its `completionRoots`) is a delivery-audit completion phase — either newly introduced in `verdict` (absent from `verdict^` and without a conflicting `addedBy` marker such as `stakeholder_feedback`, `test_audit`, or `implement_from_discovery`) or marked `**Added by delivery audit:**` in its preamble and not already open at an earlier verdict. Let `verdict` be the newest qualifying verdict (round `verdicts.length`).
- **Delivery audit evaluation (when every eligible leaf at `tip` is closed):**
  1. **Clean verdict (Case 1):** `!VERDICT_GAPS.test(verdict.subject)`, `completionRoots.length === 0`, every leaf in `input.leaves` was already in `atVerdict.leaves` (or, when `wantsTest` and `testRecorded` covers it, a closed leaf marked `**Added by test audit:**`), and no non-test/non-audit build change occurred after `verdict` (unless covered by `testRecorded` when `wantsTest` is true). Delivery audit is `done` with `verdict = auditCommit(verdict)` and `baseline = verdict`.
  2. **Capped after completion phases (Case 2):** `VERDICT_GAPS.test(verdict.subject)` and `verdicts.length >= maxDelivery`:
     - **Round-specific completion phase membership:** `closedAtVerdictIds` are the closed leaves in `atVerdict.leaves` (including completion phases from earlier rounds when `maxDelivery > 1`). Every eligible leaf `L` in `input.leaves` must be in `closedAtVerdictIds`, or equal to / a split descendant (`isAncestorOf`) of a `rootId` in `completionRoots` with no conflicting `addedBy` marker (or, when `wantsTest` and covered by `testRecorded`, marked `**Added by test audit:**`). Every `rootId` in `completionRoots` must still exist in `structureOf(planAtTip)` (deleted completion phases fail). Any non-completion phase added after `verdict` (`**Added by stakeholder feedback:**`, `**Added by implement-from-discovery:**`, or unmarked) fails Case 2 (`delivery: to_come`).
     - **Settling commits (closed, cancelled, or zero added):** collect every leaf `P` in `structureOf(planAtTip)` matching or descending from `completionRoots` (both closed and cancelled). For each `P`, find the newest commit in `afterVerdict` that transitioned `P` into its closed or cancelled state (checking `P`'s file and any split ancestor's file up to `rootId` for ancestor cancellation). If `completionRoots` is empty (0 added completion phases), `settlingCommits = [verdict]`; otherwise `settlingCommits` is the set of those settling commits (failing if any cannot be found).
     - **Post-close commits and `refactor-pass` handling:** read `afterBaseline = commitsIn(git, cwd, [tip, ...settlingCommits.map(c => '^' + c.sha), '^' + verdict.sha, ...notShared])` (handling both linear and parallel/merged completion branches). Compute `builtMarkdown` from `own` outside `afterBaseline`, and check new external Markdown notes against `baseline.sha` (the newest commit in `settlingCommits`). Let `hasClosedCompletion` be true iff at least one completion leaf under `completionRoots` is closed (not cancelled) at `tip`. A commit in `afterBaseline` is an allowed completion-phase `refactor-pass` commit iff `hasClosedCompletion` is true, `scoped(c)` is true, `/^refactor\(/i.test(c.subject)` matches, and `!c.files.some(inFolder)`. When `completionRoots` is empty or every completion phase was cancelled (`!hasClosedCompletion`), no `refactor(...)` commit is exempted.
     - If `!wantsTest` (or no `testRecorded` exists after `baseline`): every commit in `afterBaseline` must be either an allowed `refactor-pass` commit, an `auditRecord`, or have `!changesBuild(c)`. If so, Delivery audit is `done`; advance `baseline` to the newest commit among `settlingCommits` and any allowed `refactor-pass` commits.
  3. **Otherwise:** Delivery audit is `to_come`.
- **Test audit (`wantsTest === true`):**
  - Search `afterBaseline` (after all `settlingCommits` and any allowed pre-test `refactor-pass` commits) for `testRecorded`: newest commit touching `${directory}/test-audit.md`, or else newest `scoped(c) && /test audit/i.test(c.subject)` commit.
  - Read `afterTest = commitsIn(git, cwd, [tip, '^' + testRecorded.sha, ...notShared])`, applying strict `changesBuild` with **no** `refactor(...)` exemption.
  - If `testRecorded` exists and `!afterTest.some(changesBuild)`: Delivery audit stays `done` even if commits between `baseline` and `testRecorded` modified implementation files or built `**Added by test audit:**` completion phases, and Test audit is `done` (`recordedBy = auditCommit(testRecorded)`) when `/^\*\*Status:\*\*\s*Done\b/m.test(input.testAudit)` matches, or `to_come` while remediation is in progress.
- **Multi-repo staleness (`unchangedElsewhere`) and hand-run pickup:**
  - Effective staleness cutoff `since`: `testRecorded.committedAt` when `wantsTest && testRecorded` (no `refactor` exemption), otherwise `baseline.committedAt`. In Case 2 with `hasClosedCompletion && !testRecorded`, pass `allowRefactorScopes = scopes` to `unchangedElsewhere`.
  - `HandRunStanding.delivery` carries `verdict` (for `CountedAuditResult` / `byHandText` display per `AC-HAND-02`) and `baseline` (for the staleness cutoff). `captureCountedAudits` continues snapshotting `HEAD` at Start/Continue so later edits committed during the Kiln run trigger normal currentness checks.

When both audits are `done` or `skipped` and every eligible phase is closed, the audits are settled and the home screen makes the merge the next step.

### Skipped-Final-Review Build Hold on Home

When a Fast run pauses in `final_review` with `finalReviewSkipped: true`, the home scanner classifies it as `"needs_you"` rather than `"review"`:

- `RunLine` (`src/control/run-line.ts`) adds `final_review_skipped?: true` and `build_hold?: string` (the first non-waiting build hold or `startRefusal`).
- `scan.ts` `facts()` sets `reviewReady: false` and `stoppedAtNeedsYou: true` whenever `finalReviewSkipped` is true (live via `live.line?.final_review_skipped || record?.requirements?.finalReviewSkipped`; offline via `running.requirements?.finalReviewSkipped`), so `place.ts` places the item in `"needs_you"` (`"Needs you"`).
- `scan.ts` formats `needsWords` from `probe?.line?.build_hold` (live) or `begun?.requirements?.finalBuildRefusal` (offline), falling back to `"The build couldn’t start automatically. Open it to settle what holds the build."`.

## Interfaces

### HTTP

All routes keep existing token and same-origin checks.

| Route | Change |
|---|---|
| `POST /api/settings` | Accepts optional `track` (`"full" \| "fast"`) and `waitAtFinalReviewOnFast` (`boolean`). Before Start, applies directly through the engine settings validator; during a run (`startedAt !== undefined`), routes through the durable `settings` control action. Always allows switching to `"full"` while requirements are ahead and not setting up; refuses switching to `"fast"` with 409 `setting_fixed` on `unsupported` (`"Fast requires updating the installed Enso Method."`), `failed` (naming the read failure and **Read again**), or started-run `checking` (`"Kiln is still checking whether the installed Enso Method supports Fast. Try again once the plan read finishes."`), and refuses Track or Final stakeholder review changes with 409 `setting_fixed` and the row's reason when requirements are done or setting up. |
| `POST /api/track-notice` | New. Body `{ action: "switch_to_fast" \| "stay_on_full" \| "keep_full" \| "go_back_to_fast" }`. Routes through the durable `settings` control action (`track_notice_action`) to enforce identical serialization and receipts as the CLI; answers `{ ok: true }` or 409 with reason when no matching notice is open or Track is fixed, and refuses `switch_to_fast` / `go_back_to_fast` with 409 `setting_fixed` on `unsupported`, `failed`, or started-run `checking`. |
| `POST /api/settings-defaults` | Existing `{ action: "save" \| "go_back", revision }` routes to Fast defaults when active track is Fast and Full defaults when Full. |
| `POST /api/start` | Omits the refinement-confirmation requirement on finished Fast documents (`AC-CARD-04`). In `engine.start()`, before setting `settingUp = true` (after `modelsProblem`) and again after `refreshBilling(true)` / `spendingHold()`, when `this.requirementsOpen && activeTrack === "fast"`: (1) reconcile against latest `planFile()` — if `fastSupported === false` just landed, run `reconcileTrackWithPlan()` and refuse this Start with HTTP 409 `{ ok: false, reason: "The installed Enso Method doesn’t support Fast, so Kiln switched this PRD to Full. Review the settings and press <Start button> again." }` so a Fast-intended click never silently starts Full; (2) otherwise if `fastSupportHold()` returns a hold (`checking`, `billing`, or `failed`), refuse with HTTP 409 `{ ok: false, reason: hold.text }`. Full starts and finished-documents starts never wait on `fastSupported`. |
| `POST /api/build/start`, `POST /api/feedback`, `POST /api/feedback/after` | Omit the refinement-confirmation requirement whenever active track is Fast — covering Fast final stakeholder reviews (`POST /api/build/start`) and build-after-feedback flows (`POST /api/feedback`, `POST /api/feedback/after`) (AC-CARD-04). `POST /api/build/start` at `final_review` never holds on `fastSupported`. When paused in `final_review` with `finalReviewSkipped: true`, `POST /api/feedback` is refused with 409 `feedback_unavailable` (`"Requirements finished without a final stakeholder review. Settle what holds the build, then run kiln start-build."`) and `POST /api/feedback/after` remains refused (`afterFinalFeedback === undefined`). |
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
| `modelsTab.table.rows.refining_design` | Gains `notOnTrack?: "Not on Fast"` when active track is Fast |

### Command Line (AC-CLI-01, AC-CLI-02, AC-CLI-03)

Controller advertises feature `"fast_track"`. Commands targeting a controller lacking `"fast_track"` refuse with `instance_incompatible`.

- **`kiln status [<PRD-path>] [--json]`:**
  - `--json` adds top-level `track`:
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
  - Text output displays `Track: Fast` (or `Full`), recommendation and reasons when present, fixed state when locked, and any active offer/move notice with the exact `kiln settings` commands to answer it. Offline reads project from the saved record and inspection cache with the existing `stale` marking.
  - When paused in `final_review` with `finalReviewSkipped: true` (`src/control/waiver-facts.ts`, `src/control/projection.ts`, `src/control/client.ts`):
    - `--json` reports `requirements.finalReviewSkipped: true`, `requirements.build`, `review_repositories`, `track.final_review: "skipped"`, omits `requirements.review`/`reviewPages`/`atReview`, and marks `feedback` and `resume` unavailable in `controls`.
    - Text output prints `"Needs you: build start is held (final stakeholder review skipped on Fast)."` plus build hold lines / `startRefusal` (and `reviewText` for multi-repo holds) instead of stakeholder-review text.
    - Inventory (`kiln status` with no PRD path) increments `counts.needs_you` instead of `counts.waiting` when `state === "final_review"` and `requirements.finalReviewSkipped === true`.
- **`kiln settings <PRD-path>`:**
  - Read mode works online and offline (via track-aware `followSavedSettings()` on a cloned record), printing and returning `track`, `track_recommended`, `track_can_change`, `final_review` (on Fast), and active `track_notice`.
  - All writes (`--save-as-defaults`, `--back-to-defaults`, `--track`, `--final-review`, `--track-notice`, loop flags) require a live controller (`controller_unreachable` offline), execute through `SettingsTab.useDefaults()` / `Engine.changeSettings()` with identical refusals, and (with `--only-if-status-matches` and `--command-id`) add:
    - `--track full|fast` (switching to `full` is always allowed while requirements are ahead and not setting up; switching to `fast` is refused with 409 `setting_fixed` on `unsupported`, `failed`, or started-run `checking`)
    - `--final-review wait|carry_on` (also accepting `carry-on` on the CLI, normalized to `final_review: "carry_on"` in control inputs and JSON; accepted only on Fast while requirements are ahead; refused otherwise with `setting_fixed`)
    - `--track-notice switch-to-fast|stay-on-full|keep-full|go-back-to-fast` (must stand alone with no other setting flags, like `--save-as-defaults`; refused if no matching notice is open, if `go-back-to-fast` is requested after requirements finish, or if `switch-to-fast` / `go-back-to-fast` hits `unsupported`, `failed`, or started-run `checking`)
  - `--track`, `--final-review`, and `--track-notice` are listed in `SETTING_FLAGS` so `--save-as-defaults` and `--back-to-defaults` stay standalone.
  - When `--track` is passed alongside `--final-review` or audit-loop flags in the same command, the track switch applies first so the remaining flags validate and land on the target track.
  - `--save-as-defaults` and `--back-to-defaults` follow the active track's defaults rules (`AC-FAST-07`), allowing `0` for `--test-audit-loops` when saving Fast defaults.
  - `settings` receipt echo (`ControlSettingsEcho`) adds optional `track`, `final_review`, and `track_notice_action`.
- **`kiln start-build` and `kiln feedback`:**
  - On Fast, `kiln start-build` and `kiln feedback --start-build` succeed without `--refinement-confirmed` (accepting it harmlessly if passed), and `kiln start-build` at `final_review` never holds on `fastSupported`. On Full, preserve the existing `--refinement-confirmed` requirement.
  - When paused in `final_review` with `finalReviewSkipped: true`, **all** `kiln feedback` calls (plain, `--start-build`, `--stop-again`) are refused with `feedback_unavailable` (`"Requirements finished without a final stakeholder review. Settle what holds the build, then run kiln start-build."`), while `kiln start-build` remains available once holds are settled.
- **Guides and contracts (`AC-CLI-03`):**
  - Update the command contracts, built-in CLI help, `README.md`, and `docs/kiln-command-line-and-bot-control.md`.

## Data Models

### PRD Record (`schemaVersion: 39`)

All timestamps are UTC ISO 8601 (`Z`).

| Field | Type / Holds |
|---|---|
| `prdTrack` | `PrdTrackLine & { commit?: string }` (top-level so finished-documents PRDs and requirements runs share one persisted reading; populated at enrollment and refreshed after every requirements/feedback session and recheck) |
| `settings.track` | `"full" \| "fast"` (optional; absent reads as `"full"`) |
| `settings.waitAtFinalReviewOnFast` | `boolean` (optional; absent/false = Carry on without me) |
| `settings.auditLoopsByTrack` | `{ full?: Partial<AuditLoopSettings>; fast?: Partial<AuditLoopSettings> }` (optional; per-field overrides remembered per track for edited limits, Track-line `extraAudits` until cleared, and started-run snapshots on track switch; validated on load so every present value satisfies `validLimit`) |
| `settings.fastHeldAgainstFull` | `true` (optional; set when Fast is held against a Full recommendation per AC-LIVE-03) |
| `requirements.stages[].track` | `"full" \| "fast"` (optional; recorded on `RequirementsStage` at launch; absent reads as `"full"` for pre-existing records) |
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
| `src/home/audits.ts` (`handRunAudits`, `unchangedElsewhere`) | Extend `handRunAudits` input with optional `track?: PrdTrackLine`, `structure?: readonly PlannedPhase[]`, and `leavesAt` returning optional `structure`; return `{ ...AuditSteps, verdict?, baseline?, recordedBy?, testRecordedAt?, allowRefactorScopes? }`. Extend `unchangedElsewhere` with optional `allowRefactorScopes?: ReadonlySet<string>`. |
| `src/home/hand-run-standing.ts` (`HandRunStanding`, `handRunStanding`) | Extend `HandRunStanding.delivery` with optional `baseline?: AuditCommit` alongside `verdict?: AuditCommit`, and extend `HandRunStanding.test` to allow `{ status: "skipped"; reason: string }`. Parse `PrdTrackLine` from `showAt(git, cwd, tip, prdFile)` inside `cached(standingKey(input), ...)`, pass `baseline`/`testRecordedAt` and `allowRefactorScopes` to `unchangedElsewhere`, and keep `test: { status: "skipped", reason: METHOD_SKIPS }` on Fast `!wantsTest` across all scan states. |
| `src/home/scan.ts` | Preserve `found.test` (including `{ status: "skipped", reason }`) instead of stripping `reason`, and return `test: { status: "skipped", reason: METHOD_SKIPS }` in the non-`handRun` fallback for a hand-run Fast PRD with `!wantsTest`. |

## Integration Points

- Reads the installed Enso Method skills folder through the existing plan-read session and `using-the-enso-method` entry skill.
- Reads PRD headers, phase preamble `addedBy` markers, and scoped audit/completion commit history from Git repositories and worktrees via existing Git helpers.
- Communicates with local running Kiln controllers over the loopback HTTP API and durable control journal.

## Changes to Earlier Designs

- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §What Kiln Knows About the Method, §The Requirements Plan, §Stage Sessions, §The Two Reviews (AC-NOTE-01, AC-NOTE-02, AC-EARLY-01 to 05, AC-FINAL-01 to 03), and §Starting the Build (AC-FINAL-04 to 06) (adds the PRD `**Track:**` line, Fast stage mapping in `kiln-plan`, holding Fast requirements starts until the method plan confirms Fast support, `Track:` in session prompts, Fast cursor matching, skipping early/final reviews and auto-starting the build on Fast, and omitting refinement confirmation on Fast).
- Replaces in part: `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md`, §The Bar and the Header, §The Start Page, §Settings, §The Person's Defaults, §Models, §The Plan (AC-PLAN-01, AC-PLAN-02, AC-PLAN-03, AC-PLAN-04), §Interfaces, and §Data Models (adds Track to the page header, start card, Settings tab, and `settings-defaults.json` schema 2; replaces the flat settings list with the five-line **This run** summary; shows Fast's skipped stages and tags on Plan; marks `Refining the design` as `Not on Fast` on Models).
- Replaces in part: `docs/changes/kiln-home-next-step/kiln-home-next-step-technical-design.md`, §Reading the method and the repository, §Phase membership and audit decisions, and §The home list contract (evaluates Fast requirements routes and marks skipped stages on the home track; evaluates hand-run phased Fast delivery and test audits against the Track line).
- Replaces in part: `docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-technical-design.md`, §Counting Audits Run by Hand (AC-HAND-01 to 03) (extends `handRunStanding`, `handRunAudits`, and `counted-audits.ts` with Fast's capped delivery-audit counting — recording the delivery audit's own `verdict` commit for display while measuring post-close staleness from `baseline` or `testRecorded` with optional scoped completion-phase `refactor(...)` exemption, and skipping Test audit with `METHOD_SKIPS` when `!wantsTest`).
- Replaces in part: `docs/changes/kiln-linked-documents/technical-design.md`, §Following Links (AC-LINK-01, AC-LINK-02), and `docs/changes/kiln-development-deployments/kiln-development-deployments-technical-design.md`, §Evidence and Completion (allows an absent `technical-design.md` when the governing PRD's Track line puts it on Fast).
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §CLI and Help Contracts and §Status, Conversations and Handoff (adds `track` to `kiln status`, `--track` / `--final-review` / `--track-notice` to `kiln settings`, and Fast confirmation-free `kiln start-build` / `kiln feedback --start-build`).

## Delivery

- **Expected costs:** No new outside services. Implementation and verification use local tests and fixture stand-ins; no standing usage-billed calls are added to the test suite (well under $10).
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
| AC-PLAN-01 | §Start Card, Page Header, Plan Tab, and Models Tab (Plan Tab); §Stage Keys, Slot Ordering, and Model Mapping on Fast; §Switching Tracks and Mid-Run Banners (cursor advancement) |
| AC-PLAN-02 | §Start Card, Page Header, Plan Tab, and Models Tab (Models Tab); §Design Decisions (excluding `refining_design` from Fast start holds) |
| AC-PLAN-03 | §Start Card, Page Header, Plan Tab, and Models Tab (Page Header, Run State, and Journey Bar) |
| AC-LIVE-01 | §Switching Tracks and Mid-Run Banners (`fast_offer` and Banner actions); §Interfaces (`HTTP`, `Snapshot`, `Command Line`) |
| AC-LIVE-02 | §Switching Tracks and Mid-Run Banners (`moved_to_full` and Banner actions); §Interfaces (`HTTP`, `Snapshot`, `Command Line`) |
| AC-LIVE-03 | §Passing Track to Requirements Sessions; §Switching Tracks and Mid-Run Banners (`fastHeldAgainstFull`) |
| AC-HOME-01 | §Fast Requirements Routing and Track Bar |
| AC-HOME-02 | §Fast Audit Counting on Hand-Run Phased PRDs |
| AC-CLI-01 | §Command Line (`kiln status`) |
| AC-CLI-02 | §Command Line (`kiln settings`, `kiln start-build`, `kiln feedback`) |
| AC-CLI-03 | §Command Line (Guides and contracts) |

## Open Questions

None.
