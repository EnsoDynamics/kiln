# Kiln Antigravity CLI - Assumptions

<!-- ⚠️ EDITING THIS FILE? LOAD THE RIGHT SKILL FIRST ⚠️
     Recording a stakeholder's answer to an assumption below, however it
     arrives (a reply, an email, a decision given in chat):
     `assumptions-document-feedback`.
     Any other edit (a new entry, a rewrite, the header):
     `assumptions-document-writing`, which owns this document's format.
     Most edits here are made by sessions doing something else, which is
     exactly how the format drifts.

     Superseded entry text comes OUT — version control holds it, and each entry
     records its ruling date as the handle. Do not layer history under a live
     entry, do not start a history file, and keep ONE Last Updated line.

     ⚠️ ASSUMPTION IDs ARE PERMANENT - DO NOT RENUMBER ⚠️
     Stakeholders reference these IDs in email feedback.
     Gaps in numbering (e.g., DATA-001, DATA-003) are expected
     when assumptions are validated and moved. NEVER close gaps. -->

**Last Updated**: 2026-12-17
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Antigravity CLI](kiln-antigravity-cli-prd.md). We're not waiting for answers: we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** are documented in the [Technical Design](kiln-antigravity-cli-technical-design.md).

---

## What Counts as Done

### PROOF-001. Is Antigravity support ready to release once one real build of at least two phases finishes on Gemini, with a phase moved to Antigravity and one moved away?

**Assumption**: Yes: support is ready to release when a packaged copy of Kiln finishes **one real build of at least two phases, all on a Gemini model**, through both audits and its pull request, **moves a phase to Antigravity and another away from it** at a threshold, and sends a message, pauses, takes over and resumes on a live session.

**If they choose otherwise**: A higher bar, such as a phase on a Claude model, a build that also runs its requirements stages on Gemini, or a fallback triggered by real usage, would be met before support is released. A lower bar would let it ship on shorter trials.

**Basis**: Cursor CLI support had to meet the same bar: a real multi-phase build through both audits to its pull request, a fallback launch and a resumed conversation. Its proof ran on a **small two-phase build** and took several attempts. How the proof is checked, with real sessions and simulated usage readings, is set in the design's Delivery section. No measure of success has been stated for Antigravity.

**Researched**: 2026-12-16; still theirs. Tried: the Cursor CLI PRD, its run evidence and model qualification; the owner's messages; Kiln's git history. Not tried: how much of the plan a real session uses.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — it is ready when: _______________

**Confidence**: 80% | **Impact**: 🔴 HIGH

---

## Starting Without Claude Code or Codex

### START-002. On a computer without Claude Code or Codex, start on Antigravity without asking for a model first?

**Assumption**: Yes: where neither Claude Code nor Codex is installed and Antigravity CLI is, and no model choice is saved, Kiln starts with **Antigravity as the one model for everything**, on Gemini Neon at high effort (Hydrogen on plans without Neon), and a run can **start at once**. That includes a computer that also has **Cursor CLI**: Kiln starts on Antigravity instead of waiting for a Cursor model to be picked. Model defaults shows the choice before Start.

**Depends on**: START-001

**If they choose otherwise**: Kiln would wait for the person to pick a model before the first run, as it does on a computer with only Cursor CLI.

**Basis**: This departs from what the owner said on 2026-11-28 about Cursor CLI, against Kiln letting Cursor choose its own model (SETUP-001 of Kiln Cursor CLI and Ordered Fallbacks): "It should always have you select a specific model. And so, if you're on a machine that only has the Cursor CLI, I don't see what difference that makes." Kiln waits for a pick on a computer with only Cursor CLI for that reason.

Other precedents point the other way. A computer with only Codex starts on Codex, ready to run, and the owner asked on 2026-12-16 for Antigravity to be "as similar an experience to Claude Code and Codex support as possible." The choice here is one named model the person sees and can change, not one Antigravity picks for itself. The owner, 2026-11-28, on Kiln stopping for decisions: "If it's stopping left and right to ask you stupid questions, it's not really accomplishing what its whole purpose is to accomplish."

**Researched**: 2026-12-16; still theirs. Tried: the owner's messages; Kiln's setup code; the Codex, Model Modes and Cursor CLI requirements. Nothing further found.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — ask for a model before the first run
- [ ] Wrong — different approach: _______________

**Confidence**: 50% | **Impact**: 🟢 LOW

---

## Pausing an Antigravity Session

### CTRL-003. When you press Pause now, may Kiln stop what Antigravity left running in the background, such as a dev server, so that it adds nothing to your Antigravity setup?

**Assumption**: Yes: Kiln **adds nothing to the person's own Antigravity setup**, and Pause now works with **one difference from Claude Code**. The command the agent is waiting on still finishes. But if the agent has left something **running in the background**, such as a dev server or a test run, and moves on to something else, **Pause now stops the background work too**. A file edit the agent announces just as the pause takes effect may still be written. The conversation is kept, and when it resumes the agent sees what was cut off and can run it again.

**If they choose otherwise**: Kiln would install a **small plugin in the person's Antigravity setup** that acts only in the sessions Kiln starts, after telling the person what it adds. Background commands could then finish before the pause, as they do for Claude Code. This alternative is untested: trying it would mean installing a plugin in the owner's own Antigravity setup.

**Basis**: This departs from Kiln Pause Now, which lets the running command finish, "never interrupting a command" (AC-PAUSE-02), and while a process the agent started, such as a dev server, keeps the pause waiting, tells the person "Kiln won't stop it for you" (AC-PAUSE-03).

In live sessions on 1.5.32, the only stop Antigravity offers without a plugin ended every background command, server and subagent at once. A shell command cancelled as it was announced never ran, but a file edit announced at that moment was still written. Waiting for background work instead let the agent start **three or four more commands** after the pause was asked for, and with a server running the pause never came.

Kiln changes no agent's own setup today. The owner, 2026-11-28, on Cursor CLI: support it "in as similar a way as possible to how we already support Claude Code and Codex… it should only differ from there if absolutely necessary because something about the Cursor CLI works differently."

**Researched**: 2026-12-16; still theirs. Tried: live sessions pausing beside a background command, a server and a subagent; changing the session's mode during work, which had no effect; Antigravity's changelog on hooks. Not tried: a plugin's hook.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — install a plugin that acts only in Kiln's sessions, telling the person first
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### START-001. Start a new Antigravity choice on Gemini Neon at high effort?

**Assumption**: Yes: picking Antigravity selects **Gemini Neon at high effort**, Antigravity's own default model, and the person can change it before saving. An account without Gemini Neon starts on **Gemini Hydrogen at high effort**, Google's default on those plans.

**If they choose otherwise**: The picker would open on Gemini Carbon, or with nothing selected, as Cursor CLI's does, so that the person picks a model every time.

**Basis**: Antigravity starts new conversations on Gemini Neon on every plan that has it, and the approved prototype starts there at high effort. The brief proposed starting on "the strongest Gemini model at high effort, as the prototype does." But the prototype uses Neon, while Google calls **Gemini Carbon** "our strongest model for long-horizon software engineering". That is the real case for starting on Carbon. Carbon is priced a third above Neon, so it uses up the plan's limits sooner.

Plans without Neon (Free, Google AI Plus and a standard Pro trial) have no Carbon either, and Google starts them on Hydrogen. Claude Code and Codex start on their first listed model; Cursor CLI starts empty because its list is long.

**Researched**: 2026-12-16; still theirs. Tried: Kiln's model editor; `agy models` on a Pro plan; Google's model, plan and pricing pages; the owner's messages. Not tried: the model list on plans other than Pro.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — start on Gemini Carbon
- [ ] Wrong — start with no model selected
- [ ] Wrong — start on: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

---

### BILL-002. Leave Google work accounts out of this version, as Kiln does for its other agents?

**Assumption**: Yes: Antigravity CLI **can't be used with a Google Workspace account**, whether on a Workspace seat, its starter quota or **Workspace Pay-As-You-Go**, **or with Gemini Enterprise**. A Google account Kiln can't tell is personal can't be used either (ACCT-001). Its entry says why and what does work: a personal Google account, free or on a Google AI plan, a Gemini API key or a Google Cloud project. Because a free personal account with an address outside Gmail can't be told apart from a Workspace account on its starter quota, **a free personal account that doesn't use a Gmail address is turned away** too.

**Depends on**: ACCT-001

**If they choose otherwise**: Kiln would admit a **Workspace seat**. Its Gemini allowance would be used without asking, as a personal plan's is. Its Claude models, and any use past the seat's quota, are **billed per token to the organization**, so Kiln would warn and ask before the first such request, as for any separate charges.

**Basis**: The owner wants Gemini used through a plan already paid for, 2026-12-16: "We're adding in support for Anti Gravity primarily so that you can use the Gemini models where the economics are in favor of you using it through that subscription." The owner's own is a personal Google AI plan.

Kiln refuses managed seats on every agent today: Claude Code runs only on personal Pro and Max plans, Codex only on personal Plus and Pro, and Cursor CLI turns team seats away as not qualified. Nobody on the project has a Google work account to test with. Leaving them out spends nothing, and adding them later changes nothing for personal plans.

**Researched**: 2026-12-16; reframed from letting a work account's organization pay without asking. Tried: the owner's messages; Kiln's billing code; Google's plans and billing guide bundled with `agy`; the Claude Code, Codex and Cursor CLI requirements.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — admit a Workspace seat: its Gemini allowance without asking, its Claude models and overage after the warning for separate charges
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

---

## Technical Assumptions

> Facts the build relies on that research could not reach. Answered by the build team, not business stakeholders; the stakeholder review package leaves this section out.

### ACCT-001. Do accounts other than personal Pro report how they pay the way the design reads them?

**Assumption**: Yes. A **Google AI plan** reports a tier starting `g1-`, and a free account reports the free tier; both report at least one metered limit. A **Gemini API key** reports itself as the way the account signed in. A **Google Cloud project** reports a Cloud sign-in with a project set and no license tier, which tells it apart from **Gemini Enterprise**. A Google Workspace seat reports no metered limit, and a Workspace account on Google's **starter quota** looks like a free account with another email domain.

An account that matches none of these can't be used, so the risk is a usable account being turned away, not one being charged without asking.

**Evidence**: On a personal Google AI Pro account, version 1.5.32 reported its four metered limits, a consumer sign-in with the email, and the plan's name with the tier `g1-pro-tier`. With a made-up API key, it reported an API-key sign-in, no email and no plan, and refused a usage report. None of this read the sign-in credentials or ran a model.

The program itself names only two tiers, `g1-pro-tier` and `free-tier`, so the Ultra and Plus names are inferred. Google's changelog and bundled plans guide say a shared-pool Workspace plan's usage summary has only informational groups.

**Blocked by**: Only a personal Pro account was available. No Ultra, Plus or free account, Cloud project, Gemini Enterprise license or Google Workspace account was signed in.

**Would settle it**: Take the design's account reading on each kind of account. The Ultra plan can be read as soon as it is in place, before the build. The others need an account of that kind.

**Researched**: 2026-12-16. Tried: the commands' output, log and session details on Pro and with a made-up API key; names held in the program; Google's changelog and plans guide.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 75% | **Impact**: 🔴 HIGH

---

### LIMIT-001. Does a session stopped by a used-up limit end its turn, with that limit at 100% in the next usage reading?

**Assumption**: Yes: when a limit of the running model's pair runs out, Antigravity **ends the turn**, as an error or early, and a usage reading taken straight afterwards shows **that limit at 100% with its reset**. Kiln then waits or stops as it does for Claude Code, and the same conversation can be resumed after the reset.

**Evidence**: Version 1.5.32 holds separate messages for an individual and a third-party limit being reached, and its changelog says those errors stop the turn right away, while shorter waits of up to four minutes are retried. The usage report gave each limit's remaining share and reset in every reading. Conversations resumed normally after a cancelled turn.

**Blocked by**: It shows only when a real limit runs out, which would use up the account's 5-hour or weekly allowance.

**Would settle it**: Record the session's output and the next usage reading the first time a real session reaches a limit.

**Researched**: 2026-12-16. Tried: the program's messages; the CLI changelog; live sessions and usage readings on a Pro account.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

---

### PERM-002. Does a saved deny rule block an action over ACP the way a hook's deny does?

**Assumption**: Yes: an action a saved deny rule blocks **ends `failed`** with the text "'<action> <target>' is denied by your permission settings (<rule>)", without asking, so Kiln's test for a `failed` action whose text contains "denied" **records it as a refused action**.

If such a block went unseen, a preflight that reported ready after one would be taken as ready.

**Evidence**: On version 1.5.32, a hook's deny ended the announced action at once with status `failed` and the text "tool call denied by pre-tool hook: <the hook's reason>", in three live turns in `auto` mode. The program holds the strings "'%s %s' is denied by your permission settings (%s)" and "Matches user-configured deny rule." Google's docs say ACP applies saved rules without asking.

**Blocked by**: Saved rules live only in the person's own Antigravity setup: `agy acp` refuses `--settings`, and its app-data folder must sit inside the person's own. Kiln's research doesn't change that setup.

**Would settle it**: A saved deny rule on a build computer whose owner agrees to one, or a recorded session from one.

**Researched**: 2026-12-17. Tried: a hook's deny in live sessions; the program's own strings; Google's docs on ACP permissions.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 75% | **Impact**: 🟡 MEDIUM

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| BILL-001 | A Google AI plan and its AI credits are used without asking; Kiln asks first only where it runs on API tokens with no subscription behind them: a Gemini API key or a Google Cloud project | Answered 2026-12-16 | The owner, 2026-11-29: "You're not ever really giving budget approval to begin with. It's just assumed for whatever subscription you're running. The only time that there is any budget approval is if you are not running on a subscription and if it is using API tokens." Validated for every agent as USAGE-001 of Kiln Cursor CLI and Ordered Fallbacks. PRD AC-BILL-01 to AC-BILL-03 |
| CTRL-001 | Every live control works on Antigravity as on Claude Code | Answered 2026-12-16 | The owner, 2026-11-28, on Cursor CLI: "why wouldn't that be everything? We need the Cursor CLI to support every control that we have within Kiln now, the same as it does for Claude Code and Codex. So it has to have full support of all the existing functionality." And on this work, 2026-12-16: "as similar an experience to Claude Code and Codex support as possible." PRD AC-CTRL-01. Pause now included, with one difference: CTRL-003 |
| CTRL-002 | A running Antigravity session takes a message during its work and can be stopped between actions, with nothing added to the person's setup or the repository | Answered 2026-12-16 | Live sessions on 1.5.32: a second prompt reached the agent after the running command finished, and cancelling as an action finished left the three queued ones unrun, in two trials. Cancelling also ends background work: CTRL-003. Technical Design §Send a message, §Pause now |
| PERM-001 | Antigravity finishes work unattended without always-approve | Answered 2026-12-16 | Live sessions on 1.5.32 in `auto` mode edited, tested, committed and pushed, in a worktree too, with no approval asked. No whole phase was run; AC-PROOF-01 proves that. Technical Design §Running a Session |
| PROOF-001 (models) | Antigravity's Claude models are offered without a run of their own, and the validation page lists them as not tested | Answered 2026-12-16 | The owner, 2026-12-16: "I guess you should be able to use any other models that it offers as well." The approved prototype's picker offers them. PRD AC-CHOOSE-02 and AC-PROOF-03 |
| ROW-001 | A row's first choice and fallbacks each use a different agent, so a row can't use Antigravity on both pairs of limits, and a computer with only Antigravity CLI never has a fallback | Answered 2026-12-16 | The owner approved the prototype on 2026-12-16: "Okay, the mockups look good." Its picker disables an agent already on the row, Antigravity included. Every agent already follows the rule: Cursor CLI AC-CHOICE-02 requires a different CLI in each position, and Phase Model Tiers left out a fallback on the same agent. PRD AC-CHOOSE-01 |
| RUN-001 | Kiln can tell a refused action from a command that ran and failed | Answered 2026-12-16 | Live sessions on 1.5.32: a failed command finishes with its exit code; a refused one arrives as an approval request naming the action, from a subagent too. Technical Design §Refused Actions |
