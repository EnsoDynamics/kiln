# Kiln Start and Uncommitted Files: Business Intent

**Owner:** the product owner · **Started:** 2026-12-05 · **Status:** Approved 2026-12-05
**Prototype:** `kiln-start-uncommitted-files-prototype.html` (mock data only), the five boards of the Claude Design canvas whose sources are in `design-canvas-sources/`: Documents found with other files changed, Documents found with this PRD's documents changed, the terminal for each, and the home screen. It shows what to build; its data is invented.

## Why This, Why Now (required)

Reported by the product owner on 2026-12-05. Start on one PRD (Kiln Accounts and Usage) was refused with "The checkout <path> has uncommitted changes in 3 files". All three files were another chat's refinement of a different PRD (Kiln Optional Implementation Steps), still in progress in the same checkout. Nothing in the PRD being started had changed.

Several chats share one checkout, so some other PRD's documents are part-way through an edit most of the time. A check that stops for any of them stops Start for reasons that have nothing to do with the PRD on screen, and the only ways past it are to commit or throw away someone else's half-finished work.

## How We Got Here

Read from the code on 2026-12-05.

**The check.** The start checks (`src/start-checks.ts`) run `git status` over the whole checkout and fail on any line: modified, staged, deleted or untracked, anywhere. Kiln v1's AC-START-02 owns it ("the checkout has no uncommitted changes"). The v1 technical design gives the reason: Kiln reads the PRD's documents from the files on disk and keeps the committed tree of the PRD's directory, and a clean checkout makes the two the same. That reason only ever concerned the PRD's directory.

**What a build actually starts from.** A new feature branch's worktree is cut from the base branch's tip on origin. Start already refuses, with its own message, when origin's base branch holds different PRD documents from the checkout's last commit. So uncommitted files outside the PRD's directory never reach the build, and unpushed commits are already handled.

**Where the check runs, and what each place shows.**

| Path | Shows the failure | Today |
|---|---|---|
| `kiln run` on a PRD not started (a build, a PRD whose requirements are unfinished, or source material) | The terminal: "Can't start <name>.", the line, "Nothing was started." Nothing opens. | Whole checkout |
| The home screen opening a line | Under that line, the same text | Whole checkout (it runs `kiln run`) |
| Documents found after a reset | A failed row among the checks; Start waits | Whole checkout, except that a selection adopting the checkout Kiln was run from stops only for the PRD's directory |
| The final review of a requirements run | "Can't start the build" with the line | The whole feature worktree, which is where the build then runs |
| A feature under way, and the read for phases added after delivery | Not checked; added phases only name this PRD's own uncommitted documents | Already narrow |

**Narrower rules that already exist.** A branch that already has a worktree stops only for uncommitted files in the PRD's directory and counts the rest on the page (`src/engine/start-from.ts`). Source material and a PRD whose requirements are unfinished each have their own line for changes under their own folder ("Commit the changes under <folder> on <branch>"), and today print the whole-checkout line as well, naming the same files twice. A requirements stage that ran part-way has its own line, which replaces the uncommitted-changes line for that PRD's directory.

**The requirements stages** run in the feature's own worktree, not in the checkout Kiln was started from, so they too never see the checkout's other files.

**A PRD that names several repositories.** Only the PRD's repository is checked. The named repositories' worktrees are cut from origin as well.

## Where This Is Headed

Not discussed.

## What It Should Do (required)

**Start stops for uncommitted changes in the PRD's own folder.** The build would otherwise use documents other than the ones on screen. This covers a modified, staged, deleted, renamed or untracked file there, a new phase document included. The line names the folder and the files and says to commit or discard them. For source material and for a PRD whose requirements are unfinished it is their own folder, with the line they have today, printed once instead of twice.

**Start stops for a requirements stage that ran part-way**, with the line it already has.

**Changes anywhere else in the checkout don't stop Start, and Kiln says nothing about them.** The worktree is cut from committed history, so the build never sees them. The owner, on a line that would have mentioned them: "Is the decision that we made on that that we don't even need to trouble the user about that at all? I would prefer that." "It just either wouldn't say anything if it's fine, even if there are some dirty files that we don't care about."

**No button to go ahead anyway.** When the changes are elsewhere the answer is always yes, so asking is noise. When they are in the PRD's folder, going ahead builds from documents the person isn't looking at.

**The passed row gets new words.** "Working tree is clean" is no longer what Kiln checked; the row says this PRD's documents are committed.

**Three places keep today's behavior.** Proposed by Claude and accepted by the owner ("all this looks good"):

- The final review of a requirements run still checks its whole worktree. The build carries on in that same worktree, so a stray uncommitted file there is in its way.
- A selected branch whose worktree is the checkout itself keeps its rule: only the PRD's folder stops Start, and the page counts the other uncommitted files, since the build runs among them.
- A document the PRD links to from outside its folder, with uncommitted edits, doesn't stop Start. Kiln already never stops for a linked document.

## How It Should Work and Feel

Kiln stops only for something that would change what gets built, and names the files and the fix. Anything else it leaves alone and doesn't mention.

## What Matters Most

Start is never refused for another PRD's in-progress documents, and is still refused when this PRD's own documents differ from what was committed.

## What It Is Not

Not a way to start from uncommitted documents. Kiln never commits, stashes or discards anyone's files to get past the check.

## Approach

Narrow the existing check to the PRD's own folder, the rule a branch with a worktree already follows.

## What Good Looks Like (required)

Not discussed. Claude's read, not confirmed: the reported case starts, with nothing said about the three files.

## Still Open

None.

## What the Prototype Settles (required)

Worked through with the owner: Documents found with other PRDs' files changed (Start available, nothing said, the reworded passed row); Documents found after a reset with this PRD's documents changed (the failed row and Start waiting); the same two cases in the terminal; and the refusal under a line on the home screen. The wording of the new line is the design.

Drawn only roughly, to show where the design sits: the rest of Documents found (its settings are left out), the home screen's other lines, and the terminal's surrounding lines. Nothing there is to be restyled to match.

## Placeholders in the Prototype

The repository, PRD and file names, the counts and the address are invented.

## What It Touches

Kiln's start checks, and the places that show them: the terminal, the home screen, Documents found and the final review of a requirements run. Claude's read, not confirmed: it changes something people already run on, since every Start goes through this check, but it only loosens a refusal and moves no data.

## People

The product owner, who approved the design on 2026-12-05: "I think we're on the same page, and all of this looks good."
