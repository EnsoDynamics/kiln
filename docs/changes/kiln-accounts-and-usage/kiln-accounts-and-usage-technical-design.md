# Technical Design: Kiln Accounts and Usage

**PRD:** [Kiln Accounts and Usage](kiln-accounts-and-usage-prd.md) · **Decisions:** [assumptions](kiln-accounts-and-usage-assumptions.md) · **Design references:** the twelve mockups the PRD links · **Extends:** the technical designs of [Kiln Model Modes](../kiln-model-modes/kiln-model-modes-technical-design.md), [Kiln Cursor CLI and Ordered Fallbacks](../kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md) and Kiln Home Status and Navigation (`docs/changes/kiln-home-status-and-navigation/`, built on its own branch)

## Overview

Most of this change is how two screens are laid out. Five things carry the design underneath them:

- **An account reading for every installed agent.** Sign-in, plan, usage and billing are read for each agent whether or not the run needs it. An agent the run doesn't need, and Cursor CLI's usage, are read on the schedule only while a page is connected, and on Refresh. Whether the run needs an agent still decides everything a reading can hold or stop, a billing read in flight included (§Account Readings).
- **One entry per account, built in the snapshot.** An entry joins an agent's account reading to the billing card Kiln Home Status and Navigation already builds, and takes its tag from the in-use or next activity's positions as the route preview and the launch read them (`routesFor`), or from the place a started activity launched from when the settings in force don't list its agent. The lead entry, the account that activity runs or will run on, comes first. The page and `kiln account` read the same entries (§The Accounts Card).
- **A threshold for each agent, looked up in one place.** The launch rules are unchanged; each choice is measured against its own agent's threshold, and every sentence that names a threshold beside a limit names that limit's agent's (§Thresholds).
- **A change is one small save.** Model defaults keeps no draft. Each control sends the one thing it changed, to the defaults or to this PRD's own settings, and no save writes two files (§Model Defaults).
- **A PRD returns to the defaults in the save itself.** The comparison that today follows only a choice on a PRD's page runs after every save for one PRD, from the page and from a command alike, and compares only what the page shows (§Model Defaults).

No new service, repository, database or dependency.

## Existing Code

**Posture: Preserve**, by default; nobody stated one. Kiln is released, and the account and billing cards of Kiln Home Status and Navigation are built. What those cards and the Models block look like changes on the screens the PRD's Design to Build section names, which are all the screens that show them. The "Signed in now" panel of a usage-limit wait keeps its look (PRD, Out of Scope).

- **Reused:** each agent's reader and its five-minute schedule; Cursor's passive account read and its usage read in a disposable terminal; the billing readings, `billingCards[]` and `POST /api/billing/approval`; the route preview behind the forecast and `model.choices[]`; the launch rules with their usage verdict, counted limits and highest-reading rule; the settings reader, `saveSettings`, the state-root lock, the comparison of a PRD's settings with the defaults, and `useDefaults`; `POST /api/metadata/refresh`; the row editor with Cursor's model search; the once-a-second read of the settings files' revision; the engine's `isNeeded`, which billing's `pending` now counts by.
- **Switched off:** the page's draft, Save bar and leave-page prompt; the `choose` body; the write of two settings files in one save; the account panels, billing panels and Models block controls on a run's pages.
- **Kept, and not visible from the code alone:**
  - A launch decision takes its own fresh reading, never a scheduled one.
  - A launch keeps the decision it saved, with the threshold recorded in it.
  - Cursor's usage read needs `tmux`; without it Kiln takes no reading.
  - Only two Cursor models name a pool today (`cursorModelMeter`); any other Cursor model has no meter, and its launch reads its usage as unknown.
  - A settings file holds only what the person set.
  - A Kiln that meets a settings file of a newer schema refuses it with "update Kiln" and offers no Restore over it.

## Architecture

### Workload Type and Starting Point

The existing local TypeScript application: the engine, its loopback server, the Svelte view and the `kiln` command line. Patterns come from this repository.

### Storage

Model defaults and a PRD's own settings move to schema 5 for the thresholds (§Interfaces, Settings files). Nothing else is stored: the PRD record and the session record are unchanged, and account readings stay in memory.

### Dependencies

Claude Code, Codex and Cursor CLI, through their existing adapters and passive reads. No reading added here sends a model request.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Which accounts Kiln reads | Every installed agent's account reading: sign-in, plan, usage and its billing reading for no particular model. Readiness, the launch checks and the model-specific billing readings stay tied to the agents the run needs | AC-READ-03 reads every account and forbids that reading from holding Start, stopping a run or moving a launch. The holds and stops keep reading what the run needs, and a billing read in flight holds them only when its agent is needed (§Account Readings, The schedule) |
| When an account the run doesn't need is read | On the existing schedule while a page is connected to this Kiln, at once when a page connects and the reading is older than the schedule's interval (as is Cursor CLI's when the run needs it), on Refresh, and on `kiln account --refresh` | AC-READ-03 asks for it "wherever the Accounts card shows". Every run is a Kiln of its own, so reading every account in every idle run would multiply provider reads and Cursor terminal sessions by the number of runs open |
| Cursor's usage reading | One reading per account, not per model: both pools with their percent, the cycle's reset day and the on-demand setting, from one panel read. A model's meter is its pool's row of that reading. The reading joins the five-minute schedule while a page is connected, needed or not; the model catalog stays off it | AC-READ-01 shows both pools whatever the run chose, and AC-NEXT-02 applies the launch rules to the latest readings, which a reading taken only at Start and at launches can't supply. A page is the only reader of a scheduled Cursor reading, so with none connected the terminal sessions aren't spent. One read also serves every model on the account |
| A reading that failed | The entry's limits come from the latest attempt. When it failed, each limit reads Unknown, and the entry says when it failed and when the last good reading was | AC-READ-02. A kept percentage beside a failure would read as current |
| What an entry is | One per installed, signed-in agent, and one per agent the run needs that can't be used. An installed agent the run doesn't need has an entry until a read says it is signed out: before its first read, its usage is `unknown` with no read time; after a read that failed, it is `unknown` with `failed`, and it keeps the identity and plan of its last good reading if it has one. A needed agent that is signed out is the entry with a `problem` the PRD keeps. An agent whose billing readings name more than one payer has an entry for each billing card, with the limits on the entry whose payer its account reading names (§The Accounts Card, Tags and order) | The PRD's account is what an agent is signed in to. AC-READ-02 needs an account whose read keeps failing to stay on the card, so an entry doesn't wait for a good read; every reader already tells signed out apart from a failed read. The billing card's key is already the agent and its payer, so the warning of AC-PAY-01 stays with the account that pays |
| Where a tag comes from | The subject's ordered positions from the settings in force, as the route preview and the launch decision read them (`routesFor`): position 0, then positions 1 and 2, the fallbacks listed only while the fallback setting lets that activity use them. A started activity's positions are read the same way, except that when the agent it continues on holds no position under the settings in force, that entry takes the place its saved launch decision launched it from, and an entry holding that place now is tagged as if it held none (§The Accounts Card, Tags and order). Then whether the run needs the agent at all | AC-ACCT-02. A fallback has a place exactly when `routesFor` lists it, which is "while the fallback setting lets that activity use it"; the one exception is AC-ACCT-02's own: a started activity keeps the place it started on, since it runs only on what it started on |
| What happens next (AC-NEXT-02) | The same route preview for the next activity that hasn't started. It runs once with that account's limits taken as below its threshold, to decide whether the line names what happens next at all (NEXT-001), and for "close to its threshold" once more with that account's limit taken as past it. When that activity holds a recovering attempt or a held launch decision, that pick stands and no preview runs. The line reads the highest limit counted for one model (§The Accounts Card, The limit the line reads) | The line must name the agent the launch rules would give, so it comes from those rules and not from the saved order; a pick already made is the one Resume uses |
| Which limits are marked, and the headline | One module with no file access, holding the counted-limits rule the launch decision calls, run by the server for a run's pages and by the page on Model defaults. The snapshot carries each limit's own fields that rule reads, so the server resolves no scope for the page (§Model Defaults) | AC-VIEW-05 makes the marks on Model defaults follow the settings in view, which can differ from the settings the run is on. AC-DEFAULTS-04 recomputes the headline as the model changes in the picker. The rule can't stay where it is: `launch-decision.ts` imports values from the records module, which reads files, so the page's bundle couldn't carry it |
| Where thresholds live | `fallback.thresholds`, by agent, in both settings files, holding only the agents the person set. An agent not held reads 95 | AC-THRESH-01 and THRESH-001: the threshold belongs to the agent, in the defaults or in a PRD's own settings |
| The settings schema | Raised to 5 on the first write by this version. Schema 4, which Kiln Preflight and Pull Request Models introduced, and older are read without being rewritten | A Kiln at schema 4 reading `thresholds` would call the file unreadable and offer Restore over it, which would erase every setting. Its rule for a newer schema makes it refuse the file and say to update Kiln instead, with no Restore |
| The threshold a saved decision names | The threshold of the agent the recorded limit belongs to. The record keeps its one number | AC-THRESH-04. A decision saved before this change recorded the one threshold, which was that agent's then, so nothing migrates |
| The shape of a save from the page | One request per change, holding only what that control changed, applied under the state-root lock to the settings as they are then. The page sends no revision. Saves run one at a time, in the order they are made; a threshold's save carries only its own agent's percentage and disables no control (§Model Defaults, A refused save) | AC-VIEW-02. A request that names only what the person just set has no older page state to write back, which is what the revision guarded. A threshold's field is left by moving to another control, which must take the focus or the press |
| A threshold being typed when the page is left or its view switched | Saved first: the action waits for that save's answer. When it is refused, the action doesn't go ahead: the field shows the settings as last read and the status line the reason, so the next press acts. One that fails the page's check is dropped and the action goes ahead (§Model Defaults, A refused save) | AC-VIEW-03: nothing is left unsaved. The switch clears the reason and leaving removes it, so an action that went ahead past a refused save would lose the change unseen |
| A save for every PRD | Writes Model defaults and nothing else | AC-VIEW-02 and AC-VIEW-04: a PRD with its own settings keeps them. No save is left that writes two files |
| When a PRD returns to the defaults | After every save for one PRD, in `saveSettings`: when what the page shows of its own settings then reads the same as the defaults (VIEW-005), they are removed | AC-VIEW-07 covers the page and the commands. Both already save through that one function |
| The mode's command option (NAME-001) | `kiln model-defaults mode --each-kind-of-work`, with `--recommended` a second spelling of it. The stored and printed value stays `recommended` | AC-NAME-01 keeps scripts and stored values working, and the help and the guide name the choice Model for each kind of work, so the option they document carries that name |
| `threshold` in command output | `fallback.thresholds` always. `fallback.threshold` stays only while every agent's is the same | A bot reading the one number keeps reading it until the person sets agents apart, and never reads a number that is wrong for one of them |
| The one Refresh | The existing `POST /api/metadata/refresh`, which now rereads every installed agent in full: sign-in, usage, billing and model lists, all agents' reads started together. The page's Refresh waits for every read; `kiln account --refresh` runs the same Refresh, waits at most 30 seconds and answers from the snapshot as it stands (§Command line) | AC-ACCT-06 and AC-DEFAULTS-01 want one control on both screens, and the route already covers the agents the run needs. Each read has its own timeout of 5 to 120 seconds, so a full Refresh can't be relied on to finish inside the command's 35-second limit, even with its reads run together |
| What the heading's Reading covers | Only reads a Refresh started, from the page or from `kiln account --refresh`. A scheduled, on-connect or launch read leaves the heading and Refresh as they are, and a Refresh pressed during one joins it (§The Accounts Card, Refresh) | Every account, and Cursor's terminal read of about 20 seconds, is on the five-minute schedule while a page is connected, so a heading that followed every read would lose Refresh and flip to Reading usage for part of every cycle |

## Account Readings (AC-READ-01 to 03)

An **account reading** is what Kiln last read of one agent's account: who is signed in, the plan, each limit, the credits or on-demand setting, and the billing reading taken for no particular model. Claude Code's and Codex's come from the reads they make today. Each reading carries when its last attempt finished and, when that attempt failed, when the last good one was.

**Cursor CLI.** The disposable-terminal read returns the account's whole panel as one reading:

```
CursorUsage:
  pools:     [ { pool: "cursor_models" | "other_models", percent: number } ]
  resetsOn?: date            the cycle's reset day as the panel names it: a day, no time or zone
  onDemand:  { state: "off" | "on" | "unknown", limit?: string }
  observedAt
```

It is taken when the account's passive checks pass, whatever models the run chose, and is bracketed by the same account reads as today, so a sign-in that changed during the read yields no reading. Each pool is a limit of the account, scoped to its pool: `scope: { by: "pool", name }`. The rule that says which limits count for a model gains Cursor's existing mapping from a model to its pool, so the launch decision and the per-model `meter` read the pool's row of this reading, current until it is older than the schedule's interval plus two minutes (The schedule), and decide as they do today. A Cursor model that mapping doesn't name draws on no pool: its launch reads its usage as unknown, as today, and the picker's headline for it says its usage is unknown (AC-DEFAULTS-04). A panel in the older layout, whose rows name no pool for a model, gives no pool readings, and both pools read Unknown with that reason. Without `tmux`, both pools read Unknown and the entry says Cursor's usage needs `tmux`.

Cursor's account reading is held by Cursor's agent reader, where Claude Code's and Codex's are, so the entries, the forecast and the launch rules read every agent's limits from one place and not from a billing reading's meter, and `kiln account --refresh` names Cursor in `provider_unavailable` by the same check as Claude Code and Codex (§Command line). The panel read sits beside `inspectCursor` and runs its passive checks, so one set of rules decides when the panel is read. A launch still takes its own fresh, bracketed read (AC-READ-03); its panel is parsed whole and, when the signed-in account is unchanged, replaces the account reading as a scheduled read does. Whichever attempt finished last is the reading, and an entry shows only that reading. A launch refused for its model reads no panel and leaves the reading alone.

The reset day is new to the reading: today's read parses none. It is shown only; Cursor's reset never schedules a recovery or a wait's end.

**A limit's state** is one of three: read, with its percent; Unknown, when the latest attempt failed or the reading couldn't be tied to the signed-in account; Not reported, where the provider reports no figure for this plan, by the rules that say so today. Unknown and Not reported never carry a percent or a meter.

**The schedule.** An agent the run needs is read as today: Claude Code and Codex every five minutes whether or not a page is connected. Cursor CLI's usage has no schedule today; its panel read joins the five-minute schedule only while a page is connected to this Kiln, whether or not the run needs Cursor, because a page is the only reader of a scheduled Cursor reading: the card, the line of AC-NEXT-02, the forecast and the heads-up, all of which treat a Cursor reading as unknown once it is older than the schedule's interval plus two minutes, the longest a panel read can take: a reading is timed when its panel is captured, partway through the read, and the next one lands only after a whole read, so a limit of exactly the interval would read Unknown at the end of every cycle. Claude Code's and Codex's readings are not timed out this way; they read as unknown only when a reread fails. Any other installed agent has its account reading taken on the same schedule while a page is connected, and at the moments the decision table lists. When a page connects, every account whose reading is older than the interval, Cursor's included, is read at once. A launch decision takes its own fresh reading whatever the schedule did. A wait whose fallback is Cursor can end on it from a scheduled reading only while a page is connected; with none, it ends on Cursor as today, and the launch that ends it decides on readings taken for it. A new Cursor account reading runs the same wait check as a Claude Code or Codex reading: one taken after the refusal whose forecast names the fallback ends the wait, under the same holds (a missing folder, a billing hold, a stop or a check in progress). Nothing reads the account reading of an agent the run doesn't need except the entries, the forecast and the picker: the needed agents, the Start reasons, the stops, the waits and the launch decision are computed from what the run needs, as before. A billing read in flight for an agent the run doesn't need holds nothing either. `BillingAuthority` keeps each request's target with it while it is in flight, and its `pending` counts only requests whose agent the run needs, by the engine's `isNeeded`, checked when `pending` is read: with nothing in flight it is false without asking, and otherwise it asks for the needed agents once per read. `isNeeded` is built on the route computation, which reads each choice's billing for its launch verdict and the account it names. That computation (`latestUsage` and the fallback's readiness check) reads billing through a view of one target that carries everything `forTarget` returns except `pending` and `canApprove`, neither of which a route reads. `forTarget` is that view with the two added, so reading `pending` never reads `pending` again. The needed agents are not recomputed without billing: the list of unfinished activities depends on billing too, since a planned preflight is listed only when its forecast agent, which a billing reading can move to a fallback, has the preflight skill. Documents found's Start hold, `canApprove` (the acceptance of AC-PAY-01), continuation availability and the fallback warning keep reading `pending` unchanged, so a request holds as soon as its agent becomes needed, one already in flight included. `forTarget`'s view reports `pending` when that count is true or its own target's request is in flight: an entry for an agent the run doesn't need shows that it is checking and disables its own controls during its own read, without holding anything else. `pending` stays one count rather than one per target because a needed agent's view carries only its first route's billing, so a per-target count would stop holding Start during a reread of its second route.

## The Accounts Card (AC-ACCT-01 to 06, AC-NEXT-01 to 03, AC-PAY-01)

The snapshot gains `accounts` (§Interfaces, Snapshot). The run's pages render it in place of the account panels, Documents found's account lines and the billing panels. `billingCards[]` stays in the snapshot for the commands, and each entry carries its card.

**Tags and order.** The subject is the activity Home Status already marks in use: the one in Needs you, else the one waiting, else the one Kiln is implementing, else the first unfinished activity (`inUseAgent`). When one of the first three exists, the agent it runs on is In use now; any position it also holds gives way to In use now. With none (a run paused between activities, or held at the restart review), the subject is the first unfinished activity and no entry is In use now; its position 0 is First choice. An activity held by Pause now is in Needs you (its feature state stays `needs_you`, Kiln Pause Now), so it is the subject and its agent is In use now. The **lead entry** comes first: the In use now entry or, with none, the entry of the agent the subject will run on (`forecastAgent`): the agent its started session ran on, else its held launch decision's, else its recovering attempt's, else the route preview's. It keeps its own tag, so under Always use configured fallbacks it is Fallback 1, or Fallback 2 when Fallback 1 isn't ready, and the First choice entry follows it; with nothing started, `forecastAgent` is the preview's pick. An activity interrupted on Fallback 1 and held at the restart review likewise leads with Fallback 1, where Resume continues it. The other entries are ordered by tag as the PRD's table lists them, then by agent; when there is no subject or no agent for it, there is no lead entry and that order is the whole order. An agent the run needs but that holds no position for the subject is Used later. One the run doesn't need is Not used by this run. When the agent the subject continues on (its started session's or recovering attempt's) holds no position for it under the settings now in force, its entry takes the place the saved launch decision launched it from: Fallback 1 or 2 when that decision used that fallback (`launch.fallback.slot`), else First choice. Any entry holding that same place under the settings now in force is tagged as if it held none (Used later or Not used by this run), since a started activity runs only on what it started on (Kiln Phase Model Tiers AC-PICK-04). The lead entry is never Used later or Not used by this run. An agent with more than one entry has them together and all carry its tag. Its first is the account's entry: the one whose payer its account reading names, carrying the limits, `headline`, `threshold`, `failed`, `next`, `handedOver` and `switchAccount`, and only it can be the lead entry. Its other entries follow it directly, the lead's included, in the order of `billingCards[]`; each has no limits, and its `usage` is `separate` when its card bills outside a subscription and `unknown` otherwise. When no card names the account reading's payer, the account's entry has no card and every card of the agent is an entry after it. Two cards for one agent come from billing readings that name different payers, such as readings either side of a sign-in change.

**Full and one line.** An entry tagged Not used by this run is sent whole and drawn as one line from its `headline`: the highest reading, by the rule the launch decision uses to pick the limit it records. Show usage and Hide usage are the page's own state. An entry billed outside a subscription is drawn in full while its billing card carries the warning (the card's `separate`, present when an unfinished activity would use the route or a billing hold names the agent; AC-BILL-03), and its `usage` says why it has no limits. One tagged Not used by this run whose card carries no warning is one line like any other, saying the account is charged separately (AC-ACCT-04).

**Limit names (AC-ACCT-03).** The card names each limit with its own map, applied where `accounts` entries are built. The readers' `label` field and the refusal-type labels are unchanged, so the usage-limit wait, its "Signed in now" panel, and every sentence `limitSentence` builds keep today's wording (PRD, Out of Scope). Claude Code's rows are named from their kind: `session` is "5-hour", `weekly_all` is "Weekly", and `weekly_scoped` is "Weekly · <name>". Codex's rows are named from their window, `durationMinutes` 300 as "5-hour" and 10080 as "Weekly", followed by " · <model>" when the row has a `limitName` or `modelSlug`; a row with any other window keeps the reading's label. Cursor's pools are "Cursor models" and "Other models". The headline, `next.limit` and `handedOver.limit` use the same names. Saved records, launch decisions and the readers' fields keep the labels they hold today.

**Threshold marks (AC-NEXT-01).** While the fallback setting is in force at a threshold, each entry with a read limit carries its agent's `threshold`, and each limit carries `past` when it is at or above it. Under Never, Always or one model no entry carries a threshold. `near`, at 80% or above, is unchanged.

**What happens next (AC-NEXT-02).** Only the lead entry carries `next`. The next activity is the first that hasn't started. Under the threshold setting, `next` carries `to` or `stays` only when the route preview, run for that activity with this entry's limits taken as below its threshold, starts it on this entry's agent (NEXT-001). When the next activity holds a recovering attempt or a held launch decision, its pick is that attempt's or decision's agent (`forecastAgent`), not the preview's, and no preview runs for it: `next` carries `stays` when that agent is this entry's, whatever this entry's limits read, which is the condition holding. When the activity starts elsewhere, its start is unknown (the heads-up names nothing then), or no activity follows, `next` carries `close` or `past` with no `to` and no `stays`, and the line is its first sentence alone.

| The fallback setting | The limit the line reads | `next` |
|---|---|---|
| At a threshold | At 80% or above, below the threshold | `close`; when the condition above holds, with the agent the preview gives the next activity once this account is past its threshold, or that it stays |
| At a threshold | At or above the threshold | `past`; when the condition above holds, with the agent the preview gives the next activity now, or that it stays |
| Never, Always, or one model | At 80% or above | `close_to_limit`: today's line |

**The limit the line reads.** `next.limit`, and whether `next` is `close` or `past`, come from the highest of the lead entry's read limits that count, by the launch decision's own rule (`countedFor`, with the recorded-limit rule on a tie), for one model on the lead's agent: the next activity's model there when the condition above (NEXT-001) holds (its attempt's or decision's model when it holds one), since that launch is the one the line forecasts; otherwise the model the subject runs or will run on there (the In use now session's, else `forecastAgent`'s). The second preview, for `close`, takes that limit as past its threshold. A limit that counts for neither model sets no `next` state, though its meter still carries `past` (Threshold marks): a mark describes one meter against its agent's threshold, the line describes a launch, and a launch reads only counted limits. So the line says `past` only when a meter in its entry is marked past and, apart from a pick already made (a recovering attempt or a held launch decision), says the next activity stays only when its fallback can't be used. `close_to_limit`, under Never, Always or one model, keeps today's per-limit line.

**A fallback in use (AC-NEXT-03).** When the subject's started session (§Tags and order) began on a fallback because a limit was at or above a threshold, as the decision saved with that session records, the entry of that limit's agent carries `handedOver` with `started: true`: the activity and the agent it started on. The limit is looked up in the entry's current reading. A decision taken on readings records the reader's label, which names one row. When a row of that agent has that label, it is the limit: while it carries `past` (Threshold marks), `handedOver` carries it under the card's name (Limit names) with its reset, and the line says it is past its threshold until that limit resets; once it no longer does, the line says only which activity started on which agent. Some recorded labels name no row: Codex's "ordinary usage blocked" or "one automatic attempt used", and the sentence a decision records when it is taken again after a provider refused a choice before any work. With such a label, the limit is the highest of the entry's limits that carry `past` and count for the first choice's model the decision records, by the launch decision's own rule (`countedFor`, with the recorded-limit rule on a tie); with none, the line says only which activity started on which agent. A decision taken again after a refusal sets the line like any other: the first choice gave way at its limit, and the line claims past only from the current reading. The decision is the one the activity's card takes its fallback facts from, so the line holds in every later session of the activity, and while it waits or needs the person. Only a decision whose fallback is used and that records a limit sets it; under Always use configured fallbacks the decision records none, so no entry carries the line. While no entry is In use now and the subject hasn't started, the heads-up sets it instead (NEXT-002): when `headsUp()` names the subject, the first choice's entry carries `handedOver` with the limit found as above from the heads-up's recorded limit, that limit's reset, the heads-up's agent and `started: false`, and the page writes "starts" where it writes "started". The heads-up names no activity whose start is unknown, that holds a recovering attempt, or that has a launch under way, so the line never promises a start Resume won't make. The lead entry and its `next` are unchanged.

**Details and separate charges (AC-ACCT-05, AC-PAY-01).** An entry's billing line comes from its account reading, not the billing card's line: the plan, then the credits or on-demand setting where the account has them. For Cursor CLI that is on-demand spending off, or on with its monthly limit, whether or not the run uses Cursor. After a failed attempt, the line keeps the last good reading's on-demand setting, as mockup 10 A shows; with no good reading yet, it says Kiln couldn't read it. Details, the warning, the activities that wait on the choice and the acceptance are the entry's billing card, unchanged in content and in what the acceptance posts, so an unused Cursor's card, read for no particular model, stays billed Unknown there. The line on how to switch accounts shows in the lead entry alone (`switchAccount`), on the page that shows it today: the Paused page, where no entry is In use now, so the lead is the account the subject runs on, whether it is the next to start or the interrupted activity Resume continues.

**Refresh (AC-ACCT-06).** `accounts.readAt` is the oldest of the entries' `readAt`, so the heading never claims a fresher reading than its oldest entry, and it is absent when no entry has an attempt. `accounts.reading` is true while any read a Refresh started, from the page or from `kiln account --refresh`, is in flight. The heading then shows Reading usage in place of the read time and Refresh (mockup 10 B) until those reads all finish; the page's Refresh sets them no deadline. A scheduled, on-connect or launch read leaves the heading and Refresh as they are; a Refresh pressed during one joins the reads already in flight and starts the rest. Refresh is also unavailable while the page isn't connected and, on Model defaults, while a save other than a threshold's is in flight, as the page's other controls are (§Model Defaults, A refused save). Documents found's Start hold keeps its own reason while a needed agent or its billing is being read, unchanged. Every message that names Recheck billing, Refresh Codex information, Refresh Cursor information, Refresh agent information or Refresh models names Refresh in the Accounts card instead.

## Thresholds (AC-THRESH-01 to 05)

**In force.** One lookup gives an agent's threshold from the settings in force, and nothing while the threshold setting isn't in force. The route preview, the launch decision, the marks and the wording all read it.

**Launching (AC-THRESH-02).** The rules of AC-ROUTE-01 are unchanged. Each choice in the ordered list is read against its own agent's threshold: the first choice to decide whether the list opens, each fallback to decide whether it is skipped. Where Codex stands in for a missing Claude Code as the effective first choice, Codex's threshold applies.

**Wording (AC-THRESH-04).** A decision records the limit that opened the list and the threshold of that limit's agent. A skipped choice's reason carries its own agent's threshold when it is written. The card of an activity that started on a fallback, the forecast on the next row, a phase's details and the terminal's line read those records, so each names the right account's threshold with no rule of its own.

**Carried over (AC-THRESH-03).** A settings file of schema 4 or older is read through its existing upgrade rules, then its one threshold becomes every agent's, set where the one was set. The first write stores them by agent.

**On the page (AC-THRESH-01, AC-THRESH-05).** The option lists each installed agent with its plan and highest reading from the entries. A percentage is checked on the page and again by the save, which refuses one that isn't a whole number from 1 to 100. The notice for a percentage at or below the agent's highest reading is advisory, and the percentage is saved.

## Model Defaults (AC-VIEW-01 to 08, AC-DEFAULTS-01 to 05, AC-MODELS-01 to 03)

**Two views of two files.** Every PRD on this computer shows Model defaults. This PRD only shows the settings in force for the PRD: its own, or the defaults with the line saying it follows them. The page opens on the view the snapshot's `settings.models.source` gives (AC-VIEW-06) and reads the view it shows.

**Saving.** A change goes to the view's target:

| In view | The PRD | The change goes to |
|---|---|---|
| Every PRD | Either | Model defaults |
| This PRD only | Follows the defaults | New own settings: what Model defaults holds as read then, with the change |
| This PRD only | Has its own settings | Its own settings |

After a save for this PRD only, Kiln compares what the page shows of the PRD's own settings with the same of Model defaults, each as it reads with Kiln's choices filled in (VIEW-005): the mode; while it is `recommended`, every row's positions, fallbacks included whatever the fallback setting (the page shows and edits them under Never too), and the fallback setting, plus each agent's threshold only while that setting is `threshold`; while it is `one_model`, the one model alone. A mode that differs is unequal. When they are equal the PRD's own settings are removed, a hidden threshold or one model with them, so a later switch to that setting shows Model defaults' value. The rule follows what the page shows rather than what a launch reads: under Never a launch reads no fallback cell, yet the page lets the person change one, and a rule that skipped them would drop that change. The answer says the PRD follows the defaults again (AC-VIEW-07) only when it had its own settings before the save. When it followed them already and the new own settings come out equal to Model defaults, they are removed the same way, and the panel says the change was saved and the PRD still follows your defaults, as in "✓ Saved. This PRD (Customer returns) still follows your defaults". Model defaults that can't be read equal nothing, so the PRD keeps its settings.

A setting changed to the threshold setting carries each agent's percentage shown, and a mode changed to one model carries the one model shown, as today. A cell's editor keeps its own state until Done or Cancel, and a threshold being typed is saved when its field is left. A cell's editor sends its one position, or its removal. When the agent picked already holds another position in the row, Done sends both positions in one save: this position takes the new choice, and the other takes this position's previous choice whole (agent, model and effort), so the two trade places. The server already checks the row as it stands after the whole change, so the swap passes and no row is saved with a missing fallback. An empty position being added has no previous choice to trade; its Done then refuses inside the editor, as a check made on the page does, naming the position that holds the agent. Both cells redraw from the save's answer. The switch, the buttons back, the Kiln mark and Use my defaults here drop a cell's editor left open, as Cancel does, and settle a threshold being typed as A refused save says, then act (AC-VIEW-03). The line saying where the last change was saved is the page's state, from the save's answer (AC-VIEW-08).

**A refused save.** Saves run one at a time, in the order they are made; a change made while a save is in flight is sent when that save has answered. While any save other than a threshold's is in flight the page's controls are disabled, as today. A threshold's save disables nothing, since the field is left by moving to another control, which must take the focus or the press. A threshold's save carries only its own agent's percentage. Each answer is handled on its own under the rules below, and a change waiting behind a refused one is still sent; the status line shows the latest answer. An answer that redraws the page leaves alone a threshold field holding text typed since its save began, so a refused threshold returns to the settings as last read only when nothing has been typed in it since. The switch, a button back, the Kiln mark or Use my defaults here, pressed while a threshold's save is in flight, waits for its answer, and doesn't go ahead if it is refused, as below. A refused cell keeps its editor open with the reason inside it, as a check made on the page does. Any other refused change (how models are picked, the fallback setting, the one model, a threshold, Use my defaults here, Restore Kiln's defaults) leaves the control showing the settings as last read. The status line shows the reason in place of "Saved" until the next change or until the view is switched (AC-VIEW-08). A 409 that carries `source` means a file can't be read: the page is replaced with that notice and its one write, as A file that can't be read says. Every other 400, 409 (such as an older Kiln still running), 422, 500 or failed request is a refusal under these rules.

A threshold being typed when the person presses the switch, a button back, the Kiln mark or Use my defaults here: one that fails the page's check (AC-THRESH-05) is dropped, and the action goes ahead. A valid one is saved first, and leaving the field for the press starts that save; if it is refused, the action doesn't go ahead: the field shows the settings as last read and the reason shows as above, so the next press acts at once.

**Cursor with no named model.** The One model editor holds Cursor with no named model on the page and saves nothing. This covers picking Cursor CLI, and choosing One model for everything on a Cursor-only install with no one model saved. Under the editor the page shows "Choose a named Cursor model to finish setup." Picking a named model saves the mode and the one model together, as today's first save does (AC-MODEL-07 of Kiln Cursor CLI and Ordered Fallbacks). The switch, a button back, the Kiln mark or Use my defaults here drops the held pick, as Cancel does for a cell's editor (AC-VIEW-03).

**Restore Kiln's defaults (AC-VIEW-04)** is a save for every PRD that clears the mode, the rows, the one model, the fallback setting and every threshold from Model defaults. The confirmation is the page's.

**A file that can't be read** is handled per view as today: over Model defaults the one write is Restore, and over a PRD's own settings it is Use my defaults here.

**The Accounts card and the picker (AC-DEFAULTS-01, 04, 05).** The page takes `accounts` from the snapshot and draws every entry in full with no tag, billing line or Details. It computes the marks from the thresholds in view, and draws none while the view reads Never, Always or one model. Each option in the picker shows its agent's headline. For the chosen agent the headline is the highest among the limits that count for the chosen model, by the launch decision's own rule, so the picker and a launch never disagree about which limit a model draws on. The page runs that rule itself: the module holding it takes a limit's `scope`, `modelSlug` and `limitName` as the reading holds them, the model, and the agent's model list, and the page passes `agents[].models`, the list the launch reads. Cursor's mapping from a model to its pool is part of the rule, read from the model ID, so the page needs nothing more. The module imports no value from a module with file access, so the page's bundle can carry it; `countedFor`, the recorded-limit rule and Cursor's mapping move into it, and the launch decision calls them there. The picker is one component, so Change on any activity's row opens the same options.

**The Models card (AC-MODELS-01 to 03).** One component wherever the Models block or card shows today. It reads `settings.models` for the two settings and the own-settings line. At a threshold, it lists the threshold of each agent whose entry isn't tagged Not used by this run and has usage limits: its `usage` is `read` or `unknown`, not `separate` (billed outside a subscription) or `none` (no account to read). The list follows the card's order and names each agent once. The number comes from `settings.models.fallback.thresholds`, not from the entry's `threshold`, which an entry carries only while it has a read limit (Threshold marks). So an account whose reading failed keeps its place in the list, as AC-MODELS-01 requires. It has one link and no controls. `settings.models.audits` stays in the snapshot for the commands and is drawn on no page. Each message that points to the Audits line names Model defaults with This PRD only in view, and Change on an audit's row once the run has started.

**The audits before Start (AC-MODELS-03, MODELS-004).** Before Start, the snapshot's planned rows include the Delivery audit and Test audit rows for each audit kind the routing expects, in the order a run underway shows them, where today they hold none until Start. Each carries its audit's `model`, with the choices and their standings that Kiln Home Status and Navigation gives every row (its AC-BILL-05), and no model controls, so it offers no Change. The planned pull request row still shows only in a run underway.

## Naming (AC-NAME-01)

"Model for each kind of work" replaces "Recommended model for each phase" in the view, the command output and help, the command contracts file and the guide. The stored mode, the snapshot's `mode` and the commands' `mode` field keep the value `recommended`.

## Interfaces

### Settings files

`<state root>/model-defaults.json` and `<PRD state directory>/model-settings.json`, schema 5:

```json
{
  "schemaVersion": 5,
  "fallback": { "use": "threshold", "thresholds": { "cursor": 80 } }
}
```

`thresholds` is keyed by agent ID (`claude_code`, `codex`, `cursor`), never by a display name; a key Kiln doesn't know makes the file unreadable, as any unknown field does. `fallback.threshold` is no longer written. Every other field is as schema 4 has it.

### HTTP

| Route | Contract |
|---|---|
| `GET /api/model-defaults` | As today, the settings in force. With `?view=every_prd`, Model defaults whatever the PRD has. The body gains `view`, `follows` (the PRD follows the defaults) and `fallback.thresholds`, each agent's with whether the file holds it. 409 as today, for the file the view reads |
| `POST /api/model-defaults` | `{ save: { target: "every_prd" \| "this_prd", changes: SettingsChange } }` or `{ useDefaults: true }`. 200 with the GET body for the target's view and `saved: { target, followsAgain?: true }`, `followsAgain` only when the PRD had its own settings before the save. 400, 409 and 422 as today. `choose` is no longer accepted, and `revision` stays optional for other clients |
| `POST /api/metadata/refresh` | Rereads every installed agent in full. Answers with `settings`, `agents` and `accounts` |

```
SettingsChange.fallback:  { use?, threshold?: 1..100, thresholds?: { [agentId]: 1..100 } }
```

`threshold` sets every agent's, as a command with no agent named does. `thresholds` sets only the agents it names and leaves the rest as the file holds them, so the page's save of one threshold carries that one agent. `restore` also clears every threshold.

### Snapshot

```
accounts:
  readAt?:   time            the oldest of the entries' readAt; absent when none has one
  reading:   boolean         any read a Refresh started, from the page or kiln account --refresh, is in flight:
                             true whenever an entry's reading is; a scheduled, on-connect or launch read alone never sets it
  entries[]:
    id, agentId, agent
    tag:        "in_use" | "first_choice" | "fallback" | "used_later" | "not_used"
    slot?:      1 | 2                                  with tag "fallback"
    subject?:   string                                 the activity the tag is about
    identity?, plan?
    problem?:   string                                 a needed agent that isn't signed in or can't be used
    usage:      "read" | "unknown" | "separate" | "none"
                                                       separate: billed outside a subscription;
                                                       none: no account to read, as a needed agent not signed in
    limits[]:   { label, state: "read" | "unknown" | "not_reported", percent?, resetsAt?, resetsOn?,
                  near: boolean, past?: true, scope?, modelSlug?, limitName? }
                                                       label: the card's name for the limit (§The Accounts Card,
                                                       Limit names), not the reading's label;
                                                       the reading's own fields the counted-limits rule reads,
                                                       copied unchanged; a Cursor pool is
                                                       scope: { by: "pool", name: "cursor_models" | "other_models" }
    headline?:  { label, percent, resetsAt?, resetsOn? }
    readAt?:    time                                   when the entry's latest attempt finished; absent before its first read
    failed?:    { at, lastGoodAt? }                    at is that latest attempt, so it equals readAt
    reading?:   true                                   a read a Refresh started for it is in flight
    threshold?: number                                 only while the threshold setting is in force
    next?:      { state: "close" | "past" | "close_to_limit", limit, activity?, to?: { agentId, agent }, stays?: true }
                                                       on the lead entry only; to or stays as What happens next says
    handedOver?: { started: boolean, activity, to: { agentId, agent }, limit?, resetsAt?, resetsOn? }
                                                       started: false while the heads-up names the
                                                       subject (NEXT-002); limit and its reset
                                                       only while that limit reads past its threshold
                                                       (A fallback in use)
    billing?:   the entry's billing card, as billingCards[] carries it
    switchAccount?: true

settings.models.fallback:  { use, thresholds: { [agentId]: number }, enabled, warning? }
                           thresholds holds every agent Kiln can run, from the settings in force,
                           with Kiln's 95 for an agent they don't set
```

Times are UTC. `resetsOn` is Cursor's reset day, shown as the panel gives it. The words of each line are the build's, held to the mockups.

### Command line

```
kiln account <PRD-path> [--refresh]
kiln model-defaults fallback [--never | --at-threshold | --for-everything | --on | --off]
                             [--threshold <1..100> [--agent <claude_code|codex|cursor>]] [--prd <PRD-path>]
kiln model-defaults mode (--each-kind-of-work | --recommended | --one-model …) [--prd <PRD-path>]
```

- `kiln account` keeps its fields and gains `data.accounts[]`: each entry's agent, tag, identity, plan, limits with percent and reset or their state, threshold, how it is billed, when it was read (`readAt`) and a failed reading's times. It comes from the live controller's snapshot. Without `--refresh` it reports the readings held: an account the run doesn't need that no page has caused to be read since Kiln started has `usage: "unknown"` and no `readAt`, and `--refresh` reads it. With no live controller the command answers from saved files as today, with no `accounts`.
- `--refresh` calls `POST /api/control/v1/account/refresh`, which runs the one Refresh and nothing after it: the route no longer reads billing a second time. The Refresh starts every installed agent's reads together: its sign-in and usage, its billing and its model list. Only billing for a route that the new model lists make reachable waits for those lists. Cursor's disposable-terminal read is taken once per Refresh, and every Cursor target reads its pool from it; a Refresh while reads are in flight joins them rather than starting more. The route waits at most 30 seconds, so that it answers inside the command's 35-second limit, then answers from the snapshot as it stands. Reads still running carry on and land in the snapshot as usual. An agent the run needs is named in a `provider_unavailable` error when its account or usage couldn't be read, or when its reread, or a billing read for one of its routes, is still running when the route answers; an earlier good reading still held never counts as read by this Refresh. An agent the run doesn't need that is still reading shows `reading: true` in its entry, and one that failed shows `failed`. Neither is ever a command error (AC-READ-03).
- `--threshold` with `--agent` sets that agent's. Without it, it sets every agent's. `--agent` without `--threshold` is refused as malformed.
- The Model defaults commands print each agent's threshold, and their data carries `fallback.thresholds`.
- A command that saves with `--prd` runs the same save as the page, so a PRD whose settings come to match the defaults follows them again. Its result then reads `source: defaults` and its text says it follows the defaults again, or still does. It compares what the page would show (§Model Defaults, Saving), so `kiln model-defaults fallback --threshold 80 --prd <PRD-path>` on a PRD that follows defaults set to Never sets a threshold the page wouldn't show; the comparison finds the PRD's settings equal to the defaults, so they are removed, the threshold with them, and the command reports that the PRD still follows the defaults. The setting and the threshold go in one call: `--at-threshold --threshold 80`.

## Data Models

No record changes. A session's saved launch decision keeps `fallback.threshold` as one number (§Thresholds, Wording). The settings transaction record is no longer written; one an earlier version left behind is still replayed when the settings are next read.

## Changes to Earlier Designs

Each line is added to the earlier section, as `Superseded in part by:`, in the commit that builds the change.

- Replaces in part: `docs/changes/kiln-model-modes/kiln-model-modes-technical-design.md`
  - §Design Decisions, "A save for every PRD from a PRD with its own settings", "Browser Back and Forward with a draft" and "Restore Kiln's defaults" (a save for every PRD writes Model defaults alone; no draft; Restore applies once confirmed and leaves a PRD's own settings).
  - §Saving (a change is saved as it is made; the table's fourth row goes; the comparison follows every save for one PRD; no choice is made in a Models block).
  - §Interfaces, Settings files, HTTP, Snapshot and Command line (schema 5 and thresholds by agent; `view`; `choose` removed; the Models card; `--each-kind-of-work`; a `--prd` save can return the PRD to the defaults).
- Replaces in part: `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md`
  - §Choosing and saving a model (a threshold for each agent in place of one; schema 5; no page draft or Discard; "Atomic scope changes": no save writes two files).
  - §Forecast, dispatch and recovery (each choice is read against its own agent's threshold; Cursor's usage is one reading per account with both pools, read on the schedule while a page is connected, and unknown once older than the schedule's interval plus two minutes).
- Replaces in part: `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-technical-design.md`, §Billing Cards (a card shows as its account's entry in the Accounts card; Cursor CLI's usage is its two pools; a failed reading shows Unknown and not the last reading) and §Interfaces, A run's snapshot (`accounts`).
- Replaces in part: `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-technical-design.md`, §When an Activity Starts, "Planned rows" (before Start, Documents found shows the planned Delivery audit and Test audit rows, with no Change), §Agents (the account and usage of every installed agent are read; limits are marked against their own agent's threshold) and §HTTP (`POST /api/metadata/refresh` rereads every installed agent in full).
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §Status, Conversations and Handoff (`accounts` in `kiln account`; `fallback.thresholds`).

## Integration Points

- Reads each installed agent's account and usage through its existing passive reads. Cursor's panel read stays in a disposable profile and workspace that refuses every model prompt.
- The command contracts file gains the new options and fields, which gives them `--help`. The README and `docs/kiln-command-line-and-bot-control.md` are updated in the build (AC-GUIDE-01).

## Delivery

- **Before the build:**
  - Kiln Home Status and Navigation is merged into the shared branch. This design is written against that branch's account and billing cards, and the build starts from them.
  - Claude Code, Codex and Cursor CLI installed and signed in on the build computer, provided by whoever starts the build. A Cursor account whose usage panel lists the two pools proves AC-READ-01 against the real CLI (READ-001), and a real Codex reading confirms that its 5-hour and weekly windows report 300 and 10080 minutes, the values that name its limits (§The Accounts Card, Limit names).
- **Expected build spend:** none. Every proof is a settings file, a controlled usage reading through the real launch decision, or a passive account read, and none sends a model request.
- **After the build:** once the PRD's audits have closed and its pull request has merged, add the changelog entries under Unreleased (Added: the Accounts card with every signed-in account, a fallback threshold for each agent, usage on Model defaults and in the picker, the switch between every PRD and this PRD only; Changed: Model defaults saves each change as it is made, how models are picked is changed on Model defaults only, "Model for each kind of work", one Refresh; Removed: the Save bar, the switch on a PRD's page, the separate account and billing cards). Reword any unreleased Home Status and Navigation entry this replaces. The entry says to restart any Kiln still running an earlier version, which refuses a settings file this version has written. Release as a minor version: settings migrate when read and no command or flag is removed. Publish through the repository's publish gate.

## Criteria Coverage

| Criteria | Covered by |
|---|---|
| AC-ACCT-01 to 06 | §The Accounts Card, with Limit names for AC-ACCT-03; `accounts` in §Snapshot; the Refresh decision |
| AC-NEXT-01 to 03 | §The Accounts Card: Threshold marks, What happens next, A fallback in use |
| AC-READ-01 to 03 | §Account Readings; the reading decisions |
| AC-PAY-01 | §The Accounts Card: Full and one line, Details and separate charges; what an entry is |
| AC-MODELS-01 to 03 | §Model Defaults: The Models card, The audits before Start; `choose` removed (§HTTP) |
| AC-VIEW-01, 05, 06 | §Model Defaults: Two views of two files; `view` and `follows` (§HTTP) |
| AC-VIEW-02, 03, 08 | §Model Defaults: Saving, A refused save, Cursor with no named model; the save decisions |
| AC-VIEW-04 | §Model Defaults: Restore Kiln's defaults |
| AC-VIEW-07 | §Model Defaults: Saving; §Command line |
| AC-DEFAULTS-01, 04, 05 | §Model Defaults: The Accounts card and the picker; the marks and headline decision |
| AC-DEFAULTS-02, 03 | The page's table, on the existing rows and row changes; a cell's editor sends its one position or its removal, or a swap with the position whose agent it takes (§Model Defaults: Saving) |
| AC-THRESH-01 to 05 | §Thresholds; §Settings files |
| AC-NAME-01 | §Naming; the NAME-001 decision |
| AC-CLI-01 | §Command line |
| AC-GUIDE-01 | §Integration Points |

## Open Questions

1. **Cursor's panel on the current plan layout is unverified (READ-001).** The one account read so far, on 2026-12-03, reported the older layout, whose rows name no pool, so its entry would read Unknown for both pools. The reading's shape assumes two pool rows and one reset day for the cycle. A panel that gives each pool its own reset day moves `resetsOn` onto the pool, and nothing else changes.
2. **Five assumptions are still open,** each built at its proposed answer. The other answer changes one place:
   - THRESH-001: thresholds would be held by agent and account, and the lookup would take the signed-in account.
   - NEXT-001: §The Accounts Card, What happens next. Either the condition goes and `next` always carries the next activity's agent when one follows, or the lead entry carries no `next` while no activity follows.
   - NEXT-002: §The Accounts Card, A fallback in use. `handedOver` is set only from a started activity's saved decision, and `started` goes.
   - VIEW-005: with no return, the comparison after a save for one PRD is removed. With a return only when hidden settings match too, it compares every row, the fallback setting and every threshold whatever the mode, and the one model unless the mode is `recommended`, as `sameSettings` does today, and the `--prd` note in §Command line goes.
   - MODELS-004: the planned rows hold no audit rows before Start again, and the PRD records that the audits' standings before Start are dropped from AC-BILL-05 of Kiln Home Status and Navigation and AC-ROUTE-05 of Kiln Cursor CLI and Ordered Fallbacks.
