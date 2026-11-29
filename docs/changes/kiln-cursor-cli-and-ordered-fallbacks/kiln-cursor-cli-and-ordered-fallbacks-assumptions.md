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

**Last Updated**: 2026-11-29
**Status**: Proceeding with one provisional release-scope assumption.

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

## Validated Assumptions

| ID | Decision | Validated | Where it applies |
|---|---|---|---|
| SETUP-001 | Require explicit named-model selection on every installation. Exclude automatic routing. | 2026-11-28 | AC-MODEL-01, AC-MODEL-02 and AC-MODEL-05 to AC-MODEL-08. AC-MODEL-03 is retired, split into AC-MODEL-05 and AC-MODEL-06; AC-MODEL-04 is retired, split into AC-MODEL-07 and AC-MODEL-08. Stakeholder: “We should never ever use auto mode.” |
| USAGE-001 | Use the selected model’s applicable allowance for routing. Review spending up front for Claude Code, Codex and Cursor CLI. When Kiln cannot enforce a subscription limit, a user can acknowledge the account-managed risk after seeing setup instructions. Known paid use requires separate permission. | 2026-11-28 | AC-USAGE-01, AC-SPEND-01 to AC-SPEND-04 and AC-RUN-07. Doug: “it should make sure that the user has checked off some sort of warning up front on that” and “This should be the case, really, with all three.” |
| CONTROL-001 | Full existing control coverage is a release requirement. A demonstrated Cursor limitation comes back for a product decision. | 2026-11-28 | AC-RUN-03 and AC-RUN-05 to AC-RUN-07. Stakeholder: “it has to have full support of all the existing functionality.” |
| MODEL-001 | The two native Opus 4.8 parent presets passed the guarded launch, allocated-window and same-chat resume tests on CLI `2026.11.22-e9042b2`. The guard vetoed a mismatched context. | 2026-11-29 | [Qualification and decisions before implementation](kiln-cursor-cli-and-ordered-fallbacks-technical-design.md#qualification-and-decisions-before-implementation). Other configurations require their own evidence. |
| CONTROL-002 | Pin the model of the session Kiln starts or resumes. Each agent manages its own subagent models. Ask the person to exit Cursor before Resume, wait for known owners, and accept that an independent terminal can escape detection. | 2026-11-29 | AC-MODEL-02 and AC-RUN-06. Doug: “There's no need to have some stricter view of subagents for the Cursor CLI.” |
