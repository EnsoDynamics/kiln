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

**Technical details** are documented in the [Technical Design Document](kiln-fast-track-technical-design.md).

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

### SWITCH-002. When a person switches a run to Fast while it is paused at the early stakeholder review, does Kiln stay paused until they continue?

**Assumption**: **Yes: switching to Fast while paused at the early stakeholder review updates the track, swaps to Fast's audit limits, clears any open track notice, and keeps the run paused until the person continues or sends feedback**, applying Fast from the next stage to start — whether switched via **Switch to Fast**, **Go back to Fast**, Settings, or the terminal. While paused at that review, the Settings tab's **Early stakeholder review** row keeps its live state (**Waiting for you now**) rather than reading **Skipped on Fast**.

**If they choose otherwise**: Pressing **Switch to Fast** or **Go back to Fast** on the early-review banner (or any switch to Fast at the early review) leaves the early review immediately and starts the next Fast stage without a second click.

**Example**: You started from a brief on Full, and Kiln paused at the early stakeholder review with the **Fast is recommended for this PRD** banner open. You press **Switch to Fast**. Kiln switches the run to Fast, updates the summary and audit limits, closes the banner, and stays on the early review page (showing **Waiting for you now** on **Early stakeholder review** in Settings) so you can still send feedback, turn **Final stakeholder review** on, or adjust audit limits before pressing **Continue the requirements** to start the next Fast stage.

**Why we think so**:
- Standing `AC-SETTINGS-01` (Kiln Follow Your Run UI) states *"A change made during a run applies to what hasn't started"*, and Kiln's product owner ruled on 2026-12-04: *"The next phase that it starts should honor that setting."*
- `AC-LIVE-01` states that pressing **Switch to Fast** moves the run to Fast from the next stage rather than abandoning the current pause.
- The Settings tab has no Save button (every change saves right away): leaving the early review immediately on a track switch would yank the person off Settings before they can turn **Final stakeholder review** on or adjust Fast's audit limits.
- Keeping **Early stakeholder review** on **Waiting for you now** while the review is actively paused keeps the Settings tab truthful about the live state.
- **Against:** the product owner was not asked about this case and did not comment on the mid-run banners on 2027-01-01; someone returning to a run that moved to Full unexpectedly may expect **Go back to Fast** or **Switch to Fast** on the banner to resume in one click.

**Researched**: 2027-01-02; brief, approved prototype, prior Kiln PRDs and validated assumptions, Kiln settings/review engine code, installed Enso Method (raw 2027-01-01 prototype chat transcript not in repo).

**Confirm or Correct**:
- [ ] Correct — stay paused at the early stakeholder review until the person continues or sends feedback (keeping **Waiting for you now** in Settings)
- [ ] Wrong — leave the early review immediately and start the next Fast stage when switching to Fast there
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

### AUDITS-001. On a Fast run where someone raises delivery audits above 1 and turns test audit on, does a test-audit code change still run an unused delivery audit loop?

**Assumption**: **Yes: on a Fast run, the track sets the starting audit limits (1 delivery, 0 test, or saved Fast defaults / Track-line counts), and Kiln's existing audit-loop rule continues to govern started runs uniformly.** When someone raises **Max delivery audit loops** above 1 and enables **Max test audit loops**, if the test audit changes implementation code while a delivery audit loop is still unused, Kiln runs another delivery audit (up to the configured limit) before finishing. On Fast's default 1 delivery audit loop (even if test audit is enabled), no second delivery audit runs because the 1 delivery loop is already used.

**If they choose otherwise**: On a Fast run, once the test audit runs, Kiln skips any further delivery audit even when delivery audit loops remain unused and the test audit changed implementation code, matching the manual Enso Method's Fast rule.

**Example**: You run a Fast PRD and set **Max delivery audit loops** to 2 and **Max test audit loops** to 1 (or start from a Track line naming `up to 2 delivery audits and a test audit`). Delivery audit 1 of 2 passes cleanly. Test audit 1 of 1 fixes a small bug in runtime code. Kiln uses Delivery audit 2 of 2 to verify that fix before opening the pull request. If you chose otherwise, Kiln would open the pull request immediately after Test audit 1 without using the second delivery loop.

**Why we think so**:
- Kiln's product owner (2027-01-01): *"If you do use Kiln, Kiln can then do those settings for you"* and *"You could still basically override them if need be"* — describing Fast in Kiln as setting a run's starting audit limits rather than introducing a separate audit state machine.
- The approved brief states: *"That track only sets the audit limits the run starts with, and they can be changed in Settings, as on any run."*
- Standing `AC-LAST-02` and `AC-LAST-03` (`kiln-deliver-when-audit-loops-run-out`) define Kiln's uniform audit-loop rule once a run has started: re-running delivery audit only when a test audit changes implementation code and a delivery audit loop remains unused.
- **Against:** the released Enso Method (`using-the-enso-method` and `test-audit`) says completing `test-audit` on Fast finishes the PRD without needing another delivery audit, and hand-run Fast PRDs on the home screen (`AC-HOME-02`) follow that Track-line rule.

**Researched**: 2027-01-02; brief, approved prototype, prior Kiln audit PRDs, Kiln audit workflow code, installed Enso Method (raw 2027-01-01 prototype chat transcript not in repo).

**Confirm or Correct**:
- [ ] Correct — keep Kiln's existing audit-loop rule once a run starts (using an unused delivery audit loop if a test audit changes implementation code)
- [ ] Wrong — skip any further delivery audit on Fast once the test audit runs, even if delivery loops remain unused
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

### HOME-001. On a computer whose installed Enso Method does not support Fast yet, how does the home screen show a hand-run Fast PRD?

**Assumption**: **For a hand-run (unstarted) Fast PRD still in requirements, the home screen reports Next step unknown** with the last fact established from the repository and the reason `"This PRD is on Fast, which requires updating the installed Enso Method."`, omitting the skill name and next-step highlight rather than asking for Full-only stages.

**Once all phases are closed, the home screen and hand-run pickup still honor the PRD's Fast Track line for audits** (1 delivery audit and Test audit skipped unless the Track line adds more), matching finished-documents builds whose audit limits come from the PRD itself. (A started Kiln run on Full still follows its own run record.)

**If they choose otherwise**: Either (a) the home screen evaluates a hand-run Fast PRD's requirements progress along Full on an un-updated computer (showing Full's next stage, such as `technical-design-overview`), or (b) the home screen also falls back to Full's audits once phases are closed, asking for a clean delivery audit and a test audit instead of **Ready to merge**.

**Example**: A teammate creates a Fast PRD (`**Track:** Fast (recommended).`) on an updated computer, finishes PRD review and design review, and pushes the branch. On another computer whose installed Enso Method predates Fast, the home screen shows **Next step unknown** (*"This PRD is on Fast, which requires updating the installed Enso Method."*) instead of falsely asking for `technical-design-overview`. Once all phases and the one Fast delivery audit's completion phases are closed, the home screen reads the PRD's Track line directly and shows **Needs you · Ready to merge** (Delivery audit done, Test audit skipped).

**Why we think so**:
- Stakeholder feedback (2026-12-08, `NEXT-002` / `AC-NEXT-07`): *"I would rather say 'unknown' than make a guess if the guess is not pretty confident."*
- `AC-HOME-01` requires never asking for Full-only stages on a Fast PRD, and standing `AC-HAND-03` requires unknown lines to make no promise that Start contradicts.
- For audits once phases are closed, the product owner's 2027-01-01 brief states *"it has to know a PRD on Fast needs one delivery audit and no test audit, or it will keep asking for more"*; `kiln-home-next-step` keeps build, audit, and merge facts usable independent of the method plan, and finished-documents builds read Fast's starting audit limits directly from the PRD itself.
- **Against:** `AC-METHOD-04` says Kiln runs on Full when the installed method defines no Fast track, and standing `AC-NEXT-02` says a home line reflects what a session started on this computer would run.

**Researched**: 2027-01-02; brief, approved prototype, prior Home and hand-run pickup PRDs and 2026-12-08 stakeholder feedback, Kiln home scan/audit code, installed Enso Method (raw 2027-01-01 prototype chat transcript not in repo).

**Confirm or Correct**:
- [ ] Correct — show **Next step unknown** during requirements (stating Fast requires updating the installed Enso Method) and still honor the PRD's Fast Track line for audits once phases are closed
- [ ] Wrong — evaluate a hand-run Fast PRD along Full during requirements on an un-updated computer (showing Full's next stage)
- [ ] Wrong — also fall back to Full's audits once phases are closed on an un-updated computer
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| SWITCH-001 | Switching tracks while a requirements stage is already running lets that stage finish first and applies the new track at that stage boundary | Answered 2027-01-02 | Product owner ruling (2026-12-04): *"The next phase that it starts should honor that setting"*, carried into standing `AC-SETTINGS-01` (Kiln Follow Your Run UI PRD); recorded in `AC-TRACK-05` and Technical Design §Switching Tracks and Mid-Run Banners |
| UI-001 | Shared screen parts outside the PRD's Design to Build list keep their existing look (Track header item only on finished-documents start page and run page; Not on Fast Models row only on active PRD start/run pages) | Moved to design 2027-01-02 | A build choice: Technical Design §Design Decisions |
