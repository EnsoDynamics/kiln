# PRD: Kiln Antigravity CLI

**Assumptions:** [Kiln Antigravity CLI assumptions](kiln-antigravity-cli-assumptions.md)

**Review alongside:** the mockup, in six states: [Model defaults](mockups/kiln-antigravity-cli-mockup.html#model-defaults), [choosing Antigravity in a cell](mockups/kiln-antigravity-cli-mockup.html#choosing), [a phase running on Antigravity](mockups/kiln-antigravity-cli-mockup.html#fallback-in-use), [not signed in](mockups/kiln-antigravity-cli-mockup.html#not-signed-in), [charged separately](mockups/kiln-antigravity-cli-mockup.html#separate-charges) and [a computer with only Antigravity](mockups/kiln-antigravity-cli-mockup.html#only-antigravity).

## Summary

Kiln can run its work on Antigravity CLI, Google's coding agent, beside Claude Code, Codex and Cursor CLI. A person signed in to Antigravity with a Google AI plan can pick its Gemini models, or the other models it offers, anywhere Kiln asks for a model: as the first choice, as a fallback, or as the one model for everything.

Antigravity works in Kiln as the other agents do. Kiln shows its account and usage limits, starts work elsewhere when a limit is close, checks in Git that its work landed, and lets a person send a message, pause, take over and resume. No screen is added.

## Business Context

A Google AI plan includes Gemini usage through Antigravity CLI. For someone who has that plan, running phases on Gemini uses an allowance they already pay for, and leaves their other accounts' limits for the work that needs them. Today Kiln can't use it.

The bar is the standard Kiln's other agents already meet: someone who knows Kiln with Claude Code or Codex should find nothing new to learn.

Antigravity differs from the other agents in three ways that shape the requirements:

- **It has two separate pairs of limits.** Gemini models share one 5-hour and one weekly limit. Claude and GPT models share another pair. Using up one pair leaves the other untouched.
- **It can report success when it was refused.** In a trial, its own safety review blocked a commit and the run still ended as a success. Kiln can't take its word that work is done.
- **It can be paid for in other ways than the plan.** The same program can run on a Gemini API key or a Google Cloud project, which Google bills for each request.

Terms used below:

- A **pair of limits** is the 5-hour and weekly limit that one group of Antigravity's models shares: the **Gemini limits**, or the **Claude and GPT limits**.
- **AI credits** are prepaid credits a Google AI plan can spend after a limit is used up, when the person has turned that on in Antigravity.
- **Always-approve** is an agent's mode in which it runs every action without its own safety review. Kiln's own checks still apply.
- The other terms are those Kiln already uses: activity, tier, first choice, fallback, threshold, Model defaults, the Accounts card and its entries. [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md) defines them.

Where this PRD says nothing, the rules that already govern every agent apply to Antigravity CLI unchanged.

## Acceptance Criteria

### Choose Antigravity anywhere Kiln offers a model

A person picks an Antigravity model in the same places and the same way as any other. The picker shows which limits each model draws on, because that decides what it costs them.

- [ ] **AC-CHOOSE-01 — Antigravity CLI can be picked wherever an agent is picked.** It can be the first choice or either fallback on every row of Model defaults, the one model for everything, the choice for a single activity or requirements stage, and a choice remembered for a skill. Each can be set in the browser and by the commands and control API that set it today, for every PRD or for one. A row still holds at most three choices, each on a different agent.

- [ ] **AC-CHOOSE-02 — The picker groups models by the limits they draw on.** It lists the models the signed-in account offers under **Gemini limits**, then **Claude and GPT limits**. Each model family shows once, with the efforts it offers, and runs on the newest version the account offers, as families do for Claude Code and Codex. A model Kiln can't place in either group is listed last, under **Limits unknown**, and its usage reads as unknown. An account charged separately has no such limits, so its models show without the headings.

- [ ] **AC-CHOOSE-03 — Gemini Pro Orchestrator isn't offered.** No form of it appears in any picker, and a command that names it is refused with the reason: it chooses between models itself, and Kiln runs the one model a person picked.

- [ ] **AC-CHOOSE-04 — A new Antigravity choice starts on the strongest Gemini model at high effort.** Picking Antigravity CLI in an editor selects Gemini Neon at high effort, which the person can change before saving. When the account doesn't offer Gemini Neon, it selects Gemini Carbon, or else Gemini Hydrogen (START-001).

- [ ] **AC-CHOOSE-05 — The model picked is the model that runs.** Kiln names the chosen model and effort each time it starts or resumes an Antigravity session, and never leaves the choice to Antigravity's own default. When Antigravity refuses the model, the activity stops or falls back by Kiln's existing rules, and never runs on a model the person didn't pick.

- [ ] **AC-CHOOSE-06 — A computer with only Antigravity CLI can run a build as it is.** Where neither Claude Code nor Codex is installed and Antigravity CLI is, Kiln starts on One model for everything with Antigravity CLI, on the model and effort AC-CHOOSE-04 gives, until the person changes it (START-002).
  - Replaces in part: AC-MODE-02 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the one model Kiln starts with on a computer that has neither Claude Code nor Codex; the rest remains).

- [ ] **AC-CHOOSE-07 — Nothing changes for someone who doesn't pick it.** Kiln's shipped choices keep naming Claude Code and Codex, and an upgrade adds Antigravity CLI to no saved choice. A run that names it nowhere starts, runs and finishes as before, whether Antigravity CLI is missing, signed out or failing to report its usage.

### See Antigravity's limits, and have Kiln honor them

Antigravity's account shows beside the others with all four of its limits. Only the pair the chosen model uses decides whether work goes to a fallback, so a full Claude and GPT limit never holds back a Gemini phase.

- [ ] **AC-LIMIT-01 — The Accounts card has an entry for Antigravity CLI, with its four limits.** The limits are **5-hour · Gemini**, **Weekly · Gemini**, **5-hour · Claude and GPT** and **Weekly · Claude and GPT**. Each shows the percent used and when it resets. A limit Antigravity gives no reset for, as when its pair hasn't been used yet, shows its percent with no reset. The entry shows who is signed in and on which plan, and otherwise follows the rules of every entry. Reading it uses none of the account's allowance.
  - Replaces in part: AC-ACCT-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the card also has an entry for Antigravity CLI; the rest remains).
  - Replaces in part: AC-ACCT-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (Antigravity CLI's limits are named for their window and the group of models they cover; the rest remains).

- [ ] **AC-LIMIT-02 — Only the chosen model's pair of limits counts.** When Kiln decides where an activity starts, says what happens next, or shows the usage of a chosen model, it reads the two limits that model draws on and ignores the other pair. With the weekly Claude and GPT limit at 100% and both Gemini limits below the threshold, a phase set to Gemini Neon starts on Antigravity.

- [ ] **AC-LIMIT-03 — Antigravity CLI has its own threshold.** It sits with the other agents' on Model defaults, is 95% until the person changes it, and can be read and set by the same commands.

- [ ] **AC-LIMIT-04 — A limit reached during work keeps the conversation.** When Antigravity stops because a limit of the running model's pair is used up, Kiln treats it as it treats any agent's usage limit: it names the limit, waits or stops as the person's settings say, and resumes the same conversation on the same model. When it waits, it waits for that limit's own reset.

### Know when Antigravity isn't ready

A person who hasn't finished setting up Antigravity is told the next thing to do, where they would have picked it.

- [ ] **AC-READY-01 — An account that isn't signed in says which command to run.** With Antigravity CLI installed and not signed in, its entry and the picker say "Not signed in. Run agy login in a terminal, then press Refresh in the Accounts card." The picker shows no models and **Done** can't be pressed. A command that tries to save an Antigravity choice is refused with the same instruction. Once the person signs in and refreshes, the models show.

- [ ] **AC-READY-02 — Kiln checks Antigravity before it relies on it.** Before Start, for a run that can use it, Kiln checks that Antigravity CLI is installed at a version it supports, is signed in, offers the chosen model, and can find every Enso Method skill the run needs. Each failed check says what is wrong and how to fix it, and affects Start as the same failure does for the other agents. A saved choice that can no longer run stays visible until the person changes it.

### Keep charges outside the plan in view

Using the plan needs no approval. Anything Google bills for each request is shown, and allowed or not, before the first such request.

- [ ] **AC-BILL-01 — Plan use needs no approval, and the entry says what pays.** A signed-in Google AI plan can be used without a question. The entry's billing line names the plan and says whether AI credits are on, off, or can't be read. AI credits follow the person's own Antigravity setting, and Kiln asks nothing about them (BILL-001).

- [ ] **AC-BILL-02 — An API key or Google Cloud project is allowed before it is used.** When Antigravity CLI would run on a Gemini API key or a Google Cloud project, its entry carries the warning and the choice every separately billed account carries: who bills, for what, the spending limit if known, and which activities would use it. Kiln makes no request on it until the person allows it for that run, and skips it where it is a fallback that hasn't been allowed. A connection whose charges Kiln can't identify can't be used, and the entry says why.

### Have Antigravity finish real work

An activity on Antigravity reaches the same result, with the same proof, as on any other agent, with nobody there to answer a prompt.

- [ ] **AC-RUN-01 — Antigravity can do every kind of work Kiln gives an agent.** That is the requirements stages with the sessions that read the plan and apply feedback, the preflight, phases, both audits and their fixes, the pull request, and the merge and push sessions after delivery.

- [ ] **AC-RUN-02 — It commits, tests and pushes without stopping for a person.** Kiln gives an Antigravity session the narrowest permission with which it can finish its work unattended, and uses always-approve only when nothing narrower can (PERM-001). Only if Kiln uses always-approve does Antigravity CLI carry the **Always-approve** tag, where Cursor CLI carries it and with the same kind of explanation. Without it, there is no tag.

- [ ] **AC-RUN-03 — Git decides whether the work is done, not Antigravity's word.** An Antigravity session that reports success without the commits, pushes and closed documents its activity requires isn't counted as done. When Antigravity refused an action during that session, the stop names the action.

- [ ] **AC-RUN-04 — Kiln runs Google's own program and leaves the person's setup alone.** Kiln reaches Antigravity only by running the installed `agy` program, unmodified. It never reads, copies or uses Antigravity's sign-in credentials, and never changes the person's own Antigravity settings. What Kiln permits applies only to the sessions it starts.

- [ ] **AC-RUN-05 — Every place that names the agent names Antigravity CLI.** The current phase's card, the plan, an activity's details, the finished page and its merge button, the terminal and the control API show Antigravity CLI with the model and effort, and which fallback it was and why when it ran as one. The session's messages and actions show as they happen.

### Steer, pause and take over an Antigravity session

A person watching an Antigravity session has the controls they have with Kiln's most capable agent today (CTRL-001).

- [ ] **AC-CTRL-01 — The same controls work in the same places.** On macOS, in the browser, the terminal and the control API, each control below works on a running Antigravity activity wherever it works for Claude Code.

  | Control | What happens |
  |---|---|
  | Send a message | The running session receives the exact text at its next opportunity |
  | Pause after this phase | The phase finishes, and nothing new starts |
  | Pause now | The action under way finishes, no other starts, and the conversation is released. It can be cancelled until then |
  | Take over | The paused page gives a command that opens the same conversation, on the same model, in the person's terminal |
  | Hand back | Resume continues that conversation. Verify moves on only if the work passes Kiln's usual checks |

- [ ] **AC-CTRL-02 — A message's status is true.** Each message reads as sent, received, not sent or uncertain, and keeps that status when the page reconnects. Repeating a request never delivers the same message twice.

- [ ] **AC-CTRL-03 — Two controllers never drive one conversation.** Kiln doesn't resume an Antigravity conversation while it can see that conversation open in a terminal, and says to exit it first.

### Prove it on a real build, and say how to set it up

Support is claimed only for what a real run has shown, and the guides say what a person needs.

- [ ] **AC-PROOF-01 — A real build finishes on Gemini.** A packaged copy of Kiln takes a PRD of at least two phases from Start through the preflight, every phase, both audits and the pull request, with a Gemini model in Antigravity CLI doing all of the work (PROOF-001).

- [ ] **AC-PROOF-02 — Fallbacks and controls are proved on the real program.** With packaged Kiln and the real Antigravity CLI, a phase whose first choice is at its threshold starts on Antigravity, and a phase whose Antigravity first choice is at its threshold starts on another agent. A message, Pause now, a takeover and a resume each work on a live Antigravity session. The usage readings that trigger a fallback may be simulated; the sessions are real.

- [ ] **AC-PROOF-03 — The published record says what was seen and what was simulated.** Kiln's documentation has a validation page for Antigravity CLI, as it has for Codex and Cursor CLI. For each control, limit and way of paying, it says whether support was observed live, simulated or not tested, with the versions and platform used.

- [ ] **AC-GUIDE-01 — The guides cover Antigravity CLI.** Kiln's installation and usage guide and its command line guide say which version is needed, how to sign in, which folders it reads skills from, which controls it supports, how its two pairs of limits work, and when Google charges outside the plan. Every list of the agents Kiln supports, in the guides and in command help, includes it.

## Design to Build

The mockup starts from a prototype the product owner approved on 2026-12-16. The surrounding screens show where Antigravity CLI sits and are not a redesign.

**Design list.** Built in the mockup's arrangement, on the screens named:

- Antigravity CLI's entry with its four limits: the Accounts card on every page of a run and on Model defaults.
- The agent option for Antigravity CLI, and its models in two groups: every picker, on Model defaults, under One model for everything, and from Change in the plan.
- Antigravity CLI in a cell, and its threshold field: Model defaults.
- The not-signed-in message and the unavailable Done: the Accounts card and every picker.

**Context.** These stay as Kiln has them: both pages' layout, the current phase's card, the phase plan, the Models and Pause cards, the other agents' entries, the form of the separate-charges warning, and Kiln's colors, type and controls.

Every account, percentage, reset time and phase is invented, as are the 80% threshold on Cursor CLI and which rows use Antigravity.

## Out of Scope

- A fourth choice on a row. With four agents and three positions, one is always left out.
- Changing Kiln's shipped choices to use Antigravity CLI.
- Controls that Kiln doesn't offer for its other agents, and messages to a running Codex session.
- The redesign of the run page and the session page, which is separate work.
- A spending cap, or buying or managing AI credits from Kiln.
- The Google AI Ultra plan ($99.99 a month) the build and its proof run on, which the product owner puts in place first: the technical design's Delivery section, "Before the build".
- Checking, as the build starts, that the plan is in place and has enough of its limits left to finish: the technical design's Delivery section, "Before the build".
