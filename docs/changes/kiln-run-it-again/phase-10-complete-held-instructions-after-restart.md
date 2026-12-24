# Phase 10: Complete held instructions, Exit and Stop waiting

**Closed:** 2026-12-24
**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below, confirmed in the whole-PRD audit at `f8c527fa`.
**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Held Instructions" (Settling; What is held; Stop waiting and check the run), "Showing Working Only While It Is" (A Kiln that is started again)
**Model tier:** demanding — AC-HOLD-04 requires an instruction cut off by a restart to be settled by what the record proves and never carried out again by itself (repeated work; a second session in the same worktree damages the work there and running it again doesn't put right)

## Summary
A restarted Kiln settles every instruction its records can decide and can always open the run. Exit works beside a held instruction, and nothing starts by itself after a person stops waiting.

## Acceptance criteria covered
AC-HOLD-02 (completes it; owned by phase 3), AC-HOLD-03 (completes it; owned by phase 3), AC-HOLD-04 (completes it; owned by phase 2)

## What the audit found missing
All in `src/engine/engine.ts` unless a file is named.

- **AC-HOLD-03 and AC-HOLD-04, a finished run can't be opened:** `prepare` awaits `checkCompletedPlan`, which rejects while an instruction is held (`commands.blocked`) and after a failed check that followed Stop waiting (`reviewCheckFailedReason`). Nothing catches it (`underway` in `src/kiln-command.ts`), so every `kiln run` ends with an error before it serves a page, and neither the card nor `stop-waiting` can be reached. `auto-merge-when-done.integration.test.ts` presses Stop waiting before it reopens the run, so it doesn't see this.
- **AC-HOLD-04, instructions whose saved record already shows they weren't applied stay held:** `reconcileControl` has no rule for them. Merge (`openMergeActivity`), Start the build (`startRequirementsBuild`), Continue (`leaveRequirementsReview`), Pause after the current step and its cancel, Pause now or take over with no hold saved, feedback with no message saved, exit and its cancel. Judge finding a repository's folder (`locateAtStop`), settings and model choices by the same rule: settle one only when the record proves the outcome. One cut off mid-write stays held, as the design says.
- **AC-HOLD-04, an instruction marked applied that wasn't:** `save` marks the active pause, cancel pause, settings or continue instruction as applied on any write, including another phase's while `applyInLane` waits, and one made by `judgeReviewAgain`. After a kill, `reconcileControl` settles it as completed. This has to be right before a missing mark can prove anything in the gap above.
- **AC-HOLD-04, carry-on with a reviewed message:** `reconcileControl` leaves out a carry-on that has `reviewed_receipt_ids`, in both the branch that would settle it and the later one for handed-back messages, so it stays held.
- **AC-HOLD-04, launches an earlier Kiln saved:** `carrySeriesOn` carries on only Claude Code's new sessions from a record without the newer launch facts. New Codex, Cursor CLI and Antigravity CLI sessions lose the tries they have left ("At startup" in the design).
- **AC-HOLD-02, Exit after the current step, phases in parallel:** with an instruction held and another phase waiting at a usage limit, or its next launch held back by the exit, the scheduling pass never runs, `heldAtBoundary` is never set and `phaseWorking` stays true. `exitIfDone` never exits, and the home screen's exit waits with it (`going_on` in `src/control/run-line.ts`). After that, a plain `kiln exit` is refused.
- **AC-HOLD-03, sessions that start by themselves after Stop waiting,** without **Resume Kiln**:
  - A step held for billing because an account couldn't be read: the review is dropped, and `recheckHeldReading` launches the step once the account reads.
  - A phase waiting only for its account's limit to reset: `reviewedActivities` leaves it out, and `watchLimitResets` or `modelsChanged` launches it.
  - A phase that has its place but was never launched: `reviewedActivities` leaves it out, and `readRunAgain` launches it when it sets the run going again.

  Step 3 of "Stop waiting and check the run" in the design clears the review for the first and needs correcting.

## Phase dependencies
3 (the held-instruction card, Exit and Stop waiting); 6 (settling at a restart, and the review after Stop waiting); 8 (the launch series and the `drive` paths it changes)
