# Test audit: Kiln Run It Again

**Status:** 15 to fix (AC-PAGE-04, AC-RETRY-04, AC-HOLD-03, AC-PAGE-02, AC-RETRY-01, AC-AGAIN-02, AC-PAGE-03, AC-RETRY-02, AC-PAGE-01, AC-AGAIN-01, AC-RETRY-03, AC-PAGE-05, AC-HOLD-01, AC-HOLD-02, AC-LIVE-01)
**Last audit:** 2026-12-24, whole PRD, at `14850fa0`
**PRD:** [kiln-run-it-again-prd.md](./kiln-run-it-again-prd.md)
**Next:** a fixing chat on Batch 1.

Every phase (1 to 14) is closed, so all 19 criteria were graded. None is Missing, Not implemented, superseded or changed outside the requirements, and no mapped test was found skipped on macOS or failing. Several tests run only on macOS, and Cursor CLI's also need tmux; `npm run verify` on a Mac runs them.

Short names for the test files used below:
- **LA:** `src/engine/launch-again.integration.test.ts`; **LAO:** `src/engine/launch-again-other-steps.integration.test.ts`; **LAR:** `src/engine/launch-again-reopened.integration.test.ts`; **LAU:** `src/engine/launch-again.test.ts`; **LAS:** `view/src/screens/launch-again-screens.test.ts`
- **RSL:** `src/engine/restart-settles-launches.integration.test.ts`; **RSI:** `src/engine/restart-settles-instructions.integration.test.ts`
- **LIVE:** `src/engine/session-liveness.integration.test.ts`
- **SW:** `src/engine/stop-waiting.integration.test.ts`; **HB:** `src/server/held-instruction-browser.integration.test.ts`; **HU:** `src/control/held-instruction.test.ts`
- **RAA:** `src/engine/run-audit-again.integration.test.ts`; **SA:** `src/engine/stopped-audit.integration.test.ts`; **SAB:** `src/server/stopped-audit-browser.integration.test.ts`; **SP:** `src/engine/stopped-phase.test.ts`
- **CB:** `src/engine/cursor-build.integration.test.ts`; **CLE:** `src/session/claude-launch-end.integration.test.ts`; **CS:** `src/session/codex-session.integration.test.ts`; **AS:** `src/session/antigravity-session.integration.test.ts`; **UF:** `src/engine/usage-fallback.integration.test.ts`

## By criterion

| Criterion | Grade | Parts covered | Tests | Code | Checked |
|---|---|---|---|---|---|
| AC-RETRY-01 — Kiln launches a session again when it ended before it began (high risk) | Weak | 26 of 27 | LA, LAO, LAR, LAU; CB; UF; CLE; CS | `src/engine/launch-again.ts`; `src/engine/engine.ts` (`runProcess`, `mayLaunchAgain`, `launchReadinessNow`) | 2026-12-24 `14850fa0` |
| AC-RETRY-02 — Kiln's own tries are quiet, and the session's details record them | Weak | 10 of 13 | LA "starts every kind of session…"; LAR "reads as an ordinary start…", "comes once nothing the failed launch left is running…"; LAO; LAS; UF | `src/engine/launch-again.ts` (`earlierLaunches`); `src/engine/snapshot.ts` (`sessionDetails`, `currentView`); `src/engine/engine.ts` (`leftoverGone`) | 2026-12-24 `14850fa0` |
| AC-RETRY-03 — When the last launch also ends before it began, Kiln stops and says what it found | Weak | 15 of 17 | LA "stops after the third launch…"; LAO "stops an audit…", "stops a requirements stage…"; LAR hold and third-launch tests; LAS; SAB | `src/engine/engine.ts` (`stoppedAudit`, `judgePreflight`, `judgeAfterDelivery`); `src/engine/snapshot.ts` (`launchFacts`); `view/src/components/LaunchFound.svelte` | 2026-12-24 `14850fa0` |
| AC-RETRY-04 — Every launch that ended before it began is recorded as ended (high risk) | Weak | 11 of 13 | CLE; CS; AS; CB; LAO; LAR; RSL; `src/engine/saved-sessions.test.ts` | `src/session/launch-end.ts`; `src/session/{claude,codex,cursor,antigravity}-session.ts`; `src/engine/engine.ts` (`saveLaunchEnd`) | 2026-12-24 `14850fa0` |
| AC-LIVE-01 — A step shows as working only while its session is being started or its process is alive | Weak | 18 of 19 | LIVE (all four tests); `view/src/screens/checking-session-screens.test.ts`; `src/control/run-line.test.ts`, `offline-view.test.ts`; `src/home/scan.integration.test.ts`; exit-hold, plan-push and merge tests | `src/engine/engine.ts` (`lookAtProcess`, `workingSessions`); `src/engine/lane.ts`; `src/engine/snapshot.ts` (`begunState`); `src/control/run-line.ts` | 2026-12-24 `14850fa0` |
| AC-LIVE-02 — A Kiln that is started again checks before it shows anything as working (high risk) | Adequate | 8 of 8 | RSL; `src/engine/folder-setup.integration.test.ts` (AC-LIVE-02 test); LIVE "counts, names and times only…"; exit-hold, build-preflight, merge and audit restart tests | `src/engine/saved-sessions.ts` (`savedProcess`, `settleGoneRun`); `src/engine/engine.ts` (`settleSavedSessions`, `adoptInLane`) | 2026-12-24 `14850fa0` |
| AC-HOLD-01 — A failed launch leaves no instruction held | Weak | 9 of 10 | LA; LAO; LAR; `src/engine/codex-workflow.integration.test.ts`; LIVE "goes on from a session whose end it never saw…" | `src/engine/engine.ts` (`settleUnstartedLaunch`, `resetControl`); `src/control/commands.ts` | 2026-12-24 `14850fa0` |
| AC-HOLD-02 — Exit Kiln is never held back | Weak | 8 of 9 | SW exit tests; HB "stays above the model choices…"; `src/home/home-where.test.ts` | `src/control/commands.ts` (`PAST_A_HELD_ONE`); `src/engine/engine.ts` (`applyExit`, `exitRun`, `settleEndedSession`) | 2026-12-24 `14850fa0` |
| AC-HOLD-03 — A held instruction is named, and Kiln can be told to stop waiting for it (high risk) | Weak | 27 of 29 | SW; HB; HU; auto-merge, plan-push, continuation and parallel tests | `src/engine/engine.ts` (`heldInstruction`, `stopWaiting`, `inReview`, `newPhaseControls`); `src/control/commands.ts` (`release`); `view/src/components/HeldInstruction.svelte` | 2026-12-24 `14850fa0` |
| AC-HOLD-04 — A Kiln that is started again settles what it can and carries on (high risk) | Adequate | 14 of 14 | RSL; RSI; `src/control/commands.integration.test.ts`; `src/engine/build-preflight.integration.test.ts`; `src/kiln-run-underway.integration.test.ts` | `src/engine/engine.ts` (`settleInstructions`, `carrySeriesOn`, `reconcileControl`); `src/engine/saved-sessions.ts` | 2026-12-24 `14850fa0` |
| AC-PAGE-01 — A stopped audit has one page, whatever stopped it | Weak | 16 of 19 | SAB; RAA; SP; RSL; `view/src/screens/items-for-a-person-screens.test.ts` | `view/src/screens/NeedsYou.svelte`; `view/src/lib/progress.ts` (`needsYouCopy`); `src/engine/engine.ts` (`stoppedAudit`); `src/engine/snapshot.ts` | 2026-12-24 `14850fa0` |
| AC-PAGE-02 — The page leads with one way for Kiln to carry the audit on (high risk) | Weak | 14 of 16 | RAA; SAB "changes its main card…"; `src/engine/run-restart.integration.test.ts` and `codex-workflow.integration.test.ts` (Codex and Cursor safety, on a phase) | `src/engine/engine.ts` (`auditCard`, `codexSafetyProblems`, `reopenMatchesChoice`) | 2026-12-24 `14850fa0` |
| AC-PAGE-03 — The run-again card says what Kiln will do and what it starts from | Weak | 17 of 20 | SAB; RAA; SA; SP; `view/src/lib/audit-again.test.ts` | `src/engine/stopped-audit.ts` (`readAuditWork`, `phasesAdded`); `src/engine/stopped-phase.ts` (`readPhaseWork`); `view/src/components/RunAuditAgainCard.svelte` | 2026-12-24 `14850fa0` |
| AC-PAGE-04 — Change picks what this audit runs on (high risk) | Weak | 7 of 11 | RAA; SAB "holds a choice made with Change…" | `src/engine/engine.ts` (`auditPick`, `launchAuditAgain`, `auditRunsOn`, `inUseAgent`); `src/engine/activity-models.ts` | 2026-12-24 `14850fa0` |
| AC-PAGE-05 — Check again and Mark complete stay, and neither is the main button | Weak | 7 of 9 | SAB; RAA; `src/engine/completion-waivers-flow.integration.test.ts`; `view/src/screens/completion-waivers-screens.test.ts` | `view/src/screens/NeedsYou.svelte` (`.column-side`); `view/src/components/MarkComplete.svelte` | 2026-12-24 `14850fa0` |
| AC-PAGE-06 — The terminal steps are one click away, in the same place every time | Adequate | 8 of 8 | SAB "leads with running the audit again…", "changes its main card…"; RAA "reads an audit's unknown start again…" | `view/src/screens/NeedsYou.svelte` (`data-terminal-steps`); `src/engine/snapshot.ts` (`needsYouView`) | 2026-12-24 `14850fa0` |
| AC-AGAIN-01 — Running the audit again starts a new session that knows what was left | Weak | 17 of 20 | RAA; SP; SA | `src/engine/engine.ts` (`runAuditAgain`, `auditAgainOptions`); `src/session/prompts.ts` (`auditRunAgainPrompt`); `src/server/local-server.ts` | 2026-12-24 `14850fa0` |
| AC-AGAIN-02 — Starting the session keeps the existing limits (high risk) | Weak | 4 of 5 | RAA "offers nothing that launches…", "starts one new session…"; SAB | `src/engine/engine.ts` (`auditAgainBlocked`, `auditChoiceProblem`, `auditCard`) | 2026-12-24 `14850fa0` |
| AC-AGAIN-03 — Bots can run the audit again too | Adequate | 12 of 12 | RAA (three tests through the built CLI and the journal); `src/control/help.test.ts`; `src/control/inspection.integration.test.ts` | `src/control/client.ts`; `src/control/commands.ts`; `src/engine/engine.ts` (`controlView`) | 2026-12-24 `14850fa0` |

Red checks run. Each made a mapped test fail twice on an assertion about the criterion, and each file was restored byte for byte; the five tests then passed together on the restored code:
- **AC-LIVE-02:** `savedProcess` calling a process it can't identify gone: RSL "leaves alone a process it can't tell from a later one…" failed.
- **AC-HOLD-04:** `carrySeriesOn` carrying on a person's cut-off reply as Kiln's own launch: RSL "never sends a person's reply it was killed in the middle of launching…" failed.
- **AC-HOLD-04:** `carrySeriesOn` not counting the launch that was cut off: RSL "counts the launch that failed, waits for Resume Kiln…" failed.
- **AC-AGAIN-03:** `controlView` offering the command where the button isn't: RAA "starts one new session of a stopped delivery audit…" failed.
- **AC-PAGE-06:** `needsYouView` giving a resume command for an audit whose main card isn't Resume: RAA "reads an audit's unknown start again at Check again…" failed.

## To fix, in order

**Batch 1 of 2:** AC-PAGE-04, AC-RETRY-04, AC-HOLD-03, AC-PAGE-02, AC-RETRY-01, AC-AGAIN-02, AC-PAGE-03
**Batch 2 of 2:** AC-RETRY-02, AC-PAGE-01, AC-AGAIN-01, AC-RETRY-03, AC-PAGE-05, AC-HOLD-01, AC-HOLD-02, AC-LIVE-01

**Weak, high risk**
- **AC-PAGE-04:** 4 of 11 parts uncovered.
  - Change offers every agent the Audits choice offers: the page's fixture has Claude Code only. Fix: in SAB "holds a choice made with Change…" or a sibling, add an installed Codex agent to `snapshot.agents`; assert both agents are offered, pick Codex, and assert the preview's `choice` and the card name it.
  - When no session begins on the pick, the earlier conversation can still be reopened: the tests use a lost transcript and never reopen it. Fix (RAA): keep the first session's transcript, move it away and check again so the card is `run_again`; run again on sonnet/low with three failed launches; restore the transcript and check again. Assert the card is Resume, and that Resume launches `--resume <first session>` on the original model.
  - The audit's row reads Running on the new choice. Fix (RAA "gives the audit its picked choice after Kiln was killed…"): before the kill, assert the audit's `activities` row has `model.state: "running_on"` with the picked model and effort.
  - The picked agent's account is In use now. Fix (RAA "offers nothing that launches…"): assert the snapshot's `inUse` agent is `antigravity` while the re-run session is current, and `claude_code` before.
- **AC-RETRY-04:** 2 of 13 parts uncovered.
  - Antigravity CLI, a process the computer couldn't start (`"error" in spawned` in `runAntigravitySession`). Fix (AS, "a launch that never has its prompt"): run with an executable file whose interpreter doesn't exist. Read back from disk `endedAt`, `handoff: "not_started"`, `spawnError.code: "ENOENT"`, a `launchError` naming it, and no prompt.
  - Claude Code, a launch stopped before its prompt (`writableEnded` throwing `LAUNCH_STOPPED_FIRST` in `src/session/claude-session.ts`). Fix (CLE): an agent that stays alive, interrupted from `onSpawned`. Read back from disk `endedAt`, `handoff: "not_started"` and that `launchError`, and assert the process is gone.
- **AC-HOLD-03:** 2 of 29 parts uncovered.
  - `kiln check-for-new-phases` on a finished run names the held instruction; it has its own refusal path, outside the journal. Fix: in `src/kiln-run-underway.integration.test.ts` "opens a finished run while an instruction is held…", before `stop-waiting`, assert it is refused `busy` with a message naming "Change this run's settings".
  - The card says what the button does in ordinary type, not small print (UI-002): only text and order are asserted. Fix (HB "stands above everything else…"): the computed `fontSize` of the paragraph above the button equals that of the card's first paragraph.
- **AC-PAGE-02:** 2 of 16 parts uncovered.
  - An Antigravity CLI safety problem withholds both buttons: the `run.antigravity.cleanupFailure` branch of `codexSafetyProblems` could return nothing unnoticed, and Codex's and Cursor CLI's are proven only on a phase. Fix (RAA "offers nothing that launches under a safety problem…"): one row each for Antigravity CLI (`cleanupFailure`), Codex (cleanup unknown, ambiguous dispatch) and Cursor CLI (unsettled), asserting `mainCard: "none"`, no `runAgain`, `resumeOffered` false, and the command refused.
  - An unstarted conversation whose choice changed but whose attempt is retained for recovery still leads with Resume: `recoveringAttempt` in `reopenMatchesChoice` could be dropped unnoticed. Fix (RAA): a session with no model response whose attempt is retained; change the Audits choice; assert `mainCard: "reply"`, no `runAgain`, and that Resume launches `--resume`.
- **AC-RETRY-01:** 1 of 27 parts uncovered: an agent that is no longer installed keeps its own handling instead of being launched three times. Only the `executableAvailable` clause in `mayLaunchAgain` stops it, and nothing tests that clause. Fix (LAO, `onCodex([])`): move the Codex program away once the run has started; assert one run (`launchTry: 1`, `handoff: "not_started"`), a stop on phase 1, no `turn/start`, and nothing held.
- **AC-AGAIN-02:** 1 of 5 parts uncovered: the reason shown when billing would stop the launch is asserted only as non-empty. Fix (RAA "offers nothing that launches…"): expect "Billing restrictions would stop a launch" in place of `/.+/`.

**Weak**
- **AC-PAGE-03:** 3 of 20 parts uncovered. **The second is likely broken in the code**, by reading: `phasesAdded` compares the branch with the audit's first snapshot and never leaves out documents the base branch brought in.
  - Commits made before the audit's first session are left out. Fix (RAA "runs each stopped audit again…"): when the test audit is stopped, assert its work has no commits, no completion phases and `nothingYet: true`, though the delivery audit's commits are on the branch.
  - A phase document that came from the base branch isn't a completion phase of the audit. Fix (SA): commit a phase document on develop, push it and merge it into the feature branch; assert no commits listed, `completionPhases: []` and `nothingYet: true`. If it fails, fix `phasesAdded`: the fix is small and within the criterion.
  - Several repositories: every fixture has one. Fix: in SA, two repositories with a commit and an uncommitted file in the second; in `view/src/lib/audit-again.test.ts`, the counts summed over two.
- **AC-RETRY-02:** 3 of 13 parts uncovered.
  - No count, notice or reason while Kiln tries. Fix (LAR "reads as an ordinary start…"): the whole snapshot holds neither the failure's text nor any words or fields about tries, and `current` has no session, earlier launches or `unconfirmed`.
  - What a failed launch left running is the reason shown. Fix (LAR "comes once nothing the failed launch left is running…"): `current.unconfirmed` is since the first run's end, with a reason naming its process.
  - The Session card gets the earlier launches while the session that began is still running. Fix (LAO "lists the launches before a requirements stage that has begun…"): before the kill, `current.earlierLaunches` equals `expectedEarlier(…)`.
- **AC-PAGE-01:** 3 of 19 parts uncovered.
  - A stopped test audit's headline, when its session ran. Fix (SAB "changes its main card…"): the headline, then Why Kiln stopped above the last message, on the `test_audit` snapshot.
  - A stopped test audit that never began. Fix (SAB): `neverBegan({ kind: "test_audit" })` shows the headline, the never-began line, Why Kiln stopped, What Kiln found and **Run the test audit again**, in order.
  - A stopped batch of test fixes keeps its page (SCOPE-001). Fix: in RAA, stop the second continuation; assert no `needsYou.audit` and the command refused. In a screen test, assert "Pick it up yourself" shows and Check again is solid.
- **AC-AGAIN-01:** 3 of 20 parts uncovered (all RAA).
  - A note sent by the page's button reaches the session: no test posts `note` to the real route. Fix ("runs each stopped audit again…"): post a note and find it in the prompt.
  - The prompt says whether the audit's report exists. Fix: "No report yet at …" in "starts one new session…", and "A report is at …" in "keeps the items of the audit's latest valid report…".
  - The same branch: only the folder is asserted. Fix ("starts one new session…"): the branch checked out in the second session's folder is the PRD's feature branch.
- **AC-RETRY-03:** 2 of 17 parts uncovered (both LAO).
  - A test audit whose three launches ended before they began: only a delivery audit's are tested. Fix: beside "stops an audit whose three launches ended…", pass the delivery audit and fail the test audit's three; assert its page, `launches: 3` and what Kiln found.
  - A push of the plan whose three launches ended before they began. Fix: the setup of "launches a push of the plan again…" with three failures; assert a `plan_push_check` stop with `launches: 3`, origin's develop unchanged and nothing held.
- **AC-PAGE-05:** 2 of 9 parts uncovered: Mark complete appears on this page once a recheck fails, and pressing it here marks the audit complete. Fix (SAB "changes its main card…", the `silent` snapshot): assert **Mark delivery audit complete** exists, is enabled and isn't solid; press it and assert one `POST /api/mark-complete`.
- **AC-HOLD-01:** 1 of 10 parts uncovered: Reset is taken after a failed launch. Fix (LA): after three failed launches, `resetControl()` is available, `reset` is accepted, and the record on disk has a new `executionId`, no `startedAt` and no phases.
- **AC-HOLD-02:** 1 of 9 parts uncovered: Exit now while a step works behind a held instruction. Fix (SW, beside "never holds Exit Kiln back…"): press `mode: "now"`; assert `exited`, the interrupted step named, the run saved as interrupted with an end, its process gone, and the instruction still held on disk.
- **AC-LIVE-01:** 1 of 19 parts uncovered: a step being started shows as working on the home screen and in `kiln status`, not only on the run page. Fix (LAR "reads as an ordinary start…"): `workingSessions` is 1, the run line's `working` is true, and the `kiln status` projection agrees.

**Strong, if asked** (high-risk criteria)
- **AC-LIVE-02:** one stated part seen to fail of 8. Untested: a batch of test fixes cut off by a kill. Fix: that case, an assertion right after the restart in RSL "never says one still running works…" with no wait before it, then a red check on each part.
- **AC-HOLD-04:** two stated parts seen to fail of 14. Untested: work finished by hand while a person's cut-off launch was down; a requirements stage, merge or batch of test fixes killed between Kiln's tries; the same for one of several parallel phases. Fix: those cases in RSL and LAO, then a red check on each part.

## Waiting

None. A person's check the plan already names stays with Kiln's outstanding list, not here: the live proof of AC-RETRY-01 on Cursor CLI, which no Cursor session has run ([phase 1](phase-1-launch-again.md), its person's step). It is a manual script outside the normal test run, so no grade rests on it.
