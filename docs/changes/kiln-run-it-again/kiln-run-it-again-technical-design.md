# Technical Design: Kiln Run It Again

**PRD:** [Kiln Run It Again](kiln-run-it-again-prd.md) · **Assumptions:** [register](kiln-run-it-again-assumptions.md) · **Screens:** [mockups](mockups/kiln-run-it-again.html)

## Overview

Four changes inside Kiln's existing engine, command journal, loopback server and Svelte view. No new process, service or store.

- **A launch that ended before it began is launched again.** One predicate says whether a launch ended before it began. The launch path every session shares makes up to three launches before any stop, and each one leaves a run record with its end and what Kiln found.
- **Working means a launch under way or a live process.** One engine predicate feeds the run page, the home screen and `kiln status`. A process watch records a session whose process is gone, and a restarted Kiln records every session with no live process as ended before it serves a page.
- **A launch's instruction always settles.** Every launch instruction settles from its attempts, including after a restart. A held instruction never blocks Exit. What still can't be settled shows a card with **Stop waiting and check the run**.
- **A stopped audit's page leads with one action.** The engine derives a stopped audit's facts (whether a conversation began, its work, whether its conversation can be reopened, any provider safety problem) and names the page's main card. **Run the audit again** starts a new session of the same audit, on a choice the card can change.

The two new commands are `kiln run-audit-again` and `kiln stop-waiting` (§Command line).

## Existing Code

**Posture: Preserve.** Kiln is released. Everything not named below keeps today's behavior.

- **Reused:** the launch path every session shares, with its billing, selection and dispatch checks and its loop to the next fallback choice; `relaunchOf` linking a session record to the launch it replaces; Run Restart's rule that a session record whose launch never began a conversation is nobody's latest conversation.
- **Reused:** the agents' conversation evidence, the separate first model response that fixes an activity's choice and the provider cleanup checks. §Ended before it began defines what proves a retry safe.
- **Reused:** Run Restart's work read, **What Kiln found** and `ReopenCheck`, the audit's start commits, first snapshot and completion check, and the billing and concurrency checks applied to the selected launch.
- **Reused:** the command journal's admission (command ID, status token, digest) and receipt contract for both new actions; the event stream that republishes the snapshot on every engine change; the restart decision and its review page.
- **Kept:** a usage limit, a billing hold, an agent that isn't installed or signed in, and a refusal that moves to the next fallback choice each keep their handling and their pages. None is a launch that ended before it began.
- **Kept:** a live message waiting for delivery review keeps its own hold and review flow. It is never a held instruction here.
- **Kept:** a provider safety problem blocks every Kiln-started session for the step, as it blocks Resume today.
- **Kept:** the designed parts change only on a stopped delivery audit's and a stopped test audit's page. A stopped batch of test fixes, which shares that page today, and every other Needs you page keep their first card, **Pick it up yourself** card and solid **Check again** (SCOPE-001; the PRD's "This theme changes one page").
- **Kept:** the audit loop ledger gains a row only when an audit is allocated. Running an audit again allocates nothing.

## Architecture

Three structural changes carry the rest.

1. **A launch is a durable unit with a guaranteed end.** Every launch that reaches dispatch leaves a run record, and the run is saved as ended, with what Kiln found, on every path out of every agent's runner. The engine correlates the run with its instruction and the provider's evidence by attempt ID.
2. **Working is derived from processes, never from the record alone.** A step is working when a launch for it is under way in this Kiln process, or its latest run has no end and its recorded process (pid and start identity) is alive. Without a start identity the process is unverified.
3. **The journal holds only what Kiln truly can't determine.** A dead launch releases the journal even when delivery is uncertain. The step keeps the evidence that prevents a second dispatch until recovery proves it safe.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| What permits a retry | Positive evidence that the prompt never reached the agent and cleanup finished (§Ended before it began) | A missing acknowledgement can follow a successful write. Repeating it could run a merge or deliver a reply twice |
| What a retry of a new session reuses | The original inputs in a new session record with a new session ID, linked by `relaunchOf` | An agent may have claimed the earlier ID before it ended. Kiln already replaces a launched record instead of launching it twice |
| What a retry of a reopened conversation reuses | The same session, as another run | Reopening by ID is repeatable, and the conversation is the thing being reopened |
| Where the count lives | On the run, as `launchTry` | AC-HOLD-04 counts a launch settled at startup, so the count has to survive a restart. Only a new launch request or a move to another fallback position starts a new count |
| Spacing between launches | 5 seconds before the second, 15 before the third | The cause AC-RETRY-01 exists for is a busy machine. Three launches inside one second would all meet the same spike. RETRY-001 limits the number of launches. Backoff adds at most 20 seconds |
| A start-identity read that fails | At launch, withhold the prompt and end the owned child. Retry once cleanup is confirmed | Kiln can end the child it still owns. After a restart, a pid alone cannot establish ownership |
| A caller's instruction across Kiln's tries | Stays open, and settles once on the outcome of the series | A bot that asked for a session wants to know whether one started. A failure reported after the first try would have it retry while Kiln is already doing so |
| A launch whose process ended and whose delivery is unknown | Its instruction settles `failed`, `dispatch_unconfirmed`; the step keeps its provider safety problem | AC-HOLD-01 settles every launch whose process is gone. The step blocks duplicate work while the journal remains available |
| A recorded pid with no start identity, at startup | Check whether the pid is in use. If so, leave it alone and show a safety stop naming it until it is gone | Kiln signals only processes it can prove are its own. A second session in the same worktree is worse than a stop |
| How often the process watch runs | Every 5 seconds, over sessions shown as working | AC-LIVE-01 covers an end Kiln didn't see. One process read per live session every 5 seconds is cheap, and 5 seconds is within what a person reads as "the page changed by itself" |
| Exit against another instruction | A held instruction cannot block `exit` or `cancel-exit`. An active writer retains its normal exclusion | AC-HOLD-02 preserves ordinary exit behavior. The journal has one active writer, and a held instruction has none |
| What the run shows after **Stop waiting** | The restart decision and its review page, as a restarted Kiln shows before Resume | AC-HOLD-03 asks for a fresh read of documents, git and processes that starts no session. That read exists, and reusing it keeps one definition of where a run stands |
| Who gave an instruction | Record the route and any declared caller at admission (UI-003) | Both a person and a bot can run the same terminal command. An undeclared caller cannot be identified from the text |
| Where the card's **Change** is saved | On the audit as `runOn` once the new conversation begins | MODEL-001: this audit only. Saving with the launch means a pick that is abandoned changes nothing, and the PRD's Audits choice is never written |
| The new session's prompt | Kiln's own template: the audit's ordinary prompt, then what the earlier session left | The PRD rules out a skill change. The audit's task has to be the same text an ordinary audit session gets, so the report is judged the same way |
| Command names | `run-audit-again`, `stop-waiting` | AC-AGAIN-03: neither promises to resume the earlier conversation. Each is the button's label, shortened |

## Launching Again (AC-RETRY-01 to 04)

### Ended before it began

The engine classifies each attempt separately, including each reopen of the same conversation. First preserve explicit interruptions, billing, setup and sign-in failures, usage limits and provider refusals with their own handling. A refusal that advances to a fallback position and Claude's recognized live-argument compatibility retry keep their own rules. Neither consumes a quiet retry.

A launch **ended before it began** only after a proven failure to spawn or an exit with affirmative evidence that no prompt reached the agent. Require cleanup before another launch. Keep the conversation test separate from the first model response that starts an activity.

| Provider | Evidence before sending | Evidence a conversation began |
|---|---|---|
| Claude Code | Persist send intent before writing to stdin. An absent `init` alone proves nothing about the write | The run's `init` with submitted input |
| Codex | Keep the saved dispatch before `turn/start` and require confirmed tracked-process cleanup for a non-dispatch | A correlated turn ID |
| Cursor CLI | Keep the input-attempt marker before submission and honor a proven unsent paste | Confirmed submission |
| Antigravity CLI | Persist send intent before the first `session/prompt` write | The saved prompt write (`promptedAt`) |

An attempt still in preparation with no send intent is safe once its process is gone. After intent, use the provider's correlated evidence. If delivery remains uncertain, persist the safety problem, settle the instruction as §Settling specifies and prohibit automated replay. Check again may resolve it from history and cleanup evidence. No ambiguity earns a “nothing was lost” message.

### Every launch leaves an ended run (AC-RETRY-04)

Checkpoint the receipt's new attempt ID and try number before dispatch. Save the matching run before spawning. Record the pid immediately and require the start identity before sending. Bound the identity read to five seconds. An error before a run was saved creates one ended run for that attempt. A failure to save durable intent prevents dispatch. A later storage failure surfaces the journal fault and requires reconciliation before further launches.

Each runner owns cleanup through exit, including exceptions during setup, output processing or shutdown. Close input, stop the owned tree through the provider's controls and platform process-group or tree cleanup, and drain output. On a failed launch escalate termination after five seconds. After ten more seconds without confirmed cleanup, show the unresolved process and keep watching it. Block another launch and Reset until ownership is settled. Never signal a reused or unverified pid.

Record `endedAt`, available exit facts and a bounded, credential-free `launchError` for launch failures, including a start-identity timeout. Record a confirmed parent exit even if descendant cleanup is outstanding. The runner and process watch share one finalization per attempt (§The process watch).

### The series

A launch that a person, a bot or the plan starts is try 1. When it ended before it began, Kiln launches again as try 2, then try 3, each for the same step, on the same agent, model and effort, in the same folder, with the same prompt:

- **A new session** is launched again as a new session record linked to the earlier one by `relaunchOf`, reason `ended_before_began`.
- **A reopened conversation** is launched again as another run of the same session, with the same cause.

Use the same retry decision for fresh launches and resumes, before either path judges the session or records a stop. Preserve the approved choice, working directory, branch, cause, original note and complete prompt including provider additions. The first attempt owns the saved inputs (§Data Models). Subsequent attempts reuse them without appending instructions again. Never repeat the action that authorized the launch, consume a usage release twice or clear a stop twice.

Before each further launch Kiln waits (§Design Decisions) and then checks what it checks before any launch: billing, the choice, the folder. An exit, pause or stop that interrupts the series cancels its timer. A held instruction suspends dispatch. An exit after the step keeps the ordinary step boundary. Reacquire the normal launch turn and recheck ownership, current authority, safety and the step's continued eligibility across all lanes. A changed target or permission stops the series with the reason. A still-eligible retry retains its activity's place and records no intermediate stop.

The shared policy covers a phase, a requirements stage, the preflight, an audit, a batch of test fixes, the final delivery, a merge and a push of the plan. The loop to the next fallback choice is unchanged and comes first: a refusal moves on, an ended-before-it-began launch repeats the same choice.

### Quiet tries and the session's details (AC-RETRY-02)

While a series is starting, the step is working (§Showing Working, a launch under way), so the run page, the home screen and `kiln status` show an ordinary start. Nothing publishes the count.

Once a launch begins its conversation, the session's details list each earlier launch of its series: the earlier runs of the same session that ended before they began, and the session records reached back through `relaunchOf` with reason `ended_before_began`. Follow at most two predecessors within the same series, stopping at try 1. Keep those rows with their successful run through later resumes. Each row gives when it ended and what Kiln found. The Session card shows them as mockup 7 draws, and `kiln status --detail full` reports the same rows.

### The last launch (AC-RETRY-03)

When try 3 also ended before it began, the step stops at Needs you through the stop that step records today when its session couldn't be launched. Derive the failure from the last **run**, even when an earlier run of the same session began. The stop publishes `launchFailure` for whichever step it is, with `launches`, the number that ended this way. Each page shows **What Kiln found** and a line saying Kiln tried again by itself and how many launches ended before they began:

| The step | Page |
|---|---|
| A delivery audit or a test audit | §A Stopped Audit's Page |
| A phase | Run Restart's page, unchanged apart from the line |
| Any other step | Today's page for that step, with the block and the line added |

The stop is an ordinary stop, so the header, the home screen and `kiln status` count it as they count any other.

## Showing Working Only While It Is (AC-LIVE-01, AC-LIVE-02)

### One predicate

Each lane counts once while actively starting a session (including the waits between tries) or while its current process is confirmed alive. Starting ends at handoff, cancellation, a final failure or an unresolved safety check. A pending runner promise never proves liveness. Derive session words, spinners and `working_sessions` from these lanes. Count running time only over process intervals, excluding backoff. Preserve Kiln's own working states for setup, checks and waits, including their exit rules.

Without a reachable controller, status and home mark cached facts stale with zero confirmed working sessions and no running clock. They make no claim that an orphan has exited.

### The process watch

The child's exit is the primary signal. Every five seconds check each active process with a bounded, non-overlapping identity read. Reuse recovered-session monitoring for adopted processes. A missing process or a different start identity ends the recorded process. A timeout, permission error or inconclusive lookup suspends the running claim and blocks replacement while the watch rechecks. A backoff has no process to probe.

Both exit paths compare the execution, activity, session and attempt IDs before acting. The first to observe death stops the clock and publishes the change. It wakes the runner even when no close event arrives, bounds output draining and coordinates cleanup. Finalize the run and judge it once after collecting provider evidence. Ignore stale callbacks, including a late exit for a previous try. Publish the resulting retry, completion, wait or stop through the event stream. A held instruction defers judgment and shows Needs you without masking live work in other lanes.

### A Kiln that is started again

Under exclusive controller ownership, load the journal without reconciling dispatches yet. Before serving working state or scheduling work:

1. **Sessions.** Check unfinished attempts across all lanes, including missing-folder recovery. Adopt only sessions supported by existing takeover and Claude recovery rules. Keep Cursor's lost-controller shutdown and each provider's interruption and cleanup checks. A confirmed live process precludes a replacement. Record confirmed exits and resolve missing identities as in §Design Decisions. Reconcile provider evidence before deciding whether the attempt failed before handoff.
2. **Instructions.** Run §Settling, including unfinished receipts with no matching run. Then restore the ordinary restart decision and review.
3. **Continuation.** For a still-eligible interrupted series use the next try, including after a crash during backoff. A resumed conversation keeps its ID. An exhausted series records its stop. Explicit interruption, a completed step or a changed target takes precedence. A status read never launches work.

## Held Instructions (AC-HOLD-01 to 04)

### Settling

Match the receipt's execution, phase key, session ID, operation ID **and attempt ID**. Each retry gets a new attempt ID, even for another run of one session under the same caller receipt. Lookups, submission callbacks and restart reconciliation must all select that attempt. Preserve separate session, reply and plan effects. Only provider evidence proves a reply delivered.

| Evidence | Receipt |
|---|---|
| Confirmed start | Complete with `session_started` for a new-session action or `session_resumed` for a resume. Keep the existing automatic receipt convention |
| Proven no handoff, eligible retry | Keep the caller receipt active through backoff. Settle an automatic receipt as failed with `dispatch_not_started` and open the next at dispatch |
| Proven no handoff, series ended | Fail with `dispatch_not_started` and the cause, or the specific existing billing, refusal or cancellation outcome |
| Process gone, delivery still uncertain | Fail with `dispatch_unconfirmed`, preserve unknown effects and block replay on the step |

Release active ownership on every terminal path, including errors before spawn and cancellations during backoff. An automatic receipt releases only its own ownership. If ownership is still being verified when the runner returns, leave the receipt pending for observation without an active writer. Until the watch establishes the outcome, allow Exit, withhold Stop waiting and block competing work. Never infer a failed session from a receipt still awaiting acknowledgement alone.

**At startup**, reconstruct a missing run only for a durable dispatch with an identified attempt and evidence that no process began. Record the interruption and count that try exactly once. A receipt at intent or applying before dispatch consumes no try. Preserve any proven effects, including an audit already complete, and use ordinary reconciliation for other operations. Settle a caller cut off between failed tries as `dispatch_not_started`. The next authorized try has its own automatic receipt and retains the original series. A repeated command ID always returns its original receipt.

### What is held

A **held instruction** is one whose result is unknown, that this Kiln process is not applying, that is not a live message in delivery review, and that has no live session process behind it. Examples include a settings change or Mark complete interrupted mid-write. An unreadable journal or failed durable write remains a storage fault. The button cannot discard missing evidence.

While one is held:

- The run's state is Needs you, so the header, the home screen and `kiln status` count it.
- The snapshot carries `heldInstruction`, and the run's page shows the card above everything else, as mockup 8 draws: which instruction, who gave it, when, that nothing is running for it, that no other instruction that changes the run is taken until it is settled or the button is pressed, and that Exit Kiln still works. Above the button it says what pressing does (UI-002).
- Every refused button and command says which instruction holds it back. The `busy` refusal gains `held_by`, and its text names the instruction, who gave it and when.
- Exempt `exit` and `cancel-exit` from the held-instruction refusal in both the control offer and journal admission. Keep normal ownership by a live home, status and mode checks, and wait for the exit's own receipt to flush. A held receipt cannot prevent exit at the current step's boundary. Leave it untouched for startup.
- Record the person for a browser action and Kiln for automatic work. Changing commands can declare `--actor person|bot` (UI-003). Show a command with no declaration as “command line, caller unknown” and an older caller with no route as “caller unknown”. This attribution conveys no authority.

### Stop waiting and check the run

Offer `stop-waiting` for the oldest eligible receipt only. Bind the status token to its execution and receipt ID. In the same serialized admission, reconcile it again and require the same unresolved receipt, no live or possibly live owner and no active application. Bypass only that hold. Refuse a changed token as stale and an absent hold as `control_unavailable`.

1. Durably bind the release operation to that receipt, then settle the held receipt as failed with `not_finished`, preserving unknown effects and recording who released it. Release never undoes work.
2. With scheduling suspended, reread documents, Git, processes and receipts. Reuse restart evaluation without stopping live sessions, replaying instructions or scheduling a launch. Preserve the review barrier across restart until ordinary explicit continuation.
3. Publish the restart review or the resulting stop, including any next hold. If the read fails, show what could not be checked and retain the barrier.

A failed read returns `check_unavailable` with the released ID and allows a fresh read from the review. The receipt lists the one ID released. An interrupted release reconciles from its target and the saved release ID. Finish the outstanding read without applying the original instruction or releasing a later hold. Repeated submission returns the same result.

## A Stopped Audit's Page (AC-PAGE-01 to 06)

The page applies to a stopped delivery audit or test audit: an activity with `continuationIndex === 1`, with a stop of the kind that shows **The audit ended before its work was resolved.** today, or the stop §The last launch records for an audit.

### Facts

The engine derives these when the stop is recorded and again on **Check again**, and publishes them under `needsYou.audit`:

- **Began** describes the latest run. Find the last conversation independently, including an earlier run of the same session. For a proven failed launch include `launchFailure` with `launches`, preferring its recorded error over output from an earlier try.
- **Work** includes each repository's commits since its recorded audit start, excluding those reachable from the base, and its uncommitted file count. Compare the committed plan on the PRD branch to the first audit snapshot to identify appended completion phases by ID. Check the assigned report path separately. Only a successful empty read means **Nothing yet**. If a required read fails, name it, show unknown and withhold dispatch until a successful recheck.
- **Reopen:** the `ReopenCheck` of the audit's latest conversation, by Run Restart's rules. Absent when no conversation began.
- **Safety:** the step's provider safety problems, as read today.

### The main card (AC-PAGE-02)

The engine names the card, so the page and the commands can't disagree:

| First that holds | `mainCard` |
|---|---|
| A provider safety problem | `none` |
| The latest conversation can be reopened | `reply`: today's reply card with **Resume** |
| Otherwise | `run_again` |

Use the same decision for Resume, reply, terminal guidance and run-again admission. A reopenable audit conversation receives the reply even if it has not produced its first model response (RERUN-001). A safety stop keeps its warning and suppresses both launch controls. Billing still governs any terminal instructions.

**Check again** on this page re-reads safety and the reopen state (for Codex, the thread read Run Restart's Check again makes) before the done check, and republishes, so the card changes without a restart.

### Layout

The view builds the mockups' arrangement (states 1 to 5) from those facts:

- **First card** — headline, exit line and last message or lines, then **Why Kiln stopped** and finally the full output link. For a proven failed launch, replace the exit evidence with the count, reassurance that nothing was lost, **What Kiln found** and any earlier conversation's last message. Keep the failed checks and omit the output link in that case.
- **Main card,** when `mainCard` isn't `none`. The run-again card shows, in AC-PAGE-03's order: the sentence (worded by whether an earlier conversation began), the work, what it will run on with **Change**, the note, the button, and the reopen reason with its fix command when a conversation began and can't be reopened (UI-001). Its button is the page's only solid button.
- **Or run it yourself in a terminal:** a closed section under the main card, or under the first card when there is none, holding today's three steps unchanged. The page has no other terminal card.
- **Side column:** **Also checked when Kiln stopped**, **Check again** and Mark complete with today's behavior, as outline buttons.

### Change (AC-PAGE-04)

The card shows what the new session will run on: the audit's `runOn` when it has one, else what the audit started on, else what the PRD's Audits choice resolves to. **Change** offers the agents, models and efforts the Audits choice offers. A pick is held on the page and sent with the button. With no explicit pick, revalidate the displayed choice and retain its existing routing rules.

Resolve the complete selection, including Cursor's qualified configuration or Antigravity's family and resolved model. Preview billing and readiness for that selection. Stage an explicit pick and its resolved skill with the launch. Commit both to the audit on confirmed handoff, reconciling a crash from that attempt. A failed series retains the previous choice. The session records what actually ran. For this audit the pick takes precedence over its first response, PRD defaults and fallback routing, including after a wait or restart (MODEL-001). Check the latest conversation only. Until a conversation begins on the new choice, keep the prior conversation and its skill available for Resume if it becomes reopenable again. Leave the original sessions, other audits, subsequent fix batches and the PRD's Audits setting untouched.

## Running the Audit Again (AC-AGAIN-01 to 03)

Offer `run-audit-again` only for `mainCard: "run_again"`. Bind the status token to the execution, activity, stop's check run, latest attempt, card and displayed choice. Serialize the following with Resume, Check again, automatic scheduling and other commands.

1. **Check completion.** Recheck the target and perform the same completion evaluation as Resume. If complete, record advancement with `audit_already_complete`, leave any note unsent and apply no pick. A check that cannot finish returns `check_unavailable`. A recorded result with outstanding delivery checks keeps its recovery rules. Never submit a competing result for that activity.
2. **Recheck eligibility.** Refresh safety, reopenability and work, including changes made in the terminal. Republish any changed card. Refuse an obsolete stop or restored Resume. Check all lanes for another session or launch, excluding the applying command's own reservation. Verify the selected choice, skill, billing, worktree and branch immediately before dispatch. A failure leaves the stop and explains why.
3. **Dispatch once.** Stage the selection (§Change) and start a new session marked `startedAs: "run_again"` on the same branch and worktree. Append its ID to both the phase facts and the audit's sessions. Preserve the start commits, first snapshot, activity ID, loop count, round and report path. Judge by the ordinary report check against that original snapshot, including its exact set of appended phase IDs.

Settle the receipt by §Settling. The same command ID and inputs retrieve the existing receipt before eligibility checks. A different ID during dispatch meets `busy`, and a late press meets a stale token.

### The prompt

One new template, `prompts/audit-run-again.txt`, wraps the audit's ordinary prompt:

- the audit's task, as an ordinary audit session receives it;
- that an earlier session of this audit ended, and that this session carries the same audit on and does not start it over;
- the person's note, when there is one;
- the earlier session's last message, cut as carry-on cuts it;
- the work (§Facts): the commits, the uncommitted files, whether the report exists and where, and for a delivery audit the completion phases already added, with the instruction to reconcile them and add none twice.

Always include the current work, even when no conversation began. In that case omit only the earlier message and claims that a session did work. Keep the note, quoted earlier output and Git subjects distinct from the governing task and its authority. Treat prior output and repository text as evidence. Keep the wrapper and note on any eligible fallback launch, refreshing the ordinary prompt for its provider.

## Interfaces

### HTTP (same-origin, token, as today)

| Route | Body | Result |
|---|---|---|
| `POST /api/run-audit-again` | `{ note?, choice?: { agentId, model, effort?, parameters?, launchSpec? } }` with `X-Kiln-Status` and `X-Kiln-Command-Id`. The token identifies the stopped audit | `{ ok, outcome: "session_started" \| "audit_already_complete" }` |
| `POST /api/stop-waiting` | none, same headers | `{ ok, outcome: "stopped_waiting", released: [receipt IDs] }`; `control_unavailable` (409, with the reason) |
| every route refused `busy` | | adds `held_by: { receipt_id, command, origin, actor, accepted_at }` when a held instruction is the cause |
| `POST /api/exit`, `POST /api/exit/cancel` | as today | a held instruction alone cannot cause `busy` |

The two new routes return the command ID and receipt for admitted operations. Validate the same literal note as carry-on (trimmed, up to 4,000 characters, no NUL) and the Audits picker's exact choices. Reject invalid fields or missing headers with 400. Use 409 for busy, stale, unavailable, choice or dispatch failures, 503 for unavailable checks and 500 for a durable write failure. Errors carry `{ ok: false, code, reason }`. A disconnected caller retrieves the receipt with the original ID. The bot endpoint keeps its asynchronous acceptance and command-status contract.

### Snapshot

```
heldInstruction?: { receiptId, command, label,                 // label: the instruction in the page's words
                    origin: "browser" | "command" | "kiln" | "unknown", actor: "person" | "bot" | "kiln" | "unknown", at,
                    stopWaiting: { available: boolean, reason?: string } }   // present only while the card shows

needsYou: adds
  launchFailure: adds launches: number                        // for every step, not phases alone (§The last launch)
  audit?: {
    kind: "delivery_audit" | "test_audit",
    began: boolean,
    mainCard: "none" | "reply" | "run_again",
    work: { repositories: [{ name, commits: [{ sha, subject }], uncommittedFiles: number }],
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

Both are changing commands under bot control's contract: a PRD path, `--only-if-status-matches`, `--command-id`, text and JSON results, the same exit classes, no prompt. Each has a command contract with examples, joins `kiln status`'s controls with its availability and reason, and joins the controller's advertised features (`run_audit_again`, `stop_waiting`). List them with run recovery in `kiln --help`. Advertise `command_actor` for the optional attribution on changing commands. Older controllers receive none of these new inputs.

| Command | Options | Outcomes |
|---|---|---|
| `kiln run-audit-again <PRD-path>` | at most one of `--message-file <path>`, `--message-from-stdin`; `--agent <id> --model <value> [--effort <value>]`, as `kiln model` takes them | `session_started`, `audit_already_complete`, `check_unavailable`, `choice_unavailable`, `dispatch_not_started`, `dispatch_unconfirmed` |
| `kiln stop-waiting <PRD-path>` | none | `stopped_waiting`, `not_applied`, `check_unavailable` |

`kiln run-audit-again`'s help and output say a new session is started for the audit and never say the earlier conversation is resumed.

`kiln status` adds `held_instruction: { receipt_id, command, origin, actor, accepted_at } | null`, and its text lead names it. `kiln status --detail full` adds `earlier_launches` to a session. `kiln exit` works whatever is held.

## Data Models

**Schema 36** extends the PRD and session records under the controller lock. Upgrade the PRD record before writing new journal actions. Validate new fields and links on read and write. Keep receipt version 1, its checksum, instruction digest, index and replay rules. Unknown versions or malformed links disable mutations. Older binaries must respect the newer schema guard. Recover with a compatible binary. Read-only inspection never upgrades state.

- **Session run.** `launchTry` is 1–3. The first attempt ID identifies the series (`seriesId`). `launchError` carries the reason. `handoff` records preparation, send intent, confirmed submission or proven non-delivery using §Ended before it began. Persist unresolved cleanup separately from delivery. Use UTC timestamps. Reopens append runs. Fresh replacements link back by `relaunchOf` with reason `ended_before_began`. `startedAs` gains `run_again`.
- **Pending launch.** Save one private retry payload with the first session in Kiln's state directory before checkpointing dispatch. It contains the final prompt, cause, note, target, agent, exact selection and any pending audit skill. Keep the staged audit choice and skill on the attempt until their durable application. Check the prompt digest against the run once available. Exclude credentials, environment and process handles. Only the owning execution may use it. Remove it on confirmed handoff or terminal disposition, reconciling interrupted removal at startup. Never expose it in a receipt, snapshot or log.
- **Audit.** Optional `AuditActivity.runOn` uses the resolved Audits choice shape (`agentId`, `model`, optional `effort`, `parameters`, `launchSpec`). Save the skill alongside it. Session records retain historical choices.
- **Command journal.** Add `run-audit-again` (optional `message` and `choice`) and `stop-waiting` (no inputs). Include the optional declared `actor` in the instruction digest. Record caller `origin` from the route, leaving `source` unchanged. Dispatch checkpoints include `seriesId`, `launchTry` and current `attempt_id`. Bind a release to its target receipt, record `releasedBy` on that receipt, and return `released` IDs on the releasing receipt. Keep the restart review pending in the PRD record until explicit continuation. Preserve the original refusal's `held_by` on replay.
- **Retention.** Attempts, picks and receipts follow execution history and ordinary Reset rules. Derive snapshot and status fields. Keep the five-second journal read deadline and surface a failed read. Retry history for one launch needs at most three runs.

**Older runs.** Treat an interrupted legacy launch as try 1. Match its operation and attempt, never a timestamp alone. For a checkpoint with no run, count one try when the runner guarantees a durable record before spawning. If spawn cannot be excluded, settle the dead launch as unconfirmed and require the ordinary safety checks. For the original Claude timeout, a missing start identity proves no prompt only where that launch required identity before input. Check the pid and any saved provider history first. For a legacy write with ambiguous evidence, preserve the safety stop and release the journal. Reconstruct missing inputs from the original request and session facts only where the prompt digest and target agree. Otherwise end the dead attempt, settle its instruction and show why safe continuation cannot be established. Never infer no handoff solely from absent schema-36 fields.

## Changes to Earlier Designs

Each pointer is added under the named heading when this change is built.

- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §Starting a phase's session and §Interruptions, sleep and resume (a launch that ended before it began is launched again, up to three in all, before any stop; a restarted Kiln records every session with no live process as ended before serving a page).
- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §HTTP API and §Snapshot (the two routes; `heldInstruction`; the stopped audit's facts).
- Replaces in part: `docs/changes/kiln-completion-audits/kiln-completion-audits-technical-design.md`, §Provider Sessions and Development Delivery and §Recovery and Upgrade (an audit launch that ended before it began is launched again; a person can have Kiln start a new session of a stopped audit, in the same loop).
- Replaces in part: `docs/changes/kiln-after-delivery/kiln-after-delivery-technical-design.md`, §After-Delivery Activities (a merge or push launch that ended before it began is launched again; one that began is still never replaced).
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §Command grammar, §Operations, dispatch and crash reconciliation and §Durable Data and Evolution (two commands; a launch's instruction settles once its process is gone, `dispatch_unconfirmed` included; `exit` is never refused for another instruction; `origin` and `held_by`).
- Replaces in part: `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-technical-design.md`, §Resolving a Choice, §When an Activity Starts and §An activity that hasn't started goes on in a new session (the audit's pick takes precedence and Resume reopens an available audit conversation even before a first response).
- Replaces in part: `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md`, §Forecast, dispatch and recovery (quiet tries keep the selected position and a run-again pick binds only that audit).
- Replaces in part: `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-technical-design.md`, §A run's own Exit Kiln (a held instruction cannot block an exit or cancellation).
- Replaces in part: `docs/changes/kiln-run-restart/kiln-run-restart-technical-design.md`, §A Stopped Phase's Facts and §Command line (`launchFailure` carries `launches` and is published for every step; carry-on and start-again receipts settle by §Settling).
- Replaces in part: `docs/changes/kiln-needs-you-handoff/kiln-needs-you-handoff-technical-design.md`, §Needs you Layout (a stopped audit's page: the main card, the closed terminal section, outline side buttons).
- Replaces in part: `docs/changes/kiln-live-session-control/kiln-live-session-control-technical-design.md`, §Uncertainty recovery (an unknown result that isn't a live message can be released by `stop-waiting`; delivery review is unchanged).

## Integration Points

- Claude Code, Codex, Cursor CLI and Antigravity CLI: launch and reopen as today. Each runner ends its own child and records the end on every path.
- The operating system's process table, read as today for pid and start identity, now also every 5 seconds per working session.
- Git in each repository's worktree, read only, for a stopped audit's work.
- `docs/kiln-command-line-and-bot-control.md` gains the two commands, `held_instruction`, `held_by`, `--actor` and `dispatch_unconfirmed`.

## Delivery

- **Verification.** Use disposable Git repositories and real local processes for death before and after submission, an identity timeout, a missed exit, a crash between tries and a failed reopen under one receipt. Reopen a schema-35 incident fixture twice. Check stale, duplicate and concurrent browser and bot commands, Exit with a held receipt, interrupted release, an active sibling lane and a report committed just before the press. Compare the open page, home and status. Exercise both audits and the unchanged test-fix page.
- **Expected build spend:** about $10 of agent usage, for short disposable sessions on each of the four agents proving that a launch Kiln ends before its prompt leaves nothing that stops the next launch in the same folder (AC-RETRY-01, AC-RETRY-04), and on Claude Code and Codex that a run-again session receives the note, the last message and the work and writes a report Kiln accepts without adding a completion phase twice (AC-AGAIN-01). Run the scripted proof under `scripts/proof-run/` after `npm run build`. Extend the fake-agent harness for repeatable failure injection.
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
| AC-AGAIN-01 | Running the Audit Again, steps 1 and 3; The prompt; Existing Code (the loop ledger) |
| AC-AGAIN-02 | Running the Audit Again, step 2 and the receipt |
| AC-AGAIN-03 | Command line; Design Decisions (command names) |

## Open Questions

- **AC-HOLD-03 (UI-003).** Does an explicit unknown caller satisfy the card when a command carries no declaration? The command route alone cannot distinguish a person from a bot. The proposed behavior keeps existing callers working. The PRD still asks for that distinction.
