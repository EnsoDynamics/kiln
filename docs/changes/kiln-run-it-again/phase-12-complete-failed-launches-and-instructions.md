# Phase 12: Complete failed launches and the instructions behind them

**Closed:** 2026-12-24
**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below, confirmed in the whole-PRD audit at `7fe84e66`.
**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Launching Again" (all of it), "Held Instructions" (Settling; What is held)
**Model tier:** demanding — AC-RETRY-01 requires Kiln to launch a session again only when its prompt never reached the agent and the earlier process is gone (repeated work; a prompt handed over twice puts two sessions in one worktree, which damages the work there and running it again doesn't put right)

## Summary
Kiln launches a session again after the failed checks and restarts where it still gives up. Each failed launch keeps its reason, and the instruction behind it says what Kiln found and never holds up the next one.

## Acceptance criteria covered
AC-RETRY-01 (completes it; owned by phase 1), AC-RETRY-02 (completes it; owned by phase 1), AC-RETRY-04 (completes it; owned by phase 1), AC-HOLD-01 (completes it; owned by phase 1), AC-HOLD-03 (completes it; owned by phase 3), AC-HOLD-04 (completes it; owned by phase 2)

## What the audit found missing
All in `src/engine/engine.ts` unless a file is named. Found and confirmed by reading the code; none was reproduced by running it.

- **AC-HOLD-01, a run that takes no more instructions after Codex refuses a launch:** a person's Resume, reply or Carry on sets `checking`, and for Codex only `beforeStart` clears it, through `started`. When `prepareCodexLaunch` throws first (signed out, a model no longer offered, a missing skill), the `CODEX_PREFLIGHT` branch in `runCodexProcess` adds a run and leaves `checking` set. `drive` returns with it set too, because the run count changed. Settings, Reply, Resume, Check again, Mark complete and Reset are then refused as busy until Kiln is restarted. `resumeWait` and `launchAtStop` reach the same place, as does a phase running beside others. The rule to hold for every agent: a launch given `started` that ends without calling it, and isn't made again, clears `checking`.
- **AC-RETRY-01, Claude Code, new session, a model list read that got no answer:** `ClaudeInfo.refreshModels` in `src/account/claude-info.ts` drops the earlier list on any failure, and nothing in `src/agents/metadata.ts` (`refreshClaudeModels`, `refreshClaudeForLaunch`, `updateClaude`) sets `unanswered` for it, as the other three agents' reads do. The step stops, or the launch is held for billing, with launches left: `launchReadinessNow`, `decideLaunch` and `ensureDecision`, `auditsSkill`, `fallbackReadyProblem`, and `runProcessOnce` through `holdBilling`. With no list ever read, it stays a `selection` stop, as the design says.
- **AC-RETRY-01, Claude Code, a sign-in check that failed or timed out:** `updateClaude` in `src/agents/metadata.ts` makes any `claude auth status` failure a blocker without setting `unanswered`, so `agentProblem` gives `launchReadinessNow` and `fallbackReadyProblem` a refusal. Only `NOT_SIGNED_IN` is one.
- **AC-RETRY-01, Codex, new and reopened, an error that refuses nothing:**
  - `MetadataRpc` in `src/agents/codex-metadata-rpc.ts` turns every error Codex answers, such as an internal error on `model/list` or `skills/list`, into a plain `Error`, so `prepareCodexLaunch` takes it as a refusal. `CodexRpcError.refused` in `src/session/codex-work-rpc.ts` already tells them apart for the session itself. Cursor CLI's catalog read goes through the same line and stops a new session the same way.
  - The catch in `runCodexProcess` marks every failure but `LaunchFailed` as `CODEX_PREFLIGHT`, including a local one such as a folder `execute` couldn't make.

  "Ended before it began" in the design says `CODEX_PREFLIGHT` marks a check Codex answered, and needs the same distinction.
- **AC-RETRY-01, a check before the launch crashes Kiln when too many files are open.** Search: `grep -rn "spawnDetached(" src --include='*.ts'`. Node then returns a child with no pipes, and these read `child.stdout` or `child.stderr` before listening for `error`, which `spawnPiped` in `src/platform/helper-process.ts` exists to handle:
  - `boundedRead` in `src/billing/bounded-process.ts` (every Claude Code launch)
  - the model and skill list read in `src/account/model-list.ts` (Claude Code)
  - the `CodexHistoryRpc` constructor in `src/session/codex-history-rpc.ts` (every reopened Codex conversation)
  - `readPlan` in `src/agents/antigravity.ts` (Antigravity CLI)

  Done when no site the search returns that runs before a launch fails.
- **AC-RETRY-02, earlier launches missing from the session's details:**
  - Kiln restarted between a provider's refusal and the next fallback choice: `ensureDecision` goes on with the unfinished dispatch, but only `launchSession`'s own loop sets the `next_slot` link, so the new session has none.
  - A usage-limit wait resumed again after a billing hold, or after Codex asked for another usage reading, between tries: `launchSessionNow` replaces the empty session's `ended_before_began` link with the wait's link, which has no reason, and `launchesBefore` in `src/engine/launch-again.ts` stops there.
  - A requirements stage that has begun and waits at the restart review: `requirementsView` in `src/engine/snapshot.ts` gives its row `details` only once `pushedSha` is set, so its Session card can't be opened. Every other kind of step keeps its details there.
- **AC-RETRY-04, Cursor CLI and Antigravity CLI, a launch stopped before its prompt was sent:** when a person or Kiln stops it, `runCursorSession` in `src/session/cursor-session.ts` and `runAntigravitySession` in `src/session/antigravity-session.ts` save no `launchError`, because they write one only when `facts.failure` is set. Claude Code and Codex save one.
- **AC-HOLD-01, what Kiln found is lost when a check ends the launch:** `recordStop` puts it on the step's stop and nothing puts it on `controlDispatch`, so the instruction ends with only "The existing launch checks did not start a session." or a sentence like it (`applyControl`, `dispatchStarting`). Sites:
  - `launchReadinessNow` (both stops), `ensureDecision`, `skillForDecision` and `stopOnUnknownStart`
  - `launchSessionNow`, where it returns on an unknown start or a failed decision
  - `resumeSession`: the plan can't be read, the phase's place isn't ready, Codex, Cursor CLI and Antigravity CLI recovery, and the conversation has gone
  - `runProcessOnce`, where the conversation has gone just before the launch
  - `drive`'s `requestedLaunch` branch: a failed `folderGuard` (the resume branch calls `cancelMissingFolderLaunch`) and a failed `readyPlace`
  - `runCodexProcess`, for `CodexUsageRecoveryUnavailable` and `CodexLaunchCancelled`
- **AC-HOLD-03, refusals that don't name the held instruction:** `POST /api/control/v1/commands` in `src/control/server.ts` answers some commands before `submitValidated` can say which instruction holds them back: `message` and `take-over` with nothing running (`control_unavailable`) or no phase named (`phase_required`), `waive-and-advance` with no phase named, and `model` when the choice can't change now (`control_unavailable`). A command that is invalid in itself keeps its own answer.
- **AC-HOLD-04, Kiln's own launch not made again after a restart:**
  - A new pull request session, when an earlier one has already answered: `resumeSession` launches a new session only when `startedSessionOf` finds none, so a carried series with `cause: "launch"` falls through to a `not_resumable` stop. `driveAfterDelivery` has the guard this lacks.
  - A reopened conversation an earlier Kiln saved: `older` in `carrySeriesOn` requires `run.cause === "launch"`, so a `resume` or `limit_resume` loses the tries it has left.
- **AC-HOLD-04, a person's Resume from a billing hold, cut off by a restart:** `runProcessOnce` deletes and saves `record.billing.hold` before the launch's checkpoint. If Kiln dies in between, the hold is gone and the run goes on as an interrupted one, by itself under `--resume`, instead of returning to the hold.

## Phase dependencies
1 (the launch series and how an instruction is settled); 3 (the refusals that name a held instruction); 8 (the checks with no answer and the reasons on instructions, which this extends); 10 (settling and carrying launches on after a restart)
