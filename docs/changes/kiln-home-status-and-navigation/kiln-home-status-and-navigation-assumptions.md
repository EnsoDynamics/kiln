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

**Last Updated**: 2026-12-02
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with the home screen's status and navigation changes. We're not waiting for answers. We're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

**Requirements** are in the [PRD](kiln-home-status-and-navigation-prd.md).

---

## Home Screen List Assumptions

### LIST-001. Is a PRD whose files can't show whether it was built listed under Idle with its steps, until someone sets it aside?

**Assumption**: Yes. A PRD with nothing showing whether it is finished (no Kiln run, no phase plan, no refinement or feedback round part-way through, no documents on an unmerged branch) is **under Idle**, like any PRD that isn't running. Its line has **its five steps**, a sentence naming the documents it has and saying Kiln continues from there, how long ago they last changed, and **Open** and **Set aside**. That covers a PRD built in a single session and **a PRD someone is working on by hand between sessions**, whose files look the same. A built one leaves the list with **one press of Set aside**, and stays out.

**If they choose otherwise**: They would go in a folded list of their own at the end, without steps, saying Kiln can't tell whether each was built, as today's home screen does. In a repository where PRDs are refined and then left until later, that list would hold most of the work waiting there, out of sight.

**Example**: `docs/changes/kiln-needs-you-handoff/` in Kiln's repository has a PRD and a technical design, no phase documents, and was built in one session. A PRD whose design someone finished by hand yesterday has the same files. Both are under Idle with PRD filled and Design marked as the step they are on, saying "PRD and technical design written" and that Kiln continues from there. The person sets the built one aside once.

**Evidence**: The brief approved 2026-12-02 says "Every line shows the same five steps" and "How the work was started does not show", and gives Set aside to "Work Kiln can't know is abandoned". The owner asked of work started by hand, "where is it at?", and said "Kiln should just be able to pick up from wherever you left off" (2026-12-02). The prototype the owner clicked through has no such folded list.

How such PRDs divide differs by repository. Where PRDs are refined and then left until later, most of them are refined, unbuilt and untouched for weeks. In Kiln's own repository all 9 were built. The files can't tell the two apart: the method marks a build done in one session nowhere reliable, and very few PRDs carry a closing line. Showing a built PRD costs one press; folding away paused work hides it. Kiln's repository is cleared in 9 presses, about a minute, once.

Against: the owner, 2026-12-02: "There's a bunch of stuff in it that is outdated at this point. Most of these things, I think, are PRDs that are already completed, but they're still showing up here." Built work with a phase plan now leaves the list by itself, under Finished, but a PRD built in one session stays under Idle until it is set aside.

**Researched**: 2026-12-02, third pass; same answer, and the last pass found nothing new from the owner, so it is done. Tried: the owner's 2026-12-02 words, and anything said after 2026-11-23 about old or finished PRDs on the home screen; the Kiln Requirements Stages brief and canvas (2026-11-23), and the entry and criterion behind today's folded list; Kiln's own home-screen reading of several repositories; such PRDs across those repositories, with what each leaves behind once built (closing lines, status lines, initiative lists, session and refinement files); the method's rule for when a phase plan is written. Not tried: the chat in which the brief was written.

**Confirm or Correct**:
- [ ] Correct — under Idle with their steps, each built one set aside once
- [ ] Wrong — a folded list of their own at the end, naming the documents each has, with no steps
- [ ] Wrong — different approach: _______________

**Confidence**: 65% | **Impact**: 🟡 MEDIUM

---

## Navigation and Exit Assumptions

### NAV-001. With no home screen running, does a run started in its own terminal go without All work?

**Assumption**: Yes. A run started with `kiln run` in its own terminal opens in its own tab. While a home screen that lists it is running, its pages show **All work**, leading to that home screen, and the header counts, whether they are in its own tab or opened from the home screen in that screen's tab. With none running, its pages look as they do today, with neither.

**If they choose otherwise**: All work would be on every run page, as the brief words it. Pressed with no home screen running, it would start one for the run's folder, which no page of Kiln does today.

**Evidence**: The brief approved 2026-12-02: "A run's page has an 'All work' link" and "every run has a way back". The owner: "wherever you're at, navigate back to this main screen", and of the two ways to start, "If you did a bunch of separate Kiln run statements, then it would just launch separate tabs… so I guess both are fine" (2026-12-02). A run started in its own terminal was not opened from a list, so with no home screen running there is nothing to go back to. When the home screen opens a run, Kiln already makes sure that run's Kiln is running rather than send the person to an address that no longer answers (Kiln Requirements Stages, 2026-11-23); an All work link with no home screen behind it would do just that.

**Researched**: 2026-12-02, second pass; same answer, one thing new: the same run page can show in either tab, so what decides is whether a running home screen lists the run, not which tab it is in. Tried: the owner's 2026-12-02 words and the brief; how the home screen opens, starts and stops runs; the Kiln Requirements Stages decision on opening a run; the run pages' header today; how comparable tools lead back to a dashboard. Not tried: the chat in which the brief was written.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — always show All work, and start a home screen when none is running
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

---

### EXIT-001. Does every Exit Kiln a page shows stop the run on that page, with never two on one page?

**Assumption**: Yes. What a person sees on each page:

| Page | Exit Kiln on it | What it stops |
|---|---|---|
| The home screen | In the header | The home screen and every run it started, after the exit page says which |
| A run opened from the home screen that wasn't already running from `kiln run` | In the header, and **nowhere else**: a finished run's pages lose their own | The same as on the home screen, this run included |
| A run started with `kiln run` in its own terminal, in its own tab or opened from the home screen | **None in the header**. A finished run's pages keep their own | That run alone. The page after it names that run as the one that exited, never says Kiln has exited or that nothing is running, and keeps All work where a home screen listed the run |

So any Exit Kiln a person sees stops the run on that page, and no page has two. A run the home screen started can't be stopped alone: `kiln exit` naming it stops nothing and says to exit the home screen instead.

**If they choose otherwise**: Keeping a finished run's own button on a run the home screen started, renamed **Close this run**, would let the person close one finished run and leave the rest working. Putting Exit Kiln in the header of a run started with `kiln run` too would have it stop that run alone there, so the same header button would stop different things on different pages.

**Evidence**: The owner asked for Exit Kiln as "the same button in the header of every page", called the result "still just one web app", and said "I can't tell within a glance, super quickly and easily, what it's stopping and what it's not" (2026-12-02). Today a finished run's own button says it stops Kiln in its terminal, and the page after it says nothing is running. For a run the home screen started, both are false: the home screen and its other runs keep going. For a run started with `kiln run` while a home screen lists it, the second is false. On a run started with `kiln run`, the home screen's Exit Kiln would not stop the run on the page, since the home screen stops only the runs it started, and that holds in whichever tab the page is: opened from the home screen, it is the same page.

Kiln After Delivery left out "Exit Kiln on the pages of a run still in progress. Ctrl+C remains the way to stop a running, paused or stopped build", and the owner did not correct it when shown. The brief, later, asks for Exit Kiln in every header; this keeps the earlier rule for a run started with `kiln run`, whose terminal is its own. Jupyter likewise keeps Quit, which stops everything, on its dashboard, and gives each notebook its own, differently named Close and Halt.

**Researched**: 2026-12-02, third pass; same answer, and the last pass found nothing new from the owner, so it is done. Tried: the owner's 2026-12-02 words, and owner messages received in other Kiln changes; the finished page's Exit Kiln and the page shown after it; how the home screen keeps and stops the runs it started, and what Ctrl+C in its terminal stops; Kiln After Delivery's Out of Scope and its stakeholder review; Kiln v1's rule that `kiln run` holds its terminal until Ctrl+C, and the README's update steps; the run-restart and upgrade-while-running changes, the command-line guide and the other assumptions registers; how Jupyter separates quitting from closing one notebook. Not tried: the chat in which the brief was written.

**Confirm or Correct**:
- [ ] Correct — every Exit Kiln stops the run on its page, and no page has two
- [ ] Wrong — keep a finished run's own button on runs the home screen started, renamed Close this run, stopping that run alone
- [ ] Wrong — Exit Kiln in every header, stopping only that run on the pages of a run started with `kiln run`
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

---

## Billing Card Assumptions

### BILL-001. Should the warning before separate charges, and its tick, move into the card of the account that would be charged?

**Assumption**: Yes. With the spending card gone, **the account card of whoever would be charged** shows the warning and the tick, and only when the run can use a route billed separately from a subscription. It shows them **before Start**, and when a route set up part-way through **holds a run**. Today one route needs the tick: **Claude Code signed in with an Anthropic API key**, so in practice it is Claude Code's card. Which model each activity uses, and its fallbacks, stay on that activity's row in the plan.

**If they choose otherwise**: Keeping a short spending section would leave one block under the account cards, shown only when a separately billed route exists. A tick beside Start instead would be missing when a run is held part-way through, where Start isn't shown.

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

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. A stakeholder can still correct any of them.

### TRACK-001. Are the five steps named Source, PRD, Design, Plan and Build, shown on every line, with the reviews counted inside PRD and Plan?

**Assumption**: Yes. Every line shows **Source, PRD, Design, Plan, Build**, the folded Finished and Set aside lines included, with every step filled on a Finished line. A line is on the first step that isn't finished:

| Step | What it covers |
|---|---|
| Source | Bringing the source material in, or breaking an initiative into PRDs |
| PRD | The PRD draft, its refinement and the early review |
| Design | The technical design, its review and its refinement |
| Plan | The phase plan and the final review |
| Build | The phases and both audits, until the work is merged |

**Depends on**: LIST-001

**If they choose otherwise**: Other names or a different number of steps change the labels on every line. Giving each review a step of its own would make seven steps and a narrower track. Showing the steps only in the open groups, as the prototype draws them, would leave Not ready yet, Finished and Set aside lines without them.

**Evidence**: The owner asked, 2026-12-02: "do we have at least a PRD? Have we done refinement of the PRD? Are we somewhere in the middle of the requirements phase?" The steps answer those questions in order. The owner clicked through a prototype with these five names and said "it works reasonably well", and the brief approved the same day says "Every line shows the same five steps". The prototype draws none on Not ready yet, Finished and Set aside lines. The points Kiln already records (PRD refined, design ready, final review made, requirements finished) each fall where one step ends and the next begins. The notes with the prototype list the names, and which stages each covers, as not final. GitLab likewise shows every stage on every pipeline, finished ones included.

**Researched**: 2026-12-02, second pass; same answer, found nothing new that changes it; the names stay placeholders, easy to correct after release. Tried: the brief and prototype; the owner's 2026-12-02 words; the milestones Kiln records for the requirements stages; the order of the method's stages; how comparable tools show a pipeline's stages. Not tried: the chat in which the prototype was made.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — use these steps: _______________
- [ ] Wrong — steps only on lines in the open groups

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

---

### LIST-002. Is a finished build that only waits to be merged listed under Needs you?

**Assumption**: Yes: **Needs you**, marked **Ready to merge**, once every phase is built and any audit Kiln runs after them is done. Its sentence says so, and that its branch is not merged yet. The run's own page keeps its header, **PR ready for review**: that page knows its pull request, while the home screen reads only files and Git, and work built without Kiln may have none. While its run is working on it, in a merge, pull request or push session or waiting for a usage limit, it is under Working now. Otherwise it is under Needs you, marked Ready to merge, or saying where it stopped if Kiln stopped at Needs you, unless its state can't be read, which lists it under Idle. Like every Needs you line, it can't be set aside, so a pull request left open for weeks stays at the top until it merges. It moves to Finished by itself once merged.

**If they choose otherwise**: Under Idle, it would sit among work nobody is moving and could be set aside. A pull request left open for someone else's review would then stay out of the top group.

**Evidence**: The owner kept Needs you first because "a run waiting on the person is stalled until they act" (2026-12-02). A finished build merges only on the person's press: Kiln 1.5.1's release notes (2026-11-26) say one press of **Merge with {agent}** merges each pull request in order, and "the press authorizes that delivery only". A running Kiln already reports a finished, unmerged run as waiting for the person, and a comparable multi-agent tool keeps work ready for review in one inbox with questions and failures. Pull requests here rarely wait: all of Kiln's last 30 merged within a day, so a line waiting weeks at the top is rare.

Against it: nothing the owner said covers this case directly. Kiln has kept this state calm on purpose: since 1.3.0 (2026-11-16) a finished feature whose pull request hasn't merged "stays **Complete**" instead of showing **Plan needs reconciliation**, and elsewhere in Kiln "Needs you" means Kiln stopped. So the line is marked **Ready to merge**, the next step, not a stop. And a pull request left open on purpose stays at the top with no way to set it aside.

**Researched**: 2026-12-02, third pass; same answer. New, all supporting: the release notes on the merge press and on a finished, unmerged run, and how a comparable tool groups finished work; nothing new from the owner. Tried: the owner's 2026-12-02 and 2026-11-21 words; the Kiln After Delivery criteria, the run page's header and that work's stakeholder review; Kiln's release notes; the decisions on delivering when audit loops run out and on completion waivers; how the home screen and a running Kiln report a finished run today; how long the owner's pull requests waited to merge; comparable multi-agent tools. Not tried: the chat in which the brief was written.

**Confirm or Correct**:
- [ ] Correct — Needs you, marked Ready to merge
- [ ] Wrong — Idle, where it can be set aside
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| BILL-001 (part) | Cursor CLI gets an account card like Claude Code's and Codex's, holding what the spending card showed for it: account, plan, usage reading and the billing at its last launch | Answered 2026-12-02 | The owner, 2026-11-28: "the Cursor CLI should be supported in as similar a way as possible to how we already support Claude Code and Codex". Cursor CLI never needs the tick: Kiln refuses its separately billed routes as unusable. PRD AC-BILL-04 |
| SCOPE-001 | The home screen's controls (Set aside, Put back, Fetch, and the exit choices) have commands, and a command lists the home screen's lines with what each allows now; opening a line stays in the browser | Written up 2026-12-02 | Follows from the owner's rule that a bot can do what a person can click: "there is no human only thing in here either… the same option needs to be exposed to the CLI interface so that bots can do it as well" (2026-11-02); "make sure that any of the options that you can click on these screens are command line options" (2026-11-18). Kiln After Delivery's SCOPE-002 was written up from the same rule. PRD AC-CLI-01, AC-CLI-02 |
| SET-001 | Every line known not to be working or waiting for the person has Set aside: those under Idle, Ready to start and Not ready yet, source material included | Answered 2026-12-02 | The brief the owner approved 2026-12-02: "A line that is not running has a Set aside button… A line that is working or waiting for the person has no Set aside." A line whose run's state can't be read may be running, so has none. PRD AC-ASIDE-01 |
