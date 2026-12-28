# PRD: Kiln Start the Build Repositories

**Source:** The product owner's requests of 2026-12-20 and 2026-12-22, the design the owner approved on 2026-12-22, and the owner's feedback of 2026-12-26 on cloning (AC-HOLD-03).

**Changes:** what the final review offers and what Start the build does for a PRD across several repositories, and what ends a permission to merge ([Kiln Follow Your Run UI](../kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md), [Kiln Multi-Repo Delivery](../kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md), [Kiln Find Repositories Anywhere](../kiln-find-repositories-anywhere/kiln-find-repositories-anywhere-prd.md), [Kiln After Delivery](../kiln-after-delivery/kiln-after-delivery-prd.md), [Kiln Development Deployments](../kiln-development-deployments/kiln-development-deployments-prd.md), [Kiln Run Restart](../kiln-run-restart/kiln-run-restart-prd.md), [Kiln Bot Control](../../prds/kiln-bot-control/kiln-bot-control-prd.md)). Each criterion names the earlier ones it is known to change.

**Assumptions:** [Kiln Start the Build Repositories assumptions](kiln-start-the-build-repositories-assumptions.md)

**Review alongside:** [the mockups](mockups/kiln-start-the-build-repositories.html), 14 numbered states in one file, picked from the strip at the top: the final review (1.1 to 1.4), a repository that needs something (2.1 to 2.3), a branch name already in use (3.1 and 3.2), setting up, merging and feedback (4.1 to 4.3), and a start from finished documents (5.1 and 5.2).

## Summary

A run that starts from source material will offer, at its final review, the same choices about repositories that a run from finished documents offers at its start. By then the phase plan is written, so Kiln knows every repository it names. The review lists each one with where it is checked out and the branch its work starts from and merges back into, and the person can choose another branch.

Someone who has nothing to change does nothing: the start card says in one line where the repositories start from, and **Start the build** works as it does now. When Kiln can't find a repository, can't reach it, or finds the name of the run's new feature branch already used there, the review says so and offers the way out before the build starts.

**Start the build** then sets up every repository at once, from the branches chosen. For a PRD in one repository, the final review page and **Start the build** stay as they are.

## Business Context

A run from source material begins before its phase plan exists, so Kiln knows only the repository that holds the PRD. The plan names the others hours later, and today the final review falls short in two ways:

- **There is no choice of branch.** Kiln adds each repository just before the first phase that names it, always from `develop`, or from the repository's default branch when it has no `develop`. Someone who works from another branch can't say so.
- **Most problems surface in the middle of the build.** The review already waits for a repository the plan names by its folder when that folder isn't there. But one named by its address that Kiln can't find, an origin it can't reach or a feature branch name already in use stops the build at the phase that needs it. That can be hours in, with nobody watching.

The product owner met this on such a run: "By the time I clicked 'Start the build,' I don't think it even gave me that option." The defaults suit many people, including the owner. The change is for everyone else who runs Kiln: "people might be in some weird scenario. I just want to make sure that Kiln is prepared to properly honor whatever situation it finds itself in."

The goal is that a person who never thinks about branches presses **Start the build** and the build never stops over a repository Kiln could have asked about beforehand, and that a person who works from another branch chooses it there and gets every pull request into it.

Kiln stays an optional way to run the Enso Method: this change adds no step to the method and writes nothing into a repository that the method doesn't.

Terms used below:

- A **start from source material** has Kiln run the requirements stages, which end at the **final review**. A **start from finished documents** begins with the build.
- **The PRD's repository** holds the PRD. A repository is **named** when a phase document names it as one its phase changes.
- A repository's **base branch** is the branch its work starts from and its pull request merges into. The **feature branch** is where the work lands, under one name in every repository.
- A **checkout** is a repository's own folder on this computer. **Origin** is the copy on GitHub it pushes to.
- Kiln **sets up** a repository when it makes the feature branch and a separate working folder (a worktree) for it.
- A repository **needs something** while any row of AC-HOLD-01's table applies to it.

## Acceptance Criteria

### Offer the Same Repository List at the Final Review

The final review lists the plan's repositories where and how a start from finished documents does, so a person learns it once.

- [ ] **AC-LIST-01 — The final review lists every repository the plan names.** The list stands in the Settings tab's **Branch** section, where a start from finished documents has it. Each row gives the repository's name, the phases that name it, its address, the folder of its checkout and its base branch. The PRD's repository is in the list too (mockup 1.2).
  - Replaces in part: AC-SETTINGS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (at the final review and while its feedback is worked in, the **Branch** row's list holds every repository the plan names, and the person can still change a base branch not yet fixed and AC-SETUP-04's offer; the rest remains).
- [ ] **AC-LIST-02 — The person can choose each repository's base branch.** Kiln fills in `develop`, or origin's default branch when there is no `develop`, as it does today. Until it is fixed (AC-LIST-03), the person can choose any branch a start from finished documents would offer, even while feedback is worked in. A choice is saved as it is made, for this PRD only. The feature branch's name and the workspace folder stay as they were set when the run started (mockups 1.2 and 1.3).
  - Replaces in part: AC-PRS-04 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (at the final review and while its feedback is worked in, the settings mark a base branch as fixed only once Kiln has made the feature branch there; the rest remains).
- [ ] **AC-LIST-03 — A repository's base branch is fixed once Kiln has made the feature branch there.** Its row then shows the base branch as text and says when it was set. For the PRD's repository, that was when the run started (mockups 1.2 and 4.1). While the plan names a repository not set up yet by a folder that isn't there, its row shows neither, because Kiln can't read that repository. A repository already set up stays in the list even if the plan stops naming it.
- [ ] **AC-LIST-04 — The person can change which checkout Kiln uses.** Until the repository is set up or Kiln has made the feature branch in that checkout, a row whose checkout came from an answer the person gave says so and offers **Change**, as before a start from finished documents.
  - Replaces in part: AC-ASK-05 in `docs/changes/kiln-find-repositories-anywhere/kiln-find-repositories-anywhere-prd.md` (**Change** is also offered at the final review and while its feedback is worked in; the rest remains).
  - Replaces in part: AC-SEE-04 in `docs/changes/kiln-find-repositories-anywhere/kiln-find-repositories-anywhere-prd.md` (at the final review and while its feedback is worked in, a repository's row can change its base branch and offers **Change**; the rest remains).

### Ask Nothing When Nothing Is in the Way

Most people never think about base branches. They see one more line on the start card and press the same button.

- [ ] **AC-CARD-01 — The start card says in one line where the repositories stand.** Under **Repositories**, with a link that opens the list, it says what the table gives (mockups 1.1, 1.3, 2.1 and 2.3). When the run works on an existing branch (AC-SETUP-04), it says "merge into" for "start from" and "into" for "from".
  - Replaces in part: AC-START-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the card gains **Repositories** for a PRD in several repositories; the rest remains).

  | The repositories | The line |
  |---|---|
  | None needs anything, all with the same base branch | "All 4 start from develop" |
  | None needs anything, with different base branches | How many start from each: "3 from develop, 1 from main" |
  | Kiln can't find one, and nothing else is wrong | "4, and Kiln can't find 1 of them" |
  | Any other need | "4, and 1 needs an answer" |

- [ ] **AC-CARD-02 — When no repository needs anything, starting is still one press.** Kiln asks nothing more. A PRD in one repository gets neither the list nor the card's line, and its final review page and **Start the build** are as before this change.

### Show Problems Before the Build Starts

A problem with any repository shows at the final review, while the person is there, not hours later.

- [ ] **AC-HOLD-01 — Start the build waits while any repository needs something.** That includes a repository only a later phase names. The start card says every need at once, each in one sentence with a link to the repository's row, and offers **Check again**; the row asks or gives the way out (mockups 2.1 to 2.3 and 3.1). At the final review, while Kiln can't read the origin of a repository not set up yet, that is all it says about the branches there, since how the feature branch and the base branch stand can't be judged without it.

  | What Kiln finds | The card says to | The row offers |
  |---|---|---|
  | No checkout of a repository named by its address | Tell Kiln where it is, or clone it | The question where it is, and the command that clones it (AC-HOLD-03) |
  | More than one checkout | Choose which one Kiln uses | The checkouts found, and another folder |
  | Origin can't be reached, even with no base branch filled in | See what git said, and check again | What git said |
  | Origin can be reached, but a base branch that can still be chosen isn't on it, or there is none to fill in | Choose a base branch | The branches on origin |
  | The feature branch's name is already in use there | Free the name | What holds it, and the command that renames it (AC-TAKEN-01, AC-TAKEN-02) |
  | Anything else that would hold a start from finished documents over a repository, such as a folder already standing where its worktree would go | Fix what that start says is wrong | The reason, and what to do before checking again |

- [ ] **AC-HOLD-02 — The questions and answers are the ones people already know.** Wherever a start from finished documents already asks or explains one of these, the final review uses its words, accepts and checks the same answers, and remembers an answer on this computer in the same way (mockups 2.2 and 2.3).
  - Replaces in part: AC-ASK-07 in `docs/changes/kiln-find-repositories-anywhere/kiln-find-repositories-anywhere-prd.md` (after a start from source material, Kiln also asks where a repository is at the final review and while its feedback is worked in; the rest remains).
- [ ] **AC-HOLD-03 — A repository named by its address that isn't on this computer comes with the command that clones it.** Kiln can't work on a repository until there is a copy of it on this computer. So under the question where it is, the row says what to do if there is none yet, and gives the whole command, with nothing to fill in and a copy icon. The command clones the repository from GitHub into a new folder beside the PRD's repository, and the row names that folder. The person runs it in a terminal and presses **Check again**, there or on the start card, and Kiln finds the clone without an answer (mockups 2.2 and 5.2). A question opened with **Change** gives no command, since that repository is already here.
- [ ] **AC-HOLD-04 — Kiln checks before it says the build can start.** It checks every repository when the final review opens or comes back, after each answer or choice, on **Check again**, and once more when **Start the build** is pressed. While the first check runs, the card says so and the button waits (mockup 1.4). When the check at the press finds a need, the run stays at the final review, says what is needed, and sets nothing up.

### Explain a Branch Name Already in Use, and Leave It Alone

A repository may already have a branch with the new feature branch's name, holding someone's work. Kiln says what is there and how to keep it, and never touches it.

- [ ] **AC-TAKEN-01 — The row says what already has the name.** It names the repository and the branch, says whether the branch is in the checkout, on origin or both, and gives how many commits it holds that the chosen base branch lacks and when the last of those was made. When it holds none, the row says that instead (mockups 3.1 and 3.2).
- [ ] **AC-TAKEN-02 — The row gives a command that frees the name and keeps the work.** The command renames the branch everywhere it has the name, to a name that is free, and loses no commit, including one that only origin or only the checkout has. When it renames a branch on origin, the row says that this closes any pull request open from it. **Check again** stands under it (mockups 3.1 and 3.2).
- [ ] **AC-TAKEN-03 — Kiln never renames, reuses or deletes that branch.** A name is not "already in use" when Kiln made the branch for this PRD while setting the repository up (AC-SETUP-03) and it is still where Kiln made it and not on origin, or when the run works on an existing branch (AC-SETUP-04).

### Start the Build From the Branches Chosen

What the person chose at the final review is what every later part of the run uses.

- [ ] **AC-SETUP-01 — Start the build sets up every named repository at once.** Before the preflight starts, each repository the plan names has the feature branch and its own worktree. Kiln cuts the branch from the chosen base branch as it is on origin at that moment.
  - Replaces in part: AC-ADD-04 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (a repository the plan names at the final review is set up when the build starts, not before its phase; one the plan gains after that is still added before its phase).
- [ ] **AC-SETUP-02 — The chosen base branch is used from then on.** Each repository's pull request opens into it, and the preflight and every session are told it. It can't be changed once the build has started.
- [ ] **AC-SETUP-03 — A setup that stops partway can be finished.** When a repository can't be set up, the build doesn't start. The run stays at the final review, which names the repository and says why. Kiln keeps what it already made, and the next press makes only what is missing (mockup 4.1).
- [ ] **AC-SETUP-04 — A run on an existing branch uses it in every repository.** When the person chose **A branch that exists** at the start, each repository is checked and set up as a start from finished documents does it: Kiln works on the branch where it exists, in the worktree that already holds it if there is one, wherever that worktree is, and cuts it from the chosen base branch where it doesn't. Before the press, for each repository not set up yet, the person sees what such a start shows about the branch: where it is, how many uncommitted files a worktree Kiln will use holds, and the offer to bring it up to date, which they can untick. A branch Kiln cut itself in a setup that then stopped (AC-SETUP-03) is used as Kiln cut it, as on a new branch, without that offer, until someone commits on it, pushes it or opens it in another worktree. From then on it is read as any other branch.
  - Added in refinement.
  - Replaces in part: AC-FROM-05 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (at the final review, where the workspace folder is already fixed, a worktree that already holds the branch is used where it is, even outside that folder; the rest remains).
  - Replaces in part: AC-FROM-03 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (at the final review the feature branch is already fixed, so a branch that can't be used is a need at that repository's row, and one that is also the base branch is settled by choosing another base branch; the rest remains).
  - Replaces in part: AC-FROM-06 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (at the final review, **Start the build** pauses on what changed in a repository not set up yet since the last check the person waited for, not since the page was drawn; the rest remains).
  - Replaces in part: AC-FOLDER-01 in `docs/changes/kiln-find-repositories-anywhere/kiln-find-repositories-anywhere-prd.md` (at the final review, a worktree that already holds the branch keeps its own folder, even outside the workspace folder; the rest remains).
  - Replaces in part: AC-CURRENT-01 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (at the final review and while its feedback is worked in, the offer also stands for the repositories not set up yet, except where the branch is still as Kiln cut it (AC-SETUP-04), and covers **Start the build**; the rest remains).

### Ask Again Before Merging When a Base Branch Changes

A person can let Kiln merge without waiting for them. They agreed to the branches named then, so the permission doesn't follow a repository to another branch.

- [ ] **AC-MERGE-01 — Both questions name the branches chosen.** The questions for **Merge automatically** and **Allow early merges**, and the lines under those settings, name each repository's chosen base branch, not the one Kiln filled in.
- [ ] **AC-MERGE-02 — Changing a base branch ends Merge automatically.** When the person had chosen it and then changes any base branch, whatever the kind of start and in a PRD of one repository too, **Final pull request** goes back to **Wait for me** and says which change did it (MERGE-001). Choosing **Merge automatically** again asks again, with the new branch named (mockup 4.2). A repository the plan names later doesn't end it: the setting covers every pull request of the delivery, as today.
  - Replaces in part: AC-MERGE-10 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (changing a base branch turns the setting off; the rest remains).
- [ ] **AC-MERGE-03 — Changing a base branch ends early merges for that repository only.** **Allow early merges** stays on for the others, and goes off when none is left. Its row says which repository and branch it no longer covers, and offers to allow early merges there too, which asks first (mockup 4.2).
  - Replaces in part: AC-PERMIT-02 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md` (before a start, changing a repository's base branch ends the permission for that repository at once, until the person allows it again; the rest remains).
  - Replaces in part: AC-PERMIT-04 in `docs/changes/kiln-development-deployments/kiln-development-deployments-prd.md` (at the final review and while its feedback is worked in, changing a repository's base branch ends the permission for that repository at once, until the person allows it again; the rest remains).

### Keep the List in Step With the Plan

Feedback at the final review can change which repositories the plan names. The list follows and keeps the choices made.

- [ ] **AC-PLAN-01 — The list is read again whenever the plan may have changed.** That is when feedback has been worked in, and on **Recheck the documents** and **Check again**. A repository the plan still names keeps its choices, one it newly names starts from the default, and one it no longer names leaves the list unless it is already set up (AC-LIST-03).
- [ ] **AC-PLAN-02 — Feedback that goes on to the build stops when a repository needs something.** When feedback was sent with **Go on to the build** and a repository needs something once it is worked in, the build doesn't start. The final review opens again, says that the feedback is in and what is needed, and tells the person it is waiting, as whenever it is ready (mockup 4.3).

### Say the Same Before a Start From Finished Documents

A start from finished documents already has the list. It gets the rest, so both starts read the same.

- [ ] **AC-SAME-01 — A start from finished documents says and offers the same.** For a PRD in several repositories, its start card says where they stand (AC-CARD-01), links each need to its repository's row, and says when an origin can't be reached (AC-HOLD-01). The question where a repository is gives the command that clones it (AC-HOLD-03). Changing a base branch ends a permission to merge (AC-MERGE-02, AC-MERGE-03). Only the feature branch's name and the workspace folder differ: a problem with either is answered at its own field by choosing another, as today, and the card's line doesn't count it (mockups 5.1 and 5.2).

### Do the Same From a Terminal

Someone working from a terminal, or a bot acting for them, can see what each repository needs at the final review and settle it. Letting Kiln merge is still chosen in the browser.

- [ ] **AC-CLI-01 — The run's status shows the repositories.** At the final review and while its feedback is worked in, `kiln status` gives each repository as its row does: the phases that name it, its checkout, its base branch and whether that can still be changed, and anything it needs, with the command that settles it if one can run then.
- [ ] **AC-CLI-02 — Each answer has a command.** At the final review and while its feedback is worked in, commands choose a repository's base branch, say where a repository is or which checkout to use, and change such an answer. At the review itself, another command has Kiln check again. Each has the page's effect and refusals and follows the rules other commands that change a run follow. Changing a base branch also says which permission to merge that ended, to be given again in the browser. `kiln start-build` is refused while a repository needs something, and says what the start card says.
  - Replaces in part: AC-ASK-06 in `docs/changes/kiln-find-repositories-anywhere/kiln-find-repositories-anywhere-prd.md` (at the final review and while its feedback is worked in, the question can be answered, and an earlier answer changed, from a terminal; the rest remains).
  - Replaces in part: AC-ACT-01 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (these join the controls for a run at its final review and while its feedback is worked in, and help and run detail list them; the rest remains).
  - Replaces in part: AC-ACT-03 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (`kiln settings` also chooses a repository's base branch, and `kiln check-again` runs at every final review; the rest remains).
- [ ] **AC-GUIDE-01 — The guides describe it.** The README says that a run from source material offers its repositories and their base branches at the final review. `docs/kiln-command-line-and-bot-control.md` covers AC-CLI-01 and AC-CLI-02.

## Design to Build

The mockups start from the design the owner approved on 2026-12-22, redrawn on the final review as it is built now.

**Design.** These are built in the mockups' arrangement, on the start page at the final review and before a start from finished documents:

- The start card's **Repositories** part: its line and its link.
- In the start card's **To settle first** box, the link from each need to its repository's row, and **Check again** when Kiln can't find a repository.
- In the Settings tab's list, what stands under the question where a repository is for one that isn't on this computer: the command that clones it, with its copy icon, the folder it makes and **Check again**. Also there, when the base branch was set in a row where it is fixed.
- Under **Final pull request** and under **Allow early merges**, the line that says which change turned the setting off.
- In the list, at the final review only, the explanation of a branch name already in use, with its command, copy icon and **Check again**.

**Context.** These are drawn only to show where the design sits:

- The rest of the start page: the header, the bar, the tabs, the Models, Plan and Review tabs, the other settings and the Accounts card. They stay as they are built.
- The rest of the list's rows, of the questions about checkouts and of the box that says what to settle first. They already exist, and the final review uses them as they are.
- All sample content: the project, its repositories, folders, branches, commits, dates, times and usage.
- The light strip across the top, which is for the reviewer.

The mockups depart from the approved design in these places:

- The list stands inside the **Branch** section, and each row names all the phases that change the repository. The approved design drew a section of its own, with only the first phase. The owner's design was made before that page was built, and the page has one list, not two.
- What a repository needs is said in the card's existing box, **To settle first**, above the button. The approved design had one line under the button, which couldn't hold two needs.
- The question where a repository is keeps its present words, with where Kiln searched and that it remembers the answer. Under it stands the whole clone command. The approved design only said to clone the repository, which the owner found unclear on 2026-12-26.

They also draw states the approved design left out: the first check (1.4), two repositories that need something at once (2.3), a branch name in use on origin too (3.2), a setup that stopped partway (4.1), a base branch changed after agreeing to merges (4.2), feedback that couldn't go on to the build (4.3), and a start from finished documents (5.1 and 5.2). A base branch that is no longer on origin isn't drawn: its row says so where 2.3 says why origin can't be reached, with the branches to choose from. Two lines aren't drawn either: the one under **Allow early merges** once it has gone off, and the one that says the name in use is the branch of another PRD Kiln has started. Nor is a run on an existing branch. Its card differs only in AC-CARD-01's words and, when that branch has changed since the last check the person waited for, in the pause with **Start anyway**. Its **Branch** section adds only what AC-SETUP-04 says about that branch. The pause and those additions look as they do before a start from finished documents.

## Out of Scope

- A different feature branch name in each repository. One name is used everywhere, as today.
- Changing a base branch once the build has started.
- Repositories a session asks for during the build, or that a split phase or a phase an audit adds names later. They are added as they are today, from `develop` or origin's default branch.
- Running the clone for the person. Kiln gives the whole command instead (AC-HOLD-03). A clone can take long, ask for a sign-in or stop halfway, and the person's own terminal shows all three. On 2026-12-26 the product owner accepted either, as long as the page is very clear about what to do, and left the choice to the project team.
- Builds already started when this is released. They go on adding each repository before its phase.
- Going on with new phases after a delivery, and the page for a missing workspace folder. Both stay as they are.
- Any change to an Enso Method skill.
