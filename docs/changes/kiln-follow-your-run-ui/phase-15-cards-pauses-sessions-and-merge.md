# Phase 15: Cards, headings, pauses, session pages and the merge card match what Kiln does

**Closed:** 2026-12-24

**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "Layout and Phone Width", "One Card", "What the Agent Said and Is Doing", "Messages", "Pausing", "Resume Them All", "The Session Page", "The Card" (under "The Merge")
**Model tier:** standard

## Summary
The cards and the line over them say what is running, what starts next and what is held. A pause can be chosen, seen and taken back in every state. Each session page opens with what its session said, and the merge button names the agent that will merge.

## Acceptance criteria covered
AC-NOW-01 (completes it; owned by phase 3), AC-NOW-02 (completes it; owned by phase 3), AC-NOW-03 (completes it; owned by phase 3), AC-PARALLEL-02 (completes it; owned by phase 3), AC-PAUSE-01 (completes it; owned by phase 3), AC-PAUSE-02 (completes it; owned by phase 3), AC-PAUSE-03 (completes it; owned by phase 3), AC-MESSAGE-01 (completes it; owned by phase 3), AC-SESSION-01 (completes it; owned by phase 3), AC-SESSION-02 (completes it; owned by phase 3), AC-MERGE-01 (completes it; owned by phase 6), AC-SAME-03 (completes it; owned by phase 1)

## What the audit found missing

Unless another file is named, the code is in `src/engine/work-cards.ts`.

- **AC-NOW-01:** Claude Code's own notice that a limit is used up, an `assistant` event of model `<synthetic>`, shows as "Claude said" in place of the agent's last message (`linesOf` in `src/session/session-output.ts`; `agentResult` in `src/engine/stopped-phase.ts` takes it as the final message too). `isModelResponse` in `src/session/run-verdict.ts` already tells it apart. A sample in `view-in-browser.integration.test.ts` expects today's text.
- **AC-NOW-02:** once a finished run is working again, its card has no Pause, because `pauseWords` treats a run with `completedAt` as delivered. Found by searching `src/engine` for `delivered(`: in `work-cards.ts` also the heading and the next card, and in `run-view.ts` the places that ask it for the next stop, the merge row and the bar. Done when no site the search returns takes a run that is working again for a delivered one.
- **AC-NOW-03, two phases at once:** at 1,280 by 900 the end of the last message falls below the window in ordinary states. Measured with full messages, against 900: titles of two lines 909, of three 933; two Codex phases 911 to 915, because "observed" wraps the steps (1,126 against 1,120 at 1,050 wide); Gemini 4 Neon at medium effort 935, because the strip wraps; the "added to the plan" notice 944 (`ProgressCard.svelte`, `StepsRow.svelte`, `WorkStrip.svelte`, and the notices in `App.svelte`). The update notice is out of scope.
- **AC-PARALLEL-02** (`workHeading`):
  - With nothing in progress and the home screen's exit holding the run, it says the next work starts next.
  - While a preflight runs beside a stopped phase, it never mentions the preflight and names the wrong wait, as in "Phase 3 waits for phase 1" (`headerAddition` in `src/engine/snapshot.ts`).
- **AC-PAUSE-01:**
  - While Kiln still prepares one phase in the PRD's own folder, the later choice says it lets the phase finish, but Kiln pauses before the phase starts (`givesPlaceBack` in `src/engine/engine.ts` knows only phases in folders of their own). The words after the press are wrong the same way.
  - With one phase running beside a stop of the whole run, the later choice can't be pressed, and the reason shown is false (`controlView` and `pause` in `src/engine/engine.ts`). With two running it works.
- **AC-PAUSE-02** (`drive`, `decideNext`, `schedulePass`, `driveRequirements` and `controlsNow` in `src/engine/engine.ts`):
  - Kiln records the next step's stop before it looks at the pause, so the pause never takes hold: an item that holds the run before the final pull request, GitHub that can't be read there, an audit that can't be made ready, and a phase plan or feature branch that stops the whole run. Where that leaves nothing in progress, the pause and **Keep going instead** also leave the page. The band then calls the pull request a phase (`nameIn`).
  - After a finished stage Kiln first reads a changed method's plan. Until that ends the page doesn't show the pause.
  - With a preflight ahead of an interrupted phase, the band says "this phase" for the preflight.
  - At a stop for a step before the PRD, **Keep going instead** is offered and refused.
- **AC-PAUSE-03:** paused with nothing in progress, the next card gives the last finished row as what the person paused after, which can be a preflight or an earlier phase, and gives no reason when nothing has finished (`pausedAfter` in `view/src/lib/progress.ts`).
- **AC-MESSAGE-01:** with phases at once, or a preflight beside them, work that waits for usage or stopped without **Resume** has neither a message field nor a line saying it can't be messaged, on its card or its session page (`StopWays.svelte`, `UsageWait.svelte` and `InterruptedHold.svelte` don't draw `card.message`; `SessionPage.svelte` leaves the foot out when it shows the card).
- **AC-SESSION-01:**
  - The session page of work stopped over its plan, its repository or its agent is empty, with no commits, though its session ran (`needsYouView` in `src/engine/snapshot.ts`).
  - A stage that stopped before any session began offers **Read the session**, which leads nowhere (`cardOf`).
- **AC-SESSION-02:** under **Pause now**, a phase that runs alone isn't named as waiting for this one when it also depends on another phase in progress (`waitsFor`). The same goes for a phase with a dependency in progress while a pause after these phases is set.
- **AC-MERGE-01:**
  - Near a usage limit the merge starts on the fallback, but the button, its sentence and the strip name the first choice (`mergeCardOf` prefers the row's choice to `snapshot.mergeAgent`).
  - An automatic merge that the home screen's exit holds back reads as running (`mergeCard` in `src/engine/merge-card.ts`).
- **AC-SAME-03:**
  - A "waived at …" tag doesn't wrap and makes a phone page scroll sideways, to 402 to 478 pixels at 390 (`.tag` in `theme.css`; `ForYou.svelte`, `PersonItems.svelte`).
  - On a session page that shows the work's own card, a message over 8,000 characters ends there, and pressing it doesn't lead to the rest (`ProgressCard.svelte` drops the press while `reading`).

## Phase dependencies
1 (phone width); 3 (the cards, pauses and session pages); 6 (the merge card); 7 (pauses and restarts); 9 (the session page and phone width); 11 (pauses and session pages); 14 (which work has a card, and what holds a wait)
