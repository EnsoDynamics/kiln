# Phase 5: Complete launching a session again and recording every launch

**Closed:** 2026-12-23

**Added by delivery audit:** 2026-12-23, after every planned phase closed. It builds what earlier phases left out of the criteria below, confirmed in the whole-PRD audit at `02428124`.
**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Launching Again" (Ended before it began; Every launch leaves an ended run; The series; Quiet tries and the session's details; The last launch), "Held Instructions" (Settling)
**Model tier:** demanding — AC-RETRY-01 requires Kiln to launch a session again only when its prompt never reached the agent and the earlier process is gone (repeated work; a prompt handed over twice puts two sessions in one worktree, which damages the work there and running it again doesn't put right)

## Summary
Kiln launches a session again in the cases where it still stops after one launch, saves an end and a reason for the launches that are left without one, and shows what it found wherever a failed launch is shown today without it.

## Acceptance criteria covered
AC-RETRY-01 (completes it; owned by phase 1), AC-RETRY-02 (completes it; owned by phase 1), AC-RETRY-03 (completes it; owned by phase 1), AC-RETRY-04 (completes it; owned by phase 1), AC-HOLD-01 (completes it; owned by phase 1)

## What the audit found missing
- **AC-RETRY-01, Codex server lost before the prompt:** when the Codex server ends or times out after it answers `initialize` and before `turn/start` (a new session once `thread/start` has answered, a reopened one at any point), `execute` in `src/session/codex-session.ts` counts `rpc.failure` as a cleanup error, so the run is saved with `cleanup: "unknown"` even when every process was confirmed gone. `codexSafetyProblems` in `src/engine/engine.ts` then makes `mayLaunchAgain` refuse, and the step stops after one launch.
- **AC-RETRY-01, Codex's check before a launch:** a passing failure of that check (its server couldn't start, exited, or timed out at 30 seconds; `readCodexMetadata` in `src/agents/codex-metadata.ts`, called through `prepareCodexLaunch`) stops the step on the first launch. `runCodexProcess` saves it as `CODEX_PREFLIGHT`, which `endedBeforeItBegan` in `src/engine/launch-again.ts` leaves out, and the Codex branch of `launchReadinessNow` in `src/engine/engine.ts` records a `selection` stop for the same failure. A real sign-in, model or policy refusal keeps today's handling. The design's list of definitive refusals ("Ended before it began") names `CODEX_PREFLIGHT` whole and needs the same distinction.
- **AC-RETRY-01, Antigravity CLI and Cursor CLI, reopened conversation:** a check for another terminal that fails or times out (`ownership_unknown`) is saved as a refusal to reopen, so it isn't launched again (`src/session/antigravity-session.ts`, `src/session/cursor-session.ts`). A conversation found open in a terminal (`terminal_in_use`) stays a refusal.
- **AC-RETRY-01, Cursor CLI, new session with an added folder:** a folder-trust helper that fails or times out throws `LaunchRefused("access")` in `src/session/cursor-session.ts`, so it isn't launched again.
- **AC-RETRY-01, a process that outlasts its cleanup:** when a failed launch's process is still there after the cleanup limit, `mayLaunchAgain` and `waitToLaunchAgain` in `src/engine/engine.ts` end the series with launches left and the step stops. When the process does go, `onceLaunchGone` (called in `src/session/claude-session.ts` and `src/session/antigravity-session.ts`) only clears `cleanupUnresolved`; nothing in the running Kiln goes on with the launches.
- **AC-RETRY-02:** `earlierLaunches` in `src/engine/launch-again.ts` follows only launches made again on the same choice, and only when `launchTry` is 2 or more. When a launch ended before it began and a later one was refused and moved to a fallback choice, the session that begins there lists none of them, on its Session card or in `kiln status --detail full`.
- **AC-RETRY-03, a step resumed or carried on from a hold:** when a step held by Pause now or by a message Kiln isn't sure was delivered is resumed or carried on and all its launches end before beginning, its page and its stop in `kiln status` say neither what Kiln found, nor that Kiln tried again, nor how many launches ended. The hold outlives the failed series, `settleEndedSession` in `src/engine/engine.ts` returns before the step is judged, and `restartFacts` in `src/engine/snapshot.ts` returns for a hold without `launchFacts`; `PausedHold.svelte` shows nothing of it. The step keeps its hold and its page.
- **AC-RETRY-04 (and so AC-RETRY-01 and AC-HOLD-01), a failure before the launch's own error handling:** a run is left with no end and no reason, the instruction stays held and nothing is launched again, when setup throws before the `try` that records failures. `saveLaunchEnd` in `src/engine/engine.ts` gives up on a saved run that has no `endedAt`. The places:
  - Codex: `new CodexWorkRpc(…)` in `execute`, `src/session/codex-session.ts`. Its constructor (`src/session/codex-work-rpc.ts`) calls `spawnDetached` rather than `spawnOwned`, so a spawn that throws at once, or returns without its pipes, escapes.
  - Cursor CLI: `mkdtempSync` and the `tmux.conf` write in `runCursorSession`, `src/session/cursor-session.ts`.
  - Every agent: the steps in `runProcessOnce`, `src/engine/engine.ts`, between the instruction's dispatch checkpoint and the `try` (making the workspace folder and, for Claude Code on macOS, `createGate`). Here no run is saved at all until Kiln is started again.
- **AC-HOLD-01:** an instruction whose launch failed Codex's check is settled without what Kiln found. `runCodexProcess` saves the `CODEX_PREFLIGHT` run without its `control`, so `settleUnstartedLaunch` in `src/engine/engine.ts` finds no reason to give.

## Phase dependencies
1 (the launch series, its saved ends and how an instruction is settled); 2 (the watch on a process that outlasts its launch)
