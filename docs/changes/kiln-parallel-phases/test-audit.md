# Test audit: Kiln Parallel Phases

**Status:** 14 to fix (AC-STOP-02, AC-STOP-03, AC-AUDIT-01, AC-THRESH-01, AC-CARD-01, AC-THRESH-03, AC-TREE-03, AC-EST-01, AC-EST-02, AC-EST-04, AC-MODE-01, AC-MODE-02, AC-MODE-04, AC-MODE-05)
**Last audit:** 2026-12-20, whole PRD, at `1901b9d1` (re-audit after Phase 14; the 22 rows below Adequate and AC-MERGE-01 re-assessed)
**PRD:** [kiln-parallel-phases-prd.md](./kiln-parallel-phases-prd.md)

Phases 1 to 14 are closed. No criterion is superseded. Short names for test files used below:
SP `src/engine/several-phases-at-once.integration.test.ts`, PP `src/engine/parallel-phases.integration.test.ts`,
PW `src/engine/phase-workspace.integration.test.ts`, PSR `src/engine/parallel-stops-and-restarts.integration.test.ts`,
PT `src/engine/parallel-thresholds.integration.test.ts`, PAUSE `src/live/parallel-pausing.integration.test.ts`,
APS `src/engine/alone-phase-states.integration.test.ts`, KR `src/kiln-run-parallel-phases.integration.test.ts`,
CHOICE `src/server/parallel-choice-browser.integration.test.ts`, PAGE `src/server/parallel-page-browser.integration.test.ts`,
RPB `src/server/run-pause-browser.integration.test.ts`, REQ `src/requirements/requirements.integration.test.ts`,
SCHED `src/engine/phase-schedule.test.ts`, EST `src/engine/parallel-estimate.test.ts`, PVT `src/engine/parallel-view.test.ts`,
PRF `src/control/phases-run-flags.test.ts`, PROMPTS `src/session/parallel-phase-prompts.test.ts`,
FSL `src/engine/folder-setup-limits.integration.test.ts`.

## By criterion

| Criterion | Grade | Parts covered | Tests | Code | Checked |
|---|---|---|---|---|---|
| AC-MODE-01 — The settings offer One at a time or In parallel | Weak | 7 of 9 | `view/src/screens/DocumentsFound.test.ts`, CHOICE, REQ, SP, PP, SCHED | `view/src/components/PhasesRunSettings.svelte`, `src/state/phases-run.ts` | 2026-12-20 `1901b9d1` |
| AC-MODE-02 — In parallel asks for one number: two or three | Weak | 1 of 3 | CHOICE, PRF | `src/state/phases-run.ts`, `PhasesRunSettings.svelte` | 2026-12-20 `1901b9d1` |
| AC-MODE-03 — There is nothing else to set | Adequate | 5 of 5 | CHOICE, PP, SP | `src/server/local-server.ts`, `view/src/screens/DocumentsFound.svelte` | 2026-12-19 `ce5ce433` |
| AC-MODE-04 — The choice can be changed while the PRD runs | Weak | 5 of 6 | CHOICE, SP, SCHED | `PhasesRunSettings.svelte`, `src/engine/engine.ts` | 2026-12-20 `1901b9d1` |
| AC-MODE-05 — A PRD saved before this change runs one at a time | Weak | 4 of 5 | `src/state/record-migration.test.ts`, `record-migration.integration.test.ts` | `src/state/records.ts` | 2026-12-20 `1901b9d1` |
| AC-EST-01 — Choosing In parallel shows an estimate as three figures | Weak | 5 of 8 | CHOICE, REQ | `PhasesRunSettings.svelte` | 2026-12-20 `1901b9d1` |
| AC-EST-02 — The figures come from the plan as Kiln would run it | Weak | 11 of 14 | EST, CHOICE, SP, PP | `src/engine/parallel-estimate.ts`, `PhasesRunSettings.svelte` | 2026-12-20 `1901b9d1` |
| AC-EST-03 — The estimate counts the plan's phases only, and says so | Adequate | 3 of 3 | EST, CHOICE, SP | `src/engine/parallel-estimate.ts`, `src/engine/engine.ts`, `PhasesRunSettings.svelte` | 2026-12-20 `1901b9d1` |
| AC-EST-04 — A plan where no phase can run beside another says so | Weak | 7 of 8 | REQ, EST | `PhasesRunSettings.svelte` | 2026-12-20 `1901b9d1` |
| AC-START-01 — A phase starts when its dependencies are done and a place is free (high risk) | Adequate | 8 of 8 | SCHED, SP, PP, PSR, PT | `src/engine/phase-schedule.ts` | 2026-12-19 `ce5ce433` |
| AC-START-02 — What a phase waits for comes from the phase documents alone (high risk) | Adequate | 8 of 8 | EST, SCHED, SP | `src/plan/parallel-dependencies.ts` | 2026-12-19 `b398dfb1` |
| AC-TREE-01 — Each parallel phase works in a worktree and branch of its own | Adequate | 7 of 7 | PP, PW, SP, KR | `src/engine/phase-workspace.ts` | 2026-12-19 `ce5ce433` |
| AC-TREE-02 — A parallel phase's worktree and branch are removed once merged back (high risk) | Adequate | 8 of 8 | PW, PP, KR | `src/engine/phase-workspace.ts` | 2026-12-19 `ce5ce433` |
| AC-TREE-03 — A parallel phase's session knows it runs beside others | Weak | 5 of 12 | PROMPTS, PP, KR | `prompts/phase-session-parallel*.txt`, `prompts/resume-carry-on-parallel-phase.txt`, `src/session/prompts.ts` | 2026-12-20 `1901b9d1` |
| AC-TREE-04 — With several repositories, each parallel phase has a workspace of its own | Adequate | 6 of 6 | KR, PW, PROMPTS | `src/engine/phase-workspace.ts` | 2026-12-19 `ce5ce433` |
| AC-MERGE-01 — A parallel phase is done only when its work is in the feature branch (high risk) | Adequate | 13 of 13 | PP, PW, KR, `src/session/session-output.test.ts`, `codex-output.test.ts` | `src/engine/checks.ts`, `src/engine/snapshot.ts`, `src/engine/engine.ts` | 2026-12-20 `98d4a2d6` |
| AC-MERGE-02 — Each phase's own session merges its work back (high risk) | Adequate | 5 of 5 | PP, PROMPTS, KR | `src/engine/engine.ts`, `src/engine/checks.ts` | 2026-12-19 `b398dfb1` |
| AC-MERGE-03 — A merge back that can't be finished stops that phase and loses nothing (high risk) | Adequate | 8 of 8 | PP, PW, KR, SP, `view/src/lib/workspace.test.ts` | `src/engine/phase-workspace.ts`, `src/engine/snapshot.ts` | 2026-12-19 `ce5ce433` |
| AC-ALONE-01 — Attended, early-merge and merge-in phases run alone (high risk) | Adequate | 10 of 10 | SP, SCHED, PP, EST | `src/engine/phase-schedule.ts` | 2026-12-19 `b398dfb1` |
| AC-AUDIT-01 — Audits run alone, and the phases they add run in parallel | Weak | 7 of 9 | SP, PSR, `planned-test-fix-batches.integration.test.ts` | `src/engine/engine.ts` | 2026-12-20 `1901b9d1` |
| AC-SPLIT-01 — A phase that splits itself mid-build is followed in parallel too | Adequate | 5 of 5 | SP, PP | `src/engine/engine.ts` | 2026-12-19 `ce5ce433` |
| AC-STOP-01 — When one phase stops, the others carry on (high risk) | Adequate | 33 of 33 | PSR, SP, PP, PAUSE, SCHED, PT, FSL | `src/engine/phase-schedule.ts`, `src/engine/engine.ts`, `src/engine/plan-reconciliation.ts` | 2026-12-20 `98d4a2d6` |
| AC-STOP-02 — Each pause control acts on the run or on one phase | Weak | 15 of 21 | PAUSE, RPB, PSR | `src/engine/engine.ts`, `src/live/pause-now.ts` | 2026-12-20 `1901b9d1` |
| AC-STOP-03 — Only a pause of the run holds the other phases | Weak | 11 of 14 | PAUSE, RPB | `src/engine/engine.ts`, `src/live/pause-now.ts` | 2026-12-20 `1901b9d1` |
| AC-THRESH-01 — An account's threshold comes down 5 points per other phase on it | Weak | 6 of 14 | `src/models/thresholds.test.ts`, PT, `AccountsCard.test.ts` | `src/models/thresholds.ts`, `src/engine/engine.ts` | 2026-12-20 `1901b9d1` |
| AC-THRESH-02 — The Accounts card marks the threshold in force | Adequate | 4 of 4 | PT, `src/engine/accounts.test.ts`, `AccountsCard.test.ts` | `src/engine/engine.ts`, `src/engine/accounts.ts` | 2026-12-19 `ce5ce433` |
| AC-CARD-01 — The Accounts card shows every account a phase is on | Weak | 8 of 10 | PT, `src/engine/accounts.test.ts`, `AccountsCard.test.ts` | `src/engine/accounts.ts`, `src/engine/engine.ts` | 2026-12-20 `1901b9d1` |
| AC-THRESH-03 — The settings say how the threshold comes down | Weak | 3 of 7 | CHOICE, EST | `PhasesRunSettings.svelte` | 2026-12-20 `1901b9d1` |
| AC-PAGE-01 — Each phase in progress has its own card (high risk) | Adequate | 29 of 29 | PAGE, SP, PSR, APS, PAUSE | `src/engine/snapshot.ts`, `src/engine/engine.ts`, `view/src/components/PhaseCards.svelte`, `view/src/components/PhaseCardStop.svelte`, `view/src/screens/Waiting.svelte`, `view/src/lib/phases-in-progress.ts` | 2026-12-20 `11a4c7a7` |
| AC-PAGE-02 — A phase bringing in another's work says so | Adequate | 6 of 6 | SP, PVT, PAGE | `src/engine/snapshot.ts`, `src/engine/parallel-view.ts`, `view/src/components/CurrentPhase.svelte` | 2026-12-20 `11a4c7a7` |
| AC-PAGE-03 — The header says how many phases are running and what comes next | Adequate | 28 of 28 | PVT, SP, PSR, APS, PAUSE, PAGE, `run-words.test.ts`, `track.test.ts` | `src/engine/parallel-view.ts`, `src/engine/snapshot.ts`, `src/engine/run-words.ts`, `src/control/run-line.ts`, `src/underway-output.ts`, `src/home/scan.ts` | 2026-12-20 `11a4c7a7` |
| AC-PAGE-04 — The phase plan says what each unstarted phase waits for | Adequate | 25 of 25 | SCHED, PVT, SP, PSR, PT, APS, PAGE, EST | `src/engine/phase-schedule.ts`, `src/engine/parallel-view.ts`, `src/engine/snapshot.ts` | 2026-12-20 `11a4c7a7` |
| AC-PAGE-05 — The PRD total counts time on the clock once | Adequate | 2 of 2 | SP, `src/session/timing.test.ts` | `src/engine/snapshot.ts`, `src/session/timing.ts` | 2026-12-20 `ae9ee371` |
| AC-CLI-01 — Status lists every phase in progress, and a command says which phase (high risk) | Adequate | 12 of 12 | SP, PSR, PAUSE, PRF, REQ | `src/control/projection.ts`, `src/control/commands.ts`, `src/control/client.ts`, `src/engine/engine.ts` | 2026-12-20 `45711308` |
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
that stops again seen red with both of `recovering`'s clearing conditions broken. Red check not possible for two
AC-STOP-01 parts: a stop of the whole run for a broken plan holds every start a second way, since each start read fails
while the plan doesn't read; and a phase the run's Pause now was still pausing when Kiln stopped is kept paused at
several independent points, so five separate breaks stayed green while a crude break showed the test runs that path.

Red check at `1901b9d1`, 2026-12-20: AC-EST-03 seen red (twice): with `parallelEstimates` laying out the saved plan
instead of the plan as scheduled, SP "estimates the phases that haven't started…" fails on the phase the waived order
adds.

Red checks of round 2's batch 1 tests, 2026-12-20, each seen red twice: AC-STOP-01, a phase at Needs you stops
counting against the maximum (PSR "keeps its place…": Phase 3 starts beside it); a recovered phase waiting for usage
stays recovering (PSR "once Resume Kiln has put a phase back to waiting…": Phase 4 stays held); a phase waiting for usage
counted done for the phases that wait for it (PSR "holds a phase that waits for it…"). AC-CLI-01: the projection
reports the first phase's controls for every phase (PSR "each phase's own controls…" and PAUSE "reports each phase's
own controls…"); pause status swapped between Paused and Pausing (PAUSE's run Pause now and own-pause tests); a named
instruction applied to another phase, for reply and locate, then start-again, carry-on and message one at a time;
`kiln handoff --phase` reading no phase; check-again, the waive-and-advance recheck and the confirmed Mark complete each
dropped from the run stop's no-phase rule (PSR "…given no phase act on the run's stop…"). An earlier break that left a
stopped phase out of `holding` stayed green: the schedule then offers that phase as a start, which takes the free place
anyway, so the break never freed it. The batch's commit gate, the full `npm run test:integration` at `45711308`: 3074
passed, 2 skipped, 8 failed under load in 96.5 minutes; each of the 8 passes run alone, and none tests these criteria.

Red checks of round 2's batch 2 tests, 2026-12-20, each seen red twice: AC-STOP-01, every phase held while any account
is at its limit (PSR "lets a phase that would launch on another account start…": Phase 3 on Codex never starts); a
waiting phase left out of the places held (the same test: Phase 3 starts while Phase 1 waits); a recovered phase found
done kept as recovering (PSR "a recovered phase found done…": it still holds a place). AC-MERGE-01, Merge back left out
of the steps before a session exists (PP "shows Merge back as the last step before the phase's session exists…");
Everything committed judged in the first repository only (PW "a phase in several repositories…"); the engine not
telling the session's reader the phase merges back (PP "makes Merge back current at the session's first rebase…").
AC-PAGE-01, the engine's lanes left in start order (SP "lists the phases in progress in plan order…") and the page's
cards left unsorted (PAGE "puts the cards in plan order…"); an interrupted card's steps read from an empty session (PSR
"one Resume Kiln…"); the billing and restart hold lines (PAGE "puts the cards in plan order…", "after a restart…"); the
restart review moved below the cards; the run's card shown only beside two or more phases, and shown with none (PAGE
"shows the whole run's stop on a card above the one phase…"). Red check not possible for AC-PAGE-01's billing hold on a
waiting phase's automatic resume (PSR "doesn't resume by itself at its reset while another phase's billing approval is
pending…"): three independent guards hold it (the lane hold, the wait's own billing check and the launch's billing
check); with the first two broken it stayed held, a probe showed the resume path reached, and the third is the launch's
billing guard, which decides whether a session is sent. The batch's commit gate, the full `npm run test:integration` at
`98d4a2d6`: 3088 passed, 2 skipped, 2 failed under load in 87 minutes; both failures are home-screen tests outside these
criteria, and each passes run alone.

Red checks of round 2's batch 3 tests, 2026-12-20, each seen red twice: AC-PAGE-05, overlapping runs summed in
`runTiming` (SP "counts the time two phases ran at once once…": 115 minutes for 95) and a row's time taken over every
phase's sessions (the same test: phase 1's row 50 minutes for 40). AC-PAGE-03, `HEADER_ORDER` reversed (PVT's order
test, SP "leads with the phase that needs the person…", PSR "keeps its place while the phase beside it lands…"); the
waits-for-a-stopped-phase row dropped (SP "leads with…": phase 4's row wins); the runs-alone row dropped (APS "reads
Interrupted…"); the run-stopped row dropped (APS "has its own Needs you card…", SP "keeps one billing hold…"); the plan
stop's title lost (APS); the terminal's stop time dropped, for a phase and for the run (SP "leads with…", APS); the home
Needs you line's additions dropped (SP "leads with…" and "keeps one billing hold…"); the home line's additions dropped
(PAUSE's run Pause now test, pausing); the track outlining only the first phase (SP "starts each phase…"); Running now's
next step ignoring Next, and no delivery audit once no phase is left (`run-words.test.ts`). AC-PAGE-01, a waiting card
given no wait or another phase's (PSR "keeps its place…"); in the built view, a waiting card's and a paused card's steps
dropped, a waiting card's signed-in account dropped (PAGE "gives a pausing, a paused…"), a stopped card's hand-back screen
swapped for the plain Needs you screen (PAGE "gives each Needs you card…"), and the repository question and a usage-limit
stop's two ways dropped on a card (PAGE "gives a card stopped for a repository…"). A first AC-PAGE-01 break, every card
given the run's waiting phase, stayed green because each card is built inside its own phase's scope, where that phase is
the waiting one: the break changed nothing. The run of every red-checked file together had one failure under load, PSR's
"…given no phase act on the run's stop…" (AC-CLI-01), untouched by this batch; it passed twice run alone. The batch's
commit gate, the full `npm run test:integration` at `ae9ee371`: 3093 passed, 2 skipped, 1 failed under load in 89 minutes; the failure, PAUSE "reports each phase's own controls where the phases differ…" (AC-CLI-01), is untouched by this batch and passes twice run alone.

Red checks of round 2's batch 4 tests, 2026-12-20, each seen red twice: AC-PAGE-04, each plan row's words for a dependency
waiting for usage, the run's pause, Pause after, billing and Resume Kiln changed (PVT); the Runs alone tag not set (SP "runs a
phase that needs a person…" and "applies a change of choice…"), not set on a started phase (the first), and a phase started
one at a time given the attended why (the second); every `no_place` row marked Next (the second); a split part's name dropped
(SP "starts the parts…"); the run stop's and the billing decision's rows swapped and the billing row alone (PSR "lets the
running phase land…" and "stops the run…"); a run hold placed below a phase that runs alone, and a phase following one that
runs alone placed below waiting for a place (SCHED "stops at a phase that runs alone…"). AC-PAGE-03, the line's runs-alone
row placed below "starts when one finishes" (SP "names the phase that runs alone…"), above the waits-for-a-stopped-phase row
(SP "leads with…"), and its waiting-to-run-alone branch dropped (SP "names the phase that runs alone…", "runs a phase that
needs a person…"). AC-PAGE-02, the Merge back gate removed and a phase merged back before this one started named (SP "names
on a phase's own card…"); dropping the plan-order sort stayed green, because the record's whole-number phase keys already
iterate in plan order, so the order (implied) is not yet seen to fail. AC-PAGE-01, in the built view, a running card given the
run's current phase (PAGE "gives each running card…"), its Control live session link pointed at the run's phase (the same),
and a Check again added to a waiting card (PAGE "gives a pausing…"). The run of every red-checked file
together passed (44 tests). The batch's commit gate, the full `npm run test:integration` at `11a4c7a7`: 3097 passed, 2
skipped, none failed, in 93 minutes; the unit suite, 2265 passed.

## To fix, in order

**Batch 5 of 7:** AC-STOP-02, AC-STOP-03, AC-AUDIT-01
**Batch 6 of 7:** AC-THRESH-01, AC-CARD-01, AC-THRESH-03, AC-TREE-03
**Batch 7 of 7:** AC-EST-01, AC-EST-02, AC-EST-04, AC-MODE-01, AC-MODE-02, AC-MODE-04, AC-MODE-05

**Weak**
- **AC-STOP-02**: 6 of 21 parts.
  - After stays a request while a phase is at Needs you, and becomes the pause once that phase is done. Fix: phase 1 stops at Needs you, submit `request-pause`, let phase 2 land; assert `pause.activeSince` unset and phase 3 unstarted; finish phase 1 and assert it is set.
  - After's Cancel offered through a phase's usage wait. Fix: in PSR "keeps its place…" after `request-pause`, assert `cancel-pause` available and `pause.after` available, submit it, and assert row 4 no longer waits `pause_after`.
  - A message and a reply act on that phase only (with AC-CLI-01's `--phase` gap). Fix: in PAUSE, `message` to phase 2 reaches only phase 2's session; `reply` to phase 1 with both at Needs you relaunches only phase 1 with the message.
  - Cancel of a phase's own Pause now withdraws only its hold. Fix: take phase 1 over, POST `live/cancel-take-over` with `X-Kiln-Phase: 1`; assert its hold gone, phase 2's none and no run pause.
  - An audit in an In-parallel run keeps today's pause controls. Fix: in SP "phases an audit adds…", while an audit runs assert `pause.runOffer` and `afterLabel` undefined and `take-over`, `request-pause` as today.
  - Implied: the run's Pause now withheld when no running phase can pause. Fix: in PAUSE with both phases on Codex, `runOffer` unavailable and `live/pause-run` refused.
- **AC-STOP-03**: 3 of 14 parts.
  - The others-carry-on panel when a phase can start but none runs. Fix: a unit test of `othersCarryOn` with a stubbed schedule that returns starts and nothing running, or a PAUSE case caught before the start.
  - Hand-backs other than Resume end the run's pause: a phase at Needs you answered by reply or Mark complete, and a phase paused on its own resumed. Fix: in PAUSE, (a) run's Pause now while phase 2 stops at Needs you, then `reply` or `verify-and-advance` with phase "2", assert `liveControl.run` undefined and the next phase starts; (b) phase 3 paused on its own beside the run's pause over 1 and 2, Resume 3, assert the run's pause ends and holds 1 and 2 stay.
  - Cancel lets the schedule start a waiting phase. Fix: in PAUSE at 2 with a third phase waiting for a place, Cancel the run's pause, let a phase land, assert the third starts.
- **AC-AUDIT-01**: 2 of 9 parts: phases a test audit adds running in parallel, with the next audit waiting for them; fix batches under In parallel in the audit's order. Fix: in SP's "phases an audit adds" describe, a test audit returning `gap: true, gapPhases: 2`; assert both added phases run at once and no audit starts until both are done (the next audit's start ≥ both `doneAt`); in "run side by side…", assert the first fix session's prompt names AC-RET-01 and the second's AC-RET-02.
- **AC-THRESH-01**: 8 of 14 parts.
  - A phase waiting or stopped still counts on its account, and the figure goes back up once one of two phases finishes. Fix: in PT2, with phase 2 waiting, the Claude entry `{phases: 2, threshold: 90}`; in PT3, once phase 2 is done, `threshold: 95` with `phases: 1`.
  - A fallback with no phase on it judged at its own figure (Codex at 10% can't tell 95 from 90), and one with a phase on it at the lowered figure. Fix: PT1 with `codexUsage(92)`, phase 2 still starts on Codex; a case at 3 with phase 2 on Codex, both accounts at 92, phase 3 not started on Codex (88 does).
  - A phase that runs alone and an audit meet their own threshold. Fix: a runs-alone phase (and the audit after the last phase) with Claude Weekly at 92 launches on Claude with no fallback.
  - One at a time with two phases still on one account, and the other fallback settings. Fix: in PT3 switch to One at a time and assert `threshold: 95`, no `rule`; with For everything no lowered threshold or rule; under Never no threshold.
- **AC-CARD-01**: 2 of 10 parts: an account whose phase is waiting or stopped still tagged; the earliest unstarted phase as the line's subject when nothing could start (the `firstUnstarted` branch, reached today only through One at a time's early return). Fix: in PT2 with phase 2 waiting, `tagText(entries[0])` "In use by 2 phases"; a PT case at 2 with plan `None, None, 1, 2` and both places held, `accountsContext(undefined,false).subject?.name` "phase 3".
- **AC-THRESH-03**: 4 of 7 parts: the "Fallback" label and the full lines at 2 and 3 are pinned by substrings only; no line with fallbacks For everything. Fix: in CHOICE, `.phases-setting .fallback .small-label` textContent "Fallback"; the value textContent exactly "At 90% of a limit while two phases are in progress on an account, 95% with one." at 2 and "At 85% of a limit while three phases are in progress on an account, 90% with two, 95% with one." at 3; after the Never step, set `use: "everything"` and assert no `.fallback`.
- **AC-TREE-03**: 7 of 12 parts: the method's rules for working beside another session (one-repository and workspace start prompts, and resume); the workspace start prompt saying others run beside it, not saying it works alone, and committing to its own branch in each repository; the resume prompt's beside-others sentence. Fix in PROMPTS: `toContain("Work by the method's rules for working beside another session")` in the first test and the workspace test; in the workspace test `toContain` the "beside" sentence, "every one on branch `wt/gift-cards-phase-2`" and the commit-and-land sentence, `not.toContain("Work only in this Kiln workspace")` and `not.toContain("not parallel-session worktrees")`; in the resume test the "beside" sentence and "Everything in the first message still applies"; in KR, `calls[0].prompt` holds the "beside" sentence. Each seen red by deleting its sentence from the template.
- **AC-EST-01**: 3 of 8 parts: the Phases and Tokens lines beneath their figures; the three figures side by side; the order number → figures → diagram → Fallback → worktree line. Fix in CHOICE: each `.figures > div`'s `dd` texts (Phases `["6 of 8","can run beside another"]`, Tokens `["Up to about 6% more","Merging phases back and re-running tests"]`); the three share a top and their lefts increase; top-to-bottom order of the "At most, at once" row, `.estimate .eyebrow`, `.figures`, `.groups`, `.fallback` and the worktree line.
- **AC-EST-02**: 3 of 14 parts: the Phases and Tokens lines (as AC-EST-01), and the Time limit at exactly a third. Fix: AC-EST-01's `dd` assertions; in EST "never rounds time saved up…", a three-phase slice (`[1,2],[3]`) reading "A third less" and a seven-phase plan (`[1,2],[3],[4,5],[6],[7]`, a saving of 2/7) reading "A quarter less".
- **AC-EST-04**: 1 of 8 parts: "No planned phase can run beside another" is never asserted. Fix: a CHOICE case with mockup 4's chain plan ("None", "1", "2"): "0 of 3", two "No change", the diagram label "Phase 1, then Phase 2, then Phase 3", `.diagram p` exactly "No planned phase can run beside another. Phases the audits add may still run together and are counted when they are added." and In parallel still pressed (also covers AC-EST-03's implied part).
- **AC-MODE-01**: 2 of 9 parts: the choice belongs to one PRD alone; a plan with an older or unreadable dependency list offers the same choice. Fix: two PRD records on one Kiln home, assert PRD B stays One at a time after A chooses In parallel; a DocumentsFound or CHOICE render of a plan with "All prior phases" showing the same buttons and lines.
- **AC-MODE-02**: 2 of 3 parts: the red check stayed green (a maximum of 4 accepted by `isParallelMaximum` fails no test: CHOICE's `{atMost: 4}` is refused for another reason); the visible "At most, at once" label is unpinned. Fix: once In parallel is chosen, POST `{atMost: 4}` (and 1) and assert 400 with "At most, at once takes 2 or 3."; in PRF, `--at-most 4` and `1` refused by the 2-or-3 rule; assert `.maximum-label` textContent "At most, at once".
- **AC-MODE-04**: 1 of 6 parts: the run page's "One at a time" line with Change. Fix: in CHOICE, after the final click on One at a time, click Done and assert the summary "Phases run One at a time" with Change on the same line; right after Change, assert the number buttons `["2:false","3:true"]`.
- **AC-MODE-05**: 1 of 5 parts: a PRD saved before the upgrade and not yet started reads One at a time. Fix: in `record-migration.test.ts`, migrate a schema 33 record with no `startedAt` and assert no `phasesRun` and `phasesRunOf` gives One at a time.

**Strong, if asked** (high-risk criteria)
- **AC-PAGE-01:** one phase holding a place shows today's panel, not a card; the restart card's "Starts again" row; the pausing card's Cancel and the paused card's Resume pressed and sent for their own phase; the waiting card's countdown headline; a waiting card with resuming by itself off; then red-check each stated part.
- **AC-STOP-01:** an Early merge or merge-first phase stopped in a parallel run holding every start, through the engine; then red-check each stated part (the billing hold's start and the broken plan's start rest on guards that can't each be broken alone).
- **AC-MERGE-01:** a phase running alone in a parallel run showing Push; a Codex phase's Merge back through the engine and its recovery; then red-check each stated part.
- **AC-CLI-01:** `check-again --phase N` and a confirmed `waive-and-advance --phase N` through the commands route, leaving the other phase as it was; status `phases_run` under One at a time and at 3; `kiln settings` through the command line during a build; then red-check each stated part.
- **AC-MERGE-02:** red-check the done check's part (make `mergedBackCheck` pass whatever origin's tip is), and trace Kiln's git calls in a run with several repositories and in one whose session leaves changes uncommitted.
- **AC-ALONE-01:** seen red on the Early merge reading; break a phase already running alone as a barrier, and run an Early merge and a "First step: merge" phase through the engine.
- **AC-START-02:** seen red on None; break the every-earlier fallback for a list Kiln can't read.
- **AC-START-01:** seen red on the maximum only; break the wait for an unfinished dependency and the held-place counting too.
- **AC-TREE-02:** seen red on removal once merged back; the refusal itself is a deletion guard and can't be red-checked.
- **AC-MERGE-03:** seen red on the stop naming its worktree; never-discard rests on refusal guards that can't be red-checked.
