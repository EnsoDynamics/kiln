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

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Home Next Step. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Validated Assumptions table is a business assumption.

**Technical details** are in the [Kiln Home Next Step technical design](kiln-home-next-step-technical-design.md).

---

## The Line

### LINE-001. Does an Idle line still say when its run is paused, waiting for Start, held for an exit, or can't be read?

**Assumption**: Yes: only **"Not running" goes**. An Idle line whose run is **paused**, **open with Start not yet pressed**, **held until the home screen exits** (today "Step finished · ends when the home screen exits", once you choose Exit Kiln's "Exit after the current step"), or **can't be read** ("Kiln can't read its state") still says so beside its buttons, in the words it has today.

The design you accepted on 2026-12-08 takes the state badge off an idle line because **the Idle heading already says it**. That reason covers "Not running" only. The prototype you approved that day draws **no Idle line in any of the other four states**.

Those four are on the home screen today, from your review of it on 2026-12-02, and the prototype you clicked through then ("it works reasonably well") drew a paused line with a **Paused** badge. A line Kiln **can't read may in fact be working**: Kiln still has the run open but gets no answer from it, and the line gives the address of the run's own page.

This **narrows what you said**, so it is yours to check. The mockup's Order Export Rules line shows a paused one, and its Coupon Limits line one Kiln can't read.

**If they choose otherwise**: no Idle line shows a state. A paused run, one waiting for Start and one Kiln can't read look the same as one that is not running until the line is opened.

**Researched**: 2026-12-08 (two passes; the second found nothing new); Kiln's code and tests for an Idle line's states, the approved brief and prototype for this change, the brief, prototype, PRD and assumptions of Kiln Home Status and Navigation, the home screen criteria of Kiln Requirements Stages, the registers of Kiln Pause Now, Build Preflight, Accounts and Usage, Continue Added Phases, Find Repositories Anywhere, Multi-repo Delivery and v1, the roadmap and design documents, the README, commit messages. Untried: the owner's own chat transcripts (no read access)

**Confirm or Correct**:
- [ ] Correct — only "Not running" goes; the other four states still show
- [ ] Wrong — no Idle line shows any state
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

## The Next Step

### NEXT-003. Does a run waiting for a usage limit lead with "Waiting for usage"?

**Assumption**: Yes. A line under Working now whose run waits for a usage limit leads with **Waiting for usage** in place of **Running now**, the lead a working line has in this change, then the skill of the step the wait interrupted, and the word "then" with the skill of the step after it. That step's tip says Waiting for usage. It keeps the working line's look: a green outline, and nothing moves. Beside its buttons it still says which limit it waits for and when that resets.

Kiln's run pages, built for usage limits on 2026-10-29, already call this state **Waiting for usage** in a run's header, with a clock and no spinner. Kiln Usage Limit Recovery's criterion for its waiting screen, written 2026-10-29 and built, says that screen "never claims work is running while it still waits". A run shows as working again only once it resumes. Nor is there a session for you to start: the line is under Working now, and when the limit resets Kiln goes on by itself. The mockup's Invoice Email Wording line shows it.

Against it: the brief you approved on 2026-12-08 says "A line Kiln is working on says **Running now** and the skill it is running", and a waiting run is listed under Working now. The prototype you approved that day leads every working line that way, but draws no waiting run.

**If they choose otherwise**: it leads with **Running now** like any working line, its tip saying Running now; or with **Next session runs**, the lead most unfinished lines have in this change, and the interrupted step, with no "then" and no skill after it, its tip saying Next.

**Researched**: 2026-12-08 (one pass); the approved brief, prototype and design canvas for this change; the brief, PRD, register, design and phases of Kiln Home Status and Navigation; the PRD, register and history of Kiln Usage Limit Recovery; Kiln Pause Now's PRD; the run pages' code; earlier archives of Kiln's screens and product notes. Untried: the design-canvas chat and the brief's chat (not in the repository)

**Confirm or Correct**:
- [ ] Correct — "Waiting for usage", the interrupted step and the one after it
- [ ] Wrong — "Running now", like any working line
- [ ] Wrong — "Next session runs" and the interrupted step, tip "Next"
- [ ] Wrong — different approach: _______________

**Confidence**: 65% | **Impact**: 🟢 LOW

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### READ-002. Does a line Kiln delivered stay Ready to merge, its audits done, when someone pushes a fix to its branch afterwards?

**Assumption**: Yes. Once Kiln has delivered a run, its line stays under Needs you as **Ready to merge**, with the delivery audit and the test audit drawn done, even after someone pushes a fix to its branch, such as one made while reviewing the pull request. It does **not** go back to naming the delivery audit as next. A phase added to the plan is different: Kiln audits again when it continues the run, so the line shows the audits to come. The mockup's Delivery Slot Booking line shows such a line, Ready to merge with both audits done; nothing on it differs after such a push.

Today's home screen does this. On 2026-11-18 you ruled that at its loop limit Kiln delivers **without auditing again**, and the PRD written from that ruling says "The pull request is where that work is reviewed." On 2026-11-21 you approved a merge session that may "fix failures caused by the merge or by the delivery's own work, and push again" with **no new audit**, and said you would "just close Kiln and say, 'Hey, go merge PR number 20 and solve anything that's needed.'" A fix made in that review is part of it.

Against it: run by hand, the Enso Method runs a fresh delivery audit after any change to what was built, so here a line Kiln delivered and one built by hand part ways. On 2026-12-02 you said of work started in Kiln or by hand: "Ideally, it shouldn't matter."

**If they choose otherwise**: a fix pushed after delivery takes the line out of Ready to merge. It moves under Idle, names the delivery audit as next, and its audits are drawn to come.

**Researched**: 2026-12-08 (two passes; the second found nothing new); the approved brief for this change; the brief and register of Kiln Home Status and Navigation; the PRDs and registers of Kiln Deliver When Audit Loops Run Out, After Delivery, Continue Added Phases, Completion Audits, Completion Waivers and Method-Neutral Audits; the registers of Kiln's other PRDs; the roadmap, the architecture principles and the README; the method's audit skills; Kiln's home code and its check that audit evidence is current; git history; the changelog. Untried: the owner's own chat transcripts (no read access)

**Confirm or Correct**:
- [ ] Correct — it stays Ready to merge, its audits done
- [ ] Wrong — a later fix takes it out of Ready to merge and names the delivery audit next
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

### TRACK-002. Is a step that was skipped, or is turned off, drawn like a step to come, with its tip saying why?

**Assumption**: Yes: a step the work went past without running, and an audit turned off in the PRD's settings, are **drawn faint like a step to come**, never filled and never named as next. The tip says **Skipped** and why: "The method doesn't run it for this PRD." or "Turned off in this PRD's settings."

The design you approved on 2026-12-08 has three looks, done, next and to come, and draws no skipped step. Two cases need one: a PRD built **without a technical design**, and a PRD whose **audits are turned off**. Filling it is out: you said "If it's done, you should be able to tell that from the bar below it." in the design rounds of 2026-12-07 and 2026-12-08, recorded in the brief you approved on 2026-12-08.

That leaves faint or a look of its own. On 2026-12-04 you approved skipped steps on a run's pages **struck through and marked "skipped"**, where there is room for the word. A bar on the home screen is too small to strike through, and you asked for no key in the same rounds ("I feel like it should be kind of self-explanatory"), so we chose faint, with the run pages' word in the tip. The mockup's Footer Links, Checkout Button Wording and Kiln Cursor CLI lines show it.

**If they choose otherwise**: a skipped step gets a look of its own on the track, such as a dashed outline, and can be told from a step still to come without opening its tip.

**Researched**: 2026-12-08 (two passes; the second found nothing new); the approved brief, prototype and design canvas for this change; the briefs, registers and designs of Kiln Optional Steps, Optional Implementation Steps, Home Status and Navigation, Requirements Stages and Phase Progress Steps, and earlier mockups; Kiln's track code and its words for a skipped step; the method's rules for skipping a step; the README; the changelog and commit messages; how build tools show a skipped job. Untried: the owner's own chat transcripts (no read access)

**Confirm or Correct**:
- [ ] Correct — faint like a step to come, and the tip says Skipped and why
- [ ] Wrong — a look of its own, such as a dashed outline
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

### PHASE-002. What does a Finished line link when every phase was cancelled before any was built?

**Assumption**: It says how many phases were cancelled, for example “0 phases built, 2 cancelled”, and identifies where the cancellation reached the shared branch. If a pull request carried it there, the link opens that pull request. Otherwise the line identifies the commit, with a link when its address is known. A plan with any built phase still points to its build.

The approved brief asks for the pull request or commit on a Finished line. Its example and the earlier cancellation ruling (PHASE-001) cover a plan with eleven phases built and one cancelled. Neither shows a plan that delivered no build. The cancellation gives that line a change a person can inspect.

**If they choose otherwise**: the line still gives the counts, but omits the date and reference because it delivered no build.

**Depends on**: PHASE-001

**Researched**: 2026-12-08. Checked the approved brief and prototype, PHASE-001 and the October 31 cancellation it records, and the earlier home criteria for Finished work. The source discussion for a fully cancelled plan was unavailable.

**Confirm or Correct**:
- [ ] Correct — show where the cancellation reached the shared branch
- [ ] Wrong — show the counts alone
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| PHASE-001 | A phase with a `**Cancelled:**` line is out of its plan: never built, never next, never started; a plan whose other phases are built is finished, its Finished line saying "11 phases built, 1 cancelled" | Answered 2026-12-08 | The owner, 2026-10-31, ending Kiln Continue Added Phases with its phase 9 prepared: "let's not launch any more phases or audits. So let's wrap the whole thing up and commit, push, and merge to develop." The phase's document has carried a `**Cancelled:**` line since, the only one in the repository. The owner approved the prototype on 2026-12-08 ("All right, I think it's good now."), which lists that PRD under Finished as "11 phases built, 1 cancelled". Kiln only reads the line; a rule for it is proposed to the Enso Method on its own. Leaving the phase off the track of a plan still in progress follows from the rule. In the PRD: AC-READ-01, AC-READ-03, Out of Scope |
| NEXT-002 | While Kiln hasn't read the method's plan, a line with no Kiln run to name its next requirements stage keeps "Next session runs" with no skill, says in plain words where the work stands, as in "The step after the PRD draft.", and then, more quietly, why | Written up 2026-12-08 | The team's call, one sensible answer given the owner's words on 2026-12-07, reporting on the home screen and recorded in the brief he approved on 2026-12-08: "I'd like it to be more explicit about, 'Hey, here is the exact next step,'" and "It doesn't necessarily have to be the exact skill name, although it could."; and of a line that said only where the work stood, "it's saying 'phase plan of 1 written,' which I don't really know what that means." Weighed: leading with "Stands at" and the documents written ("PRD written. Kiln continues from there."), the kind of wording he didn't understand; and saying only that the next step shows once the plan is read, which drops the step he asked for. In the PRD: AC-NEXT-07 |
| LINK-001 | Finished lines find their pull request or landing commit from local evidence | Moved to design 2026-12-08 | [Finding the build’s landing commit](kiln-home-next-step-technical-design.md#finding-the-builds-landing-commit) covers merge, squash, rebase and repaired closures. |
| READ-001 | Repository documents and scoped commits identify hand-run stages and current audits | Moved to design 2026-12-08 | [Reading the method and the repository](kiln-home-next-step-technical-design.md#reading-the-method-and-the-repository) covers plan rows, history and intake. [Phase membership and audit decisions](kiln-home-next-step-technical-design.md#phase-membership-and-audit-decisions) defines currentness. |
| TRACK-001 | The five bars keep the widths drawn, PRD 4, Technical design 5, Review & plan 2.4, Build 8, Audits 3, not measured from recorded runs | Answered 2026-12-08 | The owner reads the track as time ("which is how I tend to read it", design rounds of 2026-12-07 and 2026-12-08), corrected three earlier versions to these widths, and approved the prototype drawn with them on 2026-12-08: "All right, I think it's good now, so we should bring this to the next step." The brief he approved still lists checking them against real runs as open, with "as drawn" its proposed default; nobody has asked for the check. In the PRD: AC-PATH-06, Out of Scope |
| LINE-002 | A Set aside line is a whole line, with its next step, its track and Put back | Answered 2026-12-08 | The brief the owner approved on 2026-12-02 ("I think this looks good now, so I guess we should continue to build it.") has "a five-step track on every line", with Finished and Set aside folded at the bottom. The one he approved on 2026-12-08 keeps "a track on every line" and takes it off Finished lines only. The approved prototype's short Set aside line is a shortcut in the drawing. In the PRD: AC-PATH-01, Design to Build |
| NEXT-001 | A Not ready yet line names its one step left in today's words: a step the person takes follows "Next step", and writing the intake record leads with "Next session runs" `requirements-intake` | Written up 2026-12-08 | The team's call, one sensible answer: a commit or a pull is the person's own step, and writing the intake record is the `requirements-intake` session a person running the method by hand would name. Its Source material mark is next, the first step not done, and its tip names the skill only when the line leads with one. In the PRD: AC-NEXT-06, AC-PATH-03, AC-PATH-08 |
