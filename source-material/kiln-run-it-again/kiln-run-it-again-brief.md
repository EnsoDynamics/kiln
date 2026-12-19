# Kiln Run It Again: Business Intent

**Owner:** the product owner · **Started:** 2026-12-19 · **Status:** Approved 2026-12-19
**Prototype:** `kiln-run-it-again-prototype.html` (mock data only). It opens on an audit that ran and exited; open it with `#never-began` for the same page when the session never began. Its Claude Design sources are in `design-canvas-sources/`. It shows what to build; its data and wording are placeholders.

## Why This, Why Now (required)
On 2026-12-18 a real run sat for 22 hours showing "Delivery audit · Auditing · 0m running · 22h 24m waiting" while nothing was running. The audit's session had ended seconds after it started, before Kiln handed it the audit. Kiln recorded nothing, kept showing a spinner, and refused every later instruction, including a settings change and Exit. Restarting Kiln did not help. Getting the run going again took editing Kiln's saved state by hand and then following the "Pick it up yourself" steps in a terminal.

The product owner: "There should definitely be an ability for this to run it again and get itself back on track. It shouldn't rely on me being able to do this. Honestly, I'm the creator of Kiln, and without your help, I wouldn't have known to even have done that. Nobody else is going to get it. Anybody else would just be completely stuck here."

## How We Got Here
What happened, from the run's saved state and the code at the build that was running (the same code is on `develop` today):

1. After starting an agent's process, Kiln looks up the process's start time before sending the prompt, and allows that lookup 5 seconds. The machine was busy and the lookup timed out.
2. On that error Kiln closes the session's input and waits for it to exit. The agent finished its startup, found no prompt, and exited. No conversation ever began.
3. The error path records no end time and no error for the session, shows no stop, and logs nothing. Kiln files the launch as "unknown", which leaves its instruction unsettled.
4. An unsettled instruction blocks every later one as "busy": the settings change, the page's Exit, and Reset. Nothing settles it, on the running Kiln or after a restart.
5. With the launch cleared by hand, Kiln showed "The audit ended before its work was resolved" with only **Check again**, **Pick it up yourself** and **Mark delivery audit complete**. There is no way to have Kiln run the audit again.

Kiln Run Restart already gives a phase Kiln couldn't launch its own page, **Kiln couldn't start Phase N**, with **What Kiln found** and **Start Phase N again**. It left audits out by name: "How a stopped audit or final delivery is shown. Apart from the reset line, those pages keep today's recovery."

## Where This Is Headed
Not discussed.

## What It Should Do (required)
**Kiln tries again on its own, quietly.** When a session ends before Kiln has handed it its work, nothing has been lost, so Kiln starts it again without asking and without a screen of its own. The run page shows the step starting, as it does for any start, and the session's details record that an earlier launch failed and why. The product owner, on a first draft that listed each try: "Does the user even really need to have that visibility into that?" And: it should "get itself back on track. It shouldn't rely on me."

**A stopped audit has one page, whatever stopped it.** The page headed "The audit ended before its work was resolved" is the same whether the session ran for a while and exited or never began at all. Only what it shows as evidence differs: the session's last lines, or what Kiln found when it tried to start it. The product owner: "Is there really a need for a distinction between screens 2 and 3?" A session that never began "just seems like some kind of weird bug", not a different situation for the person.

**The page leads with Kiln running the audit again.** The main card is "Have Kiln run the audit again", with **Run the delivery audit again**. Kiln starts a new session for the same audit in the same worktree and tells it what the earlier session left, so completion phases already added stay and none is added twice. The card shows the audit's work so far, the agent and model with a way to change it, and an optional note for the new session. The product owner: "There should definitely be an ability for this to run it again and get itself back on track."

**Running it yourself stays, one click away, on the same page every time.** The terminal steps are folded under "Or run it yourself in a terminal", in both situations, for when Kiln's own run doesn't work. The product owner: "The whole 'pick it up yourself' process here is kind of confusing. It's good that we have it, but the 'run it again' seemingly would be a better solution for the user." And: "What if that doesn't work? Should we have the 'Pick up where you left off' option somewhere else, even if it's hidden under an expand-collapse kind of thing?" **Check again** and **Mark delivery audit complete** keep today's behavior, and Check again is no longer the page's main button.

**A session that has ended never shows as running.** The run page shows a session as working only while its process is alive. A session that ended, however it ended, shows as stopped with what Kiln knows.

**Nothing can lock the page.** No failed launch leaves Kiln refusing instructions. Exit always works. If Kiln ever does hold an instruction it can't settle, the page says what is holding it and offers the way to clear it. A Kiln started again on a run in that state clears it and carries on.

## How It Should Work and Feel
The product owner: "I want to make sure that the UI/UX is still good too. I don't want it to just be some additional button." Kiln does the recovering wherever it safely can, and each stop page leads with the one action that gets the run going. Claude's read, not confirmed: the audit pages should match the pages phases already have for the same situations, so a person learns one pattern.

## What Matters Most
A person who is not the author of Kiln is never stuck: every stop names what happened and has a button that gets the run going. Claude's read, from the product owner's words above; they gave no separate order of priority.

## What It Is Not
Not discussed.

## Approach
Give a stopped audit one page that leads with Kiln running it again, and put a quiet automatic retry in front of it. Claude's read, not confirmed: Kiln already starts a phase again from its own page, so the engine work is mostly Kiln treating an audit the way it already treats a phase.

## What Good Looks Like (required)
The same failure happens again and the run carries on by itself, with a line on the run page saying it started the audit again. Where it can't, a person who has never seen Kiln's internals gets the run going with one button. Claude's read, from the problem the product owner described; they gave no separate measure.

## Still Open
The product owner approved the design with these three proposed defaults in front of them and did not rule on them separately.

### O1. How many times Kiln tries on its own
- **Why it matters:** too few and a busy machine still stops the run; too many and a real problem takes a long time to surface.
- **Proposed default:** three tries in all, then the stop. The count is not shown while Kiln is trying.

### O2. Which steps get this
- **Why it matters:** the incident was a delivery audit, but the test audit, test fix batches, the preflight and the final delivery start sessions the same way.
- **Proposed default:** the automatic tries, the "never shows as running" rule and the "nothing can lock the page" rule apply to every session Kiln starts. The page applies to the delivery audit and the test audit. Other steps keep today's pages, including the page a phase Kiln couldn't launch already has.

### O3. Run again beside Resume
- **Why it matters:** when the earlier conversation can be reopened, the page already offers Resume. Offering both gives two main buttons.
- **Proposed default:** as for phases, Resume when the conversation can be reopened, and Run the audit again only when it can't.

## What the Prototype Settles (required)
Worked through and approved: the stopped audit's page with Run the delivery audit again as its main action and the terminal steps folded away, once for a session that ran and exited and once for a session that never began. Drawn roughly to place the design: the header, the PRD title block, the side card's checks and the working card after a restart, which keep Kiln's current design.

## Placeholders in the Prototype
The PRD name, repository, phase names, models, times, process numbers, the error text, the session's last lines, and the number of tries.

## What It Touches
Kiln's own code, as read on 2026-12-19:
- Session launch (`src/session/claude-session.ts`, `runSessionProcess`): the start-time lookup and its 5 second limit, and the error path that ends the session without recording its end. The other agents' launch paths need the same check.
- The engine's launch handling (`src/engine/engine.ts`, `runProcessOnce`, `settleSession`, `reconcileControl`, `stoppedCase`): a launch that ended before its prompt was sent counts as not started, is retried, and then stops visibly.
- The control journal (`src/control/commands.ts`): an unsettled instruction must not block Exit, and must be settled by a restart when its process is gone.
- The Needs you page (`view/src/screens/NeedsYou.svelte` and the Start again, What Kiln found and carry-on cards): audits join the cases phases already have.

It amends Kiln Run Restart, which left a stopped audit's page as it was. Claude's read, not confirmed: it changes something people already run on, since it changes how every session is launched and what a stopped audit's page offers.

Delivery, in the product owner's words: "Hopefully it's something that we can do in one session. If you think it's a full change PRD, then I guess it is what it is." And: "We should cut a little work tree and feature branch off `develop` so that we can do this cleanly without touching anything on `develop`." The work is on the branch `feature/kiln-run-it-again`.

## People
The product owner owns it.

## Approval
The product owner, 2026-12-19, on the one-page design: "Okay, I think it looks fine now. Can we capture the HTML and the business intent, and then be able to proceed?"
