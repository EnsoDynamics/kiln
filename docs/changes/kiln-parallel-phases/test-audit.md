# Test audit: Kiln Parallel Phases

**Status:** 22 to fix (AC-STOP-01, AC-CLI-01, AC-PAGE-03, AC-PAGE-04, AC-PAGE-01, AC-STOP-02, AC-STOP-03, AC-AUDIT-01, AC-THRESH-01, AC-CARD-01, AC-THRESH-03, AC-TREE-03, AC-EST-02, AC-EST-01, AC-MODE-01, AC-MODE-04, AC-PAGE-02, AC-MODE-02, AC-MODE-05, AC-EST-03, AC-EST-04, AC-PAGE-05); waiting on delivery: AC-STOP-01 (phase 14)
**Last audit:** 2026-12-19, whole PRD, at `ce5ce433`; batch 1 fixed and re-graded 2026-12-19
**PRD:** [kiln-parallel-phases-prd.md](./kiln-parallel-phases-prd.md)

Phases 1 to 13 are closed; phase 14, added by this audit, is open. No criterion is superseded. Short names for test files used below:
SP `src/engine/several-phases-at-once.integration.test.ts`, PP `src/engine/parallel-phases.integration.test.ts`,
PW `src/engine/phase-workspace.integration.test.ts`, PSR `src/engine/parallel-stops-and-restarts.integration.test.ts`,
PT `src/engine/parallel-thresholds.integration.test.ts`, PAUSE `src/live/parallel-pausing.integration.test.ts`,
APS `src/engine/alone-phase-states.integration.test.ts`, KR `src/kiln-run-parallel-phases.integration.test.ts`,
CHOICE `src/server/parallel-choice-browser.integration.test.ts`, PAGE `src/server/parallel-page-browser.integration.test.ts`,
RPB `src/server/run-pause-browser.integration.test.ts`, REQ `src/requirements/requirements.integration.test.ts`,
SCHED `src/engine/phase-schedule.test.ts`, EST `src/engine/parallel-estimate.test.ts`, PVT `src/engine/parallel-view.test.ts`,
PRF `src/control/phases-run-flags.test.ts`, PROMPTS `src/session/parallel-phase-prompts.test.ts`.

## By criterion

| Criterion | Grade | Parts covered | Tests | Code | Checked |
|---|---|---|---|---|---|
| AC-MODE-01 — The settings offer One at a time or In parallel | Weak | 7 of 9 | `view/src/screens/DocumentsFound.test.ts`, CHOICE, REQ, SP, PP | `view/src/components/PhasesRunSettings.svelte`, `src/state/phases-run.ts` | 2026-12-19 `ce5ce433` |
| AC-MODE-02 — In parallel asks for one number: two or three | Weak | 3 of 4 | CHOICE, PRF | `src/state/phases-run.ts`, `PhasesRunSettings.svelte` | 2026-12-19 `ce5ce433` |
| AC-MODE-03 — There is nothing else to set | Adequate | 5 of 5 | CHOICE, PP, SP | `src/server/local-server.ts`, `view/src/screens/DocumentsFound.svelte` | 2026-12-19 `ce5ce433` |
| AC-MODE-04 — The choice can be changed while the PRD runs | Weak | 5 of 7 | CHOICE, SP, PP, SCHED | `PhasesRunSettings.svelte`, `src/engine/engine.ts` | 2026-12-19 `ce5ce433` |
| AC-MODE-05 — A PRD saved before this change runs one at a time | Weak | 2 of 3 | `src/state/record-migration.test.ts`, `record-migration.integration.test.ts` | `src/state/records.ts` | 2026-12-19 `ce5ce433` |
| AC-EST-01 — Choosing In parallel shows an estimate as three figures | Weak | 5 of 7 | CHOICE, REQ | `PhasesRunSettings.svelte` | 2026-12-19 `ce5ce433` |
| AC-EST-02 — The figures come from the plan as Kiln would run it | Weak | 8 of 11 | EST, CHOICE, SP, PP | `src/engine/parallel-estimate.ts`, `PhasesRunSettings.svelte` | 2026-12-19 `ce5ce433` |
| AC-EST-03 — The estimate counts the plan's phases only, and says so | Weak | 2 of 3 | EST, CHOICE, REQ | `src/engine/parallel-estimate.ts`, `PhasesRunSettings.svelte` | 2026-12-19 `ce5ce433` |
| AC-EST-04 — A plan where no phase can run beside another says so | Weak | 4 of 5 | REQ, EST | `PhasesRunSettings.svelte` | 2026-12-19 `ce5ce433` |
| AC-START-01 — A phase starts when its dependencies are done and a place is free (high risk) | Adequate | 8 of 8 | SCHED, SP, PP, PSR, PT | `src/engine/phase-schedule.ts` | 2026-12-19 `ce5ce433` |
| AC-START-02 — What a phase waits for comes from the phase documents alone (high risk) | Adequate | 8 of 8 | EST, SCHED, SP | `src/plan/parallel-dependencies.ts` | 2026-12-19 `b398dfb1` |
| AC-TREE-01 — Each parallel phase works in a worktree and branch of its own | Adequate | 7 of 7 | PP, PW, SP, KR | `src/engine/phase-workspace.ts` | 2026-12-19 `ce5ce433` |
| AC-TREE-02 — A parallel phase's worktree and branch are removed once merged back (high risk) | Adequate | 8 of 8 | PW, PP, KR | `src/engine/phase-workspace.ts` | 2026-12-19 `ce5ce433` |
| AC-TREE-03 — A parallel phase's session knows it runs beside others | Weak | 5 of 8 | PROMPTS, PP | `prompts/phase-session-parallel*.txt`, `src/session/prompts.ts` | 2026-12-19 `ce5ce433` |
| AC-TREE-04 — With several repositories, each parallel phase has a workspace of its own | Adequate | 6 of 6 | KR, PW, PROMPTS | `src/engine/phase-workspace.ts` | 2026-12-19 `ce5ce433` |
| AC-MERGE-01 — A parallel phase is done only when its work is in the feature branch (high risk) | Adequate | 8 of 8 | PP, PW, KR, `src/session/session-output.test.ts`, `codex-output.test.ts` | `src/engine/checks.ts` | 2026-12-19 `ce5ce433` |
| AC-MERGE-02 — Each phase's own session merges its work back (high risk) | Adequate | 5 of 5 | PP, PROMPTS, KR | `src/engine/engine.ts`, `src/engine/checks.ts` | 2026-12-19 `b398dfb1` |
| AC-MERGE-03 — A merge back that can't be finished stops that phase and loses nothing (high risk) | Adequate | 8 of 8 | PP, PW, KR, SP, `view/src/lib/workspace.test.ts` | `src/engine/phase-workspace.ts`, `src/engine/snapshot.ts` | 2026-12-19 `ce5ce433` |
| AC-ALONE-01 — Attended, early-merge and merge-in phases run alone (high risk) | Adequate | 10 of 10 | SP, SCHED, PP, EST | `src/engine/phase-schedule.ts` | 2026-12-19 `b398dfb1` |
| AC-AUDIT-01 — Audits run alone, and the phases they add run in parallel | Weak | 5 of 9 | SP, PSR, `planned-test-fix-batches.integration.test.ts` | `src/engine/engine.ts` | 2026-12-19 `ce5ce433` |
| AC-SPLIT-01 — A phase that splits itself mid-build is followed in parallel too | Adequate | 5 of 5 | SP, PP | `src/engine/engine.ts` | 2026-12-19 `ce5ce433` |
| AC-STOP-01 — When one phase stops, the others carry on (high risk) | Weak, waiting on delivery | 21 of 22 | SP, PSR, PP, PAUSE, SCHED, `folder-setup-limits.integration.test.ts` | `src/engine/phase-schedule.ts`, `src/engine/engine.ts` | 2026-12-19 `b398dfb1` |
| AC-STOP-02 — Each pause control acts on the run or on one phase | Weak | 13 of 19 | PAUSE, RPB, PSR | `src/engine/engine.ts`, `src/live/pause-now.ts` | 2026-12-19 `ce5ce433` |
| AC-STOP-03 — Only a pause of the run holds the other phases | Weak | 9 of 12 | PAUSE, RPB | `src/engine/engine.ts`, `src/live/pause-now.ts` | 2026-12-19 `ce5ce433` |
| AC-THRESH-01 — An account's threshold comes down 5 points per other phase on it | Weak | 8 of 11 | `src/models/thresholds.test.ts`, PT | `src/models/thresholds.ts`, `src/engine/engine.ts` | 2026-12-19 `ce5ce433` |
| AC-THRESH-02 — The Accounts card marks the threshold in force | Adequate | 4 of 4 | PT, `src/engine/accounts.test.ts`, `AccountsCard.test.ts` | `src/engine/engine.ts`, `src/engine/accounts.ts` | 2026-12-19 `ce5ce433` |
| AC-CARD-01 — The Accounts card shows every account a phase is on | Weak | 8 of 11 | PT, `src/engine/accounts.test.ts` | `src/engine/accounts.ts`, `src/engine/engine.ts` | 2026-12-19 `ce5ce433` |
| AC-THRESH-03 — The settings say how the threshold comes down | Weak | 4 of 7 | CHOICE, EST | `PhasesRunSettings.svelte` | 2026-12-19 `ce5ce433` |
| AC-PAGE-01 — Each phase in progress has its own card | Weak | 20 of 26 | PAGE, SP, PSR, APS, PAUSE | `src/engine/snapshot.ts`, `view/src/components/PhaseCards.svelte` | 2026-12-19 `ce5ce433` |
| AC-PAGE-02 — A phase bringing in another's work says so | Weak | 1 of 3 | SP, PVT, PAGE | `src/engine/snapshot.ts`, `src/engine/parallel-view.ts` | 2026-12-19 `ce5ce433` |
| AC-PAGE-03 — The header says how many phases are running and what comes next | Weak | 9 of 21 | PVT, SP, PSR, PAUSE, `run-words.test.ts`, `track.test.ts` | `src/engine/parallel-view.ts`, `src/engine/snapshot.ts` | 2026-12-19 `ce5ce433` |
| AC-PAGE-04 — The phase plan says what each unstarted phase waits for | Weak | 14 of 25 | SCHED, PVT, SP, PSR, PT, APS, PAGE | `src/engine/parallel-view.ts`, `src/engine/snapshot.ts` | 2026-12-19 `ce5ce433` |
| AC-PAGE-05 — The PRD total counts time on the clock once | Weak | 1 of 2 | `src/session/timing.test.ts`, SP | `src/engine/snapshot.ts`, `src/session/timing.ts` | 2026-12-19 `ce5ce433` |
| AC-CLI-01 — Status lists every phase in progress, and a command says which phase (high risk) | Weak | 10 of 14 | SP, PSR, PRF, REQ | `src/control/projection.ts`, `src/control/commands.ts` | 2026-12-19 `b398dfb1` |
| AC-GUIDE-01 — The public guide describes running phases in parallel | Adequate | 10 of 10 | `src/parallel-phases-guide.test.ts` | `README.md`, `docs/kiln-command-line-and-bot-control.md` | 2026-12-19 `ce5ce433` |

Red checks seen red at `ce5ce433`: AC-START-01 (the maximum), AC-TREE-02 (removal once merged back), AC-MERGE-01
(Merged back verdict), AC-MERGE-03 (the stop names the kept worktree), AC-TREE-04 (a requested repository's worktree for
the phase), AC-SPLIT-01 (a part judged as its split phase), AC-THRESH-02 (threshold in force), AC-GUIDE-01 (the 5
points), AC-MODE-03 (no other setting). AC-MODE-02 stayed green: accepting 4 as a maximum fails no test (CHOICE's
`{atMost: 4}` is refused for a different reason, as `{atMost: 3}` is; PRF passes too). AC-TREE-01 is not yet seen to fail.

Red checks of batch 1's new tests, 2026-12-19: AC-ALONE-01 seen red (an Early merge line no longer read as running
alone); AC-START-02 seen red (a None list read as every earlier phase: the two phases changing the same file no longer
start together); AC-CLI-01 seen red twice (`carry-on` dropped from the one-phase actions; each phase's control reasons
blanked in status); AC-MERGE-02's trace filter seen to catch `-C <dir> push`, `-c … rebase` and `--no-pager commit`
lines (the break is on a write guard, so it is checked against recorded lines, not code); AC-STOP-01's recovered phase
that stops again seen red with both of `recovering`'s clearing conditions broken (the stop condition alone stays green,
since the resumed session runs first). Red check not possible for two AC-STOP-01 parts: a stop of the whole run for a
broken plan holds every start a second way, since each start read fails while the plan doesn't read (the hold itself is
seen in PSR's Feature branch current stop); and a phase the run's Pause now was still pausing when Kiln stopped is kept
paused at several independent points (its recorded stop, its hold in recovery, the restart review), so five separate
breaks stayed green while a crude break showed the test runs that path.

## To fix, in order

**Batch 2 of 6:** AC-STOP-01, AC-CLI-01
**Batch 3 of 6:** AC-PAGE-03, AC-PAGE-04
**Batch 4 of 6:** AC-PAGE-01, AC-STOP-02, AC-STOP-03
**Batch 5 of 6:** AC-AUDIT-01, AC-THRESH-01, AC-CARD-01, AC-THRESH-03, AC-TREE-03
**Batch 6 of 6:** AC-EST-02, AC-EST-01, AC-MODE-01, AC-MODE-04, AC-PAGE-02, AC-MODE-02, AC-MODE-05, AC-EST-03, AC-EST-04, AC-PAGE-05

**Weak**
- **AC-STOP-01** (high risk): 1 stated part untested: after Resume Kiln, the hold on new starts lifts once a recovered phase is waiting for usage again (built: `recovering` clears on `facts.wait`). Fix: in PSR, shaped like "one Resume Kiln…", keep the clock before phase 3's reset so Resume Kiln puts it back to waiting, let phase 1 resume, and assert phase 4's row no longer reads `run_held: recovery`, then that it starts on another account (`engine.changeModel` to Codex) or reads `account_at_limit`. The other part still open, a broken plan that a merged-back phase caused being cleared by mending it and Check again, is build work: see Waiting.
- **AC-CLI-01** (high risk): 4 of 14 parts.
  - A paused or pausing phase reported with its own pause status. Fix: in PAUSE, with one phase paused by its own Pause now while another runs, assert `statusProjection(...).phases_in_progress` gives the paused phase's pause status (pausing, then paused) and the running one's `null`.
  - Each phase's controls where the phases differ: the SP billing-hold test compares each phase's controls with `controlView`, but both phases are at Needs you, so one phase's controls reported for the other would pass. Fix: in SP "leaves one phase's stop to that phase…", with phase 1 at Needs you and phase 2 running, assert phase 1's resume available and take-over unavailable, and phase 2's the reverse, from those states.
    tried 2026-12-19: pinned each phase's control availability and reason against `controlView`, and Resume and take-over, in the billing-hold test; the re-grader found both phases there are in the same state.
  - `--phase` acting on the named phase only, for message, reply, carry-on, start-again, locate-repository and handoff. Fix: in a parallel run with one phase running and one stopped, send each through `/api/control/v1/commands` with `phase` and assert only that phase is affected (its session gets the message or reply; only its `sessionIds` grow; handoff names its session; locate answers its question).
  - Mark complete (`waive-and-advance` with the offered check run) given no phase, at a stop of the whole run while phases hold a place, acts on that stop. Fix: in PSR "lets the running phase land…", while the Feature branch current stop stands and phases 2 and 3 hold places, Mark complete with no phase and assert the run's stop is cleared and each phase's own stop is untouched.
- **AC-PAGE-03**: 12 of 21 parts unpinned at the engine: state order (Needs you over lower states, Interrupted over Running, Running over Pausing/Paused/Waiting, Paused over Waiting), the additions `run_stopped`, `wait_for_stopped`, `runs_alone`, the run stop's title and time ranked first, "up to N at once" with one phase in progress, the Next-marked row after Running now, and Needs you on the home line and terminal. Fix: assert `buildSnapshot(engine).header` at moments PSR, SP and PAUSE already reach (PSR ~l.80 and ~l.196; SP "leaves one phase's stop…" and "runs a phase that needs a person…"); a unit test that `HEADER_ORDER` matches the PRD; a `run-words.test.ts` case where a later row is marked Next.
- **AC-PAGE-04**: 11 of 25 parts: the words for a dependency waiting for usage, the billing, pause, Pause after, restart and exit holds; the run-stop and billing holds on a real row; a split part's name; only the earliest `no_place` row marked Next; the "started one at a time" tag and the tag on a row at all (the browser test's snapshot is hand-built); no lines under One at a time. Fix: `planWaitLine` assertions in PVT for each hold; row assertions in PSR/APS for `run_stop`, `billing` and `restart`; an SP case with two `no_place` rows; in SP "applies a change of choice…" assert rows carry no `waits`/`runsAlone` under One at a time, then `runsAlone: one_at_a_time` and `behind_runs_alone` after switching, and `runsAlone: attended` in "runs a phase that needs a person…".
- **AC-PAGE-01**: 6 of 26 parts: cards in plan order; the card while a stop is recorded but the pause not yet released; "Action required" for a billing or restart hold; the restart card above the phase cards; today's Needs you page with no phase holding a place. Fix in PAGE: assert `[data-phase-card]` order on the out-of-order resting fixture; waiting entries with `resumeHeldBy` billing and restart asserting their lines; `[data-restart-review]` before the first card; a snapshot with `runStops` and no `inProgress` showing today's page; in PAUSE l.255–263 pin `current` on the unreleased card and add a matching PAGE fixture.
- **AC-STOP-02**: 6 of 19 parts: the run's Pause now withheld when no running phase can pause; After held pending by a phase at Needs you; Cancel during a usage wait; a message or reply acting on one phase only; a terminal takeover acting on one phase; an audit in an In-parallel run keeping today's controls. Fix: PAUSE cases with both phases on Codex (`runOffer` unavailable, `live/pause-run` refused), a Needs-you phase under Pause after, `live/message` to phase 1 only, the terminal-registry fixture on a parallel phase, and an audit reached under In parallel; in PSR's usage test, `cancel-pause` during the wait.
- **AC-STOP-03**: 3 of 12 parts: a phase taken over in a terminal holds only its dependants; the others-carry-on panel when a phase can start but none runs; at a Folder missing Start a phase taken over in a terminal stays paused. Fix: one darwin PAUSE test with the terminal-registry fixture on phase 1 (phase 3 depends on it) covering the first and third; an `othersCarryOn` check with a schedule that returns starts and nothing running.
- **AC-AUDIT-01**: 4 of 9 parts: the delivery audit's start against the phases' `doneAt` (the assertion after `done("2")` races the pass); phases a test audit adds running in parallel; fix batches in the audit's order under In parallel. Fix: in SP "phases an audit adds…", compare each audit's first run start with the phases' `doneAt` and wait for a pass before asserting no audit launched; a scripted test audit adding two independent phases; assert batch 1 then batch 2.
- **AC-THRESH-01**: 3 of 11 parts: a phase that is stopped, waiting or paused still counts on its account; a fallback with phases on it is judged at a lowered figure and one with none at its own; other PRDs keep their own threshold. Fix: in PT2 (phase 2 waiting) assert the Claude entry still has `phases: 2`, `threshold: 90`; a PT case with Codex at ~92 and a phase on it; a second PRD's engine on the same account asserting 95.
- **AC-CARD-01**: 3 of 11 parts: an account whose only phase is stopped or waiting is still tagged In use; a tie led by the account the earliest phase is on, from the engine; the earliest unstarted phase as the line's subject when no phase could start. Fix: in PT2 assert the tag while phase 2 waits; a PT case with phase 1 on Codex and phase 2 on Claude; a PT case at 2 with plan `None, None, 1, 2` and both places held asserting subject "phase 3".
- **AC-THRESH-03**: 3 of 7 parts: the "Fallback" label and both figures at 2 and at 3 are pinned only by substrings. Fix: in CHOICE assert the full `.phases-setting .fallback` text at 2, at 3 and with mixed thresholds (including "Up to 3 phases at once").
- **AC-TREE-03**: 3 of 8 parts: the start prompt's "rules for working beside another session"; the several-repository start prompt saying other phases run beside it; the resume prompt's beside-others sentence and carry-over line. Fix: three `toContain` assertions in PROMPTS, each seen red by deleting its sentence from the template.
- **AC-EST-02**: 3 of 11 parts: the Phases line "can run beside another", the Tokens line "Merging phases back and re-running tests", and the drawn diagram groups (only the separately built aria-label is pinned). Fix: in CHOICE assert both lines and the `.groups .group` structure against the mockup groups.
- **AC-EST-01**: 2 of 7 parts: the Phases and Tokens lines (with AC-EST-02) and the order diagram → Fallback → worktree line. Fix: in CHOICE assert the DOM order inside `.parallel`.
- **AC-MODE-01**: 2 of 9 parts: the choice belongs to one PRD alone; a plan with an older or unreadable dependency list offers the same choice. Fix: two PRD harnesses on one Kiln home, asserting PRD B stays One at a time after A chooses In parallel; a DocumentsFound render with "All prior phases" showing the same buttons.
- **AC-MODE-04**: 2 of 7 parts: the run page's "One at a time" line with Change; Change opening with the current choice and number pressed. Fix: in CHOICE, after switching to One at a time click Done and assert the row; right after Change assert In parallel and 3 pressed.
- **AC-PAGE-02**: 2 of 3 parts: the card path naming phases merged back while several are in progress (only a hand-built snapshot renders it); a phase that merged back before this one started is not named. Fix: in SP at 2 with three phases, hold phase 1 at Merge back, land phase 2, assert phase 1's `inProgress` entry names "2" and phase 3's names nothing.
- **AC-MODE-02**: red check stayed green: a maximum of 4 is accepted at the API and the command line without any test failing. Fix: once In parallel is chosen, POST `{atMost: 4}` and assert 400 with "At most, at once takes 2 or 3."; in PRF, assert `--at-most 4` is refused by the 2-or-3 rule.
- **AC-MODE-05**: 1 of 3 parts: a PRD saved before the upgrade and not yet started reads One at a time. Fix: in `record-migration.test.ts`, migrate a schema 33 record with no `startedAt` and assert no `phasesRun` and `phasesRunOf` gives One at a time.
- **AC-EST-03**: 1 of 3 parts: the no-parallel sentence's "are counted when they are added". Fix: in REQ assert the full sentence (also covers AC-EST-04).
- **AC-EST-04**: 1 of 5 parts: "No planned phase can run beside another" is never asserted. Fix: as AC-EST-03.
- **AC-PAGE-05**: 1 of 2 parts: no test pins the PRD total in a run where phases overlap, so summing the phases' times would pass. Fix: in SP's first test assert `feature.timing.runningMs` equals the overlap-once total and is below the plain sum, and each row keeps its own.

**Strong, if asked** (high-risk criteria)
- **AC-MERGE-02:** red-check the done check's part (make `mergedBackCheck` pass whatever origin's tip is), and trace Kiln's git calls in a run with several repositories and in one whose session leaves changes uncommitted.
- **AC-ALONE-01:** seen red on the Early merge reading; break a phase already running alone as a barrier, and run an Early merge and a "First step: merge" phase through the engine.
- **AC-START-02:** seen red on None; break the every-earlier fallback for a list Kiln can't read.
- **AC-START-01:** seen red on the maximum only; break the wait for an unfinished dependency and the held-place counting too.
- **AC-TREE-02:** seen red on removal once merged back; the refusal itself is a deletion guard and can't be red-checked.
- **AC-MERGE-01:** seen red on the Merged back verdict; break the Closed-line and uncommitted rows in turn.
- **AC-MERGE-03:** seen red on the stop naming its worktree; never-discard rests on refusal guards that can't be red-checked.

## Waiting
- **AC-STOP-01:** waiting on delivery, phase 14 ([phase-14-mend-a-plan-a-merged-back-phase-broke.md](./phase-14-mend-a-plan-a-merged-back-phase-broke.md)). Once a parallel phase merges back at a commit where the plan doesn't read, mending the documents and pressing Check again never clears the run's stop: every read re-reads the plan at that phase's completion commit. The test that showed it was cut back to the stop, the running phase landing and nothing starting; phase 14's build carries the rest.
