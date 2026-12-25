# Test audit: Kiln Run It Again

**Status:** Done 2026-12-24
**Last audit:** 2026-12-24, whole PRD, at `14850fa0`; fixed and graded again in two batches, at `aa4e13d4` and `af275435`
**PRD:** [kiln-run-it-again-prd.md](./kiln-run-it-again-prd.md)
**Next:** nothing is left to test. The last whole-PRD delivery audit (`ef688b86`) found gaps, and phases 12 to 14 were built for them; no delivery audit has read the code since, and one normally does before a PRD's track is called complete.

Every phase (1 to 14) is closed, so all 19 criteria were graded. None is Missing, Not implemented, superseded or changed outside the requirements, and no mapped test was found skipped on macOS or failing. Several tests run only on macOS, and Cursor CLI's also need tmux; `npm run verify` on a Mac runs them.

Short names for the test files used below:
- **LA:** `src/engine/launch-again.integration.test.ts`; **LAO:** `src/engine/launch-again-other-steps.integration.test.ts`; **LAR:** `src/engine/launch-again-reopened.integration.test.ts`; **LAU:** `src/engine/launch-again.test.ts`; **LAS:** `view/src/screens/launch-again-screens.test.ts`
- **RSL:** `src/engine/restart-settles-launches.integration.test.ts`; **RSI:** `src/engine/restart-settles-instructions.integration.test.ts`
- **LIVE:** `src/engine/session-liveness.integration.test.ts`
- **SW:** `src/engine/stop-waiting.integration.test.ts`; **HB:** `src/server/held-instruction-browser.integration.test.ts`; **HU:** `src/control/held-instruction.test.ts`
- **RAA:** `src/engine/run-audit-again.integration.test.ts`; **SA:** `src/engine/stopped-audit.integration.test.ts`; **SAB:** `src/server/stopped-audit-browser.integration.test.ts`; **SP:** `src/engine/stopped-phase.test.ts`
- **CB:** `src/engine/cursor-build.integration.test.ts`; **CLE:** `src/session/claude-launch-end.integration.test.ts`; **CS:** `src/session/codex-session.integration.test.ts`; **AS:** `src/session/antigravity-session.integration.test.ts`; **UF:** `src/engine/usage-fallback.integration.test.ts`
- **AAV:** `view/src/lib/audit-again.test.ts`; **KRU:** `src/kiln-run-underway.integration.test.ts`

## By criterion

| Criterion | Grade | Parts covered | Tests | Code | Checked |
|---|---|---|---|---|---|
| AC-RETRY-01 — Kiln launches a session again when it ended before it began (high risk) | Adequate | 31 of 31 | LA, LAO, LAR, LAU; CB; UF; CLE; CS | `src/engine/launch-again.ts`; `src/engine/engine.ts` (`runProcess`, `mayLaunchAgain`, `launchReadinessNow`) | 2026-12-24 `aa4e13d4` |
| AC-RETRY-02 — Kiln's own tries are quiet, and the session's details record them | Adequate | 10 of 10 | LA "starts every kind of session…"; LAR "reads as an ordinary start…", "comes once nothing the failed launch left is running…"; LAO; LAS; UF | `src/engine/launch-again.ts` (`earlierLaunches`); `src/engine/snapshot.ts` (`sessionDetails`, `currentView`); `src/engine/engine.ts` (`leftoverGone`) | 2026-12-24 `af275435` |
| AC-RETRY-03 — When the last launch also ends before it began, Kiln stops and says what it found | Adequate | 16 of 16 | LA "stops after the third launch…"; LAO "stops a delivery audit, then a test audit…", "stops a batch of test fixes…", "stops a push of the plan…", "stops a requirements stage…"; LAR hold and third-launch tests; LAS; SAB | `src/engine/engine.ts` (`stoppedAudit`, `judgePreflight`, `judgeAfterDelivery`); `src/engine/snapshot.ts` (`launchFacts`); `view/src/components/LaunchFound.svelte` | 2026-12-24 `af275435` |
| AC-RETRY-04 — Every launch that ended before it began is recorded as ended (high risk) | Adequate | 11 of 11 | CLE; CS; AS; CB; LAO; LAR; RSL; `src/engine/saved-sessions.test.ts` | `src/session/launch-end.ts`; `src/session/{claude,codex,cursor,antigravity}-session.ts`; `src/engine/engine.ts` (`saveLaunchEnd`) | 2026-12-24 `aa4e13d4` |
| AC-LIVE-01 — A step shows as working only while its session is being started or its process is alive | Adequate | 14 of 14 | LIVE (all four tests); `view/src/screens/checking-session-screens.test.ts`; `src/control/run-line.test.ts`, `offline-view.test.ts`; `src/home/scan.integration.test.ts`; exit-hold, plan-push and merge tests | `src/engine/engine.ts` (`lookAtProcess`, `workingSessions`); `src/engine/lane.ts`; `src/engine/snapshot.ts` (`begunState`); `src/control/run-line.ts` | 2026-12-24 `af275435` |
| AC-LIVE-02 — A Kiln that is started again checks before it shows anything as working (high risk) | Adequate | 10 of 10 | RSL; LAO, `src/engine/merge-waits-and-recovery.integration.test.ts`, `build-preflight.integration.test.ts` and `exit-hold.integration.test.ts` (one kind of session each, killed while it works); `src/live/live-compatibility.integration.test.ts`; `src/engine/folder-setup.integration.test.ts` (AC-LIVE-02 test); LIVE "counts, names and times only…"; exit-hold, build-preflight, merge and audit restart tests | `src/engine/saved-sessions.ts` (`savedProcess`, `settleGoneRun`); `src/engine/engine.ts` (`settleSavedSessions`, `adoptInLane`) | 2026-12-24 `af275435` |
| AC-HOLD-01 — A failed launch leaves no instruction held | Adequate | 9 of 9 | LA; LAO; LAR; `src/engine/codex-workflow.integration.test.ts`; LIVE "goes on from a session whose end it never saw…" | `src/engine/engine.ts` (`settleUnstartedLaunch`, `resetControl`); `src/control/commands.ts` | 2026-12-24 `af275435` |
| AC-HOLD-02 — Exit Kiln is never held back | Adequate | 10 of 10 | SW exit tests; RSL "never holds Exit Kiln back…"; HB "stays above the model choices…"; `src/home/home-where.test.ts` | `src/control/commands.ts` (`PAST_A_HELD_ONE`); `src/engine/engine.ts` (`applyExit`, `exitRun`, `settleEndedSession`) | 2026-12-24 `af275435` |
| AC-HOLD-03 — A held instruction is named, and Kiln can be told to stop waiting for it (high risk) | Adequate | 26 of 26 | SW; HB; HU; KRU; auto-merge, plan-push, continuation and parallel tests | `src/engine/engine.ts` (`heldInstruction`, `stopWaiting`, `inReview`, `newPhaseControls`); `src/control/commands.ts` (`release`); `view/src/components/HeldInstruction.svelte` | 2026-12-24 `aa4e13d4` |
| AC-HOLD-04 — A Kiln that is started again settles what it can and carries on (high risk) | Adequate | 13 of 13 | RSL; RSI; `src/control/commands.integration.test.ts`; `src/engine/build-preflight.integration.test.ts`; `src/kiln-run-underway.integration.test.ts` | `src/engine/engine.ts` (`settleInstructions`, `carrySeriesOn`, `reconcileControl`); `src/engine/saved-sessions.ts` | 2026-12-24 `af275435` |
| AC-PAGE-01 — A stopped audit has one page, whatever stopped it | Adequate | 18 of 18 | SAB; RAA; SP; RSL; LAS; `src/live/takeover-history.integration.test.ts`, `src/engine/audit-workflow.integration.test.ts`, `audit-loops-move-on.integration.test.ts` (stops that keep their own page); `view/src/screens/items-for-a-person-screens.test.ts` | `view/src/screens/NeedsYou.svelte`; `view/src/lib/progress.ts` (`needsYouCopy`); `src/engine/engine.ts` (`stoppedAudit`); `src/engine/snapshot.ts` | 2026-12-24 `af275435` |
| AC-PAGE-02 — The page leads with one way for Kiln to carry the audit on (high risk) | Adequate | 19 of 19 | RAA; SAB "changes its main card…"; `src/engine/run-restart.integration.test.ts` and `codex-workflow.integration.test.ts` (Codex and Cursor safety, on a phase) | `src/engine/engine.ts` (`auditCard`, `codexSafetyProblems`, `reopenMatchesChoice`) | 2026-12-24 `aa4e13d4` |
| AC-PAGE-03 — The run-again card says what Kiln will do and what it starts from | Adequate | 14 of 14 | SAB; RAA; SA; SP; AAV | `src/engine/stopped-audit.ts` (`readAuditWork`, `phasesAdded`); `src/engine/stopped-phase.ts` (`readPhaseWork`); `view/src/components/RunAuditAgainCard.svelte` | 2026-12-24 `aa4e13d4` |
| AC-PAGE-04 — Change picks what this audit runs on (high risk) | Adequate | 10 of 10 | RAA; SAB "holds a choice made with Change…", "offers every agent the Audits choice offers…" | `src/engine/engine.ts` (`auditPick`, `launchAuditAgain`, `auditRunsOn`, `inUseAgent`); `src/engine/activity-models.ts` | 2026-12-24 `aa4e13d4` |
| AC-PAGE-05 — Check again and Mark complete stay, and neither is the main button | Adequate | 8 of 8 | SAB; RAA; `src/engine/completion-waivers-flow.integration.test.ts`; `view/src/screens/completion-waivers-screens.test.ts` | `view/src/screens/NeedsYou.svelte` (`.column-side`); `view/src/components/MarkComplete.svelte` | 2026-12-24 `af275435` |
| AC-PAGE-06 — The terminal steps are one click away, in the same place every time | Adequate | 8 of 8 | SAB "leads with running the audit again…", "changes its main card…"; RAA "reads an audit's unknown start again…" | `view/src/screens/NeedsYou.svelte` (`data-terminal-steps`); `src/engine/snapshot.ts` (`needsYouView`) | 2026-12-24 `a184b28d` |
| AC-AGAIN-01 — Running the audit again starts a new session that knows what was left (high risk) | Adequate | 14 of 14 | RAA; SP; SA | `src/engine/engine.ts` (`runAuditAgain`, `auditAgainOptions`); `src/session/prompts.ts` (`auditRunAgainPrompt`); `src/server/local-server.ts` | 2026-12-24 `af275435` |
| AC-AGAIN-02 — Starting the session keeps the existing limits (high risk) | Adequate | 5 of 5 | RAA "offers nothing that launches…", "starts one new session…"; SAB | `src/engine/engine.ts` (`auditAgainBlocked`, `auditChoiceProblem`, `auditCard`) | 2026-12-24 `aa4e13d4` |
| AC-AGAIN-03 — Bots can run the audit again too (high risk) | Adequate | 11 of 11 | RAA (three tests through the built CLI and the journal); `src/control/help.test.ts`; `src/control/inspection.integration.test.ts` | `src/control/client.ts`; `src/control/commands.ts`; `src/engine/engine.ts` (`controlView`) | 2026-12-24 `af275435` |

Red checks run. Each made a mapped test fail twice on an assertion about the criterion, and each file was restored byte for byte; the five tests then passed together on the restored code:
- **AC-LIVE-02:** `savedProcess` calling a process it can't identify gone: RSL "leaves alone a process it can't tell from a later one…" failed.
- **AC-HOLD-04:** `carrySeriesOn` carrying on a person's cut-off reply as Kiln's own launch: RSL "never sends a person's reply it was killed in the middle of launching…" failed.
- **AC-HOLD-04:** `carrySeriesOn` not counting the launch that was cut off: RSL "counts the launch that failed, waits for Resume Kiln…" failed.
- **AC-AGAIN-03:** `controlView` offering the command where the button isn't: RAA "starts one new session of a stopped delivery audit…" failed.
- **AC-PAGE-06:** `needsYouView` giving a resume command for an audit whose main card isn't Resume: RAA "reads an audit's unknown start again at Check again…" failed.

Red checks run while fixing Batch 1. Each new or strengthened test failed twice on an assertion about its criterion, and each file was restored byte for byte:
- **AC-PAGE-04:** Change offering Claude Code alone; the earlier conversation never reopened; the row naming the first session's choice; the account in use always Claude Code's; a Cursor CLI pick's parameters lost, in the engine and on the page; a Codex pick's effort changed.
- **AC-RETRY-04:** an Antigravity CLI process that couldn't start not marked as never started; Claude Code sent its prompt after a stop; each agent's failed launch saved as ended at its start instead of when it failed.
- **AC-HOLD-03:** `check-for-new-phases` refused without naming the instruction; the card's explanation in small print.
- **AC-PAGE-02:** an Antigravity CLI, Codex or Cursor CLI safety problem ignored; Check again leaving each agent's problem unsettled; Resume offered over a safety problem; its warning row dropped; an attempt kept for recovery ignored.
- **AC-RETRY-01:** an uninstalled agent launched again; a launch made again on a newly decided choice.
- **AC-AGAIN-02:** the billing reason reworded.
- **AC-PAGE-03:** commits before the audit counted; base-branch documents counted, including through the merge commit; only the first repository read; counts not summed.

Red checks run while fixing Batch 2, on the same terms:
- **AC-RETRY-02:** a try mentioned while Kiln makes it; what a failed launch left running given no reason, or the wrong time; earlier launches missing while the session runs.
- **AC-LIVE-01:** a step being started not counted as working.
- **AC-PAGE-01:** the test audit's headline, its Why Kiln stopped and its never-began page; a batch of test fixes given the audit's page wording, or a Check again that isn't its main button; a stop for an agent that isn't signed in, and a billing hold, each given the stopped audit's page.
- **AC-AGAIN-01:** the page's note dropped; each of the two report lines; the branch.
- **AC-RETRY-03:** a test audit's, a plan push's and a batch of test fixes' last failed launch not reported, and the batch's page without it.
- **AC-PAGE-05:** Mark complete not offered, and not carried out when pressed.
- **AC-HOLD-01:** Reset unavailable after a failed launch, and the old record kept.
- **AC-HOLD-02:** Exit refused while an instruction is held; the interrupted session not saved as interrupted; Exit refused while a launch of Kiln's own is in doubt.
- **AC-LIVE-02:** the end of a requirements stage, a preflight, a batch of test fixes, a merge and a push of the plan not saved after a kill, one at a time. The test for a paused session's end failed on the code as it was: Kiln could save an older copy of the record over it, which is fixed.
- **AC-HOLD-04:** a requirements stage and a preflight killed between tries not carried on, and a preflight's third failure not letting the run go on.
- **AC-AGAIN-03:** a note given from a file dropped. Its refusal of both note options at once hasn't been seen to fail.

## To fix, in order

Nothing.

**Strong, if asked** (high-risk criteria)
- **AC-LIVE-02:** seen to fail for five of the eight kinds of session. Untested: final delivery killed with its process plainly gone, up to the restart review; an audit's saved end when it is killed mid-work; a first-pass test audit; a stage, preflight, batch, merge or push still alive after the restart. Fix: those cases with `expectEndedByRestart`, then a red check on each part.
- **AC-HOLD-04:** five red checks, not one on every stated part. Untested: work finished by hand while a person's cut-off launch was down; a merge or a batch of test fixes killed between Kiln's tries; the same for one of several parallel phases. Fix: those cases in RSL and LAO, then a red check on each part.
- **AC-RETRY-01:** untested: a failed reopening of an audit, a merge or a push of the plan, made again; the kinds of session other than a phase on agents other than Claude Code; an Antigravity CLI check that got no answer.
- **AC-RETRY-04:** untested: Antigravity CLI or Cursor CLI ending by itself before its prompt; a Cursor CLI process that never starts; a Cursor CLI launch stopped before its prompt leaving no process.
- **AC-HOLD-03:** untested while an instruction is held: a reference for the session's instructions (`POST /api/feedback/after`), and taking the model defaults (`useDefaults`).
- **AC-PAGE-02:** untested: a safety problem on an earlier session of the audit; the warning row for agents other than the one tested; an unsafe, empty or unreadable conversation taken all the way to this page's card.
- **AC-PAGE-04:** untested: no fallback agent stands in for a pick refused at a usage limit.
- **AC-AGAIN-01:** untested: the audit's worktree gone or on another branch when the button is pressed; the prompt with several repositories; its uncommitted file count.
- **AC-AGAIN-03:** untested: a Cursor CLI preset given to the command itself; `--agent` without `--model`.
- **AC-AGAIN-02:** untested: billing that stops the choice picked under Change rather than the audit's own.

## Waiting

None. A person's check the plan already names stays with Kiln's outstanding list, not here: the live proof of AC-RETRY-01 on Cursor CLI, which no Cursor session has run ([phase 1](phase-1-launch-again.md), its person's step). It is a manual script outside the normal test run, so no grade rests on it.
