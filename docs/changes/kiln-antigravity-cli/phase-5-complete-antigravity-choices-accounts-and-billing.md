# Phase 5: Complete Antigravity CLI choices, account entries and billing

**Closed:** 2026-12-18

**Added by delivery audit:** 2026-12-18, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md
**Technical design:** docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-technical-design.md — relevant sections: "Choosing a Model", "Account, Limits and Billing" (One reading; Limits; How the account pays; Not ready), "Commands and control API"
**Model tier:** demanding — AC-BILL-01 needs Gemini Enterprise told apart from a Google Cloud project on a Cloud sign-in, which the design leaves open (it reads the license tier only for a Google sign-in), and getting it wrong spends money on an account Kiln must refuse.

## Summary
Let a person save Antigravity CLI on the Model defaults page, start its editor at the right model, show its Accounts entry and sign-in sentence exactly as the criteria word them, and refuse a Gemini Enterprise account instead of treating it as a Cloud project.

## Acceptance criteria covered
AC-CHOOSE-01 (completes it; owned by phase 1), AC-CHOOSE-03 (completes it; owned by phase 1), AC-CHOOSE-04 (completes it; owned by phase 1), AC-LIMIT-01 (completes it; owned by phase 1), AC-READY-01 (completes it; owned by phase 1), AC-READY-02 (completes it; owned by phase 1), AC-BILL-01 (completes it; owned by phase 2)

## What the audit found missing
- **AC-CHOOSE-01:** `editorFamily` in `src/models/cursor-choice.ts` throws "Choose an installed agent." for `"antigravity"`, so on the browser Model defaults page (`view/src/screens/ModelDefaults.svelte`) Done on an Antigravity first choice, Fallback 1 or Fallback 2 (`done()`), picking Antigravity as One model for everything (`pickOne()`), and `choiceOf` / `shownValues()` / `setMode` / `setUse` / the trade in `done()` while a saved or traded choice is Antigravity all throw and save nothing, for every PRD and for this PRD.
- **AC-CHOOSE-03:** `checkModelChoice` in `src/models/model-defaults-edit.ts` runs `listRefusal` before the Antigravity branch's `checkFamilyChoice`, so while the model list is unreadable `kiln model`, the control action `model`, `POST /api/model` and the remembered form refuse an orchestrator-only family with the list's reason instead of the orchestrator refusal.
- **AC-CHOOSE-04:** `view/src/components/ModelEditor.svelte` falls back to `agent.options[0]` (carrying the previous effort) when Antigravity is shown without a pick: the empty cell `ModelDefaults.svelte` `open()` passes, and the row editor's default agent (`view/src/components/RowModel.svelte` `start()` defaults to `claude_code` even when that agent isn't installed, so the editor lands on `agents[0]`). Both should open Antigravity at `antigravityStart` (Gemini 3.1 Pro, high).
- **AC-LIMIT-01:** On Model defaults the plain entry leaves an unread Antigravity plan out instead of showing it as unknown (`identityLine` in `view/src/lib/accounts.ts` drops an undefined plan; `accountEntry` in `src/engine/accounts.ts` gives none).
- **AC-LIMIT-01:** `accountReadingOf` in `src/engine/account-readings.ts`, failed-attempt branch, builds Antigravity rows from the last good reading's limits (`antigravityRows(facts.limits, "unknown")`) and keeps their percentages, where a failed read must show Unknown with no meter (Accounts and Usage AC-READ-02).
- **AC-READY-01:** The one-line entry for a signed-out Antigravity CLI the run doesn't need reads "Not signed in. Not signed in. Run agy login…": `signInRemedy("antigravity")` in `src/engine/activity-models.ts` returns the whole `ANTIGRAVITY_NOT_SIGNED_IN` sentence, and both `noAccountLine` in `view/src/lib/accounts.ts` and `accountsText` in `src/control/accounts-text.ts` (`kiln account`) prefix "Not signed in. ".
- **AC-READY-01:** The row Change picker's Done (`RowModel.svelte`, `disabled={!connected || busy || !draft.value}`) stays pressable when the row's choice is already Antigravity and it is signed out.
- **AC-READY-01:** The One model for everything picker never shows the sign-in sentence for a signed-out Antigravity CLI, because `pickOne()` throws in `editorFamily` before the editor can hold an Antigravity pick with no model.
- **AC-READY-02:** `refreshAntigravity` in `src/agents/metadata.ts` adds no blocker when the `/config` read fails while the account still reads as personal, so a run starts without Kiln having checked Tool Permission.
- **AC-BILL-01:** `readAntigravity` in `src/agents/antigravity.ts` reads the plan tier only for a Google sign-in (`const plan = google ? await readPlan(...) : undefined`), so in `accountKindOf` (`src/agents/antigravity-models.ts`) the `cloud_project` rule's `!facts.tier` always holds on a Cloud sign-in, and a Gemini Enterprise account signed in through Cloud with a project set is asked about and used as a Cloud project instead of refused (assumption ACCT-001).

## Phase dependencies
1 (Model defaults with Antigravity, the account reading and the Accounts entry); 2 (the billing decision AC-BILL-01 completes)
