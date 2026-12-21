# Technical Design: Kiln Run It Again

**PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md) · **Assumptions:** [register](kiln-run-it-again-assumptions.md) · **Screens:** [mockups](mockups/kiln-run-it-again.html)

## Overview

Four changes inside Kiln's existing engine, command journal, loopback server and Svelte view. No new process, service or store.

- **A launch that ended before it began is launched again.** One predicate says whether a launch ended before it began. The launch path every session shares makes up to three launches before any stop, and each one leaves a run record with its end and what Kiln found.
- **Working means a launch under way or a live process.** One engine predicate feeds the run page, the home screen and `kiln status`. A process watch records a session whose process is gone, and a restarted Kiln records every session with no live process as ended before it serves a page.
- **A launch's instruction always settles.** Every launch instruction settles from its attempts, including after a restart. A held instruction never blocks Exit. What still can't be settled shows a card with **Stop waiting and check the run**.
- **A stopped audit's page leads with one action.** The engine derives a stopped audit's facts (whether a conversation began, its work, whether its conversation can be reopened, any provider safety problem) and names the page's main card. **Run the audit again** starts a new session of the same audit, on a choice the card can change.

The two new commands are `kiln run-audit-again` and `kiln stop-waiting` (§Command line).

## Existing Code

**Posture: Preserve.** Kiln is released. Everything not named below keeps today's behavior.

- **Reused:** the launch path every session shares, with its billing, selection and dispatch checks and its loop to the next fallback choice; `relaunchOf` linking a session record to the launch it replaces; Run Restart's rule that a session record whose launch never began a conversation is nobody's latest conversation.
- **Reused:** the agents' conversation evidence, the separate first model response that fixes an activity's choice and the provider cleanup checks. §Ended before it began defines what proves a retry safe.
- **Reused:** Run Restart's work read, **What Kiln found** and `ReopenCheck`, the audit's start commits, first snapshot and completion check, and the billing and concurrency checks applied to the selected launch.
- **Reused:** the command journal's admission (command ID, status token, digest) and receipt contract for both new actions; the event stream that republishes the snapshot on every engine change; the restart decision and its review page.
- **Kept:** a usage limit, a billing hold, an agent that isn't installed or signed in, and any definitive provider refusal of the model, its settings or account access—whether it advances to the next fallback position or stops because no fallback remains (preserving `AC-MODEL-01`, `AC-PICK-06`, `AC-ROUTE-02` and `AC-CHOOSE-05`)—each keep their handling and their pages. None is a launch that ended before it began.
- **Kept:** a live message waiting for delivery review keeps its own hold and review flow. It is never a held instruction here.
- **Kept:** a provider safety problem blocks every Kiln-started session for the step, as it blocks Resume today.
- **Kept:** the designed parts change only on a stopped delivery audit's and a stopped test audit's page. A stopped batch of test fixes, which shares that page today, and every other Needs you page keep their first card, **Pick it up yourself** card and solid **Check again** (SCOPE-001; the PRD's "This theme changes one page").
- **Kept:** the audit loop ledger gains a row only when an audit is allocated. Running an audit again allocates nothing.

## Architecture

Three structural changes carry the rest.

1. **A launch is a durable unit with a guaranteed end.** Every launch that reaches dispatch leaves a run record, and the run is saved as ended, with what Kiln found, on every path out of every agent's runner. The engine correlates the run with its instruction and the provider's evidence by attempt ID.
2. **Working is derived from processes, never from the record alone.** A step is working when a launch for it is under way in this Kiln process, or its latest run has no end and its recorded process (pid and start identity) is alive. Without a start identity the process is unverified.
3. **The journal holds only what Kiln truly can't determine.** A dead launch releases the journal even when delivery is uncertain. The step keeps the evidence that prevents a second dispatch until recovery proves it safe.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| What permits a retry | Positive evidence that the prompt never reached the agent and cleanup finished (§Ended before it began) | A missing acknowledgement can follow a successful write. Repeating it could run a merge or deliver a reply twice |
| What a retry of a new session reuses | The original inputs in a new session record with a new session ID, linked by `relaunchOf` | An agent may have claimed the earlier ID before it ended. Kiln already replaces a launched record instead of launching it twice |
| What a retry of a reopened conversation reuses | The same session, as another run | Reopening by ID is repeatable, and the conversation is the thing being reopened |
| Where the count lives | On the run, as `launchTry` | AC-HOLD-04 counts a launch settled at startup, so the count has to survive a restart. Only a new launch request or a move to another fallback position starts a new count |
| Spacing between launches | 5 seconds before the second, 15 before the third | The cause AC-RETRY-01 exists for is a busy machine. Three launches inside one second would all meet the same spike. RETRY-001 limits the number of launches. Backoff adds at most 20 seconds |
| A start-identity read that fails | At launch, withhold the prompt and end the owned child. Retry once cleanup is confirmed | Kiln can end the child it still owns. After a restart, a pid alone cannot establish ownership |
| A caller's instruction across Kiln's tries | Stays `in_progress` and settles once on the series outcome, but releases `commands.applying` (and `applyingIn` / `launchTurn`) during backoff into an in-memory deferred set | A bot waiting on a launch wants one final outcome across quiet tries, while releasing the single-writer lock during 5s/15s waits lets `exit`, `cancel-exit`, `request-pause` and sibling parallel lanes admit without waiting up to 35 seconds. Keeping the deferred set in memory means a crash during backoff still reconciles normally at startup |
| A launch whose process ended and whose delivery is unknown | Its instruction settles `failed`, `dispatch_unconfirmed`; the step keeps its provider safety problem | AC-HOLD-01 settles every launch whose process is gone. The step blocks duplicate work while the journal remains available |
| A recorded pid with no start identity, at startup | Check whether the pid is in use. If so, leave it alone and show a safety stop naming it until it is gone | Kiln signals only processes it can prove are its own. A second session in the same worktree is worse than a stop |
| How often the process watch runs | Every 5 seconds, over sessions shown as working | AC-LIVE-01 covers an end Kiln didn't see. One process read per live session every 5 seconds is cheap, and 5 seconds is within what a person reads as "the page changed by itself" |
| Exit against another instruction | A held instruction cannot block `exit` or `cancel-exit`. An active writer retains its normal exclusion | AC-HOLD-02 preserves ordinary exit behavior. The journal has one active writer, and a held instruction has none |
| What the run shows after **Stop waiting** | The restart decision and its review page, as a restarted Kiln shows before Resume | AC-HOLD-03 asks for a fresh read of documents, git and processes that starts no session. That read exists, and reusing it keeps one definition of where a run stands |
| Where an instruction came from | Record `origin: "browser" \| "command_line" \| "kiln"` on `Receipt` at the admission boundary, with no new CLI flag (UI-003) | Matches how Kiln already attributes exits, merges and completion waivers; a terminal command alone cannot tell a person from a bot, and adding a flag only for a rare recovery card is not worth the surface |
| Where the card's **Change** is saved | On the audit as `runOn` once the new conversation begins | MODEL-001: this audit only. Saving with the launch means a pick that is abandoned changes nothing, and the PRD's Audits choice is never written |
| The new session's prompt | Kiln's own template: the audit's ordinary prompt, then what the earlier session left | The PRD rules out a skill change. The audit's task has to be the same text an ordinary audit session gets, so the report is judged the same way |
| Command names | `run-audit-again`, `stop-waiting` | AC-AGAIN-03: neither promises to resume the earlier conversation. Each is the button's label, shortened |

## Launching Again (AC-RETRY-01 to 04)

### Ended before it began

The engine classifies each attempt separately, including each reopen of the same conversation. First preserve explicit interruptions, billing, setup and sign-in failures, usage limits and any definitive provider refusal of the model, its settings or account access—whether it advances to a fallback position or stops because none remains (including `preWorkRefusal` with `dispatchEnded`, Codex `verificationFailure` and `CODEX_PREFLIGHT`, Antigravity `refused_setting` and `not_signed_in` on both fresh launches and resumes, and Cursor pre-prompt model-mismatch, `Session creation failed:` and model/access/auth startup refusals recorded via a structured refusal marker). None of these counts as ended before it began, and neither a fallback advance nor Claude's recognized live-argument compatibility retry consumes a quiet retry.

A launch **ended before it began** only after a proven failure to spawn or an exit with affirmative evidence that no prompt reached the agent. Require cleanup before another launch. Keep the conversation test separate from the first model response that starts an activity.

| Provider | Evidence before sending | Evidence a conversation began |
|---|---|---|
| Claude Code | Persist `handoff: "send_intent"` and pre-send `priorTranscript` before writing to stdin. An absent `system/init` alone proves nothing about the write | The run's `system/init` with submitted input, or reconciled Claude transcript history |
| Codex | Keep the saved dispatch before `turn/start` and require confirmed tracked-process cleanup for a non-dispatch | A correlated turn ID |
| Cursor CLI | Keep the input-attempt marker before submission and honor a proven unsent paste | Confirmed submission |
| Antigravity CLI | Persist send intent before the first `session/prompt` write | The saved prompt write (`promptedAt`) |

An attempt still in preparation with no send intent is safe once its process is gone. After intent, use the provider's correlated evidence. If delivery remains uncertain, persist the safety problem, settle the instruction as §Settling specifies and prohibit automated replay. Check again may resolve it from history and cleanup evidence. No ambiguity earns a “nothing was lost” message.

**Claude Code post-intent reconciliation.** Before writing to `stdin`, persist `handoff: "send_intent"` alongside a pre-send `priorTranscript` baseline (§Data Models); only `rejectedLiveArgument` exits before input are exempt. If a Claude run ends after `send_intent` without `system/init`, never auto-retry, never show “nothing was lost”, and settle the receipt as `failed`, `dispatch_unconfirmed`. One unified `reconcileClaudeAttempt` runs at exit, startup and **Check again** (`recheckStop`, `recoverPhase`, `reopenCheckAgain`):

1. **Cleanup.** Confirm the recorded `pid`/`processStartTime` is dead (or `ESRCH` when `processStartTime` is missing), the POSIX process group `-pid` is gone with `ESRCH` (Windows: `endProcessTree` complete and `!isProcessLive`), and any `run.live` gate is free of `obstacle`, live `tracked`, `processObservations` and `unsettled` operations.
2. **History.** Read `<CLAUDE_CONFIG_DIR>/projects` (or `run.live.configRoot`) fail-closed with owner, symlink, mode and read-budget checks, never swallowing directory read errors:
   - A valid new `user` row matching `promptDigest` (or a new assistant/tool turn or subagent) past an intact pre-send prefix resolves delivery as confirmed (`handoff: "confirmed"`, `runBegan` true, safety problem cleared, no false `reopen_failed`, normal recovery).
   - With `priorTranscript` present and either no run events in `events.jsonl` or (on a reopen) only a zero-turn provider reopen error result (`result` with `subtype: "error_during_execution"`, `is_error: true`, `num_turns: 0` and no `init`, assistant or tool events) in `events.jsonl`, a cleanly absent `<sessionId>.jsonl` and empty `subagents/` (fresh) or a byte-identical `size`/`sha256` and unchanged `subagents/` (reopen) clears the delivery safety stop (`handoff: "unconfirmed_cleared"`) for human-initiated recovery while keeping `dispatch_unconfirmed`, no auto-retry and no “nothing was lost” (reopens still report `reopen_failed`).
   - Unconfirmed cleanup, an unreadable, unsafe, corrupt or truncated transcript, or a missing pre-send baseline keeps a Claude Code provider safety problem in the shared safety check (`reopenCheck` returns `{ state: "safety", problems }` before `claudeReopenCheck`; stopped audits set `mainCard: "none"`, `startAgainControl` names Claude Code, and `doneCheck`/`auditDoneCheck` fail the safety row) until **Check again** resolves both cleanup and history.

A Claude Code reopen (`--resume`) that exits without `system/init` with a zero-turn provider reopen error (`result` with `subtype: "error_during_execution"`, `is_error: true`, `num_turns: 0` or reopen-refusal stderr such as `No conversation found with session ID`) is recorded as a provider reopen refusal rather than a quiet-retryable launch failure, whether it arrives before or after `send_intent`. Treat `handoff: "confirmed"` as `runBegan` true alongside `system/init`.

### Every launch leaves an ended run (AC-RETRY-04)

Checkpoint the receipt's new attempt ID and try number before dispatch. Save the matching run before spawning. Record the pid immediately and require the start identity before sending. Bound the identity read to five seconds. An error before a run was saved creates one ended run for that attempt. A failure to save durable intent prevents dispatch. A later storage failure surfaces the journal fault and requires reconciliation before further launches.

Each runner owns cleanup through exit, including exceptions during setup, output processing or shutdown. Close input, stop the owned tree through the provider's controls and platform process-group or tree cleanup, and drain output. On a failed launch escalate termination after five seconds. After ten more seconds without confirmed cleanup, show the unresolved process and keep watching it. Block another launch and Reset until ownership is settled. Never signal a reused or unverified pid.

Record `endedAt`, available exit facts and a bounded, credential-free `launchError` for launch failures, including a start-identity timeout. Record a confirmed parent exit even if descendant cleanup is outstanding. The runner and process watch share one finalization per attempt (§The process watch).

### The series

A launch that a person, a bot or the plan starts is try 1. When it ended before it began, Kiln launches again as try 2, then try 3, each for the same step, on the same agent, model and effort, in the same folder, with the same prompt:

- **A new session** is launched again as a new session record linked to the earlier one by `relaunchOf`, reason `ended_before_began`.
- **A reopened conversation** is launched again as another run of the same session, with the same cause.

Use the same retry decision for fresh launches and resumes, before either path judges the session or records a stop. Preserve the approved choice, working directory, branch, cause, original note and complete prompt including provider additions. The first attempt owns the saved inputs (§Data Models). Subsequent attempts reuse them without appending instructions again. Never repeat the action that authorized the launch or consume a usage release twice, and keep a step's underlying `facts.stop` or `facts.wait` (and any returning takeover hold or preflight `items` result) intact on disk until confirmed handoff. Clear them in one save inside `observeControlDispatch` (matching `attempt_id`) once the provider's confirmed-handoff evidence is observed—alongside committing any staged `audit.runOn`/skill and removing the pending launch payload—before settling the receipt. If Kiln crashes after confirmed handoff on the run record but before `PrdRecord` clears `facts.stop`/`facts.wait`, startup reconciliation (§A Kiln that is started again) clears them and commits the staged audit choice before `recoverActivity()` runs, so the confirmed session recovers normally instead of rechecking the stale stop or wait.

Maintain strict mutual exclusion on disk: `recordStop` always clears `facts.wait` (and calls `unwatchWait()`), and `recordWait` always clears `facts.stop`. While a fallback loop advances to another slot, `facts.stop`/`facts.wait` stays persisted and masked; when a series ends on a definitive provider refusal with no fallback left, uncertain post-intent delivery (`dispatch_unconfirmed`), or an immediate usage limit, end the series and let `recordStop`/`recordWait` replace any underlying wait or stop. When a series is cancelled or stopped during backoff (`exit`, `pause-run`, held instruction, changed choice/folder/permission), drop active-starting state, remove the pending launch payload and settle any deferred caller receipt so the persisted `facts.stop` or `facts.wait` unmasks immediately (re-arming `watchWait()` for an intact wait, or calling `waitToStop` if `resumeAfterUsageLimit` was turned off during an automatic `limit_resume` backoff; a billing hold records `billing.hold` while keeping retained check rows as today).

Before each further launch Kiln releases `commands.applying`, `applyingIn` and `launchTurn` while waiting (§Design Decisions): a caller receipt stays `in_progress` in the journal's in-memory deferred set (excluded from `blocked` and live reconciliation while the lane's `driving` and `launching` flags keep competing commands off that lane), while an automatic receipt settles before the wait. While a lane is actively starting a series (including backoff), `controlRunState()`, `controlsNow()` and `pause()` treat it as starting rather than stopped or waiting (`AC-RETRY-02`, §One predicate). `request-pause` (Pause after the current step) does not cancel backoff for either automatic or caller-initiated series: it records `pause.requestedAt`, lets the series finish its tries and run the step (including an undispatched parallel phase once try 1 has launched), and activates pause at the next step boundary. Per-step `take-over` (Pause now) stays unavailable during backoff because no process is alive. Any interruption that halts further launches—`exit --now`, `exit --after-current-step`, `holdForHomeExit`, `stopForHome`, `stop()`, or a parallel run's `pause-run` (admitted on a live sibling lane)—cancels the backoff timer immediately without launching the next try: an automatic series records no stop (entering `holdsHere()` under an exit hold, or resting under `pause-run`, so `cancel-exit`/`liftExitHold` or ending `runPause` resumes it, and a restart carries it forward), while a caller-initiated series settles its deferred receipt immediately as `failed` with `dispatch_not_started` (§Settling), deletes its pending launch payload and leaves the underlying stop or wait intact (never auto-replayed on `cancel-exit` or `liftExitHold`). On timer wakeup—including in single-lane mode, without `takeLaunchTurn`'s `!phaseLanes.size` shortcut—the lane reacquires the launch turn and `commands.applying` (stopping the series if a held instruction now blocks dispatch), then rechecks ownership, current authority, safety, billing, the choice, the folder and the step's continued eligibility across all lanes (ignoring `pause.requestedAt` alone). A changed target or permission stops the series with the reason. A still-eligible retry retains its activity's place and records no intermediate stop.

The shared policy covers every session named in AC-RETRY-01. The loop to the next fallback choice is unchanged and comes first: a definitive refusal moves on when a fallback remains or stops when none does, and an ended-before-it-began launch repeats the same choice.

### Quiet tries and the session's details (AC-RETRY-02)

While a series is starting, the step is working (§Showing Working Only While It Is, a launch under way), so the run page, the home screen and `kiln status` show an ordinary start. Nothing publishes the count.

Once a launch begins its conversation, the session's details list each earlier launch of its series: the earlier runs of the same session that ended before they began, and the session records reached back through `relaunchOf` with reason `ended_before_began`. Follow at most two predecessors within the same series, stopping at try 1. Keep those rows with their successful run through later resumes. Each row gives when it ended and what Kiln found. The Session card shows them as mockup 7 draws, and `kiln status --detail full` reports the same rows.

### The last launch (AC-RETRY-03)

When try 3 also ended before it began, every step except the preflight stops at Needs you through the stop that step records today when its session couldn't be launched. Derive the failure from the last **run**, even when an earlier run of the same session began. The stop publishes `launchFailure` for whichever step it is, with `launches`, the number that ended this way. Each page shows **What Kiln found** and a line saying Kiln tried again by itself and how many launches ended before they began:

| The step | Page |
|---|---|
| A delivery audit or a test audit | §A Stopped Audit's Page |
| A phase | Run Restart's page, unchanged apart from the line |
| Any other step (except the preflight) | Today's page for that step, with the block and the line added |

Update `launchFailure()` (`stopped-phase.ts`) to inspect `!runBegan(stateDirectory, session, runIndex)` on the latest run rather than `!conversationBegan(stateDirectory, session)`, publish `needsYou.launchFailure` (with `launches: 3`, preferring `run.launchError`) for every stopped step—not only `stoppedPhase()`—and preserve `conversationMessage`/`earlierMessage` even when the failed reopen ran on the same session. When try 3 exhausts from a persisted `facts.stop`, retain all earlier conversation, work, session, and prior `audit.runOn` facts and overwrite `facts.stop` with the step's normal failed-launch stop (`done_check`, `pull_request_check`, `merge_check`, or `plan_push_check`—never retaining a stale `selection`/`plan` kind and never marking a pre-send failed reopen `not_resumable`), emitting the stop event even though `facts.stop` remained on disk during the series. When try 3 exhausts from a persisted `facts.wait` (via automatic `limit_resume` or `Resume now`), clear `facts.wait` (`unwatchWait()`), retain earlier conversation and work facts, and record a `Needs you` stop with `launchFailure` and `launches: 3` and **without** `stop.limit` so the step renders its launch-failure page (or stopped audit page) rather than a usage-limit stop.

The stop is an ordinary stop, so the header, the home screen and `kiln status` count it as they count any other.

The preflight keeps `AC-PREFLIGHT-06` and does not stop at Needs you when try 3 ends before it began. Kiln records all three ended runs, finishes the preflight as `no_report` (unsettled, as today) with `result.reason` naming what Kiln found on the last launch and that Kiln tried again by itself (3 launches), and goes on to the activity the preflight came before. When the series was started by **Check Preflight again**, settle that caller receipt as `dispatch_not_started` noting that the preflight ended as No report and the run went on (matching an unresolvable skill there). Billing, readiness, launch-settings and provider safety stops on the preflight key are outside the retry rule and remain stops.

## Showing Working Only While It Is (AC-LIVE-01, AC-LIVE-02)

### One predicate

Each lane counts once as **confirmed working** while actively starting a session (including the waits between tries) or while its current process is confirmed alive. Starting ends at handoff, cancellation, a final failure or an unresolved safety check. A pending runner promise never proves liveness. Derive session words, spinners, `working_sessions`, `runLine.working` and advancing running clocks from confirmed-working lanes alone. Count running time only over confirmed process intervals, excluding backoff. Preserve Kiln's own working states for setup, checks and waits, including their exit rules.

While a lane is actively starting a launch series for `key` (`isStarting(key)`: spawning or in retry backoff, with `waitWatch` paused), mask that key's persisted `facts.stop` and `facts.wait` across every live surface so open pages, the home screen and `kiln status` show an ordinary start (`AC-RETRY-02`): exclude the starting key in `stoppedPhaseKey()` (including `namedHere`), `waitingPhaseKey()`, `primaryLane()` and `automaticResumeHeldBy()`, treat it as working/running ahead of `facts.stop`/`facts.wait`/takeover hold in `phaseState()`, `headerPhaseState()`, `liveView()` (`starting` check) and `reconcileTakeover()`, and apply the same mask before direct `facts.stop`/`facts.wait` reads in `snapshot.ts` (`requirementsView`, `phaseViews` including `pr`, `planPushState`, `mergeState`, `activityViews`, `preflightRow`), `projection.ts` (`statusProjection`'s `savedStop`/`wait` fallbacks and `locateFacts`), and `waiver-facts.ts` (`progressRows`, passing the set of active/starting keys). Keep `current` active with `session` cleared during fresh-launch backoff so `currentView` renders an ordinary start and `sessionRuns` excludes backoff from advancing running time.

A lane whose process watch read is inconclusive (§The process watch) drops out of confirmed working immediately—stopping its spinner, replacing its working word with **Checking session**, freezing its running clock (`Timing.advancing` unset, capped at `lastConfirmedAt`), dropping it from `working_sessions` and moving a single-lane run out of the home screen's **Working now** group—while remaining **occupied** so replacement launches, `Reset`, manual `kiln handoff`, home **Set aside**, live input/Pause now and premature **Exit after the current step** stay blocked until the watch or the child's exit settles it (**Exit now** stays available). If a sibling parallel lane is confirmed alive, the header, `working_sessions`, `runLine.working` and PRD total keep reflecting only the confirmed lane(s) while the unconfirmed lane's own card, row and clock pause.

Without a reachable controller, status and home mark cached facts stale with zero confirmed working sessions and no running clock. They make no claim that an orphan has exited.

### The process watch

The child's exit is the primary signal. Every five seconds check each active process with a bounded, non-overlapping identity read; a backoff has no process to probe. Reuse recovered-session monitoring for adopted processes. Distinguish three probe outcomes in `processStartTime`: **alive** (matching start identity), **dead** (`ENOENT`/`ESRCH`, `ps`/PowerShell not-found with no error, or mismatched start identity), and **inconclusive** (timeout, `EACCES`/`EPERM`, helper spawn error, non-zero exit with error output, or unparseable output). On an inconclusive tick, record `livenessUnconfirmed: { since, reason, lastConfirmedAt }` on the lane's `CurrentPhase` (preserving `since` and `lastConfirmedAt` across consecutive inconclusive ticks while refreshing `reason`), leave `run.endedAt` unset, and republish at once. If a later tick confirms **alive**, clear `livenessUnconfirmed`, advance `lastConfirmedAt` and republish—so `runTiming` resumes seamlessly over the uninterrupted run interval. If a later tick or the child's `close`/`exit` event confirms **dead**, clear `livenessUnconfirmed` and finalize the run once. Persistent inconclusive ticks never infer death and never unblock replacement; the watch keeps rechecking every five seconds, shows **"Checking whether the session is still running…"** alongside `reason` and why replacement is blocked on the working card and phase detail (and on `Complete` for merge/plan-push), relies on the child's own exit event when owned, and leaves **Exit now** available.

Both exit paths compare the execution, activity, session and attempt IDs before acting. The first to observe death stops the clock and publishes the change. It wakes the runner even when no close event arrives, bounds output draining and coordinates cleanup. Finalize the run and judge it once after collecting provider evidence. Ignore stale callbacks, including a late exit for a previous try. Publish the resulting retry, completion, wait or stop through the event stream. A held instruction defers judgment and shows Needs you without masking live work in other lanes.

### A Kiln that is started again

Under exclusive controller ownership, load the journal without reconciling dispatches yet. Before serving working state or scheduling work:

1. **Sessions.** Check unfinished attempts across all lanes, including missing-folder recovery. Adopt only sessions supported by existing takeover and Claude recovery rules. Keep Cursor's lost-controller shutdown and each provider's interruption and cleanup checks. A confirmed live process precludes a replacement. Record confirmed exits and resolve missing identities as in §Design Decisions. Reconcile provider evidence before deciding whether the attempt failed before handoff.
2. **Instructions.** Run §Settling, including unfinished receipts with no matching run (keeping an underlying stop or wait intact until confirmed handoff, §The series). Then restore the ordinary restart decision and review (`Paused` / Resume Kiln without `--resume`; immediate eligible continuation with `--resume`).
3. **Continuation.** For a still-eligible **automatic** series with tries remaining, record the activity in the restart review and run the next try (`launchTry + 1`) only when the review is released (or immediately under `--resume`), including after a crash during backoff. A resumed conversation keeps its ID. An exhausted automatic series (`launchTry === 3`) records its stop immediately with no review (except preflight, which finishes as `no_report` per §The last launch). A **caller-initiated** launch from a stop or wait settled `dispatch_not_started` at startup does not auto-continue; startup rechecks the stop or wait by ordinary restart rules and shows it (even under `--resume`) so the person or bot decides. Explicit interruption, a completed step or a changed target takes precedence. A status read never launches work.

## Held Instructions (AC-HOLD-01 to 04)

### Settling

Match the receipt's execution, phase key, session ID, operation ID **and attempt ID**. Each retry gets a new attempt ID, even for another run of one session under the same caller receipt. Lookups, submission callbacks and restart reconciliation must all select that attempt. Preserve separate session, reply and plan effects. Only provider evidence proves a reply delivered.

| Evidence | Receipt |
|---|---|
| Confirmed start | Complete with `session_started` for a new-session action or `session_resumed` for a resume. Keep the existing automatic receipt convention |
| Proven no handoff, eligible retry | Keep the caller receipt `in_progress` in the journal's in-memory deferred set with `commands.applying` released through backoff, reacquiring `applying` before the next checkpoint and dispatch. Settle an automatic receipt as failed with `dispatch_not_started` and open the next at dispatch |
| Proven no handoff, series ended | Fail with `dispatch_not_started` (`effects.session: "not_started"`, `effects.reply: "not_sent"` when applicable) and the cause—including backoff cancellations (§The series)—or the specific existing billing, refusal or hold outcome (`held_for_exit` remains exclusively for a usage-limit `resume` parked before a due preflight) |
| Process gone, delivery still uncertain | Fail with `dispatch_unconfirmed`, preserve unknown effects and block replay on the step |

Release active ownership on every terminal path, including errors before spawn and cancellations during backoff. An automatic receipt releases only its own ownership. If ownership is still being verified when the runner returns, leave the receipt pending for observation without an active writer. Until the watch establishes the outcome, allow Exit, withhold Stop waiting and block competing work. Never infer a failed session from a receipt still awaiting acknowledgement alone. Track worker settlement per command ID (`settled(commandId)`) so browser HTTP routes, `applyExit` and `announceExit` await only their own receipt's flush rather than another lane's deferred launch series; in the browser client (`view/src/lib/api.ts`), exempt `exit`/`cancel-exit` from `actionQueues` and scope queueing per lane so a launch POST waiting on retries never blocks Exit Kiln, Pause or sibling-lane clicks in the same tab.

**At startup**, reconstruct a missing run only for a durable dispatch with an identified attempt and evidence that no process began. Record the interruption and count that try exactly once. A receipt at intent or applying before dispatch consumes no try. Preserve any proven effects, including an audit already complete, and use ordinary reconciliation for other operations. Settle a caller cut off mid-launch or between failed tries as `failed` with `dispatch_not_started` (`effects.session: "not_started"`, `effects.reply: "not_sent"` where applicable), delete its pending launch payload, and leave the underlying stop or wait for ordinary restart recheck — never replay that caller's instruction under a new automatic receipt. For an interrupted automatic launch series with tries remaining, settle the dead automatic attempt as `dispatch_not_started` and carry the series (`launchTry`, `seriesId`) forward to the next authorized try after restart review (or `--resume`). A repeated command ID always returns its original receipt.

### What is held

A **held instruction** is one whose result is unknown, that this Kiln process is neither actively applying nor holding in an in-memory retry backoff, that is not a live message in delivery review, and that has no live session process behind it. Examples include a settings change or Mark complete interrupted mid-write. An unreadable journal or failed durable write remains a storage fault. The button cannot discard missing evidence.

While one is held:

- The run's `feature.state` is `"needs_you"` (unless `folder_missing`, which already counts as Needs you), so the header, the home screen and `kiln status` count it. Snapshot assembly still computes every underlying view (`current`, `waiting`, `inProgress`, `phases`, `activities`, `documents`, `accounts`, `header`) from the run's underlying state and publishes `feature.underlyingState` whenever a held instruction overrides `feature.state`. In `runWords` and `StateHeader`, `heldInstruction` yields the `Needs you` pill (preserving parallel header additions) without dereferencing `needsYou`, while `working_sessions` and `exit.working` continue to read the live-lane predicate so live sibling lanes are never masked.
- The snapshot carries `heldInstruction`, and `App.svelte` renders the held-instruction card at the top of the page above every active view except the Exit page and Exited state (covering root screens, phase detail, parallel phase cards and Model defaults), as mockup 8 draws (AC-HOLD-03, UI-002). Beneath the card, `App.svelte` routes on `feature.underlyingState ?? feature.state` (requiring `snapshot.needsYou` to render `<NeedsYou>`/`<PausedHold>`/`<PhaseHandoff>`), so the underlying screen—including live parallel phase cards—remains visible; mutating controls for this run are disabled beneath it (with server/journal `busy` + `held_by` refusal as enforcement; global `"Every PRD on this computer"` edits on Model defaults are outside this run's journal), while Exit Kiln, **Stop waiting and check the run**, and read-only navigation/inspection (Full session output, details, copy buttons, account refresh) stay enabled.
- Every refused button and command says which instruction holds it back. The `busy` refusal gains `held_by`, and its text names the instruction, where it came from and when.
- Exempt `exit` and `cancel-exit` from the held-instruction refusal in both the control offer and journal admission. Keep normal ownership by a live home, status and mode checks, and wait for the exit's own receipt to flush. A held receipt cannot prevent exit at the current step's boundary. Leave it untouched for startup.
- Record `origin: "browser" | "command_line" | "kiln"` per §Data Models (§Design Decisions, UI-003). Display them as **this page**, **the command line**, and **Kiln**; when a held Mark complete receipt carries the existing optional `inputs.by`, show that name beside **the command line**. For pre-schema-36 receipts with no `origin`, fall back per §Data Models, showing **source unknown** for `"unknown"`. This attribution conveys no authority.

### Stop waiting and check the run

Offer `stop-waiting` for the oldest eligible receipt only. Bind the status token to its execution and receipt ID. In the same serialized admission, reconcile it again and require the same unresolved receipt, no live or possibly live owner and no active application. Bypass only that hold. Refuse a changed token as stale and an absent hold as `control_unavailable`.

1. Durably bind the release operation to that receipt, persist `restartReviewBarrier: { releasedReceiptId, releaseOperationId, state: "pending_check" }` in `PrdRecord` before settling the held receipt, then settle the held receipt as failed with `not_finished`, preserving unknown effects and recording who released it. Release never undoes work.
2. With scheduling suspended, reread documents, Git, processes and receipts through `decide({ review: true })`. Skip every lane that is already live in this Kiln process (`driving`, `current.processRunning`, `control`, `checking`, `recoveredLive`, retry backoff, or `livenessUnconfirmed`) across `adoptInLane`, `recoverLanes`, `runLane` `recoverActivity` and `decideAfterDelivery`, never calling `stopLiveProcess` or disturbing live sibling lanes. Include `start_merge` and `start_plan_push` in single-lane `restartReview` so no open after-delivery activity launches on its own.
3. If the read succeeds with no reviewable launch (`restartReview` absent: `needs_you` including any next held instruction or billing/Pause-now hold, `plan_stop`, `complete`, `plan_push_accepting`, intentional `paused`, `requirements_review`, or parallel mode with only live sibling lanes and nothing queued to launch), clear `restartReviewBarrier` immediately and publish that state. If a reviewable launch exists (`restartReview` present), persist `restartReviewBarrier.state = "ready"` (clearing any `error`) and hold on the review until explicit **Resume Kiln** / `kiln continue` (or until `endEmptyReview`, `recordStop`, `Reset`, or Folder missing **Start** clears it). Across a restart—including `kiln run <path> --resume`—a persisted `restartReviewBarrier` forces `review: true` with `resume: false`, reruns the fresh read without launching, clears itself only on a non-review outcome, and otherwise stays held until explicit continuation (and startup's terminal line omits the `--resume` hint while the barrier stands).

If step 2 (or a restart read under a persisted barrier) fails with `check_unavailable`, persist `restartReviewBarrier.state = "check_failed"` with `error`, return `check_unavailable` (HTTP 503 on `POST /api/stop-waiting`, failed receipt with `outcome: "check_unavailable"`) listing the one `released` receipt ID, and expose `snapshot.restartReviewCheckFailed`. Keep scheduling suspended (`reviewingRestart` true for `pending_check` and `check_failed`, holding `runHold`/`laneHold` at `"restart"`), and include `restartReviewBarrier` in `controlViewFor`'s token fingerprint. While `check_failed` holds and no parallel lane has a confirmed-working session, `feature.state` (computed before any `heldInstruction` override, behind only `not_started` and `folder_missing`, ahead of `complete`, `stoppedKey`, `waitingKey`, `pause.activeSince` and `reviewStop`, suppressing top-level `needsYou`) and `controlRunState()` (ahead of `reviewStop`, behind confirmed-working live lanes and any active `heldInstruction`) both resolve to `"paused"`; when a live sibling parallel lane is confirmed working, both remain `"implementing"` so live work is never masked. If another held receipt remains (`commands.blocked`), `heldInstruction` still overrides `feature.state` to `"needs_you"` with `feature.underlyingState` carrying `"paused"` (or `"implementing"`), and `stop-waiting` stays available to release it and rerun step 2.

While `check_failed` holds, disable all controls that launch, recover, advance or mutate stale pre-read state—`continue`, `reply`, `resume`, `carry-on`, `start-again`, `run-audit-again`, `verify-and-advance`, `waive-and-advance` (both with and without `--confirm`, never rewriting `confirm: false` into `check-again`), `merge`, `start-build`, `locate-repository`, `feedback`, `settings`, `model`, `request-pause`, phase-scope `check-again`, `check-for-new-phases`, `continue-with-phases`, `continuation-grant`, `continuation-accept`, `continuation-retry`, and `POST /api/start` (routed to `continue` refusal instead of `engine.start()`)—skipping the `before_prd` control wipeout so run-scope **Check again** (`POST /api/check-again` / `kiln check-again` on the run scope, exempt from `phaseRequired` and `exitHoldReason`, routed ahead of `preflightStopKey` and `verify-and-advance` to rerun step 2 without launching), `exit`, `cancel-exit`, `reset`, `stop-waiting` (if another receipt is held), `folder-setup-start` (if `folder_missing`), and live controls (`message`, `take-over`, `message-review`, `cancel-take-over`, `pause-run`, `cancel-pause-run`) on live sibling parallel lanes stay available. An interrupted release (`pending_check`) finishes step 2 at startup without applying the original instruction or releasing a later hold. Repeated submission returns the same receipt.

## A Stopped Audit's Page (AC-PAGE-01 to 06)

The page applies to any stopped delivery audit or test audit: an activity with `continuationIndex === 1`, with a stop of the kind that shows **The audit ended before its work was resolved.** today or the stop §The last launch records for an audit, regardless of `snapshot.items`. Publishing `needsYou.audit` in all such cases keeps the stopped-audit `mainCard`, folded terminal section and outline side buttons (preserving `AC-ITEM-01`'s waiver behavior on Mark complete) even when the audit's latest valid report listed items for a person (`AC-ITEM-02`).

### Facts

The engine derives these when the stop is recorded and again on **Check again**, and publishes them under `needsYou.audit`:

- **Began** describes the latest run. Find the last conversation independently, including an earlier run of the same session. For a proven failed launch include `launchFailure` with `launches`, preferring its recorded error over output from an earlier try.
- **Work** includes each repository's commits since its recorded audit start, excluding those reachable from the base, and its uncommitted file count. Compare the committed plan on the PRD branch to the first audit snapshot to identify appended completion phases by ID. Check the assigned report path separately. Only a successful empty read means **Nothing yet**. If a required read fails, name it, show unknown and withhold dispatch until a successful recheck.
- **Reopen:** the `ReopenCheck` of the audit's latest conversation, by Run Restart's rules, paired with `reopenMatchesChoice(key, recovery)` when `reopenCheck(key).state === "available"` (absent when no conversation began). For Claude Code, `claudeReopenCheck` (and `judgeEndedSession`'s `notResumable`) scans backward and skips pre-send failed reopen runs (`handoff: "not_started"` / preparation with no provider reopen error, or no `pid`), falling through to `claudeHistoryAvailability` so a pre-send failure (such as a `processStartTime` timeout) leaves the conversation `available` (keeping **Resume** alongside `launchFailure` and `earlierMessage` while `reopenMatchesChoice` holds), matching Codex, Cursor CLI and Antigravity CLI. `reopen_failed` is returned only for a resumed run with `handoff: "unconfirmed_cleared"`, a pre-send provider reopen refusal, or a legacy pre-schema-36 run that spawned and exited with an exit code or signal without `init` (never when `handoff: "confirmed"` or `fromHold`).
- **Safety:** the step's provider safety problems, as read today.

### The main card (AC-PAGE-02)

Define `canReopen = conversationBegan(key) && reopenCheck(key).state === "available" && reopenMatchesChoice(key, recovery)`. The engine names the card, so the page and the commands can't disagree:

| First that holds | `mainCard` |
|---|---|
| A provider safety problem | `none` |
| `canReopen` | `reply`: today's reply card with **Resume** |
| Otherwise | `run_again` |

Use the same `canReopen` decision for Resume, reply, `resumeOffered`, folded terminal steps, `kiln handoff` and run-again admission. When `mainCard === "reply"`, skip `resumeSession`'s `launchFresh` branch and omit `stop.newSession` so **Resume** genuinely reopens `recovery` even before its first model response (RERUN-001). Because `reopenMatchesChoice` already returns `true` when `startedSessionOf(key)` or `recoveringAttempt(key)` (`retainsAttempt`) holds, every started audit and every retained pre-response attempt (`AC-ROUTE-03`) stays on **Resume** even if the PRD Audits setting changes; only an unretained pre-response conversation (`!startedSessionOf(key)`, `!recoveringAttempt(key)`) flips to `mainCard: "run_again"` when the standing Audits choice moves off what `recovery` ran on—with `runAgain.runsOn` resolving to the new Audits choice, `resumeOffered` false, folded terminal steps and `kiln handoff` aligned on fresh-session commands, and the UI-001 note displaying the `AC-PICK-07` reason: *"This audit hasn't started, and its model choice is no longer the one the earlier conversation ran on, so it isn't reopened."* Changing the choice back restores `"reply"`. A safety stop keeps its warning and suppresses both launch controls. Billing still governs any terminal instructions.

**Check again** on this page re-runs `reconcileClaudeAttempt` for an unresolved Claude Code post-intent attempt alongside Codex, Cursor CLI and Antigravity CLI safety and reopen checks (including Codex's thread read from Run Restart) before the done check, and republishes, so the card changes without a restart.

### Layout

The view builds the mockups' arrangement (states 1 to 5) from those facts:

- **First card** — headline, exit line, **Why Kiln stopped** above the evidence (keeping `NeedsYou.svelte`'s `reasonsFirst` placement, AC-WHY-02 in Kiln Home Status and Navigation), then the last message or lines and finally the full output link. For a proven failed launch, replace the exit line and exit evidence with the count, reassurance that nothing was lost, **What Kiln found** and any earlier conversation's last message, keeping **Why Kiln stopped** above **What Kiln found** and omitting the output link. When `snapshot.items` is non-empty (`AC-ITEM-02`), keep `NeedsYou.svelte`'s `itemsHeadline` override (**Kiln needs you for one thing** / **for N things**), show the failed-launch line beneath `itemsHeadline` when `!audit.began`, and render `<PersonItems>` directly below **Why Kiln stopped** and above the evidence, while keeping the rest of the stopped-audit page (§A Stopped Audit's Page (AC-PAGE-01 to 06)).
- **Main card,** when `mainCard` isn't `none`. The run-again card shows, in AC-PAGE-03's order: the sentence (worded by whether an earlier conversation began), the work, what it will run on with **Change**, the note, the button, and—when a conversation began and `!canReopen` (UI-001)—either the `ReopenCheck` reason with its fix command or the `AC-PICK-07` model-choice-changed reason. Its button is the page's only solid button.
- **Or run it yourself in a terminal:** a closed section under the main card, or under the first card when there is none, holding today's three steps unchanged. The page has no other terminal card.
- **Side column:** **Also checked when Kiln stopped**, **Check again** and Mark complete with today's behavior, as outline buttons.

### Change (AC-PAGE-04)

The card shows what the new session will run on: the audit's `runOn` when it has one, else what the audit started on (carrying Cursor's `parameters`/`launchSpec` and the catalog `model` / Antigravity family so the picker opens on the exact choice, rather than `sessionChoice`'s `initModel`-only view), else what the PRD's Audits choice resolves to. **Change** opens `ModelEditor` inline with **Done** and **Cancel**, backed by `rowEditorAgents(snapshot.agents)`, `snapshot.accounts`, `snapshot.settings.models` and `GET /api/cursor-presets`, matching **Change** on an audit's row. A pick differing from `runAgain.runsOn` is held on the page (never saved) and sent with the button; confirming the same choice clears the in-page pick so the button sends no `choice` and retains default revalidation and fallback routing.

On **Done** (and again if `snapshot.agents`, `snapshot.accounts` or `snapshot.billingCards` changes while an in-page pick is held), the page calls `POST /api/run-audit-again/preview` with the `ModelChoice` (`parseCursorSpec(draft.value)` for Cursor, `{ agentId, model: draft.value, effort? }` otherwise). The server loads any missing Cursor preset (`loadCursorChoices`), validates and resolves the choice (`checkModelChoice`, `resolveModel` — including Cursor's `parameters`/`launchSpec` and Antigravity's family and resolved display name), refreshes passive readiness if Claude Code wasn't previously needed, checks agent readiness, Cursor parent qualification and the audit kind's skill (`auditSkills[kind]`), and passively reads billing for `billingTarget(agentId, launchSpec ?? model)` when uncached. It returns `{ ok: true, choice?, available, reason? }` applying the same launch limits (`exitHoldReason`, `launchBusy`, readiness/skill, billing) so switching away from a billing-blocked or unready agent re-enables **Run the delivery/test audit again** before press without mutating `PrdRecord` or the journal.

Stage an explicit pick and its resolved skill with the launch. Commit both to the audit on confirmed handoff, reconciling a crash from that attempt. A failed series retains the previous choice. The session records what actually ran. For this audit the pick takes precedence over its first response, PRD defaults and fallback routing, including after a wait or restart (MODEL-001). Check the latest conversation only. Until a conversation begins on the new choice, keep the prior conversation and its skill available for Resume if it becomes reopenable again. Leave the original sessions, other audits, subsequent fix batches and the PRD's Audits setting untouched.

## Running the Audit Again (AC-AGAIN-01 to 03)

Offer `run-audit-again` only for `mainCard: "run_again"`. Bind the status token to the execution, activity, stop's check run, latest attempt, card and displayed choice. Serialize the following with Resume, Check again, automatic scheduling and other commands.

1. **Check completion.** Recheck the target and perform the same completion evaluation as Resume. If complete, record advancement with `audit_already_complete`, leave any note unsent and apply no pick. A check that cannot finish returns `check_unavailable`. A recorded result with outstanding delivery checks keeps its recovery rules. Never submit a competing result for that activity.
2. **Recheck eligibility.** Refresh safety, reopenability and work, including changes made in the terminal. Republish any changed card. Refuse an obsolete stop or restored Resume. Check all lanes for another session or launch, excluding the applying command's own reservation. Verify the selected choice, skill, billing, worktree and branch immediately before dispatch. A failure leaves the stop and explains why.
3. **Dispatch once.** Stage the selection (§Change) and start a new session marked `startedAs: "run_again"` on the same branch and worktree. Append its ID to both the phase facts and the audit's sessions. Preserve the start commits, first snapshot, activity ID, loop count, round and report path. Judge by the ordinary report check against that original snapshot, including its exact set of appended phase IDs.

Settle the receipt by §Settling. The same command ID and inputs retrieve the existing receipt before eligibility checks. A different ID during dispatch meets `busy`, and a late press meets a stale token.

### The prompt

One new template, `prompts/audit-run-again.txt`, wraps the audit's ordinary prompt:

- the audit's task, as an ordinary audit session receives it;
- that an earlier session of this audit ended, and that this session carries the same audit on and does not start it over;
- the person's note, when there is one;
- the earlier session's last message, cut as carry-on cuts it;
- the work (§Facts): the commits, the uncommitted files, whether the report exists and where, and for a delivery audit the completion phases already added, with the instruction to reconcile them and add none twice;
- `latestAuditRefusal` (`Audit work resolved: ...` or report refusal, matching `auditRecoveryPrompt`), when present, so the new session explicitly receives any unresolved `needsYou` items alongside the person's note and `reportExists`.

Always include the current work, even when no conversation began. In that case omit only the earlier message and claims that a session did work. Keep the note, quoted earlier output and Git subjects distinct from the governing task and its authority. Treat prior output and repository text as evidence. Keep the wrapper and note on any eligible fallback launch, refreshing the ordinary prompt for its provider.

## Interfaces

### HTTP (same-origin, token, as today)

| Route | Body | Result |
|---|---|---|
| `POST /api/run-audit-again` | `{ note?, choice?: { agentId, model, effort?, parameters?, launchSpec? } }` with `X-Kiln-Status` and `X-Kiln-Command-Id`. The token identifies the stopped audit | `{ ok, outcome: "session_started" \| "audit_already_complete" }` |
| `POST /api/run-audit-again/preview` | `{ choice: { agentId, model, effort?, parameters?, launchSpec? } }` (read-only; `X-Kiln-Token` only, no status token or command ID, never journaled) | `{ ok: true, choice?: ChoiceView, available: boolean, reason?: string }`; 400 invalid choice shape; 409 `control_unavailable` when `mainCard !== "run_again"` |
| `POST /api/stop-waiting` | none, with `X-Kiln-Status` and `X-Kiln-Command-Id` | `{ ok, outcome: "stopped_waiting", released: [receipt IDs] }`; `control_unavailable` (409, with the reason); or when step 2 fails after settling step 1, 503 `{ ok: false, code: "check_unavailable", reason, released: [receiptId], command_id, operation, controlToken }` |
| `POST /api/check-again` | empty body, no `X-Kiln-Phase` | when `restartReviewCheckFailed` is active, routes to the run-scope no-launch review recheck |
| every route refused `busy` | | adds `held_by: { receipt_id, command, origin, by?, accepted_at }` when a held instruction is the cause (`origin` and `by` per §Data Models) |
| `POST /api/exit`, `POST /api/exit/cancel` | as today | a held instruction alone cannot cause `busy` |

The two journaled routes (`run-audit-again` and `stop-waiting`) return the command ID and receipt for admitted operations. Both `POST /api/run-audit-again` and `POST /api/run-audit-again/preview` accept the canonical `ModelChoice` shape matching `POST /api/model` (`cursorChoice` for Cursor with no `effort`; `modelChoiceOf` for Claude Code, Codex and Antigravity with no `parameters`/`launchSpec`). Validate the same literal note as carry-on (trimmed, up to 4,000 characters, no NUL) and the Audits picker's exact choices. Reject invalid fields or missing headers with 400. Use 409 for busy, stale, unavailable, choice or dispatch failures, 503 for unavailable checks and 500 for a durable write failure. Errors carry `{ ok: false, code, reason }`. A disconnected caller retrieves the receipt with the original ID. The bot endpoint keeps its asynchronous acceptance and command-status contract.

### Snapshot

```
heldInstruction?: { receiptId, command, label,                 // label: the instruction in the page's words
                    origin: "browser" | "command_line" | "kiln" | "unknown", by?: string, at,
                    stopWaiting: { available: boolean, reason?: string } }   // present only while the card shows

restartReviewCheckFailed?: { error: string, releasedReceiptId: string }      // present when stop-waiting's fresh read failed (replaces the review summary until Check again succeeds)

feature: adds
  underlyingState?: Exclude<FeatureState, "needs_you" | "folder_missing">
                                                              // present only while heldInstruction overrides feature.state, so the view renders the underlying screen beneath the card

needsYou: adds
  launchFailure: adds launches: number                        // for every step, not phases alone (§The last launch)
  audit?: {
    kind: "delivery_audit" | "test_audit",
    began: boolean,
    mainCard: "none" | "reply" | "run_again",
    work: { repositories: [{ name, commits: [{ sha, subject }], uncommittedFiles: number }],
            completionPhases: [{ id, title }], reportExists: boolean, nothingYet: boolean } | { unknown: string },
    reopen?: ReopenCheck,                                     // state: "available" with mainCard: "run_again" signals !reopenMatchesChoice (AC-PICK-07) for the UI-001 note
    earlierMessage?: string,                                  // the latest conversation's last message, when the latest launch never began
    runAgain?: { available: boolean, reason?: string,         // present when mainCard is run_again
                 startsFrom: "earlier_session" | "nothing",
                 runsOn: ChoiceView } }                       // Change reuses ModelEditor on snapshot.agents + snapshot.accounts + /api/cursor-presets

session details: adds
  earlierLaunches?: [{ at, found }]                           // §Quiet tries and the session's details

current (and inProgress[].current): adds
  unconfirmed?: { since: string, reason: string }             // process-watch tick inconclusive; omits runningToolCall and reviewerWorking

PhaseView, RequirementsRow, MergeView, PlanPushView: add
  unconfirmed?: { since: string, reason: string }             // stops row spinner/clock; pill reads "Checking session"
  // MergeView.state and PlanPushView.state add "unconfirmed"; HeaderPhaseState adds "unconfirmed" (ranked last in HEADER_ORDER)
  // Timing for an unconfirmed lane (and feature.timing when no lane is confirmed alive) freezes at lastConfirmedAt with advancing omitted
```

Keep `feature.state` unchanged while a lane is unconfirmed so open `<Running>` and `<Complete>` views stay in place rather than flashing to another screen on a transient tick; `unconfirmed` switches `StateHeader`, `PhasePlan`, `RequirementsPlan`, `PhaseDetail` (`live = false`, LIVE badge off) and `CurrentPhase` (`StepsRow` `live = false`, eyebrow **Checking session**, no spinner, frozen clock) to the unconfirmed state showing **"Checking whether the session is still running…"** with `unconfirmed.reason` and that replacement is blocked while Kiln rechecks every 5 seconds.

While `restartReviewCheckFailed` is present, `runWords` keeps `Paused` (when `feature.state === "paused"`, omitting stale `nextWords`/`runSteps` while no lane is confirmed working) and `StateHeader` appends `"Could not check the run"` beside the progress count (unless overridden by `heldInstruction` or a parallel `header.state`). `App.svelte` guards `snapshot.requirements?.beforePrd` with `!snapshot.restartReviewCheckFailed` so `<Paused>` (or `<PhaseCards>` via `showsCards` extended to `count > 0 && !!snapshot.restartReviewCheckFailed`) always renders. `<Paused>` takes an explicit `snapshot.restartReviewCheckFailed` branch (independent of `restartReview`, `pause` and `nextPhase`) showing the error and a solid **Check again** button (`checkAgainRun`, disabled when disconnected, busy or `heldInstruction` is present) and omitting **Resume Kiln** / **Start …**; `<PhaseCards>` renders the matching whole-run failed-review card with **Check again** above the phase cards and omits **Resume Kiln**.

### Command line

Both are changing commands under bot control's contract: a PRD path, `--only-if-status-matches`, `--command-id`, text and JSON results, the same exit classes, no prompt. Each has a command contract with examples, joins `kiln status`'s controls with its availability and reason, and joins the controller's advertised features (`run_audit_again`, `stop_waiting`). List them with run recovery in `kiln --help`. No new attribution flag is added. Older controllers receive none of these new inputs.

| Command | Options | Outcomes |
|---|---|---|
| `kiln run-audit-again <PRD-path>` | at most one of `--message-file <path>`, `--message-from-stdin`; `--agent <id> --model <value> [--effort <value>]`, as `kiln model` takes them | `session_started`, `audit_already_complete`, `check_unavailable`, `choice_unavailable`, `dispatch_not_started`, `dispatch_unconfirmed` |
| `kiln stop-waiting <PRD-path>` | none | `stopped_waiting`, `not_applied`, `check_unavailable` |

`kiln run-audit-again`'s help and output say a new session is started for the audit and never say the earlier conversation is resumed.

`kiln status` adds `held_instruction: { receipt_id, command, origin, by?, accepted_at } | null` (`origin` and `by` per §Data Models), and its text lead names it. `kiln status --detail full` adds `earlier_launches` to a session. `kiln exit` works whatever is held. While `restartReviewCheckFailed` is active, `kiln status` reports `state: "paused"` (or `"implementing"` if a live sibling parallel lane is confirmed working, or `"needs_you"` if another held instruction also stands), offers run-scope `kiln check-again <PRD-path>` (no `--phase`), `exit`, `cancel-exit`, `reset` (and `stop-waiting` if another receipt is held, plus live controls on live sibling lanes), and marks `continue` and every non-live launch, recovery, advance, settings, model, feedback and continuation control unavailable naming the failed check; running `kiln check-again <PRD-path>` reruns step 2 without launching and settles `completed` on success or `failed` / `check_unavailable` on failure.

`kiln status` derives `working_sessions` from confirmed-working lanes across all lanes (`0` when all active lanes are unconfirmed) and adds `unconfirmed_sessions: [{ activity_key, phase_id, session_id, since, reason }]` (`[]` when none). While no lane is confirmed working and at least one is unconfirmed, `line.working` is `false`, `line.doing` and `line.current` are omitted, and `line.unconfirmed` carries `{ since, reason }`. Unconfirmed activities report `state: "unconfirmed"` in `progress[]`, `activity` and `phases_in_progress[]` (with `header_state: "unconfirmed"` and `unconfirmed: { since, reason }`), printed as `checking session` in text mode (`progressText`, `requirementsStatus`, `parallelStatusText`). On the home screen, a run with `line.unconfirmed` and `line.working === false` leaves **Working now** (`counts.working` excludes it, no spinner or running clock), shows pill **Checking session** and next-step **"Checking whether the session is still running…"** with `reason`, disables **Set aside**, and stays in `exit.stops` (like `unreadable`) so **Exit after the current step** waits for confirmation.

## Data Models

**Schema 36** extends the PRD and session records under the controller lock. Upgrade the PRD record before writing new journal actions. Validate new fields and links on read and write. Keep receipt version 1, its checksum, instruction digest, index and replay rules. Unknown versions or malformed links disable mutations. Older binaries must respect the newer schema guard. Recover with a compatible binary. Read-only inspection never upgrades state.

- **Session run.** `launchTry` is 1–3. The first attempt ID identifies the series (`seriesId`). `launchError` carries the reason. `handoff` records preparation, send intent (`send_intent`), confirmed submission (`confirmed`), proven non-delivery (`not_started`), or for Claude Code `unconfirmed_cleared` once post-intent reconciliation clears the safety stop (§Ended before it began). For Claude Code, persist the pre-send `priorTranscript` baseline (`{ exists: false }` on a fresh launch; `{ exists: true, path, size, sha256, subagents }` on a reopen) before `send_intent`. Persist unresolved cleanup separately from delivery. Use UTC timestamps. Reopens append runs. Fresh replacements link back by `relaunchOf` with reason `ended_before_began`. `startedAs` gains `run_again`.
- **Pending launch.** Save one private retry payload with the first session in Kiln's state directory before checkpointing dispatch. It contains the final prompt, cause, note, target, agent, exact selection and any pending audit skill. Keep the staged audit choice and skill on the attempt until their durable application. Check the prompt digest against the run once available. Exclude credentials, environment and process handles. Only the owning execution may use it. Remove it on confirmed handoff or terminal disposition (including a caller launch settled `dispatch_not_started` at startup), reconciling interrupted removal at startup. Never expose it in a receipt, snapshot or log.
- **Audit.** Optional `AuditActivity.runOn` uses the resolved Audits choice shape (`agentId`, `model`, optional `effort`, `parameters`, `launchSpec`). Save the skill alongside it. Session records retain historical choices.
- **Command journal.** Add `run-audit-again` (optional `message` and `choice`) and `stop-waiting` (no inputs). Record `origin: "browser" | "command_line" | "kiln"` on `Receipt` at the admission boundary (`local-server.ts` → `"browser"`, `control/server.ts` → `"command_line"`, `beginAutomatic` → `"kiln"`), leaving `Receipt.source: "caller" | "automatic"` and the instruction digest unchanged; when reading a pre-schema-36 receipt with no `origin`, derive it from an action's existing `inputs.via` when present, else `"unknown"`, and expose optional `by` from an existing waiver receipt's `inputs.by`. Dispatch checkpoints include `seriesId`, `launchTry` and current `attempt_id`. Bind a release to its target receipt, record `releasedBy` on that receipt, and return `released` IDs on the releasing receipt. Persist `PrdRecord.restartReviewBarrier?: { releasedReceiptId: string; releaseOperationId: string; state: "pending_check" | "check_failed" | "ready"; error?: string }` before settling the held receipt, cleared per §Stop waiting and check the run. Preserve the original refusal's `held_by` on replay.
- **Retention.** Attempts, picks and receipts follow execution history and ordinary Reset rules. Derive snapshot and status fields. Keep the five-second journal read deadline and surface a failed read. Retry history for one launch needs at most three runs.

**Older runs.** Treat an interrupted legacy launch as try 1. Match its operation and attempt, never a timestamp alone. For a checkpoint with no run, count one try when the runner guarantees a durable record before spawning. If spawn cannot be excluded, settle the dead launch as unconfirmed and require the ordinary safety checks. For a pre-schema-36 Claude Code run with missing `processStartTime` and `control.submitted !== true` (and `control.delivered !== true`), check the `pid` first—if the `pid` is still in use, leave it alone and show the safety stop naming it (§Design Decisions). Once the `pid` and POSIX process group `-pid` are confirmed gone (`ESRCH`; Windows `!isProcessLive`), classify it as proven no prompt (`handoff: "not_started"`, `launchTry: 1`, `seriesId: attemptId`, receipt `failed` / `dispatch_not_started`, no safety stop) **only** when `run.live` is present (proving schema-35 timed out before `stdin.write` and pinning `gateDirectory` and `configRoot`), it is a fresh launch (`cause === "launch"`, `runIndex === 0`), `run.live`'s gate is readable, target-matched and clean (no `obstacle`, `tracked`, `processObservations`, `unsettled`, `operations` or `held`), `events.jsonl` has no events for the run, and a fail-closed read of `<run.live.configRoot>/projects` confirms `<sessionId>.jsonl` and `<sessionId>/subagents/` are cleanly absent. Any pre-schema-36 Claude run whose saved history or `events.jsonl` shows conversation progress resolves as `handoff: "confirmed"` (`session_started` or `session_resumed`). Any other pre-schema-36 dead Claude run without `handoff`—including non-`live` launches (where `processStartTime` did not throw on timeout and no `configRoot` was saved), reopens (`cause !== "launch"` or `runIndex > 0`, which lack a pre-send `priorTranscript` baseline), runs with `control.submitted === true` or `processStartTime` set, or unreadable/unsafe gate or history—ends its attempt, settles the receipt as `failed`, `dispatch_unconfirmed` to release the journal, and preserves the Claude Code provider safety stop with no auto-retry and no “nothing was lost”. Reconstruct missing retry inputs from the original request and session facts only where the prompt digest and target agree (for Claude Code, comparing against `sha256` of the wrapped `requiredBackgroundWorkPrompt` text saved in `run.control.promptDigest`). Otherwise end the dead attempt, settle its instruction and show why safe continuation cannot be established. Never infer no handoff solely from absent schema-36 fields.

## Changes to Earlier Designs

Each pointer is added under the named heading when this change is built.

- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §Starting a phase's session and §Interruptions, sleep and resume (a launch that ended before it began is launched again, up to three in all, before any stop; a restarted Kiln records every session with no live process as ended before serving a page; a persisted `restartReviewBarrier` forces restart review without launching even under `--resume`).
- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §HTTP API and §Snapshot (the new routes and run-scope `POST /api/check-again` when `restartReviewCheckFailed` holds; `heldInstruction`, `feature.underlyingState` and `restartReviewCheckFailed`; the stopped audit's facts; unconfirmed session state).
- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §How a stage ends and §Snapshot (a requirements stage launch that ended before it began is launched again up to three launches in all before going to Needs you; `RequirementsRow` adds `unconfirmed`; `restartReviewCheckFailed` takes precedence over `requirements.beforePrd` so `<Paused>` renders and run-scope `check-again` stays available).
- Replaces in part: `docs/changes/kiln-build-preflight/kiln-build-preflight-technical-design.md`, §When the Preflight Is Due and §Reading the Result (a preflight launch that ended before it began is launched again up to three launches in all before finishing as `no_report` with the launch error and try count, and the run still goes on).
- Replaces in part: `docs/changes/kiln-completion-audits/kiln-completion-audits-technical-design.md`, §Provider Sessions and Development Delivery and §Recovery and Upgrade (an audit launch that ended before it began is launched again; a person can have Kiln start a new session of a stopped audit, in the same loop).
- Replaces in part: `docs/changes/kiln-after-delivery/kiln-after-delivery-technical-design.md`, §After-Delivery Activities (a merge or push launch that ended before it began is launched again; one that began is still never replaced; `start_merge` and `start_plan_push` join single-lane `restartReview` after `stop-waiting`; `MergeView` and `PlanPushView` add `"unconfirmed"`).
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §Command grammar, §Operations, dispatch and crash reconciliation and §Durable Data and Evolution (two new commands plus run-scope `kiln check-again` for `restartReviewCheckFailed`; `kiln status` adds `held_instruction`, `earlier_launches` and `unconfirmed_sessions`; a launch's instruction settles once its process is gone, `dispatch_unconfirmed` included; `exit` is never refused for another instruction; `origin`, `held_by` and `restartReviewBarrier`).
- Replaces in part: `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-technical-design.md`, §Resolving a Choice, §When an Activity Starts and §An activity that hasn't started goes on in a new session (the audit's pick takes precedence, and Resume reopens an available audit conversation before its first response while its choice matches or its attempt is retained; changing the choice on an unretained pre-response audit switches to `run_again`).
- Replaces in part: `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md`, §Forecast, dispatch and recovery (quiet tries keep the selected position and a run-again pick binds only that audit).
- Replaces in part: `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md`, §The Accounts Card (an audit with `runOn` set by Run the audit again uses `runOn`'s agent for `In use now` / `forecastAgent` rather than the agent it originally started on).
- Replaces in part: `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-technical-design.md`, §The Home List and §A run's own Exit Kiln (an unconfirmed session leaves Working now, shows Checking session, disables Set aside and stays in `exit.stops`; a held instruction cannot block an exit or cancellation).
- Replaces in part: `docs/changes/kiln-parallel-phases/kiln-parallel-phases-technical-design.md`, §HTTP, §Snapshot and §Command line (AC-CLI-01) (run-scope `check-again` without `X-Kiln-Phase` or `--phase` when `restartReviewCheckFailed` holds; `PhaseCards` shows the whole-run failed-review card; `inProgress` and `phases_in_progress` add `unconfirmed` state).
- Replaces in part: `docs/changes/kiln-run-restart/kiln-run-restart-technical-design.md`, §A Stopped Phase's Facts and §Command line (`launchFailure` carries `launches` and is published for every step; carry-on and start-again receipts settle by §Settling).
- Replaces in part: `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-technical-design.md`, §Needs you Layout (a stopped audit's page: the main card, the closed terminal section, outline side buttons).
- Replaces in part: `docs/changes/kiln-live-session-control/kiln-live-session-control-technical-design.md`, §Uncertainty recovery (an unknown result that isn't a live message can be released by `stop-waiting`; delivery review is unchanged).

## Integration Points

- Claude Code, Codex, Cursor CLI and Antigravity CLI: launch and reopen as today. Each runner ends its own child and records the end on every path.
- The operating system's process table, read as today for pid and start identity, now also every 5 seconds per working session.
- Git in each repository's worktree, read only, for a stopped audit's work.
- `docs/kiln-command-line-and-bot-control.md` gains the two commands, run-scope `kiln check-again` for a failed `stop-waiting` review read, `held_instruction`, `held_by`, `unconfirmed_sessions`, `earlier_launches`, `dispatch_unconfirmed` and `check_unavailable`.

## Delivery

- **Verification.** Use disposable Git repositories and real local processes for death before and after submission, an identity timeout, a missed exit, a crash between tries and a failed reopen under one receipt. Reopen a schema-35 incident fixture twice. Check stale, duplicate and concurrent browser and bot commands, Exit with a held receipt, interrupted release, an active sibling lane and a report committed just before the press. Compare the open page, home and status. Exercise both audits and the unchanged test-fix page.
- **Expected build spend:** about $10 of agent usage, for short disposable sessions on each of the four agents proving that a launch Kiln ends before its prompt leaves nothing that stops the next launch in the same folder (AC-RETRY-01, AC-RETRY-04), and on Claude Code and Codex that a run-again session receives the note, the last message and the work and writes a report Kiln accepts without adding a completion phase twice (AC-AGAIN-01). Run the scripted proof under `scripts/proof-run/` after `npm run build`. Extend the fake-agent harness for repeatable failure injection.
- **After the build:** a minor release (two new commands) by `docs/release/kiln-npm-release-steps.md`, once the PRD's audits close.

## Criteria Coverage

| Criteria | Section |
|---|---|
| AC-RETRY-01 | Launching Again: Ended before it began, The series; Design Decisions (the test, what a retry reuses, the count, spacing, a failed identity read) |
| AC-RETRY-02 | Quiet tries and the session's details; One predicate (`isStarting` masking); Snapshot (`earlierLaunches`); Command line (`earlier_launches`) |
| AC-RETRY-03 | The last launch; Snapshot (`launchFailure.launches`) |
| AC-RETRY-04 | Every launch leaves an ended run; Data Models (`launchError`) |
| AC-LIVE-01 | One predicate; The process watch; Snapshot (`unconfirmed`); Command line (`working_sessions`, `unconfirmed_sessions`); Design Decisions (how often the watch runs) |
| AC-LIVE-02 | A Kiln that is started again; Architecture (a run with no start identity is never alive); Design Decisions (a pid with no start identity); Data Models (Older runs) |
| AC-HOLD-01 | Settling; Design Decisions (a caller's instruction across tries, unknown delivery) |
| AC-HOLD-02 | What is held (Exit); HTTP (`/api/exit`); Design Decisions (Exit against another instruction) |
| AC-HOLD-03 | What is held; Stop waiting and check the run; Snapshot (`heldInstruction`, `feature.underlyingState`, `restartReviewCheckFailed`); HTTP (`held_by`, `/api/stop-waiting`, run-scope `/api/check-again`); Command line (`stop-waiting`, run-scope `check-again`); Data Models (`origin`, `restartReviewBarrier`); Design Decisions (where an instruction came from, what the run shows after) |
| AC-HOLD-04 | Settling, At startup; A Kiln that is started again |
| AC-PAGE-01 | A Stopped Audit's Page (including items stops): Facts, Layout (first card) |
| AC-PAGE-02 | Facts (Reopen); The main card (`canReopen`, `reopenMatchesChoice`) |
| AC-PAGE-03 | Facts (Work, Reopen); Layout (the run-again card); Snapshot (`needsYou.audit.reopen`) |
| AC-PAGE-04 | Change; HTTP (`/api/run-audit-again/preview`); Data Models (`runOn`); Design Decisions (where the pick is saved) |
| AC-PAGE-05, 06 | Layout (side column, the closed section) |
| AC-AGAIN-01 | Running the Audit Again, steps 1 and 3; The prompt; Existing Code (the loop ledger) |
| AC-AGAIN-02 | Running the Audit Again, step 2 and the receipt |
| AC-AGAIN-03 | Command line; Design Decisions (command names) |
