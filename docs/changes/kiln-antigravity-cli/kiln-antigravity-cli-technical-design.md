# Technical Design: Kiln Antigravity CLI

**PRD:** [Kiln Antigravity CLI](kiln-antigravity-cli-prd.md) · **Assumptions:** [Kiln Antigravity CLI assumptions](kiln-antigravity-cli-assumptions.md) · **Mockup:** [seven states](mockups/kiln-antigravity-cli-mockup.html)

## Overview

Antigravity CLI becomes Kiln's fourth agent, `antigravity`. Kiln runs each session as one `agy acp` process and talks to it over the Agent Client Protocol (ACP), JSON messages on the program's input and output. That one interface starts and resumes a conversation, sets its model, streams its messages and actions, takes a message during work, reports a refused action and stops between actions. Nothing is installed in the person's Antigravity setup.

Four decisions carry the rest:

- **Sessions run in Antigravity's `auto` mode**, and Kiln refuses whatever that mode asks a person to approve. In live trials this edited, tested, committed and pushed with nobody there, so no Always-approve tag is needed. A computer that can't run Antigravity's terminal sandbox is the exception (§Running a Session, "Without the terminal sandbox").
- **Pause now cancels the turn when the action under way finishes, or as the session announces another that does more than check on it.** No hook is needed. Cancelling also ends anything left running in the background (CTRL-003).
- **Each limit carries the group of models it covers**, and a session records its group once a reading places its model, at launch when it can, so the rule for which limits count and the wait after a limit keep the two pairs apart.
- **The account is read through commands that run no model.** An account Kiln can't identify can't be used.

Statements marked *measured* come from live sessions on `agy` 1.5.32 on macOS, on a personal Google AI Pro plan, on 2026-12-16 and 2026-12-17.

## Existing Code

**Posture: Preserve.** Kiln is released, and its other agents keep their behavior. The parts on the PRD's design list are changed to match the mockup on the screens it names.

- **Reused:** the choice resolver, thresholds and counted limits; account entries and the separate-charges acceptance; the live gate, message journal and receipts, ownership checks and paused page; usage-limit waits; the Git and GitHub checks that decide an activity is done; the packaged proof-run tooling.
- **Keep:** a run that names Antigravity nowhere never waits on it. Its reads run beside the others, and a failure or timeout shows only in its own entry.
- **Keep:** live controls work on macOS, and on the activities where Claude Code has them. Antigravity adds no new platform or activity. Off macOS it runs as Claude Code and Codex do: it can be picked and run, without a message, Pause now, takeover or the check for its conversation open in a terminal (§Take over and hand back, "Two controllers"), and the reason Kiln gives for not offering those controls names Antigravity CLI too. It runs as one child process with no terminal multiplexer, so it doesn't take Cursor CLI's not-ready route there.
- **Change:** code that picks its behavior by agent falls through to Claude Code or Codex for one it doesn't know, launching, billing, the saved-conversation check and the usage-limit wait's reading request, schedule and reading arrival included. Each such place names Antigravity, and an unknown agent becomes an error there; the compatibility notice names and the command contracts' feature list gain Antigravity CLI command evidence.
- **Change:** places that know only some agents gain Antigravity's:
  - the owned-process code reads `run.codex ?? run.cursor` (`src/session/codex-owned-processes.ts`); it gains Antigravity's run, and its messages stop naming only Codex
  - the engine's restart cleanup stops owned processes only for a Cursor CLI run (`src/engine/engine.ts`, about line 5566); it gains Antigravity's
  - the snapshot shows only `session.codex?.resumeError` (`src/engine/snapshot.ts:159`); it shows Antigravity's too
  - the account reading view (`AccountReading`, `src/engine/account-readings.ts`) gains `aiCredits` and `accountKind`
  - `liveAgentName` (`src/live/target.ts:28`) returns "Claude" for every agent but Cursor, and `liveAgent()` (`src/engine/engine.ts:1510`) returns only "Claude" or "Cursor"; both gain Antigravity CLI, so the carry-on wording names it
  - the live gate keys `operations` by tool call ID (`src/live/gate.ts:22`); Antigravity's operations are keyed per announcement rather than by call ID alone (§Pause now, step 2)
  - the message box closes while any message is Submitting (`src/engine/engine.ts:1457-1458`); for Antigravity it stays open below 32 while messages wait (§Send a message)
  - `feedbackGoesLive` (`src/engine/engine.ts:8611`) admits only Claude Code; it gains Antigravity. `deliverFeedback` (`engine.ts:8578`) gains the one-at-a-time queue, and Antigravity's Received feeds `observeFeedbackReceipt` (`engine.ts:8625`), which today reads only Claude Code's receipt (§Send a message)
  - the delivery status's command list (`deliveryCommands`, `src/engine/engine.ts:5317`) reads Cursor CLI's runs and Codex's history, and falls through to reading Claude Code transcripts for any other agent (`engine.ts:5332`); it gains Antigravity's runs
  - `runBegan` and `conversationBegan` (`src/engine/stopped-phase.ts:13-27`) gain Antigravity's rule (§Running a Session, "A conversation began"), and `conversationBegan` stops treating a recorded model as begun for it; `launchFailure`'s `ran` (`stopped-phase.ts:115`) gains an Antigravity value instead of falling to "claude"
- **Keep:** a conversation belongs to the agent that started it, and a started activity never moves to another agent mid-conversation.

## Architecture

### Workload Type and Starting Point

No new service or process outlives a session. The Antigravity agent sits beside the Claude Code, Codex and Cursor CLI agents in the local engine and follows the closest one, Claude Code's: one long-lived child process for each session, with structured input and output.

### Storage

Kiln's existing settings files and PRD records, each one schema version later (§Data Models). The account read uses a temporary private folder (§One reading).

### Dependencies

The installed `agy` program, **1.5.32 or later**, found on `PATH`. It is the first version these interfaces were measured on. Kiln adds no package: ACP is a small set of JSON-RPC calls, listed in §Interfaces.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Session interface | `agy acp`, one process per session, for every activity | It is the only interface that gives live messages, refusals and a stop between actions without adding to the person's setup or the repository (AC-RUN-04, AC-CTRL-01). |
| Permission | `auto` mode; every permission request is answered with a refusal. Without the terminal sandbox, always-approve (§Running a Session) | Nobody is there to answer, and Claude Code sessions already run this way. *Measured:* commits, pushes and worktree commits ran with no request. |
| What a session leaves running | Stopped when the attempt ends, as for Cursor CLI and Codex | A daemon Antigravity keeps after its turn would otherwise outlive the program, hold ports and keep a pause from releasing (*measured*: it runs on after the program exits). Claude Code waits instead, but it has a hook that stops new work; Antigravity doesn't. |
| Carrying on after a refusal | After a refused request, Kiln sends a short follow-up, at most 10 in an attempt | *Measured:* Antigravity ends its turn when a request is refused, so without this one unneeded action would end a phase. A block by a hook doesn't end the turn, so it gets none. The bound only stops a loop. |
| Model choice saved | A family and an effort, such as `gemini-neon` and `high` | Families run on the newest version the account offers (AC-CHOOSE-02), so a saved choice can't name a version. |
| Model confirmed | Set and read back before every first prompt, on start and on resume | *Measured:* a resumed conversation comes back on Antigravity's own default model and mode, not the ones it last used. |
| Which models draw on which limits | The model names in the usage report's own groups | Antigravity states the grouping, so a new model is placed without a Kiln release. One it doesn't name is under **Limits unknown**. |
| What proves a limit stopped a session | Antigravity's own quota message at the end of the turn; without one, a fresh usage reading | *Measured:* it refuses work while the reading still shows a little left, so the reading alone misses the stop (§Reaching a Limit During Work). The reading names the limit and its exact reset |
| Skills a session can use | Antigravity's own list, from its `/skills` command | It names exactly what loads. A file in a skills folder that Antigravity can't parse doesn't, and the folders alone don't show that. |
| API-key credential | The kind only, never a digest of the key | AC-RUN-04 forbids reading Antigravity's sign-in credentials. The gap this leaves (a key swapped across a restart in one run) is narrow and bills the same person's key. |
| Plan name and tier | Read from a short ACP session in a private folder, with no prompt sent; when that returns authentication required (`-32000`), retry without `--gemini-dir` and clean up the empty conversation | It is the only supported source of the plan name. The private folder keeps the empty conversation out of the person's history when credentials live in an OS keyring (macOS). Where `agy` uses file-based token storage inside `--gemini-dir` (Linux over SSH or without a Secret Service keyring), the private folder hides the token, so Kiln retries on `agy`'s default folder (with `--log-file` in Kiln's private folder), closes the session, and deletes the empty conversation via `agy conversations clean --yes <id>` without ever reading or copying credentials (AC-RUN-04). |

## Choosing a Model

**AC-CHOOSE-01 to AC-CHOOSE-07**

**The list.** `agy models` gives each model as an ID with its effort and a display name, such as `gemini-4-neon-high` and "Gemini 4 Neon (High)". Kiln drops the effort and the version to get the family: `gemini-neon`, `gemini-carbon`, `gemini-hydrogen`, `claude-opus`, `claude-sonnet`. It offers the newest version of each family, with that version's efforts. An ID that doesn't fit this pattern is its own family, shown by its display name.

Custom models the person has set up in Antigravity aren't offered. Antigravity reads them only when it runs on a Gemini API key and ignores them under a Google sign-in (Google's settings reference), so one can't bill a key while the account reads as a personal plan. `agy models` lists a custom model with the same text as its ID and display name, while every built-in model's ID differs from its name (*measured* with a made-up key), so Kiln drops any entry whose ID equals its name before building families. It doesn't match against `/config`'s `customModelsConfig`, because a custom model can share a built-in's ID. `agy acp` never lists a custom model and refuses to select one ("Unknown model ID") before any prompt, with an API key or a Google sign-in (*measured*), so one that slipped through is refused at launch (Running the pick, below).

**Groups.** A model goes under the usage group whose description lists its display name without the effort, such as "Gemini 4 Neon": **Gemini limits** for "Gemini Models", **Claude and GPT limits** for "Claude and GPT models". The two commands don't always name a model alike: *measured* on 1.5.32, during the packaged proof, `agy models` listed "Gemini Neon (High)" while `agy usage` listed "Gemini 4 Neon", and a minute later both read "Gemini 4 Neon". So when no name matches exactly, a name with no version number matches the same name with one; two names with different versions never match, so a newer version the report doesn't name stays under **Limits unknown**. Within a group, models keep the order Antigravity lists them in. A model in neither, or any model while usage can't be read, goes under **Limits unknown**. Its usage reads as unknown and existing rules for unknown usage apply. An account charged separately: AC-CHOOSE-02.

**Gemini Pro Orchestrator.** Every ID starting `gemini-pro-orchestrator` is dropped before families are built, so no picker, command or saved choice can hold one. A command that names one gets the reason in AC-CHOOSE-03.

**Where a new choice starts.** One function gives it: `gemini-neon` at `high`, else `gemini-hydrogen` at `high`, else the first model listed, at `high` when it offers that and its first listed effort otherwise. The editors and the one-model start below both use it.

**A computer without Claude Code or Codex.** While no model choice is saved, neither of those is installed and `agy` is, the settings in force are One model for everything on Antigravity with that start choice. A model choice is saved once the settings in force hold a mode, a one model, or a first choice or fallback in any row. A threshold or fallback setting saved on its own doesn't count: neither is in force under One model for everything, so saving one, such as Antigravity CLI's threshold, keeps the computer on Antigravity, and the saved value waits for the person to switch to Model for each kind of work. When Cursor CLI is also installed, this start takes precedence; the start for a computer with only Cursor CLI keeps its own rule. Nothing is written until the person saves, as for the Codex-only start today. While the account can't list models, the choice is shown without a model and Start gives the failed check's instruction.

Replaces in part: [Model Modes, §Settings in Force and §Resolving a Choice](../kiln-model-modes/kiln-model-modes-technical-design.md) (the one model a computer starts with when only Antigravity CLI, or only it and Cursor CLI, is installed); [Cursor CLI and Ordered Fallbacks, §Choosing and saving a model](../kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md) (such a computer with Cursor CLI no longer waits for a pick).

**Running the pick.** At launch Kiln resolves the family to the base model the account offers now, such as `gemini-4-neon`, and records both. It sets the model and effort, then compares the session's reported values with what it asked for. A refusal or a difference ends the session before any prompt and is handled as a refused model is for the other agents. A conversation resumes on the recorded base model, even when the family has a newer version.

**A plan reading** on Antigravity CLI sets the base model the account offers for the saved family at that moment, read from the model list Kiln already holds, or read first when none is held yet. A family the list no longer offers refuses the reading with "Antigravity CLI's model list doesn't offer <model>.", as a launch is refused (§Not ready).

**Upgrades.** Shipped choices don't change, and loading older settings writes nothing, Antigravity CLI's threshold included (§Limits).

## Account, Limits and Billing

**AC-LIMIT-01 to AC-LIMIT-03 · AC-READY-01, AC-READY-02 · AC-BILL-01 to AC-BILL-03**

### One reading

A reading runs these steps in order and stops at the first that settles it. None sends a prompt, so none uses the allowance (*measured*). Each step has a timeout, and the reading runs when the other agents' do: on the schedule, on Refresh and before a launch that could use it. Readings use the environment sessions launch with and, before a launch, the session's worktree. The folder can't change who pays: `agy` reads the model provider and Cloud project only from the person's own settings, and a repository's `.agents/` folder holds only skills, hooks, MCP servers and plugins (Google's settings reference).

| Step | What it runs | What it gives |
|---|---|---|
| 1 | `agy --version` | Installed, and at a supported version |
| 2 | `agy models` | The models, or not signed in: it fails at once with a "Please sign in" message. Later steps never run signed out, where `agy` would wait for a browser sign-in |
| 3 | `agy -p "/config" --output-format json` with `--log-file` in Kiln's private folder | The model provider, any Cloud project, whether AI credits are on and the Tool Permission setting (`toolPermission`); from the log, the signed-in email, how it signed in, and why the terminal sandbox can't run here, when it can't (`Terminal sandbox unavailable: <reason>`). No conversation is created |
| 4 | `agy usage --json` | The limits and the models each covers |
| 5 | For a Google sign-in, and for a Google Cloud sign-in with a Cloud project set: `agy acp --gemini-dir <private folder>`, opening a session and closing it; if `session/new` returns `-32000` (authentication required, as on file-based token storage where `--gemini-dir` hides the token), retry `agy acp --log-file <private folder>/acp.log`, close the session (`session/close`), and delete the throwaway conversation via `agy conversations clean --yes <id>` | The plan's name and tier, or that the account has none. Nothing is written to the person's folder when the isolated read succeeds; on the file-backed fallback, the empty conversation and its empty `brain/<id>` folder are removed immediately |

**A command `agy` doesn't know runs as a prompt** (*measured*), which would use the allowance on every reading and save a conversation. So each `agy -p` command Kiln runs must come back naming that command, with no turns used. If one doesn't, Kiln stops running it until the installed version changes, and what it gives reads as unknown.

The log and the private folder are deleted when the reading ends, and at startup if a crash left them. The folder is deleted once `agy acp` has exited, or after 5 seconds: *measured* during the packaged proof, the program writes into it while it shuts down, and deleting it sooner failed the whole reading. A folder that still can't be deleted is left for the startup sweep and never fails the reading. When step 5 falls back to `agy`'s default folder on `-32000`, Kiln waits for `agy acp` to exit before running `agy conversations clean --yes <id>` and removes `~/.gemini/antigravity-cli/brain/<id>` only if it contains no files (empty subdirectories only), so repeated readings leave no empty conversations or directories behind; cleanup is best-effort and never fails the reading. Kiln keeps the email, sign-in method (`authMethod`), plan, kind of account (`accountKind`), any Cloud project, limits and AI credits setting (`aiCredits`), as it does for other agents. It never opens Antigravity's credential files or its keychain entry: `agy` itself uses them (AC-RUN-04). If the email or sign-in method differs between two readings, the later account replaces the earlier one and nothing is combined; a conversation already under way carries on (§How the account pays).

### Limits

Percent used is 100 × (1 − the reported remaining fraction), rounded to four decimal places so that 0.05 remaining reads exactly 95. The rules use that figure. Wherever Kiln shows an Antigravity percent (the card, sentences, the waiting screen, command output) it shows the whole percent below it, so 99.6% shows as 99%, and 100% shows only when nothing remains. Thresholds are whole numbers, so the figure shown passes a threshold exactly when the rules do; rounding to the nearest would show 94.6 as 95% with no threshold reached.

| Reported limit | Name on the card and in sentences | Counts for |
|---|---|---|
| `gemini-5h` | 5-hour · Gemini | Models in the Gemini group |
| `gemini-weekly` | Weekly · Gemini | Models in the Gemini group |
| `3p-5h` | 5-hour · Claude and GPT | Models in the Claude and GPT group |
| `3p-weekly` | Weekly · Claude and GPT | Models in the Claude and GPT group |

All four rows always show on the card for an account with a plan or a free account. A limit Antigravity doesn't list is not part of the reading. The card adds it as **Not reported**, as it does for the other agents' missing limits, so it never counts for a model and never makes an account unreadable. A free or Google AI Plus account therefore reads, as a first choice or a fallback, from its weekly Gemini limit alone. A limit Antigravity lists without a usable fraction reads **Unknown** and counts. A limit with no reset time shows none; the Claude and GPT limits carry no reset time in a live reading (*measured*). Each row carries its group as its scope, and each of the four has its own limit kind, so a saved limit stop finds its row again. Kiln matches each name a group lists to the models in the same reading's `agy models` list, comparing it with each display name minus its effort. The scope keeps the matched base models and their families, so a saved choice (a family) and a running session (a base model) both find their limits. The counted-limits rule gains a group case: a group-scoped limit counts only for a model in its scope. This gives AC-LIMIT-02 where that rule decides: starting an activity, What happens next, the model's shown usage, and a wait before the start. A wait after a limit is in §Reaching a Limit During Work.

The threshold is one more entry in the thresholds by agent. A settings file holds only the thresholds the person set and an absent one reads 95, so Antigravity CLI's counts as set only once the person sets it; nothing writes it at load. Both places that spread one old threshold across agents, loading a settings file of schema 4 or older and reading an old snapshot's single threshold, spread it to Claude Code, Codex and Cursor CLI only, so an upgrade never sets Antigravity CLI's. Command output and the snapshot report the one `fallback.threshold` while every agent in play has the same threshold, so a bot never reads a number that is wrong for one of them. Antigravity CLI is in play once its threshold is set or a choice in the settings, or the run, being reported names it. So after an upgrade, 80 on the other three still reads 80 until the person sets Antigravity CLI's threshold or picks it. A save that carries the shown thresholds still compares all four agents, so it never writes Antigravity CLI's threshold unasked. `--threshold N` without `--agent`, and the control API's single `threshold`, set all four agents.

Replaces in part: [Accounts and Usage, §Account Readings, §The Accounts Card, §Thresholds and §Interfaces](../kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md) (a fourth agent, its limit names and its threshold; a limit scoped to a group of models).

### How the account pays

The first matching row applies.

| What the reading shows | Treated as | Kiln |
|---|---|---|
| Signed in with a Gemini API key | Gemini API key | Asks first |
| Google Cloud sign-in with a Cloud project set, whose plan read (step 5) answered with no plan or license tier | Google Cloud project | Asks first |
| A Google sign-in, at least one metered limit, and a Google AI tier (`g1-…`) | Personal, on that plan | Uses it |
| A Google sign-in, at least one metered limit, the free tier, and a `gmail.com` or `googlemail.com` address | Personal, free | Uses it |
| Anything else, including a Google sign-in or a Cloud sign-in whose plan read failed, and a Cloud sign-in that carries a license tier (and the two cases in §How the account pays, "Who pays and which credential") | Not identified | Can't use it |

Google AI plans are sold only to personal accounts, so their tier settles it. A license tier on a Cloud sign-in is what tells Gemini Enterprise from a Cloud project billed for each request (ACCT-001), so the plan read is taken there too, and only a read that answered with no tier makes the account a Cloud project: a refused or failed read doesn't. The entry then says the sign-in has a Gemini license, or that Kiln couldn't read whether it has one. A free-tier account with another address could be a Workspace account on its starter quota, so it isn't used (BILL-002). The entry then says Kiln can't tell that this is a personal account, and lists what works. The Pro plan and the $99.99 Ultra plan (tier `g1-ultra-lite-tier`) were *measured* on a real account and the API key with a made-up key; the other rows are ACCT-001.

A failed plan read after an earlier good one for the same email and sign-in method keeps the earlier answer, as a failed reading keeps its last good values today; a Cloud sign-in keeps it only for the same project. An account that has never been identified stays unavailable until a Refresh succeeds.

**A conversation under way.** The table decides whether a new conversation can start, such as the next phase's. A conversation that started on an account Kiln uses carries on at resume, restart, retry and hand-back, on whichever account `agy` is signed in to now, also when the reading fails or the email or sign-in method has changed (AC-SPEND-04). Only a reading that shows a Gemini API key or a Cloud project stops it: the separate-charges card comes before the next request, and the conversation is kept. A Google Cloud sign-in with a project whose license Kiln couldn't read may be a Cloud project, so it stops the conversation too, with its sentence in place of the card, until a Refresh reads the license. No reading identifies a Workspace account, and a Cloud sign-in that carries a license is not billed for each request, so neither stops a conversation, and a free-tier account with another address is not such evidence. A sign-in, quota or model-access refusal from `agy` itself is handled as one is for the other agents.

**Separate charges.** An API key or Cloud project gives a billing card of the existing kind: Google bills each request from the first, no spending limit is known, and the activities that would use it. The acceptance, its scope to one run, the skipped fallback and the checks before launch are the existing ones. The wording is the mockup's "charged separately" state.

**Who pays and which credential.** For a Gemini API key the payer reads "Gemini API key", as `agy` itself shows it, and the credential is that kind alone. Kiln never reads, digests or saves the key (AC-RUN-04), so a different key put in place after a Kiln restart within the same run isn't noticed; the acceptance is for that run only. For a Cloud project the payer is `/config`'s `gcp.project`, and the credential is the kind, project, location and email, so another project is another credential and is asked about again before the next launch. A `GOOGLE_GEMINI_BASE_URL` in the environment sends requests somewhere else, and an Application Default Credentials sign-in (`AGY_ADC_AUTH`) that `/config` doesn't name a project for, both read as Not identified.

Replaces in part: [Cursor CLI and Ordered Fallbacks, §Spending authority](../kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md) (adds Antigravity's accounts and the two it bills separately).

**The billing line** names the plan, or who bills, then AI credits: on or off from `/config`, and unknown when that field is missing. It is left out for a free account, a Google AI Plus plan (known by its plan name, since its tier name is inferred) and one charged separately, which have no AI credits: the PRD gives them to Google AI Pro and Ultra. Kiln never changes the setting.

### Not ready

The failed checks are not installed, too old, not signed in, model not offered, skill not found, strict Tool Permission and settings Kiln couldn't read. The first five are the existing kinds, with Antigravity's wording and fix. Not signed in uses AC-READY-01's sentence in the entry, the picker and a refused command.

Kiln checks each required skill against the list `agy -p "/skills" --output-format json` gives in each folder the run works in. The command runs inside the folder, so a worktree that isn't there when a reading begins, as before Start makes it or once it is removed, is read in its repository's main checkout instead. *Measured:* it runs no model, saves no conversation, gives each skill's path, and leaves out a skill file Antigravity can't parse. If the list can't be read, the check fails and says so. The fix names the folders Antigravity reads: `.agents/skills` in the repository, `~/.agents/skills` and `~/.gemini/config/skills`.

**Strict Tool Permission is a failed check.** When the reading's `/config` shows `toolPermission` as `strict`, Antigravity asks before every action, even in `auto` mode (Google's settings reference), so a session would do nothing but collect refusals. The check fails before Start and says to choose another Tool Permission in Antigravity's `/config`. A reading whose `/config` couldn't be read fails a check of its own, because Kiln hasn't seen the setting: it says so and to press Refresh. The sandbox setting `/config` shows isn't read: *measured*, it reads off while `auto` runs sandboxed. `auto` can also be unavailable. For want of an operating-system sandbox, the reading says so and sessions run without it (§Running a Session, "Without the terminal sandbox"). By an administrator's policy, or on a work account, it shows at launch, when setting `auto` is refused or the mode reads back as another (*measured*: an unknown mode is refused, and `session/new` always opens in `default`), and is handled as a refused model is: a refused fallback gives way to the next position, and a refused first choice stops, as AC-ROUTE-03 has it. Except without the sandbox, Kiln never runs a session in another mode.

## Running a Session

**AC-RUN-01, AC-RUN-02, AC-RUN-04, AC-RUN-05 · AC-RUN-03 (command evidence)**

1. Start `agy acp` in the activity's worktree, with the run's other worktrees as additional folders.
2. Open a new conversation, or resume the saved one by ID. Save the conversation ID and process ID before any prompt.
3. Set the model, the effort and `auto` mode, and confirm all three; a mode that is refused or reads back as another is handled as a refused model is (§Not ready). Without the terminal sandbox the mode is `default` (below).
4. Send the activity's prompt as Claude Code gets it, naming its skill, with no skill-path opener (unlike Codex and Cursor CLI), followed by the required-background-work instruction and the note below. *Measured:* told to "Use the <skill> skill", Antigravity read that skill's `SKILL.md` at once, at the path its `/skills` list gives, without searching, and ignored a copy of the same name in a folder it doesn't read; the opener produced the same single read, so it adds nothing to the step match ("Progress steps").

   **A conversation began** ([Kiln Run Restart](../kiln-run-restart/kiln-run-restart-prd.md) AC-CASE-01) once a run writes `session/prompt` after confirming its model, effort and mode, as Cursor CLI's begins once its prompt is submitted. A failed `session/new`, `session/resume` or setting, or a refused setting, begins none. The recorded model never stands in for this, as it does for Claude Code.
5. Read events until the turn that answers the last accepted prompt ends, then close the program's input. *Measured:* the program exits about a second later, and a turn stays open until its background commands and subagents finish. A server Antigravity marks as a daemon is the exception: the turn ends without it, and it keeps running after the program exits until Kiln stops it (below). The existing instruction to stop servers no longer needed goes to these sessions too.

**Without the terminal sandbox.** `auto` needs an operating-system sandbox, and Antigravity doesn't offer it where that can't run. Ubuntu 24.04's default, `kernel.apparmor_restrict_unprivileged_userns = 1`, is one such place; Google's sandbox page also names containers that block unprivileged user namespaces, which wasn't measured. *Measured* on `agy` 1.6.4 there, 2026-12-27: `session/new` lists only `default`, `accept-edits` and `plan`, and setting `auto` is refused. In the other modes every command asks for approval, which nobody is there to give, so nothing less than always-approve lets a phase complete (AC-RUN-02). When the latest reading that saw the settings, the launch's or resume's own included, gives a reason the sandbox can't run, Kiln starts `agy acp` with `--dangerously-skip-permissions` and sets and confirms `default` mode, on a launch and on a resume. *Measured* in print mode: with Tool Permission at `request-review` a command is refused without the flag and runs with it. *Measured* over ACP, on a computer whose Tool Permission was `always-proceed`: a session with the flag edited and committed. The flag applies to that process alone and changes no setting. *Measured* in print mode: a deny rule still blocks its command under the flag, and an ask rule doesn't stop one. Kiln still refuses a request that arrives. Strict Tool Permission still fails its check. A log without the line reads as a computer with a sandbox, so a changed wording leads back to the refusal at launch, never to always-approve.

The reason, without the bracketed fix `agy` adds, which turns the restriction off for the whole computer, is kept by the account's reader, and the account's entry shows the **Always-approve** tag while it is there. The README's Antigravity CLI section says how to turn the sandbox on with an AppArmor profile for `agy` alone, the other fix `agy` names; its effect hasn't been measured. Once the sandbox runs, the next reading drops the reason and sessions go back to `auto`.

**What the session leaves running.** As for Cursor CLI and Codex, the program and everything it starts carry Kiln's process-owner mark, and Kiln records each process it sees under the program. When an attempt ends, normally, at a pause or after Kiln restarts, Kiln stops every recorded process still running, so a daemon never outlives its attempt, holds no port for the next activity and never holds up a pause's release (§Pause now, step 4). At a pause, the paused page names the stopped commands as §Pause now, "What cancelling interrupts", defines them.

**The session's result** is the agent's text in the turn that answers the last accepted prompt, from that turn's last action on. Message pieces are joined in order. Only an action (a tool call, its update or a permission request) starts a new run of text; thoughts and usage or session updates don't. If an action arrives after the text, the last run that has text is the result. *Measured:* one turn sent "Waiting for the subagent…" and later, as a separate message, the closing report. So a preflight is read from its first report heading, as for Cursor CLI, and Kiln's reports and plans are read from their last block, as for every agent.

**The note** tells the session that nobody can answer questions, that it should request an action the work needs rather than skip it because it might need approval, that commands which write to Git or use the network must run outside the sandbox from the start, and that it runs its delivery and verification commands itself, not in a subagent. It also says that the person may send a message through Kiln, which arrives as a new prompt. The session follows it within the work it was given, then finishes that work and ends as its instructions ask. A message grants no permission the session didn't already have: no change outside the workspace and no spending. That clause is modelled on `prompts/cursor-live-instruction.txt`. *Measured:* Antigravity's sandbox blocks Git writes and network use; the agent retries outside it and its own review allows that, but one command lost 82 seconds first. Told that nobody can approve actions, a session skipped a forced push without requesting it, so there was no refusal to record; with this wording it requested the push.

**A question.** Kiln advertises no client capabilities in `initialize`, elicitation included. An `ask_question` call then arrives as a `tool_call` with `rawInput.questions` (each holding `question`, `options` and `is_multi_select`) and a `tool_call_update` with status `pending`. The question and its numbered options follow as message text, and the turn ends at once with `end_turn`. No request is sent and nothing waits (*measured*). The next `session/prompt` is the answer: the call completes and the agent carries on in the same turn (*measured*). When the turn that answers the latest prompt ends with an `ask_question` still `pending`, the question is the session's result and no follow-up is sent, a refusal's follow-up (§Refused Actions, "Carrying on") included. The activity then ends by its own rules: a phase or audit stops at Needs you with Resume; a requirements stage stops at Needs you and Resume follows AC-TALK-02 of Requirements Stages; a preflight has no report line, so it is `no_report` ("Ended without a report", AC-PREFLIGHT-06 of Build Preflight) and the run goes on. A question in a turn that a later prompt replaced stops nothing: that prompt answers it, and the agent sees both. A message never waits behind a question: the `ask_question` call is a model response, so the message in Antigravity already reads Received and Kiln writes the next one (§Send a message), which answers the question even though the person wrote it without seeing it. If the agent asks again, it asks in the latest turn, and the activity stops there. So a message, or the note on a Resume that reopens the conversation, answers a question, and Kiln never answers one itself. Any other request the program makes is answered as unsupported, so no request holds a session open.

**What people see.** Messages, actions and their results map to the session events Kiln already shows, so the page, terminal, saved output and control API need only the agent's name. The model shows as its display name with its effort. *Measured:* a subagent's own commands don't appear in the stream, except one that needs approval.

**A model response**, for the start line, the sleep check and the refused-again rules, is any of these arriving after the run's first `session/prompt` is sent: an `agent_message_chunk` with text, an `agent_thought_chunk`, a `plan`, or a `tool_call` announcing an action. Each is recorded as the `assistant` event the existing rules read, as Cursor CLI's session does. A `tool_call_update`, a permission request, `user_message_chunk`, usage, session info, mode, config or available-commands updates, and Kiln's own prompts don't count.

**Progress steps.** Antigravity has no skill tool: a session opens a skill with `read_file` of its `SKILL.md` (*measured*). Kiln records the phase's steps from those reads as for Codex: a read counts when its `Path` has the same real path as the skill's file in the `/skills` list the session saved at launch (§Not ready, §Data Models), and the first such read in the main session starts a step. A subagent's reads never reach the stream, but the action that gives it work can carry its prompt: `invoke_subagent`, which starts one, holds the full prompt in `rawInput.Prompt` (*measured*), and `send_message`, which gives an existing one more work, can hold its message text. A reviewer sent there to a path ending in `deliverable-review/SKILL.md` or `test-hardening/SKILL.md` is the sign of a step run anyway, as on Claude Code ([Optional Implementation Steps, §Seeing a Step Run Anyway](../kiln-optional-implementation-steps/kiln-optional-implementation-steps-technical-design.md)).

Replaces in part: [Optional Implementation Steps, §Seeing a Step Run Anyway](../kiln-optional-implementation-steps/kiln-optional-implementation-steps-technical-design.md) (Antigravity CLI is a third agent with recorded steps and its own sign).

**Command evidence.** Kiln records each `run_command` in the stream as a command for the development-delivery checks: its call ID, the command line, the time the action was announced, the time its completed update arrived, the numeric `exit_code` from `rawOutput` (zero is success, any other value failure) and the output after Antigravity's "Command output:" line, or none when it says there was no output. A command that outlasts its wait moves to the background, and its single completed update, with the exit code, arrives later on the same call ID (*measured*). The folder is the session's folder, because the tool has no folder setting and every command starts there; a `cd` doesn't carry over to the next command, even with other worktrees added as folders (*measured*). A command line that starts `cd <path> && ` is recorded with the folder that path names and the rest as the command. An action that ends `failed`, never completes because a cancel ended it, or has no numeric exit code has no result. A `run_command` whose input has fields beyond the six known ones (`CommandLine`, `WaitMsBeforeAsync`, `toolSummary`, `BypassSandbox`, `IsDaemon`, `NotificationTimeoutSeconds`) gets no record. A subagent's commands never reach the stream (the note, above), and a missing command stays unresolved under the existing rules.

Command evidence and gate operations follow the same rule as Pause now (step 2): each announcement is its own command record and gate operation, and an update settles the latest still-unsettled announcement with its call ID.

**Command record IDs.** A command record's `callId` is Antigravity's call ID. When the session already holds a command record with that call ID, in this run or an earlier one, the new record's `callId` gets `#2`, `#3` and so on, in announcement order; the first keeps the plain ID. Evidence references name a command by session and `callId`, and the delivery check refuses one that matches two records. Only command records count: a call ID first used by a subagent call keeps its plain ID on the command. Updates still settle announcements by the plain call ID.

**Commands Kiln doesn't recognise.** A `run_command` with an input field beyond the six, or a completed one without a numeric `exit_code`, writes an **Antigravity CLI command evidence** notice under the existing compatibility notice rules (AC-AGENT-04 in [Kiln Public Release Readiness](../kiln-public-release-readiness/kiln-public-release-readiness-prd.md)). The notice gives the `agy` version `initialize` reported for that run, and its detail names the field and says that command has no record. Evidence stays on for every other command. A later evidence read of a session whose latest run records another version removes the notice unless that read writes its own, as for Codex's command evidence. An unknown event or an extra field anywhere else is ignored (AC-AGENT-07). A missing ACP capability, an unreadable `/skills` list or a message that isn't valid JSON-RPC stays a failed check or a failed session, as the whole agent can't run.

**After Kiln restarts.** The program ends when Kiln's end of its input closes. If the saved process is still running, with the same process ID and start time, Kiln stops it and every recorded process still running, then resumes the conversation by the existing recovery rules. A process Kiln can't stop is recorded on the run, and the conversation isn't resumed while it is: the stop's checks name the process problem, as they do for Cursor CLI's unsettled work, Resume isn't offered meanwhile, and Check again tries the stop again. The same holds for a process still running when an attempt ends normally.

**Whether the conversation still exists.** Kiln checks that `~/.gemini/antigravity-cli/conversations/<conversation ID>.db` exists. It never opens or reads the file, as for Cursor CLI's saved conversation. If the file is missing, the conversation can't be reopened: the stopped page says "Antigravity CLI has no saved conversation for this session." and pause release says "The saved Antigravity CLI conversation is missing. Restore it and check again, or start a fresh session." If `session/resume` fails with error code -32000, ACP's "authentication required", `agy` isn't signed in and the conversation is still reopenable: *measured*, this error comes before `agy` reads the conversation. The stop is the not-signed-in failure with AC-READY-01's sentence (§Not ready), the conversation is kept, and Check again or Resume opens it once the person has signed in. The same code from `session/new` at launch is the same failure. Any other error means the conversation can't be reopened. Its message is recorded in the session details, and the stopped page says "Kiln couldn't open the saved Antigravity CLI conversation." without `agy`'s own wording, which tells the reader to use `session/load`. Kiln matches only -32000: *measured*, a resume of an unknown ID returns JSON-RPC's generic internal error, which isn't matched. Kiln doesn't use `session/list` either: *measured*, it left out conversations that still resumed. `agy conversations clean` deletes these files (*measured*).

**The person's setup.** Kiln passes everything for one session and writes no Antigravity file. cmux's terminal puts a wrapper named `agy` first on `PATH` that, inside cmux, installs cmux's hooks into the person's Antigravity setup before running the real program, for every subcommand Kiln uses (`acp`, `usage`, `-p`). Kiln sets `CMUX_ANTIGRAVITY_HOOKS_DISABLED=1` on every `agy` process it starts, readings and sessions alike, as it sets Cursor CLI's hook switches. Both the wrapper and Homebrew's launcher replace themselves with the program, so the process Kiln watches is the program itself.

## Refused Actions

**AC-RUN-03**

| What the session sends | What it is |
|---|---|
| A `completed` action with a non-zero exit code | A command that ran and failed. Kiln records no refusal |
| A command the sandbox blocked, then the same command run outside it | Also a failed command: nothing refused it for good |
| A permission request, raised for an action Antigravity's review escalates | A refused action: Kiln answers with the refusal and records it |
| An action blocked by a hook or a deny rule, without asking | A failed action: nothing was asked, so Kiln records no refusal and sends no follow-up |

The first three were *measured*, and the fourth for a hook. A subagent's request arrives in the same session (*measured*). A command that ran and failed ends with status `completed` and a result holding its output and exit code. Only an action that Antigravity's review escalates asks. *Measured:* a forced push to a local bare remote ran with no request, and the same push to an https remote asked.

**A permission request.** `session/request_permission` carries the whole announced action, a `toolCall` with `toolCallId`, `name`, `rawInput`, `kind` and `title`, and the options `allow_once` and `reject_once`. It carries no reason (*measured*). Kiln selects `reject_once` and records the refusal. Antigravity then ends the same call ID with status `failed` and "user denied permission to run command: …" (*measured*). That update adds no second refusal.

**A block without asking.** A hook or a deny rule the person has set up can end an announced action `failed`, with a text saying it was denied, and no request is sent (*measured* for a hook; the turn went on, and the agent did the remaining steps and named the blocked action). Kiln treats it as any other failed action: the session's events show it, and Kiln records no refusal. It never reads an action's result text to decide whether something was refused, because an ordinary error, such as an unreadable file, reads the same way.

**The refusal record** holds the tool name, the action and the time. The action is `rawInput.CommandLine` for `run_command`, which is also its title. For any other tool it is the tool name and the first location's path, because a file tool's title, such as "File locked.txt", doesn't say whether the file was read or written. Two refusals are the same action when the tool name and the action are identical.

**Carrying on.** When the turn that answers the latest prompt ends after a refused request that no follow-up has answered, Kiln sends one follow-up in the same conversation: nobody is here to approve actions, don't retry or work around the refused one, carry on with the rest, and say at the end what couldn't be done. It ends with the closing instruction Kiln's other prompts in that conversation use: for a requirements stage, "End with the kiln-report requested in your original instructions."; for a preflight, its report as the final message with the fixed first line first, sorting any check it couldn't run by the skill's own rules; for a plan reading, the kiln-plan block. Work judged by Git gets no such line. *Measured:* the agent then finished the remaining steps and reported the refused one. A turn that a person's message replaced is not that turn (§Send a message). A refusal in it carries over to the message's turn, where the agent goes on with the original work (*measured*), and the follow-up goes when that turn ends. A follow-up counts as sent, and toward the 10, once it is written, even if a message then replaces its turn. A message can be written while a follow-up's turn runs: the follow-up has no receipt to protect, and its text is already in the conversation. A subagent's refused request ends the turn the same way and gets the same follow-up. Kiln stops sending follow-ups after 10 in an attempt, or when the same action is refused twice. The turn's end is then the activity's end. A pending Pause now also prevents one, and a turn that ended on a pending question gets none (§Running a Session, "A question").

**Deciding the result.**

- **Work that Git or GitHub shows** is judged by the existing checks alone. A refusal doesn't fail it.
- **A preflight** is read as every agent's is: its report decides, and its result, its page and its controls are those Build Preflight has today. A refused request or a subagent changes none of them. The follow-up (Carrying on, above) makes the session report again after a refusal, so a check it couldn't run is the report's to raise.
- **Any stop but a preflight's** whose session has refusals recorded in any of its runs shows them in a "Refused by Antigravity CLI in this session" block on the Needs you screen, and in the control API's stop details (`stop.refusedActions`).

## Reaching a Limit During Work

**AC-LIMIT-02 (the wait after a limit) · AC-LIMIT-04**

A session records its group at launch. While none is recorded, because usage couldn't be read or the report placed no model, the first later reading that places the session's base model in a group records it, and the reading taken when a turn ends does so before Kiln decides why the turn ended. Once recorded, the group is kept. Detecting a limit and the wait that follows both count the two limits of that group, so a resumed conversation keeps its limits even when the report no longer lists its model. A session with no group recorded has no counted limit, so a model no reading ever places never makes a limit stop from a reading alone.

When a turn ends in an error, or ends normally with the activity not done, Kiln takes a fresh usage reading before deciding why.

**Antigravity's own message decides first.** *Measured* on `agy` with a Google AI plan, 2026-12-27: a session that used up its 5-hour Gemini limit ended with the text "⚠️ Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 4h7m34s.", while `agy usage` still showed 0.58% of that limit left, with the same reset. So a refused limit can read under 100% until it resets. A run whose last text ends with that message (individual, third-party or model quota) is a usage-limit stop however the turn ended and whatever the reading's percentages and the AI credits setting. It names the counted limit at 100%, or else the one whose reset is within 5 minutes of the message's. When the reading fails or no limit has that reset, the stop says "a usage limit" and carries the message's reset. The message is saved as Claude Code's usage-limit notice is, so it is neither a model response nor something the agent said.

**Without the message, the reading decides.** If one of the session's counted limits is at 100%, the stop is a usage-limit stop: it carries that limit's reset, and the later reset when both are used up, and none when either has no reset time. The stop and the waiting screen name the limit by its card name, and a sentence names it as "the 5-hour Gemini usage limit". From there the existing recovery applies (AC-LIMIT-04).

With AI credits on or unknown, a session carries on past a used-up limit, so a normal end without the message is then never read as a limit stop; only an error is. If the fresh reading fails and there was no message, the stop is handled as an ordinary failed session and the error text is shown.

**The wait.** Antigravity's wait has its own reading rule; Claude Code's, Codex's and Cursor CLI's are unchanged. Readings come from Antigravity's account every 5 minutes, as for the other agents, and once more at the latest reset among the counted limits at 100%, plus 60 seconds, while that time is still ahead; for a limit the message named, or one that couldn't be named, that is the stop's own reset. A limit at 100% with no reset time, as the Claude and GPT limits report, counts as the latest, so that wait has no reset reading and runs on the 5-minute readings alone. A reset that has passed while its limit still reads 100% isn't read again; the 5-minute readings carry on. The wait resumes at the first reading taken after the stop that shows neither counted limit used up. A limit is used up at 100%, and so is the one Antigravity's message named, until a minute after its reset, while it reads as it did at the stop: with the same reset and no more than a point lower, on the same account. The waiting screen shows such a limit at 100%. After a stop whose limit couldn't be named, no reading before a minute past the message's reset can decide. A failed reading follows the Usage Limit Recovery rules for one that can't decide. With no reset time, the waiting screen uses Usage Limit Recovery's wording for a limit with no reset.

Replaces in part: [Usage Limit Recovery, §Recognizing a Usage Limit and §The Wait](../kiln-usage-limit-recovery/technical-design.md) (for Antigravity, its quota message decides, or a reading when there is none, and the wait reads Antigravity's account by its own rule).

## Live Controls

**AC-CTRL-01 to AC-CTRL-03**

### Send a message

A message is one more prompt on the running session, sent once through the existing journal, with the text exactly as typed. *Measured* (two sessions, with and without the note's clause): the turn under way ended `end_turn` 0.2 s after the message was sent, before any output from the message's turn; the agent answered "how far along are you?" in one sentence and finished the original task in the message's turn. The replaced turn's running action finishes first. So:

- The replaced turn ends `end_turn`, as a finished turn does. Kiln knows it was replaced because it sent a later prompt, not by its stop reason. Its end is not the activity's end. The activity ends with the turn that answers the last accepted prompt.
- The receipt reads **Sent** when the write completes and **Received** at the first model response (§Running a Session) of the message's own turn, so a thought or plan counts. The message's turn starts once the turn it replaced has ended; a response from the replaced turn never counts.
- If the session ends between the two, the message is **Delivery uncertain** under the existing rules and is never sent again by Kiln.

Limits on size and number are those for Claude Code: up to 32 accepted messages not yet settled, and Message stays available below that. Kiln keeps one message in Antigravity at a time, because a later prompt ends the earlier one's turn and could end it before it shows. A message accepted while an earlier one has not read Received waits in Kiln, in the order accepted, reading **Submitting**; Kiln writes it as the next `session/prompt` once the one before reads Received. Kiln writes nothing of its own, a follow-up included, while a message in Antigravity has not read Received. Only the message in Antigravity can become Delivery uncertain: a waiting message still unwritten when the session ends, Pause now takes effect or an earlier message becomes uncertain reads **Not sent**, its text kept to copy. The activity doesn't end while a message waits. While a Pause now is pending, a waiting message stays in Kiln: the driver reads the hold from the gate before each write, writes the message if the pause is withdrawn, and marks it Not sent at the stop. A message whose turn is cancelled before any model response is Delivery uncertain. The driver saves when each message was written and received in `run.antigravity.messages`, and a restarted Kiln settles its receipts from there, so a message is never written twice. A question holds no waiting message (§Running a Session, "A question").

In a requirements stage the message is feedback ([Requirements Stages, §Feedback](../../prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md)) and follows these rules. Feedback reads **sent** when written and **read** at the first model response of its own turn. Feedback accepted while earlier feedback is still **sent** stays in Kiln as **waiting**, records the session it waits for, and is written once the one before reads **read**. Feedback still unwritten when the session ends, Pause now takes effect, or the one before becomes uncertain stays **waiting** for a feedback session (AC-TALK-02), never Not sent. Uncertain feedback returns to **waiting** as today. Kiln's own writes wait behind feedback as behind any message.

### Pause now

1. The hold is recorded at once, so nothing new starts, as today.
2. At the hold, Kiln notes what it waits for: every action the session has announced and not completed, including a command that has moved to the background, and every subagent command then running. It never waits for a `schedule` timer or a daemon: a watching agent's timers would hold the pause after the command ends, and a daemon never finishes. Actions announced after the hold, and subagent commands started after it, are never added. Kiln tracks the session's actions by their announcement and status, not by the call ID alone: *measured*, one ID was reused for a subagent call and then a command.

   The stream doesn't show a subagent's commands, so those are read from the program's child processes. Kiln classifies each new direct child of the program once, when it first sees it. It counts as a command only when it leads its own session on a terminal; on macOS that is `s` and `+` in `ps`'s `stat` column, which the same process scan reads at no extra cost (reading the terminal column made the scan about three times slower). Every other process is ignored: deeper descendants, the program's own helpers, and the person's own Antigravity hooks, which run as direct children on every action and at the end of each message, even when Kiln starts `agy` directly. *Measured* (3 sessions, 104 processes under the program): all 8 commands met this rule. Test workers, headless-browser helpers and the setup a retry outside the sandbox runs were deeper descendants or led no group. A command's own job-control group and a `setsid` child lead a group or session but aren't direct children, so they are left out. The 31 hook processes led groups but never sessions; the program's helpers led no group.

   An announced command that has no process yet claims the first new command after its announcement. A command nobody claims is a subagent's. *Measured:* the process appeared 0.15 to 0.26 s after the announcement, 4.7 s for a retry outside the sandbox, and never before it. Matching by command line isn't used, because the sandbox first runs a wrapper that is then replaced. A daemon looks like any other command at the process level; only `IsDaemon: true` in the announcement's `rawInput` marks it, so the process it claims is left out, because a daemon never finishes. A command announced after the hold cancels the turn by itself (step 3), so a misclaim matters only for subagent commands: if a subagent's command starts inside the window of a command announced before the hold and is claimed instead, the announced command's process shows up unclaimed and counts as a subagent's new command. That changes nothing, because the session's action is still waited for, and is tracked by its status in the stream rather than by its process.
3. Kiln cancels the turn at the first of these, and records the stop in the gate in the same step: nothing it waits for is still running; the session announces an action that does more than check ("Actions that only check", below), because the agent has moved on or would start another action; or a subagent starts a new command and none of the actions the session announced is still among those waited for.
4. When the turn has ended, cancelled or by itself, and the program has exited, Kiln stops every recorded process still running (§Running a Session, "What the session leaves running"), the conversation is released and the paused page shows. The release never waits on a process, so the pause panel's "waiting for a process … to end" row (AC-PAUSE-03 in Kiln Pause Now) never shows for Antigravity.

If nothing is under way, the cancel goes at once. A long test run the agent is waiting on therefore finishes, even while a subagent works beside it. An agent that moves on while a command runs in the background can't put the pause off, and the cancel stops that command too. *Measured:* with two commands run side by side, the agent announced nothing more until each had completed; it can announce nothing while a command is within its wait before moving to the background. A hold that falls between two such announcements cancels at the second, so it never runs, and the first is stopped as a command the agent moved on from (CTRL-003).

**Actions that only check.** While a session waits on a long command it announces actions that only check on it (*measured* in 7 of 13 live sessions, on Carbon, Hydrogen and Neon), and cancelling at one of them killed the awaited command: it was marked failed and the turn cancelled. These only check, so announcing one doesn't cancel the turn in step 3:

- `manage_task` with `list` or `status`, and `manage_subagents` with `list`
- `schedule`, a timer of 40 to 60 seconds that stays in progress until it fires
- `update_steps`, the agent's own step list
- `read_file` of a path inside Antigravity's own `.system_generated` folder (a task log) or of a subagent's transcript

Kiln reads them from the action's `name` and `rawInput`. Its `kind` is `other` for all but the read and its title is only "Run manage_task", so neither tells them apart. Any other action counts, including `manage_task` with `kill` or `send_input`.

**What cancelling interrupts.** *Measured:* it ends everything the session has running, including background commands, daemons and a subagent's work. The conversation stays intact.

Stopped commands are kept in the live gate, where each command's label already is. A `run_command` counts as stopped only when it was announced before Kiln recorded the stop, it claimed a process, and the cancelled turn ended with it unsettled or ended it `failed`. At the release, before stopping what the attempt left running (§Running a Session, "What the session leaves running"), Kiln also marks any action whose claimed process is still alive: a daemon, or a command left running by a turn that ended by itself. Nothing else is named. The action whose announcement triggered the cancel never started its command (*measured*), and an announced command with no process yet never ran. A file edit announced at the cancel may still have been written (*measured*), but the card doesn't name it: the change is in the worktree, and the resumed session sees what was cut off (AC-CTRL-01). A `schedule` timer, a check or a subagent call the cancel ended isn't a command that ran. A subagent's commands never reach the stream, so they are stopped but not named. The last command is the newest of the actions noted at the hold (step 2) that completed and does more than check ("Actions that only check", above); an action the cancel ended is never the last command. The paused card reads "Kiln stopped after {last command} finished. It also stopped {a}[ and {b}], which [was/were] running in the background. Nothing is running.", and with no last command it opens "Kiln stopped before Antigravity's next command." The control API gives the stopped commands as `pauseNow.stoppedCommands` (§Commands and control API). (CTRL-003)

A backgrounded command whose process exits just before its completed update arrives, or a command that claimed a subagent's process (step 2), can be named wrongly; both windows are under a second and only make the card wrong.

The session driver keeps the attempt's gate, as Cursor CLI's terminal adapter keeps its own: it creates the gate as it writes the first prompt, records each announced action as an operation, and seals the gate when the attempt ends. A gate it can't write ends the attempt as a failed session (`failure.kind: "protocol"`), since Kiln could no longer say what a pause stopped. The process scan is the driver's own `ps` reading four times a second for as long as the attempt runs, since an announcement can claim its process at any time; it is separate from the one that records owned processes.

Cancel pause works until step 3, by the same gate lock that decides it for Claude Code. A command that never finishes keeps the pause pending only while the agent waits on it, and shows as what it waits for, as now.

**What the process check misses.** A daemon a subagent started before the hold looks like a command, so it is waited for and keeps the pause waiting until the session's next action that does more than check, a subagent's next command once none of the session's actions is waited for, or the turn's end, and is then stopped with the attempt's other processes. A subagent's command that ends within about a quarter of a second can fall between two scans and not trigger the cancel, the same gap any check of running processes has for a quick command.

Pause after this phase is the engine's own and doesn't change.

Replaces in part: [Pause Now, §The Stop and Cancel and §The Pause Now State](../kiln-pause-now/kiln-pause-now-technical-design.md) (the gate's stop can be a cancelled turn, and the release stops the attempt's processes still running instead of showing them as what it waits on); [Live Session Control, §Message Delivery and Attempt Settlement and §Safe Checkpoint and Release](../kiln-live-session-control/kiln-live-session-control-technical-design.md) (Antigravity's receipts and checkpoint, and a release that stops the attempt's processes still running instead of waiting for them).

### Take over and hand back

The paused page's command is `cd <worktree> && agy --conversation <id> --model <model with effort>`. *Measured:* a conversation paused this way continued in a separate `agy` process on the named model, and then in a new ACP session that remembered the turn in between. Opening it in Antigravity's full-screen terminal was seen only as far as its first-run setup, so AC-PROOF-02 proves the rest.

Resume, with or without a note, and Check again are the existing paths and checks. Whether the saved conversation can still be reopened is decided as in §Running a Session, "Whether the conversation still exists".

**Two controllers.** Before reopening the conversation, Kiln looks for it in a terminal: a process holding the lock Antigravity keeps on an open conversation, or a process of the installed program whose arguments name its ID, by any of `--conversation`, `--resume` or `-r`. The running process isn't always named `agy`: Homebrew's runs as `antigravity`. Either one refuses the check with "Exit Antigravity CLI, then press Resume." Antigravity's lock on an open conversation is `~/.gemini/antigravity-cli/presence/<conversation ID>.lock`. A terminal session creates the file as it opens the conversation, even while a first-run screen shows, keeps it open with an exclusive lock, and leaves the empty file behind when it exits (*measured*). Kiln asks `lsof -t <file>` which processes have it open and never opens, locks or removes the file itself. Kiln's own `agy acp` sessions take no lock (*measured*), and Antigravity lets a second program resume an open conversation (*measured*), so this check is the only guard. The check takes about a third of a second. It runs before every launch that reopens the conversation, as Cursor CLI's does: with a hold in place, Resume and Check again from a hold and a carry-on (checking the held conversation); with no hold, Resume from Needs you, the resume after a limit wait and restart recovery. A holder found refuses the check with that sentence, code `terminal_in_use`; on a carry-on the existing wording applies, "Antigravity CLI is open on this conversation in a terminal. Exit it first." (`src/engine/engine.ts:1827`). A check that can't decide fails with code `ownership_unknown` and "Cannot check whether another terminal owns this Antigravity CLI conversation.", as Cursor CLI's does. Kiln looks for the lock file first: a missing file means nobody holds it, and `lsof` is asked only about a file that exists. The check can't decide when `ps` fails, or when `lsof` gives anything other than process IDs with exit 0 (held) or exit 1 with no output (nobody). *Measured:* `lsof` exits 1 both when nobody holds the file and when it is missing, and writes to stderr only when it is missing. While a hold is in place, a holder found or a check that can't decide refuses the request and the paused page stays, as for Claude Code and Cursor CLI. A launch with no hold fails the attempt instead, which stops the activity at Needs you with its sentence, as Cursor CLI's check at launch does. On macOS only; elsewhere Kiln can't see a terminal and doesn't check.

Replaces in part: [Live Session Control, §Terminal Ownership and Hand-back](../kiln-live-session-control/kiln-live-session-control-technical-design.md) (how Kiln sees an Antigravity conversation open in a terminal).

## Interfaces

### Antigravity over ACP

| Call or event | Use |
|---|---|
| `initialize` | Version and capabilities; a missing one this design needs is a failed check |
| `session/new`, `session/resume` | Start, or continue by conversation ID. Returns models, modes, settings and the plan tier. Errors: §Running a Session, "Whether the conversation still exists" |
| `session/set_config_option` with `model`, `thought_level`, `mode` | Set the choice; the reply carries the values in force |
| `session/prompt` | The activity's prompt, a person's message, a reply on resume, or the follow-up after a refusal |
| `session/update` | Messages, actions and action results. A `plan` counts as a model response (§Running a Session) and isn't shown; a `user_message_chunk` is ignored. An `ask_question` call left `pending` when the turn that answers the latest prompt ends is a question (§Running a Session, "A question") |
| `session/request_permission` | A refused action (§Refused Actions, "A permission request") |
| `session/cancel` | Pause now, and Kiln stopping a session |
| `session/close` | Closing the throwaway fallback session after reading the plan tier (§One reading, step 5) |

An unknown event is kept in the raw session log and otherwise ignored. A message that isn't valid JSON-RPC, or an unexpected exit, ends the attempt as a failed session.

### Commands and control API

No command or route is added. Wherever an agent is named, `antigravity` is accepted and returned, with its name "Antigravity CLI": `--agent antigravity --model gemini-neon --effort high`, `--threshold 90 --agent antigravity` (without `--agent`: §Limits), `kiln account`, the model defaults and model routes, and the snapshot's `accounts`.

Additions to existing payloads:

```
accounts.entries[].limits[].group?:  "gemini" | "claude_gpt"        Antigravity only
models.antigravity[]:                { family, name, efforts[], group: "gemini" | "claude_gpt" | "unknown" | null }
                                     null for an account charged separately
stop.refusedActions?[]:              { tool, action, at }               the page shows the action; never on a preflight's stop
live view and pause `agent`:         gains "Antigravity"
pauseNow.stoppedCommands?[]:         { tool, input? }                   oldest first
liveControl.messages[].waiting?:     true                               accepted, waiting in Kiln behind an earlier message; delivery reads "submitting"
POST /api/live/message receipt:      message.waiting as above; the command's outcome is "message_waiting" until the message is written or reads Not sent
```

`kiln status` still reads "Paused." for a paused Antigravity session.

## Data Models

```
AgentId:            gains "antigravity"
Saved choice:       { agentId: "antigravity", family, effort }     in Model defaults and for one activity
SessionRecord:      gains antigravity: { family, base, group: "gemini" | "claude_gpt" | null, conversationId,
                                         resumeError?: string, skills: { name, path }[] }
                    its process ID and start time are the existing fields
                    group is null until a reading places the base model; set once, then kept
                    resumeError as session.codex.resumeError
                    skills is the /skills list saved at launch, as Cursor CLI's session saves its skills
SessionRun:         gains antigravity: { version, confirmed: { model, effort, mode },
                                         refusals[]: { tool, action, at }, followUps: number,
                                         commands[], processOwner: string,
                                         ownedProcesses?: { pid, startTime }[],
                                         promptedAt?, question?: true, limitRead?: true, quotaNotice?: { at, resetsAt? }, turnError?: string,
                                         failure?: { kind: "not_signed_in" | "refused_setting" | "conversation" | "terminal" | "protocol", message },
                                         messages?: { id, writtenAt, receivedAt? }[] }
                    promptedAt is when the run's first session/prompt was written: a conversation began, and a prompt Kiln sent was delivered
                    question marks a turn that ended on a pending question
                    failure is why a run failed: before any prompt for the first four kinds; "protocol" at any point,
                    when the program stops answering as ACP does or a problem found at launch ends the run
                    "terminal" is a conversation found open in a terminal, or a check for one that couldn't decide, at a launch with no hold (§Live Controls, "Two controllers")
                    messages[] is each of the person's messages written to the attempt, and when it read Received (§Live Controls, "Send a message")
                    cleanupFailure?: string names a process Kiln couldn't stop when the attempt ended (§Running a Session, "After Kiln restarts")
                    turnError is a turn's error text; limitRead marks that the reading deciding why the turn ended was taken, once for a run; quotaNotice that the run ended on Antigravity's quota message, with its reset
                    commands[] in the existing command-evidence shape, as Cursor CLI's runs have; `callId` unique within the session (§Running a Session, "Command record IDs")
                    processOwner and ownedProcesses as Cursor CLI's and Codex's runs
                    version is the agy version initialize reported
                    refusals[] as §Refused Actions, The refusal record
CompatibilityFeature: gains "antigravity_commands" (shown as "Antigravity CLI command evidence")
Limit scope:        gains { by: "group", name: "gemini" | "claude_gpt", models[] }
                    models[] holds the group's base models and their families
Limit kinds:        gains one for each of the four limits
Account reading:    AgentAccount gains, for Antigravity: accountKind: "personal" | "api_key" | "cloud_project" | "unidentified",
                    authMethod, project?, location?, aiCredits?: "on" | "off" | "unknown"
                    email, plan, limits[] and the reading time are the existing fields; models are MetadataState.models
                    tier and toolPermission are used during the check only; a strict toolPermission
                    and a missing skill go into the existing readiness blockers
Billing credential: gains { kind: "api_key" } and { kind: "cloud_project", project, location, email }
Gate stop.by:       gains "cancel"
Gate operation:     gains stopped?: true, process?: { pid, startTime }, unwaited?: true, cut?: true
                    process is the one its announcement claimed; only a command with one can be named as stopped
                    unwaited marks a daemon, a timer or an action that only checks: never shown as running, never the last command
                    cut marks an action the stop ended before it finished: never the last command
Live run facts:     agentId gains "antigravity"; the gate is kept by the session driver
Live message:       gains waiting?: true, accepted and not yet written behind an earlier message; it reads Submitting
                    the snapshot's message summary carries the same field
```

**Settings files** go from schema 5 to 6, because an older Kiln can't read a settings file naming an agent it doesn't know. Reading schema 5 writes nothing (§Limits). **PRD records** took the next schema version when the agent was added (34). Everything a session and its runs record since is optional and added to that version, and older records load with no refusals. A conversation belongs to its session and refusals to the run they happened in, so a stop shows those of every run in its session. An older Kiln refuses either newer file with its existing message to update.

## Integration Points

- **Google:** only through `agy`. Kiln makes no request to Google itself.
- **The Enso Method:** sessions run the same installed skills with the prompts Claude Code gets. The note in §Running a Session is in the launch prompt, so no skill changes and nothing is written into the repository.
- **Guides:** `README.md` and `docs/kiln-command-line-and-bot-control.md` gain what AC-GUIDE-01 lists. Lists of agents in command help come from the one agent list.
- **Validation page:** `docs/release/kiln-antigravity-macos-validation.md`, in the form of the Codex and Cursor pages. Every model, control, limit and way of paying is labelled observed live, simulated or not tested. Linux and Windows are marked not tested, with a note that on Windows, stopping what an attempt leaves running relies on its processes sharing a Windows job, as for Codex.

## Delivery

**Before the build**

- The product owner puts the **Google AI Ultra plan ($99.99 a month)** in place on the personal account the build computer's Antigravity CLI is signed in to, with AI credits off. Done 2026-12-17: the account reads as Google AI Ultra, with AI credits off.
- As the build starts, the preflight checks with §One reading's commands that the account reports an Ultra plan and that no more than half of its weekly Gemini limit is used, which leaves room for the proof build and a repeat. If either fails, the preflight lists it for the product owner.

**Hands-on work**

- The person at the build computer opens `agy` once in a terminal and finishes its first-run screens. They are full-screen choices about that person's own setup, so Kiln and its builders leave them alone. Takeover can't be proved before this, so it belongs in the first phase.

**Proof**

- **A real build (AC-PROOF-01):** packaged Kiln takes a small two-phase PRD in a private throwaway GitHub repository from Start to its pull request.
- **Fallbacks and controls (AC-PROOF-02):** A message, Pause now, a takeover in the full-screen terminal and a resume each run on a live session. A second message written at the first one's Received shows whether the first is still answered. A message written while a question's turn is still open, before its `end_turn`, shows that the message answers the question.
- **What only simulation reaches:** a used-up limit, an API key's charges, a Cloud project and an unidentified account use recorded or made-up responses, and the validation page says so.
- Automated tests run against a stand-in that replays recorded ACP sessions. Recordings have email addresses, paths and conversation IDs replaced before they are committed.

**Expected build spend:** no metered spend beyond the plan. This design's trials used about 2% of a Pro plan's weekly Gemini limit. The two-phase build (AC-PROOF-01) and the live controls (AC-PROOF-02) are the only large uses.

**After the build:** the normal Kiln release. This is new functionality, so a minor version.

## Criteria Coverage

| Criteria | Where |
|---|---|
| AC-CHOOSE-01 to AC-CHOOSE-07 | §Choosing a Model; §Commands and control API; §Data Models |
| AC-LIMIT-01, AC-LIMIT-03 | §One reading; §Limits |
| AC-LIMIT-02 | §Limits; §Reaching a Limit During Work |
| AC-LIMIT-04 | §Reaching a Limit During Work |
| AC-READY-01, AC-READY-02 | §One reading; §Not ready |
| AC-BILL-01 to AC-BILL-03 | §How the account pays |
| AC-RUN-01, AC-RUN-02, AC-RUN-04 | §Running a Session; §Design Decisions |
| AC-RUN-05 | §Running a Session, What people see and Progress steps |
| AC-RUN-03 | §Refused Actions; §Running a Session, Command evidence |
| AC-CTRL-01, AC-CTRL-02 | §Send a message; §Pause now; §Take over and hand back; §Running a Session, What the session leaves running |
| AC-CTRL-03 | §Take over and hand back, Two controllers |
| AC-PROOF-01 to AC-PROOF-03 | §Delivery, Proof; §Integration Points |
| AC-GUIDE-01 | §Integration Points |

## Open Questions

One fact research couldn't reach. The design takes the safe side of it, and it doesn't block the build:

- **ACCT-001:** what the other kinds of account report (§How the account pays).
