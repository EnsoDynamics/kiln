<!-- Before editing, load the assumptions-document-writing skill. For stakeholder
feedback, also load assumptions-document-feedback. Keep one Last Updated line;
remove superseded wording rather than layering history. IDs are permanent. -->
# Kiln billing safeguards — business assumptions

**Last Updated:** 2026-11-29

**Status:** Both business decisions are validated. Their implementation is owned by [AC-SPEND-01 through AC-SPEND-04](../kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md#subscription-use-and-the-up-front-api-billing-warning).

## Validated Assumptions

| ID | Decision | Validated | Where it applies |
| --- | --- | --- | --- |
| BILLING-001 | Warn before the first use of separately billed API or cloud access. Acceptance covers the disclosed route for the execution, including restart, with no later withdrawal. | 2026-11-29 | AC-SPEND-02 and AC-SPEND-03. Doug: “There's no need for there to be any way for you to revoke that or withdraw that permission later.” [Ruling](../../../source-material/kiln-cursor-cli-and-ordered-fallbacks/received/2026-11-29-kiln-subscription-switching-and-api-warning.txt) |
| BILLING-002 | Continue under the supplied subscription after an intentional account switch or when optional billing details are unavailable. Surface actual sign-in, quota or access errors. | 2026-11-29 | AC-SPEND-01 and AC-SPEND-04. Doug: “I don't want it to stop just because I switch the account.” [Ruling](../../../source-material/kiln-cursor-cli-and-ordered-fallbacks/received/2026-11-29-kiln-subscription-switching-and-api-warning.txt) |
