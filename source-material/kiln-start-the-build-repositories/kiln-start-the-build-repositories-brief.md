# Brief: Kiln repositories at Start the build

Source material for a PRD. Nothing here is a requirement until the PRD states it.

**Owner:** Kiln's product owner · **Started:** 2026-12-22 · **Status:** Approved 2026-12-22. The owner, given the prototype and a summary of it: "Okay, I think we should do it." It is built right after Kiln Follow Your Run (UI).
**Prototype:** [kiln-start-the-build-repositories-prototype.html](kiln-start-the-build-repositories-prototype.html) (mock data only). It opens on the final review; the other screens have their own addresses (Placeholders in the Prototype). It is made from the final review in `../kiln-follow-your-run-ui/`, which leaves a PRD across several repositories undrawn.

## Why This, Why Now (required)

A run that starts from finished documents shows every repository the phase plan names, asks about any it can't find, and lets the person choose the branch each one starts from. A run that starts from source material never does. When it begins, the plan isn't written, so Kiln knows only the PRD's own repository. By the final review the plan is written and names the rest, but the page says nothing about them.

The owner, after such a run: "By the time I clicked 'Start the build,' I don't think it even gave me that option." And: "Ideally, shouldn't it be smart enough that, if you start from the requirements process, it gives you those same options?"

On who it is for: "Kiln is an open-source app for other people to use, so I want everyone to have a good experience with it. Not everyone is necessarily all that advanced or great with branching, and people might be in some weird scenario. I just want to make sure that Kiln is prepared to properly honor whatever situation it finds itself in."

## How We Got Here

What Kiln does today on a run that began from source material, read from the code on `develop` on 2026-12-22:

1. Start the build checks the documents, the models and the accounts. It doesn't look at the other repositories the plan names.
2. Kiln adds each one just before the first phase that names it, always from `develop` on its origin, or from origin's default branch when it has no `develop`. No setting changes that.
3. If Kiln can't find a repository, can't reach its origin, or finds the feature branch's name already used there, the build stops at that phase. That can be hours in, with nobody watching.

The defaults suit many people: on the run that raised this, Kiln added six repositories from `develop` without trouble. The preflight used to report such repositories as missing; that was fixed on 2026-12-22 and is not part of this.

## What It Should Do (required)

**The final review offers what an ordinary Start offers.** It lists every repository the phase plan names, with where its checkout is, the first phase that names it, and the branch it starts from and merges back into. Kiln fills in the branch as it does today, and the person can choose another. The PRD's own repository is listed too, with its base already set.

**Someone who doesn't care does nothing.** When Kiln finds every repository and nothing is in the way, the start card gains one line, such as "3 from develop, 1 from main", and Start the build works as it does now. A PRD in one repository sees no change at all.

**Problems show before the build, not in the middle of it.** While Kiln can't find a repository, has found more than one checkout of it, can't reach its origin, or finds the feature branch's name taken there, Start the build waits. The start card says what is needed in one sentence and links to it, and the repository's row asks the question or gives the way out. Each uses the words and the answers an ordinary Start already has, where it has them.

**A branch name already in use is explained, never overwritten.** The row says which repository has it, how many commits it holds that the base lacks and when the last one was, gives the command that renames it, and offers Check again. Kiln doesn't rename, reuse or delete it.

**The choice holds.** The base branch chosen is the one the feature branch is cut from, the one the pull request opens into, and the one the preflight and every session are told.

**The list follows the plan.** Feedback at the final review can change which repositories the plan names. The list is read again when the review comes back, and keeps the choices already made for repositories still in it. When feedback was sent with "Go on to the build" and a repository then needs an answer, Kiln stops at the final review and asks instead of starting.

**A bot can do the same from the command line,** as it can with the rest of the final review.

## How It Should Work and Feel

The same list, in the same place, as when a run starts from finished documents, so a person learns it once. Claude's read, from the owner's words on the redesign: "I have the same options that are in the same places".

## What Matters Most

Claude's read, not confirmed: finding a problem before a long build starts matters more than choosing another base branch, because it reaches people who would never think to change one.

## When It Is Built

After Kiln Follow Your Run (UI), which redraws the final review, so the page isn't built twice. The owner: "we can queue this one up right after it." Compare the prototype with the page as built before writing the PRD.

## What It Is Not

- A different feature branch name in each repository. One name is used everywhere, as today.
- Changing a base branch once the build has started.
- Repositories a session asks for during the build, or a phase an audit adds later. Those are added as they are today.

## Approach

Claude's read, not confirmed: at Start the build, set up every repository the plan names in one go, as an ordinary Start does, instead of adding each one before its phase. Kiln would then have one way of starting a build. The preflight would see every worktree, and a branch name could no longer be taken between the review and the phase that needs it. Adding a repository before a phase stays for plans that gain one after the build starts.

## What Good Looks Like (required)

Claude's read, not confirmed: a person who started from source material and never thinks about branches presses Start the build and the build never stops over a repository Kiln could have asked about beforehand. A person who works from a branch other than `develop` chooses it there, and every pull request opens into it.

## Still Open

### O1. Does a problem in a later phase's repository hold the whole build?
- **Why it matters:** phases before it could run meanwhile.
- **Proposed default:** yes, as an ordinary Start does. The person is at the page then, and may not be when that phase comes up.

## What the Prototype Settles (required)

Approved as a whole, without a comment of the owner's on any one part: the repository list at the end of the Settings tab, the line on the start card, and the two stops drawn: a repository Kiln can't find, and a branch name already in use. The proposed default in O1 hasn't been raised with the owner. Two checkouts of one repository and an origin Kiln can't reach aren't drawn; the first keeps today's question.

## Placeholders in the Prototype

| Screen | Address |
|---|---|
| Final review, nothing to answer (opens here) | `#final-review` |
| The repositories, in the Settings tab | `#repositories` |
| One repository not found: the review | `#one-not-found` |
| One repository not found: its row | `#one-not-found-settings` |
| The branch name is taken in one repository | `#branch-name-taken` |

Every repository, folder, branch, commit count, date, time and usage figure is invented. Start the build ends on a card that stands in for the run page. Everything else on the page is from the redesign's prototype, unchanged.

## What It Touches

- The final review's start checks (`src/engine/engine.ts`, `startRequirementsBuild` and `readFinalStartChecks`), which don't resolve the plan's repositories today.
- Adding a repository (`addNamedRepositories` and `addOne` in the same file), which ignores a chosen base.
- Setting repositories up at Start, which this would use at the final review too.
- The final review page, `kiln start-build`, `kiln settings` and `kiln status`.
- The preflight's prompt, which says a repository not set up yet starts from `develop` or the default branch.

## People

Kiln's product owner.
