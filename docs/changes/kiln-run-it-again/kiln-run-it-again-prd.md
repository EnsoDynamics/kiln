# PRD: Kiln Run It Again

**Source:** The product owner's report of a run that sat for 22 hours on 2026-12-18 showing an audit as running when nothing was, and the design the owner approved on 2026-12-19.

**Changes:** when Kiln launches a session again by itself and what starts a session after a stop ([Kiln v1](../../prds/kiln-v1/kiln-v1-prd.md), [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md), [Kiln Build Preflight](../kiln-build-preflight/kiln-build-preflight-prd.md), [Kiln Completion Audits](../kiln-completion-audits/kiln-completion-audits-prd.md), [Kiln Method-Neutral Completion Audits](../kiln-method-neutral-audits/kiln-method-neutral-audits-prd.md), [Kiln After Delivery](../kiln-after-delivery/kiln-after-delivery-prd.md)), how a stopped audit's page is laid out and what it offers ([Kiln Run Restart](../kiln-run-restart/kiln-run-restart-prd.md), [Kiln Multi-Repo Delivery](../kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md)), what an audit already started runs on and which account it uses ([Kiln Phase Model Tiers](../kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md), [Kiln Cursor CLI and Ordered Fallbacks](../kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md), [Kiln Accounts and Usage](../kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md)), and when a command's unknown result is settled and which commands a started run has ([Kiln Bot Control](../../prds/kiln-bot-control/kiln-bot-control-prd.md)).

**Assumptions:** [Kiln Run It Again assumptions](kiln-run-it-again-assumptions.md)

**Review alongside:** [the mockups](mockups/kiln-run-it-again.html), eight numbered states on one page: a stopped audit's page (1 to 5), the run page after the audit starts again (6), a session's details (7), and an instruction Kiln can't settle (8).

## Summary

Kiln gets a run going again without needing someone who knows how Kiln works inside. When a session ends before Kiln has handed it its work, Kiln starts it again by itself. A session that has ended never shows as running, and no failed launch can leave Kiln refusing instructions. When a delivery audit or test audit does stop, its page leads with one button that has Kiln run the audit again, and the terminal steps stay one click away.

## Business Context

On 2026-12-18 a real run showed "Delivery audit · Auditing · 0m running · 22h 24m waiting" for 22 hours while nothing was running. The audit's session had ended seconds after it started, before Kiln handed it the audit: the computer was busy, a check Kiln makes on a new process took too long, and Kiln gave up on the launch. Kiln recorded no end for the session, kept showing a spinner, and from then on refused every instruction, including a settings change and Exit. Restarting Kiln changed nothing.

Getting the run going took editing Kiln's saved state by hand. The page that then appeared, **The audit ended before its work was resolved.**, offered **Check again**, terminal steps under **Pick it up yourself**, and **Mark delivery audit complete**. Nothing on it had Kiln run the audit again. The owner, who wrote Kiln, could not have recovered the run without help, and nobody else would have had a way forward at all.

Kiln exists so that a person does not supervise agent sessions one at a time. A launch that fails before any work is handed over has lost nothing, so Kiln should recover from it without a person. Where Kiln can't recover, the page should say what happened and lead with the one button that gets the run going. [Kiln Run Restart](../kiln-run-restart/kiln-run-restart-prd.md) did this for a stopped phase and left audits out by name; this change brings them in.

## Acceptance Criteria

### Start a Session Again When It Never Got Its Work

Sometimes a session's process fails to start, or ends before the conversation begins. Kiln had handed it nothing, so Kiln starts it again by itself and the person sees an ordinary start.

A launch **ended before it began** when the agent's process didn't start, or ended, before the session had its prompt and began a conversation.

- [ ] **AC-RETRY-01 — Kiln launches a session again when it ended before it began.** This holds for every session Kiln starts (SCOPE-001): a phase, a requirements stage, the preflight, an audit, a batch of test fixes, the final delivery, a merge and a push of the plan, whether the launch opens a new session or reopens a saved conversation. Kiln launches it again without asking, for the same step, on the same agent, model and effort, in the same worktree, with the same prompt, once the earlier process is gone. It makes up to three launches in all, and records no stop while one is left. A launch that ends for a cause Kiln already handles keeps that handling and is not launched again under this rule: a usage limit, a billing hold, an agent that isn't installed or signed in, and any definitive provider refusal of the model, its settings or account access—whether it moves Kiln to the next fallback choice or stops the step because no fallback remains.
  - Replaces in part: AC-FALLBACK-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (quiet tries keep the same choice throughout the series).
  - Replaces in part: AC-STOP-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a launch that ended before it began is launched again before any stop).
  - Replaces in part: AC-LOOP-04 in `docs/changes/kiln-completion-audits/kiln-completion-audits-prd.md` (an audit session that ended before it began is launched again by Kiln; one that began and ended without completing its audit is still a stop).
  - Replaces in part: AC-MERGE-06 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (a merge or push session that ended before it began is launched again; one that began is still never replaced by a fresh session).
  - Replaces in part: AC-NEUTRAL-03 in `docs/changes/kiln-method-neutral-audits/kiln-method-neutral-audits-prd.md` (an audit session that ended before it began is launched again before stopping at Needs you; one that began and ended without a readable report is still Needs you, never an automatic rerun).
  - Replaces in part: AC-PICK-06 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (when the agent didn't run because a launch ended before it began, Kiln launches it again up to three launches in all before stopping).
  - Replaces in part: AC-PREFLIGHT-06 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (a preflight launch that ended before it began is launched again up to three launches in all before finishing as No report).
  - Replaces in part: AC-PR-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a pull-request session whose launch ended before it began is launched again before going to Needs you).
  - Replaces in part: AC-STAGE-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a requirements stage launch that ended before it began is launched again before going to Needs you).
- [ ] **AC-RETRY-02 — Kiln's own tries are quiet, and the session's details record them.** While Kiln is trying, the run page shows the step starting as it does for any start, with no count of tries, no notice and no page of its own. The one exception is a failed launch that left a process still running. Until that process has gone, the step shows as a session Kiln can't confirm, with what is left as the reason, and Kiln launches again once it has gone. Once a launch begins its conversation, the session's details record each earlier launch that ended before it began, when, and what Kiln found. They say so on the Session card in the step's details and in `kiln status --detail full`.
  - Replaces in part: AC-PR-05 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a pull-request session that was launched again shows Details on its row, which that criterion's table leaves out; the rest remains).
  - Replaces in part: AC-WATCH-01 and AC-WATCH-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (while a failed launch's process is still running, the row and the header show a session Kiln can't confirm, a state those criteria's lists leave out; the rest remains).
  - Replaces in part: AC-PAGE-03 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (the same state for a phase running beside others; the rest remains).
- [ ] **AC-RETRY-03 — When the last launch also ends before it began, Kiln stops and says what it found.** For every step except the preflight, the step stops at Needs you on the page the table names. The page shows what Kiln found on the last launch, and says that Kiln tried again by itself and how many launches ended this way. The stop counts and shows like any other stop: in the header, on the home screen and in `kiln status`. The preflight still does not hold up the run (AC-PREFLIGHT-06 in Kiln Build Preflight): when its third launch also ends before it began, Kiln records all three ended launches, finishes the preflight as **No report** with its Preflight row showing what Kiln found on the last launch and that Kiln tried again by itself and how many launches ended this way, and goes on to the activity the preflight came before.

  | The step | Its page |
  |---|---|
  | A delivery audit or a test audit | The stopped audit's page (AC-PAGE-01) |
  | A phase | The stopped phase's page (AC-CASE-01 and AC-CASE-04 in Kiln Run Restart): **Kiln couldn't start Phase N.** when no conversation has begun, or the phase's stopped headline with **What Kiln found** above the earlier conversation when one has |
  | Any other step (except the preflight) | The page that step has today when its session couldn't be launched |

  - Replaces in part: AC-PICK-06 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (when a delivery audit or test audit stops because its launches ended before beginning, it lands on the stopped audit's page).
  - Replaces in part: AC-CASE-04 and AC-LOOK-01 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` (when Kiln's own launches all ended before beginning, the stopped phase's page also says Kiln tried again by itself and how many launches ended this way).
  - Replaces in part: AC-PREFLIGHT-06 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md` (when all three preflight launches ended before beginning, the Preflight row's reason also says Kiln tried again by itself and how many launches ended this way, and the run still goes on without stopping at Needs you).
  - Superseded in part by: AC-STOP-05 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a card on the run page in place of a page of its own, with the terminal command in view on it; the rest remains).

- [ ] **AC-RETRY-04 — Every launch that ended before it began is recorded as ended.** Kiln saves when it ended and what Kiln found, whichever agent it was and whatever went wrong, and no agent process is left behind from it.

### Show a Session as Working Only While It Is

On 2026-12-18 the page showed an audit as running for 22 hours after its session had ended. A person should be able to trust that a spinner means something is running.

- [ ] **AC-LIVE-01 — A step shows as working only while its session is being started or its process is alive.** This covers the run page, the home screen and `kiln status`: the spinner, the word for what the step is doing, such as Auditing, and its running time. Once the process has ended, however it ended and whether or not Kiln saw it end, the step shows what follows from that: done, the next step, a wait, or a stop at Needs you with what Kiln knows. A page that is already open changes without a reload and without the person doing anything.
- [ ] **AC-LIVE-02 — A Kiln that is started again checks before it shows anything as working.** When Kiln is started on a run whose saved record says a session is running, it checks that session's process first. One that is gone is recorded as ended, and the run shows where it stands by today's rules for a session that was interrupted or ended. No page shows a session as working from the saved record alone.

### Never Let a Stuck Instruction Lock the Page

An **instruction** is anything Kiln is told to do for a run: a button pressed, a bot's command, or a step Kiln gives itself, such as starting the next session. Kiln takes one instruction that changes a run at a time, so one whose result Kiln doesn't know holds back every other. On 2026-12-18 a failed launch left such an instruction, and Kiln refused everything after it.

- [ ] **AC-HOLD-01 — A failed launch leaves no instruction held.** When a launch ends before it began, or its session's process ends in any other way, Kiln settles the instruction that started it, as finished or as failed with what Kiln found. Later instructions, such as a settings change, a reply or Reset, are then taken as usual.
  - Replaces in part: AC-ACT-05 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (a result stays unknown only while Kiln can't tell; a launch instruction with no live session process is settled).
- [ ] **AC-HOLD-02 — Exit Kiln is never held back.** **Exit Kiln** in the header and `kiln exit` work as today whatever instruction is held. A held instruction is left for the next start to settle (AC-HOLD-04).
- [ ] **AC-HOLD-03 — A held instruction is named, and Kiln can be told to stop waiting for it.** An instruction whose unknown result holds back other instructions is shown and released as follows:

  - **Card and refusals.** When nothing is running for the held instruction, the run's page shows a card above everything else. The card says which instruction it is, whether it came from this page, the command line or Kiln (UI-003), when it was given, that nothing is running for it, and that Kiln takes no other instruction that changes the run until this one is settled or the card's button is pressed, while Exit Kiln still works. A held Mark complete instruction that already carries a name shows that name beside the command line, and an older saved instruction with no recorded source says source unknown. Any button or command refused meanwhile says which instruction holds it back.
  - **The card says what its button does.** Above its one button, **Stop waiting and check the run**, the card says in ordinary type what pressing it does, so nobody has to press it to find out (UI-002).
  - **What the button does.** Kiln stops waiting for the instruction and records it as not finished, reads the run again (its documents, git and processes) and shows the page for where the run stands. It starts no session, and Kiln does not carry the instruction out again by itself.
  - **When the card doesn't show.** While a session's process is alive for the instruction, the step is working and the card doesn't show. A live message waiting for delivery review (AC-MSG-05 in Kiln Live Session Control) is not a held instruction here and keeps its own review flow.
  - **CLI and bots.** `kiln status` reports the held instruction, and the button has a command with its effect and eligibility, following bot control's rules for changing commands (AC-ACT-04, AC-ACT-05 and AC-CLI-01/02 in Kiln Bot Control).

  - Replaces in part: AC-ACT-05 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (the person or a bot can have Kiln stop waiting for an unknown result that is holding back other instructions when nothing is running for it; live-message delivery review under AC-MSG-05 in Kiln Live Session Control stays unchanged).
  - Replaces in part: AC-ACT-01 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (one more command joins the controls for a run already started).
  - Replaces in part: AC-VIEW-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Stop waiting and check the run joins the browser view's controls).
  - Replaces in part: AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (a run's page shows the held-instruction card above everything else while a held instruction has nothing running for it; the rest of each layout remains).
  - Superseded in part by: AC-STOP-05 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the card stands directly under the bar, not above everything else; the rest remains).
- [ ] **AC-HOLD-04 — A Kiln that is started again settles what it can and carries on.** When Kiln is started on a run with a held instruction (AC-HOLD-03), it settles every instruction whose outcome it can determine from the run's records, git and processes. This includes every session launch that has no live process, whether no process was recorded or its process is gone, settled as AC-HOLD-01 says. When a launch settled this way ended before it began, what happens next depends on who started it:

  | Who started the launch | What Kiln does after settling it |
  |---|---|
  | Kiln, on its own | Counts it as one of AC-RETRY-01's launches. If tries remain, the next try waits behind Kiln's ordinary restart review (or runs immediately with `--resume`); if the third launch ended this way, Kiln records the stop (AC-RETRY-03, or finishes the preflight as **No report** and goes on per AC-PREFLIGHT-06 in Kiln Build Preflight). |
  | A person or bot, from a stop or wait | Returns the run to that stop or wait, rechecked as on any restart, so the person or bot decides. Kiln does not carry the failed instruction out again by itself. |

  After settling what it can, Kiln carries on by today's rules for a run reopened after a restart. Only an instruction whose outcome Kiln still can't determine stays held and shows AC-HOLD-03's card.

### Give a Stopped Audit One Page That Leads With Running It Again

A **stopped audit** is a delivery audit or a test audit whose session has ended, or never began after Kiln's own tries, without the audit being resolved. Today its page leads with Check again and terminal steps. It should lead with Kiln carrying the audit on, and look the same whatever stopped the audit.

This theme changes one page, the Needs you page headed **The audit ended before its work was resolved.** A stop with a page of its own keeps it: a billing hold, an agent that isn't installed or signed in, a usage-limit wait, a hold by Pause now, Pause & take over or a message Kiln isn't sure was delivered, and audit loops that ran out.

- [ ] **AC-PAGE-01 — A stopped audit has one page, whatever stopped it.** The page is headed **The audit ended before its work was resolved.** for a delivery audit and for a test audit, whether the session ran and exited or never began. In both cases the first card shows the checks that failed above the evidence, under **Why Kiln stopped** (preserving AC-WHY-02 in Kiln Home Status and Navigation). Only the line under the headline and the evidence below **Why Kiln stopped** differ, as the table says. When the audit's latest valid report listed items for a person (`AC-ITEM-02` in Kiln Deliver When Audit Loops Run Out), the first card keeps **Kiln needs you for one thing** (or **for N things**) as its heading and lists those items under **Why Kiln stopped**, above the evidence, while the rest of the page follows this stopped-audit layout (including the failed-launch line and **What Kiln found** if a later launch ended before it began).

  | The audit's latest launch | The first card shows |
  |---|---|
  | Began a conversation | Today's line on how the session ended; below **Why Kiln stopped**, its last message or its last lines, and the link to its full output |
  | Ended before it began | A line saying the session ended before it began the audit, how many launches ended this way and that nothing was lost; below **Why Kiln stopped**, **What Kiln found** as a phase Kiln couldn't launch shows it (AC-CASE-04 in Kiln Run Restart), then any earlier conversation's last message. A launch that reopened a conversation and was interrupted before it had its prompt keeps today's line saying how it was interrupted instead, above the same last message |

  - Replaces in part: AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` and AC-SHOW-01 in `docs/changes/kiln-multi-repo-delivery/kiln-multi-repo-delivery-prd.md` (the stopped delivery audit and test audit Needs you pages follow this change's layout and mockups; other Needs you screens remain).
  - Superseded in part by: AC-STOP-05 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a card on the run page in place of a page of its own, with the terminal command in view on it; the rest remains).

- [ ] **AC-PAGE-02 — The page leads with one way for Kiln to carry the audit on.** The main card follows the first row that applies, and when one is shown its button is the page's only solid button. **Check again** also rechecks any provider safety problem and whether the conversation can be reopened, and the page changes its main card when the answer changes, without restarting Kiln.

  | Kiln finds | Main card |
  |---|---|
  | A provider safety problem (unresolved cleanup, unsettled work or ambiguous dispatch for Claude Code, Codex, Cursor CLI or Antigravity CLI), whatever else holds | None: neither **Resume** nor **Have Kiln run the audit again** is offered. Today's safety-problem warning stays, with **Check again** and the folded terminal steps. |
  | The audit's conversation can be reopened (including an unstarted conversation whose model choice still matches, or whose attempt is retained for recovery) | Today's reply card with **Resume**, and no run-again card |
  | No conversation began, the conversation can't be reopened for a reason in AC-CARRY-02's table in Kiln Run Restart, or the audit hasn't started and its model choice changed (AC-PICK-07 in Kiln Phase Model Tiers) | **Have Kiln run the audit again** (AC-PAGE-03) |

  - Replaces in part: AC-PICK-07 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (on this stopped audit page, Resume reopens an available conversation before the model's first response while its model choice still matches or its attempt is retained; changing the choice before the first response still abandons an unretained conversation and switches to **Have Kiln run the audit again**).
  - Superseded in part by: AC-STOP-05 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (a card on the run page in place of a page of its own, with the terminal command in view on it; the rest remains).

- [ ] **AC-PAGE-03 — The run-again card says what Kiln will do and what it starts from.** The card **Have Kiln run the audit again** shows, in this order:

  - a sentence saying Kiln starts a new session for this audit in the same worktree and tells it what the earlier one left when an earlier session began, or starts the audit's session again in the same worktree when none began
  - the audit's work so far
  - the agent, model and effort the new session will run on, with **Change** (AC-PAGE-04)
  - an optional note for the new session
  - the button, **Run the delivery audit again** or **Run the test audit again**
  - when a conversation began and can't be reopened, why—in the words of AC-CARRY-02's table in Kiln Run Restart (UI-001), or that the audit hasn't started and its model choice no longer matches the earlier conversation

  The audit's **work** is the commits the PRD's branches have gained since the audit's first session started, leaving out any that came from the base branch, the completion phases those commits add, the uncommitted files in the PRD's worktrees, and whether the audit's report exists. An audit with none of these shows **Nothing yet**.
- [ ] **AC-PAGE-04 — Change picks what this audit runs on.** **Change** offers the agent, model and effort choices the PRD's Audits choice offers. The new session runs on the one picked, through every launch Kiln makes to start it. Once a session has begun on it, every later session of this audit runs on it too; if none begins, the audit keeps the choice it had, so an earlier conversation, if it has one, can still be reopened. The PRD's Audits choice, and audits that haven't started, stay as they are (MODEL-001).
  - Replaces in part: AC-CHOICE-04 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (a pick on the run-again card binds this audit alone, including when it has already started).
  - Replaces in part: AC-PICK-04 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (a stopped audit that Kiln runs again can run on a different agent, model and effort from the one it started on).
  - Replaces in part: AC-PICK-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (a stopped audit run again on a different choice shows **Running on** that new choice, not the choice it originally started on).
  - Replaces in part: AC-ACCT-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (a stopped audit run again on a different agent uses that agent's account as **In use now** rather than keeping the account it originally started on).
- [ ] **AC-PAGE-05 — Check again and Mark complete stay, and neither is the main button.** The side column keeps **Also checked when Kiln stopped**, **Check again** and **Mark delivery audit complete** or **Mark test audit complete**, each with today's behavior and availability. Neither button is solid.
  - Superseded in part by: AC-STOP-05 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (they are on the audit's card on the run page, and marking the audit done is offered as AC-WAIVE-01 there says; the rest remains).
- [ ] **AC-PAGE-06 — The terminal steps are one click away, in the same place every time.** Below the main card—or below the first card when no main card is shown—every stopped audit's page has a closed section, **Or run it yourself in a terminal**. Opening it shows today's steps in place: the command that opens the same conversation when it can be reopened, otherwise a fresh session with its prompt to copy; then finishing the audit; then coming back to press Check again. The page has no other terminal card.
  - Replaces in part: AC-STOP-05 and AC-STOP-06 in `docs/prds/kiln-v1/kiln-v1-prd.md` (on a stopped audit's page the resume command and the fresh-session prompt sit inside a closed section).
  - Superseded by: AC-STOP-05 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the terminal command is in view on the audit's card).

### Run the Audit Again in a New Session

The new session carries on from what the earlier one left. It does not start the audit over or repeat work already committed.

- [ ] **AC-AGAIN-01 — Running the audit again starts a new session that knows what was left.** The button first checks the audit as Resume does, and goes on from a report Kiln accepts without starting a session. Otherwise it starts a new session for the same audit, in the same worktree and on the same branch, on the card's choice. The session is given the audit's task, the person's note, the earlier session's last message when there is one, and the audit's work (AC-PAGE-03). For a delivery audit, the completion phases already added stay and none is added twice. It is the same audit loop, and the loop count doesn't change. The earlier session stays in the audit's history, and the new one is judged by its report, as any audit session is.
  - Replaces in part: AC-LOOP-04 in `docs/changes/kiln-completion-audits/kiln-completion-audits-prd.md` (the person can have Kiln run a stopped audit again in a new session; Kiln still doesn't do so by itself once the audit has begun).
  - Replaces in part: AC-STOP-08 in `docs/prds/kiln-v1/kiln-v1-prd.md` (another way for a session to start after a stop).
  - Replaces in part: AC-VIEW-02 in `docs/prds/kiln-v1/kiln-v1-prd.md` (Run the audit again joins the browser view's controls).
- [ ] **AC-AGAIN-02 — Starting the session keeps the existing limits.** When **Have Kiln run the audit again** is offered (AC-PAGE-02), its button is unavailable, with the reason, while a session for this PRD is running or billing restrictions would stop a launch (the running and billing limits of AC-CARRY-03 in Kiln Run Restart). A provider safety problem withholds the card altogether (AC-PAGE-02). Pressing the button twice starts one session.
- [ ] **AC-AGAIN-03 — Bots can run the audit again too.** Running the audit again has a command with the button's effect, eligibility and limits, accepted only where the button would be offered. It takes an optional note and an optional agent, model and effort. It follows bot control's rules for changing commands (AC-ACT-04, AC-ACT-05 and AC-CLI-01/02 in Kiln Bot Control), is listed among the controls `kiln status` reports, and neither its name nor its output promises to resume the earlier conversation.
  - Replaces in part: AC-ACT-01 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (one more command joins the controls for a run already started).
  - Replaces in part: AC-STOP-08 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the command that runs a stopped audit again is another way for a session to start after a stop).

## Design to Build

The mockups start from the prototype the owner approved on 2026-12-19. The owner worked through the stopped audit's page, with running the audit again as its main action and the terminal steps folded away, once for a session that ran and exited and once for one that never began. The header, the PRD's title block, the side card's checks and the working card were drawn roughly to place the design. Four states are added that the prototype didn't draw: a stopped test audit (4), a stopped audit whose conversation can be reopened (5), a session's details (7) and an instruction Kiln can't settle (8). The run-again card's line saying why the earlier conversation can't be reopened is added too (UI-001). State 8 was redrawn on 2026-12-21, after a reviewer could not tell what its button, then **Clear it**, would do: the card now says what the button does above it, and the button is **Stop waiting and check the run** (UI-002).

**Design.** These are built in the mockups' arrangement, on a stopped delivery audit's page and a stopped test audit's page (mockups 1 to 5):

- The first card: the headline, the line under it, Why Kiln stopped (above the evidence, keeping AC-WHY-02 in Kiln Home Status and Navigation), the evidence (the session's last lines or message, or What Kiln found followed by any earlier conversation's last message), then the link to full session output when a conversation began (with **Kiln needs you for one thing / N things** and its items list under Why Kiln stopped when the audit's report listed items for a person, keeping AC-ITEM-02).
- The Have Kiln run the audit again card, in the order AC-PAGE-03 gives.
- The closed Or run it yourself in a terminal section under the main card (or under the first card when no main card is shown), and its steps when opened.
- Check again and Mark complete as outline buttons in the side column.

**Context.** These stay as Kiln has them:

- The header, the PRD's title block and its status line, the side card's checks, and every card on the page the mockups don't draw.
- The reply card with Resume (mockup 5) and the run page's working card (mockup 6), which are today's.
- The Session card apart from its new row (mockup 7), and how the held-instruction card (mockup 8) is arranged inside, which follows Kiln's existing cards, except that what its button does is said above the button and not in small print under it (AC-HOLD-03). AC-RETRY-02 and AC-HOLD-03 say what each must show and where it sits.
- Kiln's colors, type and the style of its controls.

Every PRD name, repository, phase, model, time, process number, error text, session line and count of tries in the mockups is invented. The owner approved these labels as drawn: the headline, **Have Kiln run the audit again**, **Run the delivery audit again** and **Or run it yourself in a terminal**. Other wording may change in the build so long as it says the same thing.

## Out of Scope

- A run-again page for any other step. A stopped batch of test fixes, preflight, final delivery, requirements stage, merge or push of the plan keeps today's page (SCOPE-001).
- Offering Run the audit again beside Resume when the conversation can be reopened. The page has one main button, which the stakeholder review confirmed on 2026-12-21.
- Kiln running an audit again by itself once its session has begun. That stays a stop.
- Showing Kiln's own tries while it makes them, or a setting for how many it makes.
- Any change to an Enso Method skill. Kiln's own prompt tells the new session what was left, as the prompt for a session run by hand does today.
