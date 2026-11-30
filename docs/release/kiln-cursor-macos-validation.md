# Kiln Cursor CLI prerequisites and macOS validation

Cursor CLI uses the same Kiln package and `kiln run <PRD-path>` command as Claude Code and Codex. Choose it on Documents found, on the Model defaults page or with `kiln model-defaults`, for the whole PRD or for single tiers, activities and fallback positions. A Cursor choice is always one named model with its parameters, such as `claude-opus-4-8[thinking=true,context=300k,effort=high]`; Auto and other automatic routes are never offered or launched.

## Prerequisites

- **macOS, with `tmux` on the PATH.** Kiln runs Cursor's native interactive terminal inside a private `tmux` server. On Linux and Windows, Cursor shows as not ready with that reason; Claude Code and Codex are unaffected.
- **Cursor CLI, signed in** with `agent login`. Kiln's Cursor support was tested with CLI `2026.11.22-e9042b2` on a personal Pro subscription with on-demand usage disabled. A different CLI version may work; it has not been tested.
- **A named model the account offers.** Kiln reads the signed-in account's catalog and lists each verified preset as its own choice. On the tested version and account, the two Opus 4.8 Thinking High presets, `context=300k` and `context=1m`, passed launch, allocated-window and same-chat resume checks. Other presets launch exactly as saved, and Cursor's own refusal is shown if the account no longer offers one.
- **The Enso Method skills** in a folder Cursor reads: `~/.cursor/skills`, `~/.agents/skills`, `~/.claude/skills` or `~/.codex/skills`, or the same folders in the workspace. Kiln checks that each required skill resolves to one installation before Start.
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

Each claim is labelled by its evidence: **documented** by the provider, **observed live** on a real account, **simulated** through a real Kiln entry point with controlled provider responses, or **missing**. No test used an account approaching or reaching a usage or spending limit; quota and paid-transition cases use controlled responses only.

### By provider and billing route

| Provider and route | Launch and resume | Billing behavior | Evidence |
| --- | --- | --- | --- |
| Cursor CLI, personal Pro subscription, on-demand disabled | Named-preset launch, same-chat resume, delegated subagent, quota recovery | Subscription information only; no Kiln acknowledgement | **Observed live** on macOS, CLI `2026.11.22-e9042b2`: launch, resume, delegate and every control below. **Simulated**: quota refusal and recovery (`src/engine/cursor-build.integration.test.ts`). |
| Cursor CLI, installed package, multi-phase build | Second-fallback launch, preflight, both phases, a restart that resumed an audit, every control | As above | **Observed live** in [packaged runs](#packaged-run), across several runs. **Missing**: one run from preflight through both audits to the pull request. |
| Cursor CLI, legacy Teams, prepaid team credit, other managed plans | — | — | **Missing**: no managed seat was qualified (BILLING-001). Shown as unavailable with the reason. |
| Cursor CLI, external model billing (Bedrock or a provider key) | — | Needs every charge component identified | **Documented** only. Kiln could not establish both payers, so the route stays unavailable. |
| Claude Code, personal or Max subscription | Unchanged | Subscription information; usage credits follow the account's settings | **Observed live** in earlier releases; **simulated** for subscription switching and the revised warning (`src/engine/billing.integration.test.ts`). |
| Claude Code, API key or cloud provider | Unchanged | Up-front warning and a choice for this run before the first request; accepted for the whole run, with no withdraw control | **Simulated** (`src/engine/billing.integration.test.ts`, `src/live/cursor-live-control.integration.test.ts` for a route introduced mid-run). |
| Codex, personal ChatGPT | Unchanged | Subscription information; credits follow the account's settings | **Observed live** in earlier releases ([Codex validation](kiln-codex-macos-validation.md)); **simulated** for the revised subscription rules. |
| Codex, managed workspaces | — | — | **Missing**: no managed seat was qualified (BILLING-001). API-key-only Codex remains refused. |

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

**Observed live** on 2026-11-30 UTC, macOS arm64, CLI `2026.11.22-e9042b2`, personal Pro with on-demand usage disabled, the Opus 4.8 300K preset, in the private temporary repository the phase 6 authorization covers:

- **Second fallback.** In every run phase 1 launched on Fallback 2, Cursor, after the Codex stand-in's controlled refusal. The stand-in received no model turn, and the session recorded attempted positions 1 and 2.
- **The build.** Preflight, both phases, their closure lines, commits and pushes ran on Cursor with Cursor's own subagents for review. One run's delivery audit was interrupted by stopping Kiln; `kiln run --resume` reopened the same audit conversation, and it recorded a passing result.
- **Message.** A literal message sent while phase 1 ran `npm test` read as received about 30 seconds later. Sending it again under the same ID returned the same receipt.
- **Pause now, cancelled, and Pause after the activity, cancelled.** Pressed during `npm test`: the command finished, no stop was recorded, and the attempt carried on.
- **Pause now to release, takeover and hand-back.** Pressed during phase 2's `npm test`: the command finished, the next tool was refused, and the attempt settled. The paused page's command opened the chat in a terminal, and Kiln reported "Exit Cursor, then press Resume. Another terminal has this conversation open." After it exited, Resume with a note continued the same session and chat on the saved preset, and phase 2 finished and pushed.
- **A real usage limit.** The proof runs used up the account's included allowance for Opus. Cursor refused a resumed turn: "You've hit your usage limit for Opus… Your usage limits will reset when your monthly cycle ends on 12/24/2026." Kiln kept the conversation, scheduled no retry from a billing-cycle date, and stopped for a manual Resume. Nothing was charged.

The runs found six faults, each fixed with a test before the next run: a long launch prompt left unsent in Cursor's editor, and the run left waiting instead of stopping; a delegate's own tools refused, first outright, then before Cursor saved the delegate's file; prompts Cursor saves with whitespace normalized, which stopped a test audit as "a different prompt"; refusal notices Cursor never showed the model, which left a message to an audit waiting; and Cursor preflight reports read as no report.

**Missing**: one packaged run from preflight through both audits to the pull request, and a message received by a running audit, both since the last fixes. Cursor execution is limited to the two qualified Opus presets, and the account's Opus allowance resets on 2026-12-24.

## Regressions

Claude-only, Codex-only, mixed-agent, old-settings and saved-history workflows are covered by the integration suite, which passes with the Cursor changes (`npm run verify`).
