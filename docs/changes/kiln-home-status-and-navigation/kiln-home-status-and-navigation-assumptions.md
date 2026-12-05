# Kiln Home Status and Navigation - Assumptions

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

**Last Updated**: 2026-12-03
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with the home screen's status and navigation changes. We're not waiting for answers. We're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

**Requirements** are in the [PRD](kiln-home-status-and-navigation-prd.md).

---

## Navigation and Exit Assumptions

### NAV-001. With no home screen running, does a run started in its own terminal go without All work?

**Assumption**: Yes. A run started with `kiln run` in its own terminal opens in its own tab. While a home screen that lists it is running, its pages show **All work**, leading to that home screen, and the header counts, whether they are in its own tab or opened from the home screen in that screen's tab. With none running, its pages have neither.

**If they choose otherwise**: All work on every run page, and pressing it with no home screen running starts one for the run's folder, a launch path no page has today.

**Evidence**: The brief approved 2026-12-02: "A run's page has an 'All work' link" and "every run has a way back". The owner: "wherever you're at, navigate back to this main screen", and of the two ways to start, "If you did a bunch of separate Kiln run statements, then it would just launch separate tabs… so I guess both are fine" (2026-12-02). A run started in its own terminal was not opened from a list, so with no home screen running there is nothing to go back to. When the home screen opens a run, Kiln already makes sure that run's Kiln is running rather than send the person to an address that no longer answers (Kiln Requirements Stages, 2026-11-23); an All work link with no home screen behind it would do just that.

**Researched**: 2026-12-02, second pass; same answer, one thing new: the same run page can show in either tab, so what decides is whether a running home screen lists the run, not which tab it is in. Tried: the owner's 2026-12-02 words and the brief; how the home screen opens, starts and stops runs; the Kiln Requirements Stages decision on opening a run; the run pages' header today; how comparable tools lead back to a dashboard. Not tried: the chat in which the brief was written.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — always show All work, and start a home screen when none is running
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

---

### EXIT-001. Is Exit Kiln in the header of every page, stopping whatever Ctrl+C would stop in the terminal that page's run was started from? — ⏳ PENDING (Ruled 2026-12-03 — we read your words; 90% confidence)

We read your answer as "put it on every page unless there is a downside I'm not seeing". We found none beyond the one the review named, so it is on every page now. Two parts your answer didn't mention still need your tick.

**Assumption**: Yes, as the brief asked. **Every page has Exit Kiln in its header, and no page has another.** It stops what **Ctrl+C would stop in the terminal that page's run was started from**:

| Page | What its Exit Kiln stops |
|---|---|
| The home screen, and any page of a run it started | The home screen and every run it started, together. None can be stopped alone |
| Any page of a run started with `kiln run` in its own terminal, in its own tab or the home screen's, or of a run whose home screen is no longer running | **That run alone.** A home screen that lists it keeps running, with the runs that home screen started |

Pressing it stops nothing. It opens the same short exit page everywhere, which names the runs that would stop. When one is working it offers **Exit after the current step** and **Exit now**.

A finished run's pages **lose the Exit Kiln button they have today**. The header's does the same thing.

**Why your 2026-12-03 answer didn't close this**: You asked "What's the downside to having it all the time?", said "They would be separate and equivalent ways to exit", and "If there's no downside, I would rather we do it."

The one downside is the one the review named: the same button stops one run on some pages, and the home screen with all its runs on others. The exit page names what stops before anything does, and we found no other downside. So a run started with `kiln run` now has Exit Kiln in its header, working or finished.

Still to confirm, because your answer didn't touch them: on a run the home screen started, the button stops **the home screen and all its runs, never that run alone**; and a finished run's **own button goes**.

**If they choose otherwise**: On a run the home screen started, the header's button would stop only that run, and exiting the home screen would be possible from the home screen alone. Or a finished run would keep its own button beside the header's.

**Evidence**: The brief approved 2026-12-02 asks for Exit Kiln as "the same button in the header of every page", opening "one short page whose heading says how many runs stop". The owner called the result "still just one web app" and said "I can't tell within a glance, super quickly and easily, what it's stopping and what it's not" (2026-12-02), and "It should only stop the processes that this instance of Kiln directly started."

Today Exit Kiln is offered only once every phase is done and no session is running; until then the page says "Ctrl+C stops Kiln now." Kiln After Delivery left it off the pages of a run in progress, and this reverses that. Exit now from the page interrupts a session exactly as Ctrl+C does, so the run picks up there next time.

Ctrl+C in the home screen's terminal already stops the home screen and every run it started, and Ctrl+C in a `kiln run` terminal stops that run. The button follows the same line, so there is one rule to learn.

**Researched**: 2026-12-03, after the review reply; the answer changed to the brief's. Tried: the reply and the wording it reviewed; the brief; when Kiln offers Exit Kiln today and what it says otherwise; what Ctrl+C stops in each terminal and how an interruption is recorded; Kiln After Delivery's Out of Scope. Not tried: nothing further found to try.

**Confirm or Correct**:
- [ ] Correct — Exit Kiln in every header, stopping what Ctrl+C in that run's terminal would stop, and no second button
- [ ] Wrong — on a run the home screen started, the header's button stops only that run
- [ ] Wrong — a finished run keeps its own Exit Kiln beside the header's
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟢 LOW

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. A stakeholder can still correct any of them.

### TRACK-001. Are the five steps named Source, PRD, Design, Plan and Build, with the reviews counted inside PRD and Plan?

**Assumption**: Yes. The steps are **Source, PRD, Design, Plan, Build**, each covering the stages below. A line is on the first step that isn't finished:

| Step | What it covers |
|---|---|
| Source | Bringing the source material in, or breaking an initiative into PRDs |
| PRD | The PRD draft, its refinement and the early review |
| Design | The technical design, its review and its refinement |
| Plan | The phase plan and the final review |
| Build | The phases and both audits, until the work is merged |

**If they choose otherwise**: Different labels on every line, or a review counted in another step, which moves the step a line shows as current. Giving each review a step of its own would make seven steps and a narrower track.

**Evidence**: The owner asked, 2026-12-02: "do we have at least a PRD? Have we done refinement of the PRD? Are we somewhere in the middle of the requirements phase?" The steps answer those questions in order. The owner clicked through a prototype with these five names and said "it works reasonably well", and the brief approved the same day names the same five, while saying the prototype's data and wording are placeholders. The points Kiln already records (PRD refined, design ready, final review made, requirements finished) each fall where one step ends and the next begins. The notes with the prototype list the names, and which stages each covers, as not final.

**Researched**: 2026-12-02, second pass; same answer, found nothing new that changes it; the names stay placeholders, easy to correct after release. Tried: the brief and prototype; the owner's 2026-12-02 words; the milestones Kiln records for the requirements stages; the order of the method's stages; how comparable tools show a pipeline's stages. Not tried: the chat in which the prototype was made.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — use these names and boundaries: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

---

### LIST-002. Is a finished build that only waits to be merged listed under Needs you?

**Assumption**: Yes: **Needs you**, marked **Ready to merge**, once every phase is built and any audit Kiln runs after them is done. Its sentence says so, and that its branch is not merged yet. The run's own page keeps its header, **PR ready for review**: that page knows its pull request, while the home screen reads only files and Git, and work built without Kiln may have none. While its run is working on it, in a merge, pull request or push session or waiting for a usage limit, it is under Working now. Otherwise it is under Needs you, marked Ready to merge, or saying where it stopped if Kiln stopped at Needs you, unless its state can't be read, which lists it under Idle. Like every Needs you line, it can't be set aside, so a pull request left open for weeks stays at the top until it merges. It moves to Finished by itself once merged.

**If they choose otherwise**: Idle with Set aside available, instead of Needs you marked Ready to merge with no Set aside. A pull request left open for someone else's review would then stay out of the top group.

**Evidence**: The owner kept Needs you first because "a run waiting on the person is stalled until they act" (2026-12-02). A finished build merges only on the person's press: Kiln 1.5.1's release notes (2026-11-26) say one press of **Merge with {agent}** merges each pull request in order, and "the press authorizes that delivery only". A running Kiln already reports a finished, unmerged run as waiting for the person, and a comparable multi-agent tool keeps work ready for review in one inbox with questions and failures. Pull requests here rarely wait: all of Kiln's last 30 merged within a day, so a line waiting weeks at the top is rare.

Against it: nothing the owner said covers this case directly. Kiln has kept this state calm on purpose: since 1.3.0 (2026-11-16) a finished feature whose pull request hasn't merged "stays **Complete**" instead of showing **Plan needs reconciliation**, and elsewhere in Kiln "Needs you" means Kiln stopped. So the line is marked **Ready to merge**, the next step, not a stop. And a pull request left open on purpose stays at the top with no way to set it aside.

**Researched**: 2026-12-02, third pass; same answer. New, all supporting: the release notes on the merge press and on a finished, unmerged run, and how a comparable tool groups finished work; nothing new from the owner. Tried: the owner's 2026-12-02 and 2026-11-21 words; the Kiln After Delivery criteria, the run page's header and that work's stakeholder review; Kiln's release notes; the decisions on delivering when audit loops run out and on completion waivers; how the home screen and a running Kiln report a finished run today; how long the owner's pull requests waited to merge; comparable multi-agent tools. Not tried: the chat in which the brief was written.

**Confirm or Correct**:
- [ ] Correct — Needs you, marked Ready to merge
- [ ] Wrong — Idle, where it can be set aside
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

### BILL-001. Should the warning before separate charges, and its tick, move into the card of the account that would be charged?

**Assumption**: Yes. With the spending card gone, **the account card of whoever would be charged** shows the warning and the tick, and only when the run can use a route billed separately from a subscription. It shows them **before Start**, and when a route set up part-way through **holds a run**. Today one route needs the tick: **Claude Code signed in with an Anthropic API key**, so in practice it is Claude Code's card. Which model each activity uses, and its fallbacks, stay on that activity's row in the plan.

**If they choose otherwise**: A separate short block under the account cards holds the warning and tick, instead of the paying account's card.

**Example**: A run whose Audits use Claude Code signed in with an Anthropic API key. Today the spending card lists every stage for every agent, then the API charge and the tick. After this change Claude Code's card, headed **Anthropic API**, says charges are separate, that Anthropic bills them, names Audits, and holds "Allow separate charges for this run." A run on subscriptions shows no such wording anywhere.

**Evidence**: The owner, 2026-12-02, of the spending card: "I don't really even understand what the heck it is", and "Even reducing it to one line, doesn't this section that's directly above it address it?" The section above it is the account cards. On 2026-11-29: "The only time that there is any budget approval is if you are not running on a subscription and if it is using API tokens", and "the important thing is that it warns you about that upfront".

Until 2026-11-29 the tick sat in Claude Code's account card; a build that day moved it into the spending card, and nothing the owner said asked for that. The owner invited a better idea for what only the spending card carries. This placement was proposed in reply and **has not been confirmed**.

**Researched**: 2026-12-02; still theirs. Tried: the owner's 2026-11-29 and 2026-12-02 words; the Kiln Cursor CLI and Ordered Fallbacks billing criteria; Kiln's account cards, the spending card, and which routes Kiln asks a tick for; where the tick has lived over time. Not tried: nothing further found to try.

**Confirm or Correct**:
- [ ] Correct — warning and tick in the paying account's card
- [ ] Wrong — keep one short spending section, shown only when a separately billed route exists
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟡 MEDIUM

---

### BILL-002. Does an account's card say nothing about one model Kiln can't use on it, leaving the reason to the plan row of the activity that chose that model? — ⏳ PENDING (Added 2026-12-03 — new question; 85% confidence)

**Assumption**: Yes. An account's card says **how that account is billed, and nothing about one model or one phase**. When Kiln can't use **one model** on an account it can otherwise use, the reason shows **once, on the plan row of each activity that chose that model**, where the row already says the choice is skipped.

A card says Kiln can't use the account only when that is true of **the whole account**, and it names no activity then either. The card of an account billed separately still names the activities that would be charged to it (BILL-001), since that is what the tick allows.

**Why your 2026-12-03 comment didn't close this**: The Cursor card in the mockup said "Kiln can't tell who pays for Sonnet in Cursor, so Phase 1 won't use it." You asked "Who said anything about Sonnet anyway?" and "what does a particular phase even have to do with that?", and whether a criterion was "specifically trying to make a statement like that work".

One was. When this PRD took the spending card away, it required that a route Kiln can't use says why in its account's card. That criterion now rests on the answer above, and the sentence is gone from the card.

**If they choose otherwise**: The account's card would also list each model Kiln can't use on it, and the activities that fall back because of it, as the mockup did.

**Example**: Phase 1's choices are Codex, then Cursor CLI with Composer 2.5, then Cursor CLI with Sonnet. Kiln can tell who pays for Composer 2.5 on a personal Cursor Pro plan, and can't for Sonnet. Phase 1's row says of its third choice "Skipped. Kiln can't tell who pays for this model in Cursor." The Cursor card shows the account, its plan and its usage, and mentions neither Sonnet nor Phase 1.

**Evidence**: The statement is real behaviour, not a slip in the drawing. Kiln uses a Cursor model only when it can tell who pays for it, today two models on a personal Pro plan, and today's spending card lists every other chosen model beside the stage that chose it.

The owner said of that card, 2026-12-02: "It's got this huge wall of text" and "doesn't this section that's directly above it address it?" A line for each such model in each account's card would bring part of it back. Each activity's row already says which choices are skipped and why.

**Researched**: 2026-12-03, after the review reply. Tried: the reply; the billing cards mockup; which Cursor models Kiln can use and the reason it gives for the rest; how today's spending card shows a route Kiln can't use; the Kiln Cursor CLI and Ordered Fallbacks billing criteria. Not tried: nothing further found to try.

**Confirm or Correct**:
- [ ] Correct — the reason for one model is on the activity's row only
- [ ] Wrong — the account's card also lists the models Kiln can't use and what falls back
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| LIST-001 | A PRD whose files can't show whether it was built is listed under Idle with its five steps, Open and Set aside, until someone sets it aside | 2026-12-03 | Confirmed in the stakeholder review returned 2026-12-03. PRD AC-GROUP-01, AC-TRACK-03, AC-ASIDE-01 |
| BILL-001 (part) | Cursor CLI gets an account card like Claude Code's and Codex's, holding what the spending card showed for it: account, plan, usage reading and the billing at its last launch | Answered 2026-12-02 | The owner, 2026-11-28: "the Cursor CLI should be supported in as similar a way as possible to how we already support Claude Code and Codex". Cursor CLI never needs the tick: Kiln refuses its separately billed routes as unusable. PRD AC-BILL-04 |
| SCOPE-001 | The home screen's controls (Set aside, Put back, Fetch, and the exit choices) have commands, and a command lists the home screen's lines with what each allows now; opening a line stays in the browser | Written up 2026-12-02 | Follows from the owner's rule that a bot can do what a person can click: "there is no human only thing in here either… the same option needs to be exposed to the CLI interface so that bots can do it as well" (2026-11-02); "make sure that any of the options that you can click on these screens are command line options" (2026-11-18). Kiln After Delivery's SCOPE-002 was written up from the same rule. PRD AC-CLI-01, AC-CLI-02 |
| TRACK-001 (part) | Every line shows the five steps, the folded Finished and Set aside lines included | Answered 2026-12-02 | The brief the owner approved 2026-12-02: "Every line shows the same five steps (Source, PRD, Design, Plan, Build)" and "a five-step track on every line". PRD AC-TRACK-01 |
| SET-001 | Every line known not to be working or waiting for the person has Set aside: those under Idle, Ready to start and Not ready yet, source material included | Answered 2026-12-02 | The brief the owner approved 2026-12-02: "A line that is not running has a Set aside button… A line that is working or waiting for the person has no Set aside." A line whose run's state can't be read may be running, so has none. PRD AC-ASIDE-01 |
