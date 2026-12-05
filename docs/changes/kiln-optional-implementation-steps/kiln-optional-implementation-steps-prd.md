# PRD: Kiln Optional Implementation Steps

**Source:** The product owner's requests and decisions on 2026-12-04, and the prototype the owner approved that day.

**Changes:** the settings on Documents found and on a run's pages, the progress steps and the prompt a phase gets from [Kiln v1](../../prds/kiln-v1/kiln-v1-prd.md), the loop limits of [Kiln Deliver When Audit Loops Run Out](../kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md), the wording of a loop count from [Kiln Planned Test Fix Batches](../kiln-planned-test-fix-batches/kiln-planned-test-fix-batches-prd.md), the audits' rows in the plan from [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md), and the settings command of [Kiln Bot Control](../../prds/kiln-bot-control/kiln-bot-control-prd.md).

**Assumptions:** [Kiln Optional Implementation Steps assumptions](kiln-optional-implementation-steps-assumptions.md)

**Review alongside:** the mockups of Documents found [with every step on](mockups/kiln-optional-implementation-steps-1-before-start-every-step-on.html), [asking before deliverable review is skipped](mockups/kiln-optional-implementation-steps-2-before-start-asking-before-deliverable-review-is-skipped.html) and [with every optional step and both audits skipped](mockups/kiln-optional-implementation-steps-3-before-start-every-optional-step-and-both-audits-skipped.html); of a run's page [while a phase skips two steps](mockups/kiln-optional-implementation-steps-4-running-a-phase-that-skips-two-steps.html) and [after a step is turned off during the run](mockups/kiln-optional-implementation-steps-5-running-a-step-turned-off-during-the-run.html); and [other states](mockups/kiln-optional-implementation-steps-6-other-states.html).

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
- A step is **off** when the person has unticked it for this PRD, and a phase **skips** a step when it started while that step was off.

## Acceptance Criteria

### Choose Which Steps Each Phase Runs

The person sees what a phase does, in order, and can turn off the three steps that are checks rather than the work itself. Each one says what it is, and what is lost without it.

- [ ] **AC-STEPS-01 — A PRD's settings list a phase's six steps.** A section headed **Each implementation phase runs** shows directly above the **Audit loops** settings wherever a run's pages show them: on Documents found before Start, and in the PRD's settings afterwards. It lists Build, Deliverable review, Test hardening, Commit, Refactor pass and Push, in that order. Build, Commit and Push each carry a tick and **Always runs**, and cannot be changed. Each optional step has a checkbox and one sentence saying what the step does. No step shows an estimate of the time it takes.
  - Replaces in part: AC-START-06 and AC-WATCH-07 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Documents found and the PRD's settings on a run's pages gain this section; the rest remains)

- [ ] **AC-STEPS-02 — Every step is on until the person turns it off for this PRD.** All three checkboxes are ticked for a PRD until the person unticks one, including a PRD whose run began before this change. The choice belongs to one PRD: Kiln has no setting that turns a step off for every PRD, and none for a single phase. It is kept with the PRD's other settings, so it survives a pause, Kiln exiting and an upgrade, carries into a continuation as the audit loop limits do, and goes back to all three ticked when the run is reset (STEPS-003).

- [ ] **AC-STEPS-03 — A step that is off says what skipping it costs.** While an optional step is off, one line under its sentence says it is skipped and what the table says, which follows the audit loop limits as they stand (AC-ZERO-01).

  | Step that is off | Its line says |
  |---|---|
  | Deliverable review, while the delivery audit will run | A missed criterion is first caught by the delivery audit after the last phase |
  | Deliverable review, while Max delivery audit loops is 0 | Nothing in this run checks the build against its acceptance criteria |
  | Test hardening, while the test audit will run | The test audit after the last phase finds the gaps and fixes them then, so skipping saves little unless that audit is skipped too |
  | Test hardening, while Max test audit loops is 0 | Each phase still writes its tests and the full suite must pass before it commits, and nothing strengthens the tests later |
  | Refactor pass | Nothing tidies this code later |

- [ ] **AC-STEPS-04 — Turning off deliverable review asks first.** Unticking Deliverable review opens a question in place, **Skip deliverable review?**, which says that it is the only check inside a phase that the build does what the requirements ask, and what would catch a miss later, as AC-STEPS-03's two rows for it say. **Skip it** turns the step off. **Keep it on** leaves it on, and until one is pressed the step stays on. Ticking it again, and turning the other two steps off or on, take effect at once with no question.

- [ ] **AC-STEPS-05 — The checkboxes can change while Kiln runs.** The person can change any of the three at any time a run's pages show the PRD's settings. A change applies to each implementation phase Kiln starts afterwards, and the phase under way keeps the steps it started with (AC-PASS-03). While a phase is under way, a line under the steps says so and names that phase.
  - Replaces in part: AC-VIEW-08 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the three optional steps can also change between phases; the rest remains)

### Pass the Person's Choice to Every Phase

A checkbox does nothing by itself. It becomes a sentence in what Kiln asks of each phase, in the words a person would use, and the method does the rest.

- [ ] **AC-PASS-01 — A phase is asked in plain words to skip each step that is off.** When Kiln starts an implementation phase while an optional step is off, what it asks of the session includes a request, in ordinary words and as the person's own choice, to skip that step, naming each one. The request uses no option or syntax special to Kiln: it reads as a person could have typed it when running the method by hand. No other session Kiln starts carries it: not preflight, a requirements stage, an audit, a session of test fixes or the pull request session.
  - Replaces in part: AC-RUN-03 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a phase's session is also asked to skip each optional step that is off; the rest remains)

- [ ] **AC-PASS-02 — With every step on, Kiln says nothing about skipping.** A phase started while all three steps are on gets exactly what it gets today, with no mention of skipping or of running every step.

- [ ] **AC-PASS-03 — A phase keeps the steps it started with.** A phase takes the checkboxes as they stand when Kiln first starts it. Every later session Kiln starts for that phase, after a stop, a reply, a pause, a usage limit or a move to another account, carries the same request, whatever the checkboxes say by then.

### Show What Was Skipped

The owner's test for this change is on the screen: a step that was turned off never shows as running. A person watching a phase, or reading the plan later, sees what each phase left out.

- [ ] **AC-SHOW-01 — A skipped step shows as skipped while its phase runs.** On the current phase's card, each step the phase skips is struck through and marked **skipped**, from the moment the phase starts, and is never shown as waiting, current or finished. The Progress list on the phase's details page shows the same, saying the step was turned off in the PRD's settings in place of what would start it. This holds on every agent, including one where Kiln can only say whether a step was observed.
  - Replaces in part: AC-WATCH-04 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a step the phase was asked to skip shows as skipped, not unreached; the rest remains)

- [ ] **AC-SHOW-02 — A step that runs though the phase was asked to skip it says so.** If Kiln sees a session start a step its phase skips, the step shows as started, with the time, like any other, marked **asked to skip**, and the phase's row in the plan says the step ran though the phase was asked to skip it. Kiln does not stop the run, message the session or judge the phase by it (STEPS-001). When test hardening is skipped, the method still runs the full test suite before the commit, and loads its test hardening skill to do so. That run alone never shows as test hardening, so seeing the skill start is not by itself the step running.

- [ ] **AC-SHOW-03 — Each phase's row in the plan says what it skips.** Wherever a run's pages show the plan, before Start, while the run goes on and once it has finished, each implementation phase's row has one line naming the optional steps, as the table says. A row with nothing to name has no such line.

  | The phase | Its line reads, for example |
  |---|---|
  | Has finished | Skipped test hardening and the refactor pass |
  | Is under way | Skipping test hardening and the refactor pass |
  | Has not started | Will skip test hardening and the refactor pass, following the checkboxes as they stand now |

- [ ] **AC-SHOW-04 — The pull request says which steps were skipped.** When any phase of the run skipped a step, each pull request's description names each skipped step and how many of the run's phases skipped it, beside the loops the run used. When no phase skipped a step it says nothing about steps (STEPS-002).

### Skip an Audit by Setting Its Loops to 0

The loop limits already say how much auditing a run gets. Zero is now an answer: that audit does not run.

- [ ] **AC-ZERO-01 — Each limit accepts 0.** **Max delivery audit loops** and **Max test audit loops** each take a whole number of 0 or more, wherever they are set: Documents found, the PRD's settings on a run's pages and `kiln settings`. The default stays 4. During a run a limit follows the rules it has today, so it can be set to 0 only while no run of that audit has started, and raising it from 0 before the pull request session starts brings that audit back.
  - Replaces in part: AC-CHOICE-01 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md` (each limit is a whole number of 0 or more; the rest remains)

- [ ] **AC-ZERO-02 — An audit whose limit is 0 never runs.** While a limit is 0, Kiln runs no audit of that kind in the run and goes on as it would after that audit passed. Each limit stands alone, as the table says. A delivery audit that would have checked work a test audit added does not run either.

  | Max delivery audit loops | Max test audit loops | After the last phase closes, Kiln |
  |---|---|---|
  | 0 | 1 or more | Runs the test audit and its work, then opens the pull request |
  | 1 or more | 0 | Runs the delivery audit and its work, then opens the pull request |
  | 0 | 0 | Opens the pull request |

  - Replaces in part: AC-LAST-03 in `docs/changes/kiln-deliver-when-audit-loops-run-out/kiln-deliver-when-audit-loops-run-out-prd.md` (a kind whose limit is 0 has no audit at all, and Kiln goes on as after its last loop; the rest remains)

- [ ] **AC-ZERO-03 — The run's pages say an audit is skipped.** Kiln asks nothing when a limit is set to 0 (ZERO-001). Each place in the table says the audit is skipped, and the explanation beside the settings says that 0 skips an audit.

  | Where | At a limit of 0 |
  |---|---|
  | Under the limit, in the settings | A line saying the audit is skipped and what is then left unchecked: that every criterion was built, or that the tests would notice a broken criterion |
  | The audit's row in the plan, before Start and after | **Skipped for this PRD**, in place of its model, with no Change |
  | The loops a run used, in each pull request's description, on the finished page and in `kiln status` | That the audit was skipped, in place of a count, as in "Delivery audit: skipped (max 0). Test audit: 1 loop (max 4)." |

  - Replaces in part: AC-MAX-01 and AC-MAX-02 in `docs/changes/kiln-planned-test-fix-batches/kiln-planned-test-fix-batches-prd.md` (the loops a run used say an audit with a limit of 0 was skipped, and the settings' explanation says 0 skips an audit; the rest remains)
  - Replaces in part: AC-MODELS-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the row of an audit whose limit is 0 says it is skipped in place of its choices; the rest remains)

### A Bot Can Do the Same

A script or a chat bot can see and set what a person can, as for Kiln's other settings.

- [ ] **AC-BOT-01 — `kiln settings` turns each step off and on.** During a run, `kiln settings` can turn each of the three optional steps off or on, with the effect the checkbox has, and accepts 0 for either loop limit. Turning deliverable review off takes an added confirming option: without it the command changes nothing and prints what the question of AC-STEPS-04 says (BOT-001). Settings chosen before Start stay in the browser, as every other setting for a run not yet started does.
  - Replaces in part: AC-ACT-03 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (the settings control also sets the three optional steps, and a loop limit of 0; the rest remains)

- [ ] **AC-BOT-02 — `kiln status` reports what the pages show.** `kiln status` reports, in text and in its JSON form: which optional steps are on and off, each implementation phase's skipped steps as AC-SHOW-03 gives them, the current phase's steps as AC-SHOW-01 and AC-SHOW-02 show them, and an audit skipped at a limit of 0.

### Explain It Where People Install Kiln

- [ ] **AC-GUIDE-01 — The public guide describes the optional steps and a limit of 0.** Kiln's installation and usage documentation and its command line guide describe the **Each implementation phase runs** section, that every step is on for each PRD until turned off, when a change takes effect, and that a loop limit of 0 skips that audit. They name the Enso Method release a skip request needs, and say that with an older one a phase may run the step anyway (METHOD-001).

## Design to Build

The mockups start from a prototype the owner worked through and approved on 2026-12-04. The owner designed one part of it closely, saw three more without remarking on them in detail, and had the rest drawn roughly to show where the section sits.

**Design.** These are built in the mockups' arrangement, on the screens named:

- The **Each implementation phase runs** section, with its heading, the six steps down a rail in order, the tick and **Always runs** on the fixed steps with the same weight as the optional ones, the checkbox and sentence on each optional step, the line under a step that is off, and the question before deliverable review is skipped: Documents found, and the PRD's settings on a run's pages (mockups 1 to 5, and 6 C).
- The struck-through steps marked **skipped** on the current phase's step line: the current phase's card (mockup 4) (DESIGN-001).
- The line on a phase's row saying what it skipped, is skipping or will skip: the plan, wherever a run's pages show it (mockups 3 to 5) (DESIGN-001).
- The line under an audit loop limit of 0: the Audit loops settings (mockup 3) (DESIGN-001).

**Context.** These stay as Kiln has them, or as Kiln Accounts and Usage builds them:

- On Documents found and a run's page: the header, the current phase's card apart from the step line, the plan apart from the line above and an audit's row at a limit of 0, the Models card, the rest of the Audit loops settings, the Accounts card, the Pause card and every card the mockups don't draw.
- The Progress list on a phase's details page, apart from how a skipped step and a step marked **asked to skip** read (mockup 6 A and B, drawn from the list as built).
- Kiln's colors, type and the style of its controls.

The sentence under each optional step and the line shown once it is off are first drafts. They say what the build must say (AC-STEPS-01, AC-STEPS-03), and their exact wording is free to change. Every repository, phase, account, percentage, time and commit in the mockups is invented.

## Out of Scope

- A setting for a single phase, or one that covers every PRD.
- One switch that turns several steps off together, such as a fast mode.
- A time estimate on any step.
- A checkbox for the test audit or the delivery audit. Each is skipped only by its loop limit.
- Skipping the build, its tests, the full test suite before the commit, the commit or the push.
- Running a skipped step later to make up for it. An audit that runs afterwards does its usual work and nothing more.
- Any change to the Models card.
- Checking which Enso Method release is installed (METHOD-001).
- Any change to the Enso Method's skills. The implement skills already honor a skip request, in a change made to the method by itself. Having that release published and installed where this is built and proved goes to the technical design's Delivery section, "Before the build".
- Building this before Kiln Accounts and Usage is on the branch this starts from. This change's screens start from that one's, so it goes to the technical design's Delivery section, "Before the build".
