# Phase 9: The session page, the home and terminal lines, phones and the kept parts are complete

**Closed:** 2026-12-23
**Added by delivery audit:** 2026-12-23, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "The Header Line", "Layout and Phone Width", "What Today's Pages Hold", "What the Agent Said and Is Doing", "The Session Page", "The Card" and "What GitHub Says" (the merge), "Command Line", "Verification"
**Model tier:** standard

## Summary
A run reads the same in its header, on the home screen and in the terminal. A finished session's page has its steps and commits, the pages hold together on a phone, and every part kept from the old pages stands where the PRD puts it, under the names the new pages use.

## Acceptance criteria covered
AC-JOURNEY-04 (completes it; owned by phase 1), AC-NOW-01 (completes it; owned by phase 3), AC-NOW-03 (completes it; owned by phase 3), AC-SESSION-01 (completes it; owned by phase 3), AC-MERGE-01 (completes it; owned by phase 6), AC-SAME-03 (completes it; owned by phase 1), AC-KEEP-01 (completes it; owned by phase 6), AC-CLI-01 (completes it; owned by phase 6), AC-GUIDE-01 (completes it; owned by phase 6)

## What the audit found missing

- **AC-JOURNEY-04 and AC-MERGE-01:** `completeWords` in `src/engine/run-words.ts` lets the words about new phases take the place of **Needs you** while a pull request still waits or was closed without merging, as when GitHub couldn't be read at the end of the run, or one repository's pull request has merged and another's hasn't (`merge-with-agent-screens.test.ts` expects today's words). Once every pull request is merged, "Merged, or New phases found" stands.
- **AC-JOURNEY-04:** the run's line, found by searching for the callers of `runWords`, `headerLine` and `runLine`:
  - The header says "Not started" while Kiln sets up a run that starts with the requirements: `runWords` and `runState` read only `documents.starting`, not `requirements.starting`.
  - The header says "Waiting for usage" while a preflight runs beside phases that wait (`runWords`). Built in Phase 7 (`preflightWords`), with the other states of a preflight beside phases.
  - The home screen says "Paused" for an interrupted run and names a paused stage by its title, not its number (`facts` in `src/home/scan.ts`, `runLine` in `src/control/run-line.ts`, and `src/home/why.ts`). It has no state for an interrupted push of new phases' plan or a stopped preparation.
  - The terminal's summary prints a stage's key as a phase, and says what is next or "complete" at a review or a waiting pull request (`phaseName`, `standsAlone` and `formatDecisionLine` in `src/underway-output.ts`). The text of `kiln status` doesn't say **Needs you** there either (`statusLead` in `src/control/client.ts`, `requirementsStatus` in `src/control/waiver-facts.ts`); its codes stay.
  - Done when no caller that search returns names a state otherwise than the header does, apart from the home screen's two exceptions.
- **AC-NOW-01:** on Antigravity CLI, a phase in a folder of its own has no "Merge back" step: `src/session/antigravity-session.ts` builds its `SessionOutputReader` without `mergesBack`, which Claude Code and Codex pass.
- **AC-NOW-03:** the run page keeps the scroll position of the page before it, when Start or a review's end turns the start page into the run page (`App.svelte`) and when **Back to the run** leaves a session page (`view/src/lib/router.svelte.ts`), so it can open with the bar above the screen.
- **AC-SESSION-01:**
  - A finished phase's page has no steps, and a finished phase or audit has only a count of commits, of the PRD's own repository alone (`SessionBody.svelte`; `phaseViews` in `src/engine/snapshot.ts`).
  - Commits say "None yet." for a finished stage (`stageSession`, same file), interrupted work, the merge and the push of the plan.
  - Codex actions other than commands show twice, once as raw JSON (`linesOf` in `src/session/codex-output.ts`).
  - A phase an earlier run of Kiln's finished reads **Done** but its row opens nothing (`phaseRowView` in `src/engine/run-view.ts`).
- **AC-SAME-03:** found by searching `view/src` for `ellipsis|line-clamp|nowrap|overflow|Shortened` and `src` for `slice(0,` and `…`. Measure at 390 pixels in a browser first; the widths here were worked out from the styles. Done when no site the search returns fails.
  - Wider than the page: the two ways back on Model defaults with a long PRD name (`BackButton.svelte`; `.foot-back` in `ModelDefaults.svelte`); a long model name in the strip on the session page (`WorkStrip.svelte`); a raw tool name among the last actions, which also runs over its target (`.act .v` in `ProgressCard.svelte`, and the verb column of `SessionActionRow.svelte`); the note about a phase that needs the person, opened beside a short title (`NeedsYouThere.svelte`); the list of repositories (`DetailsList.svelte`); a long worktree or workspace folder name (`.end` in `BranchSettings.svelte`).
  - Cut with no way to open it: a command in the pausing and paused lines (`capLabel` in `src/live/operation-label.ts` and the cut in `src/engine/pause-now-state.ts`, drawn by `PauseBand.svelte` and `PausedHold.svelte`); the person's feedback in a stop's list (the "Feedback worked in" fact in `src/engine/engine.ts`); GitHub's answer in a failed check (`src/engine/checks.ts`).
  - Not shown on a phone: a notice's details (`.meta` in `PageNotice.svelte`).
- **AC-KEEP-01:**
  - On the Folder missing page every pick in the models table is refused: `FOLDER_MISSING_ROUTES` in `src/server/local-server.ts` leaves out `/api/model-defaults`. The page's line that nothing changes until Start then has to except the models (`FolderSetupPanel.svelte`).
  - A split phase's row shows neither its file nor its repositories (`PlanRow.svelte` asks for the kind `phase`).
  - The request to allow early merges stands under all the cards at any stop, for every repository (`RunCards.svelte`, `DevelopmentDelivery.svelte`), not on the card of the work that asks, with only what it asks for.
  - A phase's card at once with others leaves out messages that weren't sent (`phaseSnapshot` in `view/src/lib/phases-in-progress.ts`).
  - A paused card doesn't say where the work is, where its model choice came from, which actions were refused or which messages weren't sent (`PausedHold.svelte`, `AlreadyComplete.svelte`).
  - Once a merged run finds new phases, the merge's card no longer says that the worktree stays until the person removes it (`leftOver` in `src/engine/merge-card.ts`).
  - Words that name a control or place that is gone. Search `src` and `view/src` for `press Start|Press Start|Start doesn|Start still` and for `above`, `requirements plan` and `phase plan` in text a person reads. Failing: `CatchUpOffer.svelte`; `PlanReading.svelte` (two); `src/engine/engine.ts` (`start`'s refusals, `cancelPause`'s refusal, both messages of the branch setup, and "Check the base branch above"); `src/engine/existing-branch-setup.ts` as those callers fill it; `src/underway-output.ts`; `src/terminal-output.ts`; `src/kiln-command.ts`; "The settings above changed" in `src/engine/start-from.ts`; and the places `choiceOrigin` and `PLAN_ROW` name in `src/engine/activity-models.ts`. The Folder missing page keeps its **Start**. Done when no site the search returns fails.
- **AC-CLI-01:** `kiln resume --all` can resume a phase paused on its own and leave the ones the run's pause stopped (`resumeAllOffer` in `src/engine/engine.ts`, called from `resumeEveryPhase` in `src/control/server.ts`). After a restart with a single piece of work waiting for usage, `kiln status` gives no command (`pausedAnswer` in `src/control/terminal-facts.ts`). Its text leaves out a pull request closed without merging and whether each has merged (`githubText`, same file), and says only that it is merging while a merge session exists (`afterDeliveryText` in `src/control/delivered-facts.ts`).
- **AC-GUIDE-01:** the README and `docs/kiln-command-line-and-bot-control.md` call the **Final pull request** row "Pull request" (`src/readme-requirements.test.ts` expects it). The README names **Use API billing for this PRD**, where the page says **Allow separate charges for this run**, and says that choice can be cleared, which it can't: it lasts for the run.

## Carried forward from Phase 7
Seen on the rendered pages while Phase 7 was reviewed:

- **AC-SESSION-01:**
  - **Waiting for usage** among the session's facts gives all the time the work didn't run (`SessionBody.svelte`, from `timingAt(…).waiting`), so a phase that waited an hour for the person's answer reads as an hour's usage wait.
  - The heading puts the circle above a short title and beside a long one, because `.words` can grow and wrap (`.name` in `SessionBody.svelte`). Mockups 6.3 and 6.4 have it beside the title.
  - A preflight's session page is headed "Preflight check", where the plan and the run page call it "Preflight".
- **AC-JOURNEY-04:** before the plan of the requirements is read, the next stop passes over the early stakeholder review once the PRD is refined, also while that review is still being prepared (`nextStop` in `src/engine/run-view.ts`).

## Phase dependencies
1 (the header, the bar and the plan's rows); 3 (the cards and the session page); 6 (the merge's card, the commands and the guides); 7 (what a run is doing after a restart beside a stop, which the home screen and the terminal repeat, and the paused card)
