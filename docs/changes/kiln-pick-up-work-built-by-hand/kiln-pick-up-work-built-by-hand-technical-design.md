# Technical Design: Kiln Pick Up Work Built by Hand

**PRD:** [Kiln Pick Up Work Built by Hand](kiln-pick-up-work-built-by-hand-prd.md) · **Assumptions:** [RULE-001 open](kiln-pick-up-work-built-by-hand-assumptions.md) · **Mockup:** [five states](mockups/kiln-pick-up-work-built-by-hand.html)

## Overview

Two gaps close with three changes. All three reuse machinery that already exists.

- **One answer to "which branch".** The home screen's choice of the copy a PRD's line reads, which today sits inside `scanRepository`, becomes one exported function. The home scan, Documents found and a finished run's page all call it. So **Start from** selects the branch the home line reads (AC-PICKUP-06), by construction rather than by a second rule kept in step. The choice itself changes in three cases, for every caller: after a finished run, only a branch that adds or changes a phase document is read; a merge Kiln confirmed on GitHub counts by any merge method; and commits made on a finished run's branch after its merge don't make it unmerged unless one adds or changes a phase document.
- **A continuation can adopt a branch that already exists.** On a finished run, the plan check gains a third source: a branch holding later work. Continue on that source activates a fresh execution, as today. Its repositories are set up as Run Restart sets up an existing branch, not cut fresh from the base, and no plan push is opened (AC-PICKUP-01 to 03, 07).
- **An audit run by hand becomes a counted audit in Kiln's private state.** On Start or Continue, the home's hand-run audit reader (`handRunAudits`) is called on the branch Kiln will work on. Each audit it finds done becomes an audit activity whose result is "counted by hand", in the way an audit marked complete already carries a waiver result. `auditNext`, currentness and the final "Current completion audits" check treat that result as a passed audit, measured from a snapshot of the commits the execution starts from. Nothing is written into the repository (AC-HAND-01 to 03).

No new service, store, command family or dependency. No Enso Method skill changes. Kiln reads only the `delivery audit complete (whole PRD)` commit, `test-audit.md`'s Status line, the branch history and the phase documents, as the home already does (AGENTS.md, "The Enso Method stands alone").

## Existing Code

**Posture: Preserve.** Kiln is released. Every path this design does not name behaves as today.

- **Reused:** the home's copy selection and `handRunAudits` with its multi-repository check (`unchangedElsewhere`); Run Restart's branch list, `classifyBranch`, existing-branch preview, `startPause` and `setUpExistingEntry` steps 1 and 2; the finished-run plan check, leaf accounting, readiness, proposal, journalled acceptance and `activateExecution`, including activation's fold of accounted leaves into the fresh baseline's completions; `leavesClosedAtRunBase` (AC-DEV-03); `effectiveAudit` and its waiver-result pattern; `auditNext`, `compareSnapshots` and `requireCurrentAudits`; the preflight due mark and `preflight.planned.before`; final delivery's reuse of a branch's open pull request.
- **Kept, and not visible from the code alone:**
  - The home's choice of the copy a line reads changes in three cases only (§Choosing the Branch): a finished run's line doesn't fall back to a branch that changed no phase document; a delivery counts as merged when its merge is confirmed but Git ancestry can't show it; and commits made on a finished run's branch after its merge leave it merged unless one adds or changes a phase document. Every other line reads the copy it reads today. Which reader decides a line's audits changes in one case only: a finished run's own branch with a phase added since the run (§Counting Audits Run by Hand).
  - A continuation from the base branch, which is today's offer, keeps its source, its plan push, its proposal-id check and its setup. Only its readiness changes: a confirmed merge proves more phases (§The Plan Check on a Finished Run, "What proves a phase reached the base").
  - Resume and audits run by hand during a run are untouched. Only Start on Documents found and Continue on a finished page count an audit run by hand (PRD, Out of Scope).
  - The finished run's own branch, while its pull request waits to merge, is never a Start from choice (AC-WAIT-01 governs it).
  - A counted audit is not a loop. Loop limits and "Loop _n_ · max _limit_" (AC-BATCH-03) count only audits Kiln ran.

## Architecture

The existing local TypeScript application: the engine, its loopback server, the Svelte view and the `kiln` command line. The engine and its command journal remain the only owner of every change. The home reads local refs and origin's remote-tracking refs as last fetched. Documents found and a finished run's page correct those refs by asking origin (§Choosing the Branch, "When origin has moved"). Whether a choice is available, and its preview, are read as Run Restart reads them, fetching commits this machine lacks. The plan check's existing fetch of the remote base is unchanged, and the delivery reading fetches a merged pull request's head commit when this machine lacks it.

**Storage.** The PRD record gains the finished page's Start from choice. An audit activity gains an optional counted-by-hand result, stored beside waiver results in the audit store. A pull request reading gains the merged head. A proposal and an acceptance gain a branch source. A saved Start from choice on Documents found is only ever a person's. All are private state under the state root, at schema 33 (§Data Models).

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| How Start from and the home agree on the branch (AC-PICKUP-06, AC-HAND-03) | The copy selection in `scanRepository` (merged shared copy, the run's worktree, the run's branch unless it is merged, the newest branch carrying phase work, the newest branch holding the documents unless the run is finished, the shared branch) moves into one exported function, `lineCopy`. The scan, Documents found's default and the finished page's default call it with the same deliveries and the same exclusion of branches other runs started | AC-HAND-03 holds only if both read the same branch. Two rules kept in step drifted once already: `kiln run` selects the newest branch *holding* the documents (AC-BEGIN-08), while the home prefers the newest branch carrying *phase work*. That disagreement is exactly what AC-PICKUP-06 replaces |
| What "later work" is in code | The branches `holdingByDirectory` returns for the PRD directory, less other runs' branches: commits changing the directory that neither copy of the base has, with content that differs from both. For a finished run, only those that carry phase work: the branch's own commits, those neither copy of the base nor a delivered head holds, touched a phase document, and its content is missing from both copies of the base or differs from both (RULE-001). `lineCopy`, its merged test and `changedPhases` all use this one test. Before a run finishes, and for a PRD Kiln never ran, the home's phase-work test is today's, which compares content only | It is the PRD's definition, and the home already computes both, except the own-commits test for a finished run. Phase work is its test for whether merged work leaves Finished, so the page offers only branches that keep the PRD out of Finished. Content alone would count a branch cut before the run's phases closed, which changed none of them |
| How audits run by hand are counted (AC-HAND-01) | `handRunAudits`, together with the scan's multi-repository wrapper, moves into one exported function, `handRunStanding`. It is called on the start commit of the branch Kiln will work on, only when every eligible leaf is Closed there | "Exactly when AC-PATH-09 counts it done … read on that branch" means the home's function, on the same tip. A second reader would drift from the home, and AC-HAND-03 would fail on the first case where they differ |
| What a counted audit is in the run | An audit activity of its kind with `countedResult`, a stored result like a waiver's: outcome passed, `changedImplementation` false, the verdict commit (or the commit that last set the test audit's Status to Done), and a snapshot, which is also the activity's first entry in `snapshots`. `effectiveAudit` returns it with source `by_hand`, and `completionPhases()` empty. `hasEffectiveResult`, `submitAudit`, the fix plan's chain reader (`fix-plan.ts`) and the development-delivery owner order (`development-owners.ts`), which test `acceptedResult` and `waivedResult` directly today, count `countedResult` as a third, so `submitAudit` refuses a report for it as for a waived audit. It has no session, no skill, no report and no ledger loop | The run's audit routing, currentness, final check and home `runAudits` all read through `effectiveAudit` and `hasEffectiveResult`. Without the second, `runAudits` would treat a counted audit as one settled before Kiln kept results and skip its currentness check. A waiver already proves that a result with no accepted report can stand there (AC-WAIVE-12). AC-AUDIT-03 and AC-NEUTRAL-01 are replaced in part: a counted audit needs no Kiln report |
| The counted audit's snapshot | Captured before the write that records the counted activities (§Counting Audits Run by Hand, "What is recorded"). The plan, the requirements and every file are read from the commit at HEAD in each repository, never from the worktree's files, and `auditCurrentness` reads the current work the same way for a `by_hand` result. Accepted and waived results keep today's worktree reading | The hand-run reader has already established that the verdict covers the work at that commit. From then on, ordinary currentness takes over: a test audit that changes implementation, or a later commit, routes to a fresh delivery audit as today. An uncommitted edit, addition or deletion is no change until it is committed, and then it routes the same way. Reading the worktree's files would record unaudited edits as audited. A snapshot of the verdict's own tree would see later test and record commits as changes and re-run audits the home counts as done |
| Uncommitted files outside the PRD folder in an adopted worktree | They don't stop an audit from counting, and they are not part of what it covers. The page counts them and the first session after the preflight is told, as Run Restart does | For work built by hand, the home reads the branch's commits, so Kiln's first step matches its line (AC-HAND-03). Uncommitted files inside the PRD folder already make Start and Continue unavailable (AC-FROM-03) |
| How a finished run continues on a branch (AC-PICKUP-01, 03) | A fresh execution, as every Continue makes (AC-CONTINUE-01). Its acceptance adopts the chosen branch in each repository that has it and cuts the branch from the base in the others (AC-FROM-05). Setup is Run Restart's for an existing branch, never the catch-up (§Continue on a Branch) | AC-PICKUP-06 sends a branch holding later work through Documents found's rules for an existing branch, which are already built for a first Start. The catch-up never qualifies: a branch holding later work has commits of its own. Archiving the earlier execution and carrying its finished phases stay as they are |
| Phases closed on the branch (AC-PICKUP-03) | The plan check gives a leaf that is Closed at the branch tip, and outside the run's completion record, a classification of its own, `closed_on_branch`. Activation records it as an outside completion (§Continue on a Branch, "What activation writes"), so the engine never builds it, and it owes no development evidence (AC-DEV-03). Finished phases of earlier executions stay carried by `continuationBaselineId` | This is AC-FROM-02's rule, which the PRD names. Documents found's own acceptance of leaves Closed at the start commit can't carry it: `readPlan` applies it only when the record has no plan baseline, and a continuation's activation always writes one |
| Which revision proves the earlier delivery is present | Readiness checks the branch's tip where today it checks the base revision. A finished phase is present when the tip contains the delivery pull request's merge commit or a delivered head (§Choosing the Branch), or passes today's phase-commit or retained-integration test. A missing merge commit alone doesn't block. A branch that passes none of them leaves Continue unavailable, with the readiness line naming the branch | The build runs on the branch, so the prerequisite has to be in the branch. A branch cut before the earlier delivery merged would otherwise build on missing work. One cut from the run's own branch holds the work without a squash merge's commit |
| When Continue on a branch offer goes ahead (AC-OFFER-03 with AC-FROM-06) | Run Restart's `startPause` decides, comparing the offer pressed with one read at the press. When it doesn't pause, the offer just read is accepted in place of the one pressed, if it is ready and an early-merge grant still matches it (§Continue on a Branch, "The press"). An offer from the base keeps the proposal-id check | The proposal id covers each repository's base revision, so an id check would pause on a moved base alone, against AC-FROM-06. `startPause` is the rule Documents found already applies |
| What an early-merge grant on a branch offer binds | `scopeDigest` covers the branch's tip and merge base in each repository. Counts, pushes, pull request reads and worktrees are stored outside it (§The Plan Check on a Finished Run, "What a branch offer stores") | A grant is for the work read, so a moved tip or base voids it, as today. A count or a failed `gh` read says nothing about that work |
| What a Start from selection saves | Only a person's choice, in `record.start` on Documents found and `continuationStartFrom` on a finished run's page. With none saved, the selection is `lineCopy`'s, computed again at each open or check (§Choosing the Branch) | The page, a second tab, `kiln status` and `continue-with-phases` must name one selection, and each choice runs its own plan check, so it has to exist before the check. A saved default would hold the page on a branch the home's line has left (AC-HAND-03) |
| Wording | The mockup's, with the count heading `addedHeading`'s as shipped. The rest is built beside it in `new-phases-wording.ts`, so the page, the terminal and `kiln status` share it | AC-PICKUP-07 asks `kiln status` to report what the page shows |

## Choosing the Branch (AC-PICKUP-06)

`lineCopy({ git, cwd, directory, refs, shared?, record?, deliveries?, otherRunBranches })` returns `{ kind: "merged" | "run_worktree" | "run_branch" | "holding" | "shared" | "first_found", branch, ref, tip, holding: HoldingBranch[], deliveredHeads: string[] }`. `holding` is every branch holding later work, newest first, with branches carrying phase work ahead of the others. For a finished run it is only the branches carrying phase work, and with none `lineCopy` reads the base, unless the run's work isn't merged. `record` is passed only for a started run. `scanRepository` calls it in place of its inline selection and keeps every other step.

**The base.** Every caller compares against the base the home uses today: the repository's shared branch, or the run's `settings.baseBranch` where Kiln can't tell the shared branch. A run's plan check and its offer from the base still read the run's own base (AC-BACK-03).

**A confirmed merge counts, by any merge method.** `deliveries` are this PRD's, in the PRD's repository: the current record's and each archived execution's. A delivery counts when its pull request reads `merged` into the base being compared and a copy of that base contains its `mergeCommit`. Its delivered heads are the reading's `mergedHead` (§Data Models) and the pull request activity's `pushedSha`. Both are needed, since GitHub's Update with rebase replaces the pushed commits. A `mergedBranches` entry counts the same way, by `featureCommit` and `baseCommit`. Delivered heads are treated as commits the base holds in three places:

- the run's branch is merged when a copy of the base or a delivered head contains its tip;
- `holdingByDirectory` and the phase-work test leave out commits reachable from a delivered head, so a leftover branch holds nothing and a branch cut from it holds only its own later commits;
- `handRunStanding` receives them with the base tips.

With no confirmed merge, or no copy of the base holding the merge commit yet, today's ancestry rule applies. The home never reads GitHub for this. The finished page calls `lineCopy` after the check's delivery reading.

**When origin has moved.** Documents found and the finished page ask origin before calling `lineCopy`. They leave out remote-tracking branches origin no longer has, and add the base tip just read, fetched when this machine lacks it, to the shared tips, which is what the home reads after its next fetch. So a branch gone from origin with no local copy is never offered or selected. One with a local copy is read there, and Kiln's push restores it on origin.

After selection, the preview's tip is the only one used: for the plan, the later-work test, the audits, the acceptance and each other repository's audit check. An origin-only branch that moved is fetched and read at its new tip. If it no longer holds later work, it leaves the finished page's list and the default is worked out again. A local copy behind or diverged stays listed, unavailable with Run Restart's reason. A branch that goes after the page was drawn pauses the press. If origin can't be read, nothing is left out, and Start or Continue stays unavailable with that reason. The home and these pages can differ only by what changed on origin since the home's last fetch.

**Commits made on a finished run's branch after its merge** count only when they add or change a phase document. Then `lineCopy` returns `run_branch`, and the page lists and selects it. Otherwise (a code fix, a PRD edit, an audit record) the branch counts as merged: the line reads the newest branch holding later work, or the base. With neither holding unfinished work, the PRD stays under Finished, as today. The run's work counts as merged here when its delivery is confirmed, or when a copy of the base contains the pull request activity's `pushedSha`. Until then the run's branch is read as today, so an undelivered fix stays Ready to merge. Since the phase-work test counts only phase documents those later commits touched (§Design Decisions), a later edit on the base doesn't make the branch look changed.

**Documents found** (`kiln run`): the branch that holds the PRD is found in two places, the start checks (`src/start-checks.ts`) when the checkout holds phase documents, and `inspectStartedPrd` (`src/requirements/source.ts`) when it doesn't. Both take the first of `branchesHolding` today, and both call `lineCopy` instead. A PRD folder that the checkout lacks and several branches hold still refuses with "Name one with --branch". The list and its availability rows are Run Restart's, unchanged.

`record.start` holds only a person's choice; `adoptBuild` and `adoptStartedByHand` don't write it. With none saved and no repository set up, each open sets `settings.featureBranch` to the branch `lineCopy` returns as `holding`, otherwise to Kiln's own name for the PRD. `startChoice` then computes `existing` or `new`, as today, and no other setting changes. This replaces the newest-holding default (AC-BEGIN-08) and goes ahead of a branch with Kiln's name (AC-FROM-01).

- **An open** is `kiln run`, the engine a reset builds and, for a PRD with a phase plan, each page load or reconnect before Start, ahead of its base check. Pages reach a Kiln already running this way. An open during setup or a field check changes nothing. Settings changes and Start's own preview never move the selection, so a press from a tab showing the old branch pauses through `startPause`.
- **What saves `start`:** changing Start from, its catch-up tick or the feature branch; pressing Start, even if setup then fails; and a typed `kiln run --branch <name>`, which overrides the default where it does today, when the checkout holds no phase documents for the PRD. The home's own `--branch`, sent with `--no-open`, doesn't.
- **A saved choice stays** when the home's line moves. An existing branch saved there is dropped at an open only when every repository's refs were read and none has it.

**A finished run's page** shows Start from when the delivery is not waiting to merge (§The Plan Check on a Finished Run), the run's branch is merged or gone or its delivery merged, and `holding` is not empty. Otherwise the page is Kiln After Delivery's. The choices, in order, are:

1. Each branch in `holding`, with AC-FROM-03's availability from `classifyBranch`. A branch that `classifyBranch` makes unavailable is still listed, with its reason.
2. **A new branch from the base**, when the base holds unfinished phases by the reading of AC-BACK-03 in Kiln After Delivery.

The default is the branch `lineCopy` returns, when it is one of these choices. Otherwise it is the first in `holding`, and with none, a new branch from the base. Each check, the one at a press included, computes it again. `continuationStartFrom` is saved only by a person's choice, pressing Continue included, and holds while that choice is offered, even when the home's line moves. While it isn't offered, the default applies and the field stays as it is. Activation doesn't carry it.

**Commits not on origin.** The existing-branch preview gains `aheadOfOrigin` per repository: the local tip's commits that origin's copy lacks, or, for a branch origin doesn't have, its commits of its own. It is drawn on the choice and in the line the mockup shows.

## The Plan Check on a Finished Run (AC-PICKUP-01, 02)

Step 1, waiting to merge, is unchanged and still comes first: no Start from, and no plan read. In step 2, the source follows the selection:

| Selection | Source |
|---|---|
| A branch holding later work | That branch's tip in the preview, as committed Git objects. Uncommitted files in its worktree that touch the PRD directory are listed by name. While any exist, Continue is unavailable, naming them (AC-FROM-03 row 6; mockup state 3). Other uncommitted files are counted |
| A new branch from the base | AC-BACK-03's table, unchanged |

Step 3 classifies each leaf of the branch's plan. A leaf in the run's completion record is finished (AC-BACK-01, unchanged). A leaf Closed at the branch tip is **closed on the branch** (`closed_on_branch`): it is listed with the branch's name and is never built (§Design Decisions). Any other leaf is unfinished and offered. External-completion evidence is not asked of a leaf closed on the branch, as on Documents found (AC-FROM-02).

A check fails today when the base moves while it runs. For a branch source, that closing comparison reads the branch's tips instead, so new commits on the base don't fail it.

**What proves a phase reached the base.** A run's branch holds every phase in its completion record: carried, closed there before the run began, or built by the run. So a confirmed merge of the run's pull request proves all of them in that repository, and no field marks which they are. Readiness applies the same tests (merge commit, delivered head, phase commit, retained integration) to every completion with a revision in that repository, not only the phases the run built. The reason naming a pull request closed without merging widens the same way. This holds for an offer from the base too. There each repository is judged alone, so a pull request still open or closed unmerged in one keeps Continue unavailable until that base holds its work.

A branch offer runs these tests even with no phase left, at the branch's tip, or at the base of a repository without the branch. A phase closed on the branch is a ready prerequisite: status `integrated_verified`, evidence `<branch>@<tip>`.

A repository named by a phase closed on the branch, or by a parent of that phase, must be settled on one checkout on this machine. Until it is, it is a readiness problem, `Phase <id>: ` then `readinessProblem`'s words, and Continue stays unavailable (AC-ASK-07 in Kiln Find Repositories Anywhere), even when an unfinished phase names it too. One that only unfinished phases name is left to the stop before that phase, as today.

**The result.** A branch source gives `available` or `blocked` whenever the branch holds later work, including when nothing is left to build. The result's `added` keeps today's meaning, the unfinished phases only, and `addedSinceRun` holds every phase the panel lists (§Interfaces). For a branch source, the page, the terminal and `kiln status` show the offer whenever `addedSinceRun` or `changedPhases` has an entry, where today they need one in `added`. Readiness for such an offer resolves the PRD's repository and every repository the plan names, apart from one left to a phase's stop (above), whether or not a phase is left, since the audits and the pull request need their workspaces; today it resolves them only when a phase was added. Acceptance and the command line's offer accept a ready branch offer with no phase left, where today they refuse one with no added phase. The panel's heading counts the phases added since the run, which are the leaves outside the completion record, closed there or not. It lists each phase, then each audit counted by hand (§Counting Audits Run by Hand). The panel says that Kiln works on the branch as it is on this machine and pushes it to origin, commits not yet there included, and that the work ends with the branch's pull request into the base. **Starting lets Kiln** is Run Restart's box, naming the branch and its open pull request.

**No phase added.** When the branch changed the phase plan and added no phase, the heading reads “This PRD’s phase plan changed after Kiln finished it”. In place of added phases, the list names each phase document that carries the phase work: “Phase 4 · Return status emails · edited on feature/return-labels”, or “· cancelled on feature/return-labels”. The terminal and `kiln status` say “This PRD’s phase plan changed after Kiln finished it, on feature/return-labels. No phase was added.” The header stays **Merged**, “No new phases found” is not shown, and Continue names the step.

For a branch source the result's `origin` is unset, and `addedSentence` ends “on <branch>”.

**What a branch offer stores.** The proposal's `source` and, per repository, `startsAt`, the branch's tip and merge base, are hashed into `scopeDigest` with today's body. What the page also showed is stored as `branchView`, outside `scopeDigest` (§Data Models). The proposal id hashes everything stored, so the retained file stays verifiable. A file count, a push, a failed `gh` read or a worktree Kiln made therefore changes the id but never voids an early-merge grant. A moved tip or base does. No document or plan text is stored.

**The Continue label.** **Continue with N phases** counts the unfinished leaves. With none, the label names the first activity after the preflight: **Continue with the delivery audit**, **Continue with the test audit** or **Continue with the pull request**.

**No plan push** (AC-PICKUP-02). An offer from a branch source never opens a push activity. Accepting it goes straight to `newAcceptance`. Nothing is merged into the base, pushed to it or read from the main checkout.

## Continue on a Branch (AC-PICKUP-03, AC-PICKUP-06)

**The press.** `acceptContinuation` saves its receipt and runs the check again for the current selection. It reads the pressed offer from its retained file. When the source just read is a branch, it decides in this order:

1. `startPause` compares the pressed offer with the one just read. It takes only what it reads: the mode, the branch, the catch-up, and each repository's name, whether it has the branch, its tip when it does, and its worktree path, with the workspace folder. A repository without the branch passes no tip, so a moved base never pauses the press. A missing retained file reads as an out-of-date page. A pause refuses with `proposal_changed`; the refreshed offer then shows `startPause`'s headline and the field that changed above Continue, and pressing Continue on it is Start anyway.
2. An early-merge grant the pressed offer held, and the fresh offer's `scopeDigest` no longer matches, refuses with `proposal_changed`, as today.
3. An offer that isn't ready refuses, as today.

Otherwise the offer just read is accepted, whatever else changed. The press saves the accepted branch as `continuationStartFrom`. It also records `startedFrom` on the acceptance, the note Run Restart's Start writes (AC-FROM-06): the commit Kiln started from, and what changed between the pressed offer and the accepted one. Activation writes it on the fresh record.

**Finding a press again.** When the accepted offer isn't the one pressed, the acceptance keeps the pressed id as `pressedProposalId`.

- A receipt settles, live or after a restart, by the acceptance whose `id` is the receipt's.
- A repeated press under another command id finds the acceptance by `proposalId` or `pressedProposalId`. This applies only when the press carries a proposal id, and for a branch acceptance only while it isn't superseded.
- A command-line retry with no proposal id replays by its command id. Under a new command id, the busy, execution and status-token checks stop a second launch.

**What the acceptance records.** For a branch source, `newAcceptance` writes, and `readAcceptance` requires:

- `featureBranch`, the source's branch;
- for each repository that has the branch, an existing-branch entry: `baseCommit` the saved merge base, `runStartCommit` the saved tip, and, exactly when the offer saved a worktree path, `adoptedWorktree` with `worktreePath` that path;
- for any other repository, today's `baseCommit` and no `runStartCommit`;
- for a repository with no saved worktree, the path `<workspaceFolder>/<repository>`;
- `workspaceFolder`, the preview's shared folder when it has one (AC-FROM-05), otherwise today's default. One adopted repository changes only `settings.worktreePath`, as Start does.

`readAcceptance` picks these rules by `proposal.source.kind`, which the proposal's digest protects. Every other identity check stays. The acceptance also carries the counted audits read at the press, as `countedByHand` (§Counting Audits Run by Hand).

**Setup.** `prepareWorkspaces` runs `setUpExistingEntry` steps 1 and 2 for existing-branch entries, and today's new-branch setup for the others. Folders match Start's:

- **One repository:** its adopted worktree stays where it is, unchecked.
- **Several:** existing worktrees must each be `<W>/<repository>` in one folder W; otherwise the branch is unavailable, naming the folders. When they are, W is the workspace folder, and neither the empty-folder check (`checkWorkspaceFolder`) nor the placement check (`checkWorkspaceFolderPlacement`) runs on it. Each repository without a worktree gets `<W>/<repository>`, after `checkWorktreePath` alone. The plan check runs this, so an occupied path makes Continue unavailable, naming it, before anything is accepted. When the finished run's old worktree holds that path, the reason says to check the branch out there or move the folder.
- **Nothing adopted:** today's whole-folder checks run at setup, whether entries are cut new or only lack a worktree.

For an entry cut new, `validatePreparedWorkspace` still requires HEAD at `baseCommit`, with nothing uncommitted or ignored. An existing-branch entry is validated, there and again before activation, as Run Restart validates it: HEAD at `runStartCommit`, the worktree on the branch by the folder check's predicate, and uncommitted files allowed outside the PRD directory. A failure leaves the acceptance `blocked` with **Retry preparation**, as today, and removes nothing in Git.

**Rechecking a branch acceptance.** Before setup, after setup and on Retry, Kiln checks the accepted branch again, whatever is selected by then, and requires:

- the branch still offered and ready, which includes a clean PRD folder;
- the same repositories, identities, paths and base branches;
- unchanged `settingsDigest` and `candidateDigest`;
- each existing-branch repository's tip at its `runStartCommit`. In a repository cut new, the branch doesn't exist yet, or is at its `baseCommit` in the recorded worktree.

The proposal id, new commits on the base, pull request state, file counts and worktrees Kiln made don't block. Retry saves the accepted branch as `continuationStartFrom` again, so a later choice can't redirect it. With an early-merge grant, a base that moves before activation voids the grant and blocks, as today; Retry can't recover that, and the refreshed offer asks for the grant again. An acceptance from the base keeps the proposal-id check. Its re-checks, the one after a plan push included, read the base whatever is selected by then, and its press and Retry save `{ newFromBase: true }` as `continuationStartFrom`.

**Replacing a blocked acceptance.** A fresh Continue supersedes one without validating its worktrees when either offer has a branch source. Nothing in Git is touched, and the new acceptance adopts what is there.

**Interruption.** Stopped before the acceptance row is saved, the press was not applied. After it, preparation resumes: a branch or worktree already made is recognised at its recorded path, and a half-made worktree blocks, naming it. Stopped between saving the acceptance as active and saving the record, preparation repeats, with new ids for the counted audits.

**What activation writes.** `activateExecution` reads the plan from Git at the PRD repository's `runStartCommit` and compares it with the accepted `candidateDigest`, so an uncommitted linked document outside the PRD folder never blocks. It writes the fresh record with the entries' `runStartCommit` and `continuationBaselineId`, so `leavesClosedAtRunBase` reads the branch tip as where the run began. The fresh baseline gets each leaf closed on the branch as an outside completion, beside the `externally_verified` rows it gets today. Such a completion's `revision` in each repository is `runStartCommit`, or `baseCommit` where the branch is cut new. The same write records the counted audit activities and sets the preflight due mark. Its archive of the earlier execution is unchanged.

**What activation stamps.** On a branch source, a completion's `integration` is written only where the base itself holds the work, tested separately from the branch's tip. Its `baseRevision` is the commit that proved it: the confirmed merge commit, the retained integration's `baseRevision`, the phase's own commit, or an early merge's `resultSha`. It is never the base tip or the merge base, which can predate the earlier run's merge. A phase closed on the branch gets none, and neither does a carried phase the base lacks, such as one from a pull request closed unmerged; the merge of this run's pull request proves them later. Stamping for an offer from the base is unchanged.

From there the engine loop runs as for any run: the preflight, then each unfinished leaf in plan order, then `auditNext`. Sessions commit to the branch and push it, and never reset or force-push it (AC-FROM-04). Final delivery uses the branch's open pull request into the base, or opens one.

## Counting Audits Run by Hand (AC-HAND-01 to 03)

`handRunStanding({ git, cwd, tip, directory, sharedTips, alsoRepositories, branch, alsoTips? })` returns:

```
delivery: { status: "done" | "to_come", verdict?: { commit, committedAt, subject } }
test:     { status: "done" | "to_come", recordedBy?: { commit, committedAt, subject } }
```

It is `handRunAudits` with the scan's `leavesAt` reader and its other-repositories check moved inside, including how that check finds each checkout (`checkoutBeside`) and its shared branch. `alsoRepositories` are the names of the other repositories the plan changes. `sharedTips` are the base's tips and `lineCopy`'s `deliveredHeads`. The home omits `alsoTips`, and the check reads each checkout's refs as today. Every other caller passes it: each other repository's branch tip, with its base tip added to that repository's shared tips, for the checkouts `checkoutBeside` finds only. A repository Kiln found anywhere else has no entry. Nor has one where the branch is cut new. A repository with no entry leaves both audits to come, as a missing branch does at the home. `recordedBy` is the commit that last wrote `test-audit.md` with a Status of Done, or the scoped test-audit commit that reaffirmed it. The home calls it where it calls the inline pair today, and in the one further case under "Agreement with the home".

**When it is read.** It is read at the press of Continue on a finished page and, for Start on Documents found, at the end of setup. Either way, nothing counts unless every eligible leaf is Closed at the commit read. It is also read in each preview and check, so the page can show what the press will count. It is never read at Resume or during a run.

**What is recorded.** Each audit that is done gets an audit activity of its kind, delivery then test: sequences from 1, each round 1, continuation 1. `reportPath` takes its usual form, though no file exists. A test audit is counted only together with the delivery audit, as the home counts it.

- **On Start,** `finishSetup` counts the audits after every repository is set up. It reads each worktree's HEAD once, and `handRunStanding` and the snapshots both use those commits. Every snapshot is stored before the record changes. One save then adds the activities, their `doneAt` facts and `setupCompletedAt`, and sets neither `nextActivityKey` nor a loop. An interruption before that save repeats the step; after it, the step never runs again. Unreferenced snapshot files are harmless. The due mark is saved earlier, with Start, but no preflight launches until `finishSetup` succeeds, so counted rows precede Preflight. If Kiln is stopping, the record is kept. Any other failure clears Start as a failed setup does, but undoes no repository: existing-branch entries are previewed again, and a new branch already set up is reused. Runs starting from requirements skip this step.
- **On Continue,** capture runs after the last workspace check and before the acceptance is written `active`. It uses a provisional record: the finished record with the acceptance's `newExecutionId`, settings and repositories, and empty phases, activities and audit state. It reads each repository at `runStartCommit`, or `baseCommit` where the branch was cut new. `activateExecution` writes the activities, their history and `doneAt` facts in its one save. A failed capture leaves the acceptance `blocked` with **Retry preparation**.

**A loop limit of 0.** An audit whose limit is 0 in the execution being started is never recorded as counted. Its kind stays closed, so `auditNext` passes over it as today (AC-ZERO-02), and a test audit whose own limit is above 0 still counts when `handRunStanding` finds both audits done.

**Routing.** `effectiveAudit` returns a `by_hand` result as a passed audit. `auditNext` therefore runs the first audit not counted, or `final_delivery` when both count. Its existing rules then apply unchanged: a later change to covered work routes to a fresh delivery audit, and a Kiln test audit that changed implementation does the same. A Kiln test audit that starts with uncommitted files doesn't vouch for the counted delivery audit, because `untouchedBetweenAudits` finds a difference, so the delivery audit's own currentness decides. At worst, discarding those files costs one extra delivery audit. `requireCurrentAudits` passes on counted audits that are still current. A counted audit owes no development-delivery evidence, like a phase closed before the run (AC-DEV-03): `ownerDeliveryCheck` is never run for it, and `acceptAuditDocuments` skips it.

**Agreement with the home** (AC-HAND-03) follows from three shared pieces: `lineCopy` picks the same branch, `handRunStanding` reads it at the same tip (apart from what changed on origin, §Choosing the Branch), and the eligible-leaf sequence is the one Home Next Step already shares with the run. The home's `runAudits` reads a started run's counted activities through `effectiveAudit`, so once the run starts, its line shows them as done.

On a finished run's own branch, the home calls `handRunStanding` in place of `runAudits` when every eligible leaf is Closed and one is neither in the record's saved plan nor done in its phases, which is `runAudits`' existing test for an added phase. It passes the branch the line reads, the run's own included, to the other-repositories check, which otherwise leaves every multi-repository audit outstanding. An audit whose limit is 0 still shows Skipped, read here from `settings.auditLoops`, which Continue carries over, not from the limits frozen at the pull request. Otherwise the record decides as today: while the run is under way, once its build is merged, and after a fix or an edited phase document with no phase added (READ-002 in Kiln Home Next Step). The rule doesn't wait for a confirmed merge: the home never reads GitHub, and a stale reading would break AC-HAND-03.

A phase the finished run completed whose document has no Closed line leaves the audits uncounted, so Kiln runs them.

## Interfaces

**Local routes** (same origin, the run's token, as today):

- `POST /api/continuation/start-from` takes `{ "branch": "<name>" }` or `{ "newFromBase": true }`. It saves the choice and runs the plan check for it. Its answer is the check's answer with `controlToken`. A choice that is not offered is refused with 422 and the list. While a check runs, it saves the choice, waits for that reading, then checks again. While Kiln prepares a Continue, it refuses with 409 `busy`. The command line's control API has the same route.
- `POST /api/continuation/check` and Continue's acceptance are unchanged in form, and act on the current selection, saved or computed.

**Command line** (AC-PICKUP-07):

```
kiln continue-with-phases <prd> [--proposal ID] [--branch <name> | --new-branch]
                          --only-if-status-matches <token> --command-id ID
```

Without `--branch` or `--new-branch`, the command is today's and acts on the page's selection. With either option, the journalled instruction carries `branch` or `new_from_base` beside an optional `proposal_id`, a shape the journal's validation gains, and the action saves that choice, runs the check, and accepts the offer it finds when the offer is ready. Otherwise it refuses with that offer, as the page would show it. `--proposal` is required without a branch option and optional with one. Given with `--branch`, it is judged as a press on that offer (§Continue on a Branch, "The press"); given with `--new-branch`, it must be the offer found. Retry protection and status-token targeting are the journal's, as today. Choosing Start from on Documents found from the command line stays out of scope.

**Snapshot and `kiln status`.** The page's snapshot gains the fields below, and the check result saved on the record carries them, so `kiln status` reads them with or without a running Kiln. `kiln status` projects them through `continuationFacts`, into its `answer` and `proposal`, with the keys that projection writes today.

```
continuation.check.result:
  source: { kind: "remote_base" | "main_checkout" | "branch", branch, revision }   — gains "branch"
  startFrom?: { selected: { branch } | { newFromBase: true },
                choices: ({ branch, available, reason?, aheadOfOrigin, worktree?, uncommittedCount, prdUncommitted: string[] }
                          | { newFromBase: true })[] }
  added: unchanged, the unfinished phases only
  addedSinceRun?: { id, title, file, closedOn?: string }[]  — branch source: every phase added since the run; closedOn names the branch it is closed on
  changedPhases?: { id, title, change: "edited" | "cancelled" }[]   — only when the branch added no phase
  countedByHand?: { kind: "delivery_audit" | "test_audit", commit, committedAt, subject }[]
  continueLabel: { kind: "phases", count } | { kind: "step", step: "delivery_audit" | "test_audit" | "pull_request" }
documents.start: gains countedByHand (as above) and aheadOfOrigin per repository
activities[] (audit rows): gain byHand?: { commit, committedAt, subject }
auditLoops.delivery, auditLoops.test and a delivered run's loops: gain byHand?: true; used is unchanged
preflight.planned.before: the first activity not counted; the pull request when both audits count
```

A counted audit's row shows **Done**, marked **Run by hand**, with the date and the quoted subject of its commit, and no loop line (AC-HAND-02). Its model cell, on Documents found and during a run, says **Run by hand** in place of choices or “No model recorded”. An audit whose limit is 0 keeps today's skipped row (`skippedByLimit`, AC-ZERO-03), is left out of `countedByHand`, and is never the step the Continue label or `preflight.planned.before` names. The planned Preflight row sits above the first audit not counted, or above the pull request when both count. That replaces in part AC-PREFLIGHT-08's placement for a plan with every phase closed. `kiln status` text prints the Start from choices with the selected one marked, the phases closed on the branch or changed there, and each counted audit with its commit, in the page's words.

Elsewhere a counted audit reads:

| Where | Reads, for example |
|---|---|
| The pull request's description, the finished page and a finished run's `kiln status` | “Delivery audit: run by hand.” With later loops, “run by hand, then 1 loop (max 4)” |
| `kiln status` during a run | “Audit loops: delivery run by hand · test 1 (max 4)”. With later loops, “run by hand, then 1 (max 4)” |
| The audit's detail page | Its row's run-by-hand line, in place of “See the saved session output for committed audit work.” |
| The audit's done check | “Counted from work done by hand: “docs(customer-returns): delivery audit complete (whole PRD)” (4c1e7a2).”, with no report path |

A limit of 0 still reads “skipped (max 0)”. Terminal events, notifications, the status line, **For you** and the audit prompts don't change.

## Data Models

At schema 33, every new field is optional, and the migration changes nothing beyond the version. Every saved `start` stays. A Kiln at an earlier schema refuses the record under the existing newer-schema rule, so proposals and acceptances keep their format versions.

```
PrdRecord.start?: unchanged in form; saved only by a person's choice
PrdRecord.continuationStartFrom?: { branch: string } | { newFromBase: true }   — a person's choice
AuditActivity.countedResult?: string            — store id of a CountedAuditResult
CountedAuditResult: { kind: "counted_by_hand", activityId, commit, committedAt, subject,
                      snapshotRef, readAtTip, at }   — snapshotRef: the work committed at HEAD
PullRequestReading.mergedHead?: string          — a `merged` reading's head commit
ContinuationProposal, branch offers only:
  source: { kind: "branch", branch, revision }                        — in scopeDigest
  repositories[].startsAt: { revision, mergeBase }                    — in scopeDigest; the branch's tip and
    merge base, or the base revision for both where the repository lacks the branch
  branchView: { workspaceFolder?, closedCount, repositories: { name, hasBranch, ref?, worktreePath?,
    uncommittedCount?, pullRequest?, aheadOfOrigin? }[] }             — outside scopeDigest
LeafClassification: gains "closed_on_branch"
ReadinessPrerequisite.integration?: Record<repository, commit>   — branch offers only: the commit that
  proved the base holds the phase, which activation stamps
ContinuationAcceptance.repositories[]: gains the existing-branch entry fields Run Restart's
  start writes (runStartCommit, adoptedWorktree)
ContinuationAcceptance.countedByHand?: { kind, commit, committedAt, subject }[]   — branch source: the audits counted at the press
ContinuationAcceptance.startedFrom?: string     — written on the fresh record at activation
ContinuationAcceptance.pressedProposalId?, AcceptanceSummary.pressedProposalId?: string
```

Stored proposals and acceptances without a branch source read as before. `mergedHead` is the `headRefOid` the delivery reading already requests, and its objects are fetched through `ensureObjects`. A `merged` reading without it is read once more. A failure of that read keeps the `merged` reading, records no `readError` and never fails the check: `pushedSha` serves as the delivered head, and the next check tries again. An archived execution is never read again and uses `pushedSha` when it has no `mergedHead`. All times are UTC ISO 8601.

## Integration Points

- Git, in each repository of the selection: the reads the home scan and Run Restart's preview already make. The new fetches are a merged pull request's head commit and the base tip read before `lineCopy` (§Choosing the Branch, "When origin has moved"), each only when this machine lacks it.
- GitHub through `gh`: the open pull request read that the preview and final delivery already make, and the delivery reading, which keeps the merged head.
- The installed method, only through what it leaves in the repository: the delivery audit's commit subject and `test-audit.md`'s Status line.

## Changes to Earlier Designs

Each pointer below gets its `Superseded in part by:` line in the earlier section, in the commit that builds the change.

- Replaces in part: `docs/changes/kiln-after-delivery/kiln-after-delivery-technical-design.md`, §The Plan Check on a Finished Run (a branch holding later work is a third source, chosen under Start from; a leaf closed on that branch is listed and not built; such an offer shows with none left, and with no phase added when the branch changed the phase plan; a confirmed merge proves every phase in the run's completion record, not only those the finished execution completed), §The Delivery Reading (a `merged` reading without its head commit is read once more), §Continue and the Push Session (an offer from a branch opens no push) and §Interfaces (`continue-with-phases` takes `--branch` or `--new-branch`, and `--proposal` is then optional; the check result's `source` gains `branch`, with the Start from choice, the phases listed and the audits counted by hand).
- Replaces in part: `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-technical-design.md`, §Durable proposal and one acceptance (a branch source adopts the chosen branch in place of `feature/<prd-folder>-continue-<uuid>`, and its press is decided by `startPause`, not by an unchanged proposal id; the acceptance is found again by the pressed offer's id too), §Target grants before acceptance (`scopeDigest`'s repository and base vector also covers the branch's tip and merge base), §Completion evidence from outside Kiln (a leaf Closed at the chosen branch's tip is accepted on its Closed line), §Implemented integrated-prerequisite continuation (Phase 3a) (on a branch source, only a phase the base itself holds is stamped as integrated) and §Start, interruption and completion (the fresh execution may start with audits counted by hand in place of empty required audits; with a branch source, new commits on the base don't hold preparation unless an early-merge grant binds them, and a blocked acceptance is superseded without verifying its workspace has no user work, since the new one adopts what is there).
- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §What `kiln run` accepts (AC-BEGIN-08's default is `lineCopy`'s, phase work first, and is computed at each open, never saved).
- Replaces in part: `docs/changes/kiln-run-restart/kiln-run-restart-technical-design.md`, §The starting point (with no `start` saved, each open sets the feature branch to the branch holding later work, otherwise to Kiln's own name, in place of keeping the saved name).
- Replaces in part: `docs/changes/kiln-completion-audits/kiln-completion-audits-technical-design.md`, §One completion decision, and `docs/changes/kiln-method-neutral-audits/kiln-method-neutral-audits-technical-design.md`, §Snapshots and currentness (a counted audit stands as a passed audit with no report, measured from its own snapshot, and both sides of that comparison read commits, not the worktree's files).
- Replaces in part: `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-technical-design.md`, §Design Decisions, "When work counts as merged" (a delivery whose merge Kiln confirmed counts by any merge method, so its leftover branch doesn't take the work out of Finished when the shared branch later edits a phase document; commits made on a finished run's branch after its merge count only when they add or change a phase document), and §Branches (a finished run's line reads the shared branch, not a branch that changed no phase document).
- Replaces in part: `docs/changes/kiln-home-next-step/kiln-home-next-step-technical-design.md`, §Phase membership and audit decisions (a started run's audit decision includes an audit it counted by hand; on a finished run's own branch, once every phase is built and one was added since the run, the audits are read as for phased work built by hand, and an audit turned off stays Skipped).
- Replaces in part: `docs/changes/kiln-build-preflight/kiln-build-preflight-technical-design.md`, §Display Contract (with every phase closed, the planned Preflight row sits above the first audit not counted, or above the pull request).
- Replaces in part: `docs/changes/kiln-planned-test-fix-batches/kiln-planned-test-fix-batches-technical-design.md`, §Names (the loops a run used, and `kiln status`'s count line, say when an audit was run by hand).

## Delivery

- **After the build:** a `CHANGELOG.md` entry under Unreleased when the work merges to `develop` (AGENTS.md, "The changelog"), with a `Fixed` line for the home screen: after a squash or rebase merge, a phase added later shows as unbuilt instead of Ready to merge, and a finished PRD stays under Finished. A second `Fixed` line covers continuing: after a run started on an existing branch is merged by squash or rebase, the phases closed by hand before Start no longer keep Continue unavailable when phases are added later. Release follows the release guide; this design asks for nothing extra.

Nothing else applies: no access, no hands-on step, no early merge and no paid calls beyond the build's own sessions. Every criterion can be proved with the repository fixtures in `src/test-support/git-repositories.ts` and the existing fake agents.

## Criteria Coverage

| Criterion | Where |
|---|---|
| AC-PICKUP-01 | §Choosing the Branch (commits made on the run's branch after its merge included), §The Plan Check on a Finished Run; §Design Decisions, what "later work" is |
| AC-PICKUP-02 | §The Plan Check on a Finished Run, No plan push |
| AC-PICKUP-03 | §The Plan Check on a Finished Run, step 3; §Continue on a Branch; §Design Decisions, phases closed on the branch |
| AC-PICKUP-06 | §Choosing the Branch; §Continue on a Branch (AC-FROM-03 to 06) |
| AC-PICKUP-07 | §Interfaces |
| AC-HAND-01 | §Counting Audits Run by Hand; §Design Decisions, the snapshot and uncommitted files; §Interfaces (the Preflight row) |
| AC-HAND-02 | §Interfaces (audit rows, and the table of where else a counted audit is named) |
| AC-HAND-03 | §Counting Audits Run by Hand, Agreement with the home |
