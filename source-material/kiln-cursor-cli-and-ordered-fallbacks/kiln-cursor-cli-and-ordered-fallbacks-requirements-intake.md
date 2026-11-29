# Kiln Cursor CLI and Ordered Fallbacks — Requirements Intake

## About This Material

This change extends an existing Kiln workflow. The November 28, 2026 review includes six stakeholder messages, one approved interactive prototype and a design memo containing observed Cursor behavior and proposed rules. The stakeholder approved the revised UI. The memo supplies engineering context, including decisions that the stakeholder has yet to make explicitly.

## Problem and Goals

> We're working on Kiln, Currently, it supports Claude Code and Codex. I would like to add the Cursor CLI as an option to it and be able to select any of the models that the Cursor CLI supports.
>
> — Doug, stakeholder review, message 1

## Decisions

### Where to select models

> The easy path is just to use one model for everything, where you could edit in there. The more complicated place to edit in would be "which model we can use for each phase" or the model defaults, because right now that supports a primary and a fallback.
>
> — Doug, stakeholder review, message 1

### Both fallbacks are optional

> Now that I think of it, I think we actually do want the ability to have a second fallback, so we have to reconfigure things both in the mockup and the design for that.
>
> — Doug, stakeholder review, message 3

> Shouldn't they both be optional? What is this swap fallbacks thing? I'm not sure that I really like that.
>
> — Doug, stakeholder review, message 4

### The approved version uses the revised threshold and the account’s usage

> Okay, well, in the used fallback section, the radio button that's called when the first choice's usage reaches 95% of a limit or whatever, don't we have to word that slightly differently now? And also, you're saying that cursor usage percentage is unavailable. Why? I'm pretty sure the cursor agent has a /usage option. Can you look into that in detail, please?
>
> — Doug, stakeholder review, message 5

> Okay, the mockup looks fine now, so I guess we should start on the requirements.
>
> — Doug, stakeholder review, message 6

Chosen option, wording from the prototype: “When a choice reaches [editable percentage]% of a usage limit”. The approved version adds fallbacks in order, removes either one, and promotes the remaining fallback into the vacant first position.

## Constraints

> Obviously, it should match the existing UI as much as possible.
>
> — Doug, stakeholder review, message 1

> And then, of course, we have to make sure that we have all the proper tests in place so that it fully supports all the functions that we need of the Cursor CLI and whatever ways Cursor is different from Claude Code or Codex.
>
> — Doug, stakeholder review, message 1

## How They Want to Be Asked

> Then just give me the highlights from that about what I need to review before we go on to the next step, which would be doing the PRD refinement.
>
> — Doug, stakeholder review, message 6

## Reference Material

- [Approved HTML prototype](received/reference-only-code-cursor-review/kiln-cursor-cli-prototype.html). Doug chose the version following the usage investigation in message 6. Its toolbar switches among Kiln screens and sample Cursor states.
- [Design and test plan](received/reference-only-code-cursor-review/kiln-cursor-cli-design-plan.md). Codex documented live catalog and usage reads, the existing modes and the evidence still needed for real runs. Proposals about first launch, metering and session controls remain proposals until carried into the PRD or its assumptions.

## Changed Positions

> I don't think we have to have two levels of fallbacks.
>
> — Doug, stakeholder review, message 1

Message 3 explicitly requests the second fallback. Message 4 makes both optional. Message 6 accepts the resulting mockup.

## People

Doug is the product stakeholder who selected the prototype. Codex prepared the mockup and investigated the CLI.

## Left Out

Earlier prototype states were superseded. The local review server and link troubleshooting are delivery details. The standalone prototype is simulated and supplies no proof of a Kiln-managed Cursor run.

## Sources

- [Stakeholder messages](received/2026-11-28-kiln-cursor-cli-stakeholder-review.txt), November 28, 2026, Doug. Message numbers in this record refer to this file.
- The two artifacts under Reference Material, November 28, 2026, Codex. Each is retained with its provenance.
