# Kiln Optional Implementation Steps: Business Intent

**Owner:** the product owner · **Started:** 2026-12-04 · **Status:** Approved 2026-12-04
**Prototype:** `kiln-optional-steps-prototype.html` (mock data only), a standalone export of the Claude Design canvas whose sources are in `design-canvas-sources/`. Add `#running` to its address to open on a run under way. It shows what to build; its data and wording are placeholders.

## Why This, Why Now (required)

A PRD run through Kiln takes a long time. "Most of these PRDs that I'm running right now are taking between 25 and 50 hours in total for one PRD, between all of the phases, the delivery audits, and the test audits."

The checks are there for a reason, and sometimes that reason is weaker. "We're doing all this because we're trying to produce reliable software, but sometimes you also just need to move quicker than that, especially when I'm doing things where, let's just say, it's mostly UI changes." "I just want to get it out faster and not wait 30 hours to get it done."

Measured on 110 finished phases on the owner's machine (2026-12-04): test hardening is about half of a phase's time, the build a quarter, deliverable review a tenth and the refactor pass about 7%. Across whole PRDs the test audit is about a fifth of the hours.

## How We Got Here

Every phase runs build, deliverable review, test hardening, commit, refactor pass and push, with no way to leave one out. The closing audits always run, limited only by a loop count of at least 1.

## Where This Is Headed

Not discussed.

## What It Should Do (required)

**In the Enso Method, by hand.** A person asking for an implementation can say which steps to leave out, in ordinary words. "If you were implementing from Claude Code without Kiln, you should be able to say, 'Hey, use the implement from requirement skill, but skip test hardening or whatever.' Even in just some language like that, not with some rigid argument syntax in order to call it, as long as you indicate along with the request that you want to skip one of these, it would honor that." The steps that can be left out are deliverable review, test hardening and the refactor pass: "disable the deliverable review, and/or the test hardening, and/or the refactor pass," and "it would just honor that for you."

**Running every step is the default.** "It should be very clear in the skill that if it doesn't say anything about skipping these, it absolutely should run them all." "Running all of these steps is always the default if not specified otherwise."

**In Kiln.** The checkboxes carry the same request. "These checkboxes are just Kiln's ability to pass along that same kind of information." "All those things should be on by default, but then you can also set a mode where you can disable those."

**The choice covers the whole PRD.** "I think it's easiest just to say if you were going to do this, you would do it for all phases for the entire PRD. I don't think we need to get into the granularity level of setting it per phase."

**The setting belongs to one PRD and nothing else.** "It's just always on a per-PRD basis, and these things should just always be checked off all the time. I don't think we should have any global way to set this. Anytime you start a new PRD, these are all checked off by default, and you should have to come in here and explicitly uncheck it if you want that." ("Checked off" here means ticked: every step on.)

**The checkboxes stay changeable while phases run.** "If it's in the middle of doing phases, I think you should still be able to change these checkboxes, and it would just honor that for any new phase." "The next phase that it starts should honor that setting." The phase under way keeps the steps it started with.

**Each step explains itself.** "Instead of just having deliverable review, test hardening, and refactor with checkboxes (and there's no other information about it), there should probably be something, at least one other sentence."

**Turning off deliverable review asks first.** "If you uncheck that, there should probably be some sort of warning, like, 'Hey, are you sure?'" Asked later whether the warning stays: "we do want that."

**A skipped step shows as skipped while the phase runs.** On the card of the phase under way, "if you had unchecked them, we should have in the UI something that shows how it's going to skip it."

**Zero audit loops is honored.** "If you say 'zero loops' for either delivery audit or test audit, it should honor that and basically skip it if that's what you said." The owner sees this as behavior to capture, not a screen to design.

**The screen.** A section headed **Each implementation phase runs** sits with the PRD's other settings: on Documents found before Start, and in Settings for this PRD while it runs. It lists a phase's six steps in order. Build, Commit and Push carry a tick and "Always runs". Deliverable review, Test hardening and Refactor pass each have a checkbox, one sentence on what the step does and, once off, one line on what skipping costs.

## How It Should Work and Feel

It must not overwhelm. "If people just walk into Kiln and they just see a million things pop out of the Swiss Army knife, they're just like, 'Wow, this is overwhelming, and I don't know how to use this thing, and it's too confusing.' I want to avoid that."

It should look designed. "If we hired a really high-end designer to lay that out, I feel like we would get a better result." The steps that always run have the same weight as the ones with a checkbox.

It is a set of switches, not one mode. "I hate to say, a turbo mode or something like that, but also, it's not like it's an on or off. It's like you should be able to specifically toggle these kinds of settings."

## What Matters Most

The Enso Method change comes first. "The Enso method changes should probably come first." "The method, that can all be made, pushed, and shipped ahead of time for Kiln, because you should be able to work with the method as well." "That could start happening right away."

## What It Is Not

- No setting for each phase.
- No setting for every PRD at once.
- No time estimates on the steps. "It's probably not reasonable to give stats about how many minutes it's going to add because I don't think we know that."
- The test audit is not a checkbox. "These are supposed to be all options in the Implement from Requirements. I don't think we should be turning the test audit into a checkbox here."
- No rigid argument syntax in the method.
- No change to the Models part of the settings. "Maybe not mess with the UI of the models, and just focus this on the 'each phase runs' part."

## Approach

The method's implement skills honor a plainly worded request to skip any of three steps and otherwise run them all. Kiln adds three checkboxes for each PRD, all ticked, that pass the same request to each phase it starts.

## What Good Looks Like (required)

An unticked step never runs, and the run's page shows that. "You would know that it's not working if you can see that it's actually doing that phase."

## Still Open

None.

## What the Prototype Settles (required)

The owner worked through and approved the **Each implementation phase runs** section: its heading, the six steps in order, the tick and "Always runs" on the three fixed steps, the checkbox and sentence on the three optional ones, and the warning before deliverable review is skipped. "Okay, I think this is good now" (2026-12-04).

Shown to the owner and not remarked on in detail: the struck-through steps marked "skipped" on the running phase's step line, the line on each plan row saying what the phase skipped or will skip, and the line shown under Audit loops at 0.

Drawn roughly, only to show where the section sits: the header, the current phase's card, the phase plan, the Models block, Audit loops and the Accounts card. They follow Kiln and the Kiln Accounts and Usage mockups, and nothing there is to be restyled to match this prototype.

## Placeholders in the Prototype

Every phase, account, percentage, time and commit. The sentence under each step and the line shown once it is off are first drafts. "Usually the longest step" under test hardening comes from the measurement above.

## What It Touches

The Enso Method's `implement-from-requirements` and `implement-from-discovery` skills. In Kiln: a PRD's settings, the prompt Kiln gives a phase, the running phase's step line, the phase plan and the audit loop limits.

How the two are delivered, as the owner described it: the method's change is made directly on its main branch and is reviewed by the owner before anything is committed. "The changes for Kiln are different. That's going to run through a PRD that will probably be off of a feature branch in a work tree, cut off the develop branch of Kiln."

Claude's read, not confirmed: this changes something people already run on. The full test suite's commit gate lives inside test hardening today and must still run when that step is skipped. Kiln's rule that the method stands alone is met, since the skill change is useful by hand and Kiln only passes the request along.

## People

The product owner.
