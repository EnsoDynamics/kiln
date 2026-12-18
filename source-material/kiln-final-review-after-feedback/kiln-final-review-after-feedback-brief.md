# Kiln Final Review, After Your Feedback: Business Intent

**Owner:** the product owner · **Started:** 2026-12-18 · **Status:** Approved 2026-12-18
**Prototype:** `kiln-final-review-after-feedback-prototype.html` (mock data only; open it with `#working` to start on the second screen), exported from the Claude Design canvas https://claude.ai/artifact/StrWqDEeATUW6WwZJLwo34, sources in `design-canvas-sources/`. It shows what to build; its data and wording are placeholders.

## Why This, Why Now (required)
At the final review, Send feedback gives no say in what happens next, and the screen doesn't make it clear. Today Kiln always comes back to the final review after working the feedback in (Kiln Requirements Stages AC-FINAL-03), so a person who sends definitive answers and walks away returns to a screen waiting on them while the build could have been running. In the product owner's words: "If it's going to update this and then be back here like 15 minutes later, then it's going to waste a lot of time that it could have been implementing." And: "I don't even know what the feedback, what the expected functionality is. I'm not sure what it will do."

## How We Got Here
The early review already has a choice for this: "Stop here again once my feedback is in", off by default. The product owner: "The early stakeholder review had some sort of checkbox for that." The final review has none.

## Where This Is Headed
Not discussed.

## What It Should Do (required)
At the final review, under the feedback box, the person picks what happens once the feedback is worked in: **Show me this review again** (today's behavior) or **Start the build**. The Send button names the choice: "Send feedback" or "Send feedback and start the build". While the feedback session runs, its card says what comes next and offers one button to switch ("Stop at the final review instead" / "Start the build instead"), so the person can change their mind before it finishes. **Show me this review again** is selected by default. If the feedback changes the phase plan, a build the person chose to start still starts, on the plan as it then stands. Both of these were drawn as proposed defaults and approved with the design; the product owner did not rule on them separately. With Start the build chosen, the build runs the phase plan as the feedback leaves it, on the models and settings on the screen; if the build can't start (a start check fails), Kiln stops at the final review and says why, as a refused Start the build does today. The Nothing to change card beside it stays, paired with Something to change, but its button names the goal rather than a place to scroll: "Check the plan and start the build" takes the person to the phase plan and the one Start the build button. The product owner, 2026-12-18: "The whole point of going to the phase plan is that you're reviewing that in order to start the build."

## How It Should Work and Feel
The product owner: "I would rather there be some sort of similar checkbox there... I don't know if that's a checkbox or some other UI/UX way of doing it." Both outcomes are spelled out on screen so nobody has to guess what Send does. Claude's read, not confirmed: a pair of choices rather than one checkbox, because here the person needs to see both outcomes; the early review's checkbox stays as it is.

## What Matters Most
Not discussed.

## What It Is Not
The product owner: "I'm hoping that this is a very targeted, surgical thing."

## Approach
Not discussed.

## What Good Looks Like (required)
A person sends definitive feedback at the final review, walks away, and comes back to a build in progress instead of the review waiting for them (the product owner: "I'm doing this and then I'm going away for a while"). Claude's read, from the problem the product owner described; they gave no separate measure.

## Still Open
None.

## What the Prototype Settles (required)
Worked through and approved: the "Once it's worked in" choice and the Send button that names it, the working card with its switch button, and the Nothing to change card's wording. Drawn roughly to place the design: the header, the two review pages, the phase plan and the delivery panel, which keep Kiln's current design.

## Placeholders in the Prototype
The PRD name, repository, phase names, models, times and feedback text.

## What It Touches
Kiln's final review screen, the feedback route and command (today `stopAgain` is refused outside the early review), and the requirements driver after a feedback session. Claude's read, not confirmed: it changes something people already run on, and it amends AC-STAGE-06 ("No setting and no command given earlier starts the build"): the choice is made at the final review itself, by the person, so the rule's purpose holds, but its wording needs an amendment.

Delivery, in the product owner's words: "I would prefer to not do a change PRD if we're reasonably confident that we can do it in one session." Any code change is made on a new feature branch in a worktree cut from `develop`.

## People
The product owner owns it.

## Approval
The product owner, 2026-12-18: "Okay, I think this is good now... we can basically wrap up this portion of it."
