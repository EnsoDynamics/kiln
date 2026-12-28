# Technical Design: Kiln Start the Build Repositories

**PRD:** [Kiln Start the Build Repositories](kiln-start-the-build-repositories-prd.md) · **Assumptions:** [Kiln Start the Build Repositories assumptions](kiln-start-the-build-repositories-assumptions.md) · **UI contract:** [mockups](mockups/kiln-start-the-build-repositories.html) · **Builds on:** [Kiln Multi-Repo Delivery](../kiln-multi-repo-delivery/technical-design.md), [Kiln Find Repositories Anywhere](../kiln-find-repositories-anywhere/technical-design.md), [Kiln Run Restart](../kiln-run-restart/kiln-run-restart-technical-design.md), [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md), [Kiln Follow Your Run UI](../kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md)

## Overview

A start from finished documents already finds each repository, asks about the ones it can't find, checks each base branch on origin and sets everything up in one step. This design runs the same work at the final review, for the repositories the phase plan names:

1. **One check, one list of needs.** At the final review the engine checks every repository and works out what each one needs. The start card, the Settings tab's rows, `kiln status` and every refusal read that one list (§The Repository Check).
2. **Start the build sets up what the check found**, before the run leaves the final review, so a setup that fails is still at a place where the person can act (§Starting the Build).
3. **A base branch change ends a permission to merge** in the same save, at every kind of start (§Permissions to Merge).

The build itself doesn't change. It already reads each repository's base branch from its saved entry, whichever way that entry was made.

## Existing Code

**Posture: Preserve.** Everything here is published and in use.

- Reused unchanged: the search for a checkout, its questions and its remembered answers; the list of base branches and the default; the worktree setup with its undo; the reading and setup of an existing branch, with the offer to bring it up to date; the merge questions.
- Reused at a second moment: the checks and the setup of a start from finished documents, one repository at a time, with the PRD's repository already set up.
- Stays for later additions: adding a repository just before the phase that names it, from `develop` or the default branch. Builds already started and repositories the plan gains after the build starts still use it.
- Behavior to keep that the code alone doesn't make obvious:
  - A PRD in one repository runs no repository check, and its final review page reads and says what it does today.
  - The person can change settings while a feedback session runs, so a base branch choice must never wait for that session.
  - Two repositories with one short name are both named by their whole path. A name can therefore change when the plan gains a repository.

## Architecture

There is no new process, service or dependency.

| Part | Does |
|---|---|
| **Repository check** (new, engine) | At the final review, reads the plan's repositories, their origins, branches and folders, and gives one row and a list of needs for each |
| **Start the build** (changed) | Runs the check again, then sets up every repository before the review closes |
| **Settings changes** (changed) | Accept a base branch, and whether to bring an existing branch up to date, at the final review. A changed base branch ends the permissions it affects |
| **Start card and settings rows** (changed) | Draw the rows and needs for both kinds of start |
| **Command journal and status** (changed) | Carry the same answers from a terminal |

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Where the build's repositories are set up | While the run is still at the final review, which closes only once every repository is set up | AC-SETUP-03 keeps the run at the review when one fails. No later step then has to go back to it. |
| Where a chosen base branch is kept | In `settings.bases`, as before a start from finished documents | One place to read from for both starts, the merge questions and setup. |
| Keeping a choice when a name changes | The review saves each listed repository's name with its address, and a choice follows the address | AC-PLAN-01. A second repository with the same short name renames the first, and its choice would otherwise be lost. |
| How needs are told | Each need is an entry on its repository's row, with its kind and its sentence | AC-HOLD-01 wants every need at once, and AC-CLI-02 wants the terminal to say what the card says. |
| When the review opens | It is shown first and checked second | An origin that doesn't answer would otherwise hold back the page. AC-HOLD-04 draws the wait on the card. |
| What a stage session works on after a partial setup | The PRD's repository only, as before the setup | Feedback can still be sent then. A session must not move to the workspace folder or push a branch the build hasn't begun. |
| Existing worktrees outside the workspace folder | Used where they are | The workspace folder is fixed by then, so the rule that they share one folder would leave the person nothing to choose. An entry already records its own path. |
| Renaming a branch on origin | One atomic push that names the commit Kiln read, and is refused if origin has moved since | AC-TAKEN-02 must lose no commit, including one pushed after the check. |
| Cloning a repository that isn't on this computer | Kiln writes the whole command, and the person runs it | AC-HOLD-03. A clone can take long, ask for a sign-in or stop halfway. In the person's terminal git already shows and settles all three. |
| Choosing a base branch from a terminal | Two flags on `kiln settings` | It is a setting on the Settings tab, and every other one is changed there. |
| Saying where a repository is from a terminal | `kiln locate-repository`, accepted at the final review too | It already takes this answer at a stop, with the checks and receipts AC-CLI-02 asks for. |

## The Repository Check

### Which Repositories, and When (AC-LIST-01, AC-HOLD-04, AC-PLAN-01)

The list holds the PRD's repository first, then every repository any phase document names, in plan order, then any that is set up and no longer named. One the plan names by a folder that isn't there has a row too, with its reason and no address, folder or base branch. Rows are matched by address, never by name, so when another repository on the list is called what that folder is, each keeps its own row, phases and base branch. A split phase that names a repository itself is one of its phases. With only the PRD's repository in it, there is no list and no check, and a folder that holds another checkout of that repository adds none, also before a check has read it. A row shows what it does before a start from finished documents (AC-LIST-01).

| Moment | What the person sees |
|---|---|
| The final review opens or comes back, **Recheck the documents** and a missing PRD worktree put back or set up again with **Start** included, Kiln is opened again at it, or a setup stops | The card says it is checking, and the button waits. When feedback's build stopped before its setup, that press's check serves and no other runs |
| A base branch chosen, an answer given, **Change**, **Check again** | The same |
| Kiln is opened again, or the PRD's worktree comes back, while feedback is worked in | The card says it is checking. No button waits for it (§The Start Card). It runs though no page connects, so the terminal can say what each repository needs |
| A page connects | The last result, until the new one replaces it. Neither the page nor **Start the build** waits for this check, and it doesn't start while another runs or a press is under way |
| A session's `kiln add-repository` ends | The last result, until the new one replaces it, as when a page connects. What the session fixed shows at once (§What the Person Can Change). When a check already runs, a new one takes its place |
| **Start the build** is pressed | Part of the press (§Starting the Build) |

- Every check covers every repository, side by side. The person waits for every check except one a connecting page started.
- A newer check replaces one still running, whose result is dropped, and whatever waited for the old one waits for the newer. Nothing replaces a press's own check (§Starting the Build).
- A check reads the phase plan from the PRD's worktree. While the plan can't be read, or Kiln can't give its repositories separate names, that problem holds the start as today and nothing is dropped. The repositories already listed are checked from the names and phases the record keeps, as while feedback is worked in, so an answer, **Change** and a base branch still take effect (AC-LIST-04).
- While feedback is worked in, which in this design includes the review being made again, a session may be rewriting the plan, so it isn't read. A choice, an answer or **Check again** then checks the repositories already listed, one named by a folder that isn't there included, from the names and phases the record keeps of the plan as it was last read (§Data Models), and the button doesn't wait for it (§The Start Card). A check still running when the feedback is sent is replaced by one of these, since it may not have read the plan yet. When the plan then names repositories no check has read, one of these starts too, and the card counts them as not checked until it ends (AC-LIST-01, AC-CARD-01).
- Once feedback's session has ended and a pause or an exit holds the run, or the review has to be made again before the build, the plan is taken as the feedback left it. The record keeps its phases before any other session starts, and a check starts when they differ from the last ones read (AC-PLAN-01). The record also keeps what was listed before the feedback, so a build that then can't start still says which repository the feedback added (AC-PLAN-02).
- A repository the plan comes to name while several are listed is listed at once, in its place in the plan, and counts as not checked until a check has read it, also when that check fails. A base branch sent for it before then is refused as not read yet. At the review, the phases shown are always the plan's as it is now, and the record keeps them when the review is left, so an edit that only moves names between phases shows without a check (AC-LIST-01, AC-CARD-01).
- A choice or an answer that arrives before any check has finished since Kiln opened waits for one, which starts if none is running, and is judged on what it read.
- After a check has read the plan, each repository still named keeps its base branch, matched by address. A new one gets the default (AC-LIST-02).
- A check that fails, or runs while the PRD's worktree is missing, has read nothing, so the list stays as the plan or the last check names it. When only the PRD's folder inside that worktree is missing, the listed repositories are checked as when the plan can't be read.
- Why a checkout wasn't found (a remembered answer Kiln dropped, a folder the search couldn't read) is said in the terminal once, as before a start from finished documents, by a check during feedback too.
- A choice or an answer is saved before its check runs, and the instruction gives up control then. **Check again** and `kiln check-again` give it up the same way. Another answer, **Change**, a base branch or the tick is taken while the check runs, and its check replaces that one. The page sends them without waiting for the answer to the check before, whatever else it has waiting. Before Start, where no newer check replaces one still running, the page sends one at a time.
- A repository a session adds is listed as soon as it is set up, also when the plan doesn't name it.
- An answer clears what the row needed and marks it as not checked until a check has read it, so the card never counts it as ready.
- When a session's own stop during feedback asks about a repository the list also asks about, one answer settles both, and the repositories are checked again.
- A repository that left the plan loses its base branch, unless it is set up, but only at a check that resolved every name in the plan. Until then the record keeps the name, address, base branch and permission to merge early of every repository listed before, and gives its name to no other. So a folder that is missing at one check and back at the next changes nothing.
- A branch Kiln had already made in a repository that left stays on record, as today, in case the plan names it again.

### What Each Repository Can Need (AC-HOLD-01 to 03, AC-SETUP-04)

A repository can need several things at once, and each is its own entry. The words are those of a start from finished documents wherever it has them.

| Kind | Found when | The card's sentence |
|---|---|---|
| `where` | No checkout found | "Tell Kiln where acme/loyalty-api is, or clone it." |
| `which` | Several checkouts found | "Choose which checkout of acme/notifications Kiln uses." |
| `origin` | Origin can't be read, or lists its branches and the base branch can't be fetched from it, with or without a base branch filled in | "acme-docs's base branch: Couldn't reach origin: …" with what git said |
| `base` | Origin is read, and the base branch isn't on it, or there is none to fill in | "acme-docs's base branch: develop isn't on origin." |
| `taken` | The feature branch's name is in use (§A Branch Name Already in Use) | "Free the branch name prd/customer-returns in notifications." |
| `other` | Any other reason such a start would refuse | The label, then the reason and what to do before checking again |

- With origin unread, only that is said about the repository's branches, since none of them can be judged. Its folder is still checked, whatever else is wrong with the branch or the base branch, unless a worktree that has the branch already will be used. A worktree Kiln can't use (another PRD's, one left half made, or one whose folder holds something else) doesn't count. On a run with a new branch the folder is checked too while the row asks about the checkout, or while its name on the plan reaches nothing, unless another repository on the list has that short name and so that folder. Files in the branch's worktree that Kiln can't read are said beside a `base` need.
- A base branch that is fixed gives no `base` need: its branch is already cut. Where Kiln still has to read it, because the branch there isn't at the commit Kiln recorded or came from origin's copy, one that has since left origin is an `other` need: put it back on origin.
- `other` covers the worktree's folder (it already holds something, or is inside a checkout), a worktree git left half made, and a folder name that isn't there. The workspace folder can't be changed by now, so the reason ends with moving or deleting what is in the way, not with choosing another folder. A file where the workspace folder goes, or above it, is said once, on the first repository still to be set up. A folder this computer won't let Kiln read is that repository's need, and the others are still checked. One Kiln reads only to compare, such as another PRD's checkout, another worktree of the same repository or the folder a clone would go in, is nobody's need.
- Every `other` reason ends with what to do before checking again. A folder inside a checkout says to move that checkout, with two exceptions. Inside a worktree this run already works in, nothing can be moved, so it says to press **Reset Kiln for this PRD**, remove that worktree with the command it gives, which keeps the branch, and start again on the branch that exists. When git still lists the worktree and its folder is gone, it gives the command that clears it, with the one that unlocks it first when it is locked. When a plain folder stands where that worktree was, it says to move or delete what is there first, then gives the same command.
- An entry a stopped setup left counts as found only while its checkout is there. When the checkout is gone, both starts look for the repository again as for one never found: the entry follows a checkout found elsewhere that still holds what Kiln made, and a clone without the branch, in the same folder or another, starts without it, so its base branch can be chosen. A build under way reports the entry as it is, as today.
- In a PRD of several repositories, today's two checks of a set-up repository (its worktree is off the feature branch, or origin's copy is ahead) become `other` needs of its row. An origin that can't be read becomes its `origin` need. When its worktree is gone or can't be read, that is said alone, and origin is asked from its checkout, so it is a need only when it can't be reached from there either.

**When the run works on an existing branch**, each repository's branch is read as a start from finished documents reads it:

| The branch in that repository | What happens |
|---|---|
| Isn't there | It will be cut from the chosen base branch, even when an earlier PRD's record still holds a branch of that name |
| Was cut there by a setup that then stopped, and origin still doesn't have it | It is used as Kiln cut it, as on a run with a new branch, and a worktree git finished for it is shown with its uncommitted files. Once someone has opened it in another worktree, or it has moved, it is read as any other branch |
| Is in a worktree | Kiln will use that worktree, where it is |
| Is checked out nowhere | It will get a worktree in the workspace folder |
| Can't be used, for example because the person's own checkout is on it or the local copy is behind origin's | An `other` need, with that start's reason. For another PRD's branch it says to rename that branch where it is, since this run's own can't change now. One that shares no history with the base branch says to choose another base branch or rename the branch, or only to rename it once the base is fixed. What git or this computer couldn't read says to fix that |
| Is also the chosen base branch | A `base` need: choose another. Anything else wrong with the branch is said beside it |

There is no `taken` need on such a run (AC-TAKEN-03).

### What the Person Can Change (AC-LIST-02 to 04, AC-HOLD-02 and 03, AC-SETUP-04)

The rows are open at the final review and while its feedback is worked in. They close while a press is under way (§Starting the Build) and once the build has started.

- **Base branch.** Open until the repository is set up, or until Kiln has made its branch, on a run with a new branch or an existing one. Making it includes the local branch Kiln makes from origin's copy. While git can't say whether Kiln had made it (§Starting the Build), it stays closed. A setup that stops closes what it fixed at once, before the check that follows has ended. A choice must be one of the branches last read from origin, and is saved at once. When Kiln hasn't been able to read that origin since it opened, the choice is refused with what git said. While the row asks about its checkout, or its origin has no branches, there is nothing to choose, and a choice sent from a terminal is refused too.
- **When it was set.** A fixed row says "Set when the run started" for the PRD's repository and "Set when you pressed Start the build" for the others, or "Set when a session added it" for one a requirements session added before the build. Whichever made the branch fixed it, also when the other finishes the setup: a press that goes on from a session's branch, or a session from a press's. A session's addition closes the row at once, before a check has read it, also when it fails after git made the branch.
- **The checkout.** The question, the picking of a checkout, the check of an answer and the remembering are today's. **Change** is offered on a row whose checkout came from an answer, and asks again with the folder filled in. Until it is answered, the row needs an answer like any other, and the build waits. As today, the row goes back to the remembered answer when **Check again** is pressed, when any page connects and its check starts, or when Kiln is opened again. No other check ends the question. As before a start from finished documents, **Change** goes once the repository is set up or Kiln has made its branch in that checkout. It is back with the base branch, at the check that finds that branch gone.
- **Cloning.** Before a build has started, the question where a repository is ends with what to do when it isn't on this computer: the command that clones it, with a copy icon, the folder it makes and **Check again**, in the mockup's words. **Check again** there and on the card do the same thing. The search already looks beside the PRD's repository first, so the clone is found without an answer. When the search had found a checkout of it on another host too, Kiln asks which to use. Kiln never runs the command. A question opened by **Change** gives no command, and its sentence on the card leaves out "or clone it", since the repository is already on this computer. The stops during a build ask as they do today.

  The command is `git clone <address> <folder>`, one line in every shell, quoted as Kiln's other commands are:
  - `<address>` is the PRD's repository's `origin` with this repository's path in place of its own, so git connects the way that already works there. A user name or token in an https address is left out. When that `origin` is missing, can't be read or doesn't lead to GitHub, the address is `https://github.com/<owner>/<name>.git`.
  - `<folder>` is the full path of a new folder beside the PRD's repository's checkout, with the repository's short name. When something there already has that name, when another row's command makes it, or when the search passes over the name (one that starts with a dot, or one the system guards in the home folder, such as `Music` on a Mac), the folder takes the whole-path form a worktree folder can have (`acme+loyalty-api`), then that with `-2` and so on.
- **An existing branch.** On a run that works on one, the Branch section shows, for the repositories not set up yet, what it shows about that branch before a start from finished documents:
  - A row says when the branch isn't there and that Kiln cuts it from the base branch.
  - The **Workspace folder** line names each worktree Kiln will use, with its count of uncommitted files, and where it is when that is outside the folder.
  - One offer to bring the branch up to date names each repository where the branch qualifies and how many commits it is behind. The tick stands as it was left at the run's start, ticked unless the person unticked it, and can be changed while the rows are open.

The Branch row stays in the Settings tab with its feature branch and folders fixed, as after a start that failed partway, with the reason "Set when the run started". It stays usable while any base branch can be chosen, Kiln asks about a repository's checkout, a branch name has to be freed or the offer to bring the branch up to date stands, even with every base branch fixed. Before a start from finished documents that an earlier Start left partly set up, it stays usable while Kiln asks where a repository is.

## A Branch Name Already in Use (AC-TAKEN-01 to 03)

On a run with a new feature branch, the name is in use when the checkout or origin has a branch with it, unless that branch is one Kiln made there for this PRD. Kiln's own is known as today: the entry records the branch and its commit, the local branch is still at that commit, and origin doesn't have it. The entry records a branch only when Kiln made it (§Starting the Build): being at the commit Kiln meant to start from is never enough, since someone else's can be there too. Two cases are new, both with a worktree at the entry's own folder that already holds the branch, which is still Kiln's. When git left that worktree half made, the row gives only the `other` need, with today's command to remove it. When git finished it after Kiln had recorded a failure, as when a hook of the repository's own fails, the row needs nothing while the branch is at the recorded commit, and the next press uses that worktree. When the person's own checkout or another worktree has Kiln's branch open, it is still Kiln's, so the row never says to rename it: an `other` need says to switch that folder to another branch.

A session's `kiln add-repository` before the build judges a branch the same way. It goes on from one only where Kiln made it, and refuses any other, also one with a worktree in the entry's own folder, as already there. Of Kiln's own open in another folder it says to switch that folder, as the row does. Neither it nor the setup of a start from finished documents reuses a branch, or records one as Kiln's when an addition fails, for being at the commit Kiln would cut it from: the evidence is git's first reflog line, which git is told to write whatever the person's settings say.

The row says what has the name and where it is (AC-TAKEN-01). It then gives the commits that either copy holds and the chosen base branch on origin lacks: how many, and the date of the newest. With none, it says that the branch holds nothing the base branch doesn't. While no base branch can be compared with, it says only where the branch is. Reading origin's copy brings in its commits and changes no branch or remote-tracking name.

When the branch is another PRD's that Kiln has started, the row also says so in the words of a start from an existing branch: "That branch is the feature branch of <feature>, which Kiln has started." It adds: "If that PRD isn't finished, finish it before you rename the branch. Its run can't go on without it." The command and **Check again** stay.

The free name is the taken one with `-old`, then `-old-2` and so on, the first that neither the checkout nor origin has. The command changes to the checkout's folder and then runs, each step only if the one before it worked:

| The name is | Steps |
|---|---|
| In the checkout | `git ls-remote origin HEAD`, the check of `<free>` on origin, then `git branch -m <name> <free>`. When the local branch follows one of that name that origin no longer has, as after a merged pull request, a last step, `git branch --unset-upstream <free>`, keeps it from following the branch Kiln pushes |
| On origin | `git fetch origin <name>`, the checks of `<free>` in the checkout and on origin, then `git push --atomic --force-with-lease=<name>:<commit> --force-with-lease=<free>: origin <commit>:refs/heads/<free> :refs/heads/<name>` |
| In both | Origin's steps, then `git branch -m <name> <free>`. When the local branch follows origin's, a last step, `git branch -u origin/<free> <free>`, makes it follow the new name |

- `<commit>` is where the check found origin's copy. If someone has pushed since, git refuses the whole push and nothing is renamed, and **Check again** gives a new command.
- Someone may have taken `<free>` since the check too, and nothing is renamed then either. `git ls-remote --exit-code` looks for it, in the checkout (`.`) and on origin, and the command goes on only when it finds none. An origin that can't be reached isn't one without `<free>`, so a step that reads origin comes first: the fetch, or `git ls-remote origin HEAD` when only the checkout has the name. In the checkout it also looks for `<free>/*`, which git wouldn't let `<free>` stand beside. The push's empty lease on `<free>` makes git refuse one that was taken in between. The look at origin is still needed: git passes over the lease when `<free>` is already at `<commit>`, and would then delete the old name.
- Origin goes first, so a push that is refused leaves both names as they were. The two copies may hold different commits: each keeps its own under the new name.
- The last step can fail in a clone that follows only one branch. The names are free by then, and no commit depends on it.
- On Windows the command is in PowerShell's form. Older versions have no `&&`, and the `;` in Kiln's other commands goes on after a failure, so each step is nested in an `if` on the one before. The `if` tests `$?` after the `cd`, and `$LASTEXITCODE` after a git step (0, or 2 when `ls-remote --exit-code` finds none), because Windows PowerShell can count a git command that writes its progress as failed. The folder and every argument holding a branch name are quoted as Kiln quotes them there.

Kiln only shows the command. When it renames a branch on origin, the row adds AC-TAKEN-02's warning.

## The Start Card (AC-CARD-01, AC-CARD-02, AC-HOLD-01, AC-SAME-01)

One function works the card out from the rows, for the final review and for a start from finished documents.

**The line** under **Repositories**, shown when the PRD has several:

| The rows | The line |
|---|---|
| A check the person waits for is running | "Checking 4 repositories…" |
| Every need is a `where`, none of them opened by **Change** | "4, and Kiln can't find 1 of them" |
| Any other needs | "4, and 1 needs an answer", counting repositories, not needs |
| No needs, and no finished check has read at least one of them yet | "4, and Kiln hasn't checked them yet" |
| No needs, one base branch | "All 4 start from develop", or "Both start from develop" for two |
| No needs, several base branches | "3 from develop, 1 from main", in the order the list first has them |

On an existing branch the last two change as AC-CARD-01 says. A row no check has read is marked so, and the line goes by that mark, never by a missing base branch: the plan can't be read as Kiln opens, a check failed, or none has run.

**To settle first** lists every need, linked to its repository's row: **Answer it** for a question, **See how** for a name in use, **Change repositories** for the rest. **Check again** stands with them, now also when the only needs are questions. While a check the person waits for runs, the button waits and "Checking the base branches on origin…" stands under it, as today.

**While feedback is worked in**, the card keeps the line, the repositories' needs with their links, and **Check again**. The other checks that hold a start are still read only once the feedback is in. Neither a need nor a running check holds **Start when my feedback is in**, or undoes a choice to go on to the build: the button only chooses what comes next, and the press after the feedback checks for itself. The refinement tick, where it is asked for, still holds it, and the card says so even with needs listed.

**A start from finished documents** gets the same line, links and clone command from the rows it already has, and its `where` sentence on the card gains "or clone it". There the person also waits for the check a connecting page starts, as today, so the line and the button show it. These things change there:

- An origin that can't be read is said also when no base branch is filled in, in place of "Choose a base branch."
- The origin of a repository an earlier Start had set up is reached again before the next Start goes on. When its worktree is gone, that is said alone and origin is asked from its checkout, as at the final review. With the checkout gone too, nothing is said of origin.
- An origin that can't be read doesn't make the branch an earlier Start cut someone else's: that branch is judged from the checkout alone, and origin is the only need.
- While the plan has a problem that leaves its repositories unread, or neither plan of an existing branch can be read, the repositories listed before stay, with their rows, needs, links and places in the merge questions. The plan's problem stands beside them.
- A fixed row says when it was set, as at the final review (§What the Person Can Change).
- A repository named by a folder that isn't there gets a row with that name's own reason, and its failed check links to it.
- On a page a reset built, a question held until the start checks pass still counts as that repository's need, on the line and with its link. The question itself stays off the row, which says that Kiln asks once the checks pass.
- Whatever asks where a repository is gives the clone command with it: a press of Start and **Change** as well as a check. An answer always starts a check of its own, since one already running took its list before it.
- A problem with the feature branch's name or the workspace folder is handled as AC-SAME-01 says. That includes an existing branch that can't be used in one repository because of the branch itself or its worktree. On an existing branch too, an origin that can't be read, a base branch that isn't on origin and one not filled in are that repository's own `origin` or `base` need: each stands at its row, and the line counts it, also while the branch's own plan can't be read. For the PRD's repository an earlier Start set up, an origin that can't be read is said beside documents that differ. A PRD in one repository keeps them where they are today.
- While an existing branch's own plan can't be read, the names in the checkout's plan stand in for it, so a repository Kiln asks about, or whose folder is gone, keeps its row, question, clone command and place in the merge questions.
- A press of Start looks the names up again on an existing branch too, so one that finds a checkout gone gives its question at once.
- A repository asked about or named by a folder that isn't there counts as one of several, so the workspace folder is checked, not the one-repository **Worktree** folder. A repository whose origin can't be read keeps the worktree it has, which is never what stands in the workspace folder's way.

**After feedback with Go on to the build** (AC-PLAN-02), a need, or an existing branch that changed, stops the build as at any press. The review opens again through today's path, which also opens it in the browser, on what that press's check found. For a need, the card's **Kiln didn't start the build** box says that the feedback is in, which newly named repository needs something if one does, and what Kiln needs first: "Your feedback is in, and the plan now changes loyalty-api too. Kiln needs to know where it is first." The needs stand in **To settle first** beside it. When nobody has confirmed the refinement, that check still runs first, and a need is what the box says. The first check that finds no need removes that line.

For a changed branch, the card shows the pause instead, opening with "Your feedback is in." What changed stays on the card until the next press or feedback, even once the pause itself has ended. After a restart, for example, it stands above the ordinary button.

## Starting the Build (AC-SETUP-01 to 04)

One press does this, in order:

1. **Check.** Today's start checks and the repository check, read together. Any need refuses the press with every need's sentence.
2. **Today's other refusals**: models and billing, review pages out of date, uncommitted files in the PRD's repository, the push of the person's own commits, and then the check of the phase plan the build will use. That is the plan as step 1 read it: if the documents have changed since, the press is refused. All these refusals come before the setup, so each leaves every repository untouched. Nothing about the plan is saved yet either, so a setup that stops leaves no trace of a plan that never started. Uncommitted files in another repository's existing worktree don't refuse the press, even after a partial setup.
3. **Set up.** One save records an entry for each repository that isn't set up, with its base branch, its folder and the commit the press's check read as that base branch's tip on origin. Then each gets its branch and worktree in list order, and is saved as set up when its own is done.
4. **Close the review.** The plan is recorded in the same save that closes the review, the preflight falls due and the build starts.

**A press is under way** from the start of step 1 until the review closes or the build doesn't start. The button, the terminal and the build that follows feedback are all presses. Meanwhile the run counts as setting up, as during a Start, and every row of the Settings tab, not only the repositories', is closed with "Kiln is setting the run up". A settings change, an answer, **Change**, **Check again**, feedback or a second press sent anyway is refused with today's words for a busy Kiln, and no other check starts. A PRD in one repository starts as today.

The build that follows feedback runs no check before its press. The press's own check replaces one still running, from a base branch or an answer given while the feedback was worked in, and the build isn't refused because of it.

**The entries** are the kind a start from finished documents writes for a named repository. The preflight, the pull requests, the merge and **Allow early merges** read the base branch from there already, and the prompt of a session that works in several repositories already names each one's. The prompt of a phase in one repository now names it too, whether it works in the PRD's worktree or in one of its own, and so do the prompts that start such a phase again or carry it on in a new conversation. The step that adds repositories before a phase finds them set up and does nothing.

**Making the branch.** Kiln makes it before its worktree, in steps that can't take over someone else's:

1. It reads origin again. When origin now has the name, that repository's setup stops there.
2. `git update-ref` creates the local branch, and git refuses when the checkout has one of that name by then. The branch's first reflog line says that Kiln made it in this run, by the run's ID.
3. The entry records the branch, in a save of its own, and `git worktree add` then checks it out.

A local branch of that name that was there first is used only when it is still at the commit Kiln made it at, and either the entry records it or its first reflog line has this run's ID. A worktree already at the entry's folder counts only on such a branch. Anything else stops that repository's setup, and the next check says what it finds.

The reflog line stays in the person's clone, where git writes one for every branch made. It replaces git's own words, and nothing of it is ever pushed. The local branch Kiln makes from origin's copy on an existing branch gets the same line. Its upstream is configured before it is made, so a branch that is there always has it.

**On an existing branch**, an entry records where the branch stands and the worktree it is in, if any, and is set up by that start's steps. The offer's tick, as it stands at the press, applies to each repository where the branch qualifies. If every worktree is outside the workspace folder, Kiln makes that folder, since the build's sessions start there.

**When an existing branch changed.** In a repository that isn't set up yet, someone may be working on that branch. A press compares each such branch and its worktree with the last check the person waited for, or with the last press if that is later. A check a connecting page started never counts, so it can't hide a change. A repository such a check couldn't read, or whose name reached nothing then, keeps what was last seen there. A branch Kiln cut in a setup that stopped is compared like any other. If the branch moved or its worktree changed, the press pauses after step 1 as that start does: nothing is set up, and the card says what changed, with **Start anyway**. That button, or a second `kiln start-build`, goes ahead unless something has changed again since the pause.

- With nothing to compare with, a press doesn't pause: for a repository the plan newly names, or when Kiln was reopened while feedback was worked in.
- A setup that stops ends with a new check, so what Kiln itself changed never pauses the next press.
- The pause stays on the card, through a reload and in every open page, until the next press, feedback, or a check the person waits for. `kiln status` gives it as the reason the build didn't start.

The build's first session is told what a start from finished documents tells its own: how many uncommitted files each existing worktree Kiln uses holds, and which branches Kiln brought up to date. A worktree git finished for a branch Kiln cut, in a setup that then stopped, counts as one, also when a session's addition finishes the setup. It is the first session after the preflight that works in the PRD's worktrees. Neither the preflight nor a requirements session that ran before the review closed counts as that session or uses the message up. The note opens "This build uses a worktree that already existed", since the run didn't start there.

**When one can't be set up**, Kiln stops at it:

- Repositories already set up stay so, and Kiln keeps the record of any branch it brought up to date there for the build's first session. Nothing is undone in git for the failing one: a branch Kiln made there is kept as Kiln's own, with its base branch fixed, on an existing branch too. The rest of its entry, which is what the press read, is dropped. The ones after it were never tried, so their entries go and their base branches stay open, apart from one that an earlier press had already made a branch for.
- When Kiln had already moved an existing branch forward, that is recorded before the entry's reading goes. The next press then pushes it, and the build's first session is told. A feedback session in between isn't, and doesn't use that message up.
- The reason is saved and shown on the card until the next press: "Kiln made loyalty-api's branch, but couldn't make its worktree. git said: No space left on device. notifications is set up. Start the build again, and Kiln makes only what's missing."
- The next press runs every step again. A branch Kiln made is used at its recorded commit, and the others are cut from their base branches as they are then.

**When Kiln stops during the setup**, the run is still at the final review. On opening again, before the first check, Kiln compares each unfinished entry with git. A branch counts as made by Kiln only on the evidence above, never because it is at the commit the entry was saved with. Where Kiln cut the branch, a worktree that git finished making at the entry's folder is marked set up, and anything else is treated as a failure is. Where the branch existed, every unfinished entry is treated as a failure is, because its worktree can be there before the branch was brought up to date. The next check finds that worktree and uses it.

An entry a session was adding when Kiln stopped is settled the same way. `kiln add-repository` has git make the branch with the worktree, so the evidence there is git's own first reflog line, which names the whole commit the entry holds. The branch is recorded as Kiln's and the base branch is fixed, and whoever needs the repository next finishes it. One being added at that moment is left alone, and a check meanwhile says only to wait for the session that is adding it, and the card doesn't say that a setup of the build stopped.

When git can't answer in a repository, its entry stays unfinished and says nothing about whose branch it is. Kiln asks again before each check and press. The card then says that Kiln stopped while setting up and what is set up already. Kiln makes nothing until the next press.

**Until the review closes**, a stage session starts in the PRD's worktree and is given only the PRD's repository. Its committed check and Kiln's push look only at that repository too, whatever a partial setup has left. The session isn't told about the other repositories' files or branches; that waits for the build.

## Permissions to Merge (AC-MERGE-01 to 03)

Wherever Kiln names the branches a merge lands in, a repository that isn't set up yet is named at its chosen base branch, or at the one Kiln would fill in while nothing is chosen. The questions, the lines under both settings and the card's line about merging into a branch all read this one list. A choice is on it as soon as it is saved, while the check it causes still runs. A repository whose checkout **Change** asks about again stays on it at its saved base branch, at both kinds of start. Feedback that sends the work back to an earlier stage leaves no finished plan to read, so the repositories the final review listed stay on it, at the same base branches, until the plan is finished again. While a name on the plan reaches nothing, such as a folder moved away, the repository it last reached stays on it at the base branch still saved for it, since a Yes covers that branch once the folder is back. When another repository has the same short name, each is named with its owner, and neither is left out. Its row shows neither, because Kiln can't read them.

Before a start from finished documents, Kiln's name for a repository can change between checks, when another with its short name joins or leaves the list. A saved base branch is found by the repository's address then, never by a name alone, and moves with the repository to its new name. So a base branch chosen once is never replaced by the default because of a name. A repository listed only because a name last reached it keeps the name it had.

A Yes is saved only while what its question showed still holds. It sends the repositories and base branches named there, and Kiln compares them with the list in the same step that saves the setting. For **Merge automatically** the two must be the same; for **Allow early merges** each one named must still be on the list, as today. Otherwise nothing is saved, the row says that the branches changed since the question was shown, and choosing the setting again asks with the branches as they are now. So a question left open in another tab can't give a permission for a branch it didn't name. A repository named without a base branch, because Kiln couldn't read one, is compared once it has one. Once saved, **Merge automatically** covers every pull request of the delivery, also one for a repository the plan names later.

When a person's change gives a repository a different base branch, the same save does all of this:

| Permission | Becomes |
|---|---|
| **Merge automatically** | **Wait for me**, for the whole PRD, if it was on. The repository and its new branch are saved as the reason |
| **Allow early merges** | Every permission for that repository goes, at any branch, with any request for it that is still waiting. When none is left for any repository, the setting goes off by today's steps |

- It holds before a start of either kind, at the final review and while its feedback is worked in, for one repository or several. No requirements session merges, so nothing under way relies on the permission, and the change needn't wait for the session to end.
- Changing back to the earlier branch is a change too. The earlier permission doesn't come back.
- Only replacing a saved base branch with a different one is such a change. Choosing the one already saved ends neither setting, also when origin couldn't be read in between. Nor does a base branch Kiln fills in, one it drops because the plan stopped naming the repository (the end of this section says what happens to early merges there), or the person's first choice where none was filled in: **Merge automatically** already covers that repository, as its question says, and early merges there were never allowed.
- An older save that allows early merges without naming branches covers all of those shown. It is first written out as those branches, so the others keep theirs.
- When one request both changes a base branch and turns a permission on, the change counts last.

Under **Final pull request**, the row says "loyalty-api now merges into main, so Kiln is back to waiting for you. Choose Merge automatically again if it may merge there too." It goes when the person chooses either value.

Under **Allow early merges**, while it stays on for others, today's line already names each repository and branch that isn't covered and offers to allow it, asking first. When the change ended the last permission, the switch is off and the row says "loyalty-api now merges into main, so early merges are off. Turn them on again if Kiln may merge there during the build." Turning the switch on asks first and names the branches as they are now, as today. The line goes once early merges are allowed again, at a stop during the build too.

While others keep their early merges the setting is still on, so no reason is saved for it, and turning it off by hand later blames no base branch.

A line names the repository whose base branch changed, also when it has left the plan or isn't listed for now. In a PRD in one repository, both lines open "This PRD now merges into main, …". A later change replaces either.

At the final review, a check that resolved every name in the plan drops the early merge permission of a repository the plan no longer names, as before a start from finished documents, where an `origin` or `base` need on an existing branch still stops the drop. The other repositories keep theirs.

## Interfaces

### HTTP

Every route keeps its token, origin rules and answer's shape.

| Route | Change |
|---|---|
| `POST /api/settings` | `autoMerge: true` takes `autoMergeTargets`, each repository and base branch the question named, as `earlyMerges` takes `earlyMergeTargets`; it is empty when the question could name none, and 400 without it. 409 when they are no longer the branches the PRD merges into. That answer, and any other 409 from saving a change, also carries `settingsRows`, the tab as it is now. While the rows are open, accepts `bases` and, on an existing branch, `start` with a changed `bringUpToDate`. A changed `from` is refused as today. A base branch that is fixed answers 409 `setting_fixed`, with the row's reason. 422 for a branch origin doesn't have, and 503 `check_unavailable` when that origin couldn't be read. The answer gains `ended`, the permissions the change ended: `merge_automatically`, `early_merges` |
| `POST /api/repository-location` | While the rows are open it submits `locate-repository` for the run, without a phase |
| `POST /api/repository-location/change` | Accepted while the rows are open, for a row whose checkout came from an answer |
| `POST /api/start/check` | At the final review it also runs the repository check, and answers when that has finished. While feedback is worked in, it runs only that check |
| `POST /api/build/start` | 409 with every need's sentence, with "Kiln is still checking the repositories." while a check the person waits for runs, or with why the setup stopped. On an existing branch that changed, today's 409 `start_changed` with the reason. The card draws the pause from the snapshot and doesn't print that reason a second time |

### Snapshot

| Field | Holds |
|---|---|
| `repositories[]` | At the final review and while its feedback is worked in, every row of the list. Otherwise as today |
| `repositories[].needs` | Each need: `kind`, `text` and, for `taken`, the branch, where it is, the commit count and last date, the free name, the command, whether it renames on origin and the other PRD whose branch it is, if any |
| `repositories[].baseSet` | On a fixed row: `run_start`, `build_start`, or `session` for a repository a requirements session added before the build |
| `repositories[].question.clone` | While cloning is offered: the command, and the folder it makes |
| `feature.multiRepository` | Also true when the final review's list holds several |
| `requirements.start` | On an existing branch, also at the final review and while its feedback is worked in: the offer (`catchUp`), its tick (`bringUpToDate`) and, for each repository not set up yet, whether it has the branch, and the worktree Kiln will use with its count of uncommitted files |
| `start.repositories` | The card's line, and whether a check the person waits for is running |
| `start.holds[].repository` | The row a hold links to |
| `start.paused` | While a pause stands: its headline, what changed, and when it is safe to go on |
| `settingsRows` | The Branch row can change while a base branch can. The Final pull request and Allow early merges rows gain `endedBy`: the repository's label, absent for a PRD in one, and the branch |

### Command Line (AC-CLI-01, AC-CLI-02)

| Command | At the final review |
|---|---|
| `kiln settings <PRD> --repository <address path> --base-branch <branch>` | Chooses a base branch. The two flags go together and with no other setting. A branch origin doesn't have is refused as `invalid_input`, naming the ones it has. An origin that couldn't be read fails the receipt as `check_unavailable`, and so does a repository Kiln hasn't read yet, which is never said to be missing from the plan |
| `kiln locate-repository <PRD> <address path> <folder>` | Answers a question, picks a checkout by its folder, or changes an earlier answer. Its outcomes are today's `located` and `folder_not_accepted`. A row that neither asks nor came from an answer is refused |
| `kiln check-again <PRD>` | Does what **Check again** does, in a PRD of one repository too, where it runs the checks the page runs there today. Its receipt is `completed` whatever is found |
| `kiln start-build <PRD>` | Unavailable while anything the start card lists stands or a check the person waits for runs, with its reason. In a PRD in several repositories, that is every sentence the card lists, a plan that can't be read, changed documents and what holds the models among them, so no problem hides another, with the home screen waiting to exit said first and a running check last. The check a press makes itself refuses with the same sentences. A setup that stops partway, or a pause for an existing branch that changed, fails the receipt with its reason. On an existing branch it follows the offer's tick as it stands, which is changed in the browser: neither status nor a command carries the offer |

- Each takes the command ID, status token and `--json` of the commands beside it, and settles after the check it causes, so the next status shows the result. The first two are available whenever the rows are open, feedback being worked in included. `check-again` needs the review itself, since during a session it checks that session's stop.
- A base branch receipt carries `ended`, as the route does. When that names anything it also carries `ended_by`: the repository's `label`, its new `base_branch`, and `early_merges_stay_on`, whether others keep theirs. Its text names the repository and what ended, and says early merges stay on for the others when they do.
- The status token changes with a base branch, with the offer's tick, with the saved list of repositories and with what is set up. What a check finds stays out of it, or a page that connects would make a waiting command stale. So in a review that lists several repositories, `start-build` and `locate-repository` enter the token by name alone, without whether they are available or why, and judge everything again when they run.
- Kiln stopped during one of these: a base branch and an answer are settled by whether they were saved. `check-again` settles as `check_interrupted` and `start-build` by whether the review closed, both as today.
- The controller announces `final_review_repositories`. A newer command line refuses the two flags as `instance_incompatible` without it.

`kiln status --json` gains `review_repositories` at the final review and while its feedback is worked in. It is `null` at any other time, and for a PRD in one repository:

```json
{
  "checking": false,
  "line": "4, and 1 needs an answer",
  "repositories": [{
    "address_path": "acme/notifications", "label": "notifications", "holds_prd": false,
    "phases": ["3", "7"], "checkout_folder": "/home/me/devel/acme/notifications", "located_by": "search",
    "base_branch": "develop", "base_branches": ["develop", "main"], "base_can_change": true, "base_set": null,
    "needs": [{
      "kind": "taken", "text": "Free the branch name prd/customer-returns in notifications.", "other_prd": null,
      "taken_branch": { "name": "prd/customer-returns", "where": "both", "base_branch": "develop", "commits_not_in_base": 3, "last_commit_at": "2026-12-02T10:15:00-05:00", "renames_on_origin": true },
      "git_command": "cd ~/devel/acme/notifications && git branch -m …",
      "next_argv": ["kiln", "check-again", "…"], "next_command": "kiln check-again …"
    }]
  }]
}
```

`base_can_change` is true only while the page would offer a choice: the rows are open, the row asks nothing and origin has branches. With Kiln closed it says only whether the base branch is fixed.

`checking` is true only while the card says it is checking. During a connecting page's check it is false, and `line` and `needs` give the last result. While feedback is worked in, they cover the repositories listed before it, and one it adds appears once it is in.

`next_argv` is what settles the need: `locate-repository` for a question, with each checkout found listed as at a stop, the two settings flags for `base`, and for a branch that shares no history with a base branch still open, when there is a branch to choose, and `check-again` for the rest. While feedback is worked in, `check-again` isn't available, or reads its stopped session again and not the repositories, so `next_argv` and `next_command` are `null` for those needs. `where` also gives `git_command`, the clone command for a repository that isn't on this computer, and `clone_folder`, the full path of the folder it makes. After it, `check-again`, or `locate-repository` with that folder, settles the need. `taken` also gives `git_command`, to run first, and `taken_branch`, what its row says of the branch: where it is (`checkout`, `origin` or `both`), how many commits it holds that the base branch doesn't, when the last was made, and whether the rename also renames it on origin, which closes any pull request open from it. The text says these in the row's words. It gives `other_prd` too, the name of the other PRD whose branch it is, `null` when there is none. Each of these is `null` on a need it doesn't apply to. The text form prints the line, then each repository with its phases, folder and base branch, and under it each need with its commands. For a branch that is another PRD's, it prints the row's warning too.

`needs` is `null` until a check has read the repository, so a reader never takes unread for none. With Kiln closed it is `null` too, since no check is saved. The answer then gives what the record and the plan hold: each repository's name, address, phases and base branch, whether that is fixed, and the folder of one already set up. It says that Kiln checks the rest once it is open, and gives no command to run.

## Data Models

The record takes schema 38, unless another change has taken it. An older Kiln would ignore the bases chosen at the final review and build from the defaults, so it must refuse the record. Older records load with nothing to convert.

| Field | Holds |
|---|---|
| `settings.bases` | At the final review too, the base branch of each repository in `requirements.repositories` by Kiln's name for it, the PRD's repository aside |
| `requirements.repositories` | New. The name and address of each repository the last check listed, and of each one kept from an earlier check, with the names the plan writes for it, `written`, which a kept one lacks. It also tells what the plan newly names after a restart |
| `requirements.reviewedPhases` | New. The ID, file name, repositories and split of each phase of the plan the list was last read from, in a PRD of several repositories. Saved with the list, as feedback is sent when no check has read the plan as it then is, and once feedback is in (§Which Repositories, and When), so the list outlives a plan a session is rewriting |
| `requirements.beforeFeedback` | New. The addresses listed and the names on the plan before the feedback, kept from when the list follows the plan it left until the build starts or the review is back |
| `start.bringUpToDate` | The offer's tick, as today. It can now also change at the final review |
| `repositories[]` | An entry of kind `named` for each repository the press sets up. `createdBranch` holds a branch Kiln made there until the repository is set up, on an existing branch too, and the run's `executionId` is what the branch's first reflog line carries. New: `baseSet`, `build_start` or `session`, only where what fixed the base branch isn't what `kind` says |
| `controlApplied` and receipts | New: `ended_by`, beside `ended` (§Command Line) |
| `autoMergeEndedBy`, `earlyMergesEndedBy` | New. The change each row's line names (§Permissions to Merge), under **Final pull request** and under **Allow early merges**: the repository's address, its new base branch, and when (UTC) |
| `reachedNames` | New. For each name a phase document writes for another repository, the repository it last reached: Kiln's name for it and its address. It ties a name that reaches nothing now to its saved base branch, and a saved base branch to its repository when Kiln's name for it changes (§Permissions to Merge). Written before a start on a new branch and at the final review |
| `requirements.finalBuildRefusal` | Also why a setup stopped, or what the feedback's build waits for and whether that is a need |

Neither what a check finds nor a pause is saved. The check runs again (§Which Repositories, and When).

## Integration Points

| With | What it relies on |
|---|---|
| Git and each origin | The reads and timeouts of a start from finished documents. The rename command needs an origin that takes atomic pushes and leases, which GitHub does. Kiln never runs it |
| The builds already under way | Unchanged (§Existing Code). The review is behind them, so none of this runs |
| `kiln add-repository` | Before the build, a session's addition uses the base branch chosen for the repository. One no longer on origin is refused, and the session is told to have another chosen, or, while an earlier stage runs and none can be, to have it put back. During the build it is unchanged |
| Continuing with new phases, and the Folder missing page | Unchanged |

## Changes to Earlier Designs

Each gets its `Superseded in part by:` line under the named heading when the change is built.

- Replaces in part: `docs/changes/kiln-multi-repo-delivery/technical-design.md`, §Named after Start (a repository the plan names at the final review is set up by Start the build)
- Replaces in part: `docs/changes/kiln-multi-repo-delivery/technical-design.md`, §Settings before Start (an origin that can't be read is said also with no base branch filled in)
- Replaces in part: `docs/changes/kiln-find-repositories-anywhere/technical-design.md`, §Asking Before Start, §The answer and §After Start (the final review asks, answers and changes an answer too, before a build has started the question gives the clone command, and a question held while another start check fails still counts on the start card, linked to its row)
- Replaces in part: `docs/changes/kiln-find-repositories-anywhere/technical-design.md`, §The command (`locate-repository` is accepted at the final review and while its feedback is worked in)
- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §Starting the Build (the repository check, and the setup before the requirements close)
- Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §How a stage ends (the committed check and the push cover the PRD's repository, not one a partial setup left)
- Replaces in part: `docs/changes/kiln-run-restart/kiln-run-restart-technical-design.md`, §The branch list (a branch that is no longer in a repository isn't refused there because an earlier PRD's record holds its name; at the final review, worktrees that already hold the branch needn't share one folder, and each is used where it is; before a start from finished documents in several repositories, an origin that can't be read and a base branch that isn't on origin or isn't filled in stand at the repository's row, not under **Feature branch**)
- Replaces in part: `docs/changes/kiln-run-restart/kiln-run-restart-technical-design.md`, §Start (the upstream of a local branch made from origin's copy is configured before the branch is made; its setup of an existing branch also runs at the final review, where a repository set up stays set up after another fails, and a press pauses on what changed since the last check the person waited for, not since the page was drawn)
- Replaces in part: `docs/changes/kiln-run-restart/kiln-run-restart-technical-design.md`, §Catching a Branch Up (the offer also stands at the final review and while its feedback is worked in, for the repositories not set up yet)
- Replaces in part: `docs/changes/kiln-run-restart/kiln-run-restart-technical-design.md`, §After Start (for a build started at the final review, which session counts as the first to be told of an existing worktree's files, and the note's opening words)
- Replaces in part: `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md`, §The Start Card (the repositories line, and each need's link)
- Replaces in part: `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md`, §The Review Tab (while feedback is worked in, the card also says what the repositories need, which doesn't hold its button)
- Replaces in part: `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md`, §Rows and When They Can Change (base branches, and the offer to bring an existing branch up to date, stay open at the final review and while its feedback is worked in)
- Replaces in part: `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-technical-design.md`, §Letting Kiln Merge (the questions name the chosen base branches, and at the final review the check above takes the place of the read every 30 seconds)
- Replaces in part: `docs/changes/kiln-after-delivery/kiln-after-delivery-technical-design.md`, §Auto Merge When Done (a changed base branch turns the setting off)
- Replaces in part: `docs/changes/kiln-development-deployments/kiln-development-deployments-technical-design.md`, §Target identity and PRD-scoped choices (before a start, a changed base branch removes that repository's permission, where the choice used to follow the branch)
- Replaces in part: `docs/changes/kiln-development-deployments/kiln-development-deployments-technical-design.md`, §The Allow early merges switch after Start (a changed base branch removes that repository's permissions at once)
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §Command grammar (the two settings flags and `locate-repository` at the final review and while its feedback is worked in, and `check-again` at the final review)
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §Status-token semantics (at a final review of several repositories, `start-build` and `locate-repository` count by name alone)

## Verification

- **The check and the setup** are proved with scripted sessions on real git repositories with their own origins. Each kind of need is reached, shown and settled, alone and two at once. A start from finished documents and a final review over the same repositories give the same rows, words and entries.
- **A build from chosen base branches** is followed to its pull requests: the commit each branch starts at, what the preflight and a phase are told, and the base each pull request opens into.
- **A setup that stops** is proved with a worktree git can't make, then a press that finishes it, and with Kiln killed after the save, after a branch, partway through a worktree, and between two repositories. A branch or worktree someone else makes at each of those points, at the very commit Kiln would start from, is never used or recorded as Kiln's. The half-made worktree is never shown as a name in use. Feedback sent after a partial setup runs in the PRD's worktree and pushes nothing else.
- **The rename commands** are run for real: in the checkout only, on origin only, in both with different commits, with the branch open in a worktree, in a clone that follows one branch, and with a push to origin after the check. The free name is also taken after the check, in the checkout and on origin, at the same commit and at another. Every commit is still reachable afterward, and when something changed after the check nothing is renamed. The PowerShell form is run on Windows, in Windows PowerShell and in PowerShell 7 where the CI machine has them.
- **The clone command** is run for real for each form of address the PRD's repository's origin can have, with git sent to local origins in place of GitHub, and **Check again** then finds the clone without an answer. The cases are a free folder name, one already taken, two missing repositories with one short name, a repository whose name starts with a dot, and a parent folder with a space in its path, in PowerShell too. An origin whose address holds a token gives a command without it.
- **An existing branch** is proved absent, in a worktree inside and outside the workspace folder, checked out nowhere, only on origin, and unusable. It is also moved between the check and the press, and Kiln is killed before it brings the branch up to date, and after it moved the branch but before it recorded that. The offer is pressed ticked, unticked, and where the run's start never showed it, and the page gives each worktree's count of uncommitted files. For the pause:
  - A change found first by a connecting page's check still pauses the next press.
  - The pause survives a reload.
  - A feedback build pauses, Kiln restarts, and the card still says why.
  - A retry after a stopped setup doesn't pause on Kiln's own work.
- **The plan changing** is proved with feedback that adds a repository, removes one, and adds one with the same short name as another whose base branch was chosen. A named folder is also moved away for one check and back, with a base branch and an early merge permission chosen, alone and beside another repository with its short name. A base branch and feedback sent while feedback's own build is being checked are both refused, and a check still running when that build starts doesn't stop it. A base branch is also chosen just after Kiln is opened again during feedback, with its origin answering and not.
- **Permissions** are proved for each kind of start, one repository and several: changed, changed back, chosen where none was filled in, changed while feedback runs, changed while its checkout is asked about, the last early merge permission ended, a Yes to a question from before the change, and a merge that then waits.
- **The page** is proved in a headless browser against the 14 mockup states. **Start when my feedback is in** can be pressed while a need stands and while a check runs. A PRD in one repository shows the final review it shows today.
- **The commands** are proved through the journal: each refusal, a repeated command ID, a stale token, a token that still holds after a check finds something new, a stop in the middle, status with Kiln closed, and an older controller. The guide's tests cover the new flags.

## Delivery

- **Before the build:** nothing for a person to set up.
- **Early merges:** none.
- **Expected build spend:** no paid service.
- **Changelog:** entries under Added and Changed, with a Highlight for choosing repositories and base branches at the final review. The changes add functionality, so the release is a minor one.
- **After the build:** an older Kiln can't open a record this one has saved, and says so as today. Any Kiln left open is restarted.

## Criteria Coverage

| Criterion | Where |
|---|---|
| AC-LIST-01 | Which Repositories, and When |
| AC-LIST-02, 03, 04 | What the Person Can Change |
| AC-CARD-01, 02 | The Start Card; Which Repositories, and When |
| AC-HOLD-01 | What Each Repository Can Need; The Start Card |
| AC-HOLD-02, 03 | What Each Repository Can Need; What the Person Can Change |
| AC-HOLD-04 | Which Repositories, and When; Starting the Build |
| AC-TAKEN-01, 02, 03 | A Branch Name Already in Use |
| AC-SETUP-01, 02, 03 | Starting the Build |
| AC-SETUP-04 | What Each Repository Can Need; What the Person Can Change; Starting the Build |
| AC-MERGE-01, 02, 03 | Permissions to Merge |
| AC-PLAN-01 | Which Repositories, and When |
| AC-PLAN-02 | The Start Card; Starting the Build |
| AC-SAME-01 | The Start Card; Permissions to Merge |
| AC-CLI-01, 02 | Command Line |
| AC-GUIDE-01 | Command Line, for the terminal guide; What the Person Can Change, for the README's part on the final review; Verification |

## Open Questions

None.
