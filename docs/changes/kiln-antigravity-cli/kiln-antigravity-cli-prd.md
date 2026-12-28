# PRD: Kiln Antigravity CLI

**Assumptions:** [Kiln Antigravity CLI assumptions](kiln-antigravity-cli-assumptions.md)

**Review alongside:** the mockup, in seven states: [Model defaults](mockups/kiln-antigravity-cli-mockup.html#model-defaults), [choosing Antigravity in a cell](mockups/kiln-antigravity-cli-mockup.html#choosing), [a phase running on Antigravity](mockups/kiln-antigravity-cli-mockup.html#fallback-in-use), [not signed in](mockups/kiln-antigravity-cli-mockup.html#not-signed-in), [charged separately](mockups/kiln-antigravity-cli-mockup.html#separate-charges), [a computer with only Antigravity](mockups/kiln-antigravity-cli-mockup.html#only-antigravity) and [Needs you after a refused action](mockups/kiln-antigravity-cli-mockup.html#phase-refused).

## Summary

Kiln can run its work on Antigravity CLI, Google's coding agent, beside Claude Code, Codex and Cursor CLI. A person signed in to Antigravity with a Google AI plan can pick its Gemini models, or the other models it offers, anywhere Kiln asks for a model: as the first choice, as a fallback, or as the one model for everything.

Antigravity works in Kiln as the other agents do. Kiln shows its account and usage limits, starts work elsewhere when a limit is close, checks in Git that its work landed, and lets a person send a message, pause, take over and resume. No screen is added.

## Business Context

A Google AI plan includes Gemini usage through Antigravity CLI. For someone who has that plan, running phases on Gemini uses an allowance they already pay for, and leaves their other accounts' limits for the work that needs them. Today Kiln can't use it.

The bar is the standard Kiln's other agents already meet: someone who knows Kiln with Claude Code or Codex should find nothing new to learn.

Antigravity differs from the other agents in three ways that shape the requirements:

- **It has two separate pairs of limits.** Gemini models share one 5-hour and one weekly limit. Claude and GPT models share another pair. Using up one pair leaves the other untouched. A free account or Google AI Plus has only the weekly Gemini limit, and no Claude or GPT models.
- **It can report success when it was refused.** In a trial, its own safety review blocked a commit and the run still ended as a success. Kiln can't take its word that work is done.
- **It can be paid for with or without a plan.** A personal Google account, free or on a plan, has the limits above. A Gemini API key or a Google Cloud project has no plan behind it, and Google bills every request.

Terms used below:

- A **pair of limits** is the 5-hour and weekly limit that one group of Antigravity's models shares: the **Gemini limits**, or the **Claude and GPT limits**.
- **AI credits** are prepaid credits a paid Google AI Pro or Ultra plan can spend after a limit is used up, when the person has turned that on in Antigravity.
- **Always-approve** is an agent's mode in which it runs every action without its own safety review. Kiln's own checks still apply.
- The other terms are those Kiln already uses: activity, tier, first choice, fallback, threshold, Model defaults, the Accounts card and its entries. [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md) defines them.

Where this PRD says nothing, the rules that already govern every agent apply to Antigravity CLI unchanged.

## Acceptance Criteria

### Choose Antigravity anywhere Kiln offers a model

A person picks an Antigravity model in the same places and the same way as any other. The picker shows which limits each model draws on, because that decides what it costs them.

- [ ] **AC-CHOOSE-01 — Antigravity CLI can be picked wherever an agent is picked.** It can be the first choice or either fallback on every row of Model defaults, the one model for everything, the choice for a single activity or requirements stage, and a choice remembered for a skill. Each can be set in the browser and by the commands and control API that set it today, for every PRD or for one. A row still holds at most three choices, each on a different agent, so one row can't use Antigravity on both pairs of limits (ROW-001).

- [ ] **AC-CHOOSE-02 — The picker groups models by the limits they draw on.** It lists the models the signed-in account offers under **Gemini limits**, then **Claude and GPT limits**. Each model family shows once, with the efforts it offers, and runs on the newest version the account offers, as families do for Claude Code and Codex. A model Kiln can't place in either group is listed last, under **Limits unknown**, and its usage reads as unknown. An account charged separately lists its models without the headings.

- [ ] **AC-CHOOSE-03 — Gemini Pro Orchestrator isn't offered.** No form of it appears in any picker, and a command that names it is refused with the reason: it chooses between models itself, and Kiln runs the one model a person picked.

- [ ] **AC-CHOOSE-04 — A new Antigravity choice starts on Antigravity's own default model at high effort.** Picking Antigravity CLI in an editor selects Gemini Neon at high effort, which the person can change before saving. When the account doesn't offer Gemini Neon, it selects Gemini Hydrogen at high effort, Google's default on those plans, and an account offering neither starts on the first model the picker lists (START-001).

- [ ] **AC-CHOOSE-05 — The model picked is the model that runs.** Kiln names the chosen model and effort each time it starts or resumes an Antigravity session, and never leaves the choice to Antigravity's own default. When Antigravity refuses the model, the activity stops or falls back by Kiln's existing rules, and never runs on a model the person didn't pick.

- [ ] **AC-CHOOSE-06 — A computer without Claude Code or Codex starts on Antigravity CLI.** Where neither Claude Code nor Codex is installed and Antigravity CLI is, whether or not Cursor CLI is, and no model choice is saved, One model for everything is selected with Antigravity CLI, on the model and effort AC-CHOOSE-04 gives. A run can start without a pick (START-002).
  - Replaces in part: AC-MODE-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (on such a computer, while no model choice is saved, One model for everything is the choice selected; the rest remains).
  - Replaces in part: AC-MODE-02 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the one model Kiln starts with on a computer that has Antigravity CLI but neither Claude Code nor Codex; the rest remains).
  - Replaces in part: AC-MODEL-07 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (a computer with Cursor CLI and Antigravity CLI but neither Claude Code nor Codex starts on Antigravity CLI instead of waiting for a pick; Cursor CLI still runs only on a named model the person picked; the rest remains).

- [ ] **AC-CHOOSE-07 — Nothing changes for someone who doesn't pick it.** Kiln's shipped choices keep naming Claude Code and Codex, and an upgrade adds Antigravity CLI to no saved choice. A run that names it nowhere starts, runs and finishes as before, whether Antigravity CLI is missing, signed out or failing to report its usage.

### See Antigravity's limits, and have Kiln honor them

Antigravity's account shows beside the others with all four of its limits. Only the pair the chosen model uses decides whether work goes to a fallback or keeps waiting, so a full Claude and GPT limit never holds back a Gemini phase.

- [ ] **AC-LIMIT-01 — The Accounts card has an entry for Antigravity CLI, with its four limits.** They are **5-hour · Gemini**, **Weekly · Gemini**, **5-hour · Claude and GPT** and **Weekly · Claude and GPT**, each with its percent used and, when Antigravity gives one, its reset. A limit Antigravity doesn't report says **Not reported**, and an account charged separately shows no limits (AC-READ-02 and AC-PAY-01 in Kiln Accounts and Usage). Who is signed in and on which plan show as unknown when Kiln can't read them, never guessed (ACCT-001). Reading the entry uses none of the account's allowance.
  - Replaces in part: AC-ACCT-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the card also has an entry for Antigravity CLI; the rest remains).
  - Replaces in part: AC-ACCT-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (Antigravity CLI's limits are named for their window and the group of models they cover, and its identity and plan show as unknown when Kiln can't read them; the rest remains).
  - Superseded in part by: AC-ACCOUNTS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (what an entry shows before **Show every limit** is pressed, and where an account the PRD doesn't use is listed; the rest remains)

- [ ] **AC-LIMIT-02 — Only the chosen model's pair of limits counts.** Kiln reads only the limits the chosen model draws on, never the other pair, to decide where an activity starts and whether a session waiting after a limit can resume, and to say what happens next and show that model's usage. With the weekly Claude and GPT limit at 100%, a phase set to Gemini Neon starts on Antigravity while both Gemini limits are below the threshold, and a Gemini session waiting on **5-hour · Gemini** resumes at the first reading that shows usage left on both Gemini limits.

- [ ] **AC-LIMIT-03 — Antigravity CLI has its own threshold.** It sits with the other agents' on Model defaults, is 95% until the person changes it, and can be read and set by the same commands.
  - Replaces in part: AC-THRESH-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (a single threshold saved before thresholds were set for each agent carries over to Claude Code, Codex and Cursor CLI, not to Antigravity CLI, which starts at 95%; the rest remains).

- [ ] **AC-LIMIT-04 — A limit reached during work keeps the conversation.** When Antigravity stops because a limit of the running model's pair is used up, Kiln follows [Kiln Usage Limit Recovery](../kiln-usage-limit-recovery/kiln-usage-limit-recovery-prd.md), as for Claude Code: it names the limit, here as the Accounts card does, such as **Weekly · Gemini**, waits or stops as the person's settings say, and resumes the same conversation on the same model.
  - Replaces in part: AC-ACCT-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the waiting screen and a usage-limit Needs you name an Antigravity limit as the Accounts card names it, such as Weekly · Gemini, while the other agents keep today's labels; the rest remains).

### Know when Antigravity isn't ready

A person who hasn't finished setting up Antigravity is told the next thing to do, where they would have picked it.

- [ ] **AC-READY-01 — An account that isn't signed in says which command to run.** With Antigravity CLI installed and not signed in, its entry and the picker say "Not signed in. Run agy login in a terminal, then press Refresh in the Accounts card." The picker shows no models and **Done** can't be pressed. A command that tries to save an Antigravity choice is refused with the same instruction. Once the person signs in and refreshes, the models show.

- [ ] **AC-READY-02 — Kiln checks Antigravity before it relies on it.** Before Start, for a run that can use it, Kiln checks that Antigravity CLI is installed at a version it supports, is signed in, offers the chosen model, has settings that let it work with nobody there, and can find every Enso Method skill the run needs. Each failed check says what is wrong and how to fix it, and affects Start as the same failure does for the other agents. A saved choice that can no longer run stays visible until the person changes it.

### Keep charges outside the plan in view

Using a plan needs no approval. Billing with no plan behind it is shown, and allowed or not, before the first request it pays for.

- [ ] **AC-BILL-01 — What pays decides whether Kiln uses the account, asks first or can't use it.** Kiln treats Antigravity CLI's account as the table says (BILL-002, ACCT-001).

  | What pays | What Kiln does |
  |---|---|
  | A personal Google account, free or on any Google AI plan | Uses it without asking |
  | A Gemini API key or a Google Cloud project | Uses it only after AC-BILL-02's warning and choice |
  | A Google Workspace account (a seat, its starter quota or Workspace Pay-As-You-Go), Gemini Enterprise, or anything Kiln can't identify, including a Google account it can't tell is personal | Can't use it; the entry says why and what does work |

  The table decides whether a new conversation can start. A conversation that started on an account Kiln uses carries on at resume, restart, retry and hand-back on whichever account Antigravity CLI is signed in to now, even after a reading fails or the person switches accounts (AC-SPEND-04 in Kiln Cursor CLI and Ordered Fallbacks, BILL-001). Only an account identified as a Gemini API key or a Google Cloud project stops it: AC-BILL-02's warning and choice come before any further request, and the conversation is kept. A Google Cloud sign-in with a project set whose Gemini license Kiln couldn't read may be a Cloud project, so it stops the conversation too, with the entry saying so, until a Refresh reads the license; the conversation is kept.

- [ ] **AC-BILL-02 — Billing with no plan behind it is allowed before it is used.** When Antigravity CLI would run on billing with no plan behind it, its entry carries the warning and the choice every separately billed account carries: who bills, for what, the spending limit if known, and which activities would use it. Kiln makes no request on it until the person allows it for that run, and skips it where it is a fallback that hasn't been allowed.

- [ ] **AC-BILL-03 — The entry says how the account pays and whether AI credits are on.** Its billing line says how the account pays and, where the account can use AI credits, whether they are on, off or unknown; a setting Kiln can't read shows as unknown, never as off. The person's own Antigravity setting decides whether a plan's AI credits are spent: with them on, a session that uses up a limit goes on with credits, and the threshold still decides where each activity starts (BILL-001).

### Have Antigravity finish real work

An activity on Antigravity reaches the same result, with the same proof, as on any other agent, with nobody there to answer a prompt.

- [ ] **AC-RUN-01 — Antigravity can do every kind of work Kiln gives an agent.** That is the requirements stages with the sessions that read the plan and apply feedback, the preflight, phases, both audits and their fixes, the pull request, and the merge and push sessions after delivery.

- [ ] **AC-RUN-02 — It edits, tests, commits and pushes with nobody there.** An Antigravity session edits files, runs the project's own tests and commands, commits and pushes without stopping for a person. It does so without always-approve unless nothing less lets a phase complete (PERM-001); only then does Antigravity CLI carry the **Always-approve** tag, where Cursor CLI carries it and with the same kind of explanation. That is the case on a computer that can't run Antigravity's terminal sandbox, such as an Ubuntu server with its default settings: Antigravity's reviewed mode needs the sandbox, so Kiln starts its sessions there in always-approve mode, and the person changes nothing on the computer. The explanation says why, and where to read how to turn the sandbox on.

- [ ] **AC-RUN-03 — Kiln's checks, not Antigravity's word, decide that work is done.** They are the checks every agent's work gets: an Antigravity session that reports success without the commits, pushes and closed documents its activity requires isn't counted as done. Where Git or GitHub shows the result, that decides, so a refused action the work didn't need doesn't fail it. A preflight leaves nothing in Git, so Kiln takes its report as it takes any agent's, and neither a refused action nor a subagent overrides it (RUN-002). When Antigravity asks for approval, nobody is there to give it: the action is refused, and the session is told to carry on and say what it couldn't do. When an activity other than a preflight then stops, the Needs you screen names the refused action, as Antigravity reported it (RUN-001).
  - Replaces in part: AC-STOP-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the Needs you screen also shows an action that needed approval and was refused in that session; the rest remains).

- [ ] **AC-RUN-04 — Kiln runs Google's own program and leaves the person's setup alone.** Kiln reaches Antigravity only by running the installed `agy` program, unmodified. It never reads, copies or uses Antigravity's sign-in credentials, and never changes the person's own Antigravity setup (CTRL-003). What Kiln permits applies only to the sessions it starts.

- [ ] **AC-RUN-05 — Every place that names the agent names Antigravity CLI.** The current phase's card, the plan, an activity's details, the finished page and its merge button, the terminal and the control API show Antigravity CLI with the model and effort, and which fallback it was and why when it ran as one. The session's messages and actions show as they happen, and a phase's progress steps show as they do on Claude Code and Codex.
  - Replaces in part: AC-SHOW-02 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md` (Antigravity CLI is an agent where Kiln records a phase's progress steps, as Claude Code and Codex are; the rest remains).

### Steer, pause and take over an Antigravity session

A person watching an Antigravity session has every control Kiln offers today, as with Claude Code.

- [ ] **AC-CTRL-01 — The same controls work in the same places.** On macOS, in the browser, the terminal and the control API, each control below works on a running Antigravity activity wherever it works for Claude Code.

  | Control | What happens |
  |---|---|
  | Send a message | The running session receives the exact text at its next opportunity |
  | Pause after this phase | The phase finishes, and nothing new starts |
  | Pause now | The action under way finishes, no other starts, and the conversation is released. A command the agent left running in the background, such as a server, is stopped if the agent moves on to something else first, or at the release if the agent's turn ends with it still running, and a file edit announced as the pause takes effect may still be written (CTRL-003). The paused page names a background command that was stopped, beside the last command that finished. The pause can be cancelled until the stop takes effect (AC-PAUSE-04 in Kiln Pause Now) |
  | Take over | The paused page gives a command that opens the same conversation, on the same model, in the person's terminal |
  | Hand back | **Resume** continues that conversation, or offers to move on when Kiln's checks find the work already done (AC-PAUSE-06 in Kiln Pause Now). **Check again** moves on only if the work passes them (AC-NEXT-02 in Kiln Completion Waivers) |

  - Replaces in part: AC-PAUSE-02 and AC-PAUSE-03 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (in an Antigravity session, Kiln stops a command the agent left running in the background once the agent moves on to something else, or at the release if the agent's turn ends with it still running, instead of waiting for it to end, and a file edit announced as the pause takes effect may still be written; the command the agent is waiting on still finishes; the rest remains).
  - Replaces in part: AC-PAUSE-05 in `docs/changes/kiln-pause-now/kiln-pause-now-prd.md` (in an Antigravity session, the paused activity's card also names a background command that was stopped, beside the last command that finished; the rest remains).
  - Replaces in part: AC-TAKE-02 in `docs/changes/kiln-live-session-control/kiln-live-session-control-prd.md` (for an Antigravity session, Kiln cancels the turn to release the conversation, which also ends background commands, and stops any background command a turn that ended by itself left running; the rest of the release requirement remains).

- [ ] **AC-CTRL-02 — Messages follow the rules for Claude Code's.** A message to an Antigravity session is sent once, shown and recovered as one to Claude Code is in the same activity, with Antigravity named where those rules name Claude: in a phase or audit by AC-LIVE-02, AC-MSG-01 to AC-MSG-05 and AC-BOT-02 of [Kiln Live Session Control](../kiln-live-session-control/kiln-live-session-control-prd.md), and in a requirements stage by AC-TALK-01 and AC-TALK-02 of [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md).

- [ ] **AC-CTRL-03 — Two controllers never drive one conversation.** Kiln doesn't resume an Antigravity conversation while it can see that conversation open in a terminal, and says to exit it first.

### Prove it on a real build, and say how to set it up

Support is claimed only for what a real run has shown, and the guides say what a person needs.

- [ ] **AC-PROOF-01 — A real build finishes on Gemini.** A packaged copy of Kiln takes a PRD of at least two phases from Start through the preflight, every phase, both audits and the pull request, with a Gemini model in Antigravity CLI doing all of the work (PROOF-001).

- [ ] **AC-PROOF-02 — Fallbacks and controls are proved on the real program.** With packaged Kiln and the real Antigravity CLI, a phase whose first choice is at its threshold starts on Antigravity, and a phase whose Antigravity first choice is at its threshold starts on another agent. A message, Pause now, a takeover and a resume each work on a live Antigravity session. The usage readings that trigger a fallback may be simulated; the sessions are real.

- [ ] **AC-PROOF-03 — The validation page says what was seen and what was simulated.** Kiln's documentation has a validation page for Antigravity CLI, as it has for Codex and Cursor CLI. For each model, control, limit and way of paying AC-BILL-01 allows, it says whether support was observed live, simulated or not tested, with the versions and platform used (PROOF-001).

- [ ] **AC-GUIDE-01 — The guides cover Antigravity CLI.** Kiln's installation and usage guide and its command line guide say which version is needed, how to sign in, which folders it reads skills from, which controls it supports, how its two pairs of limits work, and when Google charges outside the plan. Every list of the agents Kiln supports, in the guides and in command help, includes it.

## Design to Build

Four of the mockup's states come from a prototype the product owner approved on 2026-12-16: Model defaults, choosing, a phase running on Antigravity, and not signed in. The surrounding screens show where Antigravity CLI sits and are not a redesign.

**Design list.** Built in the mockup's arrangement, on the screens named:

- Antigravity CLI's entry with its four limits: the Accounts card on every page of a run and on Model defaults.
- The agent option for Antigravity CLI, and its models in two groups: every picker, on Model defaults, under One model for everything, and from Change in the plan.
- Antigravity CLI in a cell, and its threshold field: Model defaults.
- The not-signed-in message and the unavailable Done: the Accounts card and every picker.

**Context.** These stay as Kiln has them: the run page's and Model defaults' layout, the current phase's card, the phase plan, the Models and Pause cards, the other agents' entries, the form of the separate-charges warning, and Kiln's colors, type and controls.

**The team's drawing.** The team drew the other three states, which the product owner hasn't reviewed. In each, what the criterion says is built and the rest is context:

- Charged separately: the warning and the choice in Antigravity CLI's entry (AC-BILL-02).
- A computer with only Antigravity: the choice Kiln starts with (AC-CHOOSE-06).
- The stop after a refused action: the refused action, in a block on the Needs you screen (AC-RUN-03).

Every account, percentage, reset time and phase is invented, as are the 80% threshold on Cursor CLI, which rows use Antigravity, and the refused command (RUN-001). Antigravity's plan name, Google AI Pro, shows only if Kiln can read it (AC-LIMIT-01, ACCT-001).

## Out of Scope

- A fourth choice on a row. With four agents and three positions, one is always left out.
- Changing Kiln's shipped choices to use Antigravity CLI.
- Controls that Kiln doesn't offer for its other agents, and messages to a running Codex session.
- The redesign of the run page and the session page, which is separate work.
- A spending cap, or buying or managing AI credits from Kiln.
- Running Antigravity CLI on a Google Workspace account or Gemini Enterprise (BILL-002).
- The Google AI Ultra plan ($99.99 a month) the build and its proof run on, which the product owner puts in place first: the technical design's Delivery section, "Before the build".
- Checking, as the build starts, that the plan is in place and has enough of its limits left to finish: the technical design's Delivery section, "Before the build".
