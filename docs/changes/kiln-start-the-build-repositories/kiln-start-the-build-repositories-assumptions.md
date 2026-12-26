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

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### HOLD-001. Does a problem in a later phase's repository hold the whole build?

**Assumption**: **Yes: Start the build waits until every repository the plan names is settled**, even one that only the last phase changes.

**If they choose otherwise**: The build starts with the problem still listed, and stops at the phase that needs that repository if nobody has settled it by then.

**Example**: In the mockups, Kiln can't find `loyalty-api`, which phases 4 and 5 change. Phases 1 to 3 could run without it, and the build still waits.

**Why we think so**:
- The person is at the page then, and may not be when that phase comes up hours later.
- A start from finished documents already waits this way.
- The owner was told this on 2026-12-22 and raised no objection, but didn't rule on it.

**Confirm or Correct**:
- [ ] Correct — the whole build waits
- [ ] Wrong — start the phases that can run, and stop at the one that can't
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

### MERGE-001. After you let Kiln merge by itself, does changing a base branch take that permission back?

**Assumption**: **Yes: changing a base branch ends the permission to merge there.** **Merge automatically** goes back to **Wait for me** for the whole PRD, because it is one choice for all its pull requests. **Allow early merges** stops covering only the repository that changed. The page says so beside each setting, and choosing it again asks with the new branch named.

**If they choose otherwise**: The permission carries over to the new branch, or Kiln asks about it at the moment the branch is changed.

**Example**: You allow Kiln to merge into `develop` in every repository, then change `loyalty-api` to `main`. Kiln waits for you at the final pull requests until you allow it again.

**Why we think so**:
- The design approved on 2026-12-22 says a permission for the old branch must not stand as if it covered the new one. It doesn't say what the page does instead.
- A merge into another branch may start a deployment the person didn't have in mind.
- **Against:** someone who changes a branch after agreeing may miss the line and find Kiln waiting at the end.

**Confirm or Correct**:
- [ ] Correct — the permission ends, and the page says so
- [ ] Wrong — ask again right away, when the branch is changed
- [ ] Wrong — keep the permission for whatever branch is chosen
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

### SAME-001. Does a run that starts from finished documents get the new parts too?

**Assumption**: **Yes, for a PRD in several repositories.** Its start card gets the line saying where the repositories start from, its question about a missing repository also says how to clone it, and changing a base branch takes back a permission to merge there as well (MERGE-001).

**Depends on**: MERGE-001

**If they choose otherwise**: Those parts show only at the final review, and a start from finished documents stays as it is today.

**Why we think so**:
- The owner said of the redesign that "I have the same options that are in the same places".
- The two starts share one page, so a difference would have to be made on purpose.
- **Against:** the approved design draws only the final review.

**Confirm or Correct**:
- [ ] Correct — both starts get them
- [ ] Wrong — only the final review
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW
