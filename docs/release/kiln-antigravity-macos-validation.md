# Kiln Antigravity CLI prerequisites and macOS validation

Antigravity CLI uses the same Kiln package and `kiln run <PRD-path>` command as Claude Code, Codex and Cursor CLI. Choose it on Documents found, on the Model defaults page or with `kiln model-defaults`, for the whole PRD or for single rows, activities and fallback positions. An Antigravity choice is a model family and an effort, such as Gemini Neon · high. Kiln runs that model and no other: it never offers the Orchestrator models, which choose between models themselves, and never switches a session to another model.

Tested on **macOS arm64 (Darwin 25.6), Antigravity CLI `1.5.32`**, signed in to a personal Google account on **Google AI Ultra with AI credits off**, in December 2026 (UTC).

## Prerequisites

- **Antigravity CLI 1.5.32 or later, signed in** with `agy login` to a personal Google account, free or on a Google AI plan. An API key or a Google Cloud project is billed separately: Kiln asks before work on one and never uses it as a fallback you haven't allowed. A Workspace account, or one Kiln can't identify, isn't used, and the Accounts card says why and what works.
- **`agy` opened once in a terminal** to finish its first-run screens. They are your own setup choices, so Kiln leaves them alone.
- **The Enso Method skills** in a folder Antigravity reads: `.agents/skills` in the workspace, `~/.agents/skills` or `~/.gemini/config/skills`. Kiln checks that each required skill resolves before Start.

## Controls Antigravity CLI supports

The same controls as Claude Code, in the same places, from the browser, the `kiln` commands and the control API:

| Control | Behavior with Antigravity CLI |
| --- | --- |
| Message Antigravity | Sends literal text to the running activity as the next prompt. One message is in Antigravity at a time: a later one waits in Kiln, reading Submitting, and is written the moment the one before reads Received. Before writing a message Kiln reads the account, which took about 6 seconds with `agy` 1.5.32, so a message sent in the last seconds of a turn can read Not sent, its text kept. |
| Pause now, and its cancellation | Lets the command the agent is waiting on finish, cancels the turn, stops what the turn left running in the background and names it on the paused page. Cancel before the release lets the same attempt carry on. |
| Pause after the activity, and its cancellation | Unchanged: the engine's own activity boundary, whichever agent runs. |
| Take over in a terminal | The paused page gives two lines, `cd <worktree>` and `agy --conversation <id> --model <model with effort>`, the model such as `gemini-4-neon-high`, which opens the same conversation in Antigravity's full-screen terminal. While that terminal is open Kiln says "Exit Antigravity CLI, then press Resume." |
| Hand back and Resume | Resume continues the same conversation on the saved model, with an optional note, which also answers a question the agent asked. |

## What has been proven

Each claim is labelled by its evidence: **observed live** with packaged Kiln and the real `agy` on the account above, **unit-tested** where only a function's own tests cover it, **simulated** through a real Kiln entry point with a stand-in that replays recorded ACP sessions of `agy` 1.5.32, or **not tested**.

### Models

| Model | Evidence |
| --- | --- |
| Gemini Neon · high | **Observed live**: every activity of the packaged run below. |
| Gemini Neon at other efforts; Gemini Carbon, Hydrogen and Helium | **Not tested** through Kiln. The design's own trials ran `agy acp` sessions directly on Carbon, Hydrogen and Neon. Helium appeared in this Ultra account's `agy models` list. Every family and effort the list gives is offered like Neon's. |
| Claude Opus and Sonnet in Antigravity CLI | **Not tested**. They draw on the Claude and GPT pair of limits, which the account reported but no run used. This account's `agy models` listed no GPT model. |
| Orchestrator (Neon) and Orchestrator (Carbon) | **Unit-tested**: refused with its reason in any form ([editor tests](../../src/models/model-defaults-edit.test.ts), [model tests](../../src/agents/antigravity-models.test.ts)). |

### Limits and fallbacks

| Case | Evidence |
| --- | --- |
| The four limits on the Accounts card (5-hour and weekly for Gemini, 5-hour and weekly for Claude and GPT) and the family-to-limit match | **Observed live** in `kiln account` and `kiln model-defaults` on the account above. A fault in this match was found by the run and fixed (below). |
| A phase whose first choice is at its threshold starts on Antigravity | **Observed live**, reading **simulated**: Phase 1's first choice, a Codex stand-in reading 97% against a 95% threshold, sent it to Fallback 1, Antigravity CLI · Gemini Neon · high. The stand-in received no turn. |
| A phase whose Antigravity first choice is at its threshold starts on another agent | **Observed live**, reading **simulated**: with every row on Antigravity CLI · Gemini Neon · high first and Claude Code · Sonnet · high as Fallback 1, and a real `agy usage` reading changed to show the weekly Gemini limit at 97%, the preflight and phase 1 started on Claude Code, Fallback 1, naming Weekly · Gemini at 97% against the 95% threshold. Phase 1 was still running a minute later, and the run was then stopped (the `away` run). |
| A limit used up during work, the wait and the resume of the same conversation | The message a used-up 5-hour Gemini limit ends a session with, and the usage report after it: **observed live** on 2026-12-27. Kiln's stop, wait and resume: **simulated** ([launch tests](../../src/engine/antigravity-launch.integration.test.ts), [limit tests](../../src/engine/antigravity-limits.test.ts), [session tests](../../src/session/antigravity-session.integration.test.ts)). The report showed 0.58% left while Antigravity refused work, so Kiln goes by the message first, as the design says (LIMIT-001). |
| Antigravity CLI's own threshold, default 95% | **Simulated** ([launch tests](../../src/engine/antigravity-launch.integration.test.ts)). The live runs used the 95% default. |

### Ways of paying

| Account | Evidence |
| --- | --- |
| Personal Google account on a Google AI plan, AI credits off | **Observed live**: Google AI Ultra, used without asking. All the runs below, with the ones abandoned while their faults were fixed, used about 4.4% of the weekly Gemini limit, and Google charged nothing beyond the plan. |
| Personal Google account on Google AI Pro, or on the free tier | **Simulated**: used without asking ([billing tests](../../src/billing/antigravity.test.ts)). The stand-in's recordings and the design's own trials came from a Google AI Pro account. |
| Google AI Plus, or another Google AI plan | **Not tested**. A personal account on any Google AI plan is used without asking, as on Pro and Ultra. |
| A Google AI plan with AI credits on | **Simulated**: the Accounts card shows credits on, off or unknown; a session that uses up a limit goes on with credits, and a normal turn end isn't read as a limit stop ([launch tests](../../src/engine/antigravity-launch.integration.test.ts), [limit tests](../../src/engine/antigravity-limits.test.ts)). The live account had AI credits off, so Google charged nothing beyond the plan. |
| Gemini API key | **Simulated**: the separate-charges card before Start and before the next request of a conversation under way ([billing tests](../../src/billing/antigravity.test.ts), [account tests](../../src/engine/antigravity-account.test.ts)). What this account reports was never measured, apart from `agy models` and `/config` with a made-up key (ACCT-001). |
| Google Cloud project | **Simulated**: the same card, for a Google Cloud sign-in with a Cloud project set whose plan read answers with no license tier. The plan read on a Cloud sign-in is simulated and was never observed live (ACCT-001), so neither is the line it draws: a sign-in whose read shows a license tier (Gemini Enterprise) or fails isn't used ([reading tests](../../src/agents/antigravity.test.ts), [account tests](../../src/engine/antigravity-account.test.ts)). |
| Workspace account, Gemini Enterprise, an account Kiln can't identify, not signed in | **Simulated**: not used, with the reason and what works. Not signed in shows "Not signed in. Run agy login in a terminal, then press Refresh in the Accounts card." |

### Controls on live sessions

**Observed live** in the packaged runs below, on Gemini Neon · high. Run A is the complete build; run B repeated it with the second message sent sooner:

- **Messages.** In run A, a message sent during phase 2's `npm test` was written and read Received 5 seconds later, and a message to the running delivery audit read Received 2 seconds after it was written. Sending each again under the same ID returned the same receipt. Every message waited 5.6 to 6.2 seconds between being accepted and being written, while Kiln read the account.
- **A second message at the first one's Received.** Kiln accepts one instruction at a time, and the first message holds that through its account read, so a second can be sent only once the first is being written. In run B the second was sent then: it was written 470 milliseconds after the first read Received, and both read Received. Live, the second never waited in Kiln, because its own account read outlasted the 2 to 5 seconds `agy` took to receive the first. In run A, a second message sent just after the first's Received was refused as Not sent, its text kept: the agent had asked its question and the phase had ended in the meantime.
- **A question.** In run A the first message asked for a question, the agent asked it with its `ask_question` tool, and the phase stopped at Needs you with the question as its final message. Resume with a note answered it, and the phase finished. In run B the second message, the answer, reached the agent before it asked, and it asked nothing.
- **Pause now, cancelled, and Pause after the activity, cancelled.** In run A, pressed during phase 2's `npm test`: the command finished, no stop was recorded and the attempt carried on.
- **Pause after the activity, taking effect.** **Not observed live**: no run left it in place to the end of an activity. **Simulated**: pressed while a phase ran on the stand-in, the phase finished in its own conversation, Kiln paused and the next phase didn't start ([launch tests](../../src/engine/antigravity-launch.integration.test.ts)). It is the engine's own pause at the activity boundary, the same for every agent.
- **Pause now to release.** In run A, pressed during a `git commit`: the command finished, the turn was cancelled and the conversation released.
- **Takeover.** In run A the paused page's command opened the conversation in Antigravity's full-screen terminal, showing its history and "Gemini Neon · high". While it was open Kiln said "Exit Antigravity CLI, then press Resume." After it exited, Resume with a note continued the same session and conversation on `gemini-4-neon`.
- **Restart.** In run A, Kiln stopped with Ctrl+C during phase 1 and started again resumed phase 1's own session and conversation.

**Simulated only, on the stand-in:** every automated test of a message, Pause now, Cancel pause, takeover and hand-back, with Resume and Check again ([session](../../src/session/antigravity-live.integration.test.ts), [control](../../src/live/antigravity-live-control.integration.test.ts)). In them the gate, the process scan (`ps`), the lock check (`lsof`) and the commands are real; a conversation open in a terminal is another process holding the lock file, or one whose arguments name the conversation; and the stand-in ends a turn `end_turn` when a later prompt arrives and `cancelled` on `session/cancel`, as the design measured. They run on macOS only and skip without python3. A stopped background command named on the paused page was simulated only: no live turn left one running at the release.

**Simulated only:** a message waiting in Kiln behind one that hasn't read Received, and written at its Received; live, the account read before each message left no such wait. **Not tested:** a message written while a question's turn is still open, before its `end_turn`. The question ends its turn as it arrives, so live the window is too short to aim a message at.

### Running work

**Simulated only, on the stand-in:** every engine and session test of work on Antigravity (`src/engine/antigravity-*.integration.test.ts`, `src/session/antigravity-session.integration.test.ts`). The stand-in's shapes come from recordings of `agy` 1.5.32 on a Google AI Pro account (`test/fixtures/antigravity-acp/`), with emails, paths and conversation IDs replaced.

**Never measured, and built on the design's rule alone:** what `session/new` answers when `agy` isn't signed in (measured for `session/resume` only: error -32000); the wording of a refused model, effort or mode, which Kiln shows as the program gives it; and a permission request for an action other than `run_command`.

### Platforms

macOS arm64 only. **Not tested** on Linux or Windows. On Windows, stopping the processes a session leaves running relies on a Windows job, as it does for Codex.

## Packaged run

[`scripts/proof-run/antigravity-packaged-workflow-proof.mjs`](../../scripts/proof-run/antigravity-packaged-workflow-proof.mjs) packs this checkout, installs the archive into an owner-only temporary folder and runs the installed `kiln` on a two-phase fixture with real Git, real `gh` and the real `agy`. A shim in front of `agy` can answer `agy usage` from a file, which is how the `away` run simulates a limit reading; every other `agy` call goes to the real program. A Codex stand-in reads 97% and refuses any launch, so nothing can run on it.

```text
node scripts/proof-run/antigravity-packaged-workflow-proof.mjs seed EnsoDynamics/kiln-temp-antigravity-proof-<run-id>
node scripts/proof-run/antigravity-packaged-workflow-proof.mjs check <owned-folder>     # readiness only, no model turn
node scripts/proof-run/antigravity-packaged-workflow-proof.mjs publish <owned-folder>   # creates the private repository
node scripts/proof-run/antigravity-packaged-workflow-proof.mjs run <owned-folder>
node scripts/proof-run/antigravity-packaged-workflow-proof.mjs away <another-owned-folder>
```

**Observed live** on 2026-12-18 UTC, each run in its own private temporary repository. In runs A and B, from one Start to Complete, every activity ran on Antigravity CLI · Gemini Neon · high:

- the preflight read Ready;
- phase 1 started on Fallback 1, as above;
- both phases were built, closed, committed and pushed;
- the delivery audit and the test audit each passed in their first round;
- Kiln's pull request session opened a pull request, ready for review and mergeable, and `main` was unchanged;
- the fixture's acceptance script and `npm test` passed on the pushed branch.

The `away` run is the fallback away from Antigravity under "Limits and fallbacks".

**Faults the runs found, each fixed with a test before runs A and B:**

- An account reading failed when `agy acp` was still writing into its temporary folder as it closed, which left the folder undeletable.
- Gemini Neon, Carbon and Hydrogen read as in no limit, because `agy usage` names them without the version `agy models` gives.
- Deciding where an activity launched, Kiln read Claude Code's account in place of Antigravity CLI's usage, so it couldn't tell whether Antigravity had room and kept the work on the first choice.
