# Brief: Kiln home status and navigation

Source material for a PRD. Nothing here is a requirement until the PRD states it.

**Owner:** Kiln's product owner · **Started:** 2026-12-02 · **Status:** Approved 2026-12-02 ("I think this looks good now, so I guess we should continue to build it.")
**Prototype:** [kiln-home-status-and-navigation-prototype.html](kiln-home-status-and-navigation-prototype.html), one self-contained page on mock data: open it in a browser and click through. It shows what to build; its data and wording are placeholders. Its Claude Design sources are in `design-canvas-sources/`.

## Why This, Why Now (required)

Kiln now runs the requirements stages as well as the build, and its home screen (`kiln new`) lists everything it found in a folder of repositories. Using it for the first time, the owner could not tell where each piece of work stood:

> "It's not super clear what the status of everything is, like things that are not even started at all, that are brand new, versus: do we have at least a PRD? Have we done refinement of the PRD? Are we somewhere in the middle of the requirements phase?"

The list also held work that was finished long ago:

> "There's a bunch of stuff in it that is outdated at this point. Most of these things, I think, are PRDs that are already completed, but they're still showing up here for some reason."

## How We Got Here

The home screen shipped with Kiln Requirements Stages. Each line is a sentence ("Started by hand. Phase plan of 12, 11 built."), a state pill and one of two buttons, Open or Review and continue. Clicking either opens the run in a new browser tab; in the owner's browser a blank tab opened first, then a second tab with the run.

## Where This Is Headed

Not discussed.

## What It Should Do (required)

**Where each thing stands is visible on the line.** Every line shows the same five steps (Source, PRD, Design, Plan, Build) with the finished ones filled, the current one marked and part-filled, and one sentence naming the exact stage and what comes next.

**How the work was started does not show.**

> "I'm not sure to what extent it even matters. Was it started with Kiln or not? Was it started by hand and something we can resume with Kiln or whatever? Ideally, it shouldn't matter, and Kiln should just be able to pick up from wherever you left off, but it would be nice to know: where is it at?"

So "Started by hand" leaves the line, and work that has a PRD has one button, Open, where it had two names. Source material with no PRD yet keeps Review and start. (The owner asked "What's the difference between the open button and the review and continue button?")

**Which branches Kiln read is visible without explanation.** The top of the page says, in one quiet line, that Kiln reads every branch, on this machine and on origin, and when origin was last fetched. Each line names the branch its documents are on, marked "Not merged" or "On origin only" when that applies.

> "Is it looking in all potential branches, or is it only looking in that directory structure under the current branch that you're in? If so, shouldn't it probably say that branch? … I would want to understand it in a way that, when I look at the UI, I just literally, intuitively understand it from looking at the UI. I don't need your explanation."

**Kiln fetches origin itself, and only fetches.** The home screen fetches each repository's origin in the background when it opens, so the list is current without the person thinking about it. The line at the top says "Fetching origin" while that runs and "Origin fetched just now" after, which is how a person knows it happened. A small Fetch link beside it fetches again on a page that has been open a while. It is a link in that line and not a button of its own:

> "If we're going to have it fetch automatically as soon as you come into this, then should the button be so prominent up there? How would people know anyway that it's already been done? I guess it's valuable to have the button there for later if you need to fetch again."

Fetching never pulls, merges or changes a local branch. What it finds shows in the list: work that is only on origin is marked "On origin only", and source material the local shared branch lacks says to pull that branch.

**Finished work leaves the list by itself.** A run whose phases are all done and whose branch is merged is listed under Finished, folded shut at the bottom.

**Work Kiln can't know is abandoned can be set aside.** A line that is not running has a Set aside button. The line moves to a Set aside fold at the bottom, with Undo right away and Put back later. A line that is working or waiting for the person has no Set aside.

> "Should we have some sort of a dismiss button on it or whatever? Even then, if people click it by accident, if we are confident it's underway, it should probably be there. I'm not sure. I love dismiss, actually, but I don't know."

**What needs the person is its own group at the top**, ahead of work that is running or idle. The owner asked whether Working now should come first; it stays second, because a run waiting on the person is stalled until they act and a working run is not. A run whose folder is missing says so on its line, before it is opened.

**Opening a run stays in the same tab, and every run has a way back.** A run's page has an "All work" link, and the header shows how many runs need the person and how many are working. Runs keep working while the person is on another page.

> "Do we really want multiple of these windows open, or should there be a way … wherever you're at, navigate back to this main screen?"

The owner wondered whether one window could serve two builds at once ("I don't think you could just have one window implementing two different things"). Each run is its own Kiln process and the page is only a view of it, so one tab can move between runs while all of them work. After trying it, the owner's read: "It's still just one single terminal command to start kiln in general, but behind the scenes, anytime I open a new one, there's a new kiln process that launches. It's still just one web app."

Both ways of starting stay. A home screen belongs to the folder it was started in, and runs opened from it share one tab. A run started with `kiln run` in its own terminal gets its own tab, and appears in the home screen of the folder that holds it.

> "If you did a bunch of separate Kiln run statements, then it would just launch separate tabs. If you just launched one Kiln new, then you could run multiple from there and just navigate between them, so I guess both are fine."

**Runs that are working are their own group.** Under Needs you comes Working now, then Idle. The owner asked for more than a badge, with care:

> "If you have entire things that are working behind the scenes, instead of just this little working badge on it, should there be something more? … Don't just jam it in there. Consider if that should even be done at all."

A working line says what it is doing and for how long in the place where other lines carry a state badge ("Implementing phase 3 of 5", "42 min on this phase"), and its current step moves. The activity has to be where the eye lands: a first version kept the badge and put the activity in the small text under the title, and the owner did not see it ("I thought you said that you were going to put something a little bit more to show what it was doing. … I don't see that."). The moving mark is the same spinner Kiln's run pages show on a phase being implemented ("the same sort of circle or circular thing that we use elsewhere on the Implementing screens").

The home screen shows only what is needed to decide whether to open a run. Its output, its sessions and its cost stay on the run's own page. The owner: "just a little. Go ahead with your recommendation on that."

**The home screen can exit Kiln, and says first what that stops.** Exit Kiln is the same button in the header of every page. It opens one short page whose heading says how many runs stop, with those runs listed by name and what each is in the middle of, each marked with an X that is not a control ("I don't want people to think that they can click certain ones to exclude them"). The list has to stay readable with several runs working ("what if you have several running?"). Exiting stops only the runs this home screen started. With runs working it offers two exits: after each finishes its current step, or now. After the first, the home screen says Kiln is exiting and offers to keep it open.

A run started in its own terminal is not stopped. The exit page says so in one quiet line under the list, apart from it.

> "It should only stop the processes that this instance of Kiln directly started. … Maybe it should literally list out the ones that it will be stopping."

> "I can't tell within a glance, super quickly and easily, what it's stopping and what it's not."

> "If I exit, should there be an exit kiln button somewhere on here? It almost seems like it, and at that point, it's exiting potentially multiple Claude Code sessions that are running under it. We'd want to make the impact of that clear as well."

**The spending card on a run's pages goes away.** Added 2026-12-02, after the approval above, when the owner opened a run from the home screen. A run's pages show a card for each signed-in account ("Billing for the next run": the account, its plan, "Billing follows your Claude account settings"). Under them is a second card, "Spending for this execution", which lists every stage once for each agent that could run it, repeats the stages under each account, and ends in a Recheck spending button. With every stage on a subscription it asks for nothing.

> "It's got this huge wall of text about this spending for this execution. … I don't really even understand what the heck it is. Even 'recheck spending': what the heck does that mean? Why does it need to have any of this here at all?"

> "I don't really understand why it's necessary at all. Even reducing it to one line, doesn't this section that's directly above it address it?"

So the card and its button are removed. Two things only that card carries today move into the account cards. This part is Claude's addition, which the owner invited ("if you have a better idea") and has not confirmed:

- The warning and the tick for a route that bills separately from a subscription (an API or cloud account) appear in the card of the account that would be charged, and only when the run has such a route.
- Cursor CLI has no account card today and gets one like the others.

## How It Should Work and Feel

The screen is understood by looking at it, not by reading an explanation of it.

## What Matters Most

Not discussed.

## What It Is Not

The exit page does not list work that is only waiting for the person. The owner: "Why do I even need that? Why is that relevant to show here?"

## Approach

One list with a five-step track on every line, grouped by what the person does next (Needs you, Working now, Idle, Ready to start, Not ready yet), with Finished and Set aside folded at the bottom. The owner, after clicking through it: "it works reasonably well."

## What Good Looks Like (required)

> "When I look at the UI, I just literally, intuitively understand it from looking at the UI. I don't need your explanation."

That covers where each piece of work stands, which branches were read, what is working right now, and what exiting will stop.

## Still Open

None.

## Placeholders in the Prototype

- The folder, repositories, work items, dates and counts are invented.
- The run page (title, facts, one button, the stage list) is a stand-in for Kiln's existing run page. Only its "All work" link and the header summary are proposed.
- The five step names and which method stages each covers.
- On the "Kiln has exited" page, clicking the kiln name in the header stands in for running `kiln` again in the terminal. The real page has no such link.
- A repository whose origin can't be reached is not drawn. Claude's proposal, not discussed: say so quietly in the same line and list what is local.
- The prototype does not draw a run's billing cards. The spending card's removal is described in words only.
- "No change in 3 weeks": the threshold at which a line says this is not decided.
- The Bring in something new panel repeats today's wording, moved behind a button.

## What It Touches

Kiln's home screen, the header of every run page, and the billing cards on a run's pages. Claude's read, not confirmed: it changes a screen people already use. Listing and opening work changes no run; Exit Kiln from the home screen is new and stops the runs it started.

Set aside is remembered by Kiln on the person's machine, not written into the repository (Kiln writes nothing into a repository that the method's skills don't write).

The spending card is `view/src/components/BillingPanels.svelte`, shown on nine run screens. It was built to AC-ROUTE-05 and AC-SPEND-02 of [Kiln Cursor CLI and ordered fallbacks](../../docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md), which say what is shown before Start: which routes each stage requires, which are alternatives and which are skipped, and the warning before separate charges. Removing the card changes how those are shown, not the rules, and the PRD has to say where each still appears. That PRD's test audit was still running on 2026-12-02 and has tests on this card's wording.

Two faults found while preparing this, for engineering (code as of `develop` at 70de9603):

- A run with every phase done that Kiln never recorded as complete is listed as under way, and opening it shows "This run's folder is gone" (`src/home/scan.ts`, where a run counts as running when it has `startedAt` and no `completedAt`).
- Opening a line opens a blank tab first in a browser that hands back no window from `window.open` (`view/src/screens/Home.svelte`, the `about:blank` pre-open). The owner thinks it may happen only in cmux's built-in browser, and wants it fixed only in a way that can't break other browsers. Opening a run in the same tab removes the cause.

## People

Kiln's product owner.
