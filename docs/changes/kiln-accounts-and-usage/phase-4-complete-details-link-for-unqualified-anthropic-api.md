# Phase 4: Link Anthropic's usage settings in Details for an Anthropic API credential Kiln can't qualify

**Closed:** 2026-12-06

**Added by delivery audit:** 2026-12-06, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Accounts and Usage](kiln-accounts-and-usage-prd.md)
**Technical design:** [Kiln Accounts and Usage technical design](kiln-accounts-and-usage-technical-design.md) — relevant sections: "The Accounts Card" (Details and separate charges)
**Model tier:** mechanical

## Summary
Give the Details of a Claude Code account billed through the Anthropic API the link to Anthropic's usage settings even when Kiln can't identify the organization that pays, as it already does when it can.

## Acceptance criteria covered
AC-ACCT-05 (completes it; owned by phase 1)

## What the audit found missing
- **AC-ACCT-05:** Details of a Claude Code entry on an Anthropic API credential Kiln can't qualify (the billing reading's `provider` is "Anthropic API" but it has no `orgId`, so `providerTerms` in `src/billing/provider-terms.ts` returns `unavailable`, the card has no charge and is billed unknown, and the entry shows the unusable reason) has no link to the provider's usage settings. `billingCards` in `src/engine/billing-cards.ts` sets `settingsUrl` only from a separately billed charge, `billingHeading`'s metered branch in `src/billing/cards.ts` gives none (its Codex and Cursor branches do), and the fallback in `view/src/components/AccountEntry.svelte` (`settingsUrl`) covers only the subscription route. Anthropic's URL is already in `src/billing/provider-terms.ts` (`https://platform.claude.com/settings/limits`). Reached from every run page's Accounts card, in the entry's Details.

## Phase dependencies
1 (the Accounts card's entries and Details); 3 (Details' link for the qualified Anthropic API route)
