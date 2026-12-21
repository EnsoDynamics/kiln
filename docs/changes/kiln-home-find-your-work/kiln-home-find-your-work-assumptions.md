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
**Status**: No business assumption open - three technical assumptions open

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Home Find Your Work. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** are documented in the [Technical Design Document](kiln-home-find-your-work-technical-design.md).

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

### PLAT-002. In Terminal.app, does the tab go back to its own title when the home screen ends?

**Assumption**: **Yes.** After the home screen sends its **empty title and then the pop** (Technical Design §Where Kiln Is Running, The tab's title), a Terminal.app tab shows its **own title again**, the process name and folder, never Kiln's and never a blank. Whether it keeps a title stack doesn't change that.

**Evidence**: An empty title is the documented way to clear a program's title in Terminal.app (brianreiter.org, 2020; Claude Code issues #85776 and #27197). Whether it honours push and pop is unknown; with the empty title sent first, it ends on its own title either way. iTerm2 and the VS Code and Cursor terminals are settled from their source; Terminal.app has none published.

**Blocked by**: no source to read, and no agent session can open a visible Terminal.app tab and look at it; a person must.

**Would settle it**: in a Terminal.app tab, run `printf '\e[22;0t\e]0;Kiln · test\a'; sleep 3; printf '\e]0;\a\e[23;0t'` and look at the tab after the three seconds (about 30 seconds).

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

### PLAT-003. On the Ubuntu runners, does `script` turn a typed Ctrl+C into the home screen's interrupt and pass its exit code on?

**Assumption**: **Yes.** Under `script -q -e -E never -c '<command>' /dev/null` with `SHELL=/bin/sh`, the home screen's output is a terminal, a Ctrl+C typed into script's input reaches it as an interrupt, and script exits with the home screen's exit code, so the terminal tests (Technical Design §Verification, The terminal) run on Linux in every pull request's CI.

**Evidence**: util-linux's source, at 2.39.3, the version `ubuntu-latest` (Ubuntu 24.04) carries: when its input is not a terminal, script opens a pseudo-terminal with the default settings, where Ctrl+C is the interrupt, and makes it the command's controlling terminal in a session of its own (`lib/pty-session.c`); it passes the command's exit code on only with `-e` (`term-utils/script.c`). The same test, with macOS's own form of the command, passes on macOS: the command sees a terminal, gets the interrupt and exits 130.

**Blocked by**: no Linux host, and no running Docker, was reachable in the design refinement session.

**Would settle it**: run `node scripts/exploration/pty-ctrl-c-under-script.mjs` on an Ubuntu host or as a CI step on the Ubuntu runner, and check it prints `isTTY=true`, the title, `got SIGINT` and exit code 130 (a minute).

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| UI-001 | With the Finished group opened, each of its lines is one row with its pull request, merge or commit link; its summary and how it was built no longer show | Answered 2026-12-15 | The owner's reply to the stakeholder review, 2026-12-15, which showed this entry as decided: "It all looks good". In the PRD: AC-FINISHED-01, Design to Build |
| UI-001 (Set aside) | A Set aside line is today's whole line: its facts, next step, track where its line has one, and Put back | Answered 2026-12-15 | Decided 2026-12-08 for the same short row in that day's approved prototype: Kiln Home Next Step's LINE-002, from the brief the owner approved then, "A Set aside line is a whole line, with its next step, its track and Put back". In the PRD: Design to Build, AC-FACTS-01, AC-TRACK-01 |
| UI-002 | Ready to start and Not ready yet lines have no track | Answered 2026-12-15 | Named to the owner as an addition on the 2026-12-15 board, approved with it on: "I think it looks good now. The UI part looks good anyway." It replaces "a track on every line" (briefs approved 2026-12-02 and 2026-12-08) for these two groups. In the PRD: AC-TRACK-01 |
| UI-002 (set aside, list) | Such a line once set aside has no track either, and the list command gives its `track` as null | Written up 2026-12-15 | Follows from UI-002: a Set aside line is its line plus Put back, and the list gives `track` as null as it already does for a folder Kiln can't start from (Kiln Home Unrecognized Source Folders AC-CLI-01). In the PRD: AC-TRACK-01, AC-CLI-01 |
| UI-003 | Recently changed draws from Idle, Ready to start and Not ready yet, newest first; sits under Needs you; follows the repository filter; hidden during a search | Written up 2026-12-15 | Settled by research. The owner, 2026-12-15: "if I'm here, it's because I was just working on something that now I want to actually kick off and continue with". Needs you sits above the list and Working now directly under it, so neither is repeated there; the approved prototype draws the rest. In the PRD: AC-RECENT-01 |
| UI-003 (rows) | How many rows Recently changed holds, and whether a short page leaves it out | Moved to design 2026-12-15 | A build choice: Technical Design §Design Decisions. Choice: three rows, as the approved prototype draws, shown whenever no search text is typed. Beat: more rows (GitHub showed 4, Google Drive 10), which push the groups further down the page; leaving the list out when its groups hold three lines or fewer, which the prototype does not draw and no product found does |
| UI-004 | "Changed in the last day" means the last 24 hours, counted back from now | Written up 2026-12-15 | Settled by research: since midnight would show work stopped at 6 PM dim at 9 AM the next morning, the owner's main case on 2026-12-15 ("I was just working on something"). The approved prototype draws 24 hours, and Kiln's Last changed words are durations ("15h ago"). In the PRD: AC-FACTS-03 |
| UI-005 | The terminal's words use Kiln's own: "working", "Ctrl+C", the repository's or folder's name, a run's line as the exit page gives it, Kiln's terminal time format; the tab's number counts the runs Ctrl+C would interrupt | Written up 2026-12-15 | One sensible answer: the home page counts "2 working" and a run can be working on requirements, so "building" would be wrong; a run's line reads "Implementing phase 3 · 42 min on this step"; a terminal time reads "Dec 15, 9:12 AM EST". The header's count includes runs started in their own terminals, which Ctrl+C does not stop. In the PRD: AC-WHERE-02, Design to Build; the terminal mockup |
| UI-005 (rest) | The rest of the terminal's wording | Moved to design 2026-12-15 | A build choice: Technical Design §Design Decisions and §Ctrl+C. Choice: the terminal mockup's words, as an example. Beat: the short forms of Docker ("press Ctrl+C again to force") and Gemini CLI ("Press Ctrl+C again to exit."), which do not say what would stop; the owner, 2026-12-02: "I can't tell within a glance… what it's stopping and what it's not" |
| RULE-001 | The second Ctrl+C counts for a fixed time; a press after it lists the runs and asks again | Written up 2026-12-15 | Settled by research: a press that counts for as long as the home screen runs leaves it one stray key from stopping everything, the accident this change prevents (the owner, 2026-12-15: "a whole bunch of things could sort of be dependent on that"). Every tool found with such a window treats a late press as a first one. In the PRD: AC-STOP-01 |
| RULE-001 (seconds) | How many seconds the second Ctrl+C counts for | Moved to design 2026-12-15 | A build choice: Technical Design §Design Decisions and §Ctrl+C. Choice: 10 seconds, enough to read a list of a few runs and press again. Beat: Jupyter's 5 seconds and Gemini CLI's 3, for a shorter message; sub-second windows (Claude Code's 0.8), for leaving an idle tool with nothing to read |
| SCOPE-001 | Kiln titles only the home screen's terminal tab; the tab of a `kiln run` terminal is left as it is | Answered 2026-12-15 | The same reply: "It all looks good", asking only for a fuller drawing of the tab, now the terminal mockup's first state. In the PRD: AC-WHERE-02, Out of Scope |
| SCOPE-001 (Ctrl+C) | Ctrl+C in a `kiln run` terminal stops that run at the first press, as today | Written up 2026-12-15 | Kiln v1 AC-KEEP-02; the runs a home screen starts are `kiln run` processes that must stop on its one signal. In the PRD: Out of Scope |
