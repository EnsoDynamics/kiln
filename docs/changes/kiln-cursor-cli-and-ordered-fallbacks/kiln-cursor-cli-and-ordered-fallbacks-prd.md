# PRD: Kiln Cursor CLI and Ordered Fallbacks

## Summary

A Kiln user can run an Enso Method build with Cursor CLI, Claude Code, Codex, or a different agent for each activity. Someone with a Cursor subscription can use its model catalog directly in Kiln. Someone with several accounts can choose which one should take the next phase when another approaches its usage limit.

The simplest setup is one model for the whole PRD. For more control, each model tier has a first choice and up to two optional fallbacks. Kiln makes the choice before work starts. A phase that has already started stays with its conversation.

[Approved interactive prototype](mockups/kiln-cursor-cli-prototype.html) · [Product assumptions for review](kiln-cursor-cli-and-ordered-fallbacks-assumptions.md)

## Acceptance Criteria

### Choose a Cursor model wherever Kiln asks for a model

Cursor is the agent that runs the work. For example, choosing a Claude model through Cursor uses the Cursor account and records Cursor CLI as the agent.

- [ ] **AC-MODEL-01 — The picker covers the account’s Cursor models.** In the single-model, tier and individual activity editors, a user can search by model name or exact ID and select any model their CLI and account support. Similar names, provider-qualified IDs, named variants and Auto remain distinguishable. Supported model settings such as effort, context and speed reach Cursor as selected, including a valid configuration available only through Cursor’s parameter options.
- [ ] **AC-MODEL-02 — The saved choice is the choice that starts.** The provider and exact requested model survive save, restart and launch. Selecting Auto authorizes Cursor to choose the underlying model. History identifies the request as Auto and names the underlying model only when Cursor reports it.
- [ ] **AC-MODEL-03 — A change in access has a visible remedy.** Kiln distinguishes a missing CLI, sign-in failure, unreadable or empty catalog, and a saved model the account can no longer use. Refresh reflects the current account. A saved choice remains visible until changed. Kiln explains any launch refusal or selection of a configured fallback.
- [ ] **AC-MODEL-04 — A Cursor-only installation can start a build.** With Cursor ready, its required Enso skills installed, and no previous Kiln settings, setup offers a usable Cursor choice. The proposed starting choice is Cursor Auto in single-model mode when offered. Otherwise the user picks from the account catalog before starting (SETUP-001).

### Save one model or edit a tier’s fallbacks

A tier groups activities that share model settings. Kiln’s build has five rows: Demanding, Standard, Mechanical, Audits, and Preflight and pull request. The last row also covers the existing merge and plan-push activities.

- [ ] **AC-CHOICE-01 — One model can run the whole PRD.** A user can choose Cursor for every PRD on the computer or just the current PRD. In single-model mode a saved per-activity choice still takes precedence, and all fallbacks are inactive. Returning to tier mode restores the saved rows.
- [ ] **AC-CHOICE-02 — Each tier accepts zero, one or two fallbacks.** Only the first choice is required. Each configured position uses a different CLI. The user can add the first fallback, then the second, and change or remove either. Removing Fallback 1 moves the complete Fallback 2 choice up. Removing the last fallback leaves the row primary-only. Cancel and Discard restore the respective row edit and page draft.
  - Replaces in part: AC-DEFAULT-01 and AC-DEFAULT-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (number, order and editing of fallback positions).
- [ ] **AC-CHOICE-03 — Scopes and existing settings keep their meaning.** The browser, Kiln commands and control API can read and save the same provider, models and ordered fallbacks. Both computer and PRD settings retain an explicitly empty row of fallbacks. A rejected save leaves the previous choices intact in both scopes. Upgrading maps an existing fallback to Fallback 1 and leaves Fallback 2 empty. Existing Claude and Codex setups and saved run histories keep their meaning.
- [ ] **AC-CHOICE-04 — An activity override changes only upcoming work.** An explicit choice replaces that activity’s first choice. Kiln omits any fallback that uses the same CLI as the override and retains the other fallback’s configured position. Settings edits do not redirect a started activity or rewrite its history.

### Choose the next agent before starting work

The threshold applies to each choice in order. For example, at a 95% threshold, a first choice at 97% and Fallback 1 at 95% are both at the threshold or higher. An available Fallback 2 at 40% can start the activity.

- [ ] **AC-ROUTE-01 — Each policy has a predictable starting choice.** The tier editor offers the three policies below. A new tier setup starts at Never, with an editable whole-number threshold from 1% to 100%, initially 95%. Kiln evaluates each remaining position in its saved order.

  | Policy | Behavior before launch |
  |---|---|
  | Never | Use the first choice. Existing Claude-missing setups with a ready, configured Codex substitute retain their documented startup behavior. |
  | When a choice reaches the configured percentage of a usage limit | Keep the first choice if below the threshold or its usage is unknown. If an applicable limit reaches or exceeds the threshold, or Kiln has a definitive provider quota block, try configured fallbacks in order. Skip a fallback that fails readiness, has an unknown applicable reading, or meets or exceeds the threshold. Existing Claude and Codex rules determine which limits apply. |
  | Always use configured fallbacks | Start with Fallback 1 and try Fallback 2 if needed. Check readiness without requiring a percentage. With no configured fallback left after an override, use the first choice. |

  - Replaces in part: AC-WHEN-01 and AC-WHEN-02 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (policy labels and outcomes with optional ordered fallbacks).
  - Replaces in part: AC-FALLBACK-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (evaluate both configured candidates in order).

- [ ] **AC-ROUTE-02 — Exhausting the fallbacks has an explicit outcome.** With zero configured fallbacks, every policy uses the first choice. In threshold mode, if checks skip every fallback before any attempted launch, retain the first choice and show why. In Always mode, exhausting configured candidates stops the launch. If a fallback launch was actually refused and no candidate remains, surface that refusal for recovery.
- [ ] **AC-ROUTE-03 — A second launch cannot duplicate work.** Kiln can move past an attempted fallback only after a definitive provider refusal, before any model or tool work, once that attempt has ended. A lost connection, ambiguous exit, tool permission denial or mid-phase limit leads to recovery with the current agent. Retrying, restarting Kiln, or receiving two Start requests cannot start the same work twice.
  - Replaces in part: AC-PICK-06 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (a definitive pre-work fallback refusal can advance to the next configured choice).
- [ ] **AC-ROUTE-04 — A user can see what Kiln decided.** Before launch, the next activity distinguishes a forecast from the first choice. After launch, the run screen, phase details and terminal inspection identify the actual provider, model, fallback position, and why earlier choices gave way. A restart preserves the recorded decision.
  - Replaces in part: AC-WHEN-03 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` and AC-FALLBACK-03 and AC-FALLBACK-04 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (show the numbered position and earlier choices).

- [ ] **AC-ROUTE-05 — Each possible launch uses the right billing approval.** Before Start, the user can see which agents the plan needs and which are only fallbacks. Existing billing safeguards apply to each agent Kiln might launch. A fallback lacking required approval is unavailable. An unconfigured or inactive backup does not create a setup or approval requirement.

### Read the Cursor allowance that belongs to this account

Cursor can show a plan allowance, breakdowns and on-demand spending together. The user should be able to tell which reading caused Kiln to choose another agent.

- [ ] **AC-USAGE-01 — Cursor can trigger or receive a fallback.** For the observed Pro plan, the threshold uses Cursor’s **Included** percentage. Auto and API breakdowns and on-demand spend do not count as additional limits (USAGE-001). A different plan can contribute a percentage where its applicable allowance is identifiable. A spend-only account shows usage as unknown.
- [ ] **AC-USAGE-02 — Decisions use a fresh reading from the right account.** Kiln can check sign-in, available models and usage without a model turn. Before a threshold decision, it checks the current account and team. A failed or stale read, account change during the read, or unrecognized meter yields unknown. The account view distinguishes unknown from 0% and shows the meter and observation time when known.
- [ ] **AC-USAGE-03 — Reaching a limit during work preserves the conversation.** A confirmed Cursor quota refusal follows the existing automatic-recovery setting. When enabled, a reliable future reset instant for that refusal permits one automatic retry on the saved conversation. A second refusal, missing reset instant, or access failure gives the user a reason and a manual resume path. A billing-cycle date alone cannot schedule a retry.

### Finish and recover real work with Cursor

Someone using Cursor should reach the same reviewable pull request and have the same evidence that the work landed. If Cursor stops, Kiln must take the user back to the right work and conversation.

- [ ] **AC-RUN-01 — Cursor can carry a build through delivery.** Cursor can perform preflight, implementation phases, reviews, both audits and their fixes, pull-request creation, and the existing user-directed merge and push activities. It uses the required installed Enso skills and authorized worktrees. The same workspace, Git and delivery checks govern advancement for Cursor, including for work it delegates.
- [ ] **AC-RUN-02 — Progress and stops reflect the actual session.** Kiln displays Cursor output and only marks work complete with the evidence required for that activity. A blocking question, refused permission, interrupted session or incomplete evidence surfaces the appropriate stop. Interrupted or delegated work must be accounted for before Kiln starts another writer in the worktree.
- [ ] **AC-RUN-03 — A person can pause, resume and hand work back.** The baseline offers pause after the activity, resume on the original Cursor conversation, a copyable native terminal recovery command, and recheck after manual work. Kiln verifies that the signed-in account can access that conversation before resuming. Messaging during a turn and **Pause now** are offered individually only when Kiln can verify message delivery to that turn or a safe pause, respectively (CONTROL-001).
- [ ] **AC-RUN-04 — Published support is backed by an actual run.** Evidence from packaged Kiln shows a real multi-phase Cursor build through both audits and its expected pull request, plus a second-fallback launch and a resumed conversation with the requested model. The evidence distinguishes real provider behavior from staged refusals and covers ordered choices at, below and above the threshold. Installation guidance names the tested Cursor prerequisites, supported controls and platforms actually exercised. Existing Claude-only, Codex-only and mixed-agent workflows still work.

## Scope boundary

This change covers the build and delivery activities available on the base branch. Kiln’s separately planned [Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md) adds its own model selectors. If those stages land before this change ships, apply the same Cursor choice and usage rules to its stage defaults, plan reader, feedback sessions and remembered per-skill choices, and review those additional screen states. Building Requirements Stages itself belongs to that PRD.

If technical design uncovers a supported Cursor model configuration that needs an additional picker interaction, bring that interaction back for review. The requirement to select the supported configuration stands.
