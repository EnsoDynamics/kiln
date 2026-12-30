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

**Last Updated**: 2026-12-29
**Status**: Proceeding with two provisional assumptions.

## Release scope

### BILLING-001. Which managed accounts must work besides ChatGPT Business? — ⏳ PENDING (Ruled 2026-12-29 — we read your words; 80% confidence)

**Assumption**: **ChatGPT Business (formerly Team) works for Codex**, on every kind of seat it has. **Every other managed subscription stays unavailable**, with the reason shown: Claude Team and Enterprise, ChatGPT Enterprise and Edu, and Grok Build teams. A customer may still use a different qualified route. Qualified subscriptions follow provider settings across all three agents, including after an account switch.

**Why your 2026-12-29 answer didn't close this**: Doug, after a Kiln user reported that ChatGPT Teams logins don't work: “I want to make sure that we do support that. He's trying to use it not with an individual login, but with a ChatGPT Teams login.” We read that as ChatGPT Business alone, so the other managed accounts still need an answer.

**If they choose otherwise**: Kiln would also start work on the managed seats named, under that workspace's own spending settings.

**Basis**: The spending decision in USAGE-001 covers every provider. The reviewed requirements and contracts identify several distinct seats but name no other as indispensable. An administrator’s account can show shared credit while the individual member’s agreement determines whether that credit applies.

**Researched**: 2026-11-28, provider terms, versioned CLI observations and stakeholder rulings in the validated table.

**Confirm or Correct**:
- [ ] Correct — ChatGPT Business only
- [ ] Also support these managed seats or contracts: _______________

**Confidence**: 80% | **Impact**: 🔴 HIGH

## Live controls

### CONTROL-003. Accept one live message to Cursor at a time, and refuse the next until the last has been received? — ⏳ PENDING (Added 2026-11-30 — new question; 85% confidence)

**Assumption**: Yes: while Cursor is still taking in a message, **Message Cursor is unavailable** and says “Cursor is still taking in your last message. Send the next one once it shows as received.” The typed text stays in the box and **nothing is sent**. With Claude Code a person can send further messages while earlier ones wait, up to 32.

**If they choose otherwise**: Kiln would accept further messages while one waits, show each as queued, and write them to Cursor one after another. A queued message that Pause now arrives ahead of would be reported as not sent.

**Basis**: Cursor holds a message entered during a turn in its own follow-up list and submits it when the turn ends. On an installation with no hook file of the person's own, Kiln can confirm a delivery only from the conversation Cursor saves, so it keeps one message in Cursor at a time to tie each confirmation to one receipt. This arose while building the control, as the simplest way to keep that rule. It follows CONTROL-001, under which a difference from the existing controls comes back for a product decision.

**Researched**: 2026-11-30; live runs on CLI `2026.11.22-e9042b2` with and without a user hook file, the technical design's delivery rules, the stakeholder rulings in the validated table.

**Confirm or Correct**:
- [ ] Correct — one message at a time, with the reason shown
- [ ] Wrong — accept and queue further messages
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

## Validated Assumptions

| ID | Decision | Validated | Where it applies |
|---|---|---|---|
| SETUP-001 | Require explicit named-model selection on every installation. Exclude automatic routing. | 2026-11-28 | AC-MODEL-01, AC-MODEL-02 and AC-MODEL-05 to AC-MODEL-08. AC-MODEL-03 is retired, split into AC-MODEL-05 and AC-MODEL-06; AC-MODEL-04 is retired, split into AC-MODEL-07 and AC-MODEL-08. Stakeholder: “We should never ever use auto mode.” |
| USAGE-001 | Use the applicable allowance for routing. Use the supplied subscription and its credit settings across all three CLIs. Warn before separately billed API or cloud use. Accepted metered choices last for the run with no withdrawal control. | 2026-11-29 | AC-USAGE-01 and AC-SPEND-01 to AC-SPEND-04. [Doug’s ruling](../../../source-material/kiln-cursor-cli-and-ordered-fallbacks/received/2026-11-29-kiln-subscription-switching-and-api-warning.txt). |
| CONTROL-001 | Resume the saved native chat with the explicit selected configuration. No user-installed hook or fresh model or account attestation is required. Report actual provider errors and preserve ownership checks. Other demonstrated control limitations still require a product decision. | 2026-11-29 | AC-MODEL-02, AC-RUN-03 and AC-RUN-05 to AC-RUN-07. [Doug’s ruling](../../../source-material/kiln-cursor-cli-and-ordered-fallbacks/received/2026-11-29-kiln-subscription-switching-and-api-warning.txt). |
| MODEL-001 | The two native Opus 4.8 parent presets passed the guarded launch, allocated-window and same-chat resume tests on CLI `2026.11.22-e9042b2`. The guard vetoed a mismatched context. On 2026-11-30 Doug added `composer-2.5[fast=false]` (“Okay, yes, that sounds like a good plan to me.”); it passed launch, same-chat resume and every control on the same CLI, and the guard refused a substituted `fast=true` preset. | 2026-11-29; widened 2026-11-30 | [Qualification and decisions before implementation](kiln-cursor-cli-and-ordered-fallbacks-technical-design.md#qualification-and-decisions-before-implementation) and [Phase 6 packaged qualification](kiln-cursor-cli-and-ordered-fallbacks-technical-design.md#phase-6-packaged-qualification). Other configurations require their own evidence. |
| CONTROL-002 | Pin the model of the session Kiln starts or resumes. Each agent manages its own subagent models. Ask the person to exit Cursor before Resume, wait for known owners, and accept that an independent terminal can escape detection. | 2026-11-29 | AC-MODEL-02 and AC-RUN-06. Doug: “There's no need to have some stricter view of subagents for the Cursor CLI.” |
