# PRD: Kiln Optional Implementation Steps

**Source:** The product owner's requests and decisions on 2026-12-04, and the prototype the owner approved that day.

**Changes:** the settings on Documents found and on a run's pages, the screen before Start and the final review of a requirements run from [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md), the progress steps and the prompt a phase gets from [Kiln v1](../../prds/kiln-v1/kiln-v1-prd.md), the progress steps and the fresh-session prompt on Codex from [Kiln Codex Support](../../prds/kiln-codex-support/kiln-codex-support-prd.md), the loop limits of [Kiln Deliver When Audit Loops Run Out](../kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md), the wording of a loop count from [Kiln Planned Test Fix Batches](../kiln-planned-test-fix-batches/kiln-planned-test-fix-batches-prd.md), the audits' rows in the plan from [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md), whether the closing audits of [Kiln Completion Audits](../kiln-completion-audits/kiln-completion-audits-prd.md) run, an audit's row in the plan during and after a run from [Kiln Phase Model Tiers](../kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md), the screens' layout from [Kiln Multi-Repo Delivery](../kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md), and the settings command of [Kiln Bot Control](../../prds/kiln-bot-control/kiln-bot-control-prd.md).

**Assumptions:** [Kiln Optional Implementation Steps assumptions](kiln-optional-implementation-steps-assumptions.md)

**Review alongside:** the mockups of Documents found [with every step on](mockups/kiln-optional-implementation-steps-1-before-start-every-step-on.html), [asking before deliverable review is skipped](mockups/kiln-optional-implementation-steps-2-before-start-asking-before-deliverable-review-is-skipped.html) and [with every optional step and both audits skipped](mockups/kiln-optional-implementation-steps-3-before-start-every-optional-step-and-both-audits-skipped.html); of a run's page [while a phase skips two steps](mockups/kiln-optional-implementation-steps-4-running-a-phase-that-skips-two-steps.html) and [after a step is turned off during the run](mockups/kiln-optional-implementation-steps-5-running-a-step-turned-off-during-the-run.html); [other states](mockups/kiln-optional-implementation-steps-6-other-states.html); and of a requirements run [before Start and at its final review](mockups/kiln-optional-implementation-steps-7-requirements-run-before-start-and-final-review.html).

## Summary

A person can tell Kiln to leave out some of the checking a PRD normally gets, so a low-risk PRD finishes sooner. Each PRD's settings gain a section, **Each implementation phase runs**, that lists the six steps of a phase. Three always run: Build, Commit and Push. Three have a checkbox: Deliverable review, Test hardening and Refactor pass. All three are ticked for every PRD until the person unticks one for that PRD.

Kiln passes the choice on in plain words: each phase it starts is asked to skip the steps that are off, the same way a person running the Enso Method by hand would ask. The run's pages show which steps each phase skipped, is skipping or will skip.

The two audit loop limits now accept 0, and an audit whose limit is 0 does not run.

## Business Context

A PRD run through Kiln takes a long time: the owner's recent PRDs took between 25 and 50 hours each, across their phases, the delivery audits and the test audits. Measured over 110 finished phases, test hardening is about half of a phase's time, the build a quarter, deliverable review a tenth and the refactor pass about 7%. Across whole PRDs the test audit is about a fifth of the hours.

That checking exists to produce reliable software, and sometimes the case for it is weaker. A PRD that mostly changes screens, or one the person simply needs sooner, does not always warrant thirty hours. Today nothing can be left out: every phase runs all six steps, and each closing audit runs at least once, because its loop limit cannot go below 1.

The owner wants a set of switches, not one fast mode, and wants them to stay out of the way: everything is on unless the person turns it off for one PRD, and the section must not make Kiln's settings feel crowded.

The Enso Method's implement skills already honor this request when a person makes it by hand. Asked in ordinary words to skip deliverable review, test hardening or the refactor pass, they skip it, still run the full test suite before the commit, and say in the commit and the wrap-up what was skipped. Asked nothing, they run all three. That change was made to the method on its own, because it is useful by hand. Kiln's checkboxes only pass the same request along, so the method still has no step that depends on Kiln.

Terms used below:

- An **implementation phase** is a phase Kiln builds with the method's implement skill: a planned phase, a phase a session split off, a phase an audit added, or a phase added in a continuation.
- An **optional step** is Deliverable review, Test hardening or Refactor pass. The other three steps are **fixed**.
- A step is **off** when the person has unticked it for this PRD. A phase is **asked to skip** each step that was off when it started (AC-PASS-03), and it **skips** that step, or **skipped** it, unless Kiln sees a session run the step anyway (AC-SHOW-02).

## Acceptance Criteria

### Choose Which Steps Each Phase Runs

The person sees what a phase does, in order, and can turn off the three steps that are checks rather than the work itself. Each one says what it is, and what is lost without it.

- [ ] **AC-STEPS-01 — A PRD's settings list a phase's six steps.** A section headed **Each implementation phase runs** shows directly above the **Audit loops** settings wherever a run's pages show them: on Documents found before Start; for a requirements run, on the screen before Start and on the final review beside **Start the build**, so both can be set before the run or the build starts; and in the PRD's settings afterwards. It lists Build, Deliverable review, Test hardening, Commit, Refactor pass and Push, in that order. Build, Commit and Push each carry a tick and **Always runs**, and cannot be changed. Each optional step has a checkbox and one sentence saying what the step does. No step shows an estimate of the time it takes.
  - Replaces in part: AC-START-06 and AC-WATCH-07 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Documents found and the PRD's settings on a run's pages gain this section; the rest remains)
  - Replaces in part: AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-SHOW-01 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (Documents found, the PRD's settings, the current phase's step line and the plan's phase rows gain this change's section, skipped marks and row lines, as its mockups draw them; the rest of each layout remains)
  - Replaces in part: AC-BEGIN-07 and AC-FINAL-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a requirements run's screen before Start and its final review gain this section and the Audit loops settings; the rest remains)
  - Replaces in part: AC-CHOICE-01 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md` (the Audit loops settings also show on a requirements run's screen before Start and its final review; the rest remains)
  - Superseded in part by: AC-PROG-01 in `docs/changes/kiln-phase-progress-steps/kiln-phase-progress-steps-prd.md` (the fourth step is named Test & commit; the section and its rules remain).
  - Superseded in part by: AC-SETTINGS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the optional steps are one row, without the steps that always run; the rest remains)

- [ ] **AC-STEPS-02 — Every step is on until the person turns it off for this PRD.** All three checkboxes are ticked for a PRD until the person unticks one, including a PRD whose run began before this change. The choice belongs to one PRD: Kiln has no setting that turns a step off for every PRD, and none for a single phase. It is kept with the PRD's other settings, so it survives a pause, Kiln exiting and an upgrade, carries into a continuation as the audit loop limits do (STEPS-003), and goes back to all three ticked when the run is reset.

- [ ] **AC-STEPS-03 — A step that is off says what skipping it costs.** While an optional step is off, one line under its sentence says what is lost without it, as the table says. Where an audit would make up for the step, the line follows whether that audit can still run, as its loop limit stands (AC-ZERO-01).

  | Step that is off | Its line says |
  |---|---|
  | Deliverable review, while a delivery audit can still run | A missed criterion is first caught by the delivery audit after the last phase |
  | Deliverable review, while none can (its limit is 0, or every loop is used) | Nothing in this run checks the phases still to come against the acceptance criteria |
  | Test hardening, while a test audit can still run | The test audit after the last phase finds the gaps and fixes them then |
  | Test hardening, while none can | Each phase still writes its tests and the full suite must pass before it commits, and nothing strengthens the tests later |
  | Refactor pass | Nothing tidies this code later |

- [ ] **AC-STEPS-04 — Turning off deliverable review asks first.** Unticking Deliverable review opens a question in place, **Skip deliverable review?** It says that deliverable review is the only check inside a phase that the build does what the requirements ask, and what is lost without it, as the step's line would once off (AC-STEPS-03); while a delivery audit can still run, it adds that repairing a missed criterion then takes another phase. Only **Skip it** turns the step off. **Keep it on**, or changing either other step, closes the question and leaves deliverable review on. Ticking it again, and turning the other two steps off or on, take effect at once with no question.

- [ ] **AC-STEPS-05 — The checkboxes can change while Kiln runs.** The person can change any of the three at any time a run's pages show the PRD's settings. A change applies to each implementation phase Kiln starts afterwards, and the phase under way keeps the steps it started with (AC-PASS-03). While a phase is under way, a line under the steps says so and names that phase.
  - Replaces in part: AC-VIEW-08 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the three optional steps can also change between phases; the rest remains)
  - Superseded in part by: AC-SETTINGS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (none of these can be changed once the build is over; the rest remains)

### Pass the Person's Choice to Every Phase

A checkbox does nothing by itself. It becomes a sentence in what Kiln asks of each phase, in the words a person would use, and the method does the rest.

- [ ] **AC-PASS-01 — A phase is asked in plain words to skip each step that is off.** When Kiln starts an implementation phase while an optional step is off, what it asks of the session includes a request, in ordinary words and as the person's own choice, to skip that step, naming each one. The request uses no option or syntax special to Kiln: it reads as a person could have typed it when running the method by hand. No other session Kiln starts carries it: not preflight, a requirements stage, an audit, a session of test fixes or the pull request session.
  - Replaces in part: AC-RUN-03 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a phase's session is also asked to skip each optional step that is off; the rest remains)

- [ ] **AC-PASS-02 — With every step on, Kiln says nothing about skipping.** A phase started while all three steps are on gets exactly what it gets today, with no mention of skipping or of running every step.

- [ ] **AC-PASS-03 — A phase keeps the steps it started with.** A phase takes the checkboxes as they stand when Kiln first starts it. Every later session Kiln starts for that phase, after a stop, a reply, a pause, a usage limit or a move to another account, carries the same request, whatever the checkboxes say by then. The fresh-session prompt Kiln offers for the phase, for a person who takes it over in a terminal, carries the same request.
  - Replaces in part: AC-STOP-06 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-RECOVER-02 in `docs/prds/kiln-codex-support/kiln-codex-support-prd.md` (the fresh-session prompt offered for a phase carries its skip request; the rest remains)

### Show What Was Skipped

The owner's test for this change is on the screen: a step that was turned off never runs, and if a session runs it anyway, the page shows that. Kiln meets it wherever it can see a phase's steps, and a person watching a phase, or reading the plan later, sees what each phase left out.

- [ ] **AC-SHOW-01 — A skipped step shows as skipped while its phase runs.** On the current phase's card, each step the phase skips is struck through and marked **skipped** from the moment the phase starts, and is never shown as waiting or finished. The Progress list on the phase's details page shows the same, saying the step was turned off in the PRD's settings in place of what would start it. This holds on every agent, whatever Kiln records of a phase's steps there.
  - Replaces in part: AC-WATCH-04 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a step the phase skips shows as skipped, not unreached; the rest remains)
  - Replaces in part: AC-VIEW-03 in `docs/prds/kiln-codex-support/kiln-codex-support-prd.md` (a step the phase skips shows as skipped, not unobserved; the rest remains)

- [ ] **AC-SHOW-02 — A step that runs anyway shows that it ran.** On an agent where Kiln records a phase's progress steps, Claude Code and Codex, if a session runs any of the three steps in a phase asked to skip it, that step shows as started, with the time, like any other, marked **asked to skip**, and the phase no longer skips it. On Cursor, where Kiln records none, a skipped step stays shown as skipped (STEPS-005). Kiln does not stop the run, message the session or change whether the phase counts as done because the step ran.
  - Superseded in part by: AC-RUN-05 in `docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md` (Antigravity CLI is an agent where Kiln records a phase's progress steps, as Claude Code and Codex are; the rest remains).

- [ ] **AC-SHOW-05 — Opening a skipped step's skill for other work is not running that step.** While a phase skips deliverable review or test hardening, a session may still open that step's skill for other work. Kiln shows such a step as run anyway (AC-SHOW-02) only on a sign that tells the full step from that other work, never on its skill opening alone; finding that sign is for the technical design (STEPS-004). A skipped refactor pass, whose skill opens for nothing else, shows as run anyway once its skill opens. One case is accepted as showing a review that is not the phase's own: when a phase first applies stakeholder feedback that amends its PRD, the full deliverable review that checks the amended PRD shows as Deliverable review run anyway.
  - Replaces in part: AC-WATCH-04 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-VIEW-03 in `docs/prds/kiln-codex-support/kiln-codex-support-prd.md` (in a phase asked to skip deliverable review or test hardening, that step's skill opening alone does not start the step, and the full deliverable review checking a PRD amended by stakeholder feedback the phase first applies shows as its Deliverable review run anyway; the rest remains)
  - Added in refinement.

- [ ] **AC-SHOW-03 — Each phase's row in the plan says what it skips.** Wherever a run's pages show the plan, before Start, while the run goes on and once it has finished, each implementation phase's row has one line naming the optional steps it skips and any it ran though asked to skip, as the table says. A phase not yet started names the steps that are off now. A row with nothing to name has no such line.

  | The phase | Its line reads, for example |
  |---|---|
  | Has finished | Skipped test hardening and the refactor pass |
  | Is under way | Skipping test hardening and the refactor pass |
  | Has not started | Will skip test hardening and the refactor pass |
  | Ran a step it was asked to skip | Deliverable review ran, though this phase was asked to skip it |

- [ ] **AC-SHOW-04 — The pull request says which steps were skipped.** When any phase of the run skipped a step, each pull request's description names each skipped step and how many of the run's phases skipped it, beside the loops the run used. When no phase skipped a step, the description is as it is today.
  - Replaces in part: AC-LEFT-01 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md` (the description also names each skipped step and how many phases skipped it, beside the loop counts; the rest remains)

### Skip an Audit by Setting Its Loops to 0

The loop limits already say how much auditing a run gets. Zero is now an answer: that audit does not run.

- [ ] **AC-ZERO-01 — Each limit accepts 0.** **Max delivery audit loops** and **Max test audit loops** each take a whole number of 0 or more, wherever they are set: Documents found, a requirements run's screen before Start and its final review, the PRD's settings on a run's pages and `kiln settings`. The default stays 4. During a run a limit follows the rules it has today, so it can be set to 0 only while no run of that audit has started, and raising it from 0 before the pull request session starts brings that audit back.
  - Replaces in part: AC-CHOICE-01 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md` (each limit is a whole number of 0 or more; the rest remains)
  - Superseded in part by: AC-DEFAULTS-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a PRD starts with the person's saved value, and with the value the criterion gives until there is one; the rest remains)

- [ ] **AC-ZERO-02 — An audit whose limit is 0 never runs.** While a limit is 0, Kiln runs no audit of that kind in the run and goes on as it would after that audit passed. Each limit stands alone, as the table says. A delivery audit that would check work a test audit added does not run either.

  | Max delivery audit loops | Max test audit loops | After the last phase closes, Kiln |
  |---|---|---|
  | 0 | 1 or more | Runs the test audit and its work, then opens the pull request |
  | 1 or more | 0 | Runs the delivery audit and its work, then opens the pull request |
  | 0 | 0 | Opens the pull request |

  - Replaces in part: AC-LAST-03 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md` (a kind whose limit is 0 has no audit at all, and Kiln goes on as after its last loop; the rest remains)
  - Replaces in part: AC-AUDIT-01 and AC-TEST-01 in `docs/changes/kiln-completion-audits/kiln-completion-audits-prd.md` (an audit whose limit is 0 never runs, so a completed plan goes on without it; the rest remains)

- [ ] **AC-ZERO-03 — The run's pages say an audit is skipped.** Kiln asks nothing when a limit is set to 0. Each place in the table says the audit is skipped, and the explanation beside the settings says that 0 skips an audit.

  | Where | At a limit of 0 |
  |---|---|
  | Under the limit, in the settings | That the audit is skipped and what is then left unchecked: that every criterion was built, or that the tests would notice a broken criterion |
  | The audit's row in the plan, before Start and after | That the audit is skipped for this PRD, in place of its model, with no Change; once the run has started, its state says skipped too |
  | The loops a run used, in each pull request's description, on the finished page and in `kiln status` | That the audit was skipped, in place of a count, as in "Delivery audit: skipped (max 0). Test audit: 1 loop (max 4)." |

  - Replaces in part: AC-MAX-01 and AC-MAX-02 in `docs/changes/kiln-planned-test-fix-batches/kiln-planned-test-fix-batches-prd.md` (the loops a run used say an audit with a limit of 0 was skipped, and the settings' explanation says 0 skips an audit; the rest remains)
  - Replaces in part: AC-MODELS-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the row of an audit whose limit is 0 says it is skipped in place of its choices; the rest remains)
  - Replaces in part: AC-PICK-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (in a run under way and once it has finished, an audit whose limit is 0 keeps its planned row, which says skipped in place of a model choice; the rest remains)

### A Bot Can Do the Same

A script or a chat bot can see and set what a person can, as for Kiln's other settings.

- [ ] **AC-BOT-01 — `kiln settings` turns each step off and on.** During a run, `kiln settings` can turn each of the three optional steps off or on, with the effect the checkbox has, and accepts 0 for either loop limit. Turning deliverable review off takes effect at once, with no confirming option, and the command's help for it says what the question of AC-STEPS-04 says. Settings chosen before Start stay in the browser, as every other setting for a run not yet started does.
  - Replaces in part: AC-ACT-03 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (the settings control also sets the three optional steps, and a loop limit of 0; the rest remains)

- [ ] **AC-BOT-02 — `kiln status` reports what the pages show.** `kiln status` reports, in text and in its JSON form: which optional steps are on and off, each implementation phase's skipped steps, and any it ran though asked to skip, as its row in the plan names them (AC-SHOW-03), the current phase's steps as AC-SHOW-01 and AC-SHOW-02 show them, and an audit skipped at a limit of 0.

### Explain It Where People Install Kiln

- [ ] **AC-GUIDE-01 — The public guide describes the optional steps and a limit of 0.** Kiln's installation and usage documentation and its command line guide describe the **Each implementation phase runs** section, that every step is on for each PRD until turned off, when a change takes effect, and that a loop limit of 0 skips that audit. They say that a skip request needs the section **Steps the User Can Skip**, added on 5 December 2026, in the implement skill of each agent's copy of the Enso Method, link the method's own update instructions, and warn that an older method may run a skipped step anyway, or skip test hardening together with the full test suite run before the commit.

## Design to Build

The mockups start from a prototype the owner worked through and approved on 2026-12-04. The owner designed one part of it closely and, asked directly, approved two more as drawn. The rest is context: the owner said what shows at a loop limit of 0 is not a screen to design, and everything else was drawn roughly to show where things sit.

**Design.** These are built in the mockups' arrangement, on the screens named:

- The **Each implementation phase runs** section, with its heading, the six steps down a rail in order, the tick and **Always runs** on the fixed steps with the same weight as the optional ones, the checkbox and sentence on each optional step, the dimmer name and the line under a step that is off, the question before deliverable review is skipped, and the line under the steps while a phase is under way: Documents found, and the PRD's settings on a run's pages (mockups 1 to 5); a requirements run's screen before Start and its final review (mockup 7).
- The struck-through steps marked **skipped** on the current phase's step line: the current phase's card (mockup 4).
- The line on a phase's row saying what it skipped, is skipping or will skip: the plan, wherever a run's pages show it (mockups 3 to 5).

**Context.** These stay as Kiln has them, or as Kiln Accounts and Usage builds them:

- On a requirements run's screen before Start and its final review: everything but the section above, which mockup 7 draws only roughly around it.
- On Documents found and a run's page: the header, the current phase's card apart from the step line, the plan apart from the line above, the Models card, the Audit loops settings, the Accounts card, the Pause card and every card the mockups don't draw. How the Audit loops settings and an audit's row in the plan say an audit is skipped at a limit of 0 (mockup 3, and 6 E during a run) is context too: AC-ZERO-03 says what they show.
- The Progress list on a phase's details page (mockup 6 A and B, drawn from the list as built), and the **asked to skip** marks on the current phase's card and the words on a phase's row for a step that ran though asked to skip (mockup 6 B), which the prototype does not draw: AC-SHOW-01 and AC-SHOW-02 say what they show.
- Kiln's colors, type and the style of its controls.

The sentence under each optional step and the line shown once it is off are first drafts: AC-STEPS-01 and AC-STEPS-03 say what they must say, and their exact wording is free to change. Two texts depart from the prototype, which has one line and one question for deliverable review whatever the delivery audit's limit: while no delivery audit can run, Deliverable review's line (mockup 3) and the question (mockup 6 C), both drawn at a limit of 0, say what AC-STEPS-03 and AC-STEPS-04 require instead, in the designed arrangement. Test hardening's line also leaves out the prototype's claim that skipping it saves little while the test audit runs, a claim about time nobody has measured. Every repository, phase, account, percentage, time and commit in the mockups is invented.

## Out of Scope

- A setting for a single phase, or one that covers every PRD.
- One switch that turns several steps off together, such as a fast mode.
- A time estimate on any step.
- A checkbox for the test audit or the delivery audit. Each is skipped only by its loop limit.
- Skipping the build, its tests, the full test suite before the commit, the commit or the push.
- Running a skipped step later to make up for it. An audit that runs afterwards does its usual work and nothing more.
- Any change to the Models card.
- Recording a phase's progress steps in a Cursor session, so that a step run anyway there could show (STEPS-005).
- Checking whether the installed Enso Method can honor a skip request. Kiln asks whatever method is installed, and the guide says what it needs (AC-GUIDE-01).
- Any change to the Enso Method's skills. The implement skills already honor a skip request, in a change made to the method by itself. Having that change published and installed where this is built and proved goes to the technical design's Delivery section, "Before the build".
- Building this before Kiln Accounts and Usage is on the branch this starts from. This change's screens start from that one's, so it goes to the technical design's Delivery section, "Before the build".
