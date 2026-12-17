# Kiln Antigravity CLI: Business Intent

Source material for a PRD. Nothing here is a requirement until the PRD states it.

**Owner:** the product owner · **Started:** 2026-12-16 · **Status:** Design approved 2026-12-16 ("Okay, the mockups look good"), with the always-approve tag taken off Antigravity CLI at the owner's request. Not yet a PRD, and not approval to build.
**Prototype:** `kiln-antigravity-cli-prototype.html` in this folder: one file, mock data only, opens by double-clicking. It opens on Model defaults; "Customer returns" goes to the run's page. Add `#fallback-in-use` to its address for a phase running on Antigravity, or `#not-signed-in` for an Antigravity CLI with no account. Its Claude Design sources are in `design-canvas-sources/`.

## Why This, Why Now (required)

Kiln runs on Claude Code, Codex and, most recently, Cursor CLI. The owner wants Google's Antigravity CLI beside them: "We're adding in support for Anti Gravity primarily so that you can use the Gemini models where the economics are in favor of you using it through that subscription."

## How We Got Here

Cursor CLI was the last agent added, and its PRD (`docs/changes/kiln-cursor-cli-and-ordered-fallbacks/`) is the pattern to follow. The owner had never installed or used Antigravity CLI, so this work began with a check of the real tool: "almost like a smoke test, we should start by getting that installed."

## Where This Is Headed

Not discussed.

## What It Should Do (required)

**Work like the other agents.** "We want it to be as similar an experience to Claude Code and Codex support as possible." Claude's read, not confirmed: that includes the live controls Kiln gives the others (send a message, pause, take over, hand back, resume).

**Offer Gemini first, and its other models too.** "I guess you should be able to use any other models that it offers as well. I just know that the pricing for those comes out of different buckets." Claude's read, not confirmed: the picker groups models by the limits they draw on, so that difference shows while choosing.

**Honor its limits.** "Any sort of 5-hour or weekly limits, or whatever they might have, we'd have to similarly honor." Antigravity has two separate pairs, a 5-hour and a weekly limit for Gemini models and another for Claude and GPT models. Claude's read, not confirmed: the account shows all four, and only the chosen model's pair decides whether a launch falls back.

**Be a choice anywhere a model is chosen.** "We would want this to be an option for any of the fallbacks as well that you could choose." Claude's read, not confirmed: it can also be the first choice or the one model for everything. A row still holds three different agents, so with four to choose from, one is always left out.

**Say so when it isn't signed in.** Claude's read, not confirmed: Kiln names the command to run, and doesn't let Antigravity be chosen until it is signed in.

## How It Should Work and Feel

No new screens: "I guess there is a UI impact to this. I imagine it's minor, but it is something that we would have to mock up anyway."

## What Matters Most

Gemini models on the subscription, at the same standard as the other agents.

## What It Is Not

Gemini Pro Orchestrator is not offered: "Definitely not something that we would use with Kiln." It is a choice in Antigravity's model list that pairs a planning model with a faster one that does the work, inside one conversation; Kiln has a person pick one named model for each kind of work.

Claude's read, not confirmed: Antigravity's AI credits, a Gemini API key and a Google Cloud project all bill separately from the plan, so Kiln warns before Start, as it does for the other agents' separate charges.

## Approach

Claude's read, not confirmed: follow the Cursor CLI work, and always run Google's own unmodified `agy` program. Google's FAQ (read 2026-12-16) permits running it headless or from another tool, and forbids using its sign-in tokens in other software, changing the program, or using it as a raw model proxy. Some third-party posts say wrappers are banned; Google's own text does not.

### What the check of the real tool found

Version 1.5.32, Google AI Pro plan, 2026-12-16:

| Checked | Found |
|---|---|
| Models | Gemini 4 Neon, Carbon and Hydrogen, Gemini Pro Orchestrator, Claude Opus and Sonnet 5.5. Effort is part of each model's ID. No GPT model was listed, though Google names the second pair of limits "Claude and GPT". |
| Limits | `agy usage --json` reports both pairs without using a model turn. It gives the share remaining, where Kiln shows the share used, and no reset time for a pair not used yet. |
| An unknown model | Refused with an error; no other model was substituted. |
| Resume | The same conversation continued by its ID and remembered earlier work. |
| Enso Method skills | Found in the shared `~/.agents/skills` folder. |
| A commit under its default safety review | **Failed.** The file was written, the sandbox refused `git commit`, and the run still reported success. Kiln can't take Antigravity's word that work is done; its own check that commits landed has to decide. |

**Not tested:** always-approve mode, narrower allow rules, live steering and pausing, and any real phase.

### The Google plan for testing

Decided 2026-12-16: "we need to have the $99 plan. I will put that in place before we start the implementation." That is Google AI Ultra at $99.99 a month, listed at 5 times the Pro plan's usage. The requirements work doesn't need it. Three trivial turns on the cheapest Gemini model used 1.35% of the Pro plan's week, so, scaled up very roughly, one normal build session could take half of that week or more.

The build's preflight confirms the plan is in place and checks what is left of its limits: "we can have it as something for the preflight to check, just to make sure that it has enough budget on there to complete the whole thing."

## What Good Looks Like (required)

Not stated as a measure yet. Claude's read, not confirmed: a real multi-phase build from packaged Kiln finishes with Gemini doing the work, and a phase falls back to and from Antigravity at its threshold. This is the bar Cursor CLI support had to meet.

## Still Open

### O1. How Antigravity gets permission to work unattended
- **Why it matters:** under its default review it could not commit, so a phase could not finish. Whether it needs always-approve mode, as Cursor CLI does, is not known. The owner does not want the tag shown on a guess: "I wouldn't put that on there unless we know for sure that that is the case."
- **Proposed default:** research and test it before the technical design settles it. Try narrow allow rules (such as allowing `git`) and the `auto` permission mode first, then always-approve. Only if always-approve proves necessary does Antigravity CLI carry the same tag as Cursor CLI.

### O2. What a new Antigravity choice starts on
- **Why it matters:** Cursor CLI starts with no model chosen, because its list is long; Antigravity's is short.
- **Proposed default:** start on the strongest Gemini model at high effort, as the prototype does.

## What the Prototype Settles (required)

The owner reviewed the mockups on 2026-12-16 and approved them, asking only for the always-approve tag to come off Antigravity CLI. They draw Antigravity CLI in the Accounts card, in Model defaults (its account, the picker, the fallback cells, its threshold), as a phase's running model, and not signed in. The surrounding screens show where it sits and are not a redesign. The separate-billing warning is not drawn.

## Placeholders in the Prototype

Every percentage, reset time, account and phase; the 80% thresholds (Kiln's default is 95% for every agent); which rows use Antigravity; the settings link.

## What It Touches

Kiln's list of agents, how it starts and controls sessions, its usage and billing readings, the Accounts card and Model defaults. Claude's read, not confirmed: it adds to something people already run on, and runs that don't choose Antigravity should behave as before. Other Kiln work is in flight on nearby screens: "the changes that we would make here, I would think, would be distinct."

## People

The product owner, who has the Google plan used for testing.
