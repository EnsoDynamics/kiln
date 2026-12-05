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

## Fallback Threshold Assumptions

### THRESH-001. Does a fallback threshold belong to the agent, and stay when a different account signs in to it? — ⏳ PENDING (Added 2026-12-04 — new question; 90% confidence)

**Assumption**: Yes: there is **one threshold for each agent** (Claude Code, Codex, Cursor CLI). It **stays until you change it**, including when you sign in to that agent with a different account or the account's plan changes.

**If they choose otherwise**: Kiln would keep a threshold for each signed-in account. Signing in to a different account would start that account at 95%, and signing back in would bring the earlier account's threshold back.

**Example**: Cursor CLI is set to 80% while signed in to a small plan. You sign in to Cursor CLI with an account on a larger plan. The threshold is still 80%, and Model defaults shows it beside the new plan's name so the mismatch is visible.

**Evidence**: For the agent: your first words on it were "we need a different fallback threshold for each agent" (2026-12-03), and the prototype you approved keeps one percentage for each agent. You also switch accounts to get past a limit ("I switched Claude accounts", 2026-12-03), and **by account, the new account would quietly start at 95%** just when you needed it to hand over sooner.

For the account: the reason you gave is the plan, which belongs to the account: "On smaller plans, I probably need to have it cut off at more like 80% or something".

**Researched**: 2026-12-04; still theirs. Tried: the owner's brief and approved prototype, the owner's messages of 2026-12-03 and 2026-12-04, Kiln Model Modes and Kiln Cursor CLI and Ordered Fallbacks with their assumptions, how Kiln stores fallback settings and reads account identity. Not tried: the owner's earlier messages, other products.

**Confirm or Correct**:
- [ ] Correct — one threshold for each agent, kept until changed
- [ ] Wrong — one threshold for each signed-in account
- [ ] Wrong — different approach: _______________

**Confidence**: 90% | **Impact**: 🟡 MEDIUM

---

## Model Defaults Assumptions

### VIEW-005. When a change for this PRD only makes its own settings the same as your defaults, does the PRD go back to following them? — ⏳ PENDING (Added 2026-12-04 — new question; 80% confidence)

**Assumption**: Yes: **any change** saved **for this PRD only** that leaves its own settings **the same as your defaults** returns the PRD to **following your defaults**, as Use my defaults here would, and **later changes to your defaults reach it**. The page stays on This PRD only, says the PRD follows your defaults, and no longer offers Use my defaults here. A command that saves for one PRD does the same.

While **Model for each kind of work** is selected the one model isn't in use, so it doesn't count: **a one model picked for this PRD alone is lost** when the PRD returns to your defaults. A change saved for **every PRD** never does this (VIEW-002).

**If they choose otherwise**: The PRD keeps its own settings, now a copy of your defaults, until you press Use my defaults here. Later changes to your defaults don't reach it, and Model defaults keeps opening on This PRD only for it.

**Example**: Customer returns has its own settings only because, for a busy week, you set **Use the fallback** to **Always use configured fallbacks** for it. You then set it back to what your defaults use. The panel says **"✓ Saved. This PRD (Customer returns) follows your defaults again"**, not "Saved for this PRD only". When you later change the Standard row for every PRD, Customer returns gets it.

**Evidence**: Of settings for one PRD you said "I kind of don't want that to be permanent. I want it to be for this session only" (2026-11-26). You chose saving as you go (2026-12-04) on the understanding that **you undo a change by changing it back**; without this, changing it back would leave the PRD quietly cut off from your later defaults. When a run continues, Kiln already drops a kept model choice that equals its current default (Kiln Phase Model Tiers).

**Against it, and why you are asked**: on 2026-11-26 you confirmed that a change for one PRD applies to it **"until Use my defaults here"** (Kiln Model Modes). This adds a second way back. Today's narrower rule, a return only after choosing how models are picked, existed because that choice was instant and the page's Save was not; with every change saved as it is made, nothing would tell you which changes return the PRD.

**Researched**: 2026-12-04; still theirs. Tried: the owner's messages of 2026-11-26, 2026-11-27, 2026-12-03 and 2026-12-04; Kiln Model Modes' PRD, assumptions and technical design (its matching question has no answer); how Kiln saves settings for one PRD and continues a run; mockups 10 and 12. Not tried: how other products treat a setting changed back to its default.

**Confirm or Correct**:
- [ ] Correct — after any change for this PRD only, the PRD follows your defaults again, and the panel says so
- [ ] Wrong — the PRD keeps its own settings until Use my defaults here
- [ ] Wrong — different approach: _______________

**Confidence**: 80% | **Impact**: 🟡 MEDIUM

---

## Decided by the Project Team

> Business decisions, not technical ones, that the team made because each follows from what stakeholders have said, or is easy to change later. The stakeholder review shows them in an optional closing section.

### SCOPE-001. Does the home screen stay without account usage, with no line such as "Cursor CLI · Other models 64% used"? — ⏳ PENDING (Added 2026-12-04 — new question; 85% confidence)

**Assumption**: Yes: the home screen shows **no accounts and no usage**. The Accounts card is on **a run's pages and on Model defaults**, so usage is in view as soon as any run is opened.

**If they choose otherwise**: The home screen would list each signed-in account in one line above its list of runs, as in **"Cursor CLI · Other models 64% used, resets Dec 14"**, with its own Refresh, so usage is in view before a run is opened.

**Evidence**: Each time you asked for usage, it was while watching a run or choosing a fallback: "the very next thing you do could be on a different agent", and "I definitely want to know, before I even make that change, how much I have left on it" (2026-12-03). We read "the homepage" in your messages that day as a PRD's page, where the Models card is; correct us if not.

The home screen already says when a run is waiting on a usage limit and when it resets (Kiln Home Status and Navigation). You also asked for accounts a run doesn't use to be "collapsed or something by default, so it doesn't take up as much room" (2026-12-03), and the home screen is kept short on purpose.

**Researched**: 2026-12-04; still theirs. Tried: the owner's brief and approved prototype, the owner's messages of 2026-12-01 to 2026-12-04, Kiln Home Status and Navigation's PRD, Kiln's home screen and routes. Not tried: the owner's messages before 2026-12-01, the Home Status and Navigation assumptions, other products.

**Confirm or Correct**:
- [ ] Correct — a run's pages and Model defaults only; nothing on the home screen
- [ ] Wrong — the home screen lists each account in one line
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟡 MEDIUM

---

### MODELS-003. Before Start, is the audits' model for one PRD changed on Model defaults, with This PRD only in view? — ⏳ PENDING (Added 2026-12-04 — new question; 85% confidence)

**Assumption**: Yes: before Start the plan has **no audit rows**, so the audits' model for one PRD is changed on **Model defaults with This PRD only in view**. That gives the PRD **its own copy of every setting**, so later changes to your defaults don't reach it until its settings match them again (VIEW-005) or you press **Use my defaults here**. Today the Audits line on Documents found changes **only that run's choice** for the audits.

**Depends on**: VIEW-005

**If they choose otherwise**: Documents found keeps a way to change **only this run's audits** before Start, so the PRD keeps following your defaults for everything else.

**Evidence**: You ruled that the choice is changed "from one spot", Model defaults, and locked in the mockups, whose Models card has **no Audits line** (2026-12-04). You were told the audits' model is still changed from the audit rows in the plan; before Start there are none, so Model defaults is the one place left. A second control on Documents found would bring back the two-places problem you asked to remove.

**Confirm or Correct**:
- [ ] Correct — before Start, on Model defaults with This PRD only in view
- [ ] Wrong — keep a way on Documents found to change only this run's audits
- [ ] Wrong — different approach: _______________

**Confidence**: 85% | **Impact**: 🟢 LOW

---

## Technical Assumptions

> Facts the build relies on that research could not reach. Answered by the build team, not business stakeholders; the stakeholder review package leaves this section out.

### READ-001. Does Cursor CLI's usage panel list the two pools, each with a percent used, and one reset day for the billing cycle?

**Assumption**: Yes: on the current plan layout the panel has one row for **Cursor models** and one for **Other models**, each with a **percent used**, and names **one reset day** for the cycle, a month and day with no time, which both pools share.

**Evidence**: Kiln's panel reader already matches a "Cursor Models" and an "Other Models" row with a percent used, and Cursor's plan documentation describes two monthly pools. The panel read during Kiln Cursor CLI and Ordered Fallbacks showed a month and day reset with no time.

**Blocked by**: The one real account read, on 2026-12-03, reported the older layout (Included, Auto and API), whose rows name no pool for a model. A passive panel read tried while this design was drafted, on 2026-12-04, drew nothing in the session it ran from.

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
| MODELS-002 | The Models card on a run's pages is Using, Fallbacks, the own-settings line and Change in Model defaults; the Audits line and Use my defaults here come off it | Answered 2026-12-04 | In the mockup review (2026-12-04) the owner was told both came off the card, that the audits' model is still changed from the audit rows in the plan, and that Use my defaults here stays on Model defaults. He raised no objection and locked in the mockups drawn that way: "I think it looks good now, so we can lock in the changes to the mockups". Before Start, where the plan has no audit rows: MODELS-003. In the PRD as AC-MODELS-01 and AC-MODELS-03. |
| VIEW-002 | With Every PRD on this computer in view, a change and Restore Kiln's defaults reach the defaults only; a PRD with its own settings keeps them | Answered 2026-12-04 | In the mockup review (2026-12-04) the owner was told a save for every PRD does nothing to a PRD with its own settings. He raised no objection and locked in the mockups ("I think it looks good now, so we can lock in the changes to the mockups"), whose panel 10 I and Restore confirmation 10 J say it. In the PRD as AC-VIEW-02 and AC-VIEW-04. |
| ROLE-001 | An account's tag is its place for the activity running now, or the next to start; an account only a later activity can use is tagged Used later, and one no remaining activity can use is Not used by this run | Written up 2026-12-04 | The team's call, one sensible answer. Which tag an account carries is a designer's call the owner delegated ("think about it how a senior designer would", 2026-12-03; "Use your own UI/UX thinking head", 2026-12-04). The ordering he approved, "the one in use first, then the fallbacks in order, then accounts the run doesn't use", already implies one activity; a tag listing every place the account holds would clutter the narrow column and repeat the plan and Model defaults. In the PRD as AC-ACCT-02. |
| VIEW-001 | Model defaults opens on This PRD only when the PRD has its own settings, and on Every PRD on this computer otherwise | Written up 2026-12-04 | The team's call, one sensible answer. It is how the page opens today (Kiln Model Modes, built), which the owner approved with "Every PRD on this computer (default)" and "Everything else sounds good" (2026-11-26). The approved mockups draw it: 5 to 9 and 11 open on Every PRD for a PRD that follows the defaults, 12 on This PRD only for one with its own settings. Opening on Every PRD for a PRD with its own settings would show settings the run is not using. In the PRD as AC-VIEW-06. |
