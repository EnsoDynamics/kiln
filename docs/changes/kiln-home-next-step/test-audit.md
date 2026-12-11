# Test audit: Kiln Home Next Step

**Status:** Done 2026-12-10: every criterion Adequate or better; 1 changed outside the requirements, part of AC-PATH-08 (for the owner to record). The last full run was cut off at two hours, so a full run still has to finish on the branch.
**Last audit:** 2026-12-10, whole PRD, at `d6ae0a75`
**PRD:** [kiln-home-next-step-prd.md](./kiln-home-next-step-prd.md)

Every phase (1 to 12) is closed. Unit tests are `npm test`; integration tests (`*.integration.test.ts`, real git, the built view in a real browser) are `npm run test:integration`, which CI runs too. Paths below drop `src/home/` for files in it.

## By criterion

| Criterion | Grade | Parts covered | Tests | Code | Checked |
|---|---|---|---|---|---|
| AC-NEXT-01 — Every unfinished line leads with its next step | Adequate | 5 of 5 | `scan-next-step.integration.test.ts`, `home-track-browser.integration.test.ts`, `view/src/screens/home-screens.test.ts` | `scan.ts`, `next-step.ts`, `view/src/components/NextStepLine.svelte` | 2026-12-10 `2c31bbc2` |
| AC-NEXT-02 — The next step is named in the method's words | Adequate | 9 of 9 | `scan-next-step.integration.test.ts`, `next-step.test.ts`, `scan-outstanding-audits.integration.test.ts`, `src/engine/run-words.test.ts` | `scan.ts`, `next-step.ts` (`phaseStep`, `mergeStep`), `src/engine/run-words.ts` | 2026-12-10 `2c31bbc2` |
| AC-NEXT-03 — Work done by hand shows the next step its records support | Adequate | 13 of 13 | `scan-next-step.integration.test.ts`, `next-step.test.ts`, `home.integration.test.ts` | `next-step.ts` (`handRunStage`, `commitReader`), `scan.ts` (`requirementsNext`, `recordedStep`) | 2026-12-10 `e03ce9a2` |
| AC-NEXT-04 — A working line says the step it is on, then what follows | Adequate | 11 of 11 | `scan-next-step.integration.test.ts`, `home-track-browser.integration.test.ts`, `src/control/run-line.test.ts`, `src/engine/run-words.test.ts`, `view/src/screens/home-screens.test.ts` | `scan.ts` (`liveNext`, `liveAt`), `src/engine/run-words.ts` | 2026-12-10 `2c31bbc2` |
| AC-NEXT-05 — A Needs you line leads with what the person does | Adequate | 10 of 10 | `scan-next-step.integration.test.ts`, `scan-lines-and-copies.integration.test.ts`, `scan.integration.test.ts`, `scan-line-completion.integration.test.ts` | `scan.ts` (`auditsDoneWords`, `allBuiltWords`) | 2026-12-10 `e03ce9a2` |
| AC-NEXT-06 — A line that is one step from ready says that step | Adequate | 3 of 3 | `scan-next-step.integration.test.ts::names the step left on source material…`, `scan.integration.test.ts` | `scan.ts` (`sourceNext`) | 2026-12-10 `d6ae0a75` |
| AC-NEXT-07 — Show what Kiln knows when it cannot name the next step | Adequate | 12 of 12 | `scan-next-step.integration.test.ts`, `src/engine/run-words.test.ts` | `scan.ts` (`recordedStep`, `liveNext`), `next-step.ts` | 2026-12-10 `e03ce9a2` |
| AC-NEXT-08 — Home stays usable during slow checks | Adequate | 11 of 11 | `home.integration.test.ts`, `scan.integration.test.ts`, `scan-deferred-reads.integration.test.ts`, `scan-next-step.integration.test.ts` | `home.ts` (`rescan`, `readPlans`, `publish`, the set-aside routes), `scan.ts` | 2026-12-10 `2c31bbc2` |
| AC-PATH-01 — Every unfinished line carries the same track | Adequate | 6 of 6 | `track.test.ts`, `home-track-browser.integration.test.ts`, `home.integration.test.ts`, `scan.integration.test.ts` | `track.ts`, `view/src/components/HomeTrack.svelte` | 2026-12-10 `2c31bbc2` |
| AC-PATH-02 — Each stage's bar is cut into its steps | Adequate | 11 of 11 | `track.test.ts::follows a method that renames, adds or repeats a stage…`, `scan-next-step.integration.test.ts` | `track.ts` (`buildTrack`, `barsOf`) | 2026-12-10 `d6ae0a75` |
| AC-PATH-03 — A step is done when the work shows it ran | Adequate | 9 of 9 | `scan-next-step.integration.test.ts`, `scan-outstanding-audits.integration.test.ts`, `track.test.ts` | `scan.ts` (`statusesOf`), `track.ts` | 2026-12-10 `2c31bbc2` |
| AC-PATH-04 — Done, next and to come never look alike | Adequate | 7 of 7 | `home-track-browser.integration.test.ts`, `view/src/screens/home-screens.test.ts` | `view/src/components/HomeTrack.svelte` | 2026-12-10 `1ed82b85` |
| AC-PATH-05 — A step that did not run, or will not, is never shown as done | Adequate | 9 of 9 | `home-track-browser.integration.test.ts`, `scan-next-step.integration.test.ts`, `scan-outstanding-audits.integration.test.ts`, `track.test.ts` | `scan.ts` (`statusesOf`), `audits.ts`, `view/src/components/HomeTrack.svelte` | 2026-12-10 `2c31bbc2` |
| AC-PATH-06 — A stage's width says how long it usually takes | Adequate | 3 of 3 | `home-track-browser.integration.test.ts::aligns every line's track…` | `view/src/lib/home.ts` (`STAGE_WIDTHS`), `view/src/components/HomeTrack.svelte` | 2026-12-10 `d6ae0a75` |
| AC-PATH-07 — Build says how many phases are built | Adequate | 1 of 1 | `track.test.ts`, `scan-next-step.integration.test.ts::names the next phase with its place…` | `track.ts` | 2026-12-10 `d6ae0a75` |
| AC-PATH-08 — Every bar and mark says what it is | Adequate; part changed outside the requirements | 21 of 21 | `home-track-browser.integration.test.ts`, `scan-next-step.integration.test.ts`, `view/src/lib/home.test.ts` | `view/src/components/HomeTrack.svelte`, `view/src/lib/home.ts`, `scan.ts` (`liveAt`, the `merge:` value), `next-step.ts` (`mergeStep`) | 2026-12-10 `e03ce9a2` |
| AC-PATH-09 — The Audits steps show which audits still cover the work | Adequate | 18 of 18 | `scan-outstanding-audits.integration.test.ts`, `scan-deferred-reads.integration.test.ts` | `audits.ts` (`runAudits`, `handRunAudits`) | 2026-12-10 `1ed82b85` |
| AC-READ-01 — A cancelled phase is out of the plan (high risk) | Adequate | 24 of 24 | `scan-cancelled-phases.integration.test.ts`, `src/engine/cancelled-phases.integration.test.ts`, `src/engine/usage-limit-wait.integration.test.ts`, `src/engine/build-preflight.integration.test.ts`, `src/engine/preparation-recovery.integration.test.ts`, `src/engine/codex-workflow.integration.test.ts`, `src/engine/completion-waivers-flow.integration.test.ts`, `src/engine/start-from-branch.integration.test.ts`, `src/plan/phase-plan.test.ts`, `src/start-checks.integration.test.ts` | `src/plan/phase-plan.ts`, `src/engine/engine.ts` (`dropCancelled`), `src/engine/snapshot.ts`, `scan.ts` | 2026-12-10 `1ed82b85` |
| AC-READ-02 — Ready to merge means only the merge is left | Adequate | 5 of 5 | `scan-outstanding-audits.integration.test.ts::shows the audits that still cover phased work built by hand…` | `scan.ts` (`onlyMergeLeft`), `audits.ts` (`auditsSettled`) | 2026-12-10 `d6ae0a75` |
| AC-READ-03 — The three PRDs the owner found wrong are listed as finished | Adequate | 5 of 5 | `scan-real-finished-prds.integration.test.ts`, `scan-finished-landing.integration.test.ts` | the three PRDs' documents, `prd-facts.ts` | 2026-12-10 `e03ce9a2` |
| AC-FIN-01 — A Finished line says what was built and links its pull request | Adequate | 9 of 9 | `scan-finished-landing.integration.test.ts::links each Finished line…`, `home-exit-page-browser.integration.test.ts` | `landing.ts` (`findLanding`), `view/src/components/FinishedLine.svelte` | 2026-12-10 `d6ae0a75` |
| AC-FIN-02 — Work that reached the shared branch without a pull request says so | Adequate | 5 of 5 | `view/src/lib/home.test.ts::says merged into, or on, the shared branch…`, `landing.test.ts` | `landing.ts` (`classify`), `view/src/lib/home.ts` (`landedWords`) | 2026-12-10 `d6ae0a75` |
| AC-LINE-01 — The summary sits under the title, with More where it is cut | Adequate | 11 of 11 | `home-exit-page-browser.integration.test.ts`, `home.integration.test.ts`, `view/src/screens/home-screens.test.ts` | `view/src/components/LineDetails.svelte`, `view/src/screens/Home.svelte` | 2026-12-10 `2c31bbc2` |
| AC-LINE-02 — Branch, documents and last change open with More | Adequate | 10 of 10 | `home-exit-page-browser.integration.test.ts`, `scan.integration.test.ts`, `view/src/screens/home-screens.test.ts` | `view/src/components/LineDetails.svelte`, `view/src/screens/Home.svelte`, `scan.ts` | 2026-12-10 `e03ce9a2` |
| AC-LINE-03 — A Needs you line stands out from the list | Adequate | 6 of 6 | `home-track-browser.integration.test.ts` | `view/src/screens/Home.svelte`, `view/src/components/NextStepLine.svelte` | 2026-12-10 `2c31bbc2` |
| AC-LINE-04 — An Idle line with nothing to say carries no state | Adequate | 5 of 5 | `view/src/screens/home-screens.test.ts` | `view/src/screens/Home.svelte` | 2026-12-10 `2c31bbc2` |
| AC-CLI-01 — The list command gives each line's next step and track | Adequate | 5 of 5 | `home-commands.integration.test.ts::lists, sets aside, puts back and fetches with no home screen running…` | `home-commands.ts` (`projectList`) | 2026-12-10 `d6ae0a75` |
| AC-GUIDE-01 — The guides describe the line as built | Adequate | 15 of 15 | `src/readme-requirements.test.ts` | `README.md`, `docs/kiln-command-line-and-bot-control.md`, `CHANGELOG.md` | 2026-12-10 `1ed82b85` |

Red checks run in this audit, each seen to fail: AC-PATH-02, AC-FIN-02, AC-FIN-01, AC-READ-02, AC-NEXT-06, AC-PATH-07, AC-CLI-01, AC-PATH-06. Every test the fixing batches added was seen to fail with the behavior it proves broken (batch 2 of 3: 17 checks; batch 3 of 3: 26 breaks; each restored byte-identical). The Adequate rows are not yet Strong: only their riskiest stated part, or the parts a fix added, was broken.

Batch 3 of 3 found one defect and fixed it (AC-NEXT-08): Set aside and Put back waited for every repository's scan before answering, so in a folder they hung while another repository was still being read. They now read again only the line's own repository (`home.ts`, the set-aside routes).

## To fix, in order

Nothing left to fix.

**Strong, if asked** (high-risk criteria)
- **AC-READ-01:** each relaunch path and the eligible phase plan were seen to fail when broken (2026-12-10); Strong still needs every other stated part broken in turn.

## Changed outside the requirements

- **AC-PATH-08, the Merge mark:** on a Kiln run that is not running and not delivered, with every phase built and the audits done, the Merge mark names "Final pull request" or "Finalize delivery" (`src/home/scan.ts`, the `merge:` value with `PR_TITLE` and `DELIVERY_TITLE`) instead of the merge as AC-NEXT-02 names it. A code comment calls it deliberate; no PRD or technical design records it, and no test pins it. Record it in AC-PATH-08's Merge row, or revert it. AC-PATH-08's other 21 stated parts are covered; this part gets a test once its wording is decided.
