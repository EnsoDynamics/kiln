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
**Status**: Draft for product review

These are the three product choices the draft takes forward. A correction can name the ID and the behavior to use instead.

## First run

### SETUP-001. What should a new Cursor-only installation select?

**Assumption**: Start in single-model mode with Cursor Auto when the signed-in account offers it. If Auto is absent, show the account’s model picker and wait for a selection. Existing Kiln users keep their saved choices.

**Why**: Kiln already lets a Codex-only installation start without configuring every tier. Cursor lists Auto alongside named models. This gives a new user a working setup before they have chosen a model preference.

**If they choose otherwise**: Require an explicit model selection on every new Cursor-only installation, even when Auto is available.

**Confirm or Correct**:

- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

## Usage limits

### USAGE-001. Which Cursor Pro meter should drive the switch?

**Assumption**: Use the account’s overall **Included** percentage for every Cursor model on the observed Pro plan. For example, at a threshold of 95%, an Included reading of 95% makes Cursor eligible to be bypassed even if the user has enabled on-demand spending.

**Why**: Cursor’s Pro screen labels Included as the overall allowance and shows Auto, API and on-demand spending separately. The prototype applies one account threshold. The product choice is whether a person who selects a specific model expects its individual allowance to govern instead.

**If they choose otherwise**: Use a model-specific allowance on plans where Cursor identifies one, and tell the user which meter determined the choice.

**Confirm or Correct**:

- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 85% | **Impact**: 🔴 HIGH

## Controlling a running phase

### CONTROL-001. Which live controls are needed for the first release?

**Assumption**: The first release is useful with pause after the activity, resume, and terminal recovery. Mid-turn messaging and **Pause now** may ship individually if their guarantees are demonstrated. Otherwise the screen explains which controls are available for the current Cursor session.

**Why**: These are the controls in the approved mockup. The remaining product choice is whether either mid-turn control is essential enough to hold the release. A successful cancel command alone does not establish that work reached a safe checkpoint.

**If they choose otherwise**: Make the named mid-turn control a release requirement and show its additional UI states for review.

**Confirm or Correct**:

- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 90% | **Impact**: 🟡 MEDIUM
