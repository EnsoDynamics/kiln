# Brief: Kiln home next step

Source material for a PRD. Nothing here is a requirement until the PRD states it.

**Owner:** Kiln's product owner · **Started:** 2026-12-07 · **Status:** Approved 2026-12-08 ("All right, I think it's good now, so we should bring this to the next step.")
**Prototype:** [kiln-home-next-step-prototype.html](kiln-home-next-step-prototype.html), one self-contained page on mock data: open it in a browser, hover the bars, click More, Set aside and Finished. It shows what to build; its data and wording are placeholders. Its Claude Design sources are in `design-canvas-sources/`.

## Why This, Why Now (required)

Reported by the owner on 2026-12-07, looking at the home screen ("What are we building?") just merged to `develop`. Two problems.

**Lines read wrongly.** Work that is finished shows under Idle as if it were part-way through its requirements.

**Lines that read correctly still don't say where the work is.** "These bars that we have for source, PRD, design, plan, and build are not super clear." Source: "I think that means the source material, but I'm not totally sure." Plan: "I'm not really sure about. I guess that's like, did it create the stakeholder review package and the phase split, but it's not really super clear." And of one line's sentence: "it's saying 'phase plan of 1 written,' which I don't really know what that means."

What the owner wants in its place: "I would kind of like to see, with these, what the next step is. With the Enso method, there's always a very specific next step: the next agentic coding session it would launch would run a particular skill to do a particular thing. That's what I would like to see. It doesn't necessarily have to be the exact skill name, although it could." And: "if I already did the PRD and the autonomous refinement of the PRD, and that's where I left it, then I know that the very next thing you would need to do is the technical design writing skill, right? I'd like it to be more explicit about, 'Hey, here is the exact next step,' and it's really not that way right now."

## How We Got Here

The home screen came from Kiln Home Status and Navigation. Each line carries five steps (Source, PRD, Design, Plan, Build), the current one drawn part-filled at one fixed share, and a sentence under the path naming the stage reached and "Kiln continues from there."

Read from the code and the repository on 2026-12-07 (`src/home/scan.ts`, `src/home/place.ts`, `src/requirements/branches.ts`). The four lines the owner named, as they stood that day:

| Line | The screen said | What was true | Why |
|---|---|---|---|
| Kiln Optional Implementation Steps | Plan half-filled, "Phase plan of 1 written" | Read correctly. Requirements were complete, with a plan of one phase; nothing was built. (It has since been built and merged, pull request #36.) | The Plan step is done only once a build starts or a Kiln record closes the requirements, so a finished hand-written plan stays "current". "Phase plan of 1" means a plan of one phase. |
| Kiln Phase Progress Steps | "PRD written, no technical design yet" | Built whole and on `develop` (commit `f6789156`, 2026-12-06). | The PRD has no `**Closed:**` line under its title. The session that built it should have written one. Kiln reads only that line for a PRD with no phase document. |
| Kiln Start Uncommitted Files | "Technical design written, no phase plan" | Built whole and merged to `develop` (`1987b318`, merge `361d5412`, 2026-12-06). | Same: no `**Closed:**` line on the PRD. |
| Kiln Continue Added Phases | "11 of 12 phases built. Next: phase 9." | All 11 planned phases are closed. Phase 9 was cancelled by the owner on 2026-10-31; its document says so under a `**Cancelled:**` line. | Kiln's plan reader knows `**Closed:**` only, so a cancelled phase counts as open. The method has no cancelled-phase rule either. |

Kiln also does not read the commits the method uses for the stages that leave no file (a finished PRD refinement, the design review, a finished design refinement), so for requirements written by hand it cannot yet name the exact next step: a refined PRD and a drafted one read the same.

The design went through six rounds on a Claude Design canvas on 2026-12-07 and 2026-12-08. The owner's reactions along the way are quoted in the sections below where they explain a choice.

## Where This Is Headed

Not discussed.

## What It Should Do (required)

**Every line leads with the skill its next session would run.** "Again, what would the next step be if you were running this manually? I think maybe it should just say, 'What is the AI skill that it would call next?'" So each line says **Next session runs**, then the skill's name (`technical-design-overview`, `implement-from-requirements`), then the step in plain words beside it, quieter ("Phase 4a: Printing from the handheld (5 of 7)"). A line Kiln is working on says **Running now** and the skill it is running, then the skill that follows. A step that is not a skill, such as a merge, is written in plain words with no skill name.

**A track on every line shows where the work stands.** The stages, with full names: Source material ("when it says 'source,' what does it mean: source code, and if so, what?"), PRD, Technical design, Review & plan, Build, Audits, Merge. Each stage's bar is cut into its steps: PRD is write and refine; Technical design is write, review, overview and refine; Review & plan is the stakeholder review and the phase plan; Build is one bar per phase of the plan, with "4 of 7 phases" beside its name while it is the current stage; Audits is the delivery audit and the test audit. The overview step is `technical-design-overview`, which the owner says is not released in the method yet and will be shortly.

**Hovering a bar says what it is.** The tip names the step, the skill it runs, and whether it is done, next or to come. The steps are never left as a bare count ("you've got 3 of 4 steps. What are the 4 steps?"), and they are not written out under the track either, which the owner found uneven: "we don't really have that elsewhere. I don't know if maybe instead we could have a tooltip when you hover over the bar to tell you what that exact bar is for." The tip also opens when a bar takes keyboard focus.

**Done, next and to come never look alike.** A done step is filled, the next step is a hollow outline in Kiln's red (green on a line Kiln is working), a step to come is faint. The first version filled the next step in red and it read as done: "the first part of the bar is filled out in red for some reason. I'm not really sure what that's supposed to indicate." The current stage's name is bold.

**A stage's width says how long it takes.** The owner reads the track as time: "it's just not kind of drawn to scale if we're trying to say about how long these phases take, which is how I tend to read it." Of an earlier version: "source material is a bigger bar than the PRD", "the PRD is these two little tiny dashes. Really, the PRD step is pretty substantial. It almost takes as long as the technical design phase", Review & plan "doesn't take nearly as long as the PRD or the technical design refinement. Yet it looks like it's pretty long", and "the audits are very small." As drawn and approved: PRD 4, Technical design 5, Review & plan 2.4, Build 8, Audits 3. Build is the same width whatever the number of phases, so the tracks line up from one line to the next.

**Source material and Merge are marks, not bars.** Every line on this screen already has its source material, so a small done mark with its name sits in front of the track. A Merge mark closes the track: a line whose phases and audits are done has Merge next, and a line Kiln is merging shows Merge as what is running. Both were Claude's additions, accepted with the design.

**Finished work reads as finished, and links to its pull request.** A PRD built whole, and a plan whose only open phase was cancelled, sit under Finished. Each Finished line shows its title, its summary, how it was built ("2 phases", "Built whole, not split into phases"), when it was merged, and a link to the pull request that merged it: "I'd like to at least have a link to the pull request if it's really finished. It seems like that should be there." Where the work reached the shared branch without a pull request, the line says so and links the merge or the commit instead. A Finished line has no track.

## How It Should Work and Feel

**A line reads top to bottom in the order a person asks about it:** what it is, then what runs next, then where it stands. The one-sentence summary sits directly under the title ("We have the name of the PRD, but then the one sentence about it, about the description, is several lines below it for some weird reason"), and its More link sits where the sentence is cut ("shouldn't the 'more' be directly where you cut it off instead of a line or two below it?").

**Branch, documents folder and last-changed time open with More.** The owner was unsure what they were doing on the line: "We have a path to it, and then develop, or whatever branch. When the documents change, I don't know. I just feel like we need to rethink the layout of where we're putting all this, really, everything." Each has a label (Branch, Documents, Last changed), and a branch that isn't merged says "Not merged" beside its name. Accepted with the design.

**A working line shows what it is doing the way the run's own screen does:** a spinner, the words for the step ("Refining the design", "Merging"), and how long it has been on it. A badge reading "Working 1h 12m" didn't say what was running: "I think that means it's implementing. Shouldn't it be more similar to the badge on the next screen that has the spinner or whatever, which shows that it's implementing?"

**A line that needs the person stands out from the rest of the list.** "If it needs you, I think the 'needs you' though should be more noticeable." Drawn as a tinted, outlined panel with a filled Needs you label, its action in larger bold words ("Merge feature/… into develop. All 9 phases are built and both audits are done."), the filled Ready to merge badge and a solid Open button.

**The track needs no key and no check marks.** "I don't really love having this key at the top, the legend for 'done,' 'next,' and 'to come.' I feel like it should be kind of self-explanatory." "I'm not sure that we need to have the little checkboxes next to each thing, like source material, PRD, technical design, etc. If it's done, you should be able to tell that from the bar below it."

**An idle line carries no state badge.** The Idle heading already says it; today's "Not running" pill is gone. Accepted with the design.

**What stays from today's screen:** the line above the heading (repository, shared branch, "Every branch, on this machine and on origin", when origin was fetched, and Fetch: "I think we would want to keep that as well"); the paragraph under the heading; Set aside on the line beside Open ("We need the set aside button"); the Needs you group and its Ready to merge badge ("If there is something that's ready to merge or something like that, I would still want to see that"); the groups and their order; the Finished and Set aside groups at the end.

## What Matters Most

Not discussed. Claude's read, not confirmed: the next step named on every line comes first, since it is what the owner asked for in every round; the wrongly read lines are bugs to fix whatever else ships.

## What It Is Not

Not discussed.

## Approach

Rework the existing home line rather than add a screen: the same groups, buttons and Open flow, with the sentence replaced by the next step and the five bars by the track. Chosen by the owner on 2026-12-08 over a board with one column per stage: "Okay, I guess we'll go with board A then."

## What Good Looks Like (required)

Not asked. Claude's read, not confirmed: the owner can look at any line and say what session would run next without opening it, and nothing finished appears under Idle.

## Still Open

### O1. How is a cancelled phase recorded?
- **Why it matters:** Kiln Continue Added Phases reads as unfinished until Kiln and the method agree on it.
- **Proposed default:** a `**Cancelled:**` line under a phase's title counts the phase out of the plan, in the method and in Kiln; proposed to the method on its own, since a person running the method by hand hits the same question.

### O2. Are the stage widths the real proportions?
- **Why it matters:** the widths are Claude's estimate of the usual time, approved as drawn but never checked against real runs.
- **Proposed default:** as drawn (PRD 4, Technical design 5, Review & plan 2.4, Build 8, Audits 3).

### O3. Where does a Finished line's pull request come from?
- **Why it matters:** Kiln's merges through GitHub leave "Merge pull request #36 from …" on the shared branch, which names the pull request without asking GitHub; work merged locally or committed straight to the shared branch has none.
- **Proposed default:** read the number from the merge commit and build the link from origin's address; with no pull request, say so and link the merge or the commit, as drawn.

## What the Prototype Settles (required)

The line's layout, the next-step wording, the track and its tips, the working and Needs you treatments, and the Finished line, approved by the owner on 2026-12-08. The pull request link on Finished lines was asked for just after the approval and drawn to that request; the owner has not yet reacted to it. Drawn only roughly, to show where the design sits: the top bar, the repository line, the heading and the group headings, all as they are today. Open, Fetch, Exit Kiln and Bring in something new are drawn but do nothing; their flows do not change.

## Placeholders in the Prototype

Kiln Cursor CLI and Ordered Fallbacks is drawn as the owner's screen showed it on 2026-12-08. The Finished lines are real, with their real pull requests, merge and commit; the date shown for Kiln Continue Added Phases is the day its phase 9 was cancelled, not a checked merge date, and its link is left off. Customer Notes Sync, Supplier price updates, Return Labels, Order Export Rules, Warehouse Pick Lists and Gift Card Balance Check are invented, as are their phases, times and branches. The state shown for Kiln delivery check recovery is invented. The words for each step ("Refine the PRD", "Write the design overview") are a first wording.

## What It Touches

The home screen's scan and its line (`src/home/`, `view/src/screens/Home.svelte`), the phase plan reader, and two PRDs that need their `**Closed:**` line. Naming the exact next step for requirements written by hand needs Kiln to read the method's stage commits, which it does not today. Claude's read, not confirmed: this changes a screen people already use, but it reads and displays only, so nothing a run does depends on it; and everything it reads is something the method's skills already write, apart from the cancelled-phase line in O1.

## People

Kiln's product owner.
