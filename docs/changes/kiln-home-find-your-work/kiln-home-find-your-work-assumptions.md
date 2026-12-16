# Kiln Home Find Your Work - Assumptions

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

**Last Updated**: 2026-12-15
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Home Find Your Work. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later.

### UI-001. With the Finished group opened, is each of its lines the prototype's one row, with its pull request link added?

**Assumption**: **Yes.** When the Finished group is opened, or a search shows its lines, each Finished line is **one row**: its title, its repository, where and when it reached the shared branch ("Merged into develop Dec 12, 2026"), and its **pull request link**, or, for work that reached it without one, the link to its merge or commit. It no longer shows its **summary** or **how it was built** ("2 phases").

The prototype the owner approved on **2026-12-15** draws this row, and the brief approved with it says the folded Finished group is built as drawn. The prototype leaves the link off; the row keeps it, as the owner asked on **2026-12-08**: "I'd like to at least have a link to the pull request if it's really finished. It seems like that should be there."

In the owner's own folder of 14 repositories, Finished holds **54 of 65** lines and grows by about **15 a month**. Opened, today's lines run to about **six screens**, one-row lines to about **three**. Only **13 of the 54** have a pull request; the rest link their merge or commit. The same day, the owner wanted a section of Kiln's run page that is "100% complete" to be "collapsed by default", and said that today "you scroll way down".

Against: the Finished line the owner approved on **2026-12-08** showed the summary and how it was built, and the shorter row was not among the changes named to the owner on 2026-12-15. The summary shows nowhere else, since a Finished line has no Open button; its pull request or commit still describes the work.

**If they choose otherwise**: Finished keeps today's line, with its summary and how it was built, and opened it runs about twice as long.

**Confirm or Correct**:
- [ ] Correct — a Finished line is one row, with its pull request link
- [ ] Wrong — keep today's Finished line, with its summary and how it was built
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

**Researched**: 2026-12-15, two passes; the 2026-12-15 brief, prototype and board, and the owner's other briefs that day; the briefs and prototypes of Kiln Home Next Step, Status and Navigation, Why Is This Here and Unrecognized Source Folders; the 2026-12-08 reviewer feedback; Kiln Home Next Step's decided entries; Kiln's other requirements documents and changelog; the home screen's code, tests and history; the Finished lines in the owner's own folder; how Linear lists completed work

---

### SCOPE-001. Does Kiln title only the home screen's terminal tab, and leave the tab of a `kiln run` terminal as it is?

**Assumption**: **Yes.** Only the terminal a **home screen** runs in gets a tab title from Kiln, such as "Kiln · acme · 2 working" for a folder named acme. The terminal of a run started on its own with `kiln run` keeps whatever title it has.

The owner on **2026-12-15** described `kiln run` as the clear case and the home screen as the confusing one: "when I used the kiln run command, … that was an instance running. If I killed it, it was only related to that one. Now that we just start kiln in some directory … I often don't really know where it's running anymore." With only the home screen titled, its tab is the only one that starts with "Kiln", so it stands out. In a terminal whose shell titles tabs from the command line, a lone run's tab already reads as its command, such as "kiln run docs/changes/return-labels".

Against: the owner's worry that day was "some kiln running somewhere" in one of "100 terminal windows", which could cover lone runs too. Other coding agents, such as Gemini CLI and Claude Code, title every session's tab, and a terminal that names tabs by program shows a lone run and a home screen alike, as "node".

**If they choose otherwise**: the tab of a run started on its own with `kiln run` is titled too, such as "Kiln · Return Labels · working", beside the home screen's "Kiln · acme · 2 working".

**Confirm or Correct**:
- [ ] Correct — only the home screen's tab gets a title from Kiln
- [ ] Wrong — title a `kiln run` terminal's tab too
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

**Researched**: 2026-12-15, two passes, the second finding nothing new on what the owner wants; the 2026-12-15 brief; the Status and Navigation brief and its EXIT-001; Ctrl+C and title searches across Kiln's documents, source material and recent commits; the Bot Control PRD; Kiln's run, home and status code (no title is set anywhere today); how terminals title tabs; Gemini CLI and Claude Code

---

## Technical Assumptions

> Facts the build relies on that research could not reach. Answered by the build team, not business stakeholders; the stakeholder review package leaves this section out.

### PLAT-001. On Windows, does a run started apart from the home screen's console still work, and still stop when the terminal closes?

**Assumption**: **No**, not both. So on Windows the runs a home screen starts keep sharing its console, where a Ctrl+C reaches each of them as it reaches the home screen: **Ctrl+C keeps stopping everything at once**, as today (AC-STOP-02), and only macOS and Linux get the question of AC-STOP-01.

**Evidence**: Kiln starts each run in a process group of its own on macOS and Linux, and inside the home screen's console on Windows (`src/home/home.ts`, `detached` off on Windows only). A run's lines reach the home screen's terminal through pipes, not the console, so printing is not the obstacle. Started apart (Node.js `detached`), a Windows run has no console and a process group with Ctrl+C disabled, and is left out of the job that ends it when the home screen ends (libuv's Windows process code; Microsoft's process creation flags). Untried: whether such a run, and the agent programs it starts, work with no console, without console windows opening; and whether it still stops when the terminal closes, as AC-STOP-02 requires.

**Blocked by**: no Windows machine is available to try it. Kiln is validated on macOS only, and its native console behaviour on Windows is best effort and untested (owner's ruling, 2026-10-25).

**Would settle it**: on a Windows machine, start a home screen and a run from it apart from its console; check that the run and the agent programs it starts work without console windows opening, that a Ctrl+C in the terminal does not reach the run, and that closing the terminal still stops it.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| UI-001 (Set aside) | A Set aside line is today's whole line: its facts, next step, track where its line has one, and Put back | Answered 2026-12-15 | Decided 2026-12-08 for the same short row in that day's approved prototype: Kiln Home Next Step's LINE-002, from the brief the owner approved then, "A Set aside line is a whole line, with its next step, its track and Put back". In the PRD: Design to Build, AC-FACTS-01, AC-TRACK-01 |
| UI-002 | Ready to start and Not ready yet lines have no track | Answered 2026-12-15 | Named to the owner as an addition on the 2026-12-15 board, approved with it on: "I think it looks good now. The UI part looks good anyway." It replaces "a track on every line" (briefs approved 2026-12-02 and 2026-12-08) for these two groups. In the PRD: AC-TRACK-01 |
| UI-002 (set aside, list) | Such a line once set aside has no track either, and the list command gives its `track` as null | Written up 2026-12-15 | Follows from UI-002: a Set aside line is its line plus Put back, and the list gives `track` as null as it already does for a folder Kiln can't start from (Kiln Home Unrecognized Source Folders AC-CLI-01). In the PRD: AC-TRACK-01, AC-CLI-01 |
| UI-003 | Recently changed draws from Idle, Ready to start and Not ready yet, newest first; sits under Needs you; follows the repository filter; hidden during a search | Written up 2026-12-15 | Settled by research. The owner, 2026-12-15: "if I'm here, it's because I was just working on something that now I want to actually kick off and continue with". Needs you sits above the list and Working now directly under it, so neither is repeated there; the approved prototype draws the rest. In the PRD: AC-RECENT-01 |
| UI-003 (rows) | How many rows Recently changed holds, and whether a short page leaves it out | Left to the design 2026-12-15 | Choice: three rows, as the approved prototype draws, shown whenever no search text is typed. Beat: more rows (GitHub showed 4, Google Drive 10), which push the groups further down the page; leaving the list out when its groups hold three lines or fewer, which the prototype does not draw and no product found does |
| UI-004 | "Changed in the last day" means the last 24 hours, counted back from now | Written up 2026-12-15 | Settled by research: since midnight would show work stopped at 6 PM dim at 9 AM the next morning, the owner's main case on 2026-12-15 ("I was just working on something"). The approved prototype draws 24 hours, and Kiln's Last changed words are durations ("15h ago"). In the PRD: AC-FACTS-03 |
| UI-005 | The terminal's words use Kiln's own: "working", "Ctrl+C", the repository's or folder's name, a run's line as the exit page gives it, Kiln's terminal time format; the tab's number counts the runs Ctrl+C would interrupt | Written up 2026-12-15 | One sensible answer: the home page counts "2 working" and a run can be working on requirements, so "building" would be wrong; a run's line reads "Implementing phase 3 · 42 min on this step"; a terminal time reads "Dec 15, 9:12 AM EST". The header's count includes runs started in their own terminals, which Ctrl+C does not stop. In the PRD: AC-WHERE-02, Design to Build; the terminal mockup |
| UI-005 (rest) | The rest of the terminal's wording | Left to the design 2026-12-15 | Choice: the terminal mockup's words, as an example. Beat: the short forms of Docker ("press Ctrl+C again to force") and Gemini CLI ("Press Ctrl+C again to exit."), which do not say what would stop; the owner, 2026-12-02: "I can't tell within a glance… what it's stopping and what it's not" |
| RULE-001 | The second Ctrl+C counts for a fixed time; a press after it lists the runs and asks again | Written up 2026-12-15 | Settled by research: a press that counts for as long as the home screen runs leaves it one stray key from stopping everything, the accident this change prevents (the owner, 2026-12-15: "a whole bunch of things could sort of be dependent on that"). Every tool found with such a window treats a late press as a first one. In the PRD: AC-STOP-01 |
| RULE-001 (seconds) | How many seconds the second Ctrl+C counts for | Left to the design 2026-12-15 | Choice: 10 seconds, enough to read a list of a few runs and press again. Beat: Jupyter's 5 seconds and Gemini CLI's 3, for a shorter message; sub-second windows (Claude Code's 0.8), for leaving an idle tool with nothing to read |
| SCOPE-001 (Ctrl+C) | Ctrl+C in a `kiln run` terminal stops that run at the first press, as today | Written up 2026-12-15 | Kiln v1 AC-KEEP-02; the runs a home screen starts are `kiln run` processes that must stop on its one signal. In the PRD: Out of Scope |
