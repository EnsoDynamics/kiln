# PRD: Kiln Home Find Your Work

**Source:** The product owner's report on 2026-12-15 after using the home screen in a folder of many repositories, the prototype the owner approved that day, and the recommendation on where Kiln is running that the owner accepted in the same conversation.

**Changes:** the home screen's lines and the top of its page from [Kiln Home Next Step](../kiln-home-next-step/kiln-home-next-step-prd.md) and [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md), and `kiln status` from [Kiln Bot Control](../../prds/kiln-bot-control/kiln-bot-control-prd.md).

**Assumptions:** [Kiln Home Find Your Work assumptions](kiln-home-find-your-work-assumptions.md)

**Review alongside:** [the home screen](mockups/kiln-home-find-your-work-home-screen.html), one page to click through, and [the terminal](mockups/kiln-home-find-your-work-terminal.html). The home screen opens by playing the reading of a folder. Add one of these to its address to hold it in a state: `#reading`, `#checking`, `#read`, `#search`, `#no-match`, `#folded-open`, `#one-repository`.

## Summary

Kiln's home screen gets easier to find work on, and Kiln gets easier to find among open terminals.

On the home screen, a search field narrows the whole list as you type. The lines changed most recently are listed again near the top, each saying what its next session would run and carrying its own button. Every line shows its branch, its documents folder and when it last changed without pressing **More**. One progress line stays in view until Kiln has finished reading, so the page never goes quiet while it is still working. The top of the page is shorter, and source material that has no PRD yet no longer carries an empty track.

For where Kiln is running: the home screen names its terminal tab, its page says which folder it runs from and since when, `kiln status` lists every home screen running on the computer, and Ctrl+C in a home screen's terminal asks before it interrupts runs that are working. Closing the terminal still stops what it started, and nothing moves into the background.

## Business Context

The home screen has been redesigned once and adjusted three times. Using it on 2026-12-15 in a folder of many repositories, the product owner still found it overwhelming, and named four things:

- **Reading goes quiet before it is finished.** The page shows a small "Reading …" line while repositories are scanned. After that, each line still being read says "Checking next step…" with nothing moving, and nothing at the top says reading continues.
- **The work just touched is hard to find.** Most visits to the home screen are to carry on with something worked on a moment ago, and it is somewhere in a long list grouped by state.
- **Branch, folder and last change are hidden.** Kiln Home Next Step put them behind **More**. The owner meant More only for a long summary, and wants those facts on the line.
- **There is no search.** Someone who knows part of a name has to scroll for it.

The owner's second concern is not knowing where Kiln is running. A home screen is one process in one terminal, and Ctrl+C there, or closing that terminal, stops every run it started, at once and without asking. With many terminals open, the owner cannot tell which one that is, and `kiln status` lists runs but not home screens. The owner turned down letting runs outlive the terminal: the terminal `kiln` was run in stays Kiln. What changes is that the terminal is easy to find and harder to stop by accident.

The goal, in the owner's words about the problem: the thing they were just working on is in front of them without scrolling, and they can tell at any moment whether the page is still reading.

Terms used below:

- A **line** is one piece of work on the home screen, in one **group** such as Idle. The **list page** is the home screen's page that shows the groups.
- A line's **next step** is the words it leads with, such as **Next session runs** and a skill. Its **track** is the row of marks and bars from Source material to Merge.
- A line's **facts** are its three labelled facts: **Branch**, **Documents** and **Last changed**.
- **Source material** is a line nothing has been written from yet, under Ready to start or Not ready yet.
- A run is **working** while it carries out a step, as Kiln Home Status and Navigation defines it.
- A home screen is **for** a repository or folder: the one `kiln` found from where it was run.

## Acceptance Criteria

### Show that Kiln is still reading until it has finished

A person can tell at any moment whether the list is complete. One line at the top says how far the reading has got and stays until it is done.

- [ ] **AC-READING-01 — One progress line says how far the reading has got.** On the list page, while any repository is still to be read or any line says **Checking next step…**, one progress line shows above the list, with a bar that fills as the reading goes. It says what the table says.

  | While | The progress line says |
  |---|---|
  | A folder's repositories are being read | How many of them are read, out of how many, and the name of one being read |
  | The one repository is being read | That Kiln is reading the repository |
  | Every repository is read, and a line still says Checking next step… | That every repository is read, and how many lines have their next step worked out, out of the lines that carry one |

- [ ] **AC-READING-02 — The progress line stays in view and leaves when reading is done.** It stays at the top of the window while the page scrolls. It leaves once every repository is read and no line says Checking next step…, and shows again whenever either is no longer true.
- [ ] **AC-READING-03 — The page's separate reading lines go.** The list page no longer shows the line that names the repositories being read, or the line that says the requirements plan is being read: the progress line covers both. What the page says when the plan can't be read, or waits for billing, stays.
- [ ] **AC-READING-04 — A line being checked shows that something is happening.** A moving mark sits beside **Checking next step…**, on the line and on its Recently changed row. Nothing moves for a person who has asked for reduced motion.
  - Replaces in part: AC-NEXT-08 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (a line being checked also shows a moving mark; the rest remains).

### Find work by typing part of its name

Someone who knows any part of what they are looking for gets to it without scrolling.

- [ ] **AC-SEARCH-01 — Typing narrows the whole list at once.** A search field sits under the heading, in one repository and in a folder of repositories. As each letter is typed, the list shows only the lines whose title, repository, branch or documents folder contains the typed text, ignoring upper and lower case. Every group is searched, Finished and Set aside included. With a repository chosen in the row of filters, only that repository's lines are searched. Lines Kiln reads after the text was typed are narrowed the same way.
- [ ] **AC-SEARCH-02 — The page says how many lines match.** While text is typed and something matches, one line under the filters gives the number of matching lines and the typed text, names the repository when one is chosen, and offers **Clear search**. A group with no match is not shown. Finished and Set aside open to show their matches, and go back to how the person left them when the search is cleared.
- [ ] **AC-SEARCH-03 — A search nothing matches says what to do.** In place of the list, the page says nothing matches the typed text, says what was searched (the names, repositories, branches and folders of everything Kiln found, Finished and Set aside included, or of everything in the chosen repository), and offers **Clear search**.

### Put the work changed most recently on top

The line someone was just working on is in front of them when the page opens, with what would run and a button to run it.

- [ ] **AC-RECENT-01 — The lines changed most recently are listed again near the top.** A list headed **Recently changed** sits directly under Needs you, or first when nothing needs the person, above every other group. It holds the three lines whose Last changed is newest among those under Idle, Ready to start and Not ready yet, newest first (UI-003). Each of them also stays in its own group below. The list is not shown when those groups hold three lines or fewer, or while search text is typed. With a repository chosen in the row of filters, it is drawn from that repository's lines.
- [ ] **AC-RECENT-02 — A row says what would run before it is opened.** Each row shows the line's title, its repository in a folder of repositories, its next step in the same words as the line itself, when it changed, the group it is in, and its branch.
- [ ] **AC-RECENT-03 — A row has one button, the line's own.** The row carries the line's main button, **Open**, **Review and start** or **See what to fix**, and pressing it does what it does on the line; what **See what to fix** opens shows under the row. A line with no such button has none on its row. A row has no **Set aside**, **Why is this here?** or **More**, and pressing a row never moves the page to its line.

### Put each line's facts on the line

Which branch, which folder and how recently are what tell two similar lines apart, so they are in view.

- [ ] **AC-FACTS-01 — Branch, Documents and Last changed show on every line.** Every line outside Finished shows its facts under its title and summary without More: **Branch** with its marks, **Documents** and **Last changed**. Source material shows its kind, such as "Brief", first among them, in place of a summary.
  - Replaces in part: AC-LINE-02 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (the three facts show on the line instead of opening with More; the rest remains).
  - Replaces in part: AC-LINE-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (source material shows its kind first among its facts instead of in the summary's place; AC-FACTS-02 gives the other part).
- [ ] **AC-FACTS-02 — More and Less only open and close a long summary.** **More** shows only where a line's summary is cut at the end of its first line. It shows the whole summary, and **Less** cuts it back. A summary that fits on one line, and a line with no summary, have neither.
  - Replaces in part: AC-LINE-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (More no longer shows when the summary fits, and opens only the summary).
  - Replaces in part: AC-FOLDER-03 in `docs/changes/kiln-home-unrecognized-source-folders/kiln-home-unrecognized-source-folders-prd.md` (the line's facts show without More, and it has More only by this rule; the rest remains).
- [ ] **AC-FACTS-03 — A change in the last day stands out.** A Last changed time within the last 24 hours is drawn brighter and bolder than an older one (UI-004).

### Take the empty track off work that has not started

A track with nothing filled says nothing, and on source material it was most of the line's height.

- [ ] **AC-TRACK-01 — Source material carries no track.** A line under Ready to start or Not ready yet, and such a line once set aside, has no track (UI-002). It keeps its next step, as in **Next session runs** `prd-writing-standards`. On these lines the **Why is this here?** panel opens under the next step. Every other line outside Finished keeps its track.
  - Replaces in part: AC-PATH-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (source material carries no track, set aside or not; the rest remains).
  - Replaces in part: AC-WHY-02 in `docs/changes/kiln-home-why-is-this-here/kiln-home-why-is-this-here-prd.md` (on a line with no track the panel opens under its next step; the rest remains).

### Shorten the top of the page

The list starts sooner. What the top of the page said in a paragraph, the list already shows.

- [ ] **AC-TOP-01 — The paragraph under the heading goes.** When anything is listed, or Kiln is still reading, no paragraph sits between the heading and the search field. The page Kiln shows when it found nothing keeps its sentence and its panel.
- [ ] **AC-TOP-02 — Repositories with nothing in them are one short line.** In a folder of repositories, once every repository is read, one line after the filters says how many repositories Kiln found nothing in. **Show** lists their names, and **Hide** takes the names away again.
  - Replaces in part: AC-HOME-09 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (while anything is listed, repositories with nothing found are counted, and named on request, instead of named in the row; the rest remains).

### Say where Kiln is running

Someone with many terminals open can find the one a home screen runs in, and can see from any of them which home screens are running and what each is doing.

- [ ] **AC-WHERE-01 — The home page says where it runs from.** The header of the home screen's own pages shows, beside **Exit Kiln**, the path of the repository or folder the home screen is for, with the person's home folder shortened to `~`, and when this home screen started.
- [ ] **AC-WHERE-02 — The home screen names its terminal tab.** While a home screen runs in a terminal, it sets that terminal's title to name Kiln, the repository or folder it is for, and how many of the runs it started are working, kept current as that number changes. With none working, the title gives no number. When the home screen ends, by any exit or by handing over to a newer Kiln, it stops naming the tab. When its output is not a terminal, it writes no title. A run started with `kiln run` in its own terminal is not named (SCOPE-001).
- [ ] **AC-WHERE-03 — `kiln status` lists home screens.** With no PRD named, from any folder, `kiln status` also lists every home screen the current user has running: the path of the repository or folder it is for, its address, when it started, and each run it started that is working, by name with what it is in the middle of. A home screen with nothing working says so. The text and `--json` forms carry the same facts. A home screen started by a Kiln from before this change is listed with what Kiln can tell of it, and the rest is given as unknown.
  - Replaces in part: AC-SEE-01 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (`kiln status` also lists home screens; the rest remains).

### Ask before Ctrl+C interrupts work

A stray Ctrl+C in the wrong terminal no longer ends hours of work. Stopping on purpose takes one more key press.

- [ ] **AC-STOP-01 — Ctrl+C in a home screen's terminal asks first while runs are working.** What Ctrl+C does is in the table. The runs it lists are the ones the exit page would list: those the home screen started that are working, or whose state can't be read.

  | When Ctrl+C is pressed | What happens |
  |---|---|
  | No such run | The home screen stops at once, as today |
  | At least one, and Kiln hasn't asked in the last 10 seconds | Nothing stops. The terminal lists each run a second Ctrl+C would interrupt, by name with what it is in the middle of, says nothing has stopped, and says to press Ctrl+C again within 10 seconds to stop them (RULE-001) |
  | Again, within 10 seconds of Kiln asking | The home screen and the runs it started stop, as Ctrl+C stops them today |

- [ ] **AC-STOP-02 — Nothing else about stopping changes.** Closing the terminal, and a stop signal from the system, stop the home screen and the runs it started at once, as today. On Windows, where the runs share the home screen's console and Ctrl+C reaches them directly, Ctrl+C stops everything at once, as today. The exit page and its choices are unchanged.

### Say the same from a terminal and in the guides

A script sees what a person sees, and the guides describe the screen as built.

- [ ] **AC-CLI-01 — The list command gives no track for source material.** The command that lists the home screen's lines gives `track` as null for each line AC-TRACK-01 leaves without one. Everything else it gives for a line is unchanged, its branch, documents folder and last change included.
  - Replaces in part: AC-CLI-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (source material gives no track; the rest remains).
- [ ] **AC-GUIDE-01 — The guides describe all of this as built.** The README describes search, Recently changed, the facts on each line, More for a long summary only, the progress line, the terminal tab's title, the Ctrl+C question and where the home page says it runs from. `docs/kiln-command-line-and-bot-control.md` describes the home screens `kiln status` lists and the null `track`. The changelog's Unreleased section has entries for these, with a highlight. None of the three still says that More shows a line's branch, folder and last change.
  - Replaces in part: AC-GUIDE-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (the guides describe the facts on the line, and More as opening a long summary only; the rest remains).

## Design to Build

The home screen mockup starts from the prototype the owner approved on 2026-12-15. The parts on the design list are built in the mockup's arrangement. Everything else stays as Kiln has it.

**Design list**, all on the home screen's list page except the last:

- The progress line, with its bar.
- The search field, the line that counts the matches, and the page a search with no match shows.
- The row of repository filters with the one line for repositories nothing was found in.
- The Recently changed list and its rows.
- The line in every group but Finished: its title and buttons, its summary with More only where it is cut, its facts, its next step, and its track where it has one.
- Source material's line, with its kind first among its facts and no track.
- Where the home screen runs from, beside Exit Kiln in the header. The prototype did not draw it.

**Context**, drawn only to show where the design sits:

- The rest of the header, the line that says what Kiln read, the heading and **Bring in something new**, the Needs you panel, the track itself, **Why is this here?**, **Set aside** with its **Undo**, **Put back**, the group headings and the folds.
- The Finished line and the Set aside line, which stay as Kiln has them today apart from AC-FACTS-01, AC-FACTS-02 and AC-TRACK-01 (UI-001).
- Kiln's own colors, type and the style of its buttons.
- The sample data. The folder, repositories, lines, times, branches and counts are invented.

The mockup departs from the approved prototype in five places:

- It adds where the home screen runs from, the one-repository state and the states the prototype did not hold still.
- A Finished line and a Set aside line are today's whole lines, not the prototype's one-line rows (UI-001).
- Source material ready to start names the plan's first stage, `prd-writing-standards`, as today.
- A folder Kiln can't start from has today's summary and sentence, and no Why is this here? button, as today.
- Search covers the title, repository, branch and documents folder, and not a line's kind.

The terminal mockup is new. No prototype drew the terminal, and its wording is a proposal (UI-005).

## Out of Scope

- Running Kiln in the background, or letting a run outlive the terminal its home screen runs in. The owner turned this down.
- Any change to what closing the terminal does.
- Ctrl+C in the terminal of a run started with `kiln run`. It stops that run as today.
- Naming the terminal tab of a run started with `kiln run` (SCOPE-001).
- Where the home screen runs from on a run's own pages. Only the home screen's pages say it.
- Search, Recently changed or the reading counts in the list command. It already gives each line's title, repository, branch, documents folder and last change, and names the repositories not yet read.
- Any change to which group a line is in, to the track's stages and steps, or to what Open, Review and start, See what to fix, Why is this here?, Set aside, Put back, Fetch, Bring in something new and Exit Kiln do.
- Any change to a run's own pages.
- Remembering the search text after leaving the home screen.
