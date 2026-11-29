# Kiln Cursor CLI and Ordered Fallbacks — Assumptions

<!-- ⚠️ EDITING THIS FILE? LOAD THE RIGHT SKILL FIRST ⚠️
     Recording a stakeholder's answer to an assumption below, however it
     arrives (a reply, an email, a decision given in chat):
     `assumptions-document-feedback`.
     Any other edit (a new entry, a rewrite, the header):
     `assumptions-document-writing`, which owns this document's format.
     Most edits here are made by sessions doing something else, which is
     exactly how the format drifts.

     Superseded entry text comes OUT — version control holds it, and each entry
     records its ruling date as the handle. Do not layer history under a live
     entry, do not start a history file, and keep ONE Last Updated line.

     ⚠️ ASSUMPTION IDs ARE PERMANENT - DO NOT RENUMBER ⚠️
     Stakeholders reference these IDs in email feedback.
     Gaps in numbering (e.g., DATA-001, DATA-003) are expected
     when assumptions are validated and moved. NEVER close gaps. -->

**Last Updated**: 2026-11-28
**Status**: Proceeding with one provisional release-scope assumption. Two technical assumptions require provider qualification before implementation.

## Release scope

### BILLING-001. Which managed accounts must work in the first release?

**Assumption**: Release with the managed accounts for which Kiln can establish who pays, what the member’s seat includes and what could cost extra. Show other managed routes as unavailable and explain why. A customer may still use a different qualified route. The existing spending review applies across all three agents.

**If they choose otherwise**: Requiring a particular seat at launch makes proving coverage for that seat a release condition, even if other seats already work.

**Basis**: The spending decision in USAGE-001 covers every provider. The reviewed requirements and contracts identify several distinct seats but name none as indispensable for launch. An administrator’s account can show shared credit while the individual member’s agreement determines whether that credit applies.

**Researched**: 2026-11-28, provider terms, versioned CLI observations and stakeholder rulings in the validated table.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Require these managed seats or contracts for the first release: _______________

**Confidence**: 80% | **Impact**: 🔴 HIGH

## Technical Assumptions

### MODEL-001. Can Cursor enforce the selected configuration before each request?

**Assumption**: On a qualified CLI version, an isolated profile and admission check can bind the requested named model and every parameter to the effective configuration on launch and same-chat resume. Until that property is demonstrated, a choice that depends on it cannot start work.

**Evidence**: Two Opus 4.8 presets produced different saved contexts and badges while the pre-submit hook reported the same ID. Cursor identifies the post-turn context reading as the server-allocated window.

**Blocked by**: Both test requests were vetoed. Neither produced a server allocation, and there is no current-build paired result for the resumed conversation.

**Would settle it**: Before implementation, compare the guarded choice with the actual allocation after a 300K and a 1M turn and a fresh resumed turn for each. Doug’s [Cursor CLI authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#cursor-cli-authorization) covers all four turns. Check that a mismatched choice is refused before inference. If the native path fails, the same authorization covers an SDK test against that contract. Exact selection remains required by SETUP-001.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the observed behavior is: _______________

**Confidence**: 30% | **Impact**: 🔴 HIGH

### CONTROL-002. Can one owner account for a named child through hand-back?

**Assumption**: A supported interface can enforce one writer on the retained conversation, establish the effective model of each named child and observe its exit before ownership transfers. Until demonstrated, hold takeover and hand-back.

**Evidence**: Two native terminals reached pre-submit on the same chat. A named child returned its marker, but the tested path exposed only the parent’s Task events.

**Blocked by**: The observations do not establish exclusive admission across independent terminals or the child’s effective configuration and lifetime.

**Would settle it**: Before implementation, use the [Cursor CLI authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#cursor-cli-authorization) to challenge the retained chat with an ordinary second terminal during active delegated work. Require the competing submission to be refused, evidence of the child’s effective selection and exit, and a successful same-chat transfer to one new owner. If the interface cannot enforce these boundaries, qualify another interface or apply CONTROL-001 before claiming support.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the observed behavior is: _______________

**Confidence**: 25% | **Impact**: 🔴 HIGH

## Validated Assumptions

| ID | Decision | Validated | Where it applies |
|---|---|---|---|
| SETUP-001 | Require explicit named-model selection on every installation. Exclude automatic routing. | 2026-11-28 | AC-MODEL-01, AC-MODEL-02 and AC-MODEL-05 to AC-MODEL-08. AC-MODEL-03 is retired, split into AC-MODEL-05 and AC-MODEL-06; AC-MODEL-04 is retired, split into AC-MODEL-07 and AC-MODEL-08. Stakeholder: “We should never ever use auto mode.” |
| USAGE-001 | Use the selected model’s applicable allowance for routing. Review spending up front for Claude Code, Codex and Cursor CLI. When Kiln cannot enforce a subscription limit, a user can acknowledge the account-managed risk after seeing setup instructions. Known paid use requires separate permission. | 2026-11-28 | AC-USAGE-01, AC-SPEND-01 to AC-SPEND-04 and AC-RUN-07. Doug: “it should make sure that the user has checked off some sort of warning up front on that” and “This should be the case, really, with all three.” |
| CONTROL-001 | Full existing control coverage is a release requirement. A demonstrated Cursor limitation comes back for a product decision. | 2026-11-28 | AC-RUN-03 and AC-RUN-05 to AC-RUN-07. Stakeholder: “it has to have full support of all the existing functionality.” |
