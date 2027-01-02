# Kiln Fast Track - Assumptions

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

**Last Updated**: 2027-01-02
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Fast Track](kiln-fast-track-prd.md). We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### DEFAULTS-001. Does Save as my defaults on Fast store Fast's own audit-loop defaults separately from Full's?

**Assumption**: **Yes: saving defaults while on Fast stores Fast's own starting audit-loop limits separately from Full's**, leaving Full's saved audit-loop defaults untouched. Fast allows saving **0** for the test audit (so a person can restore **0** after saving a higher number), while **0** for the delivery audit stays per-PRD only and is never saved as a default.

Track-independent settings (how many phases run at once, resume after a usage limit, keep awake) stay shared across both tracks. **Go back to my defaults** on Fast restores Fast's defaults rather than Full's, and **Final stakeholder review** on Fast stays per-PRD, always starting on **Carry on without me**.

**If they choose otherwise**: Fast always starts at **1** delivery audit loop and **0** test audit loops on every new PRD, **Save as my defaults** on Fast saves only the shared settings (without storing separate Fast audit defaults or showing "These are your defaults for Fast."), and **Go back to my defaults** on Fast restores only those shared settings while resetting audits to 1 / 0.

**Example**: A person who wants every Fast PRD to start with **2** delivery audit loops and **0** test audit loops sets **Max delivery audit loops** to 2 on a Fast PRD and presses **Save as my defaults**. Future Fast PRDs start at 2 delivery / 0 test (and **Go back to my defaults** on Fast returns to 2 / 0), while Full PRDs still start at 4 delivery / 4 test.

**Why we think so**:
- Kiln's product owner (2027-01-01): *"If we had a full PRD that, in theory, somebody reviewed the whole stakeholder review package in detail and said to go, I feel like it should default to 4 for that"* — ruling out overwriting Full's saved audit defaults when saving defaults on Fast.
- Kiln's product owner approved the prototype on 2027-01-01 (*"Okay, I think it looks good now"*; *"as far as the Kiln UI goes, we're square"*), whose Fast Settings screen opens with `"These are your defaults for Fast. A change saves right away, for this PRD only."` and stores Fast's audit limits separately from Full's.
- Keeping **0** delivery audit per-PRD only honors the product owner's 2026-12-22 ruling that a `0` audit limit is never accidentally saved across every new PRD, while allowing **0** for Fast's test audit matches Fast's built-in starting default approved on 2027-01-01.
- **Against:** on 2027-01-01 the product owner spoke of changing Fast's audit limits as per-PRD overrides (*"You could still basically override them if need be"*) and did not explicitly ask for separate saved Fast defaults; on 2026-12-22 they also confirmed no separate Saved Settings page and that a `0` audit limit stays per-PRD (a ruling made before Fast track introduced `0` test audit loops as a starting point).

**Researched**: 2027-01-02; brief, approved prototype, prior Kiln PRDs and validated assumptions, Kiln settings/CLI code, installed Enso Method (raw 2027-01-01 prototype chat transcript not in repo).

**Confirm or Correct**:
- [ ] Correct — save Fast's audit-loop defaults separately from Full's (with 0 allowed for Fast's test audit only)
- [ ] Wrong — keep Fast starting at 1 delivery / 0 test and save only shared settings
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

### SWITCH-001. When a person switches tracks while a requirements stage is already running, does the running stage finish first?

**Assumption**: **Yes: switching between Full and Fast while a requirements stage is already running lets that stage finish first, and applies the new track at that stage boundary** — governing whether Kiln pauses for a review, which next requirements stage runs, and the build's audit limits.

**If they choose otherwise**: Switching from Full to Fast while a Full-only stage (such as full PRD refinement or design refinement) is currently running stops that stage immediately and discards or hands off its in-progress edits so Fast's shorter stage starts right away.

**Example**: A run started on Full from a brief, drafted a PRD that recommends Fast, and has already started **Refine the PRD**. Five minutes later, the person presses **Switch to Fast** on the run page banner. **Refine the PRD** finishes its current stage, and Kiln then skips the early stakeholder review, technical design overview, design refinement, final stakeholder review and test audit.

**Why we think so**:
- Kiln's product owner (2026-12-04, on changing settings mid-run): *"The next phase that it starts should honor that setting."* Every mid-run setting in Kiln follows that same rule — running work finishes on what it started with, and changes apply to what has not started yet, avoiding interrupted sessions and half-written worktree files.
- The prototype's mid-run Fast offer banner (shown 2027-01-01 without comment) lists only subsequent skipped stages (*"Fast would skip both stakeholder reviews, the technical design overview, design refinement and the test audit. The build would start without waiting for you."*), not stopping the running PRD refinement stage.
- **Against:** the product owner did not comment on the two mid-run banners on 2027-01-01, and clicking **Switch to Fast** minutes after full PRD refinement starts still lets that stage finish before Fast skips the remaining stages and audits.

**Researched**: 2027-01-02; brief, approved prototype, prior Kiln PRDs and briefs, Kiln engine/settings code, installed Enso Method (raw 2027-01-01 prototype chat transcript not in repo).

**Confirm or Correct**:
- [ ] Correct — let the running stage finish, then apply the new track at that stage boundary
- [ ] Wrong — stop a Full-only stage right away when switching to Fast
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟡 MEDIUM

---

### UI-001. Do shared screen parts outside the PRD's Design to Build list keep their existing look?

**Assumption**: **Yes: the new Track header item and the Fast Models row state appear only on the screens the PRD's Design to Build section names (the start page on finished documents and the run page, with their tabs).** The page header on the individual session page and the missing-folder page keeps its existing look without a Track item, and the Models table on the global Model Defaults page (which has no active PRD) and the missing-folder setup panel keeps **Refining the design** unchanged.

**If they choose otherwise**: Also show **Track** in the page header on the individual session page (and the missing-folder page), and show **Not on Fast** on the missing-folder setup panel when a missing-folder run was interrupted during Fast requirements.

**Example**: Opening a running phase's individual session log shows Repository, PRD folder, and Branch in the header as today, while the main run page and the finished-documents start page show **Track** beside them.

**Why we think so**:
- The PRD's `## Design to Build` section and AC-CARD-03 / AC-PLAN-02 name only the start page (finished documents), the run page, and the Settings, Plan, and Models tabs on those pages; the individual session page, missing-folder page, and global Model Defaults page are not named or mocked.
- The global Model Defaults page sets computer-wide defaults across all PRDs rather than one Fast PRD, so **Refining the design** must remain editable there.
- **Against:** the individual session page shares the same top header bar as the run page, so showing Track there too would keep the header identical when drilling into a session log.

**Researched**: 2027-01-02; PRD Design to Build section, mockups 1.1–2.3, and Kiln's page header and Models table views.

**Confirm or Correct**:
- [ ] Correct — keep the individual session page, missing-folder page, and global Model Defaults page unchanged
- [ ] Wrong — also show **Track** on the individual session page (and missing-folder page)
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟢 LOW
