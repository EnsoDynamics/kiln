# Kiln Start the Build Repositories - Assumptions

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

**Last Updated**: 2026-12-26
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Start the Build Repositories](kiln-start-the-build-repositories-prd.md). We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

**Technical details** are documented in the [technical design](kiln-start-the-build-repositories-technical-design.md).

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or is easy to change later. The stakeholder review shows them in an optional closing section.

### MERGE-001. If you let Kiln merge by itself and then change a base branch, does it go back to waiting for you?

**Assumption**: **Yes: Kiln waits for you to press Merge**, for the whole PRD, whether it has one repository or several. The page says which change ended your choice, and you can choose **Merge automatically** again, which asks you with the new branch named.

**If they choose otherwise**: Kiln asks you about the new branch as soon as you change it, and still merges by itself if you agree. Or it keeps merging by itself into the new branch without asking.

**Example**: In the mockups, all four repositories merge into `develop`, and you chose **Merge automatically**. Then you change `loyalty-api` to `main`. When the build finishes, none of the four merges by itself: Kiln waits for you to press Merge.

**Why we think so**:
- The product owner said on 2026-12-19, about turning automatic merging on during a run, "it should still ask them to confirm". You confirmed the old branch, not the new one.
- **Allow early merges** already works this way before a start from finished documents: a permission covers only the branches you agreed to. After a change, the page says the new branch isn't covered and offers to allow it, without opening a question by itself.
- All repositories wait because Kiln merges a PRD's pull requests together, in order, and merging only some could break work that depends on the rest.
- The project team's brief for this change reads the same way: a changed branch "must not leave a permission for the old one standing as if it covered the new one". The team added that after the product owner approved the design on 2026-12-22, so it isn't part of what was approved.
- **Against:** the product owner said on 2026-11-15, about merges during a run, that Kiln "exists so that we can minimize stopping points as much as possible". If you miss the line on the page, you come back to a finished build that still needs one press.

**Researched**: 2026-12-26, two passes; the approved design and prototype, earlier Kiln requirements and decisions about merging, the product owner's recorded words, how Kiln merges and handles these settings today, and how GitLab, GitHub and Azure DevOps treat a changed target branch. Not tried: the original conversation of 2026-12-19, which isn't available to Kiln's team here.

**Confirm or Correct**:
- [ ] Correct — Kiln waits for you, and the page says so
- [ ] Wrong — ask right away, when the branch is changed
- [ ] Wrong — keep merging by itself into the new branch, without asking
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| HOLD-001 | Start the build waits until every repository the plan names is settled, even one only a later phase changes | Written up 2026-12-26 | Research settled it at 95%: the design the product owner approved on 2026-12-22 draws it, with a missing repository first named by phase 4 and a taken branch name first named by phase 3 each holding the button, and a start from finished documents already waits this way. PRD AC-HOLD-01 |
| MERGE-001 (early merges) | Changing a repository's base branch ends Allow early merges for that repository only | Written up 2026-12-26 | Research settled it at 96%: before a start from finished documents, Kiln already ties this permission to each repository's named branch, so a changed branch isn't covered and the others stay covered. Kiln Development Deployments already requires that other branches get no permission (AC-PERMIT-02) and that it never grows silently (AC-PERMIT-04). PRD AC-MERGE-03 |
| SAME-001 | A start from finished documents gets this change's additions too | Answered 2026-12-26 | The product owner, on the redesign approved on 2026-12-22, about the options at the two kinds of start: "I saw slightly different options. I don't want to see anything like that. It should always be the same, and it should always be in the same spot." PRD AC-SAME-01 |
