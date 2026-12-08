# Kiln Home Next Step - Assumptions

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

**Last Updated**: 2026-12-08
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Home Next Step. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** will be documented in the technical design, which is not written yet.

---

## Reading a Phase Plan

### PHASE-001. Does a phase marked `**Cancelled:**` count out of its plan, so a plan whose other phases are all built is finished?

**Assumption**: Yes: a phase document with a **`**Cancelled:**` line before its first section** is **neither built nor left to build**. Kiln leaves it out of the phase count and the track, never names it as next and never starts it, on the home screen and in a run. A plan whose other phases are all built is **finished**, and its Finished line says "11 phases built, 1 cancelled".

You cancelled phase 9 of Kiln Continue Added Phases on 2026-10-31 and wrote that line yourself. Kiln reads only `**Closed:**` today, so the home screen says "11 of 12 phases built. Next: phase 9."

The Enso Method has **no rule for a cancelled phase**. The same rule is **proposed to the method on its own**, since a person running the method by hand meets the same question. Kiln does not wait for it and writes nothing itself.

**If they choose otherwise**: Kiln keeps reading only `**Closed:**`. A cancelled phase is taken out of a plan by closing it, with its reason in the document, and counts as built: "12 phases", with no mention of a cancellation.

**Example**: `docs/changes/kiln-continue-added-phases/phase-9-preparation-recovery-diagnostics.md`, which opens with a `**Cancelled:**` line dated 2026-10-31.

**Confirm or Correct**:
- [ ] Correct — a `**Cancelled:**` line counts the phase out, and Kiln never builds it
- [ ] Wrong — a cancelled phase is closed like a built one, and Kiln reads only `**Closed:**`
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

---

## The Track

### TRACK-002. Is a step that was skipped, or is turned off, drawn like a step to come, with its tip saying why?

**Assumption**: Yes: a step the work went past without running, and an audit turned off for the PRD, are **drawn faint like a step to come**. The tip says **"Not run"** or **"Turned off for this PRD"**, and the step is never named as next.

The approved design has three looks: done, next and to come. It draws no skipped step. Two cases need one: a PRD built **without a technical design**, and a PRD whose **audits are turned off** in its settings.

Filling such a step would say it was done when it was not. The mockup's Footer Links and Checkout Button Wording lines show the faint version.

**If they choose otherwise**: the skipped step is **filled like a done step**, so the filled part of the track never has a gap, and only the tip says it did not run.

**Confirm or Correct**:
- [ ] Correct — faint like a step to come, and the tip says why
- [ ] Wrong — filled like a done step, and the tip says it did not run
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

## The Line

### LINE-001. Does an Idle line still say when its run is paused, waiting for Start, held for an exit, or can't be read?

**Assumption**: Yes: only **"Not running" goes**. An Idle line whose run is **paused**, **open with Start not yet pressed**, **held until the home screen exits**, or **can't be read** still says so beside its buttons.

You said an idle line carries no state because the Idle heading already says it. That holds for "Not running". The other four tell you something the heading does not: opening a paused run and opening one that never started lead to different pages.

This **narrows what you said**, so it is yours to check. The mockup's Order Export Rules line shows a paused one.

**If they choose otherwise**: no Idle line shows a state. A paused run, and one waiting for Start, look the same as one that is not running until the line is opened.

**Confirm or Correct**:
- [ ] Correct — only "Not running" goes; the other four states still show
- [ ] Wrong — no Idle line shows any state
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### TRACK-001. Keep the stage widths as you approved them, without measuring them from recorded runs?

**Assumption**: Yes: the five bars keep the proportions drawn: **PRD 4, Technical design 5, Review & plan 2.4, Build 8, Audits 3**. They are an estimate of the usual time, approved as drawn on 2026-12-08, and **not checked against real runs**.

You read the track as time, and corrected three earlier versions for stages that looked too long or too short. The drawn widths are the ones you accepted.

**If they choose otherwise**: the widths are set from the time Kiln's recorded runs spent in each stage, and may differ from the drawing.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

### LINE-002. Does a Set aside line keep the whole line, track included, though the prototype draws it short?

**Assumption**: Yes: a line under Set aside is **the same line as anywhere else**, with its next step and its track, and **Put back** as its only button.

You ruled on 2026-12-02 that every line shows its steps, "the folded Finished and Set aside lines included". On 2026-12-08 you asked for "a track on every line" and took it off Finished lines only.

The prototype you approved that day draws a Set aside line as **a title and "Next when put back"**, with no track. We read that as a shortcut in the drawing, not a decision.

**If they choose otherwise**: a Set aside line shows only its title, "Next when put back:" with the skill, and Put back, as the prototype draws it.

**Confirm or Correct**:
- [ ] Correct — a Set aside line is a whole line with its track
- [ ] Wrong — short, as the prototype draws it
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

### NEXT-001. Does a Not ready yet line lead with its one step left, in plain words?

**Assumption**: Yes: a line under Not ready yet says **"Next step"** and the one step left, in the words it has today, such as "Commit the brief on develop and it moves up." It names **no skill**, and its **Source material mark is drawn as next**.

The prototype draws no Not ready yet line. Each step left there is something a person does (a commit, a pull, or bringing material in in their own session), so "Next session runs" would be wrong for it.

**If they choose otherwise**: a Not ready yet line keeps today's sentence and shows no track until its source material is ready.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — correct answer: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| LINK-001 | A Finished line's pull request is found from the repository, without asking the host | Left to the design 2026-12-08 | A build choice. Chosen: read the number from the merge commit a pull request leaves on the shared branch ("Merge pull request #36 from …") and make the link from origin's address. It beat asking GitHub, which needs a sign-in and a network. PRD AC-FIN-01, AC-FIN-02 |
| READ-001 | Kiln tells which stage hand-run work has reached from what the method leaves in the repository | Left to the design 2026-12-08 | A build choice. Chosen: read the commits the method makes for a stage that writes no file (a finished PRD refinement, the design review, a finished design refinement, a clean delivery audit), as the method's own map does. It beat running a session per line to ask the method, which costs a session for every line shown. The design also says how this sits with Kiln holding no list of the method's stages. PRD AC-NEXT-03, AC-PATH-03 |
