# Technical Design: Kiln Pick Up Work Built by Hand

**PRD:** [Kiln Pick Up Work Built by Hand](kiln-pick-up-work-built-by-hand-prd.md) · **Mockup:** [four states](mockups/kiln-pick-up-work-built-by-hand.html)

## Overview

Two gaps close with three changes. All three reuse machinery that already exists.

- **One answer to "which branch".** The home screen's choice of the copy a PRD's line reads, which today sits inside `scanRepository`, becomes one exported function. The home scan, Documents found and a finished run's page all call it. So **Start from** selects the branch the home line reads (AC-PICKUP-06), by construction rather than by a second rule kept in step.
- **A continuation can adopt a branch that already exists.** On a finished run, the plan check gains a third source: a branch holding later work. Continue on that source activates a fresh execution, as today. Its repositories are set up as Run Restart sets up an existing branch, not cut fresh from the base, and no plan push is opened (AC-PICKUP-01 to 03, 07).
- **An audit run by hand becomes a counted audit in Kiln's private state.** At the press of Start or Continue, the home's hand-run audit reader (`handRunAudits`) is called on the branch Kiln will work on. Each audit it finds done becomes an audit activity whose result is "counted by hand", in the way an audit marked complete already carries a waiver result. `auditNext`, currentness and the final "Current completion audits" check treat that result as a passed audit, measured from a snapshot taken when the execution starts. Nothing is written into the repository (AC-HAND-01 to 03).

No new service, store, command family or dependency. No Enso Method skill changes. Kiln reads only the `delivery audit complete (whole PRD)` commit, `test-audit.md`'s Status line, the branch history and the phase documents, as the home already does (principles 1 and 2 of AGENTS.md).

## Existing Code

**Posture: Preserve.** Kiln is released. Every path this design does not name behaves as today.

- **Reused:** the home's copy selection and `handRunAudits` with its multi-repository check (`unchangedElsewhere`); Run Restart's branch list, `classifyBranch`, existing-branch preview, `startPause` and `setUpExistingEntry` steps 1 and 2; the finished-run plan check, leaf accounting, readiness, proposal, journalled acceptance and `activateExecution`, including activation's fold of accounted leaves into the fresh baseline's completions; `leavesClosedAtRunBase` (AC-DEV-03); `effectiveAudit` and its waiver-result pattern; `auditNext`, `compareSnapshots` and `requireCurrentAudits`; the preflight due mark and `preflight.planned.before`; final delivery's reuse of a branch's open pull request.
- **Kept, and not visible from the code alone:**
  - The home's line choice does not change. This PRD moves it so that other callers can use it, and adds no rule to it.
  - A continuation from the base branch, which is today's offer, is unchanged in every respect, the plan push included.
  - Resume and audits run by hand during a run are untouched. Only the press of Start on Documents found and of Continue on a finished page counts an audit by hand (PRD, Out of Scope).
  - The finished run's own branch, while its pull request waits to merge, is never a Start from choice (AC-WAIT-01 governs it).
  - A counted audit is not a loop. Loop limits and "Loop _n_ · max _limit_" (AC-BATCH-03) count only audits Kiln ran. The mockup's "Loop 1 of 4" is older wording and is not adopted.

## Architecture

The existing local TypeScript application: the engine, its loopback server, the Svelte view and the `kiln` command line. The engine and its command journal remain the only owner of every change. Git is read as the home reads it: local refs and origin's remote-tracking refs as last fetched, with no fetch for the branch choice. The plan check's existing fetch of the remote base is unchanged.

**Storage.** The PRD record gains the finished page's Start from choice. An audit activity gains an optional counted-by-hand result, stored beside waiver results in the audit store. A proposal and an acceptance gain a branch source. All are private state under the state root, at schema 33 (§Data Models).

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| How Start from and the home agree on the branch (AC-PICKUP-06, AC-HAND-03) | The copy selection in `scanRepository` (merged shared copy, the run's worktree, the run's branch unless the base contains it, the newest branch carrying phase work, the newest branch holding the documents, the shared branch) moves into one exported function, `lineCopy`. The scan, Documents found's default and the finished page's default call it with the same refs and the same exclusion of branches other runs started | AC-HAND-03 holds only if both read the same branch. Two rules kept in step drifted once already: `kiln run` selects the newest branch *holding* the documents (AC-BEGIN-08), while the home prefers the newest branch carrying *phase work*. That disagreement is exactly what AC-PICKUP-06 replaces |
| What "later work" is in code | The branches `holdingByDirectory` returns for the PRD directory, less other runs' branches: commits changing the directory that neither copy of the base has, with content that differs from both | It is the PRD's definition word for word, and the home already computes it this way |
| How audits run by hand are counted (AC-HAND-01) | `handRunAudits`, together with the scan's multi-repository wrapper, moves into one exported function, `handRunStanding`. It is called on the start commit of the branch Kiln will work on, only when every eligible leaf is Closed there | "Exactly when AC-PATH-09 counts it done … read on that branch" means the home's function, on the same tip. A second reader would drift from the home, and AC-HAND-03 would fail on the first case where they differ |
| What a counted audit is in the run | An audit activity of its kind with `countedResult`, a stored result like a waiver's: outcome passed, `changedImplementation` false, the verdict commit (or the commit that last set the test audit's Status to Done), and a snapshot, which is also the activity's first entry in `snapshots`. `effectiveAudit` returns it with source `by_hand`, and `completionPhases()` empty. `hasEffectiveResult` and the fix plan's chain reader (`fix-plan.ts`), which read `acceptedResult` and `waivedResult` directly today, count `countedResult` as a third. It has no session, no skill, no report and no ledger loop | The run's audit routing, currentness, final check and home `runAudits` all read through `effectiveAudit` and `hasEffectiveResult`. Without the second, `runAudits` would treat a counted audit as one settled before Kiln kept results and skip its currentness check. A waiver already proves that a result with no accepted report can stand there (AC-WAIVE-12). AC-AUDIT-03 and AC-NEUTRAL-01 are replaced in part: a counted audit needs no Kiln report |
| The counted audit's snapshot | Captured from the execution's worktree after setup and before the write that records the counted activities, which is activation's write on Continue and Start's write once setup is done on Documents found. Both come before the preflight launches. A capture that fails leaves a Continue's acceptance `blocked` with **Retry preparation**, and a Start held, as a setup failure does. When the worktree's HEAD is no longer the commit read at the press, `handRunStanding` runs again at HEAD and that answer is recorded | The hand-run reader has already established that the verdict covers the work at that commit. From then on, ordinary currentness takes over: a test audit that changes implementation, or a later commit, routes to a fresh delivery audit as today. A snapshot of the verdict's own tree would see later test and record commits as changes and re-run audits the home counts as done |
| Uncommitted files outside the PRD folder in an adopted worktree | They don't stop an audit from counting. Sessions are told about them, as Run Restart already does | The home reads committed history only. A run that also read the worktree would disagree with the home line (AC-HAND-03). Uncommitted files inside the PRD folder already make Start and Continue unavailable (AC-FROM-03) |
| How a finished run continues on a branch (AC-PICKUP-01, 03) | A fresh execution, as every Continue makes (AC-CONTINUE-01). Its acceptance names the chosen branch and adopts it: each repository that has the branch gets an existing-branch entry (`baseCommit` the merge base, `runStartCommit` the tip, `adoptedWorktree` when there is one). A repository without the branch gets the branch cut from its base (AC-FROM-05). Setup runs `setUpExistingEntry` steps 1 and 2, never the catch-up | AC-PICKUP-06 sends a branch holding later work through Documents found's rules for an existing branch, which are already built for a first Start. The catch-up never qualifies: a branch holding later work has commits of its own. Archiving the earlier execution and carrying its finished phases stay as they are |
| Phases closed on the branch (AC-PICKUP-03) | The plan check's leaf accounting gives a leaf that is Closed at the branch tip, and outside the run's completion record, a classification of its own, `closed_on_branch`, and asks no external-completion evidence of it. Activation writes each such leaf into the fresh baseline's completions as an outside completion at each repository's `runStartCommit`, beside the `externally_verified` rows it writes there today, so the engine never builds it. The fresh record's repositories carry `runStartCommit`, so `leavesClosedAtRunBase` reads the branch tip as where the run began, and such a leaf owes no development evidence (AC-DEV-03). Finished phases of earlier executions stay carried by `continuationBaselineId` | This is AC-FROM-02's rule, which the PRD names. Documents found's own acceptance of leaves Closed at the start commit can't carry it: `readPlan` applies it only when the record has no plan baseline, and a continuation's activation always writes one |
| Which revision proves the earlier delivery is present | Readiness checks the branch's tip where today it checks the base revision. It uses the same tests: the delivery pull request's merge commit, or the phase commit or its retained integration. A branch that lacks them leaves Continue unavailable, with the readiness line naming the branch | The build runs on the branch, so the prerequisite has to be in the branch. A branch cut before the earlier delivery merged would otherwise build on missing work |
| When Continue on a branch offer goes ahead (AC-OFFER-03 with AC-FROM-06) | A branch offer keeps the existing-branch preview it was drawn with. At the press, acceptance runs the check again, as today, and compares that preview with one read now through Run Restart's `startPause`. A moved branch, a changed worktree or changed settings refuse with `proposal_changed`; the refreshed offer then shows `startPause`'s headline and the field that changed above Continue, and pressing Continue on it is Start anyway. Any other difference, such as new commits on the base, accepts the offer just read, when it is ready, in place of the one pressed. `scopeDigest` and the proposal id are computed as today, so a pending early-merge grant binds what it binds today: a press on an offer holding a grant that the fresh offer's `scopeDigest` no longer matches refuses with `proposal_changed`, as today, rather than start without the grant | Acceptance today refuses whenever the pressed proposal id differs from the fresh one, and the id covers each repository's base revision, so a moved base alone would pause, against AC-FROM-06. `startPause` is the rule Documents found already applies |
| The finished page's selection | Saved on the record as `continuationStartFrom`. A page control and the command line change it. With none saved, or with the saved branch no longer offered, the default is `lineCopy`'s | The page, a second tab, `kiln status` and `continue-with-phases` must name one selection. Each choice runs its own plan check, so the choice has to exist before the check |
| Wording | The mockup's, built in `new-phases-wording.ts` beside `addedHeading`, so the page, the terminal and `kiln status` share it | AC-PICKUP-07 asks `kiln status` to report what the page shows |

## Choosing the Branch (AC-PICKUP-06)

`lineCopy({ git, cwd, directory, refs, shared, record?, otherRunBranches })` returns `{ kind: "merged" | "run_worktree" | "run_branch" | "holding" | "shared" | "first_found", branch, ref, tip, holding: HoldingBranch[] }`. `holding` is every branch holding later work, newest first, with branches carrying phase work ahead of the others. `scanRepository` calls it in place of its inline selection and keeps every other step.

**Documents found** (`kiln run`, `adoptBuild`): when `lineCopy` returns `holding`, `record.start` becomes `existing` with that branch. This replaces `branchesHolding`'s newest-holding default (AC-BEGIN-08) and goes ahead of a branch with Kiln's name (AC-FROM-01). When it returns `shared`, today's choice applies. The list and its availability rows are Run Restart's, unchanged.

**A finished run's page** shows Start from when `holding` is not empty and the delivery is not waiting to merge (§The Plan Check). Its choices, in order, are:

1. Each branch in `holding`, with AC-FROM-03's availability from `classifyBranch`. A branch that `classifyBranch` makes unavailable is still listed, with its reason.
2. **A new branch from the base**, when the base holds unfinished phases by AC-BACK-03's reading, or when `lineCopy` returns the base.

The default is the first branch when `lineCopy` returns `holding`, and the new-branch choice otherwise.

**Commits not on origin.** The existing-branch preview gains `aheadOfOrigin` per repository: the local tip's commits that origin's copy lacks, or, for a branch origin doesn't have, its commits of its own. It is drawn on the choice and in the line the mockup shows.

## The Plan Check on a Finished Run (AC-PICKUP-01, 02)

Step 1, waiting to merge, is unchanged and still comes first: no Start from, and no plan read. In step 2, the source follows the selection:

| Selection | Source |
|---|---|
| A branch holding later work | That branch's tip, from the copy `lineCopy` reads (local, otherwise origin's), as committed Git objects. Uncommitted files in its worktree that touch the PRD directory are listed by name. While any exist, Continue is unavailable, naming them (AC-FROM-03 row 6; mockup state 3). Other uncommitted files are counted |
| A new branch from the base | AC-BACK-03's table, unchanged |

Step 3 classifies each leaf of the branch's plan. A leaf in the run's completion record is finished (AC-BACK-01, unchanged). A leaf Closed at the branch tip is **closed on the branch** (`closed_on_branch`): it is listed with the branch's name and is never built (§Design Decisions). Any other leaf is unfinished and offered. External-completion evidence is not asked of a leaf closed on the branch, as on Documents found (AC-FROM-02).

**The result.** A branch source gives `available` or `blocked` whenever the branch holds later work, including when nothing is left to build. For such an offer, readiness resolves the PRD's repository and every repository the plan names whether or not a phase is left, since the audits and the pull request need their workspaces; today it resolves them only when a phase was added. Acceptance and the command line's offer accept a ready branch offer with no phase left, where today they refuse one with no added phase. The panel's heading counts the phases added since the run, which are the leaves outside the completion record, closed there or not. It lists each phase, then each audit counted by hand (§Counting Audits Run by Hand). It says that Kiln works on the branch as it is on this machine and pushes it to origin, commits not yet there included, and that the work ends with the branch's pull request into the base. **Starting lets Kiln** is Run Restart's box, naming the branch and its open pull request.

**The Continue label.** **Continue with N phases** counts the unfinished leaves. With none, the label names the first activity after the preflight: **Continue with the delivery audit**, **Continue with the test audit** or **Continue with the pull request**.

**No plan push** (AC-PICKUP-02). An offer from a branch source never opens a push activity. Accepting it goes straight to `newAcceptance`. Nothing is merged into the base, pushed to it or read from the main checkout.

## Continue on a Branch (AC-PICKUP-03, AC-PICKUP-06)

`acceptContinuation` runs the check again and decides by `startPause` whether to refuse or accept the offer just read (§Design Decisions, "When Continue on a branch offer goes ahead"). The press carries the offer's id, as today; for a branch offer, an id that differs from the fresh offer's refuses only when `startPause` pauses.

`newAcceptance` for a branch source records:

- `featureBranch` as the chosen name;
- the workspace folder fixed to the adopted worktrees' folder when there are any (AC-FROM-05), and today's default folder otherwise;
- one existing-branch entry per repository that has the branch;
- the counted audits read at the press (§Counting Audits Run by Hand).

`prepareWorkspaces` runs `setUpExistingEntry` steps 1 and 2 for those entries, and today's new-branch setup for the others. Its checks for a fresh workspace apply only to entries cut new: the empty-folder check (`checkWorkspaceFolder`), and `validatePreparedWorkspace`'s HEAD at `baseCommit` with nothing uncommitted or ignored. An existing-branch entry is validated, there and again before activation, as Run Restart validates it: HEAD at `runStartCommit`, the worktree on the branch by the folder check's predicate, and uncommitted files allowed outside the PRD directory. A failure leaves the acceptance `blocked` with **Retry preparation**, as today, and removes nothing in Git.

`activateExecution` writes the fresh record with the entries' `runStartCommit` and `continuationBaselineId`, and the baseline with each leaf closed on the branch as an outside completion (§Design Decisions). The same write records the counted audit activities and sets the preflight due mark. Its archive of the earlier execution is unchanged.

From there the engine loop runs as for any run: the preflight, then each unfinished leaf in plan order, then `auditNext`. Sessions commit to the branch and push it, and never reset or force-push it (AC-FROM-04). Final delivery uses the branch's open pull request into the base, or opens one.

## Counting Audits Run by Hand (AC-HAND-01 to 03)

`handRunStanding({ git, cwd, tip, directory, sharedTips, alsoRepositories, branch })` returns:

```
delivery: { status: "done" | "to_come", verdict?: { commit, committedAt, subject } }
test:     { status: "done" | "to_come", recordedBy?: { commit, committedAt, subject } }
```

It is `handRunAudits` with the scan's `leavesAt` reader and its other-repositories check moved inside. `recordedBy` is the commit that last wrote `test-audit.md` with a Status of Done, or the scoped test-audit commit that reaffirmed it. The home calls it where it calls the inline pair today.

**When it is read.** It is read at the press of Start on Documents found and of Continue on a finished page, when every eligible leaf is Closed at the start commit. It is also read in each preview and check, so the page can show what the press will count. It is never read at Resume or during a run.

**What is recorded.** For each audit that is done, the activation write, or Start's write once setup is done, allocates an audit activity of that kind. Its `countedResult` holds the commit and a snapshot captured from the worktree (§Design Decisions). No session is launched and no ledger loop is added. A test audit is counted only together with the delivery audit, as the home counts it.

**Routing.** `effectiveAudit` returns a `by_hand` result as a passed audit. `auditNext` therefore runs the first audit not counted, or `final_delivery` when both count. Its existing rules then apply unchanged: a later change to covered work routes to a fresh delivery audit, and a Kiln test audit that changed implementation does the same. `requireCurrentAudits` passes on counted audits that are still current.

**Agreement with the home** (AC-HAND-03) follows from three shared pieces: `lineCopy` picks the same branch, `handRunStanding` reads it at the same tip, and the eligible-leaf sequence is the one Home Next Step already shares with the run. The home's `runAudits` reads a started run's counted activities through `effectiveAudit`, so once the run starts, its line shows them as done.

## Interfaces

**Local routes** (same origin, the run's token, as today):

- `POST /api/continuation/start-from` takes `{ "branch": "<name>" }` or `{ "newFromBase": true }`. It saves the choice and runs the plan check for it. Its answer is the check's answer with `controlToken`. A choice that is not offered is refused with 422 and the list. The command line's control API has the same route.
- `POST /api/continuation/check` and Continue's acceptance are unchanged in form, and act on the saved choice.

**Command line** (AC-PICKUP-07):

```
kiln continue-with-phases <prd> [--proposal ID] [--branch <name> | --new-branch]
                          --only-if-status-matches <token> --command-id ID
```

Without `--branch` or `--new-branch`, the command is today's and acts on the saved choice. With either option, the journalled instruction carries `branch` or `new_from_base` beside an optional `proposal_id`, a shape the journal's validation gains, and the action saves that choice, runs the check, and accepts the offer it finds when the offer is ready. Otherwise it refuses with that offer, as the page would show it. `--proposal` is required without a branch option. With one, `--proposal` is optional and, when given, must match the offer found. Retry protection and status-token targeting are the journal's, as today. Choosing Start from on Documents found from the command line stays out of scope.

**Snapshot and `kiln status`.** The page's snapshot gains the fields below, and the check result saved on the record carries them, so `kiln status` reads them with or without a running Kiln. `kiln status` projects them through `continuationFacts`, into its `answer` and `proposal`, with the keys that projection writes today.

```
continuation.check.result:
  source: { kind: "remote_base" | "main_checkout" | "branch", branch, revision, ref? }   — gains "branch"
  startFrom?: { selected: { branch } | { newFromBase: true },
                choices: ({ branch, available, reason?, aheadOfOrigin, worktree?, uncommittedCount, prdUncommitted: string[] }
                          | { newFromBase: true })[] }
  phases[]: gains closedOn?: string                         — the branch a phase is closed on
  countedByHand?: { kind: "delivery_audit" | "test_audit", commit, committedAt, subject }[]
  continueLabel: { kind: "phases", count } | { kind: "step", step: "delivery_audit" | "test_audit" | "pull_request" }
documents.start: gains countedByHand (as above) and aheadOfOrigin per repository
activities[] (audit rows): gain byHand?: { commit, committedAt, subject }
preflight.planned.before: the first activity not counted; the pull request when both audits count
```

A counted audit's row shows **Done**, marked **Run by hand**, with the date and the quoted subject of its commit, and no loop line (AC-HAND-02). The planned Preflight row sits above the first audit not counted, or above the pull request when both count. That replaces in part AC-PREFLIGHT-08's placement for a plan with every phase closed. `kiln status` text prints the Start from choices with the selected one marked, the phases closed on the branch, and each counted audit with its commit, in the page's words.

## Data Models

At schema 33, every new field is optional, so the migration adds nothing. A Kiln at schema 32 refuses the record under the existing newer-schema rule.

```
PrdRecord.continuationStartFrom?: { branch: string } | { newFromBase: true }
AuditActivity.countedResult?: string            — store id of a CountedAuditResult
CountedAuditResult: { kind: "counted_by_hand", activityId, commit, committedAt, subject,
                      snapshotRef, readAtTip, at }
ContinuationProposal.source.kind: gains "branch" (with branch, revision, ref, and the
  existing-branch preview the offer was drawn with)
LeafClassification: gains "closed_on_branch"
ContinuationAcceptance.repositories[]: gains the existing-branch entry fields Run Restart's
  start writes (runStartCommit, adoptedWorktree)
```

A counted activity has `sessionIds: []`, no `skill`, `doneAt` set in the same write, and no ledger entry. Stored proposals and acceptances without a branch source read as before. All times are UTC ISO 8601.

## Integration Points

- Git, in each repository of the selection: the reads the home scan and Run Restart's preview already make, with no new fetch.
- GitHub through `gh`: the open pull request read that the preview and final delivery already make.
- The installed method, only through what it leaves in the repository: the delivery audit's commit subject and `test-audit.md`'s Status line.

## Changes to Earlier Designs

Each pointer below gets its `Superseded in part by:` line in the earlier section, in the commit that builds the change.

- Replaces in part: `docs/changes/kiln-after-delivery/kiln-after-delivery-technical-design.md`, §The Plan Check on a Finished Run (a branch holding later work is a third source, chosen under Start from; a leaf closed on that branch is listed and not built; such an offer shows with none left) and §Continue and the Push Session (an offer from a branch opens no push).
- Replaces in part: `docs/changes/kiln-continue-added-phases/kiln-continue-added-phases-technical-design.md`, §Durable proposal and one acceptance (a branch source adopts the chosen branch in place of `feature/<prd-folder>-continue-<uuid>`, and its press is decided by `startPause`, not by an unchanged proposal id) and §Start, interruption and completion (the fresh execution may start with audits counted by hand in place of empty required audits).
- Replaces in part: `docs/changes/kiln-run-restart/kiln-run-restart-technical-design.md`, §The starting point (the default existing branch is the home line's), and `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §What `kiln run` accepts (AC-BEGIN-08's default is `lineCopy`'s, phase work first).
- Replaces in part: `docs/changes/kiln-completion-audits/kiln-completion-audits-technical-design.md`, §One completion decision, and `docs/changes/kiln-method-neutral-audits/kiln-method-neutral-audits-technical-design.md`, §Snapshots and currentness (a counted audit stands as a passed audit, measured from its own snapshot, with no report).
- Replaces in part: `docs/changes/kiln-build-preflight/kiln-build-preflight-technical-design.md`, §Display Contract (with every phase closed, the planned Preflight row sits above the first audit not counted, or above the pull request).

## Delivery

- **After the build:** a `CHANGELOG.md` entry under Unreleased when the work merges to `develop` (AGENTS.md, "The changelog"). Release follows the release guide; this design asks for nothing extra.

Nothing else applies: no access, no hands-on step, no early merge and no paid calls beyond the build's own sessions. Every criterion can be proved with the repository fixtures in `src/test-support/git-repositories.ts` and the existing fake agents.

## Criteria Coverage

| Criterion | Where |
|---|---|
| AC-PICKUP-01 | §Choosing the Branch, §The Plan Check on a Finished Run |
| AC-PICKUP-02 | §The Plan Check on a Finished Run, No plan push |
| AC-PICKUP-03 | §Continue on a Branch; §Design Decisions, phases closed on the branch |
| AC-PICKUP-06 | §Choosing the Branch; §Continue on a Branch (AC-FROM-03 to 06) |
| AC-PICKUP-07 | §Interfaces |
| AC-HAND-01 | §Counting Audits Run by Hand |
| AC-HAND-02 | §Interfaces (audit rows) |
| AC-HAND-03 | §Counting Audits Run by Hand, Agreement with the home |

## Open Questions

- **A branch holding later work with no phase added since the run.** This happens when the branch only amends criteria or fixes something by hand. The heading would count zero, and the mockup draws only two phases added. The draft shows the panel with the count of zero and the Continue label naming the step. Refinement should confirm the wording or narrow AC-PICKUP-01 to branches that add phases.
- **A finished run whose pull request was merged by squash or rebase.** Kiln keeps the run's local branch after delivery, and the home treats the run's branch as merged only when a copy of the base contains its tip (`runMergedIn` in `scanRepository`). After a squash or rebase merge it doesn't, so `lineCopy` returns `run_branch`, the finished page selects a new branch from the base, and AC-PICKUP-01's offer would not select the branch with later work. Check whether repositories Kiln delivers to merge this way, and if so whether the home's rule should also count the delivery's confirmed merge (Kiln After Delivery's merged pull request) as merged. That would change the home line too, so it stays one rule in `lineCopy`.
