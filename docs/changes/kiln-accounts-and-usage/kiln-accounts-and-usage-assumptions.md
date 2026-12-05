# Kiln Accounts and Usage - Assumptions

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

**Last Updated**: 2026-12-04
**Status**: DRAFT - Pending business validation

**Document Purpose**: This document lists the assumptions we're making to proceed with Kiln Accounts and Usage. We're not waiting for answers—we're proceeding with these assumptions and need stakeholders to validate or correct any that are wrong. Every numbered entry before the Technical Assumptions section is a business assumption.

**Technical details** are documented in the [technical design](kiln-accounts-and-usage-technical-design.md).

---

## Model Defaults Assumptions

### VIEW-005. When a change for this PRD only makes what the page shows the same as your defaults, does the PRD go back to following them? — ⏳ PENDING (Added 2026-12-04 — new question; 70% confidence)

**Assumption**: Yes: **any change** saved **for this PRD only** that leaves **what the page shows** of its own settings **the same as your defaults** returns the PRD to **following your defaults**, as Use my defaults here would, and **later changes to your defaults reach it**. The page stays on This PRD only, says the PRD follows your defaults, and no longer offers Use my defaults here. A command that saves for one PRD does the same.

**Only what the page shows counts**: how models are picked; under **Model for each kind of work**, every position in every row (fallbacks included, **even under Never**, where the page still shows them and lets you change them) and **Use the fallback**, plus each installed agent's **threshold only while Use the fallback is When an account reaches its threshold**; under **One model for everything**, the one model alone.

So **a setting picked for this PRD alone that the page hides is lost** when the PRD returns to your defaults: a one model while Model for each kind of work is selected, a threshold while Use the fallback is Never or Always, or the rows, Use the fallback and the thresholds while One model for everything is selected; and always the threshold of an agent that isn't installed. A change saved for **every PRD** never does this (VIEW-002).

**If they choose otherwise**:
- **No return at all**: after a change for this PRD only, Kiln **would not check** whether its settings now match your defaults. The PRD **keeps its own settings** until you press Use my defaults here, so later changes to your defaults don't reach it. **Model defaults never says it follows your defaults again**, and keeps opening on This PRD only for it.
- **A return only when hidden settings match too**: Kiln compares every setting, shown or not, as its check after choosing how models are picked does today. A threshold or one model picked for this PRD alone keeps its own settings, so the page can say it **has its own settings while every value it shows matches your defaults**. The way back is still Use my defaults here.

**Example**: Customer returns has its own settings only because, for a busy week, you set **Use the fallback** to **Always use configured fallbacks** for it. You then set it back to what your defaults use. The panel says **"✓ Saved. This PRD (Customer returns) follows your defaults again"**, not "Saved for this PRD only". When you later change the Standard row for every PRD, Customer returns gets it.

A hidden setting: your defaults say **Never**, and Customer returns alone hands over when an account reaches its threshold, with **Cursor CLI at 80%**. You set it back to Never. It **follows your defaults again and the 80% is gone**: choosing the threshold option later shows your defaults' **95%**, there to retype. Nothing launches differently meanwhile, since Never reads no threshold.

**Evidence**: Of settings for one PRD you said "I kind of don't want that to be permanent. I want it to be for this session only" (2026-11-26). You chose saving as you go (2026-12-04) on the understanding that **you undo a change by changing it back**; without this, changing it back would leave the PRD quietly cut off from your later defaults. When a run continues, Kiln already drops a kept model choice that equals its current default (Kiln Phase Model Tiers).

Counting only what the page shows: what you change back is what you can see. Kiln's existing check, made today only after choosing how models are picked, already **skips the one model** while Model for each kind of work is selected. A launch under Never or Always **reads no threshold**, and one model for everything uses no fallback, so a dropped hidden setting changes no launch at the moment it is dropped. **None of your messages speaks to hidden settings.**

**Against it, and why you are asked**: on 2026-11-26 you confirmed that a change for one PRD applies to it **"until Use my defaults here"** (Kiln Model Modes). This adds a second way back, and it can **drop a threshold or one model you set for this PRD and can't see at that moment**. Today's narrower rule, a return only after choosing how models are picked, existed because that choice was instant and the page's Save was not; with every change saved as it is made, nothing would tell you which changes return the PRD.

**Researched**: 2026-12-04; still theirs. Tried: the owner's messages of 2026-11-26, 2026-11-27, 2026-12-03 and 2026-12-04; Kiln Model Modes' PRD, assumptions and technical design (its matching question has no answer); how Kiln saves settings for one PRD, compares them with your defaults and continues a run; which settings Model defaults shows and lets you change under each choice, and which a launch reads; mockups 10 and 12. Not tried: how other products treat a setting changed back to its default.

**Confirm or Correct**:
- [ ] Correct — after any change for this PRD only, the PRD follows your defaults again once what the page shows matches them, and the panel says so
- [ ] Wrong — the PRD keeps its own settings until Use my defaults here
- [ ] Wrong — it follows your defaults again only when hidden settings match too
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟡 MEDIUM

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said, or is easy to change later. The stakeholder review shows them in an optional closing section.

### THRESH-001. Does a fallback threshold belong to the agent, and stay when a different account signs in to it? — ⏳ PENDING (Added 2026-12-04 — new question; 90% confidence)

**Assumption**: Yes: there is **one threshold for each agent** (Claude Code, Codex, Cursor CLI). It **stays until you change it**, including when you sign in to that agent with a different account or the account's plan changes.

**If they choose otherwise**: Kiln would keep a threshold **for each agent and signed-in account**, and would look up which account is signed in to an agent to find its threshold. **A newly signed-in account would start at 95%**, and signing back in would bring the earlier account's threshold back.

**Example**: Cursor CLI is set to 80% while signed in to a small plan. You sign in to Cursor CLI with an account on a larger plan. The threshold is still 80%, and Model defaults shows it beside the new plan's name so the mismatch is visible.

**Evidence**: For the agent: your first words on it were "we need a different fallback threshold for each agent" (2026-12-03), and the prototype you approved keeps one percentage for each agent. You also switch accounts to get past a limit ("I switched Claude accounts", 2026-12-03), and **by account, the new account would quietly start at 95%** just when you needed it to hand over sooner.

Raising the Cursor plan's threshold, you added "but I may not up it all the way": one number you tune for the agent.

For the account: the reason you gave is the plan, which belongs to the account: "On smaller plans, I probably need to have it cut off at more like 80% or something".

**Researched**: 2026-12-04; still theirs. Tried: the owner's brief and approved prototype, the owner's messages of 2026-12-03 and 2026-12-04, Kiln Model Modes and Kiln Cursor CLI and Ordered Fallbacks with their assumptions, how Kiln stores fallback settings and reads account identity. Not tried: the owner's earlier messages, other products.

**Confirm or Correct**:
- [ ] Correct — one threshold for each agent, kept until changed
- [ ] Wrong — one threshold for each signed-in account
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟡 MEDIUM

---

### MODELS-004. Before Start, does a run's page still show the audits' choices, and whether each will be used, now that the Models card has no Audits line? — ⏳ PENDING (Added 2026-12-04 — new question; 70% confidence)

**Assumption**: Yes: before Start, the plan on **Documents found** lists the **Delivery audit** and **Test audit** rows, as it does once the run has started. Each shows the audit's **first choice and fallbacks in order**, and whether each **will be used, is an alternative or will be skipped**, and why, as every other activity's row does before Start.

These rows have **no Change** before Start: the audits' model for this PRD is changed on Model defaults with This PRD only in view (MODELS-003). The Models card and the twelve mockups stay as drawn; none of them draws Documents found's plan.

**Depends on**: MODELS-003

**If they choose otherwise**: Before Start, **no page shows the audits' choices**. The audit rows appear only once the run has started, as today, and when an audit's choice holds Start, **the Start reason alone** says why. The PRD would record that this drops, for the audits, the rule that every activity's choices show on its row before Start.

**Evidence**: The rule you approved for Kiln Home Status and Navigation puts **each activity's choices on its own row before Start**, and the billing mockup you approved there draws an Audits row before Start. That build's own audit treated an Audits row listing no choices before Start as a defect. Kiln Cursor CLI and Ordered Fallbacks has Start show which routes each activity needs, **"including audits and delivery"**.

In the mockup review (2026-12-04) you were told the audits' model **"is still changed from the audit rows in the plan"**, which assumes those rows are there. Nothing you have said addresses where the audits' choices are seen before Start.

**Researched**: 2026-12-04; still theirs. Tried: Kiln Home Status and Navigation's PRD, approved billing mockup and delivery audit; Kiln Cursor CLI and Ordered Fallbacks' PRD; Kiln Phase Model Tiers' planned audit rows; the owner's mockup review of 2026-12-04; this change's twelve mockups.

**Confirm or Correct**:
- [ ] Correct — before Start, the plan shows the two audit rows with their choices and standings, and no Change
- [ ] Wrong — before Start, no page shows the audits' choices; the Start reason explains a hold
- [ ] Wrong — different approach: _______________

**Confidence**: 70% | **Impact**: 🟡 MEDIUM

---

### MODELS-005. When a PRD switches to one model for everything, does a model it already picked for its audits stay? — ⏳ PENDING (Added 2026-12-04 — new question; 75% confidence)

**Assumption**: Yes: switching this PRD to **One model for everything**, or changing **the one model**, leaves alone a choice the PRD already holds **for its audits**. That choice **keeps outranking the one model**, as a phase's own choice does, and the plan shows the audits as **Changed by you**.

To undo it **before Start**: switch to **Model for each kind of work**, choose the **Audits** row's first choice and press Done, then switch back. **After Start**: Use the default on an audit's row.

**If they choose otherwise**: Saving how models are picked or the one model **for this PRD only** would also send the audits back to the defaults when the PRD holds a choice for them. Those commands for one PRD would then **need Kiln running for that PRD**, as the Audits row's command does. Phases would **keep their own choices**, and switching back to Model for each kind of work **would not bring the audits' choice back**.

**Example**: Customer returns has its audits on Codex, picked before this change. You switch it to One model for everything with Claude Code · Opus · high. The phases run on Opus; the audits **still run on Codex**, marked Changed by you.

**Evidence**: It follows what you approved for Kiln Model Modes: one model runs every activity **"that the person hasn't changed"**. Kiln Phase Model Tiers says a changed choice **"keeps its choice whatever its tier or Model defaults later say"**. It is **rare**: before Start, only a record an earlier Kiln wrote (its Audits line), or a choice an older Kiln kept for the whole PRD (before schema 27), holds a choice for the audits, since nothing in this change sets one before Start. A continuation isn't before Start: it starts as a run underway, so Change and Use the default on an audit's row work there, and a reset writes fresh choices. It is **easy to change** later.

**Against it**: You described the mode as **"just use this one model for everything"** (2026-12-04), though that was about the mode, not about choices made for one activity. Under one model the page **hides the Audits row**, so the place to undo the choice is reached only by switching modes. **Nothing you have said addresses a choice for one activity under one model.**

**Researched**: 2026-12-04; still theirs. Tried: Kiln Model Modes' PRD (AC-MODE-02) and Kiln Phase Model Tiers' PRD (AC-PICK-03), both reviewed by you; the owner's messages of 2026-12-04; how Kiln resolves a PRD's own choice for the audits ahead of its settings; what Model defaults shows under each mode. Not tried: other products.

**Confirm or Correct**:
- [ ] Correct — the audits' own choice stays under one model, shown as Changed by you
- [ ] Wrong — switching to one model, or changing it, for this PRD sends the audits back to the defaults
- [ ] Wrong — different approach: _______________

**Confidence**: 75% | **Impact**: 🟢 LOW

---

### NEXT-001. When the next step won't start on the account in use, or nothing comes after it, what does that account's threshold line say? — ⏳ PENDING (Added 2026-12-04 — new question; 85% confidence)

**Assumption**: The line keeps only its first sentence, **"Close to its threshold."** or **"Past its threshold."**, and **leaves off what happens next**. The second sentence, as in "Past it, the next phase starts on Codex", is added only when the next step **would start on this account if this account were below its threshold**. So it is left off when:
- the next step that hasn't started **would start on another account anyway**, for example because that account is its first choice;
- **nothing comes after** the step running now.

**If they choose otherwise**: Either the line **always names the account the next step starts on**, whichever account it would have started on anyway; or, while the last step runs, **the line is hidden altogether**.

**Example**: In Customer returns, the last phase runs on Claude Code at 88% of its weekly limit, and the pull request is set to run on Codex. Claude Code's entry says "Close to its threshold." and stops there. "Past it, the pull request starts on Codex" would suggest Claude Code's threshold causes the switch, when the pull request starts on Codex whatever Claude Code reads, and "stays on Claude Code" would be false.

**Evidence**: The mockups you approved (2026-12-04) draw the second sentence only where the next step would start on the account in use, as in "Close to its threshold. Past it, the next phase starts on Codex." Kiln already works this way today: its account panel drops its advice on what to do next while the last step, the pull request, runs, and keeps the status; and its heads-up before the next phase says nothing when no phase follows. The brief's reason for this change, that "the very next thing you do could be on a different agent", is about seeing where the next step will run. When that step was never going to start on this account, this account's threshold doesn't move it, so naming it on this line would mislead.

**Researched**: 2026-12-04; still theirs. Tried: the owner's brief and messages of 2026-12-03 and 2026-12-04; the approved mockups; how Kiln's account panel and heads-up behave today. Not tried: other products.

**Confirm or Correct**:
- [ ] Correct — the line says what happens next only when the next step would start on this account
- [ ] Wrong — always name the account the next step starts on
- [ ] Wrong — hide the line while the last step runs
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

### NEXT-002. When the next step will start on a fallback because its first choice is past its threshold, does the first choice's entry say so before the step starts? — ⏳ PENDING (Added 2026-12-04 — new question; 80% confidence)

**Assumption**: Yes: with fallbacks used at a threshold, **before Start or while the run is paused between steps**, when Kiln would start the next step on a fallback because its **first choice is past its threshold**, the first choice's entry says so **in the future tense**, naming the step and the agent: **"Past its threshold until Weekly resets in 3d. Phase 4 starts on Codex."**

Once the step starts on the fallback, the line becomes the one a fallback in use already shows: **"… Phase 4 started on Codex."** The card still **leads with the fallback** the step will run on, and that entry's own line is unchanged.

**If they choose otherwise**: Until the step starts, the first choice's entry shows **only its past-threshold marks**, and the plan's row for the step is the only place that says it will start on the fallback. The line appears only once the step has started there.

**Example**: Customer returns is paused after phase 3. Claude Code, phase 4's first choice, is at **96%** of its weekly limit, and its threshold is 95%. The card leads with Codex, tagged Fallback 1. Claude Code's entry, next, says **"Past its threshold until Weekly resets in 3d. Phase 4 starts on Codex."** When phase 4 starts, it says "Phase 4 started on Codex."

**Evidence**: The prototype you approved (2026-12-04) writes **"Past its threshold. Phase 4 starts on Codex."** on the account past its threshold before the step has moved. Mockup 10 C, before Start at 84%, promises "Close to its threshold. Past it, the preflight starts on Codex."; at 96% that promise would **vanish with nothing saying it happened**. The brief asks that the card say what happens next, because "the very next thing you do could be on a different agent".

**Against it**: **No mockup draws this state**, and the plan's row for the step already forecasts it: "Or on Codex … (forecast: Fallback 1)".

**Researched**: 2026-12-04; still theirs. Tried: the owner's brief and approved prototype; the approved mockups 2 and 10 C; the plan's forecast on each step's row; how the card picks its first entry. Not tried: other products.

**Confirm or Correct**:
- [ ] Correct — before the step starts, the first choice's entry says it is past its threshold and where the step starts
- [ ] Wrong — the entry shows only its marks until the step starts; the plan's row says where it starts
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟢 LOW

---

## Technical Assumptions

> Facts the build relies on that research could not reach. Answered by the build team, not business stakeholders; the stakeholder review package leaves this section out.

### READ-001. Does Cursor CLI's usage panel list the two pools, each with a percent used, and one reset day for the billing cycle?

**Assumption**: Yes: on the current plan layout the panel has one row for **Cursor models** and one for **Other models**, each with a **percent used**, and names **one reset day** for the cycle, a month and day with no time, which both pools share.

**Evidence**: Kiln's panel reader already matches a "Cursor Models" and an "Other Models" row with a percent used, and Cursor's plan documentation describes two monthly pools. The panel read during Kiln Cursor CLI and Ordered Fallbacks showed a month and day reset with no time.

**Blocked by**: The one real account read, on 2026-12-03, reported the older layout (Included, Auto and API), whose rows name no pool for a model. A passive panel read tried while this design was drafted, on 2026-12-04, drew nothing in the session it ran from. Cursor's public documentation describes the legacy plans' two monthly pools resetting with the billing cycle, which supports one reset day, and a newer plan family, not legacy, whose panel layout it doesn't show. Every two-pool panel in the repository is a made-up stand-in (`test/stand-ins/cursor-usage-terminal.mjs` and the test fixtures).

**Would settle it**: The passive usage read Kiln already makes, run on a signed-in Cursor account whose panel is on the two-pool layout, and its text compared with the reading's shape in the technical design.

**Confirm or Correct**:
- [ ] Correct as stated
- [ ] Wrong — the fact is: _______________

**Confidence**: 70% | **Impact**: 🟢 LOW

---

## Validated Assumptions

| ID | Assumption | Validated | Notes |
|----|------------|-----------|-------|
| THRESH-002 | Every agent's fallback threshold starts at 95% until the person changes it. Kiln never starts an agent lower because its plan is small. | 2026-12-04 | Per the owner (2026-12-04): "They should all default to 95% unless the user changes it". The 95, 95 and 80 in the mockups are an example. In the PRD as AC-THRESH-01. |
| MODELS-001 | A run's pages show how models are picked as a summary with no switch, a running or paused page included. The choice is changed only on Model defaults. | 2026-12-04 | Corrected by the owner (2026-12-04); the proposal kept both options on a running page. "It'll tell you, in some sort of intuitive, concise summary, what models it's going to use ... Then it gives you a link to go in and change that. That way, you only are changing it from one spot." In the PRD as AC-MODELS-01 and AC-MODELS-02. |
| VIEW-003 | Unsaved changes carry over when the view is switched | Written up 2026-12-04 | No longer a question: changes are saved as they are made, so there are none to carry over. In the PRD as AC-VIEW-03. |
| VIEW-004 | Changes on Model defaults are saved as they are made. The page has no Save or Discard, and Restore Kiln's defaults asks once before it applies. | 2026-12-04 | The owner proposed it ("Do we even need a Save button at this point? ... as soon as you make a change, they're basically immediately saved?"), reviewed the mockups drawn that way and approved them: "I think it looks good now, so we can lock in the changes to the mockups" (2026-12-04). In the PRD as AC-VIEW-02 to AC-VIEW-04 and AC-VIEW-08. |
| NAME-001 | "Recommended model for each phase" is named "Model for each kind of work" everywhere Kiln names the choice: Model defaults, a PRD's page and its settings (the Models card), what the commands print, their help and the guide. | Answered 2026-12-04 | The owner questioned the old name on 2026-12-03 ("Is it even the right thing to say 'recommended model for each phase'?") and said the wording on a PRD's page "has to be rethought". Shown the new name and that it reached a PRD's settings and the Models card, he replied "Okay, that looks good" (2026-12-04), then used it himself twice that day: "It should default to using the model for each kind of work". In the PRD as AC-NAME-01. |
| NAME-001 (option) | Whether the `kiln model-defaults mode` command gets an option named for "Model for each kind of work" | Moved to design 2026-12-04 | Technical design §Design Decisions, "The mode's command option". A build choice the owner never spoke to. The PRD requires only that scripts and bots using `--recommended`, and the value Kiln stores and prints, keep working (AC-NAME-01). Choice: add a matching option and keep `--recommended` as a second spelling of it, as `--on` and `--off` are of `--at-threshold` and `--never`. Alternative: keep only `--recommended`. |
| MODELS-002 | The Models card on a run's pages is Using, Fallbacks, the own-settings line and Change in Model defaults; the Audits line and Use my defaults here come off it | Answered 2026-12-04 | In the mockup review (2026-12-04) the owner was told both came off the card, that the audits' model is still changed from the audit rows in the plan, and that Use my defaults here stays on Model defaults. He raised no objection and locked in the mockups drawn that way: "I think it looks good now, so we can lock in the changes to the mockups". Before Start, where the plan's audit rows offer no Change: MODELS-003. In the PRD as AC-MODELS-01 and AC-MODELS-03. |
| VIEW-002 | With Every PRD on this computer in view, a change and Restore Kiln's defaults reach the defaults only; a PRD with its own settings keeps them | Answered 2026-12-04 | In the mockup review (2026-12-04) the owner was told a save for every PRD does nothing to a PRD with its own settings. He raised no objection and locked in the mockups ("I think it looks good now, so we can lock in the changes to the mockups"), whose panel 10 I and Restore confirmation 10 J say it. In the PRD as AC-VIEW-02 and AC-VIEW-04. |
| ROLE-001 | An account's tag is its place for the activity in use now (running, waiting or needing the person), or the next to start; an account only a later activity can use is tagged Used later, and one no remaining activity can use is Not used by this run | Written up 2026-12-04 | The team's call, one sensible answer. Which tag an account carries is a designer's call the owner delegated ("think about it how a senior designer would", 2026-12-03; "Use your own UI/UX thinking head", 2026-12-04). The ordering he approved, "the one in use first, then the fallbacks in order, then accounts the run doesn't use", already implies one activity; a tag listing every place the account holds would clutter the narrow column and repeat the plan and Model defaults. In the PRD as AC-ACCT-02. |
| ROLE-002 | The first entry is the account the activity runs on: In use now, or, when no activity is in use, the one the next activity will run on (the account it started on before the run paused, else the one Kiln would start it on), keeping its own tag; the AC-NEXT-02 line goes on that entry. Under Always use configured fallbacks that is Fallback 1, or Fallback 2 when Fallback 1 can't be used, with the first choice next | Written up 2026-12-04 | The team's call, one sensible answer. Which entry leads, like the tags (ROLE-001), is a designer's call the owner delegated ("think about it how a senior designer would", 2026-12-03; "Use your own UI/UX thinking head", 2026-12-04). He asked for "the one in use first ... the actively running one is obviously the most important", and the approved Models card under Always says "Every phase runs on its fallback for now" (mockup 10 E). Leading with a first choice that won't run would point its close line at the wrong account, miss a Fallback 1 at 80% or above, and reorder the card at Start. In the PRD as AC-ACCT-02 and AC-NEXT-02. |
| VIEW-001 | Model defaults opens on This PRD only when the PRD has its own settings, and on Every PRD on this computer otherwise | Written up 2026-12-04 | The team's call, one sensible answer. It is how the page opens today (Kiln Model Modes, built), which the owner approved with "Every PRD on this computer (default)" and "Everything else sounds good" (2026-11-26). The approved mockups draw it: 5 to 9 and 11 open on Every PRD for a PRD that follows the defaults, 12 on This PRD only for one with its own settings. Opening on Every PRD for a PRD with its own settings would show settings the run is not using. In the PRD as AC-VIEW-06. |
| SCOPE-001 | The home screen shows no accounts and no usage; the Accounts card is on a run's pages and Model defaults only | Answered 2026-12-04 | The scope already says it: the owner's test in the brief was that the result match the prototype, naming the usage UI and the Model defaults page, and the approved prototype and mockups draw accounts only on a run's pages and Model defaults. In the PRD's Out of Scope. |
| MODELS-003 | Before Start, the audits' model for one PRD is changed on Model defaults with This PRD only in view; Documents found keeps no control for it | Answered 2026-12-04 | Follows from MODELS-001 (the choice is changed "from one spot", Model defaults) and MODELS-002 (the Models card loses its Audits line; mockups locked), with Model defaults' Audits row under Other work saved for This PRD only (AC-DEFAULTS-02, AC-VIEW-02). In the PRD as AC-MODELS-03. |
