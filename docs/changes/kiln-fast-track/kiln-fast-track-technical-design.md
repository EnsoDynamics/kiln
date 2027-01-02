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
- **Design to Build scope (UI-001):** the mocked parts apply only on the screens the PRD's Design to Build section names (the start page and the run page, including their Settings, Plan, Models, and Review tabs). Shared components on unnamed screens keep their existing look: the page header on the session page and missing-folder page does not add the Track item, and the Models table on the global Model Defaults page and the missing-folder setup panel keeps **Refining the design** unchanged.

## Architecture

### Workload Type and Starting Point

The existing local Node/TypeScript application: the engine, its loopback HTTP server, the Svelte browser view, the home scanner, and the `kiln` command line. All patterns follow this repository's engineering standards (UTC ISO 8601 timestamps, externalized prompt templates under `prompts/`, no silent fallbacks).

### Storage

All persisted state stays under Kiln's private state root outside every repository:

- Per-PRD track state, remembered per-track audit limits, active offer/move notices, and latest Track-line readings live in the PRD record (`schemaVersion` 39).
- Computer-wide Fast audit-loop defaults live in `settings-defaults.json` (`schemaVersion` 2), beside Full's defaults.
- Learned Fast-track stage mappings and Fast support status live in `requirements-plan.json` under the installed method's fingerprint.

### Dependencies

Git, the installed Enso Method skills, and the existing agent adapters (Claude Code, Codex, Cursor, Antigravity). No new external packages or services.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Single source of truth for a PRD's Track line | Parse `**Track:**` directly from the PRD file in Git or the worktree at enrollment, after every requirements/feedback session, and on every home scan — never from a new `kiln-report` field | Satisfies AC-METHOD-01, AC-LIVE-02, and Principle 1/3: Kiln honors the PRD file the method writes, works identically when stages run by hand or in Kiln, and avoids report/file drift |
| Representing Fast in `requirements-plan.json` | Extend the `kiln-plan` block (`evidence: 3`) with a `fast` object mapping each Full stage index to `run`, `replace`, or `skip` (plus optional `tag`, `optional`, and Fast evidence overrides), or `fast: null` when the installed method defines no Fast track | Satisfies AC-METHOD-02, AC-METHOD-04, AC-PLAN-01, and AC-HOME-01 from one cached read per method fingerprint: the Plan tab and home screen show Full's sequence with Fast's skips and tags in place, without hardcoding skill names |
| Active vs remembered audit loop limits | Keep `settings.auditLoops` as the active track's limits and add `settings.auditLoopsByTrack` holding each track's edited limits for that PRD | Every existing audit consumer (limit enforcement, audit routing, home audit status, and `kiln status`) keeps reading `settings.auditLoops` unchanged while switching tracks preserves each track's edits (AC-FAST-03, AC-TRACK-03) |
| Optional technical design on Fast | Gate the `technical-design.md` requirement on whether the governing PRD's Track line puts it on Fast; allow absence on Fast across start checks, linked-document reads, immutable Git plan reads, and development-delivery digests | Fast explicitly allows skipping technical design when a PRD does not need one (AC-FAST-01), while existing Full-track checks and tests remain preserved |
| Fast auto-start when a build start hold blocks | On Fast with Final stakeholder review set to Carry on without me, invoke the existing build-start check path directly at `requirements_finished` without generating a stakeholder review package; if any start hold blocks starting, pause in `final_review` with `finalReviewSkipped: true` so the start card shows the holds and Start the build without a review tab or refinement checkbox | Honors AC-FAST-01, AC-FAST-02, and AC-CARD-04 without spending a session on a skipped stakeholder review package and without duplicating build-start checks |
| Excluding `refining_design` from Fast model readiness | While a PRD is on Fast, mark `refining_design` as `Not on Fast` on the Models tab, exclude it from model-change counts, and exclude it from route/billing start holds | A Fast run never runs design refinement (AC-PLAN-02); a missing agent or billing hold on that row alone must not block starting a Fast run |
| Unified browser and CLI track mutations | Route track switches, Fast final-review changes, and mid-run banner actions through one engine settings/track-notice path backed by the existing durable control journal (`settings` action) | Enforces identical refusals, status-token checks, and audit-limit swapping in both browser and terminal (AC-CLI-02) |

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

Extend the requirements plan read (`prompts/requirements-plan.txt`) and `RequirementsPlan` in `requirements-plan.json`:

- Bump the display-bindings version from `2` to `3` (`evidence: 3` in the `kiln-plan` block). A cached plan from an earlier Kiln (`evidence` absent or `< 3`) triggers one automatic refresh through the existing plan lock and billing checks while keeping its existing stage rows usable if the refresh fails.
- The `kiln-plan` block adds a required `fast` property under `evidence: 3`:
  - `fast: null` when the installed Enso Method defines no Fast track. Kiln stores `tracks: { fastSupported: false }` so scans and opens do not re-read the method.
  - Otherwise, `fast` is an object:

```
FastTrackPlan:
  stages: FastStageMapping[]       // exact same length and index order as RequirementsPlan.stages
  skipsEarlyReview: boolean
  skipsFinalReviewByDefault: boolean
  routes?: PlanRoute[]             // Fast-specific routing rules (e.g. pending feedback without Full-only staleness routes)

FastStageMapping (discriminated by action):
  - { action: "run", optional?: boolean, tag?: string, done?: Observation[], underway?: Observation[], fact?: string }
  - { action: "replace", skill: string, title: string, reaches: MilestoneName[], tag?: string, done?: Observation[], underway?: Observation[], fact?: string }
  - { action: "skip" }
```

Validation rules on decode:

- `fast.stages.length` must equal `stages.length`.
- Every `replace` entry must name a nonempty `skill`, `title`, and valid `reaches` milestones.
- Any `done`, `underway`, or `routes` entries use the existing observation grammar and pattern restrictions (`file`, `noFile`, `commit`, `marker`, `fresh`), validated with the same safe-pattern checks.
- A malformed `fast` block fails bindings decoding (recording `bindingsFailure`) while retaining Full's `stages` so Full runs remain unblocked.

When `tracks.fastSupported === false` (AC-METHOD-04):

- Kiln keeps every PRD on Full, disables selecting Fast in Settings and refuses `--track fast` in the CLI, and shows `"Fast requires updating the installed Enso Method."` in the Settings Track section.
- While a plan read is still in progress and no cached plan exists yet for the method, Track defaults to the PRD's initial selection (or Full from source material) and reconciles once the plan lands.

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
- If `tracks.fastSupported === false`, any `fast` starting track falls back to `full` with Full's defaults.

### Passing Track to Requirements Sessions (AC-METHOD-03)

`prompts/requirements-stage.txt` and `prompts/requirements-feedback.txt` add a `Track:` line beside `Work:`, `Worktree:`, `Feature branch:`, and `Holds:`:

- On **Full**: `Track: Full` and existing `Holds:` (`prd_refined without a technical design, and requirements_finished` until early review is held, then `requirements_finished`).
- On **Fast** (not held against Full): `Track: Fast (chosen by the person; update the PRD's Track line to Fast as the method directs, and if this PRD turns out not to fit Fast, follow the method's rule to move it to Full)` and `Holds: requirements_finished`.
- On **Fast** (held against Full per AC-LIVE-03): `Track: Fast (chosen by the person against the Full recommendation — keep the PRD on Fast as Fast (Full recommended); do not move it to Full)` and `Holds: requirements_finished`.

### Switching Tracks and Mid-Run Banners (AC-TRACK-05, AC-LIVE-01, AC-LIVE-02, AC-LIVE-03, SWITCH-001)

**When Track can change:** while `record.requirements` exists and requirements are not finished (`phase` is `"stages"` or `"early_review"`), not setting up, and `fastSupported !== false`. Once requirements finish (`phase === "final_review"` or `"closed"`, or starting from finished documents), Track is fixed (`canChange: false`, reason `"Full, set when the PRD was written"` or `"Fast, set when the PRD was written"`).

**Switching tracks:**

1. Save the current `settings.auditLoops` into `settings.auditLoopsByTrack[oldTrack]` if the person edited them on this PRD (or when leaving Fast/Full with non-default values).
2. Set `settings.track = newTrack`.
3. Load `settings.auditLoops` from `settings.auditLoopsByTrack[newTrack]`, or compute `newTrack`'s starting limits (saved defaults for `newTrack`, plus `extraAudits` on Fast).
4. Update `settings.fastHeldAgainstFull`: set `true` when switching to `fast` while `prdTrack?.recommended === "full"`; clear it when switching to `full`.
5. Clear any open `requirements.trackNotice` (`fast_offer` or `moved_to_full`).
6. If a requirements stage session is currently running, let it finish untouched (`SWITCH-001`). At the stage boundary, the requirements driver reads the updated `settings.track` for review eligibility, the next stage's `Track:`/`Holds:` prompt, and Fast's auto-start rule.

**Re-reading the PRD after every requirements or feedback session:**

After a stage or feedback session is committed and `prdDirectory` is known, Kiln reads the PRD file from the worktree and parses its `**Track:**` line into `requirements.prdTrack`:

1. **Fast offer on a Full run (`AC-LIVE-01`):** if `origin.kind !== "prd"`, `settings.track === "full"`, this is the first time the newly drafted PRD's Track line is observed, and `prdTrack.recommended === "fast"`, set `requirements.trackNotice = { kind: "fast_offer", at, reasons: prdTrack.reasons }`. If a later stage updates `prdTrack` so `recommended !== "fast"`, or requirements finish, clear any open `fast_offer`.
2. **Automatic move to Full on a Fast run (`AC-LIVE-02`, `AC-LIVE-03`):** if `settings.track === "fast"`, `!settings.fastHeldAgainstFull`, and `prdTrack.recommended === "full"` (written by PRD drafting or updated by any later requirements stage), Kiln immediately moves the run to Full without asking:
   - Save current Fast audit limits into `settings.auditLoopsByTrack.fast`.
   - Set `settings.track = "full"` and load Full's audit limits (`settings.auditLoopsByTrack.full` or saved Full defaults).
   - Set `requirements.trackNotice = { kind: "moved_to_full", at, reasons: prdTrack.reasons }`.
   - Because this runs before review eligibility and next-stage selection at the stage boundary, the driver immediately honors Full's skipped stages, early stakeholder review, and final stakeholder review.
3. **Banner actions:**
   - `switch_to_fast` (valid only when `trackNotice.kind === "fast_offer"` and Track can change): switches the track to `fast` and closes the banner.
   - `stay_on_full` (valid only when `trackNotice.kind === "fast_offer"`): clears `trackNotice`.
   - `keep_full` (valid when `trackNotice.kind === "moved_to_full"`, including at `final_review`): clears `trackNotice`.
   - `go_back_to_fast` (valid only when `trackNotice.kind === "moved_to_full"` and requirements are still ahead — refused once at `final_review` per AC-TRACK-05 and AC-LIVE-02): sets `settings.fastHeldAgainstFull = true`, switches back to `fast` (restoring `auditLoopsByTrack.fast`), and closes the banner.
   - Starting the build clears any remaining `moved_to_full` notice.

## Fast Requirements Execution and Build Start (AC-FAST-01 to AC-FAST-05, AC-CARD-04)

- **Early stakeholder review:** when `settings.track === "fast"`, the requirements driver never stops for or generates an early stakeholder review.
- **Final stakeholder review and automatic build start:** when `settings.track === "fast"` and `requirements_finished` is reached:
  - If `settings.waitAtFinalReviewOnFast === true`: run the existing `review` task to generate the stakeholder review package, enter `phase = "final_review"`, and wait for the person.
  - If `settings.waitAtFinalReviewOnFast !== true` (**Carry on without me**):
    - Honor a pending pause-after request before starting the build (same as final-review feedback going on to the build).
    - Do not run a `review` session. Enter `phase = "final_review"` with `finalReviewSkipped: true` and invoke the existing build-start path without checking for stakeholder review staleness or refinement confirmation.
    - If build start succeeds, `phase` transitions to `"closed"` and Phase 1 (after preflight, if enabled) launches automatically.
    - If any build start hold blocks starting (missing repository, branch name in use, unreadable settings, missing phase documents, billing/model hold), Kiln stays paused in `final_review` with `finalReviewSkipped: true` and `finalBuildRefusal` populated. The start card shows the holds and **Start the build** (no stakeholder review tab, no stale-review hold, no refinement confirmation checkbox). Once settled, pressing **Start the build** or running `kiln start-build` starts the build.
- **Refinement confirmation (`AC-CARD-04`, `AC-CLI-02`):** refinement confirmation is never required whenever the active track is `fast` (both on finished Fast documents and at a Fast final stakeholder review, even when earlier stages ran before Kiln). Full keeps its existing confirmation rule unchanged.
- **Optional technical design on Fast:** start checks, linked-document reads, immutable Git plan reads, and development-delivery document digests read the governing PRD's `**Track:**` line; when `track === "fast"`, an absent technical design file is accepted without error (and omitted from the snapshot's document list). Two technical designs present remains an error on both tracks.
- **Build and audits (`AC-FAST-04`, `AC-FAST-05`):** every phase runs with `deliverable_review`, `test_hardening`, and `refactor_pass` on by default on both tracks. Existing audit routing and home audit evaluation already obey `settings.auditLoops` (`deliveryLimit: 1, testLimit: 0` runs one delivery audit loop, builds any completion phases it adds, and then moves to final delivery without a second delivery audit or any test audit).

## Settings, Defaults, Start Card, Plan, Models, and Header

### Settings Tab and Separate Fast Defaults (AC-TRACK-01 to AC-TRACK-03, AC-TRACK-05, AC-FAST-02, AC-FAST-07, DEFAULTS-001)

- **Track section (first on Settings):**
  - Editable state renders the optional recommendation callout (or no-PRD callout on source material; omitted on written PRD with no recommendation), the Full (**More to work out, or more at risk**) and Fast (**Clear, low-risk changes**) selectable column headers with the **Recommended** badge and top-to-bottom active-column highlight, the 9-row comparison table (**PRD review**, **Early stakeholder review**, **Technical design**, **Technical design overview**, **Design refinement**, **Final stakeholder review**, **Build, review and test**, **Delivery audit**, **Test audit**) driven from live settings and each track's live/remembered audit loop limits, and the quiet note beneath it.
  - On Full, **Early stakeholder review** set to **Carry on without me** still displays a check mark with **Carries on without you**. Any audit limit at `0` displays a dash and **Skipped** in that track's column only.
  - Fixed state renders one row: **Full, set when the PRD was written** or **Fast, set when the PRD was written**.
- **Where Kiln stops for you:**
  - On Fast, `early_review` is fixed with reason `"Skipped on Fast"`.
  - On Fast, `final_review` is editable (`true` = Wait for me, `false` = Carry on without me) while requirements are ahead; once requirements are done without it, it reads `"Skipped on Fast"` (or `"Done"` if Wait for me ran).
- **Separate saved Fast defaults (`settings-defaults.json` schema 2):**
  - Adds optional `fastAuditLoops: { deliveryLimit, testLimit }` where `deliveryLimit >= 1` and `testLimit >= 0` (shipped `{ deliveryLimit: 1, testLimit: 0 }`).
  - On Fast, defaults comparison, **Save as my defaults**, and **Go back to my defaults** cover `phases_at_once`, `resume_after_usage_limit`, `keep_awake`, and `fastAuditLoops` (`delivery_audit_loops` excluded from savable differences at `0`; `test_audit_loops` savable at `0` and above). `early_review` is excluded on Fast so Full's saved `waitAtEarlyReview` is untouched; `final_review` on Fast is per-PRD only (marks `standing: "own"` when set to Wait for me without enabling Save as my defaults alone).
  - When unchanged on Fast, the Settings defaults header reads `"These are your defaults for Fast."`.
  - A not-started PRD following saved defaults reads the active track's saved audit defaults while preserving a per-PRD `0` delivery limit and any Track-line audit overrides on Fast.

### Start Card, Page Header, Plan Tab, and Models Tab (AC-CARD-01 to AC-CARD-04, AC-PLAN-01 to AC-PLAN-03)

- **Start Card:**
  - Adds a top `track` block (`active`, `recommended`, `reasons`, `noPrdNote`, `fixed`, `canChange`) rendered above **This run** with **Change track** opening Settings scrolled to Track when editable and Settings is not open.
  - Replaces the flat `settings: string[]` list under **This run** with a structured 5-line summary (`summary`) in fixed order on both tracks:
    1. `requirements`: active track's requirements summary (or `Done before Kiln` / `Done`)
    2. `build`: phases at once (with time saved once phases are planned), any turned-off phase steps, and whether early merges are allowed
    3. `audits`: active audit loop limits (or `No audits`)
    4. `waitsForYou`: stops ahead (reviews, attended phases, disallowed early merges, final pull request), or none
    5. `skipped`: every stage of the full process left out by Fast, `0` audit limits, or turned-off phase steps — or `Nothing`
- **Page Header:**
  - Shows **Track** (`Full` or `Fast`) beside Repository and Branch when starting from finished documents or on the run page (omitted on the session page per UI-001).
  - The header's **Next stop for you** and the Requirements section's progress rule account for Fast skipping early review, skipping final review when Carry on without me is set, and omitting skipped audits (`AC-PLAN-03`).
- **Plan Tab:**
  - While requirements are ahead or running on Fast, lists every stage of Full's plan in order, marking stages where `fast.stages[i].action === "skip"` (plus early review and, while Carry on without me, final review) with `state: "skipped"`, `pill: "Skipped"`, `uncounted: true`, and no `model`.
  - Active Fast stages carry their method tag (`One round`, `If it needs one`, `If there is one`) from `fast.stages[i].tag`.
  - Section counts and the Journey bar fill count only non-skipped stages.
  - On finished documents (`requirementsBefore`), Requirements lists only the stages that actually ran (filtered to Fast's active stages when the PRD is on Fast, omitting technical design and design review when no technical design file exists), marked `Done before Kiln`.
- **Models Tab:**
  - While active track is Fast (and requirements are not already over), the `refining_design` row carries `notOnTrack: "Not on Fast"` (`canChange: false`), renders **Not on Fast** in place of choices/editor, is excluded from PRD model-change counts and Save/Go back comparisons, and is excluded from route and billing start holds. Switching back to Full before design refinement passes restores its editable state and preserved choice.

## Home Screen Routing and Audits (AC-HOME-01, AC-HOME-02)

### Fast Requirements Routing and Track Bar (AC-HOME-01)

During a repository scan, Kiln parses the PRD's `**Track:**` line from the selected copy (or uses a started run's active `settings.track`). When the PRD is on Fast and the repository's cached method plan has `tracks.fastSupported === true`:

- Project a Fast plan view from the plan's stages, display bindings, and `tracks.fast`:
  - Stages with `action: "skip"` are excluded from hand-run stage evaluation and passed to the home progress track as `status: "skipped"` (reason `"Skipped on Fast."`).
  - Stages with `action: "replace"` use their replacement `skill`, `title`, `reaches`, and Fast evidence observations (`done`, `underway`, `fact`) in both stage evaluation and the home progress track.
  - Stages with `action: "run"` use their Fast evidence overrides (when given); if `optional: true` and a later Fast stage is done (e.g., `phase-split` done with no technical design), the home progress track marks them `skipped` rather than incomplete.
  - Hand-run stage evaluation uses `fast.routes` (if present, else universal non-Full-only routes) and advances solely across Fast's active stages, so a hand-run Fast PRD moves directly from PRD review to technical design or phase planning and then to the build without asking for Full-only stages.

### Fast Audit Counting on Hand-Run Phased PRDs (AC-HOME-02)

Whole builds and started Kiln runs keep their existing rules (started Fast runs already carry `deliveryLimit: 1, testLimit: 0` or the person's overrides in their audit loop limits in force).

For a **hand-run phased PRD on Fast** (Track line starts with `Fast`, every eligible leaf closed), extend hand-run audit evaluation and hand-run audit pickup standing:

- `maxDelivery = trackLine.extraAudits?.deliveryLimit ?? 1`
- `wantsTest = trackLine.extraAudits?.testAudit === true`
- **Delivery audit:** collect all scoped whole-PRD delivery verdict commits on the build's own history, newest first:
  1. **Clean verdict:** if the newest verdict has no gaps, every eligible leaf was closed at it, no leaf was added since, and no non-test/non-audit build change occurred after it (including other named repositories, except changes made before a completed `test-audit` when `wantsTest` is true — see below), Delivery audit is `done`.
  2. **Capped after completion phases:** if the newest verdict found gaps, the total count of scoped whole-PRD delivery verdicts on the build's own history is `>= maxDelivery`, every eligible leaf in the plan (including the completion phases it added) is now closed, and no non-test/non-audit change occurred after the newest completion phase closed (checked across this repository and other named repositories), Delivery audit is `done`.
  3. Otherwise (no verdict yet, or gaps found with count `< maxDelivery`, or unverified post-close changes), Delivery audit is `to_come`.
- **Test audit:**
  - When `!wantsTest`: `skipped` (method skips it).
  - When `wantsTest`: `to_come` until `test-audit.md` has `**Status:** Done` committed/reaffirmed after the delivery audit baseline (the clean verdict in case 1, or the latest completion-phase closing commit in case 2), with no non-test build edits after that test-audit completion commit. Completing `test-audit` finishes the PRD without reopening the delivery audit, even if commits between the delivery audit baseline and the `test-audit` completion commit modified implementation files.

When both audits are `done` or `skipped` and every eligible phase is closed, the audits are settled and the home screen makes the merge the next step.

## Interfaces

### HTTP

All routes keep existing token and same-origin checks.

| Route | Change |
|---|---|
| `POST /api/settings` | Accepts optional `track` (`"full" \| "fast"`) and `waitAtFinalReviewOnFast` (`boolean`). Refuses with 409 `setting_fixed` and the row's reason when Track or Final stakeholder review cannot change (requirements done, setting up, or method lacks Fast). |
| `POST /api/track-notice` | New. Body `{ action: "switch_to_fast" \| "stay_on_full" \| "keep_full" \| "go_back_to_fast" }`. Applies the banner action through the engine's track-notice handler; answers `{ ok: true }` or 409 with reason when no matching notice is open or Track is fixed. |
| `POST /api/settings-defaults` | Existing `{ action: "save" \| "go_back", revision }` routes to Fast defaults when active track is Fast and Full defaults when Full. |
| `POST /api/build/start`, `POST /api/feedback` | Omit the refinement-confirmation requirement whenever active track is Fast (AC-CARD-04). |

### Snapshot

| Field | Holds |
|---|---|
| `track` | `{ active: "full" \| "fast", recommended?: "full" \| "fast", reasons?: string, canChange: boolean, fixedReason?: string, fastSupported: boolean \| null, heldAgainstFull: boolean, noPrd: boolean, finalReview: "wait" \| "carry_on" \| "skipped" \| "done" \| null, loopsByTrack: { full: AuditLoopSettings, fast: AuditLoopSettings }, comparison: TrackComparisonRow[], notice?: TrackNoticeView }` |
| `track.notice` | `{ kind: "fast_offer" \| "moved_to_full", at: string, reasons?: string, summary: string, canGoBackToFast: boolean }` |
| `start.track` | Track block for the start card (active track, badge flag, line text/prefix, fixed flag, Change track visibility) |
| `start.summary` | Structured 5-line **This run** summary (`requirements`, `build`, `audits`, `waitsForYou`, `skipped`) replacing the flat `settings` list |
| `start.refinement` | Omitted whenever `track.active === "fast"` |
| `settingsRows.track` | Track row state and defaults header label (`"These are your defaults for Fast."` when unchanged on Fast) |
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
- **`kiln settings <PRD-path>`:**
  - Read mode prints and returns `track`, `track_recommended`, `track_can_change`, `final_review` (on Fast), and active `track_notice`.
  - Write mode (with `--only-if-status-matches` and `--command-id`) adds:
    - `--track full|fast`
    - `--final-review wait|carry-on` (accepted only on Fast while requirements are ahead; refused otherwise with `setting_fixed`)
    - `--track-notice switch-to-fast|stay-on-full|keep-full|go-back-to-fast` (refused if no matching notice is open or if `go-back-to-fast` is requested after requirements finish)
  - `--save-as-defaults` and `--back-to-defaults` follow the active track's defaults rules (`AC-FAST-07`), allowing `0` for `--test-audit-loops` when saving Fast defaults.
  - `settings` receipt echo (`ControlSettingsEcho`) adds optional `track`, `final_review`, and `track_notice_action`.
- **`kiln start-build` and `kiln feedback --start-build`:**
  - On Fast, succeed without `--refinement-confirmed` (accepting it harmlessly if passed). On Full, preserve the existing `--refinement-confirmed` requirement.
- **Guides and contracts (`AC-CLI-03`):**
  - Update the command contracts, built-in CLI help, `README.md`, and `docs/kiln-command-line-and-bot-control.md`.

## Data Models

### PRD Record (`schemaVersion: 39`)

All timestamps are UTC ISO 8601 (`Z`).

| Field | Type / Holds |
|---|---|
| `settings.track` | `"full" \| "fast"` (optional; absent reads as `"full"`) |
| `settings.waitAtFinalReviewOnFast` | `boolean` (optional; absent/false = Carry on without me) |
| `settings.auditLoopsByTrack` | `{ full?: AuditLoopSettings; fast?: AuditLoopSettings }` (remembered per-track audit limits when switching on the same PRD) |
| `settings.fastHeldAgainstFull` | `true` (optional; set when Fast is held against a Full recommendation per AC-LIVE-03) |
| `requirements.prdTrack` | `PrdTrackLine & { commit?: string }` (latest parsed `**Track:**` line from the PRD file) |
| `requirements.trackNotice` | `{ kind: "fast_offer" \| "moved_to_full"; at: string; reasons?: string }` (active banner; deleted when answered/cleared) |
| `requirements.finalReviewSkipped` | `true` (optional; set when Fast reached `requirements_finished` under Carry on without me and paused on a build start hold without a stakeholder review) |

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

- Schema `1` files remain readable with shipped `fastAuditLoops` (`{ deliveryLimit: 1, testLimit: 0 }`).
- Validation: `fastAuditLoops.deliveryLimit` is an integer `>= 1`; `fastAuditLoops.testLimit` is an integer `>= 0`.
- Files with `schemaVersion > 2` are refused as written by a newer Kiln (`canReplace: false`), matching existing behavior.

### `requirements-plan.json`

Retains `schemaVersion: 1`. Each cached `RequirementsPlan` upgrades `bindings.version` to `3` and adds:

```
tracks?: { fastSupported: false } | { fastSupported: true; fast: FastTrackPlan }
```

Older entries without `tracks` (or `bindings.version < 3`) trigger one refresh through the existing plan lock and billing checks.

## Integration Points

- Reads the installed Enso Method skills folder through the existing plan-read session and `using-the-enso-method` entry skill.
- Reads PRD headers and scoped audit commit history from Git repositories and worktrees via existing Git helpers.
- Communicates with local running Kiln controllers over the loopback HTTP API and durable control journal.

## Changes to Earlier Designs

- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §What Kiln Knows About the Method, §The Requirements Plan, §Stage Sessions, §The Two Reviews, and §Starting the Build (adds the PRD `**Track:**` line, Fast stage mapping in `kiln-plan`, `Track:` in session prompts, skipping early/final reviews and auto-starting the build on Fast, and omitting refinement confirmation on Fast).
- Replaces in part: `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md`, §The Bar and the Header, §The Start Page, §Settings, §The Person's Defaults, §Models, §The Plan, §Interfaces, and §Data Models (adds Track to the page header, start card, Settings tab, and `settings-defaults.json` schema 2; replaces the flat settings list with the five-line **This run** summary; shows Fast's skipped stages and tags on Plan; marks `Refining the design` as `Not on Fast` on Models).
- Replaces in part: `docs/changes/kiln-home-next-step/kiln-home-next-step-technical-design.md`, §Reading the method and the repository, §Phase membership and audit decisions, and §The home list contract (evaluates Fast requirements routes and marks skipped stages on the home track; evaluates hand-run phased Fast delivery and test audits against the Track line).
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
| AC-METHOD-03 | §Track Lifecycle — Passing Track to Requirements Sessions |
| AC-METHOD-04 | §Learning Both Tracks From the Installed Method (`fastSupported: false`) |
| AC-TRACK-01 | §Settings, Defaults, Start Card, Plan, Models, and Header — Settings Tab |
| AC-TRACK-02 | §Reading the PRD's Track Line; §Settings Tab (recommendation callout and badge) |
| AC-TRACK-03 | §Design Decisions (`auditLoopsByTrack`); §Settings Tab (live comparison table) |
| AC-TRACK-04 | §Track Lifecycle — Initial Track and Audit Limits |
| AC-TRACK-05 | §Track Lifecycle — Switching Tracks and Mid-Run Banners |
| AC-CARD-01 | §Start Card (`start.track`) |
| AC-CARD-02 | §Start Card (`start.summary` five-line **This run**) |
| AC-CARD-03 | §Page Header (Track item) |
| AC-CARD-04 | §Fast Requirements Execution — Refinement confirmation |
| AC-FAST-01 | §Learning Both Tracks; §Fast Requirements Execution (including optional technical design) |
| AC-FAST-02 | §Fast Requirements Execution — Final stakeholder review and automatic build start |
| AC-FAST-03 | §Track Lifecycle — Initial Track and Audit Limits; §Design Decisions (`auditLoopsByTrack`) |
| AC-FAST-04 | §Fast Requirements Execution — Build and audits |
| AC-FAST-05 | §Existing Code; §Fast Requirements Execution — Build and audits |
| AC-FAST-06 | §Track Lifecycle — Initial Track and Audit Limits; §Settings Tab |
| AC-FAST-07 | §Settings Tab — Separate saved Fast defaults; §Data Models (`settings-defaults.json` schema 2) |
| AC-PLAN-01 | §Plan Tab |
| AC-PLAN-02 | §Models Tab (`notOnTrack`); §Design Decisions (excluding `refining_design` from Fast start holds) |
| AC-PLAN-03 | §Page Header (Next stop for you and Requirements progress rule) |
| AC-LIVE-01 | §Track Lifecycle — Re-reading the PRD (`fast_offer`) and Banner actions |
| AC-LIVE-02 | §Track Lifecycle — Re-reading the PRD (`moved_to_full`) and Banner actions |
| AC-LIVE-03 | §Track Lifecycle — `fastHeldAgainstFull` and Passing Track to Requirements Sessions |
| AC-HOME-01 | §Home Screen — Fast Requirements Routing and Track Bar |
| AC-HOME-02 | §Home Screen — Fast Audit Counting on Hand-Run Phased PRDs |
| AC-CLI-01 | §Interfaces — Command Line (`kiln status`) |
| AC-CLI-02 | §Interfaces — Command Line (`kiln settings`, `kiln start-build`, `kiln feedback`) |
| AC-CLI-03 | §Interfaces — Command Line (Guides and contracts) |

## Open Questions

None.
