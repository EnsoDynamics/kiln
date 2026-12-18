# Kiln Run Settings and Early Merges: Business Intent

**Owner:** the product owner · **Started:** 2026-12-18 · **Status:** Approved 2026-12-18
**Prototype:** `kiln-run-settings-and-early-merges-prototype.html` (mock data only; open it with `#Start%20the%20build` for the second screen), exported from the Claude Design canvas https://claude.ai/artifact/NeASULMEjYbxWdxpeqkoFN, sources in `design-canvas-sources/`. It shows what to build; its data and wording are placeholders.

## Why This, Why Now (required)
Three problems in the run's Settings for this PRD card, seen on a live multi-repository run:

1. The Models link is easy to miss and oddly worded. The product owner: "It's such an important button because there's so much important functionality behind that, and you barely even notice it. It's worded a little bit weirdly too."
2. Too much text. Of "The same for every phase" and "In each repository": "See, I'm already bored. Is this really necessary, or is this something that should be under a tooltip or an expand/collapse, or maybe not even there at all?"
3. No way to allow early merges once a run is going. "I started this build coming out of the requirements phase, and I don't even remember seeing the option. It just seems like it should just be here, and I should be able to set or change that, just like any of these other settings, at any point throughout the process." Checked in the code: Allow early merges appears only on Documents found before Start; the requirements screen's Start the build never offers it, and after Start the setting is refused ("Development targets are fixed for this execution after Start") except for the per-repository grant at Needs you.

## How We Got Here
Early merges were made a before-Start choice (Kiln Development Deployments AC-PERMIT-01 to 05), with a grant at Needs you as the only later route. The requirements stages were added afterwards and their Start the build never picked the choice up.

## Where This Is Headed
Not discussed.

## What It Should Do (required)
- **Models:** an obvious "Change models" button under Using and Fallbacks, opening Model defaults as today. "A phase that has started keeps the model it started with" moves from the card's top into the Models block, where it belongs. Claude's read, not confirmed: the same button replaces the link on every screen that shows the Models card.
- **Less text:** "The same for every phase" goes; a "Fixed for this PRD" tag on a "Where Kiln works" group (workspace folder, feature branch, repositories, starting point) says the same thing. "In each repository" becomes a collapsed "What Kiln does in each repository" list of short ticked and crossed lines under the early-merge switch. Nothing it said is lost.
- **Early merges in the settings:** an "Allow early merges" switch, changeable at any point in the run like the other settings. Turning it on asks first, naming each repository and its base branch and that CI/CD may deploy as soon as a merge lands. Turning it off needs no confirmation. Either way the change holds from then on, in the product owner's words: "Whenever you flip it on or off, it's just that way going forward for any additional phases." A session already working carries on as it started, and merges already made stay merged. The setting covers every repository of the run at its base branch, as Allow early merges does before Start.
- **Start the build (requirements):** the same Allow early merges choice sits in How Kiln will deliver it, beside the button, as on Documents found.

## How It Should Work and Feel
Less to read. "I would like to see a quick mockup with Claude design for any UI change before we make it."

## What Matters Most
Not discussed.

## What It Is Not
"I'm also hoping that this is targeted and surgical enough that we can make the change within one coding session once we align on what we are changing."

## Approach
Not discussed.

## What Good Looks Like (required)
Claude's read, from the problems the product owner described; they gave no separate measure: the Models button is noticed at a glance, the card reads without a wall of text, and early merges can be allowed or stopped at any point in a run, a run started from the requirements stages included, without waiting for Needs you.

## Still Open
None.

## What the Prototype Settles (required)
Worked through and approved: the Models block, the early-merge switch with its confirmation and the collapsed list, the Where Kiln works group, and the Start the build choice. Drawn roughly to place the design: the header, the phase plan, Keep awake and Resume after a usage limit, and Each implementation phase runs, which keep Kiln's current design.

## Placeholders in the Prototype
The PRD, repositories, branches, models and phase names.

## What It Touches
Kiln's settings card, the shared Models card, the requirements Start the build panel, the settings route and the engine's early-merge authority (today refused after Start). Claude's read, not confirmed: it changes something people already run on, and it amends Kiln Development Deployments AC-PERMIT-01, 04 and 05 and where Kiln After Delivery AC-MERGE-08's statement sits. Delivery, in the product owner's words: "I would like to avoid writing up a whole PRD and everything... if you think that it's reasonable that it might fit into one session, I wonder if we were to just try that with implement from discovery." The brief lands on `develop`, and the build cuts a new feature branch in a worktree from `develop`.

## People
The product owner owns it.

## Approval
The product owner, 2026-12-18: "Okay, I think that looks good to me, so we could try to start wrapping this up."
