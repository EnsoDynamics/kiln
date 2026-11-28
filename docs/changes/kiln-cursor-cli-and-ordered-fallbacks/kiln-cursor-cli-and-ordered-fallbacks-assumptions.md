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
**Status**: Stakeholder feedback incorporated. No open business assumptions.

## Validated Assumptions

| ID | Decision | Validated | Where it applies |
|---|---|---|---|
| SETUP-001 | Require explicit named-model selection on every installation. Exclude automatic routing. | 2026-11-28 | AC-MODEL-01 to AC-MODEL-04. Stakeholder: “We should never ever use auto mode.” |
| USAGE-001 | Use the selected model’s applicable allowance for routing. Review spending up front for Claude Code, Codex and Cursor CLI. When Kiln cannot enforce a subscription limit, a user can acknowledge the account-managed risk after seeing setup instructions. Known paid use requires separate permission. | 2026-11-28 | AC-USAGE-01, AC-SPEND-01 to AC-SPEND-04 and AC-RUN-07. Doug: “it should make sure that the user has checked off some sort of warning up front on that” and “This should be the case, really, with all three.” |
| CONTROL-001 | Full existing control coverage is a release requirement. A demonstrated Cursor limitation comes back for a product decision. | 2026-11-28 | AC-RUN-03 and AC-RUN-05 to AC-RUN-07. Stakeholder: “it has to have full support of all the existing functionality.” |
