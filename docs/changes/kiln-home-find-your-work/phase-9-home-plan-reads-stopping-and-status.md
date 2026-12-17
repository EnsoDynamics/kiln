# Phase 9: Complete Home's plan reads, repeated stops and status

**Closed:** 2026-12-17

**Added by delivery audit:** 2026-12-16, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md)
**Technical design:** [Kiln Home Find Your Work technical design](kiln-home-find-your-work-technical-design.md) — relevant sections "The List Page", "Where Kiln Is Running", "Ctrl+C" and "Interfaces"
**Phase plan:** [Execution order](kiln-home-find-your-work-phase-plan.md)
**Model tier:** standard

## Summary

Make Home notice a requirements plan read that another Kiln starts, keep its plan notices while it waits to exit, let a repeated Ctrl+C or stop signal cut a slow stop short again, and list every running home screen from any shell.

## Acceptance criteria covered

AC-READING-01 (completes it; owned by phase 1), AC-READING-02 (completes it; owned by phase 1), AC-READING-03 (completes it; owned by phase 1), AC-WHERE-02 (completes it; owned by phase 2), AC-WHERE-03 (completes it; owned by phase 2), AC-STOP-02 (completes it; owned by phase 2), AC-GUIDE-01 (completes it; owned by phase 2)

## What the audit found missing

- **AC-READING-01** On `/home`, no progress line shows while another Kiln reads the requirements plan once this Home's own read has settled, for example after **Read again** on a run's page. `recheckPlans` in `src/home/home.ts` looks again only at held results, or at failures when the settings change. `lookup` in `src/home/home-plan.ts` returns the saved answer before it checks for a live read. Home also keeps saying the plan couldn't be read after the other read succeeds. While Home waits to exit after the current step, only a read already seen as busy is looked at again, so one that starts during the wait is missed too.
- **AC-READING-02** The same gap keeps the progress line from showing again. It can also stay for good: when the write that ends a plan read fails, the release in `takePlanLock` in `src/requirements/plan.ts` leaves `reading` naming this Home, which is still alive, so `lookup` reports the plan as being read until Home restarts. A failed write just after the lock is taken leaves the lock file behind, with the same result.
- **AC-READING-03** When the person chooses **Exit after the current step** while `recheckPlans` is retrying a read that was waiting for billing or couldn't launch, `readPlan` in `src/home/home-plan.ts` returns a held result without the reason (both `launchHeld()` exits). `keep` in `src/home/home.ts` stores it over the earlier one, and the list page's notice disappears although nothing changed.
- **AC-WHERE-02** In `runHome` in `src/home/home.ts`, `checkFingerprint` does nothing until the first fingerprint of every repository has been read. One slow repository at start-up leaves the terminal title's count out of date when a run Home started begins or stops working.
- **AC-WHERE-03** `kiln status` has two gaps:
  - `homeScreens` in `src/home/home-screens.ts` treats a home screen as not running when `/bin/ps` can't be run, as in a sandboxed macOS shell. `liveInstance` gives nothing, or its error is dropped. The home screen is left out with no error, and the inventory says it is complete. Reproduced. A run in the same shell is still listed, because `controller` in `src/control/client.ts` asks it first.
  - Its list of runs a Ctrl+C would interrupt is out of date during start-up, for the reason under AC-WHERE-02.
- **AC-STOP-02** `stop` in `runHome` in `src/home/home.ts` ignores every signal after the first (`if (stopping) return;`). Before this PRD each further Ctrl+C, stop signal or terminal close was passed to the runs, where a second one ends the wait of up to 30 seconds for a session that doesn't stop (`StopControl` in `src/kiln-command.ts`). The runs are in their own process groups, so nothing else reaches them. This affects a confirmed Ctrl+C, a stop signal, a closed terminal and an interrupt with output that isn't a terminal.
- **AC-GUIDE-01** Two sentences don't match what is built:
  - `CHANGELOG.md`, Unreleased, Highlights: recently changed lines have "any button the original line offers". A row has only the line's main button. `src/readme-requirements.test.ts` asserts the current words.
  - `docs/kiln-command-line-and-bot-control.md`, the `kiln status` paragraph: says the lead gives each home screen's `pid` and each run's `since`. `homeScreensLead` prints neither for a home screen that answers; the text after the lead does.

## Phase dependencies

3 and 6 (Home's plan reads and notices), 5 (both status formats), 7 (the stop path, the title and the interruption counts) and 8 (the commit cache that lets checks settle in a large folder).
