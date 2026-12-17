# Kiln Home Find Your Work — implementation phase plan

**Parent PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md)
**Technical design:** [Kiln Home Find Your Work technical design](kiln-home-find-your-work-technical-design.md)

## Sizing decision

Two phases, executed in order. The PRD holds 24 criteria across two capabilities that change different parts of Kiln and are drawn in different mockups: finding work on the home screen's list page, worked out in the browser from the list the home already sends, and finding and safely stopping the home screen's terminal, which changes the home process's signals and output and `kiln status`. Each fits one session; together they are two unrelated capabilities. The list page is not cut again: its 18 criteria rework the same page against one mockup, and any cut inside it would have two phases reworking the same screen. The guides ride with the second phase because they describe both phases' work as built. The Delivery section names no early merge, planned stop or hands-on work.

## Execution order

| Phase | What it does | Depends on |
|---|---|---|
| [1 find work on the list page](phase-1-find-work-on-the-list-page.md) | The home screen's list page gets a search field, a Recently changed list near the top and one progress line that stays until Kiln has finished reading; every unfinished line shows its branch, documents folder and last change without More, source material loses its empty track on the page and in the list command, a Finished line is one row, and the top of the page is shorter. | None |
| [2 where Kiln is running, Ctrl+C and the guides](phase-2-where-kiln-is-running-ctrl-c-and-guides.md) | The home screen names its terminal tab and says in its header which folder it runs from and since when, `kiln status` lists every home screen running on the computer, and Ctrl+C in a home screen's terminal asks before it interrupts runs that are working; the README, the command-line guide and the changelog describe both phases as built. | 1 (the rebuilt list page, whose header gains where it runs from; the page and list command the guides describe) |
| [3 Complete progress, search and facts on the home list](phase-3-complete-home-list.md) | **Added by delivery audit:** Complete progress, search, repository filtering, row actions and facts on the home list. | 1 (the home list and its scan and browser entry points) |
| [4 Complete home location and Ctrl+C confirmation](phase-4-home-location-and-interruptions.md) | **Added by delivery audit:** Complete the home path and terminal title and check which runs Ctrl+C would interrupt before confirming. | 2 (the home process and terminal behavior) and 3 (distinct identities for lines in different repositories) |
| [5 Complete home status and the guides](phase-5-home-status-and-guides.md) | **Added by delivery audit:** Complete the home status inventory and describe the finished behavior in the current guides. | 2 (home status inventory and guide coverage), 3 (the completed home list), and 4 (the completed stop and terminal behavior) |
| [6 Complete Home list facts, filtering and progress](phase-6-home-list-facts-filtering-and-progress.md) | **Added by delivery audit:** Show the correct document facts and cancellation status, keep search and Recently changed aligned with the visible repository filters, and finish reporting plan reads and failures. | 1 (the Home list and Finished rows) and 3 (source facts, search and plan progress) |
| [7 Keep Home interruption decisions and counts current](phase-7-home-interruption-decisions-and-counts.md) | **Added by delivery audit:** Make Ctrl+C confirm the current interruption set and keep the terminal title and status inventory accurate when a repository refresh fails. | 4 (Home's terminal and stop paths) and 5 (both status formats) |
| [8 Show the right facts and landings on every Home line](phase-8-home-list-facts-and-landings.md) | **Added by delivery audit:** Give every Home line the right branch marks, kind and last change, keep them current while the page is open, and make Finished rows settle on what really delivered or cancelled the work, in folders of any size. | 1 (the Home list and Finished rows), 3 (source facts and search) and 6 (source dates and kinds, and cancellation wording) |
| [9 Complete Home's plan reads, repeated stops and status](phase-9-home-plan-reads-stopping-and-status.md) | **Added by delivery audit:** Make Home notice plan reads another Kiln starts and keep its plan notices while it waits to exit, let a repeated Ctrl+C or stop signal cut a slow stop short again, and list every running home screen from any shell. | 3 and 6 (Home's plan reads and notices), 5 (both status formats), 7 (the stop path, the title and the interruption counts) and 8 (the commit cache that lets checks settle in a large folder) |

## Acceptance-criterion ownership

| Owning phase | Criteria |
|---|---|
| 1 | AC-READING-01, AC-READING-02, AC-READING-03, AC-READING-04; AC-SEARCH-01, AC-SEARCH-02, AC-SEARCH-03; AC-RECENT-01, AC-RECENT-02, AC-RECENT-03; AC-FACTS-01, AC-FACTS-02, AC-FACTS-03; AC-TRACK-01; AC-FINISHED-01; AC-TOP-01, AC-TOP-02; AC-CLI-01 |
| 2 | AC-WHERE-01, AC-WHERE-02, AC-WHERE-03; AC-STOP-01, AC-STOP-02; AC-GUIDE-01 |

Each phase adds the `Superseded in part by:` lines the PRD's `Replaces in part:` lines and the design's call for, for what that phase builds, in its own feature commit.

## Before the build

From the technical design's Delivery section: nothing from a person. The tests use scripted sessions and make no paid calls.
