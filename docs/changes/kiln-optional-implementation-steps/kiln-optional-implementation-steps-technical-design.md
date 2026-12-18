# Technical Design: Kiln Optional Implementation Steps

**PRD:** [Kiln Optional Implementation Steps](kiln-optional-implementation-steps-prd.md) · **Decisions:** [assumptions](kiln-optional-implementation-steps-assumptions.md) · **Design references:** the six mockups the PRD links · **Extends:** the technical designs of [Kiln v1](../../prds/kiln-v1/technical-design.md), [Kiln Codex Support](../../prds/kiln-codex-support/kiln-codex-support-technical-design.md), [Kiln Bot Control](../../prds/kiln-bot-control/kiln-bot-control-technical-design.md), [Kiln Deliver When Audit Loops Run Out](../kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-technical-design.md), [Kiln Planned Test Fix Batches](../kiln-planned-test-fix-batches/kiln-planned-test-fix-batches-technical-design.md), [Kiln Phase Model Tiers](../kiln-phase-model-tiers/kiln-phase-model-tiers-technical-design.md) and [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md)

## Overview

- **Three switches, saved where the loop limits are.** The steps that are off live in the PRD's settings on its record and travel the path a loop limit travels: the page's save, the `settings` control, `kiln settings`, a reset and a continuation (§The Setting).
- **A phase's request is fixed on the phase.** Just before Kiln writes a phase's first prompt it copies the steps that are off onto the phase's record. Every prompt Kiln writes for that phase afterwards reads the phase's record and never the settings (§The Request).
- **Skipped is a step state Kiln computes; ran anyway is one it records.** A step the phase was asked to skip shows as skipped from the phase's record alone, on every agent. It stops being skipped only when a session shows the sign of that step running in full (§Showing a Skipped Step).
- **The sign of a full review is its reviewer being sent to the skill's file.** That tells a full deliverable review or test hardening from the skill being opened for other work, and answers STEPS-004 until the live proof settles it (§Seeing a Step Run Anyway).
- **A limit of 0 is a kind that is closed from the start.** The routing already skips a closed kind, so 0 needs one new routing case, a row that says skipped, and wording (§A Limit of 0).

No new service, repository, database or dependency.

## Existing Code

**Posture: Preserve**, by default; nobody stated one. Kiln is released. The three designed parts of the PRD's Design to Build section are new, and each is drawn only on the screens that section names: the step line is drawn on the current phase's card alone, the plan on the run's pages and Documents found, and the settings on Documents found, on a requirements run's screen before Start and its final review, and in Settings for this PRD.

- **Reused:** the PRD record's settings with their save route, `settings` control, receipt echo and `kiln settings`; the reset and the continuation, which already drop and copy the whole settings; the phase facts and their write-once start commits; the phase prompt builders and the template loader; the step readers of Claude Code and Codex; the read of each retained earlier execution's archived record that gives a phase finished there its model; the loop ledger, the limits in force, the floor and the closed-kind routing; the planned rows; the delivery block and its description check; the command contracts file.
- **Kept, and not visible from the code alone:**
  - A resumed conversation is told only to carry on, and relies on its first message for everything else.
  - The delivery block a pull request session is given is built from saved facts only, and the description check passes only on that exact block.
  - A step is seen starting, never ending; a session's steps are that session's alone, and a new session of the same phase starts with none.
  - Kiln holds no list of what the method's skills do. It knows four skill names and nothing of their wording.

## Architecture

### Workload Type and Starting Point

The existing local TypeScript application: the engine, its loopback server, the Svelte view and the `kiln` command line. Patterns come from this repository.

### Storage

The PRD record gains the steps that are off and, on each phase, what the phase was asked to skip and what ran anyway (§Data Models). Nothing else is stored.

### Dependencies

Claude Code and Codex through their existing adapters. The Enso Method's implement skills, which honor the request (PRD, Business Context); Kiln does not check for them (METHOD-001).

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| How the setting is stored | The list of steps that are off, on the PRD record's settings. Absent or empty means every step is on | AC-STEPS-02: a PRD whose record predates this change, a reset and a new PRD all read as every step on with nothing written or migrated |
| The record's schema | Raised by one. Nothing migrates | A Kiln from before this change that met a limit of 0 would call the record malformed, and one that met the new fields would drop them and run every step. Raising the schema makes it say "update Kiln" instead |
| When a phase's request is fixed | When Kiln is about to write the phase's first prompt: in the write that records its start commits, after the launch decision and agent checks and before the billing check, while the phase has no session. A launch then held on billing, or cut short by Kiln stopping, keeps the request, and the phase relaunches with it | AC-PASS-03 and AC-SHOW-01 speak of the moment Kiln first starts the phase. Every prompt is written right after this write, so the request a session gets is the one on the record. A phase still waiting to launch has started nothing, so it follows the checkboxes |
| Where a later prompt gets the request | From the phase's record, through the one function that gathers a phase prompt's values. A phase with no request on its record and no session has not reached its first prompt, so a prompt shown for it, such as a terminal takeover's after a stop before that point, reads the settings as they stand. One with a session and no request was launched before this change and is asked nothing (§Data Models) | Every new session of a phase is written from current state. Read from the settings, a change made mid-phase would reach the phase under way, which AC-PASS-03 forbids |
| A resumed conversation | Its carry-on message restates the request | AC-PASS-03 names a stop, a reply, a pause and a usage limit. A conversation resumed after a long stop may have compacted its first message away, and the method reads a skip request only from the chat it is in |
| What starts a skipped step | For deliverable review and test hardening, the sign of §Seeing a Step Run Anyway, and nothing else; the skill opening neither starts the step nor sets the last skill seen. For the refactor pass, its skill opening, as today. A phase not asked to skip a step reads it as today | AC-SHOW-05. The implement skill opens `test-hardening` to run the full suite when the step is skipped, and may open `deliverable-review` to look at a mockup |
| Where "ran anyway" is kept | On the phase's record (§Data Models) | AC-SHOW-03 and AC-SHOW-04 name it on a finished phase's row and in the pull request, after the session that showed it is gone from the page, and the delivery block is built from saved facts |
| Which phases the pull request counts | The implementation phases Kiln started in this execution (started as §Data Models defines it), as the loops beside them count this execution's | AC-SHOW-04 puts the counts beside the loops. A continuation's pull request then names what the continuation's phases skipped |
| A kind whose limit is 0 | Closed, by the existing comparison of loops used with the limit in force. No new flag | AC-ZERO-02 asks for what AC-LAST-03 of Kiln Deliver When Audit Loops Run Out already does for a kind that has used its loops |
| The floor of a limit | The loops of that kind already made in this execution, with no minimum of 1; 0 once the pull request session has started | AC-ZERO-01: 0 is allowed only while no run of that audit has started, and the existing floor already says so once its minimum goes |
| Test audits with no delivery audit | §A Limit of 0, Routing | With the delivery limit at 0 there is no delivery audit to follow. Without this rule a test audit that passed would be followed by another until its loops ran out |
| The row of an audit at 0 | Kept in the plan, saying it is skipped, through the run and on the finished page | AC-ZERO-03. Otherwise a closed kind has no planned row, since a kind closed by its used loops has already run |
| One wording for a skipped audit and a skipped step | Built in the module that names loops, which the page, the delivery block and the commands already share | AC-ZERO-03 and AC-BOT-02 require the page, the pull request and `kiln status` to say the same |
| A newer command line and an older Kiln | A new capability feature, `optional_steps`. `kiln settings` refuses a step option or a limit of 0 against a controller without it | The same guard the loop limits have. An older controller would otherwise answer a step option as an unknown input |

## The Setting (AC-STEPS-01 to 05, AC-BOT-01)

**One component, one place.** The section is one component drawn directly above the Audit loops settings wherever those are drawn, so the two never part: Documents found before Start, a requirements run's screen before Start and its final review beside Start the build, and Settings for this PRD on a run's pages. It is built to mockups 1 to 5 and 7; on the requirements run's two screens the pair sits in the How Kiln will run it or How Kiln will deliver it panel, above the Accounts card, saving through the same settings route as Documents found.

**Saving.** Each checkbox saves by itself, as a loop limit does: one request naming the one step, written to the record before Start and sent through the `settings` control once the run has started. A change is refused only when a loop limit's would be. While the page is not connected, or Start is under way, the checkboxes are disabled as the limits are.

**The question (AC-STEPS-04)** is the page's own state. Unticking Deliverable review opens it in place and saves nothing; **Skip it** sends the save; **Keep it on**, or a change to either other step, closes it. Nothing reaches the server until **Skip it**.

**The lines (AC-STEPS-03, AC-STEPS-04).** Whether an audit "can still run" is whether its kind is open: the snapshot's existing `auditLoops.delivery.closed` and `auditLoops.test.closed`, which are true at a limit of 0 and once every loop is used. The page picks each step's line and the question's second sentence from them, so a limit changed in the section below changes the lines above at the next snapshot.

**The phase under way (AC-STEPS-05).** The snapshot names the phase under way (§Interfaces, Snapshot, `settings.steps.underWay`). A phase launched after this change is under way from the moment its request is fixed (Design Decisions, "When a phase's request is fixed"), just before Kiln writes its first prompt. A phase launched before this change and relaunched after the upgrade is under way too, and the line stays true for it: it keeps the steps it started with, which asked to skip nothing. While `underWay` is present the section shows the line that a change applies from the next phase to start, naming that phase. A phase stopped at Needs you, held on billing, waiting on a usage limit or paused midway is under way.

**After the pull request session starts, and on a finished run,** a change is saved and no phase of this execution reads it, as with a loop limit. It reaches a continuation (§Data Models, STEPS-003).

## The Request (AC-PASS-01 to 03)

**The text** is one sentence in its own prompt file, filled with the steps by name:

```
The person running this PRD has asked to skip {{steps}} in this phase.
```

`{{steps}}` joins the method's own names in the order the steps run: "deliverable review", "test hardening", "the refactor pass". With nothing to skip the file is not used and the prompt is exactly today's (AC-PASS-02).

**Where it sits.** The sentence is its own paragraph of the phase text, just before the "Nobody is watching this session" paragraph both phase templates share. It therefore follows the authorization paragraph, which stays unchanged: that paragraph permits the refactor pass and does not require it. `phaseSessionPrompt` inserts it in code before `authorizedPhase` runs, because a placeholder in the template would leave a blank paragraph when nothing is skipped. The order is safe: `authorizedPhase`'s three string replacements match text in other paragraphs, and the fresh-session note still goes into the first paragraph.

**Where it goes.** Everything built on the phase text carries it: the first session, a session started again, a new session that carries a phase on (through the fresh-session prompt it is built from), the implementation turn after prerequisite preparation (through the phase prompt that turn includes), and the prompt Kiln shows a person who takes a phase over in a terminal. The preparation turn itself carries nothing. The implementation turn's opening line, which tells the session to continue with the implement skill "for the remaining implementation, reviews, test hardening…", stays as it is: the implement skill honors the named request in the phase prompt below it, since its "Steps the User Can Skip" accepts a skip in the prompt that started the chat, in any wording that names the step. A resumed phase conversation gets the sentence in its carry-on message, as its own paragraph right after the one that tells it to carry on and before the reply policy, and only when `phaseDoc` is set. The wrappers each agent adds go around the finished prompt and are unchanged. No other prompt builder is touched, which is how the other sessions AC-PASS-01 names carry nothing.

**A phase a session split.** The child the splitting session goes on building shares that session and its phase's record, so it keeps the same request. Every other child is a phase Kiln starts later and takes the checkboxes as they stand then.

## Showing a Skipped Step (AC-SHOW-01, AC-SHOW-03, AC-SHOW-04)

**The step line and the Progress list.** A phase **skips** a step when its record's `askedToSkip` names the step and its `ranAnyway` does not. The step states gain `skipped`, given to each step the phase skips whatever the session's own steps say. This is computed from the phase's record, so it holds from the moment the phase starts, in every later session of the phase, and on Cursor, where a session records no steps. A phase can be the current phase before Kiln has started it (§Data Models), while it waits on the launch decision or agent checks; until then the card's step line and the Progress list mark each step off in the settings as skipped, the same source the `will_skip` row reads, so a skipped step is never shown as waiting (AC-SHOW-01). Once the phase has started, its record governs, and a phase launched before this change, with a session and no `steps`, skips nothing. A step in `ranAnyway` shows as that session's steps have it, with `askedToSkip` set. On Codex, `skipped` takes the place of unobserved for a step the phase skips. A step counts as finished once the next step that starts does so; a skipped step never starts and so never finishes one.

The current phase's card strikes a skipped step through and marks it **skipped**, as mockup 4 draws. The Progress list on the phase's details page, which is context, says the step was turned off in this PRD's settings when the phase started, or is off in them now while the phase has not started, in place of what would start it; for a step that ran anyway it adds that the phase was asked to skip it, and names the reviewer subagent as what Kiln saw.

**The plan row.** Each implementation row carries `skips` when it has anything to name:

| The row | `when` | Steps named |
|---|---|---|
| Finished, in this execution or an earlier one | `skipped` | The steps the phase skips, and `ranAnyway` |
| Started and not finished | `skipping` | The same |
| Not started | `will_skip` | The steps off in the settings now |

Started is as §Data Models defines it. A started row names `askedToSkip` less `ranAnyway` as skipped and `ranAnyway` as ran anyway; a phase launched before this change, with a session and no `steps`, is started and names nothing.

A continuation, or a Start from the base branch after Folder missing, begins a fresh execution with no phases on its record, so a phase finished in an earlier execution has no `steps` in this one. Its row reads that phase's `steps` from the retained earlier executions' archived records, by the read that already gives such a row its model (Kiln Phase Model Tiers, "A phase finished in an earlier execution"); when several executions started the phase, the latest wins. The row's `when` is `skipped`, and it names what it skipped and ran anyway as a started row does. An archived phase with no `steps`, launched before this change, or an archived record that cannot be read, names nothing. The pull request still counts only this execution's phases (the decision on which phases it counts).

A row no execution started, such as a phase finished by the person before any session, or a split parent, names nothing. Before Start, Documents found draws its plan from the documents, where no phase has started: each row Kiln will start, an unclosed leaf, reads the settings and says what it will skip; a closed leaf this execution has not started, such as one finished before Folder missing, reads the archived records as above, as its model already does there; and other closed rows and split parents name nothing, as during a run. One function writes the sentence from `skips` for the page and for `kiln status`, so `kiln status`'s rows, a phase finished in an earlier execution included, name what the page's rows name.

**The pull request (AC-SHOW-04).** The delivery block's **Closing audits** section gains a second sentence after the loops, present only when a phase of this execution skips a step:

```
Skipped steps: test hardening in 5 of 6 phases; the refactor pass in 6 of 6 phases.
```

The second number is the phases the pull request counts (Design Decisions, "Which phases the pull request counts"). A phase that ran a step anyway is not counted as skipping it. The block is saved and checked as today, so every pull request of a multi-repository run carries it.

## Seeing a Step Run Anyway (AC-SHOW-02, AC-SHOW-05, STEPS-004)

Superseded in part by: `docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-technical-design.md`, §Running a Session, Progress steps (Antigravity CLI is a third agent with recorded steps and its own sign).

A full deliverable review and a full test hardening each launch one reviewer subagent and tell it to read that skill's own file and follow its checklist (the skills' sub-agent steps). Opening either skill for other work launches no such reviewer, apart from the one case under "The sign over-reports" below. So the sign is the reviewer being sent to the skill's file:

| Step | Claude Code | Codex |
|---|---|---|
| Deliverable review | The main session calls a subagent whose prompt names a path ending in `deliverable-review/SKILL.md` | A child thread makes a direct read (`cat`, `head` or `sed`) of the installed `deliverable-review` skill's `SKILL.md` |
| Test hardening | The same, for `test-hardening` | The same, for `test-hardening` |
| Refactor pass | Its skill opens, as today | The parent makes a direct read of the installed `refactor-pass` skill's `SKILL.md` |

**A read on Codex is matched by real path.** A read counts when the file it names, with a leading `~` expanded and resolved from the command's folder, has the same real path as the installed skill's file, in the parent and in a child alike. Sessions reach a skill through other paths than the one Codex lists at launch: in a recorded Codex phase both reviewers read their skill's file through a `~` path into a folder of links to the listed files, and a comparison of the literal path recorded neither step for that phase.

In a phase asked to skip deliverable review or test hardening, the skill opening in the main session starts nothing for that step and does not set the last skill seen (`lastSkill`), which feeds the current phase's "Seen in the session" line, `kiln status`'s activity list and the last skill seen on Needs you and Waiting; otherwise the card would announce the skipped step while its step line says skipped. The session's output line for the skill call stays as today. The sign starts the step at the sign's time, sets the last skill seen as a step start does, adds the step to the phase's `ranAnyway`, and the step shows as started and marked **asked to skip**. On Claude Code the sign makes Deliverable review the current step before the subagent call is judged, so the reviewer's lines are tagged as the reviewer's. Kiln does nothing else with it (AC-SHOW-02).

**The sign's time on Codex** is the time Codex recorded on the child's command (`startedAtMs`), else the start of the child's turn, else the time Kiln read the history, the order Kiln already uses for a history start. If the sign first arrives live, its arrival time stands. Either way the step can show late, but its start time is when the reviewer read the skill, so it falls after Build and in plan order with the other steps. For that, the history read takes the sign's time from the child's own command and reads a child's commands for the sign; saved Codex output lines keep the times they have.

**A subagent alone is not the sign.** A session starts subagents for other reasons after a skill has opened, to search code or to look into a failing test. Recorded sessions show it: one subagent started after `test-hardening` opened and was sent to no skill file.

**What the recorded sessions show.** Every full run in them carried the sign: all 18 skill runs in the latest Claude Code sessions of one PRD (9 deliverable reviews, 9 test hardenings), and all 20 Codex phase sessions that reached the steps. No recorded session was asked to skip a step, so the other half, that a skill opened for other work shows no sign, rests on the skills' text until the live proof in §Delivery (Open Questions, 1).

**Where the sign fails,** AC-SHOW-05 governs: the step stays shown as skipped even if it ran. That is every step on Cursor (STEPS-005, and the PRD's Out of Scope), and would be a step on Claude Code or Codex if the method stopped sending its reviewer to the skill's file.

**The sign over-reports in one known case,** and that is accepted. When a phase's PRD directory holds pending feedback changes, the implement skill first applies them with `assumptions-document-feedback`, whose check of each amended PRD runs `deliverable-review` and launches its reviewer subagent, sent to deliverable-review's own skill file. That is the sign on Claude Code and on Codex, so in a phase asked to skip deliverable review the page shows Deliverable review as run anyway, and the pull request does not count that phase as skipping it. It needs a stakeholder feedback round to land mid-build. Telling the two apart would need Kiln to know which of the method's skills launched the reviewer, and Kiln holds no list of what they do (§Existing Code). It errs toward showing a review that did run, which meets the owner's test.

## A Limit of 0 (AC-ZERO-01 to 03)

**Accepting it.** A limit is a whole number of 0 or more on the record, in the page's field, in the `settings` control and in `kiln settings`, whose own check of a loop count before sending accepts 0. The floor is as Design Decisions, "The floor of a limit", sets it, so a kind that has run cannot go to 0, and the refusal names the floor as today. Once the pull request session has started the floor is 0 and the change waits for a continuation.

**Routing.** A kind at 0 is closed before any audit of it. The existing closed-kind rules then give the PRD's table, with one case added: while the delivery kind is closed and no delivery audit exists, the test audits are judged as they are after a delivery audit that passed and is current. The forecasts that mirror the routing (the next-steps text an audit is given, the planned rows, the agents the run needs) follow from the same closed kinds; before Start, the agents the run needs count an audit kind only when its limit is above 0.

| Delivery | Test | After the last phase closes |
|---|---|---|
| 0 | 1 or more | The test audit and its work, with no delivery audit of what that work changed; then the pull request once the test audit passes or its loops are used |
| 1 or more | 0 | The delivery audit and its phases, to its limit; then the pull request |
| 0 | 0 | The pull request, after the hold check and the pull request checks as today |
| Raised from 0 before the pull request session starts | | The kind is open again and the routing asks what it would have with that limit from the start. A delivery audit brought back after a test audit is followed by a test audit while a test loop is left |

**The audit's row.** While a kind's limit in force is 0 and no audit of it has run in this execution, the plan keeps that kind's row in its usual place: it says the audit is skipped for this PRD in place of its model, offers no Change, and its state reads Skipped (`skippedByLimit`). The row stays on the finished page, built there from the delivered limits, since a completed run has no planned rows. Before Start it is the row Kiln Accounts and Usage adds to Documents found, saying skipped in place of its choices (Open Questions, 3).

**Saying it.** `auditLoops.delivery` and `auditLoops.test`, and a delivered run's loops, gain `skipped`, true while the limit in force is 0. The loops a run used read "Delivery audit: skipped (max 0). Test audit: 1 loop (max 4)." in the delivery block, on the finished page and in `kiln status`, and `kiln status`'s count line while a run is under way says skipped the same way. Under a limit at 0 the settings say the audit is skipped and what is then unchecked, in place of the sentence about reaching the last loop, and the explanation says that 0 skips an audit.

## Interfaces

### HTTP

| Route | Contract |
|---|---|
| `POST /api/settings` | The body gains `steps: { deliverableReview?, testHardening?, refactorPass? }`, each a boolean, `true` for on. It names only the steps being changed. Before Start it is written to the record; once the run has started it goes through the `settings` control, as the loop limits do. `auditLoops` accepts 0 |
| `POST /api/control/v1/commands`, action `settings` | Inputs gain `deliverable_review`, `test_hardening` and `refactor_pass`, booleans. The loop inputs accept 0. The receipt's settings echo gains the three |
| `GET /api/control/v1/capabilities` | `features` gains `optional_steps` |

### Snapshot

```
settings.steps:
  deliverableReview, testHardening, refactorPass:  boolean      true is on
  underWay?: { id, title }                         the unfinished implementation phase Kiln has started (§Data Models)

a step (the current phase's, a stopped session's):
  state:        … | "skipped"
  askedToSkip?: true                               it started in a phase asked to skip it

an implementation row of the plan:
  skips?: { when: "skipped" | "skipping" | "will_skip", steps: OptionalStep[], ranAnyway: OptionalStep[] }

an audit's planned row:
  skippedByLimit?: true                            its limit in force is 0; the row carries no model

auditLoops.delivery, auditLoops.test, delivered.loops.delivery, delivered.loops.test:
  skipped: boolean
```

The words of each line are the build's, held to the mockups and to AC-STEPS-03, AC-STEPS-04 and AC-ZERO-03.

### Command line

```
kiln settings <PRD-path> [--deliverable-review on|off] [--test-hardening on|off] [--refactor-pass on|off]
                         [--delivery-audit-loops <N>] [--test-audit-loops <N>]      N is 0 or more
```

- Each step option takes effect as its checkbox does. `--deliverable-review off` asks nothing. Its help, in the command contracts file, carries both cases of the page's question (AC-STEPS-04) in one entry, since help text is static: deliverable review is the only check inside a phase that the build does what the requirements ask; while a delivery audit can still run, a missed criterion is first caught after the last phase and repairing it takes another phase; at a delivery limit of 0, nothing in the run catches it (BOT-001).
- The command's data, with and without a change, gains `deliverable_review`, `test_hardening` and `refactor_pass`.
- A step option or a limit of 0 sent to a controller without `optional_steps` is refused as `instance_incompatible`.
- `kiln status`, in text and JSON (AC-BOT-02): `optional_steps`, the three as on or off; `skips` on every row of `plan_models` and `progress`, as the snapshot's row has it; the current activity's `steps`, each with its state, start time and `asked_to_skip`; and `audit_loops.delivery.skipped` and `audit_loops.test.skipped`. `--detail full`'s settings gain the three steps.

## Data Models

```
OptionalStep = "deliverable_review" | "test_hardening" | "refactor_pass"

PRD record, settings:
  stepsOff?: OptionalStep[]                absent or empty: every step on
  auditLoops: { deliveryLimit, testLimit }   each an integer >= 0

PRD record, each phase:
  steps?:
    askedToSkip: OptionalStep[]            written once, before the phase's first prompt, only while the phase has no session; [] when every step was on
    ranAnyway:   OptionalStep[]            only ever added to; always within askedToSkip
```

A phase with no `steps` and no session has not reached its first prompt, and takes the settings when it does. One with `steps` and no session was stopped before its first session was saved, and keeps its request. One with no `steps` and a session was launched before this change and was asked to skip nothing, and stays so when it relaunches, since Kiln writes `steps` only while a phase has no session.

**Kiln has started a phase** when its record has `steps` or at least one session; for a phase of an earlier execution, that execution's archived record decides. The session is recorded before the first prompt and before the billing check. Wherever this design says a phase is started, it means this, not the first model response that marks an activity started elsewhere in Kiln.

Kiln saves the record when it writes `steps`, whether or not a start commit changed, and writes them only for an implementation phase's key. Whenever Kiln saves a session's steps, the phase's `ranAnyway` holds every step among them that the phase was asked to skip, so a save interrupted between the two is put right at the next. The limits frozen at the pull request accept 0 as the settings do. A reset writes fresh settings, so `stepsOff` is gone; a continuation copies the settings, so it is kept (STEPS-003), and its phases start with no `steps`.

## Changes to Earlier Designs

Each line is added to the earlier section, as `Superseded in part by:`, in the commit that builds the change.

- Replaces in part: `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-technical-design.md`, §Settings (each limit is 0 or more; the floor is the loops made, with no minimum of 1, and 0 once the pull request session has started), §Routing After the Last Loop (a kind at 0 is closed before any audit of it; with no delivery audit the test audits are judged as after one that passed) and §What a Delivered Run Says (a kind at 0 reads skipped; **Closing audits** gains the skipped steps).
- Replaces in part: `docs/changes/kiln-planned-test-fix-batches/kiln-planned-test-fix-batches-technical-design.md`, §Names (the loops a run used say skipped at 0) and §Settings Help (0 skips an audit).
- Replaces in part: `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-technical-design.md`, §When an Activity Starts, "Planned rows" (an audit at 0 keeps a row that says skipped, with no model, through the run and on the finished page).
- Replaces in part: `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md`, §Model Defaults, "The audits before Start" (the row of an audit at 0 says skipped in place of its choices).
- Replaces in part: `docs/prds/kiln-v1/technical-design.md`, §Sessions, "The prompts" (a phase's prompts carry its skip request) and "Output and progress" (a step can be skipped; in a phase asked to skip a review, only its reviewer starts the step, and the skill opening neither starts it nor sets the last skill seen), §Interfaces (`POST /api/settings` and the snapshot) and §Kiln's State on Disk (the record's new fields).
- Replaces in part: `docs/prds/kiln-codex-support/kiln-codex-support-technical-design.md`, §Workspace Evidence, Output and Progress (a skipped step reads skipped, not unobserved; a child thread's read of a review skill's file can start a step, and in a phase asked to skip that review only that read starts it or sets the last skill seen; the sign's time is the child's recorded command time; a skill's file is matched by real path, with `~` expanded).
- Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §CLI and Help Contracts (`kiln settings` gains the step options and a limit of 0) and §Status, Conversations and Handoff (the new status fields).

## Integration Points

- The implement skills of the installed Enso Method read the request. Kiln sends it whatever is installed (METHOD-001).
- The command contracts file gains the three options, the new data and status fields, a limit of 0 in the loop options and their limits text, and `instance_incompatible` for a controller without `optional_steps`; that gives them `--help`.
- The README and `docs/kiln-command-line-and-bot-control.md` describe the section, the default, when a change takes effect and a limit of 0, name the method section a skip needs with its date, link the method's update instructions and carry the warning about an older method (AC-GUIDE-01). They are updated in the build.

## Delivery

- **Before the build:**
  - Kiln Accounts and Usage is merged into the shared branch. This design's screens start from its Settings for this PRD and its audit rows on Documents found, and the build starts from them.
  - The Enso Method with **Steps the User Can Skip** is published, which it has been since 5 December 2026, and installed in Claude Code's and Codex's copy on the build computer. Whoever starts the build updates both.
  - Claude Code and Codex installed and signed in on the build computer, provided by whoever starts the build, for the live proof below.
- **Expected build spend:** two live phase sessions, one on Claude Code and one on Codex, about an hour of the signed-in subscriptions in all and no metered charge. Each builds a phase of a small fixture PRD with a designed part, in a throwaway repository, with deliverable review and test hardening off. They prove that the method honors Kiln's sentence (AC-PASS-01) and that a skill opened for the suite run or for a mockup shows no sign (AC-SHOW-05, STEPS-004). Every other proof uses scripted provider sessions, real temporary repositories and the real browser view.
- **Changelog:** the build adds the entries under Unreleased, so they reach `develop` with the pull request that merges the work. Added: the **Each implementation phase runs** section with its three optional steps, skipped steps on the phase card, the plan and the pull request, and the three options of `kiln settings`. Changed: each audit loop limit accepts 0, which skips that audit. The entry says to restart any Kiln still running an earlier version, which refuses a record this version has written.
- **After the build:** once the PRD's audits have closed and its pull request has merged, release as a minor version: saved records are read as they are and no command or option is removed. Publish through the repository's publish gate.

## Criteria Coverage

| Criteria | Covered by |
|---|---|
| AC-STEPS-01, 03, 04 | §The Setting; `settings.steps` and `auditLoops.*.closed` in the snapshot |
| AC-STEPS-02 | §Data Models; the storage and schema decisions |
| AC-STEPS-05 | §The Setting, The phase under way; the decision on when the request is fixed |
| AC-PASS-01 to 03 | §The Request; the decisions on when the request is fixed and where a prompt reads it |
| AC-SHOW-01 | §Showing a Skipped Step, The step line and the Progress list |
| AC-SHOW-02, AC-SHOW-05 | §Seeing a Step Run Anyway; `ranAnyway` in §Data Models |
| AC-SHOW-03 | §Showing a Skipped Step, The plan row |
| AC-SHOW-04 | §Showing a Skipped Step, The pull request |
| AC-ZERO-01 | §A Limit of 0, Accepting it; the floor decision |
| AC-ZERO-02 | §A Limit of 0, Routing |
| AC-ZERO-03 | §A Limit of 0, The audit's row and Saying it |
| AC-BOT-01, AC-BOT-02 | §Interfaces, Command line; the capability decision |
| AC-GUIDE-01 | §Integration Points |

## Open Questions

1. **The sign is unproved on a session asked to skip (STEPS-004).** The live proof in §Delivery settles it. If a skill opened for other work (the suite run, the mockup guidance) does show the sign on an agent, that step is never started from the sign there: it stays shown as skipped even when it runs in full, and §Seeing a Step Run Anyway names that step and agent beside Cursor.
2. **One business assumption is open (STEPS-005),** built at its proposed answer. If the other answer is chosen, Cursor's reader records the six steps and the sign from the tool calls it already receives, each with its name and input, subagent calls included (Cursor opens a skill by reading its file), and §Seeing a Step Run Anyway gains a Cursor column, proved on a live Cursor run.
3. **The audit rows before Start rest on an open assumption of Kiln Accounts and Usage (its MODELS-004).** If that PRD drops those rows, Documents found has no row to say an audit is skipped, and AC-ZERO-03's "before Start" is met only by the line under the limit. This PRD would then need that part of AC-ZERO-03 reworded.
