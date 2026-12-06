# Kiln Accounts and Usage: Business Intent

Source material for a PRD. Nothing here is a requirement until the PRD states it.

**Owner:** the product owner · **Started:** 2026-12-03 · **Status:** Design approved 2026-12-04 ("I think this is good now, so we should start capturing it"). Not yet a PRD, and not approval to build.
**Prototype:** `kiln-accounts-and-usage-prototype.html` in this folder: one file, mock data only, opens by double-clicking. It shows what to build; its data is invented. It opens on a run's page; "Change in Model defaults" goes to Model defaults. Add `#fallback-in-use`, `#separate-charges` or `#reading-failed` to its address for the other three states. Its Claude Design sources are in `design-canvas-sources/`; rebuild it if they change.

## Why This, Why Now (required)

A run's pages show usage only for the agents that run's plan names, and bury it among billing cards. With ordered fallbacks, "the very next thing you do could be on a different agent", so the person needs every signed-in account's headroom in view.

> I don't see Cursor CLI listed in here anywhere, and I want to know about that.

> Maybe I want the first fallback to be Gemini Neon instead of Codex ... my Cursor CLI is only a $20/month account, so I definitely want to know, before I even make that change, how much I have left on it. It would be nice to see that directly in Kiln.

> I would like to be able to see the usage of all of them, not necessarily just the actively running one, although the actively running one is obviously the most important.

A single threshold for every agent doesn't fit accounts on different plans.

> For both Claude Code and Codex, I have the $200/month plan, so the limits are pretty similar. With the Cursor CLI, at least for the moment, I only have the $20 plan ... On smaller plans, I probably need to have it cut off at more like 80% or something rather than 95%.

## How We Got Here

Today a run's side column holds an account card for each agent the plan needs (Claude Code's with meters), a billing card for each agent ("Billing used to launch this session", "Billing for the next run"), and a "Spending for this execution" card. Cursor CLI gets a card only when the plan's routes use it, and it is one line of text. Model defaults, where the fallback order is set, shows no usage at all. The owner on the billing cards: "okay, but it seems like the UI/UX of that can be improved"; on the spending card: "extremely low value and sometimes gets really verbose".

Kiln Home Status and Navigation (`docs/changes/kiln-home-status-and-navigation/`, AC-BILL-01 to AC-BILL-06) already removes the spending card, moves the separate-charges warning into the account's card and gives Cursor CLI a card when the plan uses it. As of 2026-12-04 that change is built on its own branch (`feature/kiln-home-status-and-navigation`) and not yet merged, so the cards described above are the ones on the shared branch, not the ones this idea will replace. This idea goes further: its PRD starts from those criteria and says which of them it replaces.

## Where This Is Headed

Not discussed.

## What It Should Do (required)

**One Accounts card on a run's pages.** It replaces the per-agent account cards and billing cards. It lists every signed-in agent account, whether or not the run's plan uses it: the one in use first, then the fallbacks in order, then accounts the run doesn't use. Each account shows its role in this run, who is signed in and the plan, every usage limit with its percent used and reset, and one line on how it is billed. Each account's own fallback threshold is marked on its meters and named beneath them, so the distance to a switch is visible. Identifiers, the last-launch billing record and the provider's settings link sit behind Details. One Refresh rereads everything, in place of three differently named buttons.

**An account the run doesn't use is one line.** On a run's page it shows its name and its highest reading with the reset, for example "Other models 64% used, resets Dec 14", and opens to the full entry on request. The owner: "If it's not used by this run, I wonder if it should be collapsed or something by default, so it doesn't take up as much room, but it's still something that you could see if you wanted to." The reading stays on the line, so the glance still answers how much is left. On Model defaults every account is shown in full, since that is where a fallback is chosen.

**The card says what happens next.** When the account in use nears the threshold, its entry names the agent the next phase would start on. When a fallback is already in use, the first choice's entry says so and when its limit resets.

**Cursor CLI reads like the others.** Its pools (Cursor models, Other models) are meters with resets, and on-demand spending is in its billing line. A reading Kiln couldn't get says Unknown, never 0%.

**Separate charges stay in the account that pays.** An account billed outside a subscription carries the warning and the choice in its own entry, as Kiln Home Status and Navigation already requires.

**The Models card, where a page only shows the choice, reads as two labelled settings.** Using: Model for each kind of work. Fallbacks: At each account's threshold, with the threshold of each account the run uses beneath it (or Off, or Always, each with one line on what that means for a phase). Its link says what it does: Change in Model defaults. The owner asked to "improve the UI/UX around this part"; the three unlabelled lines it replaces were the card Kiln Model Modes built.

**Model defaults shows the same accounts.** The Accounts card sits above the tier table. Each table cell is one button showing the agent, then the model and effort; choosing it opens the editor, and Remove sits inside the editor. Cells carry no usage of their own, since the Accounts card is directly above. Changing a cell shows each agent's headline usage in the picker (the same picker opens from a phase's Change in the phase plan), the chosen agent marked the way a radio button is. The chosen agent's reading is the limit or pool its chosen model draws on, so no separate line says so. The owner on that line: "It's probably extra functionality that we don't need, and it's just extra noise for the user."

**"Recommended" names only what is recommended.** The owner: "The recommended part is for the phases. Those have recommendations on demanding, standard, or mechanical. The rest of it's not really recommendations." The choice Kiln calls "Recommended model for each phase" becomes "Model for each kind of work", on Model defaults, on the Models card and wherever else the choice is named, the home screen and a PRD's settings included. Its table has two groups: Phases, with the line "Each phase document recommends one of these tiers" over Demanding, Standard and Mechanical, and Other work, over the audits and the other work that has no tier.

**Each agent has its own fallback threshold.** Whether fallbacks are used at all (never, at a threshold, always) stays one setting for everything. The owner: "I guess that can be kind of a global setting in general, but what the actual fallback percentage is, I think, needs to be on each one." On Model defaults, choosing the threshold option opens one percentage for each agent, beside its plan and its current reading. A threshold at or below the current reading says the agent's next launch goes to a fallback. This replaces the single percentage of Kiln Model Modes and Kiln Cursor CLI and Ordered Fallbacks.

## How It Should Work and Feel

> Definitely think about it how a senior designer would think about it, for how it should be laid out.

The account in use is the most prominent; the rest are present but quieter.

## What Matters Most

Not discussed. Claude's read, not confirmed: seeing every account's usage, Cursor CLI's included, on a run's pages and on Model defaults comes first; tidying the billing detail second.

## What It Is Not

The "Spending for this execution" card is not part of it (it is already being removed).

It does not change the rest of a run's page. The header, the current phase's card and the phase plan stay exactly as Kiln has them; the prototype copies them from Kiln so the page reads true, and Kiln's own screens, not the prototype, are the reference for them. The owner: "I don't want the existing phase plan that we have (that I think is more detailed) to wind up being reduced to the version that we have here." The same holds for the settings, pause and Kiln cards, which the prototype shows in a shortened form or leaves out.

## Approach

One shared Accounts card in both places, with exceptions surfaced where a choice is made. Claude's recommendation, not yet confirmed by the owner.

## What Good Looks Like (required)

It matches the prototype. The owner: "Good looks like it matching the prototype that we made here. Most of this is just UI/UX treatment. It's not really much new functionality."

**The prototype's screens are what gets built in two places.** The owner: "It should pay attention to the UI changes that we made around usage and all the UI changes we made around the change in model defaults page (because we want to make sure that that UI from this prototype is captured)."

- **Usage:** the Accounts card on a run's page. Its order and role tags, the meters with each account's threshold mark, the one-line entry for an account the run doesn't use, the lines saying what happens next, the billing line, Details and the single Refresh. Also the read-only Models card beside it.
- **Model defaults:** the Accounts card above the table, the table's two groups and its one-button cells, the picker with each agent's usage and its radio-style selection, Remove inside the editor, and the threshold option with one percentage for each agent.

A PRD and its mockups carry these as the prototype shows them, in every state the prototype has (near a limit, fallback in use, separate charges, reading failed). The rest of a run's page is copied from Kiln and is not a change; see What It Is Not.

Claude's read, not confirmed, of what is new behavior and not only a new layout:

- **A fallback threshold for each agent.** Today there is one percentage for everything. Each agent's own percentage is saved and decides when that agent's work moves to a fallback.
- **Usage for accounts the run doesn't use.** Today Kiln reads usage only for the agents a run's plan names, and Cursor CLI's only when the plan routes work to it. It now reads every signed-in account's.
- **Usage on Model defaults.** That page shows none today.
- **One Refresh** in place of three separate buttons.

Everything else rearranges or rewords what Kiln already knows.

## Still Open

### O1. Should every page carry the accounts, the home screen included?
- **Why it matters:** the home screen is where work is started, and it is being redesigned in another change.
- **Proposed default:** no. A run's pages and Model defaults only.

### O2. When tiers put different agents first, which role does an account's tag show?
- **Why it matters:** an account can be first choice for one tier and a fallback for another.
- **Proposed default:** its role for the activity running now, or the next one.

### O3. Does a threshold belong to the agent or to the signed-in account?
- **Why it matters:** signing in to a different account on a bigger plan would keep the old percentage.
- **Proposed default:** the agent. It stays until the person changes it.

### O4. Is "Model for each kind of work" the right name?
- **Why it matters:** it replaces a name Kiln Model Modes uses on several pages, in its command line (`--recommended`) and in its documents.
- **Proposed default:** yes for every page. The command-line flag keeps working under its old name.

### O5. Does a running page keep its switch between the two ways of picking models?
- **Why it matters:** on a running or paused page Kiln shows two options inside "Settings for this PRD": "Recommended model for each phase", with a link to Model defaults, and "One model for this PRD". The prototype shows the read-only Models card there instead, as on the Needs you and waiting pages, so it has no way to switch to one model.
- **Proposed default:** yes, it keeps both options. The first takes the new name, and the line under it names each account's threshold. Which model goes with which kind of work is still changed in Model defaults.

## Placeholders in the Prototype

- The thresholds shown (95, 95 and 80) are the owner's example. Claude's read, not confirmed: every agent starts at 95.

- Every account, percentage, reset, credit balance, model name and phase is invented.
- On the run's page, "Control live session" and the phase titles open nothing, and the settings card is shortened to its Models part. The Keep awake, Resume after a usage limit, audit loop and Kiln cards are left out; none of them changes.
- Picking an agent already used in the row swaps the two positions. That is a demo shortcut; the editing rules stay as built.
- The four states (near a limit, fallback in use, separate charges, reading failed) switch from the address of the prototype file, or from the Tweaks panel on the canvas, not from the screen.
- Cursor's plan allowance is shown as percent used, which is what its usage command reports. A dollars-left figure is not shown because Kiln doesn't read one.

## What It Touches

Kiln's own account and usage readings for Claude Code, Codex and Cursor CLI, a run's pages and Model defaults. Claude's read, not confirmed: it changes screens people already use and overlaps the billing-card criteria of Kiln Home Status and Navigation, which is built but not yet merged, so this change builds on that one's cards and should start after it merges.

## People

The product owner.
