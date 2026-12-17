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

**Last Updated**: 2026-12-16
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with [Kiln Antigravity CLI](kiln-antigravity-cli-prd.md). We're not waiting for answers: we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

---

## What Counts as Done

### PROOF-001. Is support finished once a real build runs on Gemini, with Antigravity's other models offered but not proved?

**Assumption**: Yes: support is done when a packaged copy of Kiln finishes **one real build of at least two phases, all on a Gemini model**, through both audits and its pull request, **moves a phase to Antigravity and another away from it** at a threshold, and sends a message, pauses, takes over and resumes on a live session. The sessions are real. The usage readings that trigger the moves can be simulated, so nobody has to use up an account to prove it.

Antigravity's **Claude models are offered without a run of their own**, and Kiln's validation page for Antigravity CLI lists them as not tested.

**If they choose otherwise**: A higher bar, such as a phase on a Claude model, a build that also runs its requirements stages on Gemini, or a fallback triggered by real usage, would be met before support is claimed. Or Kiln would offer only the models a real run proved, as it does for Cursor CLI. A lower bar would let it ship on shorter trials.

**Basis**: Cursor CLI support had to meet the same bar: a real multi-phase build through both audits to its pull request, a fallback launch and a resumed conversation, with simulated usage readings. Its proof ran on a **small two-phase build** and took several attempts.

Cursor CLI offers only the models its runs qualified and refuses the rest; its checks caught Cursor substituting a setting. Antigravity refused an unknown model in the 2026-12-16 check rather than substituting one, and Kiln names the model at every start (AC-CHOOSE-05). The owner, 2026-12-16: "I guess you should be able to use any other models that it offers as well." No measure of success has been stated for Antigravity.

**Researched**: 2026-12-16; still theirs. Tried: the Cursor CLI PRD, its run evidence and model qualification; the owner's messages; Kiln's git history. Not tried: how much of the plan a real session uses.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — offer only the models a real run proved, as with Cursor CLI
- [ ] Wrong — it is done when: _______________

**Confidence**: 80% | **Impact**: 🔴 HIGH

---

## Pausing an Antigravity Session

### CTRL-003. Leave the person's own Antigravity setup unchanged, even if Pause now then can't stop it between actions?

**Assumption**: Yes: Kiln **adds nothing to the person's own Antigravity setup**, no setting, hook or plugin, and what it needs applies only to the sessions it starts. Pause now has to stop Antigravity between actions, and the one way found so far, a hook, loads only from that setup or an installed plugin (CTRL-002). **If no other way is found, Antigravity has no Pause now.** Its other controls still work: the full set of controls (CTRL-001) gives way, not this rule.

**If they choose otherwise**: Kiln would install a **small plugin in the person's Antigravity setup** that acts only in the sessions Kiln starts, after telling the person what it adds, so Pause now stops between actions as it does for Claude Code.

**Basis**: Kiln changes no agent's own setup today. Claude Code's hook is passed for one session, and Cursor CLI's is kept in Kiln's own folder. Billing Safeguards keeps provider settings under the person's control (AC-BILL-06). Kiln offers no Pause now on Codex.

The owner's words weigh on both sides. On Cursor CLI, 2026-11-28: support it "in as similar a way as possible to how we already support Claude Code and Codex… it should only differ from there if absolutely necessary because something about the Cursor CLI works differently." The same message asks for every control: "We need the Cursor CLI to support every control that we have within Kiln now, the same as it does for Claude Code and Codex." A plugin may be the difference Antigravity makes necessary, or the departure those words warn against.

**Researched**: 2026-12-16. Tried: Google's CLI reference and hooks pages; `agy --help` and its plugin help on 1.5.32; Kiln's Claude Code and Cursor CLI session code; Billing Safeguards; the owner's messages. Not tried: a live session, which CTRL-002 needs.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — install a plugin that acts only in Kiln's sessions, telling the person first
- [ ] Wrong — different approach: _______________

**Confidence**: 60% | **Impact**: 🔴 HIGH

---

## Starting Without Claude Code or Codex

### START-002. On a computer without Claude Code or Codex, start on Antigravity without asking for a model first?

**Assumption**: Yes: where neither Claude Code nor Codex is installed and Antigravity CLI is, and no model choice is saved, Kiln starts with **Antigravity as the one model for everything**, on Gemini Neon at high effort (Hydrogen on plans without Neon), and a run can **start at once**. That includes a computer that also has **Cursor CLI**: Kiln starts on Antigravity instead of waiting for a Cursor model to be picked. Model defaults shows the choice before Start.

**If they choose otherwise**: Kiln would wait for the person to pick a model before the first run, as it does on a computer with only Cursor CLI.

**Basis**: This departs from what the owner said on 2026-11-28 about Cursor CLI, against Kiln letting Cursor choose its own model: "It should always have you select a specific model. And so, if you're on a machine that only has the Cursor CLI, I don't see what difference that makes." Kiln waits for a pick on a computer with only Cursor CLI for that reason.

Other precedents point the other way. A computer with only Codex starts on Codex, ready to run, and the owner asked on 2026-12-16 for Antigravity to be "as similar an experience to Claude Code and Codex support as possible." The choice here is one named model the person sees and can change, not one Antigravity picks for itself. The owner, 2026-11-28, on Kiln stopping for decisions: "If it's stopping left and right to ask you stupid questions, it's not really accomplishing what its whole purpose is to accomplish."

**Researched**: 2026-12-16; still theirs. Tried: the owner's messages; Kiln's setup code; the Codex, Model Modes and Cursor CLI requirements. Nothing further found.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — ask for a model before the first run
- [ ] Wrong — different approach: _______________

**Confidence**: 50% | **Impact**: 🟢 LOW

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said or from the entries above, or is easy to change later. The stakeholder review shows them in an optional closing section.

### START-001. Start a new Antigravity choice on Gemini Neon at high effort?

**Assumption**: Yes: picking Antigravity selects **Gemini Neon at high effort**, Antigravity's own default model, and the person can change it before saving. An account without Gemini Neon starts on **Gemini Hydrogen at high effort**, Google's default on those plans.

**If they choose otherwise**: The picker would open on Gemini Carbon, or with nothing selected, as Cursor CLI's does, so that the person picks a model every time.

**Basis**: Antigravity starts new conversations on Gemini Neon on every plan that has it, and the approved prototype starts there at high effort. Google calls **Gemini Carbon** "our strongest model for long-horizon software engineering", but prices it a third above Neon, so it uses up the plan's limits sooner.

Plans without Neon (Free, Google AI Plus and a standard Pro trial) have no Carbon either, and Google starts them on Hydrogen. Claude Code and Codex start on their first listed model; Cursor CLI starts empty because its list is long.

**Researched**: 2026-12-16; still theirs. Tried: Kiln's model editor; `agy models` on a Pro plan; Google's model, plan and pricing pages; the owner's messages. Not tried: the model list on plans other than Pro.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — start on Gemini Carbon
- [ ] Wrong — start with no model selected
- [ ] Wrong — start on: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

### ROW-001. Keep one choice per agent on a row, so a Gemini choice can't fall back to a Claude model on Antigravity?

**Assumption**: Yes: a row's first choice and fallbacks each use a different agent, as for every agent today, so a row on Antigravity's Gemini models can't fall back to a Claude model on Antigravity when the Gemini limits run out. **On a computer with only Antigravity CLI, there is never a fallback**: when the chosen model's limits are used up, work waits or stops as the person's settings say.

**If they choose otherwise**: A row could hold Antigravity twice, once on each pair of limits, so a Gemini phase at its threshold would start on Claude Opus through the same account. The one-agent-per-row rule would change, and the same question would follow for **every agent with more than one limit**, such as Claude Code's separate weekly limit for one model and Cursor CLI's two pools.

**Basis**: The owner approved the prototype on 2026-12-16, and **its picker disables an agent already on the row**, Antigravity included, marking it "Already First choice" or "Already Fallback 1". Every agent follows this rule today: a row's positions each use a different agent (Cursor CLI AC-CHOICE-02), and a fallback on the same agent, "such as a lighter model on the same account", was left out of Phase Model Tiers.

The owner asked for "as similar an experience to Claude Code and Codex support as possible."

**Researched**: 2026-12-16; still theirs. Tried: the owner's messages; the approved prototype; Kiln's Model defaults code; the Phase Model Tiers and Cursor CLI requirements. Nothing further found.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — let a row use Antigravity on both pairs of limits
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

### BILL-002. Leave Google work accounts out of this version, as Kiln does for its other agents?

**Assumption**: Yes: Antigravity CLI **can't be used with a Google Workspace account**, whether on a Workspace seat, its starter quota or **Workspace Pay-As-You-Go**, **or with Gemini Enterprise**. A Google account Kiln can't tell is personal can't be used either (ACCT-001). Its entry says why and what does work: a personal Google account, free or on a Google AI plan, a Gemini API key or a Google Cloud project.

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

### PERM-001. Can Antigravity finish a phase unattended without always-approve mode?

**Assumption**: Yes: allow rules that apply only to the sessions Kiln starts, with Antigravity's `auto` mode, let it edit files, run the project's own tests and commands, commit and push with nobody there. Kiln therefore never needs always-approve, and Antigravity CLI carries no Always-approve tag.

**Evidence**: On version 1.5.32, its default review refused `git commit` in the sandbox and still reported success. Google documents allow rules for named commands, including ones that run outside the sandbox, and says an action it can't get approved is refused while the run carries on. `agy --help` lists settings that apply to one session and are never saved. No narrower setup has been tried on a commit, a push or a whole phase.

**Blocked by**: It shows only in real sessions that edit, test, commit and push. Each uses the product owner's plan, whose larger allowance is to be in place before the build, and none was run for this draft.

**Would settle it**: In a throwaway repository with a remote, run edits, the project's own tests and commands, a commit and a push under allow rules, then `auto` mode, then always-approve, stopping at the first that completes them all. Do it before the technical design settles how sessions start.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 65% | **Impact**: 🔴 HIGH

### CTRL-002. Can a running Antigravity session take a message and stop between actions?

**Assumption**: Yes: a message reaches Antigravity during its work rather than only after it finishes, and Kiln can hold the next action so that Pause now releases the conversation safely, without writing into the repository or changing the person's Antigravity setup.

**Depends on**: CTRL-003

**Evidence**: Messages look reachable. A documented setting delivers a queued message into the current turn **after the step under way**, and settings passed when a session starts apply to that session only and are never saved.

Holding the next action is less sure. A hook that runs before each action can refuse it, but version 1.5.32 loads hooks only from a file in the repository, the person's own Antigravity config or an installed plugin, with **no way to supply one for a single session**. Kiln writes nothing into the repository that the skills don't, and leaves the person's setup unchanged (CTRL-003). A hook that fails lets the action through, and a third-party test of version 1.1.21 found that always-approve skipped hooks, so this may depend on PERM-001.

**Blocked by**: It shows only in live sessions, for the same reason as PERM-001. No document says whether a plugin can reach one session another way.

**Would settle it**: In a live session started with session-only settings, send a message during a running command and record whether it arrives after that step. Then check whether any hook source Kiln may use, with nothing written into the repository or the person's setup, holds the next action. If none does, the technical design must look for another way for Pause now to stop between actions before it settles how sessions start; only if it finds none does CTRL-003 decide what gives way.

**Researched**: 2026-12-16. Tried: Google's CLI reference and hooks pages; `agy --help` on 1.5.32; Kiln's live-control code.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 50% | **Impact**: 🔴 HIGH

### ACCT-001. Can Kiln tell how an Antigravity account pays, and who is signed in on which plan, without touching its sign-in credentials?

**Assumption**: For how it pays and who is signed in, yes: what Antigravity reports and logs names the account and how it signed in, enough to tell a **personal Google account** from a **Gemini API key**, a **Google Cloud project** and anything else (AC-BILL-01). A personal account's usage reports at least one **metered** limit (weekly only on free and Plus, 5-hour and weekly on Pro and Ultra); a Google Workspace seat's or Pay-As-You-Go's reports only informational groups. The least sure case is a Workspace account on Google's **starter quota**, which may look like a free personal account, so how the account signed in would have to tell those apart. An account Kiln can't tell is personal can't be used, so a personal plan misread would not run at all. For the plan's name, not yet: the entry shows it as unknown until a source is found.

**Evidence**: On a personal Google AI Pro account, version 1.5.32's log records the email and `authMethod=consumer`, `/usage` reports its four metered limits, and `/usage`, `/credits` and `/config` report no plan or account. The program itself holds plan and tier names, has a "Signed in as %s (%s)" message, and has a log line carrying a user tier that the personal account's log doesn't show. Google's CLI changelog and its bundled plans guide say a shared-pool Google Workspace plan's usage summary has only informational groups, with no metered limits. The guide uses the name "Antigravity Starter Quota" for free and Plus personal accounts and for Workspace accounts without a seat, and doesn't say how the Workspace one is reported.

**Blocked by**: Only a personal Pro account was available; no API key, Cloud project or Google Workspace account, starter quota included, was signed in. No documented command outputs the plan, and searching Antigravity's stored state for it could touch the sign-in credentials AC-RUN-04 keeps Kiln away from.

**Would settle it**: On a free or Plus personal account as well as a paid plan and, where one can be had, an API key, a Cloud project and a Google Workspace seat and starter quota, record what Antigravity's commands, their JSON output and its log say about the account, how it signed in and the plan, without running a session. Do it before the technical design settles how the entry is read.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 80% | **Impact**: 🔴 HIGH

### RUN-001. Can Kiln tell from a session's output that Antigravity refused an action, apart from a command that ran and failed?

**Assumption**: Yes: what an Antigravity session prints or logs marks an action its review or sandbox refused differently from a command that ran and failed, and names the action. So Kiln can stop a preflight that reports ready after a refusal, and name what was refused (AC-RUN-03).

**Evidence**: In the 2026-12-16 trial on version 1.5.32, the sandbox refused `git commit` and the run still reported success. The trial recorded the refusal, not what in the output marked it or how a failed command would have looked. Google documents that an action it can't get approved is refused while the run carries on.

**Blocked by**: It shows only in real sessions that meet both a refusal and a failing command, and each uses the product owner's plan. None was run for this draft beyond the trial.

**Would settle it**: In the same throwaway-repository run as PERM-001, under Antigravity's default review, record what a refused action and a command that runs and fails, such as a failing test, each leave in the session's output and log. Do it before the technical design settles how sessions are read.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 60% | **Impact**: 🟡 MEDIUM

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| BILL-001 | A Google AI plan and its AI credits are used without asking; Kiln asks first only where it runs on API tokens with no subscription behind them: a Gemini API key or a Google Cloud project | Answered 2026-12-16 | The owner, 2026-11-29: "You're not ever really giving budget approval to begin with. It's just assumed for whatever subscription you're running. The only time that there is any budget approval is if you are not running on a subscription and if it is using API tokens." Validated for every agent as USAGE-001 of Kiln Cursor CLI and Ordered Fallbacks. PRD AC-BILL-01 to AC-BILL-03 |
| CTRL-001 | Every live control works on Antigravity as on Claude Code | Answered 2026-12-16 | The owner, 2026-11-28, on Cursor CLI: "why wouldn't that be everything? We need the Cursor CLI to support every control that we have within Kiln now, the same as it does for Claude Code and Codex. So it has to have full support of all the existing functionality." And on this work, 2026-12-16: "as similar an experience to Claude Code and Codex support as possible." PRD AC-CTRL-01. CTRL-003 (2026-12-16) asks whether Pause now gives way if it can't work without changing the person's setup |
