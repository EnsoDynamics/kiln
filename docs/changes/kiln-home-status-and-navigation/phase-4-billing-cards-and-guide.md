# Phase 4: Billing in each account's card, and the public guide

**Closed:** 2026-12-03

**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "Billing Cards"; "Design Decisions" (where the billing cards are put together, what an account's card says about a route Kiln can't use); "Interfaces" (`billingCards[]`, `model.choices[]` and `settings.models.spendingHold` in the snapshot; `billing_cards` and `choices` in status); "Integration Points" (the README); "Delivery" (Before the build); "Changes to Earlier Designs"
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** demanding — AC-BILL-01 and AC-BILL-02 require the rules for what may start to hold unchanged while the separate-charge warning and its acceptance move to the card of the account that pays, across each activity's used, alternative and skipped choices (rules that interact; money)

## Summary
A run's pages lose the card headed "Spending for this execution". The warning before separate charges, and its acceptance, show in the card of the account that would be charged; Cursor CLI gets an account card like Claude Code's and Codex's; and each activity's row in the plan shows its choices in order. The README describes the home screen, opening a run in the same tab, Set aside and Exit Kiln as built.

## Acceptance criteria covered
AC-BILL-01, AC-BILL-02, AC-BILL-03, AC-BILL-04, AC-BILL-05, AC-BILL-06, AC-GUIDE-01

## Out of scope for this phase
Nothing later: this is the last planned phase.

## Phase dependencies
1 (the groups and Set aside the README describes, and the status answer this phase adds `billing_cards` to); 2 (the same tab and All work the README describes); 3 (Exit Kiln from the header, which the README describes).

## Phase-specific notes
- Delivery's "Before the build" item on the test audit of Kiln Cursor CLI and Ordered Fallbacks applies to this phase alone: it holds tests on the spending card's wording, which this phase changes.
- Real proof from Delivery owned here: the Cursor CLI account card against the real CLI's account and usage reads (AC-BILL-04).

## Carried forward from stakeholder feedback, 2026-12-03

- An account's card states no reason about one model Kiln can't use on it and names no activity for a route that won't be used; that reason shows on the row of each activity that chose the model: amended AC-BILL-06 (BILL-002).
- The README says Exit Kiln is in every page's header: AC-GUIDE-01, following amended AC-EXIT-01.
