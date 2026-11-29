# PRD: Kiln Cursor CLI and Ordered Fallbacks

## Summary

A Kiln user can run an Enso Method build with Cursor CLI, Claude Code, Codex, or a different agent for each activity. Someone with a Cursor subscription can use its model catalog directly in Kiln. Someone with several accounts can choose which one should take the next phase when another approaches its usage limit.

The simplest setup is one model for the whole PRD. For more control, each model tier has a first choice and up to two optional fallbacks. Kiln makes the choice before work starts. A phase that has already started stays with its conversation. Cursor runs the specific model the user selected. Before Start, Kiln shows how subscription limits and extra charges work for each Claude Code, Codex and Cursor CLI account the plan can use. The person makes the spending decisions once for this execution. Cursor must support the existing Kiln controls for the same kinds of activity.

[Interactive prototype](mockups/kiln-cursor-cli-prototype.html) · [Pre-run spending review](mockups/kiln-cursor-cli-prototype.html#spending) · [Provider comparison and test plan](kiln-cursor-cli-and-ordered-fallbacks-provider-comparison.md) · [Stakeholder decisions](kiln-cursor-cli-and-ordered-fallbacks-assumptions.md)

## Acceptance Criteria

### Choose a Cursor model wherever Kiln asks for a model

Cursor is the agent that runs the work. A Claude model selected in Cursor records Cursor CLI as the agent. The billing review identifies who charges for that particular model and connection.

- [ ] **AC-MODEL-01 — Choose any supported named model.** The single-model, tier and activity editors search the account’s named models by display name or exact ID, including named variants and supported effort, context and speed settings. Each verified configuration has its own search result. When two results share a model ID, both show their context and other distinguishing settings. The saved choice and review identify the selected configuration. Every new Cursor choice starts empty and requires an explicit model selection. Auto, automatic routers and their aliases are unavailable through the browser, commands and control API.
- [ ] **AC-MODEL-02 — The selected model runs.** Save, launch and resume preserve the exact selected provider and model configuration. Kiln never launches Cursor with its default, an unspecified model, Auto or an equivalent automatic route. An imported or previously saved automatic choice requires replacement before use. A rejected, withdrawn or silently substituted selection cannot start work as a different model. This choice governs sessions Kiln starts or resumes. Cursor chooses models for its own subagents under the same policy as Claude Code and Codex. A separately configured, eligible named fallback remains governed by AC-ROUTE-01.
- **AC-MODEL-03 — retired, split into AC-MODEL-05 and AC-MODEL-06.**
- **AC-MODEL-04 — retired, split into AC-MODEL-07 and AC-MODEL-08.**
- [ ] **AC-MODEL-05 — A change in access has a visible remedy.** Kiln distinguishes a missing CLI, sign-in failure, unreadable or empty catalog, and a saved model the account can no longer use. Refresh reflects the current account. A saved choice remains visible until changed.
- [ ] **AC-MODEL-06 — A launch refusal or a fallback is explained.** Kiln explains any launch refusal or selection of a configured fallback.
- [ ] **AC-MODEL-07 — First use requires a named choice during setup.** A Cursor-only installation can complete setup without Claude Code or Codex. As on a mixed installation, Kiln waits for the user to select a named Cursor model before Cursor can run. It reuses that saved choice on later launches.
  - Replaces in part: AC-MODE-02 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (first use of Cursor requires choosing a named model).
- [ ] **AC-MODEL-08 — A Cursor-only installation can run the build.** A Cursor-only installation can run the build without Claude Code or Codex.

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
  | Never | Use the first choice. |
  | When a choice reaches the configured percentage of a usage limit | Keep the first choice if below the threshold or its usage is unknown, subject to its spending and readiness checks. If an applicable limit reaches or exceeds the threshold, or Kiln has a definitive provider quota block, try configured fallbacks in order. Skip a fallback that fails readiness, has an unknown applicable reading, or meets or exceeds the threshold. Existing Claude and Codex rules determine which limits apply. |
  | Always use configured fallbacks | Start with Fallback 1 and try Fallback 2 if needed. Check readiness without requiring a percentage. With an empty list, apply AC-ROUTE-02. |

  When Claude Code is absent and the activity inherits a Claude tier choice, Never and Threshold use the row’s ready, authorized Codex choice as the first choice for that activity. Show its saved position and the reason. In Threshold mode an unknown Codex reading keeps Codex. A threshold reading or definitive quota block on Codex opens the remaining configured positions in saved order. Claude’s absence alone does not open them.

  - Replaces in part: AC-WHEN-01 and AC-WHEN-02 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (policy labels and outcomes with optional ordered fallbacks).
  - Replaces in part: AC-FALLBACK-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (evaluate configured candidates in order and allow a definitive pre-work quota refusal to open the fallback list).

- [ ] **AC-ROUTE-02 — Exhausting the fallbacks has an explicit outcome.** Every policy uses the first choice when the list starts empty or an override removes every fallback. In threshold mode, if all fallbacks were skipped during checks, keep a first choice that can still launch. If it is blocked, preserve its wait or stop. In Always mode, exhausting configured candidates stops the launch. Once an attempted launch was refused, exhausting the remaining positions surfaces that refusal for recovery.
- [ ] **AC-ROUTE-03 — A second launch cannot duplicate work.** A definitive quota refusal on the first choice can trigger threshold routing. Advance past any attempted choice only after a definitive provider refusal, before any model or tool work, once that attempt has ended. Try only remaining positions allowed by the policy. A lost connection, ambiguous exit, tool permission denial or mid-phase limit leads to recovery with the current agent. Retries, restarts and concurrent Start requests cannot duplicate work.
  - Replaces in part: AC-PICK-06 and AC-PICK-07 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (a definitive pre-work fallback refusal can advance to the next configured choice. An ambiguous exit retains its conversation).
- [ ] **AC-ROUTE-04 — A user can see what Kiln decided.** Before launch, the next activity distinguishes a forecast from the first choice. After launch, the run screen, phase details and terminal inspection identify the actual provider, model, fallback position, and why earlier choices gave way. A restart preserves the recorded decision.
  - Replaces in part: AC-WHEN-03 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` and AC-FALLBACK-03 and AC-FALLBACK-04 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (show the numbered position and earlier choices).

- [ ] **AC-ROUTE-05 — Each planned activity needs a permitted route.** Apply the saved policy and overrides to each activity, including audits and delivery. Before Start, show which routes an activity requires, which are alternatives and which will be skipped. Start can proceed when every planned activity has a ready choice under its policy. For example, in Always mode an approved Fallback 2 can cover an activity when Fallback 1 is declined. Every launch, including a return to the primary, must pass the spending review.
  - Replaces in part: AC-AGENTS-01 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (readiness to start depends on the permitted choices for each activity).

### Review spending once before autonomous work

The threshold chooses an agent. The spending review tells the user who could bill them and lets them prepare the whole execution, including later activities, fallbacks and delegated work.

- [ ] **AC-SPEND-01 — Identify who controls the limit.** For each reachable combination of agent, model and billing route, identify the current payer or workspace, credential context and applicable plan or contract. An external provider can charge for inference while Cursor charges a separate fee. Every charge must be accounted for. Classify each route from evidence for the actual work, including delegates, concurrent use and turns already in progress.

  | What Kiln can establish | What the user sees before work |
  |---|---|
  | The provider enforces included-only use for this workload | Ready without a spending choice. A meter, estimate, balance, alert or account-setting snapshot alone cannot establish this guarantee. |
  | Included subscription access is confirmed. External settings control overflow, and paid use is unconfirmed | A warning and account-specific instructions. An unreadable overflow setting still permits this choice. |
  | A charge or credit draw is known, either from first use or automatically after the allowance | Separate paid permission for the named payer and terms, even if the allowance has room today. |
  | A payer, base entitlement or billing route cannot be identified, or authentication is unsupported | Unavailable. Explain what to correct or which alternative can run. Previously observed paid use cannot become warning-only because a field disappeared. |

  - Replaces in part: AC-AGENT-02 and AC-AGENT-04 in `docs/changes/kiln-public-release-readiness/kiln-public-release-readiness-prd.md` (an unidentified Claude payer or entitlement makes that route unavailable).

- [ ] **AC-SPEND-02 — Choose how this execution may spend.** The account-managed warning starts unchecked: “I understand this run can spend credits or incur charges if my account settings allow it. Kiln cannot stop those charges.” Expandable instructions identify who can change the applicable provider setting, link to it or its instructions, and explain any remaining exposure.

  Paid permission starts unchecked and names each payer, what triggers spending and the applicable limit, including an unreadable or potentially uncapped amount. Offer it up front for a foreseeable transition when those terms can already be disclosed, even if Kiln cannot yet read whether overflow is enabled. The warning alone never authorizes known paid use. Neither choice changes a provider setting, buys credits or submits work.
  - Replaces in part: AC-BILL-02, AC-BILL-03, AC-BILL-04, AC-CODEX-01 and AC-CODEX-02 in `docs/changes/kiln-billing-safeguards/kiln-billing-safeguards-prd.md` (a warning-only subscription path and informational Codex credits become explicit pre-run choices according to the route). Existing Codex authentication restrictions in AC-CODEX-03 still apply.
- [ ] **AC-SPEND-03 — Decide once for each distinct set of spending terms.** Show all reachable routes together, grouped by payer. Two models on one account can need different choices. Share a decision only across matching provider, payer, credential context, route and disclosed exposure in this execution. Store warnings and paid grants independently. A later confirmation of the exact paid transition approved up front uses that grant without another prompt.
  - Replaces in part: AC-AGENTS-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` and AC-BILL-05 in `docs/changes/kiln-billing-safeguards/kiln-billing-safeguards-prd.md` (distinct terms can hold separate grants in one execution, including when it switches between approved routes).
- [ ] **AC-SPEND-04 — Recheck without interrupting eligible work.** Check every model-consuming launch or continuation, including manual and automatic recovery, terminal hand-back and helpers. Reuse matching decisions through retries, restart and ordinary usage changes. Withdrawal stops future use of that decision. A different payer or execution, or wider spending terms, requires matching authority. When no permitted choice can run, preserve any started conversation, show the reason and remedies, and distinguish the last launch’s billing from the current check. Use existing automatic reset recovery when eligible. Account settings may change during an in-flight turn before Kiln can recheck.
  - Replaces in part: AC-RUN-01 to AC-RUN-04 in `docs/changes/kiln-billing-safeguards/kiln-billing-safeguards-prd.md` (which spending decisions allow launch and recovery). Existing context checks and state preservation remain applicable.

### Read the Cursor allowance that belongs to this account

Cursor can show a plan allowance, breakdowns and on-demand spending together. The user should be able to tell which reading caused Kiln to choose another agent.

- [ ] **AC-USAGE-01 — Use the allowance applicable to the named model.** As Kiln does for Claude Code and Codex, compare fresh applicable provider limits with the fallback threshold. Use a verified shared Included meter for a shared pool, and the selected model’s pool when Cursor separates them. If Kiln cannot establish which pool applies, show usage as unknown. Never add breakdowns, convert spend into percentage, or use a usage reading as authorization to pay.
- [ ] **AC-USAGE-02 — Decisions use a fresh reading from the right account.** Kiln can check sign-in, available models and usage without a model turn. Before a threshold decision, it checks the current account and team. A failed or stale read, account change during the read, or unrecognized meter yields unknown. The account view distinguishes unknown from 0% and shows the meter and observation time when known.
- [ ] **AC-USAGE-03 — Reaching a limit during work preserves the conversation.** A confirmed Cursor quota refusal follows the existing automatic-recovery setting. When enabled, a reliable future reset instant for that refusal permits one automatic retry on the saved conversation. A second refusal, missing reset instant, or access failure gives the user a reason and a manual resume path. A billing-cycle date alone cannot schedule a retry.

### Finish and recover real work with Cursor

Someone using Cursor should reach the same reviewable pull request and have the same evidence that the work landed. If Cursor stops, Kiln must take the user back to the right work and conversation.

- [ ] **AC-RUN-01 — Cursor can carry a build through delivery.** Cursor can perform preflight, implementation phases, reviews, both audits and their fixes, pull-request creation, and the existing user-directed merge and push activities. It uses the required installed Enso skills and authorized worktrees. The same workspace, Git and delivery checks govern advancement for Cursor, including for work it delegates.
- [ ] **AC-RUN-02 — Progress and stops reflect the actual session.** Kiln displays Cursor output and only marks work complete with the evidence required for that activity. A blocking question, refused permission, interrupted session or incomplete evidence surfaces the appropriate stop. Interrupted or delegated work must be accounted for before Kiln starts another writer in the worktree.
- [ ] **AC-RUN-03 — Support the existing Kiln controls for Cursor.** On supported versions, the same actions work in the same applicable states as Kiln’s most capable existing integration, across the browser, terminal and bot/control API where those actions exist. This includes pause after the activity, cancelling a pending pause, resume with context or an instruction, terminal takeover, hand-back and verification. Existing restrictions by activity or connection still apply. Any provider-specific limitation must be demonstrated and brought back for a product decision before claiming full support.
- [ ] **AC-RUN-04 — Published support is backed by an actual run.** Evidence from packaged Kiln shows a real multi-phase Cursor build through both audits and its expected pull request, plus a second-fallback launch and a resumed conversation with the requested model. Use controlled usage readings to exercise ordered choices below, at and above the threshold. Label the controlled trigger separately from an observed provider launch. Installation guidance names the tested Cursor prerequisites, supported controls and platforms actually exercised. Existing Claude-only, Codex-only and mixed-agent workflows still work.

- [ ] **AC-RUN-05 — A message reaches the active phase or audit.** Send a literal instruction to the specific running Cursor attempt. Report submitted, confirmed, failed or uncertain delivery truthfully and retain the receipt across reconnects and command retries. A repeat cannot deliver the instruction twice. Giving an instruction grants no additional workspace or spending permission.
- [ ] **AC-RUN-06 — Pause now yields the existing conversation safely.** Honor Pause now and its cancellation on running phases and audits. Hold automatic advancement immediately, finish the current operation, and prevent additional work before releasing the exact conversation. Show pending, blocked and released states. Serialize Kiln controllers and wait for known active work or a detected terminal on this conversation to exit. Tell the person “Exit Cursor, then press Resume.” An explicit Resume can proceed when Kiln finds no active owner, even if an independently opened terminal could escape detection. Resume continues the same conversation, or Verify advances only after the existing checks pass.
- [ ] **AC-RUN-07 — Published support identifies what was proven.** For each supported provider and billing route, the release evidence distinguishes provider documentation, live observations, controlled responses on Kiln’s launch and recovery paths, and missing evidence. The Cursor control evidence includes live steering, safe pause during a command, cancellation, takeover and named-model resume in packaged Kiln. The [test plan](kiln-cursor-cli-and-ordered-fallbacks-provider-comparison.md#test-plan) specifies the cases. Use controlled responses for quota and paid-transition cases. Live-account threshold testing, including approaching a limit or waiting for a natural crossing, is outside the test scope.

## Scope boundary

This change covers the build and delivery activities available on the base branch. Kiln’s separately planned [Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md) adds its own model selectors. If those stages land before this change ships, apply the same model, usage and spending rules to its stage defaults, plan reader, feedback sessions and remembered per-skill choices. Where its plan reader runs before build Start, review and authorize its route before its first model request. Reuse matching decisions within the same execution and review those screen states. Building Requirements Stages itself belongs to that PRD.

Before implementation, the technical design must establish how each supported route is identified, what Kiln can enforce, and which provider instructions make a warning actionable. Demonstrate exact-model launch and continuation and the required Cursor controls on the proposed interface. A demonstrated Cursor control limitation requires a product decision under CONTROL-001. Under BILLING-001, the initial release supports managed billing routes that qualify. A managed seat with unresolved payer or entitlement remains unavailable and other qualified routes can ship. External billing routes may remain unavailable when Kiln cannot establish all their charges. Adding another provider integration is outside this change.

## Cursor CLI authorization

Doug authorized all use of his Cursor CLI account needed to qualify, implement, test, audit and deliver this PRD. The total available to spend is **$20 across the entire PRD**, including named child agents, retries, resumed sessions and the packaged proof. Each successor session inherits this authorization and the remaining balance. Carry the amount already spent into each handoff and keep subsequent work within the balance. The spending review specified for Kiln users still applies to the product.

Doug’s words in the build-preflight conversation (`01a22503-7421-79f2-996a-865705a349d8`):

> To be clear, you have my complete authorization to do anything that you need to with the Cursor CLI account, including spending up to the full $20 that it has.

Use the native Cursor CLI first, as Kiln does with Claude Code and Codex. If it cannot meet a required capability, Doug authorizes testing the Cursor SDK and creating or using a personal key for the same Cursor account. Verify how the SDK usage is billed before running a paid test. CLI and SDK use share the single $20 PRD budget across all sessions.

Doug confirmed in the same conversation:

> Yes, if necessary, go ahead with the Cursor SDK test. The preference would be to use the CLI like Claude Code and Codex, but if we really have to, then go ahead and do what is needed with the Cursor SDK.

## Phase 6 repository authorization

Doug authorizes the phase 6 agent to choose the name and create a private GitHub repository specifically for the packaged Cursor proof. Its name must clearly identify it as temporary. This approval covers seeding the fixture, pushing the proof branch, opening the proof pull request and exercising the delivery steps called for by this PRD in that repository. The phase 6 agent can proceed under this decision.

Doug’s words in the build-preflight conversation (`01a22503-7421-79f2-996a-865705a349d8`):

> I don't really care what disposable repository you use. If you're just creating one for temporary use, and it's clearly named that way, and it is clearly a private repository, then you have authorization to do that as well.
