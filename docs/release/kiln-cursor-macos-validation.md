# Kiln Cursor CLI prerequisites and macOS validation

Cursor CLI uses the same Kiln package and `kiln run <PRD-path>` command as Claude Code and Codex. Choose it on Documents found, on the Model defaults page or with `kiln model-defaults`, for the whole PRD or for single tiers, activities and fallback positions. A Cursor choice is always one named model with its parameters, such as `claude-opus-4-8[thinking=true,context=300k,effort=high]`; Auto and other automatic routes are never offered or launched.

## Prerequisites

- **macOS, with `tmux` on the PATH.** Kiln runs Cursor's native interactive terminal inside a private `tmux` server. On Linux and Windows, Cursor shows as not ready with that reason; Claude Code and Codex are unaffected.
- **Cursor CLI, signed in** with `agent login`. Kiln's Cursor support was tested with CLI `2026.11.22-e9042b2` on a personal Pro subscription with on-demand usage disabled. A different CLI version may work; it has not been tested.
- **A qualified named model the account offers.** Kiln reads the signed-in account's catalog and lists each verified preset as its own choice. It runs three qualified presets: Opus 4.8 Thinking High with `context=300k` or `context=1m`, and `composer-2.5[fast=false]`. Each passed launch and same-chat resume checks on the tested version and account, with a substituted preset refused before any prompt was sent. Start refuses any other preset by name, and shows Cursor's own refusal if the account no longer offers a saved one.
- **The Enso Method skills** in a folder Cursor reads: `~/.cursor/skills`, `~/.agents/skills`, `~/.claude/skills` or `~/.codex/skills`, or the same folders in the workspace. Kiln checks that each required skill resolves to one installation before Start.
- **File deletion.** Cursor asks a person before its delete tool removes a file, and no Cursor permission setting answers it. Kiln confirms a delete of a file inside an assigned worktree, as Claude Code and Codex delete there unasked, and stops at Needs you for any other. Each Cursor session is also told to delete with `rm` or `git rm`.
- **No hook file of your own is needed.** Kiln supplies its own per-attempt hook plugin. Every control below was run with the CLI denied access to `~/.cursor/hooks.json`.

## Controls Cursor supports

The same controls as Claude Code, in the same states, from the browser, the `kiln` commands and the control API where each exists:

| Control | Behavior with Cursor |
| --- | --- |
| Message Cursor | Sends literal text to the running phase or audit. A command already running finishes first; the turn that started it runs nothing after it. Receipts read sent, received, not sent or uncertain, and survive reconnects and repeats. **One message at a time**: until Cursor has received the last one, a further message is refused and nothing is sent (CONTROL-003, pending a stakeholder answer). |
| Pause now, and its cancellation | Holds progression at once, lets the running command finish, refuses later commands, then releases the conversation. Cancel before release lets the same attempt carry on. |
| Pause after the activity, and its cancellation | Unchanged: the engine's own activity boundary, whichever agent runs. |
| Take over in a terminal | The paused page gives a command that opens the same chat on the saved model and private profile. While Kiln can see a terminal on that conversation it says “Exit Cursor, then press Resume.” A terminal Kiln can't detect can escape that check (CONTROL-002). |
| Hand back, Resume and Verify | Resume continues the same chat on the saved named configuration, with an optional note, on whichever subscription the CLI is signed in to. Verify runs the activity's existing checks and advances only when they pass. |

Cursor chooses the models of its own subagents, as Claude Code and Codex do (CONTROL-002). A quota refusal during work keeps the conversation; with automatic recovery on and a reliable reset time, Kiln retries once on the same chat.

## What has been proven

Each claim is labelled by its evidence: **documented** by the provider, **observed live** on a real account, **simulated** through a real Kiln entry point with controlled provider responses, or **missing**. The threshold and paid-transition tests use controlled readings. An earlier packaged run unexpectedly exhausted its included Opus allowance. Its manual recovery is recorded below.

### By provider and billing route

| Provider and route | Launch and resume | Billing behavior | Evidence |
| --- | --- | --- | --- |
| Cursor CLI, personal Pro subscription, on-demand disabled | Named-preset launch, same-chat resume, delegated subagent, quota recovery | Subscription information only; no Kiln acknowledgement | **Observed live** on macOS, CLI `2026.11.22-e9042b2`: launch, resume, delegate and every control below. **Simulated**: quota refusal and recovery (`src/engine/cursor-build.integration.test.ts`). |
| Cursor CLI, personal Pro subscription, on-demand enabled | The same qualified presets are eligible | On-demand charges follow the account’s spending settings. Kiln asks for no additional acknowledgement. | **Documented** in [Cursor’s legacy plan terms](https://cursor.com/docs/account/pricing/legacy-cursor-plans). The billing parser has fixtures for capped and uncapped spending. **Missing** launch and resume evidence with on-demand enabled, including a paid transition. |
| Cursor CLI, installed package, multi-phase build | Second-fallback launch, preflight, both phases, both audits with a test-fixing batch, the pull request, every control | As above | **Observed live** in one [packaged run](#packaged-run) on Composer 2.5 from preflight to pull request; on Opus 4.8 every phase control, a restart that resumed an audit, and a real usage limit. |
| Cursor CLI, legacy Teams, prepaid team credit, other managed plans | — | — | **Missing**: no managed seat was qualified (BILLING-001). Shown as unavailable with the reason. |
| Cursor CLI, external model billing (Bedrock or a provider key) | — | Needs every charge component identified | **Documented** only. Kiln could not establish both payers, so the route stays unavailable. |
| Claude Code, personal or Max subscription | Unchanged | Subscription information; usage credits follow the account's settings | **Observed live** in earlier releases; **simulated** for subscription switching and the revised warning (`src/engine/billing.integration.test.ts`). |
| Claude Code, API key or cloud provider | Unchanged | Up-front warning and a choice for this run before the first request; accepted for the whole run, with no withdraw control | **Simulated** (`src/engine/billing.integration.test.ts`, `src/live/cursor-live-control.integration.test.ts` for a route introduced mid-run). |
| Codex, personal ChatGPT | Unchanged | Subscription information; credits follow the account's settings | **Observed live** in earlier releases ([Codex validation](kiln-codex-macos-validation.md)); **simulated** for the revised subscription rules. |
| Codex, managed workspaces | — | — | **Missing**: no managed seat was qualified (BILLING-001). API-key-only Codex remains refused. |

### Cursor model selection and launch coverage

| Test-plan case | Evidence |
| --- | --- |
| Model selection and identity | **Observed live** for native named-model discovery, the two Opus contexts, Composer, a rejected substitution and agent-managed delegates. **Simulated** through the browser and commands for a Cursor-only first choice, a mixed-agent tier row, a phase override, and a saved catalog choice becoming unavailable. The controlled hand-back test checks the exact chat and preset on resume. **Missing** a full matrix crossing both save scopes, one-model and all five tier editors, phase and audit overrides, CLI and control API on both installation types with every imported blank, automatic alias and withdrawn choice. [Browser saves](../../src/server/model-defaults-save-browser.integration.test.ts) · [Model commands](../../src/control/model-commands.integration.test.ts) |
| Every launch surface | **Observed live** in the packaged run for Start, preflight, second fallback, phases, audits, test fixing, terminal hand-back, manual resume and the pull request. **Simulated** for a scheduled retry on an exact reset, manual recovery after a quota refusal, and a preparation session running and repairing its project tests. **Missing** live scheduled retry, merge and plan-push launches. The proof stopped at an open pull request. This build has no pre-Start requirements-stage model reader. [Quota recovery](../../src/engine/cursor-build.integration.test.ts) · [Preparation](../../src/engine/preparation-agent-tests.integration.test.ts) |
| Switching subscriptions, hidden readings, restart and resume | **Simulated** by switching the signed-in Cursor user before hand-back and checking the saved chat, exact model arguments and new billing identity. **Observed live** for a Kiln restart that resumed the same audit on the original subscription. **Missing** a Cursor resume test with an optional account reading deliberately hidden, including after a restart on a switched subscription. [Hand-back checks](../../src/live/cursor-live-control.integration.test.ts) |
| Blocking questions and permission prompts | **Missing** a packaged blocking-question exchange. **Observed live** for Cursor’s delete confirmation. **Simulated** for confirming the admitted file inside the worktree and stopping on an outside path, a different file or a symlink leading outside it. [Permission checks](../../src/live/cursor-live-control.integration.test.ts) |
| Worktree isolation | **Observed live** for feature-branch commits, pushes and an unchanged base branch. Composer also wrote session logs into the original checkout. **Missing** proof that every write stays inside the assigned worktree. |
| Blocked commands, outstanding delegates and competing owners | **Observed live** for a command finishing under Pause now, refusal of the next tool, a pause cutting off a delegate, and the detected second terminal blocking Resume. **Simulated** for an unaccounted command over restart, refusal of a delegate’s next tool, delegate settlement and refusal of both Resume and Verify with a competing terminal. **Missing** proof for an independently opened terminal Kiln cannot detect. [Control and ownership checks](../../src/live/cursor-live-control.integration.test.ts) |

### Ordered choices

**Simulated** through the engine's Start and launch paths, with controlled usage readings and refusals and the session the decision names running on stand-ins (`src/engine/usage-fallback.integration.test.ts`):

- A first choice at or above the threshold launches the next eligible position and records its slot and the reading; one below it keeps the first choice. A Cursor pool reading drives the forecast and the dispatch alike.
- Under Threshold, a first choice at 97% with Fallback 1 skipped launches Fallback 2 once across two concurrent Starts, and a restart keeps the recorded skip.
- Under Always, a declined Fallback 1 leaves an approved Fallback 2 to launch, and Start holds when another activity needs the declined route.
- A correlated zero-token quota refusal, or a Codex launch check returning a different model, advances to the next position only once that attempt has settled. A refusal that reports input tokens keeps the attempt for recovery.
- With Claude Code absent, a Claude first choice resolves to its Codex position.

The choice logic alone is checked for threshold equality (97%, 95% and 40% choose Fallback 2 and keep both earlier readings), an inherited Codex first choice in either saved position, empty lists under every policy and Always exhausting its positions (`src/models/ordered-route.test.ts`).

A **real** Fallback 2 launch on Cursor after a **controlled** Fallback 1 refusal was observed in every packaged run below.

### Cursor controls on the real CLI

**Observed live** on 2026-11-30 UTC with the built adapter, the real CLI and the signed-in Pro account, one resumed chat, the user hooks file denied: two literal messages each during a command, Pause now with its cancellation, Pause now to release, a visible second terminal reported as “Exit Cursor, then press Resume”, and Resume on the saved model recalling the first turn. [`scripts/proof-run/cursor-live-control-proof.mjs`](../../scripts/proof-run/cursor-live-control-proof.mjs) repeats it; it stands in for the engine at the gate. The technical design's “Phase 5 control qualification” records the observations.

**Simulated** through the controller, journal, HTTP API and `kiln` commands with a controlled terminal in `src/live/cursor-live-control.integration.test.ts`, the steered and paused audit in `src/engine/audit-workflow.integration.test.ts`, and the browser wording in `src/server/cursor-live-control-browser.integration.test.ts`.

### Packaged run

[`scripts/proof-run/cursor-packaged-workflow-proof.mjs`](../../scripts/proof-run/cursor-packaged-workflow-proof.mjs) packs this checkout, installs the archive into an owner-only temporary folder and runs the installed `kiln` on a two-phase fixture with real Git, real `gh` and the real Cursor CLI, denied the user hooks file. The Standard row is Claude Code, then a Codex stand-in that refuses the requested model before any turn, then Cursor, under "for everything", so phase 1 launches on Fallback 2; every other row is Cursor alone. During the build it sends a message to a phase and an audit, presses Pause now during a command and cancels it, presses Pause after the activity and cancels it, presses Pause now to release a phase, opens the paused page's command in a terminal, and hands back with a note. It requires Complete with both audits, one open ready-for-review pull request and `main` unchanged.

```text
node scripts/proof-run/cursor-packaged-workflow-proof.mjs seed EnsoDynamics/kiln-temp-cursor-proof-<run-id>
node scripts/proof-run/cursor-packaged-workflow-proof.mjs check <owned-folder>     # readiness only, no model turn
node scripts/proof-run/cursor-packaged-workflow-proof.mjs publish <owned-folder>   # creates the private repository
node scripts/proof-run/cursor-packaged-workflow-proof.mjs run <owned-folder>
```

**Observed live** on 2026-11-30 UTC, macOS arm64, CLI `2026.11.22-e9042b2`, personal Pro with on-demand usage disabled, the user hooks file denied, in the private temporary repository the phase 6 authorization covers.

**The complete run, on `composer-2.5[fast=false]`** (`KILN_PROOF_CURSOR_PRESET`), from one Start to Complete:

- **Second fallback.** Phase 1 launched on Fallback 2, Cursor, after the Codex stand-in's controlled refusal. The stand-in received no model turn, and the session recorded attempted positions 1 and 2 and why Fallback 1 was skipped.
- **The build.** Preflight read as Ready. Both phases were built, closed, committed and pushed. The delivery audit passed; the test audit found two test gaps and planned one batch, which a test-fixing session closed; a second delivery audit and test audit passed. Kiln's pull request session opened [pull request #1](https://github.com/EnsoDynamics/kiln-temp-cursor-proof-20261130/pull/1), ready for review and mergeable, with `main` unchanged. The driver's own checks of both functions and `npm test` passed on the pushed head.
- **Messages.** A literal message sent while phase 1 ran `npm test` read as received 41 seconds later, and one sent to the running delivery audit 46 seconds later. Sending each again under the same ID returned the same receipt.
- **Pause now, cancelled, and Pause after the activity, cancelled.** Pressed during phase 1's `npm test`: the command finished, no stop was recorded, and the attempt carried on.
- **Pause now to release, takeover and hand-back.** Pressed during phase 2's `npm test`: the command finished, the next tool was refused, and the attempt settled. The paused page's command opened the chat in a terminal, and Kiln reported "Exit Cursor, then press Resume. Another terminal has this conversation open." After it exited, Resume with a note continued the same session and chat on the saved preset, and phase 2 finished.

**Earlier runs on the Opus 4.8 300K preset** proved every phase control the same way, a Kiln restart that reopened an interrupted delivery audit's own conversation and recorded its pass, and a real usage limit. Those runs used up the account's included Opus allowance, and Cursor refused a resumed turn: "You've hit your usage limit for Opus… Your usage limits will reset when your monthly cycle ends on 12/24/2026." Kiln kept the conversation, scheduled no retry from a billing-cycle date, and stopped for a manual Resume. Nothing was charged.

**Faults the runs found, each fixed with a test before the next run:**

- A long launch prompt left unsent in Cursor's editor, and the run left waiting instead of stopping.
- A delegate's own tools refused: first outright, then before Cursor saved the delegate's file.
- Prompts Cursor saves with whitespace normalized, which stopped a test audit as "a different prompt".
- Refusal notices Cursor never showed the model, which left a message to an audit waiting.
- Cursor preflight reports read as no report.
- A repeated admission request for the same tool call treated as a new operation.
- Cursor's yes/no confirmation for its delete tool, which nothing answered and Kiln did not recognize. Kiln now confirms a delete inside an assigned worktree, stops on any other, and tells every Cursor session to delete with the shell.
- A Pause now that cut off a working delegate, which then never released.
- A single failed account read that put a launch on a billing hold, and a start-up that stalled past 30 seconds.

**Observed and left as they are:** Composer wrote its session logs to the repository's own checkout rather than its worktree, which Kiln refused to start over on the next run. An audit whose launch never reached Cursor's editor offers only a waiver, for any agent.

## Regressions

Claude-only, Codex-only, mixed-agent, old-settings and saved-history workflows are covered by the integration suite, which passes with the Cursor changes (`npm run verify`).
