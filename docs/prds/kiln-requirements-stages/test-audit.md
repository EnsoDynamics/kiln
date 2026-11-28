# Test audit: Kiln Requirements Stages

**Status:** 37 Adequate, 22 Weak. The three remaining batches cover all 22 Weak rows. All scheduled red checks are complete.
**Last audit:** 2026-11-28, whole PRD. Review and feedback evidence checked at `0d5a2a0`. Other rows retain their Checked commits.
**PRD:** [Kiln Requirements Stages](kiln-requirements-stages-prd.md)

All 13 phases are closed. The re-audit covered all 59 criteria. A shared browser test helper had changed since the earlier grades. The three macOS feedback-receipt tests are collected on macOS. Opt-in provider proofs are excluded from the grades.

Phase 13 proves that a stage can retry after its agent exits before its first response, both before and after initialization. The integration test checks the stage identity, fresh provider session ID, absence of `--resume` and the changed model and effort. A response found in saved history prevents a second launch. A browser test also exercises Start again.

## Whole-PRD red checks at 857e63f

Each change below made its named test fail on the relevant assertion twice. The original files were restored byte for byte. The seven distinct tests then passed together in their respective runners (three unit or screen tests and four integration tests). The initial grading session ran only the named tests.

| Criterion | Deliberate break | Test that caught it |
|---|---|---|
| AC-MODEL-06 | Report a pre-response exit as a stage needing input | Stage-fallback integration, “relaunches a requirements stage after it exits before a response”, initialized case |
| AC-STAGE-06 | Give the wrong reason for refusing an early build | Requirements integration, “holds at both reviews and refuses a build without phase documents, including after reopening” |
| AC-FINAL-01 | Say Continue is available at the final review in its refusal | Same two-review test, HTTP refusal assertion |
| AC-PLAN-08 | Serve obsolete review content after refresh | Same two-review test, served HTML assertion |
| AC-STAGE-04 | Give the wrong reason for refusing Pause at a stakeholder review | Same two-review test, Pause refusal assertion |
| AC-HOME-05 | Label a paused run as working | Home screen, “lists what is under way first” |
| AC-PLAN-03 | Show the date the plan was read as the method update date | Requirements run controls screen, “keeps where the shown plan came from” |
| AC-TALK-02 | Mark a sent message as read before its receipt | Feedback integration, “shows feedback as sent until receipt” |
| AC-MODEL-02 | Assign an open design span to the ordinary requirements model row | Activity models, “puts the Next stage row on Refining the design” |
| AC-BEGIN-05 | Report zero phase documents for an existing phase plan | Started-by-hand integration, “opens today's Documents found for a PRD whose phase plan was written after Kiln first opened it” |

## Batch 1 of 5 — starting and completing requirements work

Independent reviewers graded all six rows Adequate. Five rose from Weak. AC-STAGE-02 retained its grade after the before-draft check and new coverage for ordinary stages. The reviewers grouped each row’s stated requirements afresh, so its denominator can differ from the earlier grade. Every part counted below has evidence in the normal suites.

| Criterion | Evidence added or checked | What the deliberate regressions changed |
|---|---|---|
| AC-STAGE-02 | Three clean Git fixtures stop on an explicitly unfinished report, a commit on another branch, or a rejected push. Each asserts one launch, the failed check and an unfinished stage. Chrome shows the named pre-draft skill for the person’s own session. | The displayed before-draft skill, unfinished-report reason, wrong-branch reason and rejected-push check name. |
| AC-MODEL-06 | Chrome checks the stopped model, its source and the remedy before retry. The running stage stays open while Chrome checks the fallback model, triggering limit and threshold on its card. | The source of the stopped choice and the fallback information on the current card. |
| AC-FINAL-04 | Chrome starts the build with two unconfirmed assumptions. The first phase’s commit and file land on the requirements branch in the bare origin. With preflight installed, the first build launch runs preflight. | The assumption count in the snapshot and on the screen, and the preflight session’s task. |
| AC-BEGIN-04 | The normal integration suite matches a hand draft, its branch and the complete first request to a sanitized authenticated recording before replaying its refinement. It checks that the review comes next and the refined PRD reaches origin. The CLI also checks both PRD checkpoint states and the standing shown for saved design and feedback checkpoints. | The hand-start instruction in both the hold and recorded-refinement cases, the refusal remedy and the two saved checkpoint labels. |
| AC-FINAL-06 | Chrome checks the disabled build, explanation and own-session command. Clicking Resume pushes the person’s exact plan commit before Start and displays the phase. | The worktree in the own-session command. |
| AC-BEGIN-07 | Chrome checks both source files, their actual Git commit and the proposed feature branch before Start. | The source files in the live snapshot. |

The package inventory also expects the five requirements-stage commands and the documented branch option on `kiln run`. Hiding `start-build` in the installed package’s help triggered the inventory assertion twice.

All 17 deliberate regressions failed their mapped tests twice. The original files were restored byte for byte and the affected tests passed. Kiln’s full verification ran in 33 minutes 47 seconds. All 1,463 unit and screen tests, 20 release tests and 19 Codex proof tests passed. Of 2,408 integration cases, 2,403 passed, three were skipped and two timing checks failed in the full run. The model-defaults watcher and the Ctrl+C completion check both passed on isolated rerun. Eleven package cases passed in the full package run and the corrected inventory case passed on rerun.

## Batch 2 of 5 — early and final stakeholder reviews

All seven assigned criteria rose from Weak to Adequate. Independent reviewers also raised AC-TALK-04 on shared evidence and identified one gap in AC-BEGIN-08. The requirements-stage test selects a hand-started branch and pushes to it, and the build test starts from an existing branch. The tests do not yet follow that same hand-started branch through its first build commit. Batch 3 covers that handoff.

- **AC-EARLY-02 and AC-EARLY-03.** Chrome checks the review link, readiness time and return at final review. It submits both a multiline reply and free-text feedback, continues without feedback, and displays a command for the person's own session. Resume names the uncommitted file. After the edit is committed, Kiln refreshes the review and advances to design without another early stop.
- **AC-EARLY-04 and AC-EARLY-05.** The early feedback session receives the exact message in a fresh launch. Its pushed commit holds the change to the PRD, assumption, mockup and review. A separate run changes the wait setting while refinement is running, makes the review, proceeds to design and refuses a later setting change.
- **AC-FINAL-02 and AC-FINAL-03.** Chrome follows the final link after a personal edit. The served review contains the open question and omits the resolved one. Feedback sent from the final screen changes the PRD, design and phase plan in the applying commit. The browser shows the revised phase title at the final stop. Kiln runs one extra refresh for stale inputs and reuses the review when the feedback session updates it.
- **AC-FINAL-05.** A reported hand refinement of either the PRD or design requires confirmation. The API refuses an unconfirmed Start and Chrome can start after checking the box. A run whose refinements were both performed by Kiln shows no confirmation.
- **AC-TALK-04.** The outgoing request explicitly directs the agent to update the design and phase plan. Git supplies both files at the reported applying commit. The requirements plan displays the applying SHA. The local agent scripts supply editorial changes for these tests.

Seventeen deliberate regressions failed their targeted assertions twice. They changed the two review refusal reasons, review URL, served review content, readiness date, own-session command, early feedback text, final refresh timestamp, visible wait setting, confirmation refusal, Continue label, feedback submitted from the browser, feedback instruction for the design and plan, delivery receipt status, finished-stage model effort, the model row for an open design span and the scope of a saved model choice. Every modified file was restored byte for byte and its targeted tests passed.

Kiln’s full verification (`npm run verify`) took 33 minutes 54 seconds. Dependency, lint and type checks passed, as did all 1,463 unit and screen tests, 20 release tests and 19 Codex proof tests. The integration run passed 2,407 cases and skipped three. The previously observed model-defaults watcher timed out waiting for its file-change notification during the full run, then passed unchanged in isolation in 8 seconds. All 12 installed-package cases passed in 2 minutes 26 seconds (`npm run test:package` on the locally packed build).

## By criterion

The sections above identify the revision and scope of their red checks. Test references below also retain deliberate breaks observed in earlier audits.

| Criterion | Grade | Parts covered | Tests | Code | Checked |
|---|---|---|---|---|---|
| AC-BEGIN-01 — `kiln run` accepts source material | Weak | 1 of 4 | `src/requirements/source.integration.test.ts::opens a committed brief through kiln run…` | `src/kiln-command.ts`, `src/prd-location.ts` | 2026-11-28 `0d5a2a0` |
| AC-BEGIN-02 — Kiln starts only from source material it can name | Weak | 8 of 10 | `src/requirements/source.integration.test.ts`, `src/kiln-run-reset.integration.test.ts` | `src/requirements/source.ts` (`inspectSource`) | 2026-11-28 `0d5a2a0` |
| AC-BEGIN-03 — Source material must be committed on the shared branch | Weak | 6 of 8 | `src/requirements/source.integration.test.ts::names what to commit…` | `src/requirements/source.ts` | 2026-11-28 `857e63f` |
| AC-BEGIN-04 — A PRD started by hand continues from where it stands (high risk) | Adequate | 10 of 10 | `src/requirements/started-by-hand.integration.test.ts` (CLI checkpoint refusals, saved standing, authenticated first-stage replay) | `src/requirements/branches.ts` (`partWayProblems`), `src/kiln-command.ts` | 2026-11-28 `e758e22` |
| AC-BEGIN-05 — A PRD that already has its phase plan starts as it does today (high risk) | Adequate | 4 of 4 | `src/requirements/started-by-hand.integration.test.ts::opens today's Documents found for a PRD whose phase plan was written after…` (red check: red) | `src/kiln-command.ts` (`adoptBuild`) | 2026-11-28 `857e63f` |
| AC-BEGIN-06 — Source material gets its feature branch when the PRD draft starts | Weak | 6 of 11 | `src/requirements/requirements.integration.test.ts::offers a new branch for source material…` | `src/engine/engine.ts` (`startChoice`), `src/engine/worktree-setup.ts` | 2026-11-28 `0d5a2a0` |
| AC-BEGIN-07 — Before Start shows what Kiln found (high risk) | Adequate | 6 of 6 | `src/requirements/source.integration.test.ts` (Chrome), `view/src/screens/requirements-location-screens.test.ts`, `src/requirements/requirements.integration.test.ts` (header after drafting) | `view/src/screens/Requirements.svelte` | 2026-11-28 `e758e22` |
| AC-BEGIN-08 — A PRD started on a branch of its own continues on it | Weak | 2 of 3 | `src/requirements/started-by-hand.integration.test.ts`, `src/engine/start-from-branch.integration.test.ts` | `src/kiln-command.ts` (`adoptStartedByHand`) | 2026-11-28 `0d5a2a0` |
| AC-PLAN-01 — The requirements plan lists every stage, then the build | Weak | 6 of 7 | `src/requirements/plan.integration.test.ts::reads the plan once…`, `view/src/screens/requirements-plan-screens.test.ts` | `src/requirements/rows.ts` (`plannedRows`) | 2026-11-28 `857e63f` |
| AC-PLAN-02 — The plan comes from the installed method, not from Kiln | Adequate | 4 of 4 | `src/agents/metadata.integration.test.ts`, `src/requirements/plan.integration.test.ts` (merged method stages and newly reported skill), `src/requirements/run-controls.integration.test.ts` (installed method in launch prompt) | `src/agents/codex-metadata.ts`, `src/requirements/plan.ts`, `src/engine/engine.ts` | 2026-11-28 `857e63f` |
| AC-PLAN-03 — The plan is read once and kept until the installed method changes (high risk) | Adequate | 9 of 9 | `src/requirements/plan.integration.test.ts`, `src/home/home-plan.integration.test.ts`, `view/src/screens/requirements-run-controls-screens.test.ts` (red: wrong update date and a version leak) | `src/engine/engine.ts` (`startPlanRead`), `src/home/home-plan.ts` | 2026-11-28 `857e63f` |
| AC-PLAN-04 — While the plan is being read, the screen says so | Adequate | 5 of 5 | `src/requirements/plan.integration.test.ts::starts while the plan is read…`, `src/requirements/plan-notices-and-pushes.integration.test.ts` | `src/engine/engine.ts` (`planView`) | 2026-11-28 `857e63f` |
| AC-PLAN-05 — Start never waits for the plan | Adequate | 5 of 5 | `src/requirements/plan.integration.test.ts::starts while the plan is read…` | `src/engine/engine.ts` (`driveRequirements`) | 2026-11-28 `857e63f` |
| AC-PLAN-06 — Each stage's session decides what runs, and reports it | Weak | 9 of 10 | `src/requirements/run-controls.integration.test.ts`, `src/requirements/plan.test.ts` | `prompts/requirements-stage.txt`, `prompts/requirements-plan.txt` | 2026-11-28 `857e63f` |
| AC-PLAN-07 — A method updated during a run changes the plan, not the work done | Weak | 5 of 6 | `src/requirements/plan.integration.test.ts::reads the plan once…` | `src/engine/engine.ts` (`refreshRequirementsPlan`) | 2026-11-28 `857e63f` |
| AC-PLAN-08 — Kiln's stops follow milestones, not stages (high risk) | Adequate | 13 of 13 | `src/requirements/started-by-hand.integration.test.ts`, `src/requirements/requirements.integration.test.ts`, `src/requirements/stages.test.ts`, `src/requirements/plan.integration.test.ts` (red: ignores an existing design and fails to open the review) | `src/engine/engine.ts` (`judgeRequirements`, `hasRequirementsDesign`) | 2026-11-28 `0d5a2a0` |
| AC-STAGE-01 — One fresh session for each stage | Weak | 2 of 3 | `src/requirements/run-controls.integration.test.ts`, `src/requirements/plan.integration.test.ts` | `src/engine/engine.ts` (`launchRequirementStage`) | 2026-11-28 `857e63f` |
| AC-STAGE-02 — A stage is finished only when its work is on the feature branch (high risk) | Adequate | 15 of 15 | `src/requirements/plan-notices-and-pushes.integration.test.ts`, `src/requirements/requirements.integration.test.ts`, `src/requirements/run-controls.integration.test.ts`, `src/requirements/stage-pause-now.integration.test.ts` | `src/engine/engine.ts` (`judgeRequirements`) | 2026-11-28 `e758e22` |
| AC-STAGE-03 — The running screen shows every stage's state | Weak | 7 of 12 | `view/src/screens/requirements-plan-screens.test.ts`, `src/requirements/plan.integration.test.ts` | `src/engine/snapshot.ts` (`requirementsView`) | 2026-11-28 `857e63f` |
| AC-STAGE-04 — A stage session gets what a phase session gets (high risk) | Adequate | 28 of 28 | `src/requirements/run-controls.integration.test.ts`, `src/requirements/stage-pause-now.integration.test.ts`, `src/requirements/requirements.integration.test.ts`, `src/requirements/started-by-hand.integration.test.ts`, `view/src/screens/requirements-run-controls-screens.test.ts` (red: billing hold assigned to the wrong session and pending pause carried past review) | `src/engine/engine.ts` (`driveRequirements`, `controlView`, `pause`) | 2026-11-28 `0d5a2a0` |
| AC-STAGE-05 — The terminal shows and controls the same things | Weak | 7 of 13 | `src/requirements/feedback.integration.test.ts::takes feedback and the early review setting from the terminal…` | `src/control/client.ts`, `src/control/commands.ts` | 2026-11-28 `857e63f` |
| AC-STAGE-06 — The build never starts by itself (high risk) | Adequate | 3 of 3 | `src/requirements/requirements.integration.test.ts::holds at both reviews…` (red: wrong before-final refusal reason; launch guard kept in place) | `src/engine/engine.ts` (`startRequirementsBuild`, `continue`) | 2026-11-28 `0d5a2a0` |
| AC-NOTE-01 — The draft's key statements are shown while the refinement runs | Weak | 4 of 5 | `src/requirements/feedback.integration.test.ts`, `view/src/screens/requirements-feedback-screens.test.ts` | `view/src/screens/Running.svelte` | 2026-11-28 `0d5a2a0` |
| AC-NOTE-02 — The early review replaces them | Adequate | 1 of 1 | `src/requirements/feedback.integration.test.ts::applies feedback across every document…` | `src/engine/snapshot.ts` | 2026-11-28 `857e63f` |
| AC-TALK-01 — The running screen takes feedback during every requirements stage | Weak | 5 of 7 | `src/requirements/feedback.integration.test.ts` | `prompts/requirements-stage.txt`, `view/src/screens/Running.svelte` | 2026-11-28 `857e63f` |
| AC-TALK-02 — Feedback with no session to read it is applied before the next stage (high risk) | Adequate | 9 of 9 | `src/requirements/feedback.integration.test.ts`, `view/src/screens/requirements-feedback-screens.test.ts` (red: premature read timestamp, missing Read state, and incorrect queued message state) | `src/engine/engine.ts` (`deliverFeedback`, `observeFeedbackReceipt`) | 2026-11-28 `0d5a2a0` |
| AC-TALK-03 — Sending feedback never stops the run | Adequate | 2 of 2 | `src/requirements/feedback.integration.test.ts::applies feedback across every document…` | `src/engine/engine.ts` (`addFeedback`) | 2026-11-28 `857e63f` |
| AC-TALK-04 — Feedback reaches every document already written | Adequate | 4 of 4 | `src/requirements/feedback.integration.test.ts` (outgoing feedback scope and applied Git content), `view/src/screens/requirements-feedback-screens.test.ts` | `src/engine/snapshot.ts` (`requirementsView`) | 2026-11-28 `0d5a2a0` |
| AC-EARLY-01 — Kiln has the early review made, opens it and waits | Adequate | 4 of 4 | `src/requirements/requirements.integration.test.ts::holds at both reviews…`, `src/requirements/started-by-hand.integration.test.ts::opens the early review…` (red check: opening suppressed) | `src/engine/engine.ts`, `src/kiln-command.ts` (`openStakeholderReview`) | 2026-11-28 `0d5a2a0` |
| AC-EARLY-02 — The screen says this is the early review | Adequate | 5 of 5 | `src/requirements/feedback.integration.test.ts` (Chrome, own-session edits) | `view/src/screens/Requirements.svelte` | 2026-11-28 `0d5a2a0` |
| AC-EARLY-03 — The person answers in one of three ways | Adequate | 8 of 8 | `src/requirements/feedback.integration.test.ts`, `src/requirements/plan-notices-and-pushes.integration.test.ts`, `src/requirements/requirements.integration.test.ts` | `src/engine/engine.ts` (`leaveRequirementsReview`) | 2026-11-28 `0d5a2a0` |
| AC-EARLY-04 — One round of feedback, then on | Adequate | 9 of 9 | `src/requirements/feedback.integration.test.ts` (feedback across every document), `view/src/screens/requirements-feedback-screens.test.ts` | `src/engine/engine.ts` (`driveRequirements`) | 2026-11-28 `0d5a2a0` |
| AC-EARLY-05 — One setting turns the wait off | Adequate | 7 of 7 | `src/requirements/feedback.integration.test.ts` (wait changed during refinement), `src/requirements/plan.integration.test.ts` | `src/engine/engine.ts` (`waitAtEarlyReviewSetting`) | 2026-11-28 `0d5a2a0` |
| AC-FINAL-01 — Kiln always stops before the build (high risk) | Adequate | 3 of 3 | `src/requirements/requirements.integration.test.ts::holds at both reviews…` (red check: red) | `src/engine/engine.ts` (`driveRequirements`) | 2026-11-28 `0d5a2a0` |
| AC-FINAL-02 — The final review, the phase plan and Start are one screen | Adequate | 10 of 10 | `src/requirements/feedback.integration.test.ts`, `src/requirements/requirements.integration.test.ts`, `view/src/screens/requirements-feedback-screens.test.ts` | `view/src/screens/Requirements.svelte`, `view/src/App.svelte` | 2026-11-28 `0d5a2a0` |
| AC-FINAL-03 — Feedback here comes back to the same screen | Adequate | 7 of 7 | `src/requirements/feedback.integration.test.ts` (both final feedback refresh paths) | `src/engine/engine.ts` (`readyReview`) | 2026-11-28 `0d5a2a0` |
| AC-FINAL-04 — Starting the build is how the person says the review is done (high risk) | Adequate | 6 of 6 | `src/requirements/requirements.integration.test.ts` (both reviews and planned preflight), `view/src/screens/requirements-feedback-screens.test.ts` | `src/engine/engine.ts` (`startRequirementsBuild`), `src/engine/snapshot.ts` | 2026-11-28 `e758e22` |
| AC-FINAL-05 — Kiln doesn't ask whether the PRD was refined when it ran the refinements | Adequate | 3 of 3 | `src/requirements/feedback.integration.test.ts` (Chrome, each hand-refinement variant and both refinements by Kiln) | `src/engine/engine.ts` (`needsRefinementConfirmation`) | 2026-11-28 `0d5a2a0` |
| AC-FINAL-06 — Kiln builds only from a phase plan (high risk) | Adequate | 9 of 9 | `src/requirements/requirements.integration.test.ts` (Chrome controls, command and pushed plan commit) | `view/src/screens/Requirements.svelte`, `src/engine/snapshot.ts` | 2026-11-28 `e758e22` |
| AC-MODEL-01 — Every stage row shows its model, with Change | Adequate | 7 of 7 | `src/requirements/plan.integration.test.ts`, `src/requirements/stage-fallback.integration.test.ts` (red checks: wrong running and finished model effort) | `src/engine/snapshot.ts`, `src/engine/activity-models.ts` | 2026-11-28 `0d5a2a0` |
| AC-MODEL-02 — Requirements stages default to the most capable model, and refining the design to one model down (high risk) | Adequate | 12 of 12 | `src/models/model-defaults.test.ts`, `src/requirements/plan.integration.test.ts`, `src/server/change-models-browser.integration.test.ts` (red checks: wrong plan and feedback model, and refining beyond design ready) | `src/engine/activity-models.ts` (`rowOfActivity`), `src/engine/engine.ts` | 2026-11-28 `0d5a2a0` |
| AC-MODEL-03 — A changed stage can be remembered for every PRD | Adequate | 7 of 7 | `src/server/change-models-browser.integration.test.ts::remembers the requirements skill…`, `src/requirements/plan.integration.test.ts` (red check: wrong checkbox scope) | `view/src/components/RowModel.svelte` | 2026-11-28 `0d5a2a0` |
| AC-MODEL-04 — A remembered choice that no longer matches falls back, and says so | Adequate | 6 of 6 | `src/requirements/run-controls.integration.test.ts::says on a PRD's first plan that a saved choice no longer applies…` | `src/engine/snapshot.ts` (`requirementsView`) | 2026-11-28 `857e63f` |
| AC-MODEL-05 — Stage models can be changed from a terminal | Adequate | 5 of 5 | `src/requirements/plan.integration.test.ts::changes a stage's model… from a terminal` (red check: wrong Requirements stages command result) | `src/control/model-defaults-command.ts` | 2026-11-28 `857e63f` |
| AC-MODEL-06 — Requirements stages follow the rules a phase follows for its model (high risk) | Adequate | 15 of 15 | `src/requirements/stage-fallback.integration.test.ts` (both pre-response exits, changed model, late response and original agent), `src/server/change-models-browser.integration.test.ts` (Needs you retry), `src/engine/activity-models.test.ts`, `view/src/screens/requirements-plan-screens.test.ts`, `src/requirements/plan.integration.test.ts` | `src/engine/engine.ts`, `src/engine/snapshot.ts`, `src/engine/activity-models.ts`, `view/src/screens/NeedsYou.svelte` | 2026-11-28 `e758e22` |
| AC-HOME-01 — `kiln new`, or `kiln` with nothing named, opens the home screen | Adequate | 6 of 6 | `src/home/home.integration.test.ts`, `view/src/screens/home-screens.test.ts` (red check: wrong Home address) | `src/home/home.ts`, `view/src/main.ts` | 2026-11-28 `857e63f` |
| AC-HOME-02 — Ready to start lists source material nothing was written from yet | Weak | 11 of 19 | `src/home/home.integration.test.ts`, `src/home/scan.integration.test.ts` | `src/home/scan.ts` | 2026-11-28 `857e63f` |
| AC-HOME-03 — Not ready yet says why | Adequate | 8 of 8 | `src/home/scan.integration.test.ts::puts material a checkout's copy differs from…` (red check: red) | `src/home/scan.ts` (`uncommitted`) | 2026-11-28 `857e63f` |
| AC-HOME-04 — Under way lists every unfinished PRD, at the stage it reached | Weak | 12 of 14 | `src/home/scan.integration.test.ts`, `src/home/scan-lines-and-copies.integration.test.ts` | `src/home/scan.ts` (`recordLine`) | 2026-11-28 `857e63f` |
| AC-HOME-13 — Each item is listed in one place, read from file names and Git | Weak | 19 of 23 | `src/home/scan.integration.test.ts`, `src/home/home.integration.test.ts` | `src/home/scan.ts` (`scanRepository`) | 2026-11-28 `857e63f` |
| AC-HOME-05 — Each PRD opens in a Kiln of its own (high risk) | Adequate | 11 of 11 | `src/home/home.integration.test.ts`, `src/home/scan.integration.test.ts`, `view/src/screens/home-screens.test.ts` (red checks: wrong popup address, paused probe and caption) | `src/home/home.ts`, `src/home/scan.ts`, `src/control/client.ts`, `view/src/screens/Home.svelte` | 2026-11-28 `857e63f` |
| AC-HOME-06 — The screen explains how to bring source material in | Weak | 3 of 8 | `view/src/screens/home-screens.test.ts` | `view/src/screens/Home.svelte` (`bringIn`) | 2026-11-28 `857e63f` |
| AC-HOME-07 — The list keeps itself current | Weak | 1 of 2 | `src/home/home.integration.test.ts::lists each item in one place…, keeps the list current…` | `view/src/screens/Home.svelte` (`EventSource`) | 2026-11-28 `857e63f` |
| AC-HOME-08 — In a repository, the home screen covers the whole repository | Adequate | 1 of 1 | `src/home/home.integration.test.ts::lists each item in one place…` | `src/home/home.ts` (`homeScope`) | 2026-11-28 `857e63f` |
| AC-HOME-09 — In a folder of repositories, it covers each repository directly inside | Weak | 3 of 5 | `src/home/home.integration.test.ts::covers each repository directly inside a folder…` | `src/home/scan.ts` (`repositoriesIn`), `view/src/screens/Home.svelte` | 2026-11-28 `857e63f` |
| AC-HOME-10 — A PRD that changes several repositories is listed once | Weak | 2 of 3 | `src/home/home.integration.test.ts`, `src/home/scan-lines-and-copies.integration.test.ts` | `src/home/home.ts` (`buildHomeList`) | 2026-11-28 `857e63f` |
| AC-HOME-11 — With nothing found, the screen leads with bringing source material in | Weak | 1 of 4 | `view/src/screens/home-screens.test.ts::with nothing found…` | `view/src/screens/Home.svelte` | 2026-11-28 `857e63f` |
| AC-HOME-12 — PRDs with nothing showing live work are folded away at the end | Weak | 6 of 8 | `src/home/scan.integration.test.ts`, `view/src/screens/home-screens.test.ts` | `src/home/scan.ts`, `view/src/screens/Home.svelte` | 2026-11-28 `857e63f` |
| AC-GUIDE-01 — The public guide covers the requirements stages | Adequate | 8 of 8 | `src/readme-requirements.test.ts` (red check: red) | `README.md`, `AGENTS.md` | 2026-11-28 `857e63f` |

## To fix, in order

**Batch 3 of 5:** AC-BEGIN-06, AC-BEGIN-01, AC-BEGIN-03, AC-BEGIN-02, AC-BEGIN-08, AC-PLAN-01, AC-PLAN-06, AC-PLAN-07
**Batch 4 of 5:** AC-STAGE-05, AC-STAGE-03, AC-TALK-01, AC-STAGE-01, AC-NOTE-01
**Batch 5 of 5:** AC-HOME-02, AC-HOME-06, AC-HOME-13, AC-HOME-11, AC-HOME-04, AC-HOME-12, AC-HOME-09, AC-HOME-07, AC-HOME-10

Short names: RQ = `src/requirements/requirements.integration.test.ts`, RC = `src/requirements/run-controls.integration.test.ts`, FB = `src/requirements/feedback.integration.test.ts`, PI = `src/requirements/plan.integration.test.ts`, SF = `src/requirements/stage-fallback.integration.test.ts`, SH = `src/requirements/started-by-hand.integration.test.ts`, SI = `src/requirements/source.integration.test.ts`, FS = `view/src/screens/requirements-feedback-screens.test.ts`, HI = `src/home/home.integration.test.ts`, HS = `view/src/screens/home-screens.test.ts`, SC = `src/home/scan.integration.test.ts`, SL = `src/home/scan-lines-and-copies.integration.test.ts`. The view suite renders on the server only (no DOM environment), so parts about clicks, `onMount` or the clipboard need a headless-Chrome integration test in the pattern of `src/server/*-browser.integration.test.ts` (`src/test-support/headless-chrome.ts`).

**Weak**

- **AC-BEGIN-06**: 6 of 11. The source-folder branch name and the first build commit on the requirements branch are now covered. Exercise a local-only commit on the shared branch, the default planned-PRD name, retention of branch and worktree when the draft reports another PRD folder, lookup by that new folder, and one closing pull request.
- **AC-BEGIN-01**: 1 of 4. The browser opens for a committed brief. Verify successful opening for an intake record, an initiative with `--prd`, and a planned PRD selected from Home.
- **AC-BEGIN-03**: 6 of 8. A brief written but not committed, through `kiln run`; an initiative list written but never committed, through `inspectSource`. Fix in SI: both, with exact messages; pin "Commit the changes under … on develop:" exactly.
- **AC-BEGIN-02**: 8 of 10. A source folder an initiative was written from (`docs/initiatives/<name>` in `writtenOnAnyBranch`). Fix in SI: commit the brief, then the initiative list on a branch, expect "docs/initiatives/x was written from source-material/x."; also a `docs/changes/` folder and a folder holding neither document. Exercise the missing-document and consumed-source refusals through the actual CLI and assert the diagnostic and zero browser opens.
- **AC-BEGIN-08**: 2 of 3. Follow a hand-started PRD on a nondefault branch through Start the build. Assert the first phase commit and the earlier requirements commit are both reachable from that same branch on the bare origin.
- **AC-PLAN-01**: 6 of 7. Each row's skill name at the engine (`plannedRows`). Fix in PI test 1: assert `rows.map(r => r.skill)` before Start and after the method update.
- **AC-PLAN-06**: 9 of 10. Never a step before the PRD is written: the stage prompt's "If the next step precedes PRD drafting … run nothing and report" and the plan-read prompt's "Leave out every step that comes before the PRD is written". Fix: assert both in RC's fresh-prompt test and PI's `planReadCalls()[0].prompt`.
- **AC-PLAN-07**: 5 of 6. The next stage waits for the re-read at a stage boundary. Fix in PI: update the method while stage 1 runs, hold read 2 on a signal file, assert no new stage call while held, then the next stage launches from the new plan with the notice.
- **AC-STAGE-05**: 7 of 13. `kiln status` at the early review (state, text line); `kiln continue` at the early review; `kiln start-build` succeeding, with `--refinement-confirmed`; a planned PRD's start path; the status listing by `source-material/<folder>`. Fix: in FB's terminal test run each command and assert the outcome.
- **AC-STAGE-03**: 7 of 12. PRD totals: running time from Start and waiting time at either review (`feature.timing`); done and running times read from the engine rather than injected; the running row's skill. Fix in PI: drive a run to each review and assert `runningMs`/`waitingMs`; assert `finishedAt` and `startedAt` against the record; include `skill` in the `rows()` helper.
- **AC-TALK-01**: 5 of 7. The stage prompt's "Kiln feedback <id>:" work-it-in instruction and the `Running.svelte` feedback box. Fix: assert the prompt sentence and report ask in FB's live-delivery test; the same `Running.svelte` render as AC-NOTE-01 asserting the box and Send.
- **AC-STAGE-01** (2 of 3). Ordinary consecutive stages do not assert a distinct provider session ID or the absence of `--resume`. In PI, compare the two ordinary stage launches, including their worktree and installed-method prompts.
- **AC-NOTE-01**: 4 of 5. `Running.svelte` mounting the note. Fix: render `Running.svelte` with a `requirements` view carrying `draftNote` in FS; also a later report's `draft` never replaces the first, and a PRD drafted by hand shows none.
- **AC-HOME-02**: 11 of 19. An intake record's name from its heading, its kind and where; a planned PRD's initiative title (headings always match folder names in the fixtures) and where; Review and start opening the screen before Start (intake and planned PRD never opened); a dependency Kiln built but the initiative doesn't mark in production still named; the waits-for line holding back neither Start nor the build. Fix in SC and HI: headings that differ from folder names, `kind: "intake"` and `where`; open each kind and assert the child is not started; a dependency with a completed record; open and start a waiting planned PRD.
- **AC-HOME-06**: 3 of 8. What source material is, how much is enough, the conversation in the person's own agent session, "appears under Ready to start … Kiln takes it from the PRD on", and the Copy prompt button copying the prompt. Fix: `toContain` assertions in HS; a headless-Chrome test that stubs `navigator.clipboard.writeText` and clicks Copy prompt.
- **AC-HOME-13**: 19 of 23. Never commit-subject wording; a planned PRD named by the directory its row gives; a planned PRD Kiln started a PRD from not listed; a planned PRD with a `docs/prds/` or `docs/changes/` folder of its directory's name not listed. Fix in SC: a misleading commit subject; a row whose directory differs from its name; a started record with `origin.kind: "planned_prd"` (and a never-started one that leaves the row listed); the PRD-folder variants.
- **AC-HOME-11**: 1 of 4. Each kind's full entry (brief, raw material, something bigger) is pinned only by its first words. Fix in HS: pin each entry and the prompt with Copy prompt in the leading panel; in HI a repository whose only source folder holds notes counts as nothing found.
- **AC-HOME-04**: 12 of 14. A run stopped at either review ("… review has been ready since …") never reached in `recordLine`; a line waiting through its record goes to the top when the probe gives no feature. Fix in SL: records at `early_review` and `final_review` with `readySince` and a fixed TZ; a review-stopped record and a Needs-you phase stop with the probe `not_running`, asserting `waitsForYou` and first place.
- **AC-HOME-12**: 6 of 8. Folded away, closed until opened (`<details class="folded">` with no `open`); a folded line opens like a PRD under way. Fix: assert the raw markup in HS; `page.open()` the folded Saved addresses item in HI.
- **AC-HOME-09**: 3 of 5. A repository deeper than directly inside not covered; the repository filter narrowing the list. Fix in HI: a nested repository and a plain folder, both absent; two repositories with items merged; a headless-Chrome test clicking a filter (or move the filtering into `view/src/lib/home.ts` and unit-test it).
- **AC-HOME-07**: 1 of 2. The open page showing the new item (`Home.svelte`'s `home` event listener never runs). Fix: a headless-Chrome test that opens `/home`, commits a brief on develop and waits for it under Ready to start with no navigation.
- **AC-HOME-10**: 2 of 3. Listed once with no line under another in-scope repository it changes: a started record listing a second repository in the folder is never set up. Fix in HI's folder test: create acme-admin in the folder and a started record for customer-returns listing it; expect one line under acme-shop with `alsoChanges: ["acme-admin"]` and acme-admin in `nothingFound`.

**Strong, if asked** (high-risk criteria)

- **AC-FINAL-01:** seen to fail on its riskiest part (the final review carrying on). The stale-review refresh and the no-new-session path are not yet seen to fail; a changed-then-restored input and a review session leaving the review stale are untested. Fix: those two cases, then a red check on each part.
- **AC-STAGE-04:** billing hold ownership and pending pause were seen to fail. Red-check each other stated part where safe and test interrupted runs on the other agent.
- **AC-STAGE-06:** the early refusal reason was seen to fail. Red-check the remaining observable decisions without bypassing the build launch protection.
- **AC-PLAN-08:** the design-begun decision and review opening were seen to fail. Red-check each other milestone action and both forms of a current review.
- **AC-PLAN-03:** the update date and version leak were seen to fail. Red-check the remaining observable outcomes without bypassing the metered launch protection.
- **AC-TALK-02:** receipt timing, the visible Read state and queueing were seen to fail. Red-check each other feedback path and state.

- **AC-HOME-05:** The destination, paused state and wording were seen to fail. The remaining parts have not each been red-checked.
- **AC-BEGIN-04, AC-BEGIN-05, AC-BEGIN-07, AC-FINAL-04, AC-FINAL-06, AC-MODEL-02, AC-MODEL-06, AC-STAGE-02:** Full coverage of the stated parts. Reaching Strong requires breaking each part safely and covering the implied cases as well.

## Waiting

None. Phase 13 closed the pre-response retry gap.

## Accepted

None.

## Next activity

Kiln starts the third fixing batch. All remaining rows are Weak and none is marked high risk. The person may accept them explicitly.

```text
kiln source and plan tests
PRD: Kiln Requirements Stages
Scope: whole PRD, all phases
This chat: continues its test audit, fixing AC-BEGIN-06, AC-BEGIN-01, AC-BEGIN-03, AC-BEGIN-02, AC-BEGIN-08, AC-PLAN-01, AC-PLAN-06, AC-PLAN-07.

Re-run the installed test-audit skill on docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md.
Use the assigned Kiln worktree and feature/kiln-requirements-stages. Take Batch 3 of 5 in the adjacent test-audit.md. Kiln supplies the execution, activity and submission contract.
```
