# Kiln Optional Implementation Steps - Assumptions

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

**Last Updated**: 2026-12-05
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Optional Implementation Steps. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

**Technical details** will be documented in the technical design, which is not written yet.

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or is easy to change later. The stakeholder review shows them in an optional closing section.

### STEPS-001. If a session runs a step you turned off, does the page show that it ran? — ⏳ PENDING (Added 2026-12-05 — new question; 75% confidence)

**Assumption**: Yes: the step shows as **started, with its time**, marked **asked to skip**, and the phase's row in the plan says it **ran though the phase was asked to skip it**. Kiln **does not stop the run** or send the session anything.

A checkbox is a request Kiln passes to the session, and the session decides what it does. Your test for this change was that you would know it isn't working if you can see the step happening, so the page shows what Kiln saw, not only what was asked.

One limit: when test hardening is skipped, the method still runs the full test suite before the commit. That run alone is never shown as test hardening.

**If they choose otherwise**: A skipped step always shows struck through as **skipped**, from the checkbox alone, whatever the session does.

**Confirm or Correct**:
- [ ] Correct — show that it ran, marked asked to skip, and carry on
- [ ] Wrong — always show it as skipped
- [ ] Wrong — stop the run at Needs you when a skipped step runs
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

---

### STEPS-002. Does the pull request say which steps were skipped? — ⏳ PENDING (Added 2026-12-05 — new question; 65% confidence)

**Assumption**: Yes: when any phase skipped a step, each pull request's description **names each skipped step and how many phases skipped it**, beside the loop counts it already gives, as in "Test hardening skipped in 3 of 5 phases." When nothing was skipped it says nothing about steps.

The description already says how many audit loops ran, so a reviewer can see how much checking the work got. A skipped step is the same kind of fact, and the reviewer may not be the person who unticked the box. Each phase's commit message also names what it skipped, but few reviewers read every commit.

**If they choose otherwise**: The description says nothing about steps. The plan on the run's pages, `kiln status` and each phase's commit message still say what was skipped.

**Confirm or Correct**:
- [ ] Correct — the pull request names the skipped steps
- [ ] Wrong — leave the steps out of the pull request
- [ ] Wrong — different approach: _______________

**Confidence**: 65% | **Impact**: 🟢 LOW

---

### STEPS-003. When a finished PRD is continued with new phases, do the checkboxes stay as they were? — ⏳ PENDING (Added 2026-12-05 — new question; 85% confidence)

**Assumption**: Yes: a continuation **keeps the PRD's checkboxes as the earlier run left them**, as it keeps the audit loop limits. **Resetting a run** puts all three back to ticked, as it restores the other settings.

You said the choice is always made for one PRD and that every new PRD starts with all three ticked. A continuation is the same PRD, and its other settings already carry over. Each new phase's row in the plan says what it will skip, so a carried-over choice is visible before the phase starts.

**If they choose otherwise**: Every continuation starts with all three ticked again, and you untick them each time.

**Confirm or Correct**:
- [ ] Correct — a continuation keeps the checkboxes; a reset ticks all three
- [ ] Wrong — a continuation starts with all three ticked
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

### ZERO-001. Does Kiln ask "are you sure?" when an audit's loops are set to 0? — ⏳ PENDING (Added 2026-12-05 — new question; 80% confidence)

**Assumption**: No: setting **Max delivery audit loops** or **Max test audit loops** to **0** takes effect **with no question**. A line under the limit says the audit is skipped and what is then left unchecked, and the audit's row in the plan says **Skipped for this PRD**.

You asked for a warning when deliverable review is unticked, and described zero loops as behavior to capture, not a screen to design. Typing 0 into a number field is also a more deliberate act than unticking a box.

**If they choose otherwise**: Setting a limit to 0 opens a question in place, like the one for deliverable review, and the limit stays where it was until you confirm.

**Confirm or Correct**:
- [ ] Correct — no question at 0; the line and the plan say the audit is skipped
- [ ] Wrong — ask before either audit is skipped
- [ ] Wrong — ask before the delivery audit is skipped only
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

### BOT-001. From the command line, does turning off deliverable review need an extra confirming option? — ⏳ PENDING (Added 2026-12-05 — new question; 65% confidence)

**Assumption**: Yes: `kiln settings` turns deliverable review off **only when the command also carries a confirming option**. Without it the command **changes nothing** and prints what the browser's question says. Test hardening and the refactor pass, and turning any step back on, need no such option.

A command can't stop and ask, and you want a warning before this one step is skipped. Kiln's command for marking a check complete already works this way: it acts only with its confirming option.

**If they choose otherwise**: The command turns deliverable review off at once and prints the warning after the fact.

**Confirm or Correct**:
- [ ] Correct — the command needs a confirming option to turn deliverable review off
- [ ] Wrong — the command turns it off at once and prints the warning
- [ ] Wrong — different approach: _______________

**Confidence**: 65% | **Impact**: 🟢 LOW

---

### METHOD-001. Does Kiln check that the installed Enso Method can honor a skip request? — ⏳ PENDING (Added 2026-12-05 — new question; 70% confidence)

**Assumption**: No: Kiln **does not check** which Enso Method release is installed. Kiln's guide **names the release a skip request needs** and says that with an older one a phase may run the step anyway.

Kiln checks no method release today; its guide tells people to keep the method current, because Kiln's sessions run whatever is installed. With an older release, a session asked to skip a step would most likely either run it anyway, which the page shows (STEPS-001), or skip it without the full test suite run that the current release keeps before the commit.

**If they choose otherwise**: Before a phase starts with a step off, Kiln checks the installed release and, when it is too old, says so on the page and holds the phase or runs it with every step on.

**Confirm or Correct**:
- [ ] Correct — no check; the guide names the release needed
- [ ] Wrong — check, and warn on the page but still start the phase
- [ ] Wrong — check, and hold the phase until the method is updated
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟡 MEDIUM

---

### DESIGN-001. Are the three parts of the prototype you saw but didn't remark on built as drawn? — ⏳ PENDING (Added 2026-12-05 — new question; 80% confidence)

**Assumption**: Yes: these three are built **in the prototype's arrangement**, like the section you worked through:

| Part | Where |
|---|---|
| Steps struck through and marked **skipped** on the step line | The current phase's card |
| One line saying what the phase skipped, is skipping or will skip | Each phase's row in the plan |
| One line under a loop limit of 0 saying the audit is skipped | The Audit loops settings |

You approved the prototype as a whole after seeing them, and each is the smallest addition that puts the skip on screen where a person is already looking.

**If they choose otherwise**: These three are context: Kiln shows the same facts, and the build is free to arrange them to fit the screens as they stand.

**Confirm or Correct**:
- [ ] Correct — build all three as the prototype draws them
- [ ] Wrong — treat them as context, to be arranged in the build
- [ ] Wrong — corrections: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
