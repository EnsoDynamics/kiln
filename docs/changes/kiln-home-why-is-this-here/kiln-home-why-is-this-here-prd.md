# PRD: Kiln Home Why Is This Here

**Source:** The product owner's report on 2026-12-11 after finding finished-looking work on the home screen, and the prototype the owner approved on 2026-12-11.

**Review alongside:** [the home screen](mockups/kiln-home-why-is-this-here-home-screen.html), one page to click through. Add `#why-open`, `#prompt-shown`, `#copied`, `#copy-failed` or `#not-ready-open` to its address to open on that state.

## Summary

Lines under Idle, Ready to start and Not ready yet get a **Why is this here?** button. It opens a panel under the line that says, in one sentence, why Kiln put the line in that group, and lists the facts Kiln read that led there. Below that, the panel offers a prompt to copy and paste into a new agent session. The agent checks the repository to find where the work really stands, says whether Kiln has it right, and proposes a fix to the repository only for the user to approve.

## Business Context

Kiln places every line from what the repository holds: its documents, their branches, the marks the method leaves and the folder names. When the repository is out of step with the work, the line is in the wrong place. A change whose branch was never merged sits under Idle waiting for a stakeholder review, and a brief whose PRD was written and built under another name sits under Ready to start. The owner found both, believed them finished, and could not tell why they were there.

Today a user in that position can set the line aside, which hides it for good without explaining or fixing anything, or fix the repository by hand, which takes knowledge of Kiln's placement and the Enso Method's conventions that most users don't have. The owner wants this handled the way a user without that knowledge would need it handled: the home screen says why, and hands the question to an agent with everything it needs.

Terms used below:

- A **line** is one piece of work on the home screen, in one **group** such as Idle.
- The **panel** is what **Why is this here?** opens under its line.
- The **prompt** is the text the panel copies, for the user to paste into an agent session.
- The **shared branch** is the branch new work is cut from, such as `develop`.

## Acceptance Criteria

### Offer the question where Kiln worked the answer out

The button appears where a line's place is Kiln's own reading of the repository, so it can be wrong. Where the line reports something Kiln is doing, something a run stopped to ask, or the user's own choice, there is nothing to question.

- [ ] **AC-WHY-01 — Lines Kiln placed from the repository carry the button.** Every line under Idle, Ready to start and Not ready yet has a **Why is this here?** button among its buttons, before **Set aside**. Lines under Needs you, Working now, Finished and Set aside have none.
- [ ] **AC-WHY-02 — The button opens and closes the panel.** Pressing it opens the panel directly under the line's track; pressing it again, or the panel's close button, closes it. While the panel is open the button looks pressed and says so to assistive technology.
- [ ] **AC-WHY-03 — The panel survives the home screen's updates.** An open panel stays open, with the prompt shown or hidden and the copy confirmation as the user left them, while the home screen updates itself. Its sentence, facts and prompt follow the line's latest state. When the line moves to a group without the button, the panel closes.

### Say why the line is where it is

The first part of the panel answers the user's question directly, in Kiln's own terms, before any agent is involved.

- [ ] **AC-WHY-04 — The panel names the reason and the facts behind it.** The panel's first part is headed **Why it's under {group}**. Under the heading, one sentence says what placed the line there, and a list gives the facts Kiln read that the placement rests on, as the table says. Every fact listed is one Kiln read for this line; none is general advice.

  | The line | The sentence says | The facts include |
  |---|---|---|
  | Idle, with work left and no run working on it | What the track shows done and that the next step has not started | Where its documents are and on which branch; whether that branch is merged into the shared branch; what is marked done, such as "Phases 1 to 14 have a Closed line"; its next step; when its documents last changed |
  | Idle, with a run that is paused, held or can't be read | That its run is in that state | The same facts, and the run's state in the words its line shows |
  | Ready to start | That Kiln found source material and no PRD written from it | Where the brief or intake record is and on which branch; that Kiln links source material to its PRD by the folder's name, or by the Kiln run started from it; that no PRD, change or initiative of that name is on any branch and no Kiln run started from it |
  | Not ready yet | What keeps it from being ready, as the line's own next step says it | Where the material is; which of these holds: not committed on the shared branch, only on origin, its intake not finished, or the shared branch unknown |

### Hand the question to an agent

The panel's second part is for a user who thinks Kiln has it wrong: it gives them a prompt any agent can act on, and Kiln itself changes nothing.

- [ ] **AC-ASK-01 — The panel offers a prompt to copy.** Under the reason, the panel's second part is headed **Already done, or further along than this?**, says in one sentence that an agent can check the documents, the git history and every branch, say where the work really stands and, once the user agrees, fix what makes Kiln show it wrong, and offers **Copy a prompt for an agent**.
- [ ] **AC-ASK-02 — Copying confirms and says where to paste.** Once the prompt is copied, the button shows a check mark and reads **Copied**, and a line beside it says to paste it into a new Claude Code, Codex or Cursor session in the repository's folder, giving that folder's path.
- [ ] **AC-ASK-03 — A refused copy still gets the prompt to the user.** When the browser refuses to copy, the panel says Kiln couldn't copy it, shows the prompt, and the user can select it there.
- [ ] **AC-ASK-04 — The prompt can be read before copying.** **Show the prompt** opens the prompt in a box headed **Prompt**, with its own **Copy** button, and becomes **Hide the prompt**. The box shows the whole prompt with its line breaks. Both copy buttons copy the same text, and copying with either shows **Copied** on both.
- [ ] **AC-ASK-05 — The prompt says what Kiln shows and asks for a check before any change.** The prompt says the user thinks the work may be done or further along, and that nothing is to change until the user says so. It gives the line's title; the repository's name, its folder's path and its shared branch; the group; the line's next step as the line shows it; where its documents are; its branch and whether that branch is merged into the shared branch; the panel's sentence and facts; and the Kiln version that placed it. It then asks the agent, in order: first, reading only, to check the documents, the git history and every branch, local and on origin, for whether the work was already written, built or merged, under this name or another; then to say in a few lines where it really stands and whether Kiln has it right; and, if Kiln has it wrong, to say what in the repository would make Kiln show it correctly by the Enso Method's conventions, and to change, commit, merge or delete nothing until the user says so.
- [ ] **AC-ASK-06 — The prompt stands on its own.** Everything the agent needs about the line is in the prompt. It asks the agent to read nothing but the repository, so it works for a user without Kiln's source code and with no skill installed for it.
- [ ] **AC-ASK-07 — Asking changes nothing.** Opening the panel, showing the prompt and copying it change nothing in the repository or in Kiln's own records, and start no session.

### Describe it in the guide

- [ ] **AC-GUIDE-01 — The guides describe the button as built.** The README's description of the home screen's buttons, and the changelog's Unreleased entry, describe **Why is this here?**: which groups have it, what the panel says, and what the prompt asks an agent to do.

## Design to Build

The mockup starts from the prototype the owner approved on 2026-12-11. The parts on the design list are built in the mockup's arrangement on the home screen. Everything else stays as Kiln has it.

**Design list**, all on the home screen:

- The **Why is this here?** button, its icon, its pressed look, and its place among a line's buttons.
- The panel under the line: its first part with the heading, sentence and facts; its second part with the heading, sentence, **Copy a prompt for an agent**, the paste line, the copy-failed line and **Show the prompt**; and its close button.
- The prompt box with its **Prompt** header and **Copy** button.

**Context**, drawn only to show where the design sits:

- The rest of the home screen: the top bar, the heading, the group headings, the lines' titles, summaries, facts, next-step lines and tracks, the Finished list, and Kiln's own colors, type and button styles.
- The lines themselves. Kiln Cursor CLI and Ordered Fallbacks, Kiln delivery check recovery and Kiln Optional Implementation Steps: Business Intent are real lines as the owner found them; Kiln Usage Limit Recovery is real work drawn in an invented working state, and Kiln Run History Export is invented. Their sentences, facts and prompts are samples, and the folder path in the prompt stands for the repository's own.

The mockup departs from the approved prototype only by adding states it did not draw: a Working now line without the button, a Not ready yet line with it, and the copy-failed state.

## Out of Scope

- Any change to which group a line is in, or to how Kiln reads the repository to place it.
- Kiln starting an agent session itself, or acting on what the agent finds.
- A skill for the check, in the Enso Method or in Kiln.
- The command that lists the home screen's lines: it gives no reason or prompt.
- A "this is already done" button. **Set aside** stays as it is.
- Any change to what Open, Review and start, Set aside, Put back, Fetch, Exit Kiln and Bring in something new do.
