# Kiln Antigravity CLI - Assumptions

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

**Last Updated**: 2026-12-16
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Antigravity CLI](kiln-antigravity-cli-prd.md). We're not waiting for answers: we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

---

## Charges

### BILL-001. Use Google's AI credits without asking, when the person has turned them on in Antigravity?

**Assumption**: Yes: Kiln **shows whether AI credits are on and asks nothing**. AI credits are prepaid credits a Google AI plan spends after a limit is used up, and only when the person has turned them on in Antigravity. Kiln still warns and waits for approval before using a **Gemini API key** or a **Google Cloud project**, which Google bills for each request.

**If they choose otherwise**: With AI credits on, Kiln would show a warning and wait for approval before any run that could use Antigravity.

**Basis**: This is the rule already set for the other agents on 2026-11-29: a subscription's own credits follow its provider's settings, and approval is asked only for use outside a subscription. The first description of this work listed AI credits with the charges to warn about, which is why it is here to confirm.

**Confirm or Correct**:
- [ ] Correct — show AI credits, ask only for an API key or Cloud project
- [ ] Wrong — warn and ask before Start when AI credits are on
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

---

## What Counts as Done

### PROOF-001. Is support finished once a real build runs on Gemini from start to pull request?

**Assumption**: Yes: support is done when a packaged copy of Kiln finishes **one real build of at least two phases, all on a Gemini model**, through both audits and its pull request, and has **moved a phase to Antigravity and another away from it** at a threshold. The sessions are real. The usage readings that trigger the moves can be simulated, so nobody has to use up an account to prove it.

**If they choose otherwise**: A higher bar, such as a build that also runs its requirements stages on Gemini or a fallback triggered by real usage, would have to be met before support is claimed. A lower one would let it ship on shorter trials.

**Basis**: Cursor CLI support had to meet this bar. No measure of success has been stated for Antigravity.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — it is done when: _______________

**Confidence**: 85% | **Impact**: 🔴 HIGH

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### CTRL-001. Does "as similar as possible" to the other agents include every live control?

**Assumption**: Yes: a person can **send a message, pause now, take over in a terminal, hand back and resume** with Antigravity, as they can with Claude Code.

**If they choose otherwise**: Antigravity would ship as Codex works today, with no message field, and a person could only pause between phases or take over a stopped session.

**Basis**: The request was for as similar an experience to Claude Code and Codex as possible. Those two differ here: Claude Code takes messages during work and Codex doesn't. We read it as the fuller of the two, which Cursor CLI also met.

**Confirm or Correct**:
- [ ] Correct — every live control
- [ ] Wrong — ship without messages to a running session
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

### START-001. Start a new Antigravity choice on Gemini Neon at high effort?

**Assumption**: Yes: picking Antigravity selects **Gemini Neon at high effort**, and the person can change it before saving. An account without Gemini Neon starts on **Gemini Carbon**, or else **Gemini Hydrogen**.

**If they choose otherwise**: The picker would open with nothing selected, as Cursor CLI's does, and the person would have to pick a model every time.

**Basis**: Cursor CLI starts empty because its list is long. Antigravity offers five models, and the approved prototype starts on Gemini Neon.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — start with no model selected
- [ ] Wrong — start on: _______________

**Confidence**: 88% | **Impact**: 🟢 LOW

### START-002. On a computer with only Antigravity, run everything on Gemini without asking first?

**Depends on**: START-001

**Assumption**: Yes: where neither Claude Code nor Codex is installed, Kiln starts with **Antigravity as the one model for everything**, on Gemini Neon at high effort, and a run can start at once. Documents found and Model defaults show the choice before Start.

**If they choose otherwise**: Kiln would ask the person to pick a model before the first run, as it does on a computer with only Cursor CLI.

**Basis**: Kiln already does this for a computer with only Codex. It asks first only for Cursor CLI, whose choice starts empty.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — ask for a model before the first run
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

## Technical Assumptions

> Facts the build relies on that research could not reach. Answered by the build team, not business stakeholders; the stakeholder review package leaves this section out.

### PERM-001. Can Antigravity finish a phase unattended without always-approve mode?

**Assumption**: Yes: allow rules that apply only to the sessions Kiln starts, with Antigravity's `auto` mode, let it edit, test, commit and push without a person. Antigravity CLI therefore carries no Always-approve tag.

**Evidence**: On version 1.5.32, its default review refused `git commit` in the sandbox and still reported success. Google documents allow rules for named commands, including ones that run outside the sandbox, and says an action it can't get approved is refused while the run carries on. `agy --help` lists settings that apply to one session and are never saved. No narrower setup has been tried on a commit, a push or a whole phase.

**Blocked by**: It shows only in real sessions that edit, test, commit and push. Each uses the product owner's plan, whose larger allowance is to be in place before the build, and none was run for this draft.

**Would settle it**: In a throwaway repository with a remote, run edits, tests, a commit and a push under allow rules, then `auto` mode, then always-approve, stopping at the first that completes them all. Do it before the technical design settles how sessions start.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 65% | **Impact**: 🔴 HIGH

### CTRL-002. Can a running Antigravity session take a message and stop between actions?

**Assumption**: Yes: a message reaches Antigravity during its work rather than only after it finishes, and Kiln can hold the next action so that Pause now releases the conversation safely.

**Evidence**: Resuming a conversation by its ID works. Google documents hooks that run before each action, and a way to feed further prompts to one open session. That second way is documented as one prompt per turn, so it may not reach work already under way. A third-party test of version 1.1.21 found that always-approve skipped the hooks, so this answer may depend on PERM-001.

**Blocked by**: It shows only in live sessions, for the same reason as PERM-001.

**Would settle it**: During a running command in a live session, send a message and hold the next action, through each documented way of driving the program, and record which ones the session obeys.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 60% | **Impact**: 🔴 HIGH

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
