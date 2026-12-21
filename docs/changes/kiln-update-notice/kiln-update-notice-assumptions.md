# Kiln Update Notice - Assumptions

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

**Last Updated**: 2026-12-19
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Update Notice. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** are documented in the [Technical Design Document](kiln-update-notice-technical-design.md).

---

## Decided by the Project Team

### UPD-001. Offer Update Kiln only to a Kiln installed globally with npm, and show the command everywhere else?

**Assumption**: **Yes.** Update Kiln appears only when the running Kiln is the one `npm install -g @ensodynamics/kiln` would replace. A Kiln installed some other way, such as into one project, from a checkout of its code, or with another package manager, still gets the strip, What's new and Later, but in place of the button the strip says to update Kiln the way it was installed and gives the npm command with Copy.

**If they choose otherwise**: Kiln would hide the strip entirely for those installs, so their users would learn of a release only from the terminal notice.

**Evidence**: The approved brief left this open in its own words: "how it was installed (npm, another package manager, a linked checkout) decides whether Update Kiln can be offered at all." For those installs a button can't do the right thing: npm's global install would put a second Kiln beside the one the person runs, and the strip would still say they're behind. Kiln's README gives `npm install -g @ensodynamics/kiln` as the way to install it.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — hide the strip entirely for installs Update Kiln can't update
- [ ] Wrong — correct answer: _______________

**Confidence**: 90% | **Impact**: 🟢 LOW

---

### UPD-002. Ask npm again every six hours while Kiln stays open?

**Assumption**: **Yes.** A `kiln` or `kiln run` that stays running asks npm again every **six hours**. When a newer release has appeared, the strip shows it on every open page within a minute, and the terminal notice is printed once for that version.

**If they choose otherwise**: a different interval, or no recheck at all, so a home screen left open all week never learns of a release until it is started again.

**Evidence**: The brief's open question O1 proposed exactly this default, and noted the product owner approved the design without answering it: "build the default unless they say otherwise."

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — a different interval: _______________
- [ ] Wrong — don't ask again until Kiln is started again

**Confidence**: 85% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
