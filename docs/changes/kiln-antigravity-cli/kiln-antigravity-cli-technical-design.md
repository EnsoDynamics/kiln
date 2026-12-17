# Technical Design: Kiln Antigravity CLI

**PRD:** [Kiln Antigravity CLI](kiln-antigravity-cli-prd.md) · **Assumptions:** [Kiln Antigravity CLI assumptions](kiln-antigravity-cli-assumptions.md) · **Mockup:** [eight states](mockups/kiln-antigravity-cli-mockup.html)

## Overview

Antigravity CLI becomes Kiln's fourth agent, `antigravity`. Kiln runs each session as one `agy acp` process and talks to it over the Agent Client Protocol (ACP), JSON messages on the program's input and output. That one interface starts and resumes a conversation, sets its model, streams its messages and actions, takes a message during work, reports a refused action and stops between actions. Nothing is installed in the person's Antigravity setup.

Four decisions carry the rest:

- **Sessions run in Antigravity's `auto` mode**, and Kiln refuses whatever that mode asks a person to approve. In live trials this edited, tested, committed and pushed with nobody there, so no Always-approve tag is needed.
- **Pause now cancels the turn when the action under way finishes, or as the session announces another.** No hook is needed. Cancelling also ends anything left running in the background (CTRL-003).
- **Each limit carries the group of models it covers**, so the existing rule for which limits count also keeps the two pairs apart.
- **The account is read through commands that run no model.** An account Kiln can't identify can't be used.

Statements marked *measured* come from live sessions on `agy` 1.5.32 on macOS, on a personal Google AI Pro plan, on 2026-12-16.

## Existing Code

**Posture: Preserve.** Kiln is released, and its other agents keep their behavior. The parts on the PRD's design list are changed to match the mockup on the screens it names.

- **Reused:** the choice resolver, thresholds and counted limits; account entries and the separate-charges acceptance; the live gate, message journal and receipts, ownership checks and paused page; usage-limit waits; the Git and GitHub checks that decide an activity is done; the packaged proof-run tooling.
- **Keep:** a run that names Antigravity nowhere never waits on it. Its reads run beside the others, and a failure or timeout shows only in its own entry.
- **Keep:** live controls work on macOS, and on the activities where Claude Code has them. Antigravity adds no new platform or activity.
- **Change:** code that picks its behavior by agent falls through to Claude Code or Codex for one it doesn't know, launching and billing included. Each such place names Antigravity, and an unknown agent becomes an error there.
- **Keep:** a conversation belongs to the agent that started it, and a started activity never moves to another agent mid-conversation.

## Architecture

### Workload Type and Starting Point

No new service or process outlives a session. The Antigravity agent sits beside the Claude Code, Codex and Cursor CLI agents in the local engine and follows the closest one, Claude Code's: one long-lived child process for each session, with structured input and output.

### Storage

Kiln's existing settings files and PRD records, each one schema version later (§Data Models). The account read uses a temporary private folder that is deleted afterwards.

### Dependencies

The installed `agy` program, **1.5.32 or later**, found on `PATH`. It is the first version these interfaces were measured on. Kiln adds no package: ACP is a small set of JSON-RPC calls, listed in §Interfaces.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Session interface | `agy acp`, one process per session, for every activity | It is the only interface that gives live messages, refusals and a stop between actions without adding to the person's setup or the repository (AC-RUN-04, AC-CTRL-01). |
| Permission | `auto` mode; every permission request is answered with a refusal | Nobody is there to answer, and Claude Code sessions already run this way. *Measured:* commits, pushes and worktree commits ran with no request. |
| Carrying on after a refusal | Kiln sends a short follow-up, at most 10 in an attempt | *Measured:* Antigravity ends its turn when a request is refused, so without this one unneeded action would end a phase. The bound only stops a loop. |
| Model choice saved | A family and an effort, such as `gemini-neon` and `high` | Families run on the newest version the account offers (AC-CHOOSE-02), so a saved choice can't name a version. |
| Model confirmed | Set and read back before every first prompt, on start and on resume | *Measured:* a resumed conversation comes back on Antigravity's own default model and mode, not the ones it last used. |
| Which models draw on which limits | The model names in the usage report's own groups | Antigravity states the grouping, so a new model is placed without a Kiln release. One it doesn't name is under **Limits unknown**. |
| What proves a limit stopped a session | A fresh usage reading, never the error's wording | The wording for a used-up limit has not been seen (LIMIT-001), and the reading names the limit and its reset. |
| Skills a session can use | Antigravity's own list, from its `/skills` command | It names exactly what loads. A file in a skills folder that Antigravity can't parse doesn't, and the folders alone don't show that. |
| Plan and account kind | Read from a short ACP session in a private folder, with no prompt sent | It is the only supported source of the plan name, and the private folder keeps the empty conversation out of the person's history. |

## Choosing a Model

**AC-CHOOSE-01 to AC-CHOOSE-07**

**The list.** `agy models` gives each model as an ID with its effort and a display name, such as `gemini-4-neon-high` and "Gemini 4 Neon (High)". Kiln drops the effort and the version to get the family: `gemini-neon`, `gemini-carbon`, `gemini-hydrogen`, `claude-opus`, `claude-sonnet`. It offers the newest version of each family, with that version's efforts. An ID that doesn't fit this pattern is its own family, shown by its display name. Custom models the person has set up in Antigravity aren't offered: one can bill an API key while the account reads as a personal plan, which would get past AC-BILL-02.

**Groups.** A model goes under the usage group whose description lists its display name without the effort, such as "Gemini 4 Neon": **Gemini limits** for "Gemini Models", **Claude and GPT limits** for "Claude and GPT models". Within a group, models keep the order Antigravity lists them in. A model in neither, or any model while usage can't be read, goes under **Limits unknown**. Its usage reads as unknown and existing rules for unknown usage apply. An account charged separately shows one list with no headings.

**Gemini Pro Orchestrator.** Every ID starting `gemini-pro-orchestrator` is dropped before families are built, so no picker, command or saved choice can hold one. A command that names one gets the reason in AC-CHOOSE-03.

**Where a new choice starts.** One function gives it: `gemini-neon` at `high`, else `gemini-hydrogen` at `high`, else the first model listed, at `high` when it offers that and its first listed effort otherwise. The editors and the one-model start below both use it.

**A computer without Claude Code or Codex.** While no model choice is saved, neither of those is installed and `agy` is, the settings in force are One model for everything on Antigravity with that start choice, whether or not Cursor CLI is installed. Nothing is written until the person saves, as for the Codex-only start today. While the account can't list models, the choice is shown without a model and Start gives the failed check's instruction.

Replaces in part: [Model Modes, §Settings in Force and §Resolving a Choice](../kiln-model-modes/kiln-model-modes-technical-design.md) (the one model a computer starts with when only Antigravity CLI, or only it and Cursor CLI, is installed); [Cursor CLI and Ordered Fallbacks, §Choosing and saving a model](../kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md) (such a computer with Cursor CLI no longer waits for a pick).

**Running the pick.** At launch Kiln resolves the family to the base model the account offers now, such as `gemini-4-neon`, and records both. It sets the model and effort, then compares the session's reported values with what it asked for. A refusal or a difference ends the session before any prompt and is handled as a refused model is for the other agents. A conversation resumes on the recorded base model, even when the family has a newer version.

**Upgrades.** Shipped choices don't change. Loading older settings adds Antigravity's threshold and nothing else.

## Account, Limits and Billing

**AC-LIMIT-01 to AC-LIMIT-03 · AC-READY-01 · AC-BILL-01 to AC-BILL-03**

### One reading

A reading runs these steps in order and stops at the first that settles it. None sends a prompt, so none uses the allowance (*measured*). Each step has a timeout, and the reading runs when the other agents' do: on the schedule, on Refresh and before a launch that could use it.

| Step | What it runs | What it gives |
|---|---|---|
| 1 | `agy --version` | Installed, and at a supported version |
| 2 | `agy models` | The models, or not signed in: it fails at once with a "Please sign in" message. Later steps never run signed out, where `agy` would wait for a browser sign-in |
| 3 | `agy -p "/config" --output-format json` with `--log-file` in Kiln's private folder | The model provider, any Cloud project and whether AI credits are on; from the log, the signed-in email and how it signed in. No conversation is created |
| 4 | `agy usage --json` | The limits and the models each covers |
| 5 | Only for a Google sign-in: `agy acp --gemini-dir <private folder>`, opening a session and closing it | The plan's name and tier. Nothing is written to the person's folder |

**A command `agy` doesn't know runs as a prompt** (*measured*), which would use the allowance on every reading and save a conversation. So each `agy -p` command Kiln runs must come back naming that command, with no turns used. If one doesn't, Kiln stops running it until the installed version changes, and what it gives reads as unknown.

The log and the private folder are deleted when the reading ends, and at startup if a crash left them. Kiln keeps the email, plan, kind of account, limits and credits setting, as it does for other agents. It never opens Antigravity's credential files or its keychain entry: `agy` itself uses them (AC-RUN-04). If the email or sign-in method differs between two readings, the later account replaces the earlier one and nothing is combined.

### Limits

Percent used is one minus the reported remaining fraction.

| Reported limit | Name on the card and in sentences | Counts for |
|---|---|---|
| `gemini-5h` | 5-hour · Gemini | Models in the Gemini group |
| `gemini-weekly` | Weekly · Gemini | Models in the Gemini group |
| `3p-5h` | 5-hour · Claude and GPT | Models in the Claude and GPT group |
| `3p-weekly` | Weekly · Claude and GPT | Models in the Claude and GPT group |

All four rows always show for an account with a plan or a free account; one Antigravity didn't report says **Not reported**, and a limit with no reset time shows none. Each row carries its group's models as its scope. That is a new kind of scope beside the existing ones, and each of the four has its own kind, so a saved limit stop finds its row again. The existing counted-limits rule then compares a model only with limits whose scope includes it, which gives AC-LIMIT-02 everywhere that rule is already used: starting an activity, resuming after a limit, What happens next and the model's shown usage.

The threshold is one more entry in the thresholds by agent, 95 until changed. The one threshold a settings file of schema 4 or older holds carries over to Claude Code, Codex and Cursor CLI only, so an upgrade never sets Antigravity's.

Replaces in part: [Accounts and Usage, §Account Readings, §The Accounts Card, §Thresholds and §Interfaces](../kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md) (a fourth agent, its limit names and its threshold; a limit scoped to a group of models).

### How the account pays

The first matching row applies.

| What the reading shows | Treated as | Kiln |
|---|---|---|
| Signed in with a Gemini API key | Gemini API key | Asks first |
| Google Cloud sign-in with a Cloud project set, and no plan or license tier | Google Cloud project | Asks first |
| A Google sign-in, at least one metered limit, and a Google AI tier (`g1-…`) | Personal, on that plan | Uses it |
| A Google sign-in, at least one metered limit, the free tier, and a `gmail.com` or `googlemail.com` address | Personal, free | Uses it |
| Anything else, including a Google sign-in whose plan read failed | Not identified | Can't use it |

Google AI plans are sold only to personal accounts, so their tier settles it. A free-tier account with another address could be a Workspace account on its starter quota, so it isn't used (BILL-002). The entry then says Kiln can't tell that this is a personal account, and lists what works. The Pro plan was *measured* on a real account and the API key with a made-up key; the other rows are ACCT-001.

A failed plan read after an earlier good one for the same email and sign-in method keeps the earlier answer, as a failed reading keeps its last good values today. An account that has never been identified stays unavailable until a Refresh succeeds.

**Separate charges.** An API key or Cloud project gives a billing card of the existing kind: Google bills each request from the first, no spending limit is known, and the activities that would use it. The acceptance, its scope to one run, the skipped fallback and the checks before launch are the existing ones. The wording is the mockup's "charged separately" state.

Replaces in part: [Cursor CLI and Ordered Fallbacks, §Spending authority](../kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md) (adds Antigravity's accounts and the two it bills separately).

**The billing line** names the plan, or who bills, then AI credits: on or off from `/config`, and unknown when that field is missing. It is left out for a free account and one charged separately, which have no credits. Kiln never changes the setting.

### Not ready

Not installed, too old, not signed in, model not offered and skill not found are the existing kinds of failed check, with Antigravity's wording and fix. Not signed in uses AC-READY-01's sentence in the entry, the picker and a refused command.

Kiln checks each required skill against the list `agy -p "/skills" --output-format json` gives in each folder the run works in. *Measured:* it runs no model, saves no conversation, gives each skill's path, and leaves out a skill file Antigravity can't parse. If the list can't be read, the check fails and says so. The fix names the folders Antigravity reads: `.agents/skills` in the repository, `~/.agents/skills` and `~/.gemini/config/skills`.

## Running a Session

**AC-RUN-01, AC-RUN-02, AC-RUN-04, AC-RUN-05**

1. Start `agy acp` in the activity's worktree, with the run's other worktrees as additional folders.
2. Open a new conversation, or resume the saved one by ID. Save the conversation ID and process ID before any prompt.
3. Set the model, the effort and `auto` mode, and confirm all three.
4. Send the activity's prompt, the one the other agents get, with the note below.
5. Read events until the turn that answers the last accepted prompt ends, then close the program's input. *Measured:* the program exits about a second later, and a turn stays open until its background commands and subagents finish. A server Antigravity marks as a daemon is the exception: the turn ends without it, and it keeps running after the program exits. The existing instruction to stop servers no longer needed goes to these sessions too.

**The note** tells the session that nobody can answer questions, that it should request an action the work needs rather than skip it because it might need approval, and that commands which write to Git or use the network must run outside the sandbox from the start. *Measured:* Antigravity's sandbox blocks both; the agent retries outside it and its own review allows that, but one command lost 82 seconds first. Told that nobody can approve actions, a session skipped a forced push without requesting it, so there was no refusal to record; with this wording it requested the push.

Any other request the program makes of Kiln is answered as unsupported, so a question never holds a session open.

**What people see.** Messages, actions and their results map to the session events Kiln already shows, so the page, terminal, saved output and control API need only the agent's name. The model shows as its display name with its effort. *Measured:* a subagent's own commands don't appear in the stream, except one that needs approval.

**After Kiln restarts.** The program ends when Kiln's end of its input closes. If the saved process is still running, with the same process ID and start time, Kiln stops it, then resumes the conversation by the existing recovery rules.

**The person's setup.** Kiln passes everything for one session and writes no Antigravity file. Some terminals put a wrapper named `agy` first on `PATH` that adds the terminal's own hooks to the person's setup; where the wrapper has a documented switch to skip that, Kiln sets it for the processes it starts.

## Refused Actions

**AC-RUN-03**

| What the session sends | What it is |
|---|---|
| A finished action with a non-zero exit code | A command that ran and failed. Kiln does nothing |
| A command the sandbox blocked, then the same command run outside it | Also a failed command: nothing refused it for good |
| A permission request, marked as escalated by Antigravity's review | A refused action: Kiln answers with the refusal and records it |

All three were *measured*, including a request raised by a subagent, which arrives in the same session. A refusal record holds the command or action as Antigravity worded it, the reason Antigravity gave when there is one, and the time.

**Carrying on.** When a turn ends after a refusal, Kiln sends one follow-up in the same conversation: nobody is here to approve actions, don't retry or work around the refused one, carry on with the rest, and say at the end what couldn't be done. *Measured:* the agent then finished the remaining steps and reported the refused one. A subagent's refusal ends the turn the same way and gets the same follow-up. Kiln stops sending follow-ups after 10 in an attempt, or when the same action is refused twice. The turn's end is then the activity's end. A pending Pause now also prevents one.

**Deciding the result.**

- **Work that Git or GitHub shows** is judged by the existing checks alone. A refusal doesn't fail it.
- **A preflight** that reports ready with any refusal recorded in its session becomes a new outcome, `refused_actions`. It stops at the preflight's Needs you page. The headline counts the refused actions and the items name them, in place of the report's own. Check Preflight again and Mark complete are unchanged.
- **Any other stop** of an attempt that has refusals shows them in a "Refused by Antigravity CLI in this session" block on the Needs you screen, and in the control API's stop details.

Replaces in part: [Build Preflight, §Reading the Result and §The Preflight Stop](../kiln-build-preflight/kiln-build-preflight-technical-design.md) (a ready report with refused actions stops, and what that stop shows).

## Reaching a Limit During Work

**AC-LIMIT-04**

When a turn ends in an error, or ends normally with the activity not done, Kiln takes a fresh usage reading before deciding why. If a limit that counts for the running model is at 100%, the stop is a usage-limit stop: it carries that limit's card name and reset, and the longer wait when both are used up. From there the existing recovery applies, including the person's settings and resuming the same conversation and model at the first reading with neither counted limit at 100%.

With AI credits on or unknown, a session carries on past a used-up limit, so a normal end is then never read as a limit stop; only an error is. If the reading fails, the stop is handled as an ordinary failed session and the error text is shown.

Replaces in part: [Usage Limit Recovery, §Recognizing a Usage Limit](../kiln-usage-limit-recovery/technical-design.md) (for Antigravity, a reading decides instead of the session's own report).

## Live Controls

**AC-CTRL-01 to AC-CTRL-03**

### Send a message

A message is one more prompt on the running session, sent once through the existing journal, with the text exactly as typed. *Measured:* the turn under way ends at once as replaced, its running action finishes, and the agent then follows the message. So:

- The replaced turn's end is not the activity's end. The activity ends with the turn that answers the last accepted prompt.
- The receipt reads **Sent** when the write completes and **Received** at the first agent output or new action of the message's own turn.
- If the session ends between the two, the message is **Delivery uncertain** under the existing rules and is never sent again by Kiln.

Limits on size and on one unsettled message at a time are those for Claude Code.

### Pause now

1. The hold is recorded at once, so nothing new starts, as today.
2. Kiln waits while an action is in flight in the session or a subagent's command is running. The stream doesn't show a subagent's commands, so those are read from the program's child processes: each command leads its own process group, while helper servers share the program's (*measured*). A command marked as a daemon is left out, because it never finishes.
3. Kiln cancels the turn at the first of these: nothing is left to wait for, or a new action starts, announced in the stream or seen as a subagent's new command. In the same step it records the stop in the gate.
4. When the turn reports cancelled and the program has exited, the conversation is released and the paused page shows.

If no action is under way, the cancel goes at once. A long test run the agent is waiting on therefore finishes, and an agent that keeps working beside a background command can't put the pause off.

**What cancelling interrupts.** *Measured:* it ends everything the session has running, including background commands, daemons and a subagent's work. A shell command cancelled as it was announced never ran, but a file edit was still written. The conversation stays intact, and the resumed session sees what was cut off. The paused page's last command is the one that finished, and a background command that was stopped is named with it (CTRL-003).

Cancel pause works until step 3, by the same gate lock that decides it for Claude Code. A command that never finishes keeps the pause pending only while the agent waits on it, and shows as what it waits for, as now.

Pause after this phase is the engine's own and doesn't change.

Replaces in part: [Pause Now, §The Stop and Cancel](../kiln-pause-now/kiln-pause-now-technical-design.md) (the gate's stop can be a cancelled turn); [Live Session Control, §Message Delivery and Attempt Settlement and §Safe Checkpoint and Release](../kiln-live-session-control/kiln-live-session-control-technical-design.md) (Antigravity's receipts and checkpoint).

### Take over and hand back

The paused page's command is `cd <worktree> && agy --conversation <id> --model <model with effort>`. *Measured:* a conversation paused this way continued in a separate `agy` process on the named model, and then in a new ACP session that remembered the turn in between. Opening it in Antigravity's full-screen terminal was seen only as far as its first-run setup, so AC-PROOF-02 proves the rest.

Resume, with or without a note, and Check again are the existing paths and checks.

**Two controllers.** Before resuming, Kiln looks for the conversation in a terminal: a process holding the lock Antigravity keeps on an open conversation, or a process of the installed program whose arguments name its ID, by any of `--conversation`, `--resume` or `-r`. The running process isn't always named `agy`: Homebrew's runs as `antigravity`. Either one holds the resume with "Exit Antigravity CLI, then press Resume." A lock file nobody holds is ignored, because Antigravity leaves them behind. Kiln's own ACP sessions hold no such lock, and Antigravity lets a second program resume an open conversation (*measured*), so this check is the only guard. Kiln only checks who holds the lock and never reads, takes or removes it. A failed check holds the resume too.

Replaces in part: [Live Session Control, §Terminal Ownership and Hand-back](../kiln-live-session-control/kiln-live-session-control-technical-design.md) (how Kiln sees an Antigravity conversation open in a terminal).

## Interfaces

### Antigravity over ACP

| Call or event | Use |
|---|---|
| `initialize` | Version and capabilities; a missing one this design needs is a failed check |
| `session/new`, `session/resume` | Start, or continue by conversation ID. Returns models, modes, settings and the plan tier |
| `session/set_config_option` with `model`, `thought_level`, `mode` | Set the choice; the reply carries the values in force |
| `session/prompt` | The activity's prompt, a person's message, a reply on resume, or the follow-up after a refusal |
| `session/update` | Messages, actions and action results |
| `session/request_permission` | A refused action; Kiln selects the `reject_once` option |
| `session/cancel` | Pause now, and Kiln stopping a session |

An unknown event is kept in the raw session log and otherwise ignored. A message that isn't valid JSON-RPC, or an unexpected exit, ends the attempt as a failed session.

### Commands and control API

No command or route is added. Wherever an agent is named, `antigravity` is accepted and returned, with its name "Antigravity CLI": `--agent antigravity --model gemini-neon --effort high`, `--threshold 90 --agent antigravity`, `kiln account`, the model defaults and model routes, and the snapshot's `accounts`.

Additions to existing payloads:

```
accounts.entries[].limits[].group?:  "gemini" | "claude_gpt"        Antigravity only
models.antigravity[]:                { family, name, efforts[], group: "gemini" | "claude_gpt" | "unknown" | null }
                                     null for an account charged separately
stop.refusedActions?[]:              { action, reason?, at }
preflight.outcome:                   gains "refused_actions"
live view and pause `agent`:         gains "Antigravity"
```

## Data Models

```
AgentId:            gains "antigravity"
Saved choice:       { agentId: "antigravity", family, effort }     in Model defaults and for one activity
SessionRecord:      gains antigravity: { family, base, conversationId }
SessionRun:         gains antigravity: { confirmed: { model, effort, mode },
                                         refusals[]: { action, reason?, at }, followUps: number }
                    its process ID and start time are the existing fields
Limit scope:        gains { by: "group", name: "gemini" | "claude_gpt", models[] }
Limit kinds:        gains one for each of the four limits
Account reading:    { kind: "personal" | "api_key" | "cloud_project" | "unidentified",
                      email?, plan?, credits?: "on" | "off" | "unknown", limits[], models[], readAt }
Gate stop.by:       gains "cancel"
```

**Settings files** go from schema 5 to 6, because an older Kiln can't read a settings file naming an agent it doesn't know. Reading schema 5 adds the threshold of 95. **PRD records** take the next schema version, and older records load with no refusals. A conversation belongs to its session and refusals to the run they happened in, so a preflight is judged on the refusals of every run in its session. An older Kiln refuses either newer file with its existing message to update.

## Integration Points

- **Google:** only through `agy`. Kiln makes no request to Google itself.
- **The Enso Method:** sessions run the same installed skills with the same prompts. The note in §Running a Session is in the launch prompt, so no skill changes and nothing is written into the repository.
- **Guides:** `README.md` and `docs/kiln-command-line-and-bot-control.md` gain what AC-GUIDE-01 lists. Lists of agents in command help come from the one agent list.
- **Validation page:** `docs/release/kiln-antigravity-macos-validation.md`, in the form of the Codex and Cursor pages. Every model, control, limit and way of paying is labelled observed live, simulated or not tested.

## Delivery

**Before the build**

- The product owner puts the **Google AI Ultra plan ($99.99 a month)** in place on the personal account the build computer's Antigravity CLI is signed in to, with AI credits off.
- As the build starts, the preflight checks with §One reading's commands that the account reports an Ultra plan and that no more than half of its weekly Gemini limit is used, which leaves room for the proof build and a repeat. If either fails, the preflight lists it for the product owner.

**Hands-on work**

- The person at the build computer opens `agy` once in a terminal and finishes its first-run screens. They are full-screen choices about that person's own setup, so Kiln and its builders leave them alone. Takeover can't be proved before this, so it belongs in the first phase.

**Proof**

- **A real build (AC-PROOF-01):** packaged Kiln takes a small two-phase PRD in a private throwaway GitHub repository from Start to its pull request, every session on a Gemini model.
- **Fallbacks and controls (AC-PROOF-02):** real sessions with simulated usage readings move one phase to Antigravity and one away from it. A message, Pause now, a takeover in the full-screen terminal and a resume each run on a live session.
- **What only simulation reaches:** a used-up limit, an API key's charges, a Cloud project and an unidentified account use recorded or made-up responses, and the validation page says so.
- Automated tests run against a stand-in that replays recorded ACP sessions. Recordings have email addresses, paths and conversation IDs replaced before they are committed.

**Expected build spend:** no metered spend beyond the plan. This design's trials used about 2% of a Pro plan's weekly Gemini limit. The two-phase build (AC-PROOF-01) and the live controls (AC-PROOF-02) are the only large uses.

**After the build:** the normal Kiln release. This is new functionality, so a minor version.

## Criteria Coverage

| Criteria | Where |
|---|---|
| AC-CHOOSE-01 to AC-CHOOSE-07 | §Choosing a Model; §Commands and control API; §Data Models |
| AC-LIMIT-01 to AC-LIMIT-03 | §One reading; §Limits |
| AC-LIMIT-04 | §Reaching a Limit During Work |
| AC-READY-01, AC-READY-02 | §One reading; §Not ready |
| AC-BILL-01 to AC-BILL-03 | §How the account pays |
| AC-RUN-01, AC-RUN-02, AC-RUN-04, AC-RUN-05 | §Running a Session; §Design Decisions |
| AC-RUN-03 | §Refused Actions |
| AC-CTRL-01, AC-CTRL-02 | §Send a message; §Pause now; §Take over and hand back |
| AC-CTRL-03 | §Take over and hand back, Two controllers |
| AC-PROOF-01 to AC-PROOF-03 | §Delivery, Proof; §Integration Points |
| AC-GUIDE-01 | §Integration Points |

## Open Questions

None blocks the build.

- **Does a session waiting on a long command announce actions that only check on it?** In short trials it waited without any. If a longer one does, those mustn't count as a new action in §Pause now, or the pause would cut off the command it is waiting for. Check with a command of several minutes.
- **How does `agy models` list a custom model?** None was set up to look at. Kiln needs to tell one from the account's own models to leave it out (§Choosing a Model); `/config` reports custom models in `customModelsConfig`. Check with one configured in a private folder.

Two more facts could not be reached from a Pro account, and the design takes the safe side of each:

- **ACCT-001:** what the other kinds of account report. One Kiln can't identify can't be used.
- **LIMIT-001:** how a session stopped by a used-up limit reports it. A usage reading decides.
