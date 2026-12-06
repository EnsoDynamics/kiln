# Kiln Home Status and Navigation — implementation phase plan

**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md)

## Sizing decision

Four phases, executed in order. The PRD holds 46 criteria across capabilities that change different parts of Kiln: the home screen's list, the fetch, how a home screen and its runs know about each other, the exit hold inside each run's engine, and the billing cards on a run's own pages. Together they exceed one dependable session. The list comes first because everything else on the home screen reads it. Exit Kiln follows the home's message to its runs, which it is built on. The billing cards are last because the technical design's Delivery section has only them wait for another PRD's test audit.

## Execution order

| Phase | What it does | Depends on |
|---|---|---|
| [1 home list and Set aside](phase-1-home-list-and-set-aside.md) | The home screen lists every piece of work in groups by what the person does next, each line with the same five steps, a sentence naming its stage and what comes next, its state and its branch; built and merged work folds away under Finished, and a quiet line can be set aside and put back. | None |
| [2 fetch origin, one tab and stop reason](phase-2-fetch-origin-one-tab-and-stop-reason.md) | The home screen fetches each origin in the background whenever it is shown and says so at the top of the page; a run opens in the home screen's tab, and its pages lead back with All work and the counts; a stop caused by Kiln's own refused push is headed by that, with the failing rows in view. | 1 (the home list and its fingerprint, the status `line`, the Needs you line) |
| [3 Exit Kiln and home commands](phase-3-exit-kiln-and-home-commands.md) | Exit Kiln in every page's header opens a page that lists exactly the runs it would interrupt and offers to exit after their current step, exit now or keep Kiln open; a run started with `kiln run` exits alone the same way; the list, Set aside, Put back, Fetch and the exit choices also run from a terminal as `kiln home` commands. | 1 (the home list, the set-aside file, the status `line`); 2 (the home's message to a run, the home identity a started run carries, the fetch) |
| [4 billing cards and guide](phase-4-billing-cards-and-guide.md) | The spending card leaves a run's pages: separate charges are warned about and accepted in the card of the account that pays, Cursor CLI gets an account card, and each activity's row shows its choices in order; the README describes the home screen as built. | 1, 2, 3 (what the README describes); 1 (the status answer) |
| [5 complete home lines and Exit Kiln](phase-5-complete-home-lines-and-exit.md) | Added by delivery audit: every home line gets the branch, phase count, next stage, usage-limit words, quiet time and repository its criteria promise; a line keeps its group while its run starts; a set-aside line that worked while no home screen was open stops being set aside; a person's Resume now holds before a due preflight while Kiln waits to exit; the header after a run exits names the run. | 1 (the home list, placing and Set aside); 3 (the exit hold, the exited notice and header) |
| [6 complete billing cards and Audits row](phase-6-complete-billing-cards-and-audits-row.md) | Added by delivery audit: a card warns about separate charges only for a route an activity would use; a row states a model's reason once; the Cursor CLI card always shows its usage and states reasons about the whole account, and the Audits row before Start lists its choices with how each stands and why. | 4 (the billing cards and each row's choices) |
| [7 complete home line marks, stops and times](phase-7-complete-home-line-marks-stops-and-times.md) | Added by delivery audit: every line marks On origin only wherever what it shows is only on origin, and Not committed only where something isn't committed; a stop recorded after the run completed keeps its line under Needs you, and every stop is named as the run's page names it; a line preparing a continuation or pausing gives the page's words and a true time, and an older Kiln's waiting run shows nothing moving; a line whose run is still starting offers no Set aside. | 1, 2, 5 |
| [8 complete audit rows and row reasons](phase-8-complete-audit-rows-and-row-reasons.md) | Added by delivery audit: the Audits row and the planned Test audit row say where each choice stands for the test audit too; a row that lists its choices states a skipped choice's reason once under every fallback policy. | 4, 6 |
| [9 complete no-shared-branch placing and branch marks](phase-9-complete-no-shared-branch-placing-and-branch-marks.md) | Added by delivery audit: where Kiln can't tell the shared branch, a started run is placed Ready to merge or Finished against the branch it was started from; a run from source material whose branch holds committed documents is marked Not merged, an initiative list with uncommitted changes is marked Not committed even when its rows can't be read, and material only in a worktree names that worktree's branch. | 1, 7 |
| [10 complete received material only on origin](phase-10-complete-received-material-only-on-origin.md) | Added by delivery audit: source material brought in under received/ that only origin's copy of the shared branch holds, with no intake record yet, says to bring the local shared branch up to date. | 2, 7 |
| [11 complete exit at a preflight held after a wait](phase-11-complete-exit-at-a-preflight-held-after-a-wait.md) | Added by test audit: a run held before a build preflight that came due as its usage-limit wait ended stops when the home screen exits, and the next time it runs it runs the preflight and then resumes its waiting session. | 3, 5 |

## Acceptance-criterion ownership

| Owning phase | Criteria |
|---|---|
| 1 | AC-TRACK-01, AC-TRACK-02, AC-TRACK-03, AC-TRACK-04; AC-GROUP-01, AC-GROUP-02 (also applies to Phase 2), AC-GROUP-03, AC-GROUP-04 (also applies to Phase 3), AC-GROUP-05; AC-DONE-01, AC-DONE-02; AC-BRANCH-02; AC-ASIDE-01, AC-ASIDE-02, AC-ASIDE-03, AC-ASIDE-04 |
| 2 | AC-BRANCH-01; AC-FETCH-01, AC-FETCH-02, AC-FETCH-03, AC-FETCH-04; AC-NAV-01, AC-NAV-02, AC-NAV-03, AC-NAV-04, AC-NAV-05, AC-NAV-06; AC-WHY-01, AC-WHY-02 |
| 3 | AC-EXIT-01, AC-EXIT-02, AC-EXIT-03, AC-EXIT-04, AC-EXIT-05, AC-EXIT-06, AC-EXIT-07, AC-EXIT-08; AC-CLI-01, AC-CLI-02 |
| 4 | AC-BILL-01, AC-BILL-02, AC-BILL-03, AC-BILL-04, AC-BILL-05, AC-BILL-06; AC-GUIDE-01 |

Each phase adds the `Superseded in part by:` lines the design's "Changes to Earlier Designs" names, and those the PRD's `Replaces in part:` lines call for, for what that phase builds, in its own feature commit.

## Before the build

From the technical design's Delivery section:

- The test audit of Kiln Cursor CLI and Ordered Fallbacks ends, either `Done` or with its remaining row accepted by Doug. Only Phase 4 waits for it; Phases 1 to 3 don't. When this plan was written, on 2026-12-03, its `test-audit.md` read `stuck: AC-RUN-07`.
- Claude Code, Codex and Cursor CLI installed and signed in on the build computer, Cursor on a plan whose usage Kiln can read. Phase 3's real sessions and Phase 4's Cursor account card need them.

## Changes from stakeholder feedback, 2026-12-03

The review returned 2026-12-03 changed two things after this plan was written. Neither moved a criterion between phases, and no phase had started.

- Phase 3 gains AC-EXIT-08 and the amended AC-EXIT-01, AC-EXIT-07 and AC-CLI-01: Exit Kiln is in every page's header, and a run started with `kiln run` exits alone from its own exit page. Its document carries the detail.
- Phase 4 builds the amended AC-BILL-06: an account's card no longer states a reason about one model, which shows on the activity's row. Its document carries the detail.
