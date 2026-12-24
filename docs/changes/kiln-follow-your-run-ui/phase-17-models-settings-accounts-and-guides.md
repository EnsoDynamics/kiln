# Phase 17: Models, settings, defaults, accounts and the guides hold in the states still missed

**Closed:** 2026-12-24

**Added by delivery audit:** 2026-12-24, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md
**Technical design:** docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md — relevant sections: "Which Page", "Rows and When They Can Change", "Letting Kiln Merge", "What Is Saved and Who Follows It", "The Line at the Top of a Tab", "The Tab and Its Editor", "Rows That Are Over", "The Plan", "Accounts"
**Model tier:** standard

## Summary
Every pick of a model starts where it should and is saved or says why not. The Settings tab's words and questions fit the state of the run, saved defaults change only what they should, and the accounts and fallbacks shown belong to the work that really comes next. The guides describe the pages as they are.

## Acceptance criteria covered
AC-MODELS-02 (completes it; owned by phase 2), AC-MODELS-03 (completes it; owned by phase 2), AC-SETTINGS-01 (completes it; owned by phase 2), AC-SETTINGS-04 (completes it; owned by phase 2), AC-DEFAULTS-01 (completes it; owned by phase 2), AC-DEFAULTS-02 (completes it; owned by phase 2), AC-DEFAULTS-03 (completes it; owned by phase 2), AC-PLAN-02 (completes it; owned by phase 2), AC-ACCOUNTS-01 (completes it; owned by phase 3), AC-ACCOUNTS-02 (completes it; owned by phase 3), AC-SAME-01 (completes it; owned by phase 4), AC-GUIDE-01 (completes it; owned by phase 6)

## What the audit found missing

- **AC-MODELS-02:** while Fallback 1 is picked but still waits for its model, Fallback 2 is offered. The pick is refused and the reason isn't shown (`ModelsTable.svelte`).
- **AC-MODELS-03, a provider picked before its models are known never starts on one:** Claude Code or Codex while its list isn't read, in the table and on a plan row, and Antigravity CLI on a plan row once the person has signed in and refreshed. The `$effect` in `ModelsTable.svelte` completes only Antigravity CLI, and `RowModelEditor.svelte` has none. Pressing the provider again does nothing.
- **AC-SAME-01:**
  - With **A branch that exists** chosen, the base branch's label changes from "Merge into" to "Branch from, and merge into" once the run starts (`BranchSettings.svelte`). The snapshot no longer says then how the run started.
  - On a Models row that is over, the empty place for a fallback disappears; it stays in its place and can't be pressed (`ModelsTable.svelte`; the mockup draws it so). `models-tab-screens.test.ts` holds that it is gone.
- **AC-SETTINGS-01:**
  - After **Recheck the documents**, the review's row says "Working your feedback in" with no feedback sent (`requirementsStanding` in `src/engine/setting-moments.ts`, `src/engine/setting-rows.ts`).
  - With new phases offered, the help of the **Final pull request** row describes the finished run's held merge (`SettingsTab.svelte`, `pullRequestHelp`).
- **AC-SETTINGS-04** (`mergeBranches`, `followNamedRepositories` and `offeredRepositories` in `src/engine/engine.ts`): the question leaves out repositories the permission covers.
  - During the build, **Merge automatically** leaves out those the plan names that aren't set up yet, in the question and on its row. `requirements.integration.test.ts` asserts the ones set up by then for both questions; that stays right for **Allow early merges** alone.
  - A repository whose checkout Kiln can't use is in neither question, before Start or later (`resolvePlanRepositories` in `src/engine/plan-repositories.ts` gives it as a problem).
  - With new phases offered, a repository Kiln still has to ask about isn't named (`evaluateContinuationReadiness` in `src/engine/continuation-readiness.ts` skips it).
- **AC-DEFAULTS-01:** "Saved as your defaults." stays when it no longer holds: on both tabs once the pull request opens, and on the Settings tab when something differs again through `kiln settings`, another tab, or defaults saved from another PRD (`view/src/lib/tab-line.ts`, `SettingsTab.svelte`, `ModelsTab.svelte`).
- **AC-DEFAULTS-02:** on the Folder missing page, once **From the base branch** has been tried and the existing branch chosen again, **Go back to my defaults** changes the **Done** Preflight row. Any save in between drops the choices kept for it (`keepRowsOver` in `src/engine/models-tab.ts`).
- **AC-DEFAULTS-03:** a PRD doesn't follow the defaults again when a row being over leaves nothing different (`followAgain` in `src/engine/settings-tab.ts` and `src/engine/models-tab.ts`):
  - before the start, on both tabs;
  - during a run, for a row whose choices were already kept while its session was being launched (`holdLaunching`).
- **AC-PLAN-02 and AC-ACCOUNTS-02, the next work** (`headsUpsIn`, `unfinishedActivityKeys`, `rowsAhead` and `buildActivityKeys` in `src/engine/engine.ts`):
  - When the work before it was launched but never answered, the next phase's row doesn't show its fallback: one at a time, and behind a preflight or an audit. Two tests in `usage-fallback.integration.test.ts` hold today's result.
  - A stakeholder review that is made again isn't among the work ahead, so its row shows no fallback, a later row does, and its account doesn't say it is near its limit.
  - Paused between phases, or after a restart with no finished preflight, going on runs a preflight first. The Accounts card and the rows treat the next phase as first, which also completes AC-ACCOUNTS-01. `preflightAhead` knows.
  - On the Folder missing page with **From the base branch** chosen, the accounts follow the old run's next work.
- **AC-PLAN-02:** a choice made on the **Next stage** row is lost when the plan arrives before the start (`adoptPlan` in `src/engine/engine.ts`).
- **AC-ACCOUNTS-01** (`accountsContext` in `src/engine/engine.ts`):
  - With one phase at a time and a preflight ahead of it, only one of the two accounts is in full, though both are work in progress.
  - A phase plan that can't be read, recorded on the next work, counts as work in progress, so that work's account shows as in use.
- **AC-GUIDE-01:**
  - `README.md` line 363: the account's email stands "directly below" **Claude subscription**. It stands at the top of the entry.
  - `README.md` line 375: "ChatGPT account" and "Billing follows your ChatGPT account settings." The card says "ChatGPT plan."
  - `docs/kiln-command-line-and-bot-control.md` lines 161 and 162: the header shows "up to 2 at once". The button over the cards does.
  - The same guide, lines 122 and 151: audit limits and phases at once can still be changed once the pull request's session has started. They are refused then. `kiln settings` prints the same (`src/control/client.ts`, `src/control/loop-text.ts`).

## Phase dependencies
2 (models, settings and defaults); 3 (the accounts); 4 (the start and its branch); 6 (the guides); 8 (the plan's rows and the accounts); 13 (the same rows, questions and accounts); 14 (which work behind a preflight is in progress); 16 (the repositories shown while a run is set up, and a review to be made again)
