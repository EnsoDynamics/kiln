# Phase 6: Complete the billing cards and the Audits row's choices

**Closed:** 2026-12-04

**Added by delivery audit:** 2026-12-03, after every planned phase closed. It builds what phase 4 left out of the criteria below.
**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "Billing Cards"; "Design Decisions" (what an account's card says about a route Kiln can't use); "Interfaces" (`billingCards[]`, `model.choices[]`)
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** standard

## Summary
A card warns about separate charges, with its tick, only when an activity would use that route or a billing hold names it. The Cursor CLI account card always shows its usage, as Unknown with the reason when Kiln couldn't read it, and gives a reason about the whole account on the card instead of treating it as a reason about one model. A row states a model's reason once. Before Start, the Audits row lists the delivery and test audits' choices in order, each with whether it will be used, is an alternative or will be skipped, and why.

## Acceptance criteria covered
AC-BILL-03 (completes it; owned by phase 4), AC-BILL-04 (completes it; owned by phase 4), AC-BILL-05 (completes it; owned by phase 4), AC-BILL-06 (completes it; owned by phase 4)

## What the audit found missing
- **AC-BILL-03:** a run whose every activity is on a subscription still shows a separate-charges warning and tick when Kiln holds a reading of a route billed separately that nothing would use (an agent no unfinished activity names keeps its own reading's card, and a skipped choice's reading still feeds a card): `src/engine/billing-cards.ts` `billingCards` sets `separate` whenever a charge is `billedSeparately`, even with `usedBy` empty and no hold naming the agent (its comment, "its card keeps the warning and the tick, without the hold", records the choice; no document does).
- **AC-BILL-04:** a Cursor card with no reading that has a charge (Kiln can't use the account, or every Cursor choice is a model whose payer it can't confirm) shows no usage line at all: `src/engine/billing-cards.ts` `billingCards` calls `cursorUsage(group.charged)`, which returns nothing for an empty list, instead of the one "Usage · Unknown" line with `USAGE_UNREAD`.
- **AC-BILL-05:** before Start, the Audits row lists no choices. Its only row is `view/src/components/ModelsBlock.svelte`'s Audits line, fed by `src/engine/snapshot.ts` `auditsChoice`, which copies the choice and fallbacks but not `model.choices`; `AuditsChoiceView` has no `choices` field.
- **AC-BILL-06:** a reason about the whole Cursor account is marked as one about the model, so no card states it. `src/billing/cursor.ts` `inspectCursor` falls through to "Cursor has not established every payer for …" with `"model"` when the plan isn't Pro, the CLI version is missing, an agent host is set, or `CURSOR_API_KEY` or `CURSOR_API_ENDPOINT` is set; those causes need a reason about the account, and only a model outside the qualified list keeps the model reason.
- **AC-BILL-06:** a reason about one model on an audit's choice shows on no row before Start, for the same cause as AC-BILL-05 (`auditsChoice` drops `model.choices`, so the Audits row can't show the skipped choice and its reason).
- **AC-BILL-06:** while the fallback is used for everything, a row that hasn't started states a skipped choice's model reason twice: once in its list of choices and again in `view/src/components/RowModel.svelte`'s "First choice: … Forecast as of …" note, which prints `model.fallback.skipped` even when `choicesShown(model)`, or in `model.problem`, which `src/engine/engine.ts` `activityModel` sets from the forecast's `problem` (`src/models/ordered-route.ts` `chooseRoute`, which joins the same skipped reasons).

## Phase dependencies
4 (the billing cards and each row's choices).
