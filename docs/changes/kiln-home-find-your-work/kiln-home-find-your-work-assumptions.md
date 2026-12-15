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

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Home Find Your Work. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry is a business assumption.

---

## The Home Screen's Lines

### UI-001. Inside Finished and Set aside, do lines stay as they are today, instead of becoming the prototype's one-line rows?

**Assumption**: **Yes.** Opened, the two folded groups show **today's lines**:

- A **Finished** line keeps its summary, how it was built, the date it reached the shared branch and its **pull request link**.
- A **Set aside** line stays a whole line with its next step, its track where it has one, and **Put back**. It gains its facts on the line like every other line.

The prototype draws both as one short row: a title and repository, with the merge date or Put back. The brief lists "the folded Finished and Set aside groups" among what is built as drawn, and also says the home screen is reworked in place "with the same groups, lines, buttons and flows" and that its data and wording are placeholders. We read the short rows as placeholders, for two reasons:

- The pull request link on a Finished line was asked for on **2026-12-08** and nothing since asks to remove it.
- The same short Set aside row was in the prototype approved on 2026-12-08, and the decision then was to keep the whole line (LINE-002 in Kiln Home Next Step).

Search covers these two groups, and a match on a branch or folder is only visible on a line that shows them.

**If they choose otherwise**: Finished and Set aside lines become one-line rows as drawn. A Finished line loses its summary, how it was built and its pull request link. A Set aside line loses its summary, facts, next step and track.

**Confirm or Correct**:
- [ ] Correct — both keep today's lines
- [ ] Wrong — both become the one-line rows the prototype draws
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

---

### UI-002. Do Ready to start and Not ready yet lines lose their track?

**Assumption**: **Yes.** Source material that has no PRD yet shows **no track**, set aside or not. It keeps the one line saying what its next session runs. Every other unfinished line keeps its track.

This reverses an earlier decision. The briefs approved on **2026-12-02** and **2026-12-08** both put a track on every line, and Kiln Home Next Step built it that way (its AC-PATH-01).

What is new since: on these lines every step of the track is still to come, so each showed the same empty track, and it was most of the height of the Ready to start group. Removing it was named as an addition on the board of **2026-12-15**, and that board was approved with it on, without a comment on this part. The complaint that day was that the page is overwhelming.

**If they choose otherwise**: Ready to start and Not ready yet lines keep the track they have today, empty apart from the Source material mark, and the list command keeps giving it.

**Confirm or Correct**:
- [ ] Correct — no track on source material
- [ ] Wrong — keep the track on every line, as decided on 2026-12-02
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟡 MEDIUM

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later.

### UI-003. Which lines does Recently changed show, and how many?

**Assumption**: **The three changed most recently** among the lines under **Idle, Ready to start and Not ready yet**, newest first. Lines under Needs you and Working now are left out because they are already at the top.

The list is **not shown when those three groups hold three lines or fewer**, since it would only repeat the list under it. It is also not shown while search text is typed.

The approved prototype draws three rows from these groups, and the brief calls both the number and the groups a first guess. Leaving the list out of a short page is ours.

**If they choose otherwise**: the list holds a different number of rows, draws from different groups (for example Idle only, or Working now too), or shows however short the page is.

**Confirm or Correct**:
- [ ] Correct — three rows, from Idle, Ready to start and Not ready yet, left out of a short page
- [ ] Wrong — a different number of rows: ___
- [ ] Wrong — different groups, or always shown: _______________

**Confidence**: 70% | **Impact**: 🟡 MEDIUM

---

### UI-004. Does "changed in the last day" mean within the last 24 hours?

**Assumption**: **Yes: within the last 24 hours.** A Last changed time that recent is drawn brighter and bolder. A line changed at 4 PM yesterday still stands out at 10 AM today, and stops standing out at 4 PM.

The prototype draws it this way, with a cut-off the brief says was invented.

**If they choose otherwise**: only a change made since midnight today stands out, or the cut-off is a different length of time.

**Confirm or Correct**:
- [ ] Correct — the last 24 hours
- [ ] Wrong — since midnight today
- [ ] Wrong — a different cut-off: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

### RULE-001. How long does the second Ctrl+C count?

**Assumption**: **10 seconds.** After the first Ctrl+C lists what would be interrupted, a second Ctrl+C within **10 seconds** stops the home screen and its runs. A Ctrl+C after that is treated as a first one: Kiln lists the runs and asks again.

The recommendation accepted on 2026-12-15 says Ctrl+C "lists what would stop and needs a second Ctrl-C", with no time given. Without a limit, a stray Ctrl+C in the morning would leave the home screen one key press from stopping everything for the rest of the day, which is the accident this change is meant to prevent. Ten seconds is long enough to read a short list and press again, and a late press costs only one more.

**If they choose otherwise**: the second Ctrl+C counts for a different time, or for as long as the home screen runs.

**Confirm or Correct**:
- [ ] Correct — 10 seconds, then Kiln asks again
- [ ] Wrong — a different time: ___ seconds
- [ ] Wrong — the second Ctrl+C always counts, however much later

**Confidence**: 60% | **Impact**: 🟢 LOW

---

### SCOPE-001. Is the home screen's terminal the only one Kiln names?

**Assumption**: **Yes.** Only the terminal a **home screen** runs in gets a title from Kiln. The terminal of a run started on its own with `kiln run` keeps the title it has, and its Ctrl+C stops it at once, as today.

The concern raised on 2026-12-15 was about the home screen: one terminal, somewhere, that many runs depend on. The title in the accepted recommendation, "Kiln · {folder} · 2 building", is a home screen's. A run started with `kiln run` stops only itself.

**If they choose otherwise**: the terminal of a run started with `kiln run` is named too, such as "Kiln · Return Labels · working".

**Confirm or Correct**:
- [ ] Correct — only the home screen's terminal is named
- [ ] Wrong — name a `kiln run` terminal too
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

### UI-005. Are the terminal's new words right?

**Assumption**: The words are as the terminal mockup has them. The accepted recommendation left all three unsettled.

| Where | Words |
|---|---|
| The tab's title | "Kiln · acme · 2 working", and "Kiln · acme" with nothing working |
| The first Ctrl+C | "Ctrl+C would interrupt 2 runs this home screen started:", each run by name with what it is in the middle of, then "Nothing has stopped. Press Ctrl+C again within 10 seconds to stop them and exit." and "To let each finish its current step first, use Exit Kiln on the page." |
| `kiln status` | "Home screens: 2", then for each its path, "started Dec 15, 9:12 AM" and its address, and under it each working run by name with what it is in the middle of, or "nothing it started is working" |

The title says **working** where the recommendation said "building", because the home page's own header counts runs as "2 working" and a run can be working on requirements, not a build.

**If they choose otherwise**: the same facts are shown in different words.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — corrections: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
