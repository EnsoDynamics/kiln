# Phase 2: Model defaults as the one place to choose and save, with the accounts in view

**Closed:** 2026-12-06

**Parent PRD:** [Kiln Accounts and Usage](kiln-accounts-and-usage-prd.md)
**Technical design:** [Kiln Accounts and Usage technical design](kiln-accounts-and-usage-technical-design.md) — relevant sections: "Model Defaults" (all of it), "Thresholds" (On the page), "Naming", "Interfaces" (HTTP `GET` and `POST /api/model-defaults` and `POST /api/control/v1/model-defaults`; Command line `mode` and the `--prd` saves), "Integration Points", and the Design Decisions rows on saves, views, a PRD returning to the defaults, the audits' choice in the record and the mode's command option
**Model tier:** demanding — AC-VIEW-07 decides when a PRD's own settings are removed, by which settings count under each way of picking models and each fallback setting (rules that interact; a wrong match deletes the PRD's own settings, and saving again doesn't bring them back)

## Summary
Model defaults gets a switch for whether it shows and saves the settings for every PRD or for this PRD only, saves each change as it is made with no Save button, returns a PRD to the defaults when a change makes its settings match them, shows every account above the table and each agent's usage in the picker, and offers one threshold for each installed agent. A run's pages show how models are picked as a short summary with a link to Model defaults in place of a switch, list the audits' rows before Start, and Kiln and its guide call the first choice Model for each kind of work.

## Acceptance criteria covered
AC-VIEW-01, AC-VIEW-05, AC-VIEW-06, AC-VIEW-02, AC-VIEW-08, AC-VIEW-07, AC-VIEW-03, AC-VIEW-04, AC-DEFAULTS-01, AC-DEFAULTS-02, AC-DEFAULTS-03, AC-DEFAULTS-04, AC-DEFAULTS-05, AC-THRESH-01, AC-THRESH-05, AC-MODELS-01, AC-MODELS-02, AC-MODELS-03, AC-NAME-01, AC-GUIDE-01

## Out of scope for this phase
Nothing later; this is the last planned phase. The account readings, the Accounts card on a run's pages, per-agent thresholds in launches and messages, and `kiln account` and the threshold commands are Phase 1's.

## Phase dependencies
1 (the snapshot's `accounts` entries and the Accounts card component; the page-safe module holding the counted-limits rule; schema 5 settings with `fallback.thresholds` and a save of one agent's threshold)

## Phase-specific notes
- The design's Open Question 3, whether the picker draws the threshold mark while the fallback setting is Never or Always, falls in this phase.

## Carried forward from Phase 1
- Messages shown on Model defaults or by the model-defaults commands still name the "Refresh models" link, which Model defaults keeps until this phase. When this phase removes that link, they switch to "Refresh in the Accounts card" (technical design, Refresh, last sentence): `listRefusal` and the `newestOfFamily` wrapper in `src/models/model-defaults-edit.ts`, which passes "Refresh models" to `newestOfFamily` in `src/models/resolver.ts`, and the fallback message in `view/src/components/ModelEditor.svelte`, which already says only "press Refresh". The browser test `src/server/model-defaults-save-browser.integration.test.ts` that expects "Refresh models or choose a replacement." changes with them.
- While every agent's threshold isn't the same, the page's single threshold field shows an interim note saying a value saved there sets every agent's (`differentThresholdsLine` in `view/src/lib/accounts.ts`, drawn in `view/src/screens/ModelDefaults.svelte`, with a case in `src/server/model-defaults-fallback-browser.integration.test.ts`). It goes when the one percentage for each agent replaces the single field (AC-THRESH-01).
- What Phase 1 built for this phase to reuse: the Accounts card (`view/src/components/AccountsCard.svelte`, `AccountEntry.svelte`, wording in `view/src/lib/accounts.ts`), drawn from the snapshot's `accounts` (`src/engine/accounts-view.ts`, built in `src/engine/accounts.ts`); the page-safe counted-limits module `src/models/counted-limits.ts` (`countedFor`, `recordedLimit`, `cursorPoolOf`); and `fallback.thresholds` with a save of one agent's (`SettingsChange.fallback.thresholds`). Entries carry two fields beyond the technical design's Snapshot list: `billingLine` (the line on how the account is billed) and `usageProblem` (why a limit reads Unknown); on Model defaults the billing line is not drawn (AC-DEFAULTS-01) and `usageProblem` is.
