# Technical Design: Kiln Run It Again

**PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md) · **Assumptions:** [register](kiln-run-it-again-assumptions.md) · **Screens:** [mockups](mockups/kiln-run-it-again.html)

## Overview

Four changes inside Kiln's existing engine, command journal, loopback server and Svelte view. No new process, service or store.

- **A launch that ended before it began is launched again.** One predicate says whether a launch ended before it began. The launch path every session shares makes up to three launches before any stop, and each one leaves a run record with its end and what Kiln found.
- **Working means a launch under way or a live process.** One engine predicate feeds the run page, the home screen and `kiln status`. A process watch records a session whose process is gone, and a restarted Kiln records every session with no live process as ended before it serves a page.
- **A launch's instruction always settles.** Every instruction that starts a session settles from its run once the run's process is gone, in the running Kiln and at startup. Exit is never refused for another instruction. What still can't be settled shows a card with **Stop waiting and check the run**.
- **A stopped audit's page leads with one action.** The engine derives a stopped audit's facts (whether a conversation began, its work, whether its conversation can be reopened, any provider safety problem) and names the page's main card. **Run the audit again** starts a new session of the same audit, on a choice the card can change.

The two new commands are `kiln run-audit-again` and `kiln stop-waiting` (§Command line).

## Existing Code

**Posture: Preserve.** Kiln is released. Everything not named below keeps today's behavior.

- **Reused:** the launch path every session shares, with its billing, selection and dispatch checks and its loop to the next fallback choice; `relaunchOf` linking a session record to the launch it replaces; Run Restart's rule that a session record whose launch never began a conversation is nobody's latest conversation.
- **Reused:** each agent's own mark that a conversation began (Claude `init`, a Codex `turnId`, Cursor's submitted input, Antigravity's sent prompt) and the engine's existing stricter test that nothing reached the agent. Neither is redefined.
- **Reused:** `launchFailure` and the **What Kiln found** block; `ReopenCheck`, its sentences and fix commands; the phase work read (commits since the start commit that the base doesn't have, uncommitted files); the audit's start commits, already recorded when its first session starts; the completion phases an audit added beyond its first snapshot; the audit's done check behind Resume and Check again; `launchBusy` and `launchRestriction` for AC-CARRY-03's limits; the provider safety read.
- **Reused:** the command journal's admission (command ID, status token, digest) and receipt contract for both new actions; the event stream that republishes the snapshot on every engine change; the restart decision and its review page.
- **Kept:** a usage limit, a billing hold, an agent that isn't installed or signed in, and a refusal that moves to the next fallback choice each keep their handling and their pages. None is a launch that ended before it began.
- **Kept:** a live message waiting for delivery review keeps its own hold and review flow. It is never a held instruction here.
- **Kept:** a provider safety problem blocks every Kiln-started session for the step, as it blocks Resume today.
- **Kept:** the designed parts change only on a stopped delivery audit's and a stopped test audit's page. A stopped batch of test fixes, which shares that page today, and every other Needs you page keep their first card, **Pick it up yourself** card and solid **Check again** (SCOPE-001; the PRD's "This theme changes one page").
- **Kept:** the audit loop ledger gains a row only when an audit is allocated. Running an audit again allocates nothing.

## Architecture

Three structural changes carry the rest.

1. **A launch is a durable unit with a guaranteed end.** Every launch that reaches dispatch leaves a run record, and the run is saved as ended, with what Kiln found, on every path out of every agent's runner. The retry, the settling of instructions and the stopped pages all read that record and nothing else.
2. **Working is derived from processes, never from the record alone.** A step is working when a launch for it is under way in this Kiln process, or its latest run has no end and its recorded process (pid and start identity) is alive. A run with no start identity is never alive.
3. **The journal holds only what Kiln truly can't determine.** Whether an agent may have received a prompt is already carried by the step's provider safety problem. A launch's instruction therefore settles as soon as its process is gone, and the journal is left holding only instructions with no session behind them whose application was cut off.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| What "ended before it began" tests | The existing stricter test: no process started, or the run ended and nothing reached the agent (no Claude `init`, nothing dispatched to Codex, no input attempted in Cursor, no prompt sent to Antigravity) | AC-RETRY-01 retries only a launch that was handed nothing. A launch whose prompt may have arrived is a provider safety problem today and must stay one, or a retry could run the work twice |
| What a retry of a new session reuses | Nothing: a new session record with a new session ID, linked by `relaunchOf` | An agent may have claimed the earlier ID before it ended. Kiln already replaces a launched record instead of launching it twice |
| What a retry of a reopened conversation reuses | The same session, as another run | Reopening by ID is repeatable, and the conversation is the thing being reopened |
| Where the count lives | On the run, as `launchTry` | AC-HOLD-04 counts a launch settled at startup, so the count has to survive a restart. A series ends when a person or the plan starts a launch, so the count is written where that launch resets it to 1 |
| Spacing between launches | 5 seconds before the second, 15 before the third | The cause AC-RETRY-01 exists for is a busy machine. Three launches inside one second would all meet the same spike. RETRY-001 bounds the total silent wait, and 20 seconds adds little to it |
| A start-identity read that fails | Ends that launch: Kiln ends the child through its own handle, saves the run as ended, and the retry launches again | The identity is what every later ownership check rests on, so a session without one can't be kept. Ending the child needs no identity while Kiln still holds its handle |
| A caller's instruction across Kiln's tries | Stays open, and settles once on the outcome of the series | A bot that asked for a session wants to know whether one started. A failure reported after the first try would have it retry while Kiln is already doing so |
| A launch whose process ended and whose delivery is unknown | Its instruction settles `failed`, `dispatch_unconfirmed`; the step keeps its provider safety problem | AC-HOLD-01 settles every launch whose process is gone. The uncertainty that matters already blocks new sessions on the step, and holding the journal as well only locks the page |
| A recorded pid with no start identity, at startup | Not in use: the launch is ended. In use: the run is recorded ended, nothing is signalled, Kiln doesn't relaunch by itself, and the stop names the pid | Kiln signals only processes it can prove are its own. A second session in the same worktree is worse than a stop |
| How often the process watch runs | Every 5 seconds, over sessions shown as working | AC-LIVE-01 covers an end Kiln didn't see. One process read per live session every 5 seconds is cheap, and 5 seconds is within what a person reads as "the page changed by itself" |
| Exit against another instruction | `exit` and `cancel-exit` are never refused because another instruction is held or in progress | AC-HOLD-02. The engine already tolerates stopping at any moment (Ctrl+C, a closed terminal), and an instruction cut off mid-application is what startup settling exists for |
| What the run shows after **Stop waiting** | The restart decision and its review page, as a restarted Kiln shows before Resume | AC-HOLD-03 asks for a fresh read of documents, git and processes that starts no session. That read exists, and reusing it keeps one definition of where a run stands |
| Who gave an instruction | Recorded at admission from the route: the browser view, a command, or Kiln | The journal has no such fact today. A command carries no identity, so a bot and a person at a terminal are one origin (§Open Questions) |
| Where the card's **Change** is saved | On the audit, as `runOn`, when the button is pressed; nothing is saved by picking | MODEL-001: this audit only. Saving with the launch means a pick that is abandoned changes nothing, and the PRD's Audits choice is never written |
| The new session's prompt | Kiln's own template: the audit's ordinary prompt, then what the earlier session left | The PRD rules out a skill change. The audit's task has to be the same text an ordinary audit session gets, so the report is judged the same way |
| Command names | `run-audit-again`, `stop-waiting` | AC-AGAIN-03: neither promises to resume the earlier conversation. Each is the button's label, shortened |

## Launching Again (AC-RETRY-01 to 04)

### Ended before it began

A launch **ended before it began** when it reached dispatch and either no process started, or its run has ended and nothing reached the agent (§Design Decisions). It is not one when the run carries a usage-limit refusal, a refusal that moves to the next fallback choice, an interruption by Kiln or the person (Pause now, Exit, a stop), or an agent's own sign-in or setup failure. A billing hold and a choice that can't be used stop a launch before dispatch, leave no run, and are never counted.

One function answers this from a session record and its run. The launcher, the settling of instructions and the snapshot all call it.

### Every launch leaves an ended run (AC-RETRY-04)

Each agent's runner saves the run as ended on every path out, with `endedAt`, the exit facts it has and, when Kiln itself ended the launch, `launchError`: what Kiln found, in a sentence a person can read, such as "Reading the start time of process 74410 timed out." Before it returns, the runner ends the child's process tree through the handle it holds and waits for it to exit: a terminate signal, then a kill after 5 seconds. A child that survives the kill for a further 10 seconds leaves the run ended with that fact as what Kiln found, and the series stops there (§The series).

When a runner throws without having saved a run, the launcher saves one: started and ended at the times it has, with the error as `launchError`. A launch that reached dispatch therefore always has a run.

### The series

A launch that a person, a bot or the plan starts is try 1. When it ended before it began, Kiln launches again as try 2, then try 3, each for the same step, on the same agent, model and effort, in the same folder, with the same prompt:

- **A new session** is launched again as a new session record linked to the earlier one by `relaunchOf`, reason `ended_before_began`.
- **A reopened conversation** is launched again as another run of the same session, with the same cause.

Before each further launch Kiln waits (§Design Decisions) and then checks what it checks before any launch: billing, the choice, the folder. The wait ends at once on Exit, Pause now or a stop, and no launch follows. The earlier process is gone by then, because the runner waited for it. No stop is recorded while a try is left.

The retry sits in the shared launch path, so it covers a phase, a requirements stage, the preflight, an audit, a batch of test fixes, the final delivery, a merge and a push of the plan without any of them knowing. The loop to the next fallback choice is unchanged and comes first: a refusal moves on, an ended-before-it-began launch repeats the same choice.

### Quiet tries and the session's details (AC-RETRY-02)

While a series runs, the step is working (§Showing Working, a launch under way), so the run page, the home screen and `kiln status` show an ordinary start. Nothing publishes the count.

Once a launch begins its conversation, the session's details list each earlier launch of its series: the earlier runs of the same session that ended before they began, and the session records reached back through `relaunchOf` with reason `ended_before_began`. Each row gives when it ended and what Kiln found. The Session card shows them as mockup 7 draws, and `kiln status --detail full` reports the same rows.

### The last launch (AC-RETRY-03)

When try 3 also ended before it began, the step stops at Needs you through the stop that step records today when its session couldn't be launched. The stop publishes `launchFailure` for whichever step it is, with `launches`, the number that ended this way. Each page shows **What Kiln found** and a line saying Kiln tried again by itself and how many launches ended before they began:

| The step | Page |
|---|---|
| A delivery audit or a test audit | §A Stopped Audit's Page |
| A phase | Run Restart's page, unchanged apart from the line |
| Any other step | Today's page for that step, with the block and the line added |

The stop is an ordinary stop, so the header, the home screen and `kiln status` count it as they count any other.

## Showing Working Only While It Is (AC-LIVE-01, AC-LIVE-02)

### One predicate

A step is **working** when a launch for it is under way in this Kiln process (from dispatch until the runner returns, the waits between tries included), or its latest run has no end and its recorded process is alive. The run's state, each row's state and word, the running time, the home screen's line for the run and `kiln status`'s `working_sessions` all read this predicate. None of them infers working from the run being underway.

When Kiln isn't running, nothing is working: `kiln status` and the home screen report the run from last-known facts, with `working_sessions` 0 and no working word.

### The process watch

Every 5 seconds the engine checks the process of each session it shows as working, by pid and start identity. A session whose process is gone, and whose end Kiln has not seen, is recorded as ended at that moment with what Kiln found, then handled exactly as a seen exit: its instruction settles (§Settling), the session is judged, and the engine publishes. An end is handled once, whichever of the watch and the child's own exit arrives first. The event stream then moves every open page.

A session's end is always followed by a state that isn't working: done, the next step, a wait or a stop. When an instruction is held at that moment, the session is left unjudged, the run reads Needs you, and the held-instruction card shows (§Held Instructions).

### A Kiln that is started again

Before the server serves a page, in this order:

1. **Sessions.** For each session whose latest run has no end: a process that is alive by pid and start identity is adopted as today. Any other is recorded as ended, as today's rules record a session interrupted while Kiln was down. A run with a pid and no start identity follows §Design Decisions.
2. **Instructions.** §Settling, At startup.
3. **The decision,** as today. A step whose latest launch ended before it began, with a try left, reads as not yet started (a new session) or as resumable (a reopened conversation). The launch that follows, once the run goes on by today's rules for a restarted Kiln, is its next try. With no try left, the step's stop is recorded.

## Held Instructions (AC-HOLD-01 to 04)

### Settling

An instruction that starts a session, whether a caller's (`reply`, `resume`, `carry-on`, `start-again`, `run-audit-again`, and the others that start one) or one Kiln gives itself, settles from the run of its launch:

| The run | The instruction |
|---|---|
| Began a conversation | `completed`: `session_started`, or `resumed` for a reopened conversation |
| Ended before it began, a try left | A caller's stays open for the next try. Kiln's own settles `failed`, `dispatch_not_started`, and the next try opens another |
| Ended before it began, no try left | `failed`, `dispatch_not_started`, with what Kiln found |
| Ended, and the agent's records don't say whether the prompt arrived | `failed`, `dispatch_unconfirmed`, with what Kiln found |

A launch's instruction is released on every path out of the launch, including an error before the runner starts, so nothing stays marked as being applied after its launch has returned.

**At startup,** every instruction at the dispatching stage of a session launch settles by the same table from its run, after step 1 of §A Kiln that is started again has ended every run with no live process. A caller's instruction whose series was cut off settles `failed`, `dispatch_not_started`, and the launches that follow are Kiln's own. A launch instruction with no run at all gets one written, ended at startup, with "Kiln stopped while starting this session, and no process was recorded" as what Kiln found, and counts as a try. Every other instruction settles by today's evidence rules.

### What is held

A **held instruction** is one whose result is unknown, that this Kiln process is not applying, that is not a live message in delivery review, and that has no live session process behind it. After §Settling that leaves instructions with no session whose application was cut off, such as a settings change or Mark complete interrupted mid-write.

While one is held:

- The run's state is Needs you, so the header, the home screen and `kiln status` count it.
- The snapshot carries `heldInstruction`, and the run's page shows the card above everything else, as mockup 8 draws: which instruction, who gave it, when, that nothing is running for it, that no other instruction that changes the run is taken until it is settled or the button is pressed, and that Exit Kiln still works. Above the button it says what pressing does (UI-002).
- Every refused button and command says which instruction holds it back. The `busy` refusal gains `held_by`, and its text names the instruction, who gave it and when.
- `exit` and `cancel-exit` are admitted and behave as today.

### Stop waiting and check the run

The action `stop-waiting` is admitted only while an instruction is held, and is itself exempt from the hold. It is refused `control_unavailable` when nothing is held, including while a session's process is alive for the instruction. Applying it:

1. Settles each held instruction `failed`, outcome `not_finished`, with the reason "Kiln stopped waiting for this instruction" and who asked.
2. Reads the run again, as a restarted Kiln does: steps 1 to 3 of §A Kiln that is started again.
3. Shows where the run stands: the restart review, or the Needs you page of a stop the read finds. It starts no session, and nothing carries the released instruction out again.

Its receipt lists what it released. Pressing it twice applies once, by its command ID.

## A Stopped Audit's Page (AC-PAGE-01 to 06)

The page applies to a stopped delivery audit or test audit: an audit activity that is the audit itself, not a batch of test fixes, with a stop of the kind that shows **The audit ended before its work was resolved.** today, or the stop §The last launch records for an audit.

### Facts

The engine derives these when the stop is recorded and again on **Check again**, and publishes them under `needsYou.audit`:

- **Began:** whether the audit's latest launch began a conversation. When it didn't, `launchFailure` with `launches`, and the latest conversation before it, if any.
- **Work:** per repository, the commits since the audit's start commit that the base doesn't have, and the uncommitted files; the completion phases the plan now holds beyond the audit's first snapshot; whether the audit's report file exists. All empty reads **Nothing yet**.
- **Reopen:** the `ReopenCheck` of the audit's latest conversation, by Run Restart's rules. Absent when no conversation began.
- **Safety:** the step's provider safety problems, as read today.

### The main card (AC-PAGE-02)

The engine names the card, so the page and the commands can't disagree:

| First that holds | `mainCard` |
|---|---|
| A provider safety problem | `none` |
| The latest conversation can be reopened | `reply`: today's reply card with **Resume** |
| Otherwise | `run_again` |

**Check again** on this page re-reads safety and the reopen state (for Codex, the thread read Run Restart's Check again makes) before the done check, and republishes, so the card changes without a restart.

### Layout

The view builds the mockups' arrangement (states 1 to 5) from those facts:

- **First card:** the headline; for a launch that began, today's line, last message or last lines and the output link; for one that ended before it began, the line with the count and that nothing was lost, **What Kiln found**, then any earlier conversation's last message. **Why Kiln stopped** follows in both.
- **Main card,** when `mainCard` isn't `none`. The run-again card shows, in AC-PAGE-03's order: the sentence (worded by whether an earlier conversation began), the work, what it will run on with **Change**, the note, the button, and the reopen reason with its fix command when a conversation began and can't be reopened (UI-001). Its button is the page's only solid button.
- **Or run it yourself in a terminal:** a closed section under the main card, or under the first card when there is none, holding today's three steps unchanged. The page has no other terminal card.
- **Side column:** **Also checked when Kiln stopped**, **Check again** and Mark complete with today's behavior, as outline buttons.

### Change (AC-PAGE-04)

The card shows what the new session will run on: the audit's `runOn` when it has one, else what the audit started on, else what the PRD's Audits choice resolves to. **Change** offers the agents, models and efforts the Audits choice offers. A pick is held on the page and sent with the button.

A pick is saved on the audit as `runOn` when the action is applied. From then on every session of this audit that Kiln starts runs on it: the choice resolver reads an audit's `runOn` ahead of what the audit started on. Reopening a saved conversation still runs on that conversation's own agent and model. A session run on `runOn` has no fallback choices. When the agent changes, the audit's skill is resolved for the new agent as it is when an audit is allocated, and recorded on the audit. The PRD's Audits choice and every other audit are untouched.

## Running the Audit Again (AC-AGAIN-01 to 03)

The action `run-audit-again` is offered only where `mainCard` is `run_again`, and names the stopped audit as its target. Applying it runs inside the evaluate-then-act boundary Resume uses at an audit's stop:

1. **Check, as Resume does.** The audit's done check runs. A report Kiln accepts is recorded and the run goes on with no session: outcome `audit_already_complete`.
2. **Limits.** A session running for this PRD or a billing restriction refuses it with the reason (`launchBusy`, `launchRestriction`). A provider safety problem refuses it too, since the card isn't offered then.
3. **Save the pick,** when one was sent (§Change).
4. **Launch** a new session of the same audit activity, in the same folder and on the same branch, marked `startedAs: "run_again"`. Its session ID joins the audit's sessions, and the earlier sessions stay. No audit is allocated, so the loop ledger, the round and the report path are unchanged. The session is judged by its report, as any audit session is.

The receipt settles as §Settling says, so the launch gets Kiln's three tries. A second press with the same command ID returns the first receipt, and a different one is refused `busy`.

### The prompt

One new template, `prompts/audit-run-again.txt`, wraps the audit's ordinary prompt:

- the audit's task, as an ordinary audit session receives it;
- that an earlier session of this audit ended, and that this session carries the same audit on and does not start it over;
- the person's note, when there is one;
- the earlier session's last message, cut as carry-on cuts it;
- the work (§Facts): the commits, the uncommitted files, whether the report exists and where, and for a delivery audit the completion phases already added, with the instruction to reconcile them and add none twice.

When no conversation began, the session gets the audit's ordinary prompt, followed by the note when there is one.

## Interfaces

### HTTP (same-origin, token, as today)

| Route | Body | Result |
|---|---|---|
| `POST /api/run-audit-again` | `{ note?, choice?: { agentId, model, effort? }, target }` with the `X-Kiln-Status` and `X-Kiln-Command-Id` headers Mark complete uses | `{ ok, outcome: "session_started" \| "audit_already_complete" }`; the errors of `/api/resume`; `choice_unavailable` (409, with the reason) |
| `POST /api/stop-waiting` | none, same headers | `{ ok, outcome: "stopped_waiting", released: [receipt IDs] }`; `control_unavailable` (409, with the reason) |
| every route refused `busy` | | adds `held_by: { receipt_id, command, origin, accepted_at }` when a held instruction is the cause |
| `POST /api/exit`, `POST /api/exit/cancel` | as today | no longer `busy` for another instruction |

### Snapshot

```
heldInstruction?: { receiptId, command, label,                 // label: the instruction in the page's words
                    origin: "browser" | "command" | "kiln", at,
                    stopWaiting: { available: boolean, reason?: string } }   // present only while the card shows

needsYou: adds
  launchFailure: adds launches: number                        // for every step, not phases alone (§The last launch)
  audit?: {
    kind: "delivery_audit" | "test_audit",
    began: boolean,
    mainCard: "none" | "reply" | "run_again",
    work: { repositories: [{ name, commits: [{ sha, subject }], uncommittedFiles }],
            completionPhases: [{ id, title }], reportExists: boolean, nothingYet: boolean } | { unknown: string },
    reopen?: ReopenCheck,
    earlierMessage?: string,                                  // the latest conversation's last message, when the latest launch never began
    runAgain?: { available: boolean, reason?: string,         // present when mainCard is run_again
                 startsFrom: "earlier_session" | "nothing",
                 runsOn: ChoiceView, change: { choices: ChoiceView[] } } }

session details: adds
  earlierLaunches?: [{ at, found }]                           // §Quiet tries and the session's details
```

### Command line

Both are changing commands under bot control's contract: a PRD path, `--only-if-status-matches`, `--command-id`, text and JSON results, the same exit classes, no prompt. Each has a command contract with examples, joins `kiln status`'s controls with its availability and reason, and joins the controller's advertised features (`run_audit_again`, `stop_waiting`). In `kiln --help` both sit under **Answer a stopped phase**, `run-audit-again` after `start-again`.

| Command | Options | Outcomes |
|---|---|---|
| `kiln run-audit-again <PRD-path>` | at most one of `--message-file <path>`, `--message-from-stdin`; `--agent <id> --model <value> [--effort <value>]`, as `kiln model` takes them | `session_started`, `audit_already_complete`, `check_unavailable`, `choice_unavailable`, `dispatch_not_started`, `dispatch_unconfirmed` |
| `kiln stop-waiting <PRD-path>` | none | `stopped_waiting`, `not_applied` |

`kiln run-audit-again`'s help and output say a new session is started for the audit and never say the earlier conversation is resumed.

`kiln status` adds `held_instruction: { receipt_id, command, origin, accepted_at } | null`, and its text lead names it. `kiln status --detail full` adds `earlier_launches` to a session. `kiln exit` works whatever is held.

## Data Models

Schema version 36. Every addition is optional, and a record from schema 35 reads unchanged. A run stuck as the 2026-12-18 run was is put right by the startup steps, not by a migration.

- **`SessionRun.launchTry?: number`**: 1 to 3, the launch's place in its series. Absent reads as 1.
- **`SessionRun.launchError?: string`**: what Kiln found when Kiln itself ended or failed the launch.
- **`SessionRecord.relaunchOf.reason`** gains `"ended_before_began"`. **`SessionRecord.startedAs`** gains `"run_again"`.
- **`AuditActivity.runOn?: { agentId, model, effort?, launchSpec? }`**: the choice this audit's sessions run on once picked (§Change).
- **Command journal:** actions `run-audit-again` (inputs `message`, `choice`, `live_target`) and `stop-waiting` (none). A receipt version 1 gains optional `origin: "browser" | "command"` on every caller's receipt, written at admission from the route; `released: string[]` on a `stop-waiting` receipt; and the outcomes `dispatch_unconfirmed`, `audit_already_complete`, `stopped_waiting` and `not_finished`. `source` is unchanged.

## Changes to Earlier Designs

Each pointer is added under the named heading when this change is built.

- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §Starting a phase's session and §Interruptions, sleep and resume (a launch that ended before it began is launched again, up to three in all, before any stop; a restarted Kiln records every session with no live process as ended before serving a page).
- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §HTTP API and §Snapshot (the two routes; `heldInstruction`; the stopped audit's facts).
- Replaces in part: `docs/changes/kiln-completion-audits/kiln-completion-audits-technical-design.md`, §Provider Sessions and Development Delivery and §Recovery and Upgrade (an audit launch that ended before it began is launched again; a person can have Kiln start a new session of a stopped audit, in the same loop).
- Replaces in part: `docs/changes/kiln-after-delivery/kiln-after-delivery-technical-design.md`, §After-Delivery Activities (a merge or push launch that ended before it began is launched again; one that began is still never replaced).
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §Command grammar, §Operations, dispatch and crash reconciliation and §Durable Data and Evolution (two commands; a launch's instruction settles once its process is gone, `dispatch_unconfirmed` included; `exit` is never refused for another instruction; `origin` and `held_by`).
- Replaces in part: `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-technical-design.md`, §Resolving a Choice and §When an Activity Starts (an audit's `runOn` is read ahead of what the audit started on).
- Replaces in part: `docs/changes/kiln-run-restart/kiln-run-restart-technical-design.md`, §A Stopped Phase's Facts and §Command line (`launchFailure` carries `launches` and is published for every step; carry-on and start-again receipts settle by §Settling).
- Replaces in part: `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-technical-design.md`, §Needs you Layout (a stopped audit's page: the main card, the closed terminal section, outline side buttons).
- Replaces in part: `docs/changes/kiln-live-session-control/kiln-live-session-control-technical-design.md`, §Uncertainty recovery (an unknown result that isn't a live message can be released by `stop-waiting`; delivery review is unchanged).

## Integration Points

- Claude Code, Codex, Cursor CLI and Antigravity CLI: launch and reopen as today. Each runner ends its own child and records the end on every path.
- The operating system's process table, read as today for pid and start identity, now also every 5 seconds per working session.
- Git in each repository's worktree, read only, for a stopped audit's work.
- `docs/kiln-command-line-and-bot-control.md` gains the two commands, `held_instruction`, `held_by` and `dispatch_unconfirmed`.

## Delivery

- **Expected build spend:** about $10 of agent usage, for short disposable sessions on each of the four agents proving that a launch Kiln ends before its prompt leaves nothing that stops the next launch in the same folder (AC-RETRY-01, AC-RETRY-04), and on Claude Code and Codex that a run-again session receives the note, the last message and the work and writes a report Kiln accepts without adding a completion phase twice (AC-AGAIN-01). Everything else is proved on disposable repositories with the existing fake-agent harness, extended where it can't yet end a launch before its prompt. The real-agent proof is one script under `scripts/proof-run/`, run by hand after `npm run build`.
- **After the build:** a minor release (two new commands) by `docs/release/kiln-npm-release-steps.md`, once the PRD's audits close.

## Criteria Coverage

| Criteria | Section |
|---|---|
| AC-RETRY-01 | Launching Again: Ended before it began, The series; Design Decisions (the test, what a retry reuses, the count, spacing, a failed identity read) |
| AC-RETRY-02 | Quiet tries and the session's details; Snapshot (`earlierLaunches`); Command line (`earlier_launches`) |
| AC-RETRY-03 | The last launch; Snapshot (`launchFailure.launches`) |
| AC-RETRY-04 | Every launch leaves an ended run; Data Models (`launchError`) |
| AC-LIVE-01 | One predicate; The process watch; Design Decisions (how often the watch runs) |
| AC-LIVE-02 | A Kiln that is started again; Architecture (a run with no start identity is never alive); Design Decisions (a pid with no start identity) |
| AC-HOLD-01 | Settling; Design Decisions (a caller's instruction across tries, unknown delivery) |
| AC-HOLD-02 | What is held (Exit); HTTP (`/api/exit`); Design Decisions (Exit against another instruction) |
| AC-HOLD-03 | What is held; Stop waiting and check the run; Snapshot (`heldInstruction`); HTTP (`held_by`, `/api/stop-waiting`); Command line; Design Decisions (who gave an instruction, what the run shows after) |
| AC-HOLD-04 | Settling, At startup; A Kiln that is started again |
| AC-PAGE-01 | A Stopped Audit's Page: Facts, Layout (first card) |
| AC-PAGE-02 | The main card |
| AC-PAGE-03 | Facts (Work); Layout (the run-again card) |
| AC-PAGE-04 | Change; Data Models (`runOn`); Design Decisions (where the pick is saved) |
| AC-PAGE-05, 06 | Layout (side column, the closed section) |
| AC-AGAIN-01 | Running the Audit Again, steps 1 and 4; The prompt; Existing Code (the loop ledger) |
| AC-AGAIN-02 | Running the Audit Again, step 2 and the receipt |
| AC-AGAIN-03 | Command line; Design Decisions (command names) |

## Open Questions

- **AC-HOLD-03 asks the card to say whether the person or a bot gave an instruction.** Kiln's command line carries no identity, so this design tells apart the browser view, a command and Kiln, and the card says "a command, from a bot or a terminal" for the second. Refinement should either accept that reading in the criterion or name what would identify a bot.
