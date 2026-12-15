# Kiln Parallel Phases: Business Intent

Source material for a PRD. Nothing here is a requirement until the PRD states it.

**Owner:** the product owner · **Started:** 2026-12-14 · **Status:** Design approved 2026-12-15 ("I think the mockup looks good at this point"). Not yet a PRD, and not approval to build.
**Prototype:** `kiln-parallel-phases-prototype.html` in this folder: one file, mock data only, opens by double-clicking. It shows what to build; its data is invented. It opens on the settings for a PRD; choose "In parallel", then "Start" goes to the run's page. Add `#merging-back`, `#runs-alone` or `#audit-added` to its address for three more states of the run's page, and `#none-together` for the settings of a plan where no phase can run beside another. Its Claude Design sources are in `design-canvas-sources/`.

## Why This, Why Now (required)

A PRD takes too long to build one phase at a time. "Most of these PRDs right now are taking in the neighborhood of 40 hours of consecutive time to implement, which is kind of long. I've had some go 55 hours or more." Running some phases at the same time would shorten that: "even if it's only 25% of the phases that can go in parallel. That's still a meaningful improvement."

## How We Got Here

Kiln runs one phase at a time. The Enso Method's phase documents have always listed each phase's dependencies, but nobody relied on them: "I believe this functionality is already in the Enso method, but I haven't really been using it or relying on it." The method was checked and tightened first, as a gate: "We would want to make sure that we can actually rely on the dependencies and that we don't make a big mess of trying to do things in parallel that really can't be done in parallel." That work is done and published: the method now says exactly when one phase depends on another, when two may be built at once, and how the second one merges back.

## Where This Is Headed

Everything runs on one computer for now: "We're not going to get so advanced as to let you launch them on different cloud hosts or anything like that, which is part of the reason why we would need to put a limit on how many can be done in parallel."

## What It Should Do (required)

**A choice of how phases run, in the settings for a PRD.** One at a time, which stays the default, or in parallel. "I would prefer that that be more explicit instead of saying a max of one in parallel: that we literally have this mode about whether it works sequentially or it works in parallel." With parallel chosen, the person picks two or three at once: "I would like to limit it to no more than three, at least off the bat." On the control: "it'd be like a slider or something like that, but you would be able to select two running in parallel or three running in parallel."

**That is all the setup there is.** "I don't want to make the setup any more complicated for people. I really only want them to be able to select sequential or parallel, select a max parallelization, and that be it. I don't want people to have to think through all of this stuff about what work trees to use." Each phase running beside another needs its own worktree and branch ("it would probably have to cut a work tree for each one, right? Even though it sounds like we're trying to make sure that it's not going to modify any of the same files, we're not going to be able to know that ironclad anyway"), and Kiln handles that: "Maybe it can just automatically do name variants with prefixes or postfixes or whatever on the work tree that you had already configured." "I would highly prefer that we just handle that complexity for them." Claude's read, not confirmed: Kiln also removes each one when its phase has merged back.

**Choosing parallel shows what it buys and what it costs.** "If you select in parallel, it should probably at least give you some kind of summary as to how many phases like that it already has in the phase plan are even candidates for this, with some estimate as well of additional token usage. This is saving you time, but it's definitely not saving you tokens because there's going to be some rework with the merges." The estimate is rough on purpose: "I know it's not going to be an accurate thing, but it might be at least worth giving some sort of estimate just so that we can put something in front of the user to let them know this." Claude's read, not confirmed: the summary also says how much shorter the planned phases get, counts only planned phases because the phases an audit adds are not known yet, and says so plainly when no planned phase can run beside another.

**While one phase runs, Kiln starts another when it can.** "Up to the max that you configure (whether that's 2 or 3), while it's running one, it would look to see if it is able to run a second one in parallel. If so, it just starts that. Now, when the first one finishes, that too would have to realize that the other one was still running and be smart enough to know: can it go on to the next phase." Claude's read, not confirmed: a phase can start when every phase it depends on is done, which is the Enso Method's rule for running two phases at once.

**Each parallel phase merges its work back when it finishes.** Claude's read, not confirmed: they take turns, and the one that finishes second brings in the first one's changes, re-runs the tests, then merges. Some overlap is allowed, as far as the method's dependency rule goes: two phases that each add their own part to the same file can run together, and a phase that reworks what another changes waits for it. The owner's thought behind that: "if there is some overlap, if it is small, we could allow it to go in parallel anyway, and then it just merges back in. I know there's some overhead with that, but it might still be a net win." He set anything further aside for now: "We could just pocket that as a crazy idea for now."

**Some phases run with nothing beside them:** a phase marked as needing a person, and a phase that merges to the shared branch when it finishes. "Any phase that is marked where it's likely going to need you... I guess that makes sense. Or if it knows in advance, it's going to do an early merge. I guess that makes sense as well." Claude's read, not confirmed: when such a phase is next, Kiln starts nothing new, lets the phases already running finish, then runs it.

**A phase that turns out too big still splits mid-build.** "I want to make sure we've addressed the situation where even when you phase split, if during implementation it realizes it's still too big and has to sub-split again." One at a time, Kiln already handles this: the session builds the first part, and the remaining parts join the plan in that phase's place. Claude's read, not confirmed: in parallel it works the same way. Kiln reads the plan again each time a phase merges back, starts the new parts like any phase, by their own dependency lists, and holds anything that waited for the split phase until every part of it is done.

**Audits run alone, and the phases they add run in parallel.** "The auditing is a decent chunk of the time as well. If the audits can be parallelized, that would be better." "The audit itself probably needs to happen in kind of a sequence. Let's say, for delivery audit, once it's done, it can cut 1 or more phases. Let's say that it cut 2 phases. It might as well do those 2 in parallel if they are able to be done in parallel, and then it has to go back to a delivery audit again. Probably it shouldn't even begin that delivery audit until everything that was running in parallel has completed." The same for the test audit: "If there are multiple test-fixing phases, if they're able to run in parallel, it would probably be good and save time." Whether the test audit's fixing batches can run this way is still open (O2).

**The fallback threshold comes down while several phases run.** "We default it to 95%, but if I'm running multiple in parallel, the more I'm running in parallel, it almost seems like you have to pull that down a little bit. Now, I don't want to get too crazy with that, but I feel like we'd have to do at least something. I don't know if it's just you literally selecting another level, or if it just takes the threshold you already have and intelligently pulls it down based on the number that you have in parallel."

**The run's page shows every running phase.** Claude's read, not confirmed: one card for each running phase, each with its own steps and its own link to the live session; in the phase plan, each waiting phase says what it waits for; the Accounts card shows the threshold in force.

## How It Should Work and Feel

What choosing parallel buys and costs is seen at a glance, not read. On the first version, which gave it as lines of text: "It's there, but I almost missed it. Can you really give some UI/UX thought to how we present this so it doesn't just all read like a paragraph? All these things: how many phases, the time, the tokens. The work tree part is less important. That's almost just an FYI and maybe should be the bottom one."

Nothing about running in parallel should make a run stop and ask. On the method's rules for merging back: "the method shoudl be able to autonomosuly continue, any stop to ask the user somthing is something that should be prevented if at all possible!"

## What Matters Most

That parallel phases can be trusted. "If we can't be, then the whole rest of the feature shouldn't even happen."

Parallel stays a choice, not the expected way to run: "I do not want to over-optimize for parallelization because I don't know how many times we will actually choose parallelization, given the additional cost of it, plus the cost of doing the merge (which is a time cost, which is yet to be proven)."

## What It Is Not

Not more than three at once, and not across several computers, in this version.

## Approach

Claude's read, not confirmed: Kiln reads the dependency lists the method's phase documents already carry and starts any phase whose dependencies are done while fewer than the chosen number are running. The method defines which phases may run together, so the same plan works by hand without Kiln, and Kiln adds nothing to the repository the method does not already write. The owner's principle behind that: "Kiln is a separate and optional thing. Even if Kiln didn't exist, the changes to the method that we make should still make sense."

Phases built at once can make choices that clash without either stating them. The owner expects the method's requirements work to cover most of that: "that should be pretty well mitigated by the Enso method, I would think (because we've already done an outrageous amount of refinement up front to think through all those choices, so they should all be more or less stated)."

## What Good Looks Like (required)

Not stated as a measure yet. Claude's read, not confirmed: a PRD's build takes noticeably fewer hours, with a quarter of its phases running beside another as the owner's stated floor.

## Still Open

### O1. How the fallback threshold comes down
- **Why it matters:** two or three sessions on one account use its limit faster, and a phase is only moved to a fallback when it starts.
- **Proposed default:** Kiln lowers each account's threshold by 5 points for every extra phase running on it, with no new setting. The prototype draws this version. The other version, a second percentage the person sets for each agent, is in the canvas sources behind a switcher and is not in the prototype file.

### O2. Test-fixing batches in parallel
- **Why it matters:** the method's test audit plans its fixing as batches that run strictly in order, each handing on to the next through one file.
- **Proposed default:** leave them one at a time in this version; phases the test audit adds for a delivery gap still run in parallel.

### O3. Phases colliding outside git
- **Why it matters:** worktrees keep two phases' files apart, but on one computer they can still share a dev server port, a local database or test records, so one phase's tests can fail or pass because of the other.
- **Proposed default:** rely on the method's rule that each session uses its own port, database name and tagged test records; Kiln adds nothing of its own in this version.

## What the Prototype Settles (required)

The owner reviewed the board on 2026-12-15, after the estimate was reworked at his request: "ok the mockup looks great." Worked through and reacted to: the settings for a PRD with parallel chosen, above all the estimate (the three figures, the diagram of which phases run together, the worktree note last). Drawn to show where the design sits, and not walked through with him one by one: the run's page with several phases running, the Accounts card, and the four states reached from the address (merging back, a phase that runs alone, phases an audit added, a plan where none can run together). A phase splitting mid-build is not drawn.

## Placeholders in the Prototype

The 5 points per extra phase; the token estimates (5 to 10% more at two, 10 to 15% at three) and the time figure beside them, which treats every phase as the same length; every percentage, time, phase name and model; the plan in the diagram of which phases run together; the wording of every label.

## What It Touches

Kiln's run engine, its settings for a PRD, the run's page and the Accounts card. Claude's read, not confirmed: it changes something people already run on, because the engine today assumes one running session.

## People

The product owner.
