# PRD: Kiln Accounts and Usage

**Source:** The product owner's requests and decisions, 2026-12-03 and 2026-12-04, after using ordered fallbacks with three signed-in accounts on different plans.

**Changes:** the account and billing cards of Kiln Home Status and Navigation (`docs/changes/kiln-home-status-and-navigation/`, built on its own branch and not yet merged), the Models block, the switch on a PRD's page, the Save bar and the mode's name from [Kiln Model Modes](../kiln-model-modes/kiln-model-modes-prd.md), and the single fallback threshold and the Model defaults table of [Kiln Cursor CLI and Ordered Fallbacks](../kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md).

**Assumptions:** [Kiln Accounts and Usage assumptions](kiln-accounts-and-usage-assumptions.md)

**Review alongside:** the mockups of a run's page [near a limit](mockups/kiln-accounts-and-usage-1-run-page-near-a-limit.html), [with a fallback in use](mockups/kiln-accounts-and-usage-2-run-page-fallback-in-use.html), [with separate charges](mockups/kiln-accounts-and-usage-3-run-page-separate-charges.html) and [with a reading that failed](mockups/kiln-accounts-and-usage-4-run-page-reading-failed.html); of Model defaults [near a limit](mockups/kiln-accounts-and-usage-5-model-defaults-near-a-limit.html), [with an account past its threshold](mockups/kiln-accounts-and-usage-6-model-defaults-fallback-in-use.html), [with separate charges](mockups/kiln-accounts-and-usage-7-model-defaults-separate-charges.html), [with a reading that failed](mockups/kiln-accounts-and-usage-8-model-defaults-reading-failed.html), [while changing a cell](mockups/kiln-accounts-and-usage-9-model-defaults-changing-a-cell.html), [with one model for everything](mockups/kiln-accounts-and-usage-11-model-defaults-one-model.html) and [showing this PRD only](mockups/kiln-accounts-and-usage-12-model-defaults-this-prd-only.html); and [other states](mockups/kiln-accounts-and-usage-10-other-states.html).

## Summary

A run's pages show every agent account in one **Accounts** card: Claude Code, Codex and Cursor CLI, whether or not the run uses them, and say how to install or sign in to one that has none. Each account shows who is signed in, every usage limit with how much is used and when it resets, and one line on how it is billed. The card says which account is in use, which are fallbacks, and what happens next when a limit is close. It replaces the separate account cards and billing cards, and one Refresh rereads all of it.

Model defaults, where the fallback order is chosen, shows the same accounts above its table, and the picker for a cell shows each agent's usage. Each agent gets its own fallback threshold in place of one percentage for everything, so an account on a small plan can hand over earlier than one on a large plan.

How models are picked for a PRD, a model for each kind of work or one model for everything, is chosen in one place: Model defaults. A run's pages show the choice as a short summary with a link to change it, in place of a second switch. One switch at the top of Model defaults says whether the page shows and saves the settings for every PRD on this computer or for this PRD only. A change there is saved as it is made, as every other setting in Kiln is, so the page has no Save button.

The choice Kiln calls "Recommended model for each phase" is renamed **Model for each kind of work**, because only the phase tiers are recommendations.

## Business Context

With ordered fallbacks, the next phase can start on a different agent from the one running now. The person needs to see how much is left on every account before that happens, and before they change the order. Today they can't:

- **Accounts the run doesn't name are missing.** A run's pages show usage only for the agents its plan can use. An account that is signed in but not in the plan, such as Cursor CLI before it is made a fallback, shows nothing.
- **Model defaults shows almost no usage.** The table where a person decides which agent is the first fallback says nothing about how much each account has left. Only the one-model choice shows a reading, and only for the one agent chosen.
- **Usage is buried.** Each agent has an account card and a billing card, each with its own differently named button to reread it. Most of what the billing cards say is detail a person rarely needs.
- **The way models are picked is switched in two places.** A PRD's page has a switch between the two ways, and Model defaults has the same choice, which it can also save for one PRD. A person can't tell which to use, and the link under the first option leads to a page that asks the question again.
- **A PRD's own settings and the defaults can't be seen side by side.** Model defaults shows one or the other, decided by whether the PRD has its own settings, and where a change goes is a choice in the Save bar at the foot of the page. It is also the only page in Kiln where a change waits for a Save button.
- **One threshold doesn't fit different plans.** Two accounts on large plans can run to 95% of a limit. An account on a small plan needs to hand over sooner, at 80% say, and there is one percentage for all of them.

The owner's test for the result is that it matches the mockups, which the owner approved on 2026-12-04. Most of this change is how the screens are laid out. Eight things are new behavior: a threshold for each agent, reading usage for accounts the run doesn't use, usage on Model defaults, one Refresh, one place to choose how models are picked, one switch for which settings Model defaults shows and saves, with each change saved as it is made, the audits' rows in the plan before Start, and a PRD following the defaults again after any change for it alone that makes what the page shows of its settings match them, where today only a choice on a PRD's page does that.

Terms used below:

- An **account** is the account one agent (Claude Code, Codex or Cursor CLI) is signed in to on this computer.
- A **limit** is one usage allowance of an account, such as its weekly limit or its 5-hour limit. Cursor CLI's limits are its two **pools**: one for Cursor's own models and one for other models run through Cursor.
- A **reading** is what Kiln last read of an account's limits: the percent used and the reset of each.
- An account's **threshold** is the one set for its agent (AC-THRESH-01): the percent of a limit at which Kiln starts work that hasn't started on a fallback instead.
- An **entry** is one account's part of the Accounts card.
- **A run's pages** are the pages Kiln shows for one PRD: Documents found, the pages while it runs, is paused, waits or needs the person, the requirements stages' pages, and the setup panel shown when the run's folder is missing.
- The other terms are those of Kiln Phase Model Tiers and Kiln Model Modes: activity, tier, first choice, fallback, Model defaults, and a PRD's own settings.

## Acceptance Criteria

### See every account in one card

A person sees all their accounts in one place on a run's pages, the one in use first. The detail they rarely need is one press away, and one control rereads everything.

- [ ] **AC-ACCT-01 — One Accounts card replaces the account cards and billing cards.** Every page of a run that today shows an account card, the account lines of Documents found, or a billing card shows one card headed **Accounts** in their place. It has an entry for each of Claude Code, Codex and Cursor CLI, whether or not the run's plan uses it. An agent the run needs that isn't signed in, or can't be used, says why as its card does today. One the run doesn't need that isn't installed or isn't signed in is one line saying **Not installed** or **Not signed in**, with how to install it or sign in, and a Not signed in line says **Reading** while a Refresh reads it (mockup 10 K).
  - Replaces in part: AC-AGENTS-02 and AC-AGENTS-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (each agent's account and billing summary are shown as one entry in one card; what is checked and approved is unchanged).
  - Replaces in part: AC-MODE-03 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (while one model is in force the card still lists every signed-in account; what Kiln checks and bills is unchanged).
  - Replaces: AC-BILL-04 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (Cursor CLI has an entry like the others whenever it is signed in, with its usage as AC-READ-01 says).
  - Replaces in part: AC-BILL-03 and AC-BILL-06 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (what an account's card says is said in its entry; the rest remains).
  - Replaces in part: AC-WATCH-08 and AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Documents found's account line and the Running and Paused account panel become the account's entry in the Accounts card, as this change's mockups draw it; the rest remains).
  - Replaces in part: AC-SHOW-01 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (Documents found's account line is the Accounts card, as this change's mockups draw it; the rest of the layout remains).
  - Replaces in part: AC-SETUP-01 and AC-LOOK-01 in `docs/changes/kiln-missing-worktree-recovery/kiln-missing-worktree-recovery-prd.md` (the setup panel's account lines and billing panel are the Accounts card; the rest remains).
  - Superseded in part by: AC-LIMIT-01 in `docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md` (the card also has an entry for Antigravity CLI; the rest remains).
  - Superseded in part by: AC-ACCOUNTS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (what an entry shows before **Show every limit** is pressed, and where an account the PRD doesn't use is listed; the rest remains)

- [ ] **AC-ACCT-02 — Each entry is tagged with its place in this run, and the entries are in that order.** The tag is the account's place for the activity in use now, one that is running, waiting or needs the person, or, when none is, the next one to start. A fallback has a place only while the fallback setting lets that activity use it, though an activity that has started keeps the place it started on.
  - Superseded in part by: AC-PAGE-04 in `docs/changes/kiln-run-it-again/kiln-run-it-again-prd.md` (a stopped audit run again on a different agent has that agent's account as **In use now**, not the one it started on).

  | The account | Tag |
  |---|---|
  | The activity in use is on it | In use now |
  | It is the activity's first choice and is not in use | First choice |
  | It is one of the activity's fallbacks | Fallback 1 or Fallback 2, by its position |
  | That activity can't use it, but a later activity that hasn't finished can | Used later |
  | No activity that hasn't finished can use it | Not used by this run |

  The first entry, and the most prominent, is the account the activity runs on: the one In use now or, when no activity is in use, the one the next activity will run on, which is the account it started on when it started before the run paused, else the one Kiln's launch rules would start it on (AC-NEXT-02). It keeps its own tag, so under Always use configured fallbacks it is Fallback 1, or Fallback 2 when Fallback 1 can't be used, and the first choice follows it. The other entries are listed in the table's order.

  - Superseded in part by: AC-CARD-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (while more than one phase holds a place, the tags and order of the entries and the first entry's line; the rest remains).

- [ ] **AC-ACCT-03 — An entry shows who is signed in, every limit and how the account is billed.** An entry of an account the run uses shows the agent's name, its tag, the signed-in identity and plan, each limit with its percent used and when it resets, and one line saying how the account is billed, with its credits or on-demand spending where the account has them. Percentages and credits are whole numbers, and a percentage is rounded down, so a limit never reads as reached before it is. A limit is named for its window, as in 5-hour and Weekly, with the model it covers when it covers only one; Cursor CLI's are named for their pools (AC-READ-01). A limit at 80% or above is marked, as today.
  - Replaces in part: AC-USAGE-01 in `docs/prds/kiln-codex-support/kiln-codex-support-prd.md` (in the Accounts card a Codex limit is named for its window, 5-hour or Weekly, with the model it covers when it covers only one, in place of its reported name or identifier; a window of another length keeps its reported name; the rest remains).
  - Replaces in part: AC-LIMIT-01 in `docs/changes/kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md` (the waiting screen and a usage-limit Needs you keep today's labels, such as "5-hour window", which are no longer the names the Accounts card shows; the rest remains).
  - Superseded in part by: AC-LIMIT-01 in `docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md` (Antigravity CLI's limits are named for their window and the group of models they cover, and its identity and plan show as unknown when Kiln can't read them; the rest remains).
  - Superseded in part by: AC-LIMIT-04 in `docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md` (the waiting screen and a usage-limit Needs you name an Antigravity limit as the Accounts card names it, such as Weekly · Gemini, while the other agents keep today's labels; the rest remains).
  - Superseded in part by: AC-ACCOUNTS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (what an entry shows before **Show every limit** is pressed, and where an account the PRD doesn't use is listed; the rest remains)

- [ ] **AC-ACCT-04 — An account the run doesn't use is one line.** An entry tagged Not used by this run shows the agent's name, its tag, and its highest reading with that limit's reset, as in "Cursor models 64% used, resets in 14d". **Show usage** opens the full entry in place, and **Hide usage** closes it. With no reading the line says the usage is unknown, or that the account is charged separately (AC-PAY-01). With no account to read, it says Not installed or Not signed in (AC-ACCT-01), and has no Show usage.
  - Superseded in part by: AC-ACCOUNTS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (what an entry shows before **Show every limit** is pressed, and where an account the PRD doesn't use is listed; the rest remains)

- [ ] **AC-ACCT-05 — Details hold what a person rarely needs.** Each full entry has **Details**, closed until pressed. It holds the account's identifiers, what its credits are, the billing recorded at its last launch in this run, and the link to the provider's usage settings. The line a paused page shows today on how to switch accounts stays, in the card's first entry (AC-ACCT-02).
  - Replaces in part: AC-WATCH-08 in `docs/prds/kiln-v1/kiln-v1-prd.md` (on Paused, the line on how to switch accounts shows only in the Accounts card's first entry, the account the next activity will run on; the rest remains).

- [ ] **AC-ACCT-06 — One Refresh rereads everything.** The card's heading says how long ago the accounts were read and has one **Refresh**, which rereads every account's sign-in, usage and billing. While it reads, the heading says so. The card has no other control that rereads, and the pages that have it no longer show Recheck billing, Refresh Codex information, Refresh Cursor information or Refresh agent information.

### See how close each account is to handing over, and what happens next

A percentage means little without the point at which Kiln acts on it. Each account shows that point on its meters, and says in a sentence what Kiln will do.

- [ ] **AC-NEXT-01 — Each account's threshold is marked on its meters.** While fallbacks are used at a threshold, every limit with a reading carries a mark at its account's threshold (AC-THRESH-01), and an entry with such a limit names the threshold beneath its limits, as in "Falls back at 95%". A limit at or above its account's threshold is marked as past it. While fallbacks are off or always used, or one model is in force, no meter carries the mark and no entry names a threshold.
  - Replaces in part: AC-AGENTS-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (a limit is marked against its own account's threshold, shown on the meter; the rest remains).
  - Superseded in part by: AC-THRESH-02 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (with In parallel chosen, which threshold is marked, compared and named; the rest remains).

- [ ] **AC-NEXT-02 — The entry of the account the activity runs on says what happens next.** The card's first entry, the account the activity runs on or will run on (AC-ACCT-02), adds one line as the table says. The agent it names is the one Kiln's launch rules (AC-ROUTE-01 and AC-ROUTE-02 of Kiln Cursor CLI and Ordered Fallbacks, with AC-THRESH-02) give the next activity that hasn't started, applied to the latest readings; when Kiln has already chosen where that activity starts, because its launch is held or an interrupted attempt is being recovered, it names that choice. When those rules would keep that activity on this account, the line says that instead. At a threshold, the line names what happens next only when that activity would start on this account if this account's limit were below its threshold. When it would start on another account anyway, or no activity follows, the line says only that the account is close to or past its threshold (NEXT-001). The limit it reads is the account's highest that Kiln's launch rules count for the model the next activity would start on there or, when the line names nothing next, for the model the activity runs or will run on there; a limit that covers only another model keeps its mark (AC-NEXT-01) but doesn't make the line say close or past.
  - Superseded in part by: AC-ACCOUNTS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (how the line is worded, when it first shows and which entry has it; the rest remains)

  | Fallback setting | The limit the line reads is | The line says |
  |---|---|---|
  | At a threshold | At 80% or above, and below the account's threshold | It is close to its threshold, and, as above, which agent the next activity starts on once it is past it |
  | At a threshold | At or above the account's threshold | It is past its threshold, and, as above, which agent the next activity starts on |
  | Never, always, or one model in force | At 80% or above | What its card says today about a limit that is close |

  - Replaces in part: AC-WATCH-08 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the line about a limit at 80% or above shows only in the entry of the account the activity runs on or will run on, the other entries' limits being marked only, and while fallbacks are used at a threshold it says what Kiln does next in place of suggesting a switch of accounts; the paused page's switching line stays, AC-ACCT-05; the rest remains).
  - Superseded in part by: AC-THRESH-02 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (with In parallel chosen, which threshold is marked, compared and named; the rest remains).
  - Superseded in part by: AC-CARD-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (while more than one phase holds a place, the tags and order of the entries and the first entry's line; the rest remains).

- [ ] **AC-NEXT-03 — When an activity runs or will start on a fallback, the first choice's entry says so.** When the current activity started on a fallback because its first choice was past its threshold, the first choice's entry says which activity started on the fallback and, while that limit is still at or above the threshold, that it is past its threshold, which limit and when that limit resets. When no activity is in use and Kiln's launch rules would start the next activity on a fallback because its first choice is past its threshold, that entry says the same in the future tense, naming the activity that will start on the fallback, as in "Past its threshold until Weekly resets in 3d. Phase 4 starts on Codex." (NEXT-002). The lead entry and its line (AC-NEXT-02) are unchanged.
  - Superseded in part by: AC-THRESH-02 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (with In parallel chosen, which threshold is marked, compared and named; the rest remains).
  - Superseded in part by: AC-ACCOUNTS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the line saying the next work starts on a fallback shows whether or not work is running, worded as here; the rest remains)

### Read Cursor CLI like the others, and every account whether or not the run uses it

Cursor CLI was one line of text, shown only when the plan used it. It reads like the other accounts, and a reading Kiln couldn't get never looks like an empty meter.

- [ ] **AC-READ-01 — Cursor CLI's pools are limits.** Cursor CLI's entry shows its two pools, Cursor models and Other models. Cursor models shows its percent used, its meter and when it resets, as its usage reading reports it. Cursor CLI gives no figure for Other models, so it reads Not reported, and a model from another provider run through Cursor has unknown usage. Whether on-demand spending is on, and its monthly limit when it has one, is in the billing line. No dollars-left figure is shown.

- [ ] **AC-READ-02 — A reading Kiln couldn't get says Unknown, never 0%.** A limit Kiln couldn't read shows **Unknown** in place of a percent and has no meter. The entry says when the reading failed and when the last good reading was, and its one-line form (AC-ACCT-04) says the usage is unknown. A limit the provider doesn't report for this plan says **Not reported**.
  - Replaces in part: AC-USAGE-03 in `docs/prds/kiln-codex-support/kiln-codex-support-prd.md` (a limit whose reading failed shows Unknown with the time of the last good reading, not the retained percentage, and an unreported limit says Not reported; the rest remains).

- [ ] **AC-READ-03 — Kiln reads every signed-in account.** Wherever the Accounts card shows, Kiln reads the usage of every signed-in account, and keeps it as current as it keeps the reading of an account the run uses today. Reading an account the run doesn't use never holds Start, stops a run or changes which agent an activity launches on. A launch decision still takes its own fresh reading, as today.
  - Replaces in part: AC-AGENTS-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (usage is read and shown for every signed-in account, not only the agents the run can use; the rest remains).

### Keep separate charges in the account that pays

Charges outside a subscription are the one case where Kiln asks before spending. The warning stays with the account that would be charged.

- [ ] **AC-PAY-01 — An account billed outside a subscription carries the warning and the choice in its entry.** The warning, the choice and the acceptance that AC-BILL-02 of Kiln Home Status and Navigation puts in the paying account's card show in that account's entry, with the activities that wait on the choice. While it carries the warning, such an entry is shown in full, whatever its tag. It has no limits to show, and says so where another entry shows them. One the run doesn't use that carries no warning is one line saying the account is charged separately (AC-ACCT-04).
  - Replaces in part: AC-BILL-02 in `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-prd.md` (the warning and the choice are in the account's entry in the Accounts card; what they require is unchanged).

### Show how models are picked, and change it in one place

A run's pages say how models are picked in two labelled settings. The choice itself is made on Model defaults and nowhere else, so a person never has to work out which of two switches to use.

- [ ] **AC-MODELS-01 — A run's pages show how models are picked as two labelled settings.** Every page of a run that shows the Models block or card today (Documents found, the requirements stages' pages, the run's settings while Kiln works or is paused, Needs you, a wait, a phase handed back, and the setup panel for a missing folder) shows the Models card. It has two labelled settings as the table says, a line saying the PRD has its own settings when it has, and one button, **Change models**, beneath them, which opens Model defaults for this PRD. It has no other control: no Audits line and no Use my defaults here. In the run’s settings, the line saying a phase that has started keeps the model it started with sits in the card, under the button.

  | Setting | Shows |
  |---|---|
  | Using | Model for each kind of work, or One model for everything with its agent, model and effort |
  | Fallbacks, at a threshold | At each account's threshold, with the threshold of each account the run uses that has usage limits beneath it, as in "Claude Code 95% · Codex 95%" |
  | Fallbacks, never | Off, and that a phase waits at its account's limit |
  | Fallbacks, always | Always, and that every phase runs on its fallback for now |
  | Fallbacks, one model in force | That one model has no fallback |

  - Replaces: AC-PRD-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the summary replaces the two choices, the Audits line and Use my defaults here on a run's pages).
  - Superseded by: AC-MODELS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md`

- [ ] **AC-MODELS-02 — How models are picked is changed in one place.** No page of a run has a control that switches between a model for each kind of work and one model, or that changes the one model's agent, model or effort. Both are changed on Model defaults, which the card's link opens for that PRD, and are saved there for this PRD only or for every PRD (AC-VIEW-02). A change made there reaches a run underway as a save does today: the activities that haven't started. Change on an activity in the plan stays as it is.
  - Replaces: AC-PRD-02 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the choice is no longer made on a PRD's page, and a PRD's return to the defaults is AC-VIEW-07's).
  - Replaces in part: AC-MODEL-03 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (One model for this PRD is One model for everything saved for this PRD only on Model defaults; the rest remains).
  - Superseded by: AC-MODELS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md`

- [ ] **AC-MODELS-03 — The audits' choices show in the plan, and their model for one PRD is changed on Model defaults or in the plan.** Before Start, the plan on Documents found lists the Delivery audit and Test audit rows the run will have, as the plan does after Start, and each shows its choices and whether each will be used, is an alternative or will be skipped, and why, as AC-BILL-05 of Kiln Home Status and Navigation requires of every activity (MODELS-004). These rows have no Change: before Start, the audits' model is changed on Model defaults with This PRD only in view. After Start, it is changed there or with Change on an audit's row in the plan. Kiln's messages that point to the Audits line name these places instead. While One model for everything is selected, an audits choice the PRD already holds still applies and shows as Changed by you. Before Start it is undone by choosing the Audits row's first choice under Model for each kind of work, even the one the row already shows (MODELS-005).
  - Replaces in part: AC-PICK-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (the planned Delivery audit and Test audit rows also show before Start, with no Change; the rest remains).
  - Replaces in part: AC-OTHER-01 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (the audits' choice for one PRD is no longer changed in Documents found's delivery panel or the run's settings; it is changed on Model defaults with This PRD only in view, which also undoes an audits choice marked Changed by you, and before Start that is the only way to undo it; the rest remains).
  - Replaces in part: AC-PICK-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (at a preflight stop the audits' choice is changed on Model defaults or with Change on an audit's row in the plan, not with the Models card's Change; the rest remains).
  - Added in refinement.
  - Superseded in part by: AC-ZERO-03 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md` (the row of an audit whose limit is 0 says it is skipped in place of its choices; the rest remains)
  - Superseded in part by: AC-HAND-02 in `docs/changes/kiln-pick-up-work-built-by-hand/kiln-pick-up-work-built-by-hand-prd.md` (the row of an audit counted from work done by hand says it was run by hand in place of its choices; the rest remains).
  - Superseded in part by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (one PRD's audit models are changed on its Models tab, not on Model defaults; the rest remains)
  - Superseded in part by: AC-PLAN-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (an audit's row has **Change** before a run starts too, and its editor can give the choice up; the rest remains)

### See and save the settings for every PRD, or for this one

Model defaults holds two sets of settings: the defaults every PRD follows, and one PRD's own. A person can look at either and change either, and always knows which one is in front of them. A change is saved as it is made, like every other setting in Kiln.

- [ ] **AC-VIEW-01 — One switch says which settings Model defaults shows.** Under the page's title, in a panel of its own that stands out from the cards below, a switch headed **Show and save settings for** offers **Every PRD on this computer** and **This PRD only**. A line beneath it says what is in view and whether the PRD the page was opened from follows the defaults or has its own settings. The panel is marked while This PRD only is in view, and stays in view as the page scrolls. The panel's lines call that PRD "this PRD", with its name in parentheses. The page is titled Model defaults in either view, and the line above the title no longer says which settings are in view, since the switch says so.
  - Superseded in part by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the page has no switch to one PRD: a PRD's own choices are made, shown and given up on its Models tab; the rest remains)

- [ ] **AC-VIEW-05 — Everything below the switch shows the settings in view.** How models are picked, the one model, the rows, the fallback setting and the thresholds show the settings in view, and the Accounts card's threshold marks follow them.
  - Replaces in part: AC-SAVE-05 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (a PRD's own settings show while This PRD only is in view, whichever view the page opened on (AC-VIEW-06), and the page is titled Model defaults, the panel of AC-VIEW-01 naming the PRD; the rest remains).
  - Superseded by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the page always shows the person's defaults)

- [ ] **AC-VIEW-06 — The page opens on the settings the PRD runs on.** Model defaults opens on This PRD only when the PRD it was opened from has its own settings, and on Every PRD on this computer otherwise.
  - Superseded by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the page always shows the person's defaults)

- [ ] **AC-VIEW-02 — A change is saved as it is made, to what is in view.** The page has no Save bar, Save or Discard. Each change takes effect when it is made, as the first table says. The second table says what each view shows and what a change there does.

  | Change | Saved when |
  |---|---|
  | How models are picked, the fallback setting, or the one model's agent, model or effort | It is chosen |
  | A cell of the table | **Done** is pressed in its editor; Cancel changes nothing |
  | An agent's threshold | The person leaves the field or presses Enter; one that isn't valid isn't saved (AC-THRESH-05) |

  | In view | The page shows | A change |
  |---|---|---|
  | Every PRD on this computer | The defaults | Changes the defaults. A PRD with its own settings keeps them |
  | This PRD only, and the PRD follows the defaults | The defaults, and a line saying the PRD follows them | Gives the PRD its own settings, as AC-SAVE-04 of Kiln Model Modes says, unless AC-VIEW-07 applies |
  | This PRD only, and the PRD has its own settings | Its own settings, with **Use my defaults here** | Changes its own settings, unless AC-VIEW-07 applies |

  - Replaces: AC-SAVE-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (changes are saved as they are made, and the switch at the top of the page says where).
  - Replaces in part: AC-SAVE-03 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (a change for every PRD no longer writes into the own settings of the PRD the page was opened from; the rest remains).
  - Superseded in part by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the page has no switch to one PRD: a PRD's own choices are made, shown and given up on its Models tab; the rest remains)
  - Superseded in part by: AC-DEFAULTS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a choice in the table is saved at each pick, not when **Done** is pressed; the rest remains)

- [ ] **AC-VIEW-08 — The panel says where each change was saved.** After each change the panel says it was saved and where, with a check mark, as in "Saved for this PRD only (Customer returns)". The line stays until the next change or until the view is switched. Until a change is made, the panel says changes are saved as they are made.
  - Superseded in part by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the page has no switch to one PRD: a PRD's own choices are made, shown and given up on its Models tab; the rest remains)
  - Split from AC-VIEW-02.

- [ ] **AC-VIEW-07 — A PRD whose settings come to match the defaults follows them again.** A change saved for this PRD only that leaves what the page shows for the settings in view (AC-VIEW-05) the same as the defaults leaves the PRD following the defaults, as Use my defaults here does, so later changes to the defaults reach it. On Model defaults the view stays on This PRD only, and the panel says so instead of "Saved for this PRD only" (AC-VIEW-08), as in "✓ Saved. This PRD (Customer returns) follows your defaults again". A command that saves for one PRD does the same, since it saves with the page's effect (AC-CLI-01 of Kiln Model Modes). A setting the page hides doesn't count: while One model for everything is selected, the rows, the fallback setting and the thresholds; while Model for each kind of work is selected, the one model, and the thresholds unless the fallback setting is When an account reaches its threshold; and always the threshold of an agent that isn't installed. The rows' fallback positions count under Never too, since the page shows them. A hidden setting picked for this PRD alone is not kept once the PRD follows the defaults again (VIEW-005).
  - Replaces in part: AC-SAVE-04 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (a PRD's own settings also end when a change for this PRD only makes what the page shows of them the same as the defaults, and a setting the page hides that was picked for this PRD alone is then not kept; the rest remains).
  - Replaces in part: AC-MODE-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (for a PRD's own settings, the settings of the choice that isn't selected are not kept once a change for this PRD only returns the PRD to the defaults, so selecting that choice again shows the defaults' settings; the rest remains).
  - Replaces in part: AC-CHOICE-01 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (rows a PRD held while One model for everything was selected are not restored on returning to Model for each kind of work once a change for this PRD only has returned the PRD to the defaults; the rest remains).
  - Superseded in part by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a PRD comes to follow the defaults again on its Models tab, where a row that is over counts only if the person changed it on that PRD; the rest remains)
  - Added in refinement.

- [ ] **AC-VIEW-03 — With each change saved as it is made, leaving and switching need no question.** The switch, the buttons back to the PRD, the Kiln mark and Use my defaults here work at once, and the browser no longer asks before the page is closed or reloaded, so a threshold typed there and never left is not kept. Pressing any of them first saves a threshold being typed, as leaving its field does, and drops a cell's editor left open, as Cancel does. The page has two ways back to the PRD, each named for it: the button at the top, as today, and a button at the foot of the page, where a person finishes.
  - Replaces in part: AC-SAVE-02 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (there are no unsaved changes to save or discard first; the way back to the PRD stays).
  - Superseded in part by: AC-BACK-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (how the way back looks and where it stands; the rest remains)
  - Superseded in part by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the page has no switch to one PRD: a PRD's own choices are made, shown and given up on its Models tab; the rest remains)

- [ ] **AC-VIEW-04 — Restore Kiln's defaults asks first.** Restore Kiln's defaults shows only while Every PRD on this computer is in view. Pressing it opens a confirmation in place that says what goes back to Kiln's choices and that a PRD with its own settings keeps them. Cancel changes nothing. Confirming restores the defaults alone, at once.
  - Replaces in part: AC-SAVE-03 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (Restore Kiln's defaults applies once confirmed, not on Save, and no longer returns the PRD the page was opened from to the defaults; the rest remains).
  - Superseded in part by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the page has no switch to one PRD: a PRD's own choices are made, shown and given up on its Models tab; the rest remains)

### Choose fallbacks on Model defaults with the accounts in view

A person choosing which agent takes over should see how much each account has left, on the page where they choose and in the picker itself.

- [ ] **AC-DEFAULTS-01 — Model defaults shows every account above the table.** The page has the Accounts card below the panel of AC-VIEW-01 and above the table, with every signed-in account in full: its identity and plan, every limit, its threshold mark and line (AC-NEXT-01), and what AC-READ-02 and AC-PAY-01 say of an account with no usage to show; an agent with no account to read is the one line of AC-ACCT-01. It has the card's one Refresh (AC-ACCT-06), which also rereads the models each account offers, so the page's Refresh models link goes. The entries there carry no tag, billing line or Details.
  - Superseded in part by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (no panel stands above the Accounts card, and each entry says its place among the choices; the rest remains)

- [ ] **AC-DEFAULTS-02 — The table has two groups.** Under **Phases**, with the line "Each phase document recommends one of these tiers", are Demanding, Standard and Mechanical. Under **Other work** are the rows that have no tier: Audits, Preflight, Pull request, Requirements stages and Refining the design. The rows, their order and what each runs are unchanged.
  - Superseded in part by: AC-MODELS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the groups, the names of the choices, and one percentage for each provider the table names, not for each agent installed; the rest remains)

- [ ] **AC-DEFAULTS-03 — Each cell is one button.** A cell that holds a choice is a single button showing the agent, then the model and effort, and pressing it opens the editor for that position. An empty position that can be filled shows **Add Fallback 1** or **Add Fallback 2**. Removing a fallback is inside its editor, named for the position, as in **Remove Fallback 1**; the table has no Remove of its own. A cell shows no usage. What a position may hold, and what removing one does, are unchanged.
  - Replaces in part: AC-CHOICE-02 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (how a position is opened, where Remove is, and Discard, since the page keeps no draft to restore (AC-VIEW-02); the rest remains).

- [ ] **AC-DEFAULTS-04 — The picker shows each agent's usage.** In the editor, each agent is an option showing its headline reading, as in "Weekly 84% used", on a meter with its threshold mark, and the chosen agent is marked the way a selected radio button is. The headline is the highest reading among the account's limits. For the chosen agent it is the highest among the limits its chosen model draws on, so it changes with the model. An account with no reading says its usage is unknown, and one billed outside a subscription says it is charged separately. An agent that already holds another position in the row says which. The same picker opens from **Change** on an activity in the plan.

- [ ] **AC-DEFAULTS-05 — Choosing one model shows each agent's usage too.** While **One model for everything** is selected on Model defaults, the Accounts card stays above it, and the one agent is chosen from the same options as AC-DEFAULTS-04, each with its headline reading. No meter or option carries a threshold mark, since one model has no fallback (AC-NEXT-01). The line under the choice keeps its sentence on what happens at a usage limit and no longer repeats the chosen agent's account and reading. The agent, model and effort still show in place of the table and the fallback setting, as today.
  - Superseded in part by: AC-MODELS-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (rows for work that is over stay in view beside the one model; the rest remains)

### Give each agent its own fallback threshold

Whether fallbacks are used at all stays one setting. The percentage at which an account hands over is set for each agent, because their plans differ.

- [ ] **AC-THRESH-01 — The threshold option holds one percentage for each agent.** On Model defaults, **Use the fallback** offers **Never**, **When an account reaches its threshold** and **Always use configured fallbacks**. Choosing the second shows one percentage for each agent installed on this computer, beside that agent's plan and its highest reading now. Each is 95 until the person changes it, whatever plan its account is on, and belongs to the agent, whichever account is signed in to it (THRESH-001). A percentage is saved for what is in view (AC-VIEW-02).
  - Replaces in part: AC-ROUTE-01 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (one percentage for each agent in place of one threshold, and the second setting's name; the rest remains).
  - Superseded in part by: AC-MODELS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the groups, the names of the choices, and one percentage for each provider the table names, not for each agent installed; the rest remains)

- [ ] **AC-THRESH-05 — A percentage that isn't valid, or is already reached, says so.** A percentage is a whole number from 1 to 100; one that isn't says so and isn't saved. One at or below the agent's highest reading says the agent's next launch may go to a fallback.

- [ ] **AC-THRESH-02 — Each choice is measured against its own agent's threshold.** When Kiln decides where an activity launches, AC-ROUTE-01's threshold rules apply to each choice in order with the threshold of that choice's agent. With Claude Code at 95 and Cursor CLI at 80, a first choice on Claude Code reading 90% keeps the activity, and a fallback on Cursor CLI reading 82% is skipped.
  - Replaces in part: AC-ROUTE-01 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (which threshold a choice is compared with; the rest remains).
  - Replaces in part: AC-USAGE-01 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (Cursor CLI's limits are compared with Cursor CLI's own threshold; the rest remains).
  - Superseded in part by: AC-THRESH-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (with In parallel chosen, the figure each choice is measured against; the rest remains).

- [ ] **AC-THRESH-03 — A threshold saved before this change keeps its meaning.** After the upgrade, the one percentage that was saved, in the defaults or in a PRD's own settings, is every agent's threshold there. Nothing else that was saved changes.
  - Superseded in part by: AC-LIMIT-03 in `docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md` (a single threshold saved before thresholds were set for each agent carries over to Claude Code, Codex and Cursor CLI, not to Antigravity CLI, which starts at 95%; the rest remains).

- [ ] **AC-THRESH-04 — Every place that names a threshold names the right account's.** Where Kiln says a limit was at or above a threshold, such as the card of an activity that started on a fallback, the forecast on the next activity's row, a phase's details and the terminal's line, it names the threshold of the account that limit belongs to.
  - Superseded in part by: AC-THRESH-02 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (with In parallel chosen, which threshold is marked, compared and named; the rest remains).

### Call the choice what it is

Only the three phase tiers are recommendations. The audits and the other rows are simply the person's choice for that work.

- [ ] **AC-NAME-01 — "Recommended model for each phase" becomes "Model for each kind of work".** Every place Kiln names that choice uses the new name, wherever it appears: on any page, a PRD's own page and settings included, in what the commands print and their help, and in the guide. "Recommended" stays only on the Phases group's line (AC-DEFAULTS-02). A script or bot that selects the choice with today's command option, or reads the value Kiln stores and prints for it, keeps working.
  - Replaces in part: AC-MODE-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the name of the first choice; the rest remains).
  - Replaces in part: AC-MODEL-03 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the choice named Recommended model selection is Model for each kind of work; the rest remains).
  - Superseded in part by: AC-MODELS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the groups, the names of the choices, and one percentage for each provider the table names, not for each agent installed; the rest remains)

### Do the same from a terminal

A script or a chat bot can see and set what a person can.

- [ ] **AC-CLI-01 — The accounts and the thresholds have commands.** The command that reports a run's accounts reports every signed-in account as the Accounts card shows it: its tag, identity and plan, each limit with its percent used and reset or that it is unknown, its threshold, how it is billed and when it was read. Its refresh option rereads all of them. The Model defaults commands print each agent's threshold and can set one agent's. Setting the threshold without naming an agent sets every agent's, as it does today.
  - Replaces in part: AC-CLI-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the commands also cover each agent's threshold; the rest remains).
  - Replaces in part: AC-ACCOUNT-01 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (the account report covers every signed-in account, Cursor CLI included, with its tag, threshold and billing line; the rest remains).

### Explain it where people install Kiln

- [ ] **AC-GUIDE-01 — The public guide describes the Accounts card, the thresholds and where settings are changed.** Kiln's installation and usage documentation, and its command line guide, describe the Accounts card and what an account the run doesn't use shows, and say that each agent has its own threshold and how to set it in the browser and from a terminal. They say that how models are picked is changed on Model defaults, that the switch there chooses between every PRD on this computer and this PRD only, and that a change there is saved as it is made. They use the name Model for each kind of work, and no longer describe a Save button or a switch on a PRD's page.
  - Superseded in part by: AC-GUIDE-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (one PRD's models are changed on its Models tab, with no switch on Model defaults; the rest remains)

## Design to Build

The mockups start from a prototype the owner approved on 2026-12-04 and carry the changes the owner asked for when reviewing them the same day. The owner approved them as drawn. They are drawn evenly only where this change is; the pages around it are copied from Kiln so they read true.

**Design.** These are built in the mockups' arrangement, on the screens named:

- The Accounts card: every page of a run that AC-ACCT-01 covers (mockups 1 to 4, and 10 A to D and K).
- The Accounts card with every account in full: Model defaults (mockups 5 to 8).
- The Models card with its two labelled settings and its one link: every page of a run that AC-MODELS-01 names (mockups 1 to 4, and 10 E and F).
- The Model defaults table's two groups and one-button cells, the agent options in the editor with their usage, Remove inside the editor, and the threshold option with one percentage for each installed agent: Model defaults (mockups 5 to 9, and 10 H).
- The same agent options under One model for everything: Model defaults (mockup 11).
- The panel with the switch for which settings are shown and saved, and its line saying a change was saved: Model defaults (mockups 5 to 9, 11 and 12, and 10 I).
- Restore Kiln's defaults asking first: Model defaults (mockup 10 J).
- The button back to the PRD at the foot of the page: Model defaults (mockups 5 to 9, 11 and 12).
- The agent options with their usage: also the picker that Change opens in the plan (mockup 10 G).

**Context.** These stay as Kiln has them:

- On a run's page: the header, the current phase's card, the phase plan, the Pause card and every card the mockups don't draw.
- The rest of Settings for this PRD on a running or paused page, and Change on each activity in the plan.
- On Model defaults: the page's title, Model defaults, now in either view (AC-VIEW-01), the button back to the PRD at the top, the two ways to pick models apart from the first one's name, each row's name and description, the model and effort controls and Cursor's model search inside the editor, and which agent a position may hold.
- Kiln's colors, type and the style of its controls.

Every account, percentage, reset, credit balance, model name and phase in the mockups is invented. The thresholds drawn (95, 95 and 80) are an example of what a person might set; each agent's starts as AC-THRESH-01 says.

## Out of Scope

- The accounts on the home screen. They show on a run's pages and Model defaults only.
- Any change to a run's page beyond the Accounts card, the Models card, the picker that Change opens, and the wording, buttons and audit rows that AC-THRESH-04, AC-MODELS-03 and AC-ACCT-06 change elsewhere on it. The header, the current phase's card and the phase plan otherwise stay exactly as they are.
- The "Signed in now" panel a usage-limit wait shows. It belongs to Kiln Usage Limit Recovery and is unchanged.
- The "Spending for this execution" card. Kiln Home Status and Navigation already removes it.
- A dollars-left figure for Cursor CLI. Kiln reads a percent used, not a balance.
- A threshold for each signed-in account, plan or limit. A threshold belongs to the agent (THRESH-001).
- Any change to which limits count for a model, when a launch decision reads usage, what an unknown reading does to that decision, or what the billing rules allow.
- Any change to the commands that set how models are picked for one PRD, apart from a PRD following the defaults again (AC-VIEW-07), the Audits row's first choice, saved for one PRD, reaching its audits (AC-MODELS-03), each agent's threshold (AC-CLI-01) and the name Model for each kind of work (AC-NAME-01). Otherwise they keep working as they do.
- Building this before Kiln Home Status and Navigation merges. This change starts from that one's cards, so it goes to the technical design's Delivery section, "Before the build".
