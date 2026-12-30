# Phase 1: Launch a session again when it never got its work

**Closed:** 2026-12-22

**Parent PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md)
**Technical design:** [Kiln Run It Again technical design](kiln-run-it-again-technical-design.md) — relevant sections: "Architecture" (items 1 and 3), "Design Decisions" (what permits a retry, what a retry reuses, where the count lives, spacing, a start-identity read that fails, a caller's instruction across Kiln's tries, a launch whose delivery is unknown), "Launching Again" (all of it), "One predicate" (the mask on a step that is starting), "Settling" (all but "At startup"), "Snapshot" (`launchFailure.launches`, `earlierLaunches`), "Command line" (`earlier_launches`), "Data Models" (Session run, Pending launch, the journal's dispatch checkpoints), "Delivery"
**Model tier:** demanding — AC-RETRY-01 requires Kiln to launch a session again only when its prompt never reached the agent and the earlier process is gone (repeated work; a prompt handed over twice runs a merge twice or puts two sessions in one worktree, which damages the work there and running it again doesn't put right)

## Summary
When a session's process fails to start, or ends before the session has its prompt, Kiln starts it again by itself, up to three launches in all, and the person sees an ordinary start. Every such launch is saved as ended with what Kiln found, the session's details list them, the instruction that started the launch is settled, and when the third launch also ends this way the step stops at Needs you saying what Kiln found and that it tried again by itself.

## Acceptance criteria covered
AC-RETRY-01, AC-RETRY-02, AC-RETRY-03, AC-RETRY-04, AC-HOLD-01

## Out of scope for this phase
Noticing an end that the session's own runner didn't see, and everything a restarted Kiln does (Phase 2); the held-instruction card, Exit against a held instruction, and Stop waiting (Phase 3); the stopped audit's page and running an audit again (Phase 4).

## Phase dependencies
None.

## Phase-specific notes
- Moves the records to schema 36, renumbered 37 when this change merged after Kiln Follow Your Run UI. Phases 2 to 4 add their fields within the same schema, since nothing is released between phases.
- An audit whose three launches all ended before they began lands on today's stopped-audit page, with **What Kiln found** and the line saying Kiln tried again, as any other step's page gets them. Phase 4 lays that page out as AC-PAGE-01 says.
- AC-HOLD-01 is proved here for an end the session's runner sees. Phase 2 proves it for an end only the process watch or a restart finds.
- A crash in the middle of a series is still reconciled by today's startup rules after this phase. Counting the settled launch and carrying the series on after a restart is Phase 2's.
- The session's details row is mockup state 7.
- Of the Delivery section's real-agent spend, the short sessions on each of the four agents (AC-RETRY-01, AC-RETRY-04) fall here, and so does the fake-agent harness's failure injection, which later phases reuse.
- "Changes to Earlier Designs": the pointers for a launch that is launched again (Kiln v1 §Starting a phase's session, Requirements Stages §How a stage ends, Build Preflight, Completion Audits §Provider Sessions and Development Delivery, After Delivery's merge and push launch, Cursor CLI and Ordered Fallbacks) and Run Restart's (`launchFailure` for every step; carry-on and start-again receipts settle by "Settling").

## Pending human actions
- Someone signed in to Cursor CLI on an individual Pro, Pro+ or Ultra plan runs `npm run build && node scripts/proof-run/launch-again-provider-proof.mjs cursor`. Kiln runs on no other plan and holds the launch on any other, so no Cursor session has run this proof yet.
