# Kiln Auto Merge When Done: Business Intent

**Owner:** the product owner · **Started:** 2026-12-19 · **Status:** Approved 2026-12-19
**Prototype:** `kiln-merge-when-done-prototype.html` (mock data only). It opens on the run's settings; add `#Start%20the%20build`, `#Merging`, `#Merged`, `#Held` (critical finding, auto merge on) or `#Critical,%20auto%20merge%20off` for the other screens. Its Claude Design sources are in `design-canvas-sources/`. It shows what to build; its data and wording are placeholders.

## Why This, Why Now (required)
When a build finishes, Kiln always stops at PR ready and waits for a press: "when anything is done right now, it always stops on the screen to get you to see the PR, and then you'd have to click 'Merge with Claude Code' yourself." The product owner wants to be able to have Kiln merge on its own at the end of a build.

## How We Got Here
Today the finished page offers Merge with {agent} (Kiln After Delivery), which starts a merge session in the PRD's worktree: it brings the base branch in, resolves conflicts, pushes, runs the tests while the required checks run, and merges. Nothing starts it but the press.

Checked in the code: the button's label isn't hard-coded. It names the agent the Merge row of Model defaults routes to, fallbacks included (`forecastAgent` of the merge key), so it already reads Merge with Codex when the merge would run there. The screenshot said Claude Code because that is the Merge row's first choice.

## Where This Is Headed
A possible later step, not scope for this build: when a build ends with a critical finding, the finished page could offer a session that fixes it, the way Merge with {agent} offers a merge. The product owner raised it ("wouldn't the natural next step here be ... launch a Claude Code session to resolve the critical finding?") and agreed to leave it for later because it applies whether or not auto merge is on, is too large for this one session, and not every critical finding is a code fix: "Okay, fine. We'll leave it as is."

## What It Should Do (required)
- **An "Auto merge when done" setting**, off by default. "Right when you start the build, you can select that you want it to be automatically merged to the target branch at the end." It sits with Allow early merges in How Kiln will deliver it on Start the build (requirements) and on Documents found, and in the run's Settings for this PRD card. "Like all the other settings, you don't have to set it just when you start the build. It should be something that you can change at any point before the whole build is done." Named "Auto merge when done" “just to distinguish this from the option right above it for ‘Allow early merges.’” Its help line says what happens either way (off: Kiln stops at PR ready for your review); "I like the intermediate message." Claude's read, not confirmed: it can be changed until the build reaches the merge (the pull request is open); after that the finished page's Merge with {agent} button is the way to merge.
- **When it's on and the build finishes,** Kiln starts the same merge session the Merge with {agent} button starts, without waiting for a press, on the Merge row of Model defaults with its fallbacks: "if it's doing it automatically, it would just need to follow that." Everything after that is as today: the page shows Merging and the session, the merge waits for required checks, a session that stops before merging shows Needs you with its last message, and a confirmed merge is followed by the check for new phases.
- **Turning it on during a run asks first** (merging into the base branch may start its CI/CD), as Allow early merges does; turning it off doesn't. The product owner: "it should still ask them to confirm." On Start the build and Documents found it is a plain checkbox, as Allow early merges is there.
- **A critical finding at the end holds the auto merge.** When For you has a critical finding at delivery (an audit's "Critical finding", which lets Kiln open the PR but lists the problem first), Kiln does not merge on its own: the page stays at PR ready for review with For you at the top, as today, and the pull request card says why it wasn't merged automatically, above the usual Merge with {agent} button. The product owner: "Even if you had the auto merge checked off, it should probably not do it." Waived checks, test gaps and other notes don't hold it; of waived completion checks: "That sounds to me like overengineering, and I don't care. I would probably just click merge anyway." With Auto merge when done off, the same page shows without that line.
- **When it's on, the setting shows the merge model** (agent, model, effort and the fallback), and the "What Kiln does in this repository" list says Kiln merges the pull request as soon as it opens, instead of only when you press the button. Claude's read, not confirmed: that line also says a critical finding holds it.
- **The finished page once merged** is today's Merged page: the Merged pill, the pull request card with "Merged into develop at … · merge …", Open on GitHub, the merge session's summary, the command to bring the local base branch up to date, and that nothing is left. One line is added saying Kiln merged it when the build finished because Auto merge when done was on, and on which model. "It should still have a link to the PR for you to review, but it should say that it's already merged." The product owner had wondered whether it should look any different ("Maybe not"), and approved the design with no new screen.
- **A multi-repository run** merges every pull request in the order the button would. Claude's read, not confirmed.

## How It Should Work and Feel
"There is a small UI component to it that I would like to see on a Claude design board."

## What Matters Most
Not discussed.

## What It Is Not
"I'm hoping that this can be something that is just small enough that we could do it in one session."

## Approach
Reuse the existing merge session and its model route; the setting only decides whether Kiln presses the button itself at the end.

## What Good Looks Like (required)
Claude's read, not confirmed: with Auto merge when done on, a build runs from Start to merged into the base branch with no press at the end, and the finished page says plainly that it was merged and links the pull request.

## Still Open
None.

## What the Prototype Settles (required)
Worked through and approved: the Auto merge when done switch in Settings for this PRD with its help lines, confirmation and merge model line; the same choice on Start the build; the Merged page's added line; the Merging state's line; and the critical-finding page with and without the held note (For you at the top, the note in the pull request card). Drawn roughly to place the design: the header, the phase plan, Models, Keep awake, Allow early merges, Where Kiln works and the For you card's styling, which keep Kiln's current design. Documents found isn't drawn; it takes the same checkbox as Start the build.

## Placeholders in the Prototype
The PRD, repository, branches, pull request, times, commit counts, merge summary, models, the For you items and the critical finding's wording.

## What It Touches
Kiln's run settings (Start the build, Documents found, Settings for this PRD), the settings route, the engine's end-of-build step that today stops at PR ready, the finished page's merged card, and the authority statement's "What Kiln does" lines. Claude's read, not confirmed: it changes something people already run on (merging into a base branch that may deploy), behind a switch that is off by default. It amends Kiln After Delivery (merging only on the press) and Kiln Deliver When Audit Loops Run Out's statement that "Kiln never merges its own pull request, so the person still records the change or does the action before the work lands", which the critical-finding hold keeps true for critical findings. Delivery, in the product owner's words: "Is this something that we can do in one session with implement from discovery? ... any work that we do on this would have to be done in a temporary work tree cut off of the develop branch." The brief lands on `develop`; the build cuts a feature branch in a worktree from `develop`.

## People
The product owner owns it.

## Approval
The product owner, 2026-12-19: "Okay, now I think this is good," then, after the critical-finding screens, "We'll leave it as is, as you suggest. Let's wrap this up then."
