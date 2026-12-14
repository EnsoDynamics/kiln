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

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Optional Implementation Steps. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** are documented in the [Technical Design](kiln-optional-implementation-steps-technical-design.md).

---

## Showing What Was Skipped

### STEPS-005. On Cursor, if a phase runs a step you turned off, is it acceptable that Kiln still shows and counts it as skipped, for now? — ⏳ PENDING (Added 2026-12-05 — new question; 80% confidence)

**Assumption**: Yes: on a phase Kiln runs on **Cursor**, a step you turned off **shows and counts as skipped even if the phase runs it anyway**, so the run's page, the pull request and `kiln status` could report a step as skipped when it actually ran. That happens only if the session ignores the request to skip, for example with an **older Enso Method**. The steps it was not asked to skip read as not yet started, as they do today, even when they run. **Recording Cursor's steps is left to a separate change.**

Your test was "You would know that it's not working if you can see that it's actually doing that phase" (2026-12-04). Kiln records each step as it starts on Claude Code and Codex, but on Cursor it records **no steps at all today**. That gap is Cursor's already; this change does not create it.

**No Kiln run recorded on your computers has used Cursor yet.**

**If they choose otherwise**: this change also teaches Kiln to record every step on Cursor as it starts, as on Codex, **and to see the reviewer subagent** that tells a full deliverable review or test hardening from its skill being opened for other work (PRD AC-SHOW-05), so technical assumption STEPS-004 must hold on Cursor too. A step run anyway on Cursor then shows as run, as on the other agents. Kiln already receives what it would need from Cursor (Technical Design, Open Questions 2). That is **new parsing of steps and subagents, tests and proof on a live Cursor run**, added to this PRD.

**Confirm or Correct**:
- [ ] Correct — on Cursor, a step run though turned off still shows and counts as skipped; recording Cursor's steps is a separate change
- [ ] Wrong — teach Kiln to see Cursor's steps and subagents in this change, so a step run anyway shows there too
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

**Researched**: 2026-12-05; the Cursor and Codex PRDs, their validated rulings and designs, how Kiln reads a Cursor session and records steps, Kiln's recorded runs by agent, Cursor's own transcripts, and the owner's messages of 2026-12-04; a second pass, of a dev box's Kiln records, found nothing new

---

## Technical Assumptions

> Facts the build relies on that research could not reach. Answered by the build team, not business stakeholders; the stakeholder review package leaves this section out.

### STEPS-004. Can Kiln tell a step running in full from its skill being opened for other work? — ⏳ PENDING (Added 2026-12-05 — new question; 85% confidence)

**Assumption**: Yes: a full deliverable review and a full test hardening each send a fresh reviewer subagent to **that skill's own file** (deliverable-review Step 3, test-hardening Step 2), and opening either skill for other work, the full suite run or the mockup guidance, sends none there. The one exception is a full deliverable review run inside the phase to check a PRD amended by pending stakeholder feedback: it sends a reviewer there, and the step shows as having run, an over-report the PRD accepts (AC-SHOW-05). Kiln sees the reviewer on Claude Code, where the subagent call's prompt names the file, and on Codex, where the child thread reads it. So on those agents Kiln can show either step that ran though the phase was asked to skip it (PRD AC-SHOW-02) without showing that other work as the step (AC-SHOW-05). The refactor pass needs no such sign, and Cursor is left out because Kiln records no steps there (STEPS-005). If this proves false for a step on an agent, AC-SHOW-05 governs: that step stays shown as skipped there even when it runs in full. The sign is designed in the Technical Design, §Seeing a Step Run Anyway.

**Evidence**: Kiln sees a step today only when its skill starts. When test hardening is skipped, the implement skill still loads `test-hardening` to run its Step 4, the full suite before the commit (implement-from-requirements, "Steps the User Can Skip"), and a session building a designed part may open `deliverable-review` for its "Look at Visual Deliverables" section. So a skill starting alone cannot tell them apart. **A subagent alone cannot either**: in the recorded sessions, one subagent started after `test-hardening` opened and was sent to no skill file. Every full run in those sessions carried the sign: all 18 skill runs in the latest Claude Code sessions of one PRD, and all 20 Codex phase sessions that reached the steps. The refactor pass is the main agent's own judgment, with no subagent, and no other work opens its skill (refactor-pass). The skill text agrees: when test hardening is skipped, implement-from-requirements runs only test-hardening's Step 4, and test-hardening launches its subagent only in Step 2; deliverable-review launches one only in Step 3, and the implement skill points only to its "Look at Visual Deliverables" section, which launches none. One known case does send the reviewer: when a phase's PRD directory holds pending feedback changes, the implement skill applies them first with assumptions-document-feedback, whose check of each amended PRD runs deliverable-review and launches its reviewer (implement-from-requirements, "Pending feedback changes come first"; assumptions-document-feedback, "The check").

**Blocked by**: no session has yet run the method asked to skip a step, since the skip change was made on 2026-12-05, so what such a session shows Kiln on either agent cannot be read from a real session's output.

**Would settle it**: run one phase on Claude Code and one on Codex with the current method, asked to skip test hardening and deliverable review, with a designed part to build, and read its session output for the sign: none while the skill is open for the suite run or the mockup guidance. The Technical Design's Delivery section plans both runs.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| STEPS-001 | When a session runs any of the three steps in a phase asked to skip it, the page shows it started, marked asked to skip, and the phase no longer counts as skipping it, on the plan row, in the pull request and in `kiln status` | Written up 2026-12-05 | One sensible answer: the owner's success test, "You would know that it's not working if you can see that it's actually doing that phase" (approved brief, 2026-12-04); showing such a step as skipped would make the page false exactly when it fails. Covers test hardening too, whose skill also opens for the full suite run when the step is skipped; telling the two apart is STEPS-004. In the PRD: AC-SHOW-02, AC-SHOW-05 |
| STEPS-001 (part) | When a step runs though the phase was asked to skip it, Kiln does not stop the run, message the session or change whether the phase counts as done | Answered 2026-12-05 | Follows from the owner's principle for Kiln (Kiln v1): "Kiln doesn't interpret a session. Whether a phase is done comes from three facts in Git and the phase documents." In the PRD: AC-SHOW-02 |
| STEPS-002 | When any phase skipped a step, each pull request's description names each skipped step and how many phases skipped it; otherwise the description is unchanged | Written up 2026-12-05 | Research settled it: the method records every skip "so nobody reads the step as done" (the method change the owner reviewed, 2026-12-05), and the description is the one place a reviewer sees the whole PRD, beside the loops and any skipped audit. Wording and placement are left to the design. In the PRD: AC-SHOW-04 |
| STEPS-003 | A continuation keeps the PRD's checkboxes as the earlier run left them, as it keeps the audit loop limits and the PRD's other settings | Written up 2026-12-05 | One sensible answer: the owner's all-ticked default is scoped to a new PRD in the approved brief ("Anytime you start a new PRD, these are all checked off by default"), and the choice covers "all phases for the entire PRD", which a continuation extends; Continue Added Phases AC-CONTINUE-08 (shipped) runs a continuation under the PRD's existing settings. The "explicitly uncheck it" quote is about a new PRD's default, and this person already unticked it, past the deliverable review question. In the PRD: AC-STEPS-02; in the design: §Data Models |
| STEPS-003 (part) | Resetting the run puts all three checkboxes back to ticked | Answered 2026-12-05 | Follows from the owner's rule for reset, which "deletes any state that Kiln was holding on to… as if you were running Kiln for the first time" (2026-11-12), and the released reset, which forgets the PRD's settings. In the PRD: AC-STEPS-02 |
| BOT-001 | `kiln settings` turns deliverable review off at once, with no confirming option, and its help carries the browser question's warning | Answered 2026-12-05 | Follows from the owner's ruling on bot reset (Kiln Run Restart CTRL-001), in chat, 2026-11-12: "Let's allow the bot to do it and to address the downside in the CLI help for it. It should, you know, clearly mention the risk/downside in the help text, but allow it." Reset can't be undone; turning a step off can, so it gets no stronger guard. In the PRD: AC-BOT-01 |
| DESIGN-001 | The struck-through steps marked skipped on the current phase's card, and the line on each phase's row in the plan saying what it skipped, is skipping or will skip, are built as the prototype draws them | Answered 2026-12-05 | The owner, in the prototype session, 2026-12-04, answering a request to approve the whole design including those marks on the phase card and the plan rows: "Okay, I think this is good now, so let's go ahead and wrap this up." In the PRD: Design to Build, design list |
| DESIGN-001 (part) | What shows at a loop limit of 0, under the limit and on the audit's row in the plan, is context, arranged in the build | Answered 2026-12-05 | The owner, in the prototype session, 2026-12-04, of zero loops: "I don't think it's a UI thing that we need to worry about here." The brief lists the plan among the parts drawn roughly. In the PRD: Design to Build, context list; AC-ZERO-03 |
| ZERO-001 | Setting either audit's loop limit to 0 takes effect at once, with no question; the settings and the audit's row in the plan say it is skipped | Answered 2026-12-05 | The owner, in the prototype session, 2026-12-04, shown that 0 skips the delivery audit as well as the test audit, with only a line saying what is lost: "if you say 'zero loops' for either delivery audit or test audit, it should honor that and basically skip it if that's what you said. I don't think it's a UI thing that we need to worry about here." The only warning the owner then defended was deliverable review's. So unticking deliverable review and then setting the delivery audit to 0 asks nothing more; Deliverable review's line says what is lost instead. In the PRD: AC-ZERO-03, AC-STEPS-03 |
| METHOD-001 | Kiln does not check that the installed Enso Method can honor a skip request: it asks each phase to skip whatever is off, whatever is installed, and its guide says the section a skip needs and links the method's update instructions | Written up 2026-12-05 | One sensible answer. Kiln runs whatever method is installed and nothing it does waits on the method's wording: the installed skill owns the procedure (the owner's brief for the requirements stages, 2026-11-23: "Kiln holds no list of requirements skills"; "The method has no version numbers: whatever is installed is the latest"; and Kiln's rule that the Enso Method stands alone). Beat: reading the installed implement skill for the heading "Steps the User Can Skip" before a phase with a step off, and warning on the page or holding the phase when it is missing. That check would guard only the one-time move to the new method, go quiet once it is installed, and warn or hold every such phase if the method ever renamed the section. A date cannot stand in for it: Kiln shows the method's last-updated date only while requirements stages are open, and an update made on 5 December before the change was published still reads 5 December. Risk accepted, stated in the guide: an older method may run a skipped step, which the page shows on Claude Code and Codex, or skip test hardening together with the full suite run before the commit, recording nothing. For the guide: each agent keeps its own copy (Claude Code and Codex each install a plugin; Cursor reads a skills folder a person keeps); the method's update instructions cover such a folder as well as each plugin, while Kiln's update section covers only the plugins. In the PRD: AC-GUIDE-01, Out of Scope |
