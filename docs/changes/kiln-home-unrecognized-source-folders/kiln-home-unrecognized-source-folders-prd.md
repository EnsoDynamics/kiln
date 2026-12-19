# PRD: Kiln Home Unrecognized Source Folders

**Closed:** 2026-12-11

**Source:** The product owner's report on 2026-12-11 that a folder of source material did not show on the home screen, and the prototype the owner approved that day.

**Review alongside:** [the home screen](mockups/kiln-home-unrecognized-source-folders-home-screen.html), one page to click through. Add `#fix-open` or `#bring-open` to its address to open on that state.

## Summary

A folder under `source-material/` that Kiln can't start from, because nothing in it carries the name Kiln looks for, gets a line under **Not ready yet** instead of being skipped. The line looks different from a normal one: an amber **Needs you** sentence says what's wrong, it has no track, and its button, **See what to fix**, opens a panel under the line. The panel says why Kiln won't start from the folder, lists its files, and gives a command and a complete prompt that has the user's own agent session finish bringing the folder in. Feedback folders stay off the home screen, and the **Bring in something new** panel says so in one changed sentence.

## Business Context

Kiln starts new work from a brief or an intake record, which it finds by name: `{folder}-brief.md` or `{folder}-requirements-intake.md` inside the folder. A folder whose brief has another name is skipped without a word. The owner hit this: the material was in the right place, under a name Kiln didn't recognize, because the session that wrote it never loaded the Enso Method's `requirements-intake` skill. Nothing on the home screen said the folder existed, and the owner wondered whether **Bring in something new**, which is for material not yet in the repository, was the way to fix it.

The owner wants that friction gone for every user, not only fixed for one folder. Kiln keeps its exact names, since the name is how it tells new work from a stakeholder's feedback, so the fix is to show such a folder, say plainly what's wrong, and hand the fix to the user's own agent session. Choosing which file is the brief takes judgment, and sometimes a question to the user, so Kiln changes nothing itself. Kiln tells feedback apart by the same test the Enso Method's `requirements-intake` skill uses to leave feedback out. This reverses the earlier choice to leave such folders off the home screen (HOME-004 in Kiln Requirements Stages), at the owner's request; when this is built, HOME-004 moves to that register's validated assumptions as answered by it.

Terms used below:

- A **line** is one piece of work on the home screen, in one **group** such as Not ready yet.
- A **folder Kiln can't start from** is a folder under `source-material/` that the first criterion below lists.
- The **panel** is what **See what to fix** opens under its line.
- **Needs you**, leading this line, is a label in Kiln's amber, not the Needs you group: the line stays under Not ready yet.
- The **shared branch** is the branch new work is cut from, such as `develop`.

## Acceptance Criteria

### Show folders Kiln can't start from

A folder of source material is never silently missing from the home screen. It is listed one step from ready, and a stakeholder's feedback still stays off.

- [ ] **AC-FOLDER-01 — A folder Kiln can't start from gets a line under Not ready yet.** A folder under `source-material/` gets a line under Not ready yet when it holds none of `{folder}-brief.md`, `{folder}-requirements-intake.md` or a `received/` folder, and is not a feedback folder (AC-FOLDER-02). A folder's files are those Git tracks or would track: files Git ignores don't count, and a folder with no other file is not listed. Kiln counts and lists them from the copy on disk where there is one, otherwise from the branch's copy. Kiln looks for these folders wherever it looks for briefs: the shared branch, the checkout and its worktrees, and every other branch. A folder something was written from stays unlisted, as today (AC-HOME-13, first row). There is no age limit: an old folder is listed like a new one, and **Set aside** hides it as it hides any Not ready yet line (SCOPE-001).
  - Replaces in part: AC-HOME-13 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a folder under `source-material/` holding none of the names Kiln looks for is listed under Not ready yet unless it is feedback, instead of not listed; the rest remains).
- [ ] **AC-FOLDER-02 — Feedback folders stay off the home screen.** A folder is feedback, and not listed, when any row of the table fits.

  | The folder | Example |
  |---|---|
  | Its name ends in `-feedback-` and a date | `source-material/acme-feedback-2026-11-03/` |
  | Its name is `discovery-findings-` and a date | `source-material/discovery-findings-2026-12-04/` |
  | A document under `docs/`, on any branch, names its path | `docs/changes/gift-wrap/gift-wrap-prd.md` mentions `source-material/gift-wrap-handoff-2026-10-19` |

### Make the line look like something to fix

A user glancing down the home screen can tell this line is not normal work waiting to start, and can tell what its button does before pressing it.

- [ ] **AC-FOLDER-03 — The line says what's wrong.** The line's title comes from the folder's name, as other source material's titles do. Its summary reads "In `source-material/`, {n} files, none named as a brief", counting the folder's files ("1 file" for one), with **More** and its facts as every line has them (UI-002). In place of a next step, the line leads with **Needs you** in Kiln's amber and the sentence "One file here is probably the brief, but it isn't named `{folder}-brief.md`, so Kiln won't start from it." The line has no track. AC-FOLDER-05 gives the cases where the line or panel differs.
  - Replaces in part: AC-HOME-03 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (a Not ready yet line may name finishing a folder brought in without the intake skill as its one step left; the rest remains).
  - Replaces in part: AC-NEXT-06, AC-PATH-01 and AC-LINE-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (a line for a folder Kiln can't start from leads with Needs you instead of Next step, carries no track, and shows its summary where source material shows its kind; the rest remains).
  - Superseded in part by: AC-FACTS-01 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (its summary shows where source material now shows its kind, first among its facts, and its facts show without More; AC-FACTS-02 gives another part, and the rest remains).
  - Superseded in part by: AC-FACTS-02 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (it has More only by this rule; AC-FACTS-01 gives another part, and the rest remains).
- [ ] **AC-FOLDER-04 — Its one main button is an amber See what to fix.** Beside **Set aside**, the line's only button is **See what to fix**, filled in Kiln's amber. It has no **Review and start**, no **Open** and no **Why is this here?** (UI-001). AC-FOLDER-05 gives the cases where **Set aside** is its only button.
  - Replaces in part: AC-WHY-01 in `docs/changes/kiln-home-why-is-this-here/kiln-home-why-is-this-here-prd.md` (a line for a folder Kiln can't start from has no Why is this here? button; the rest remains).

- [ ] **AC-FOLDER-05 — Where the folder is changes what the line asks.** A folder can be in several places at once; the first row that fits applies. Where a row names several worktrees or branches, the first Kiln finds is used.

  | Where Kiln finds the folder | What the line and panel do |
  |---|---|
  | Anywhere, while Kiln can't tell the shared branch | The line leads with **Next step** and the sentence other source material's lines give for that, in place of Needs you; its only button is **Set aside** |
  | On the local shared branch | As this PRD describes |
  | On origin's copy of the shared branch | The line leads with **Next step** and "Committed on origin's {shared branch} only. Bring your local {shared branch} up to date, and Kiln shows what to fix.", in place of Needs you; its only button is **Set aside** |
  | In the checkout, committed or not | As this PRD describes |
  | In another worktree | As this PRD describes, except that step 1's command opens the session in that worktree |
  | On another branch | As this PRD describes, except that the prompt says the folder "is on the branch `{branch}` of this repository" in place of "is already in this repository" |

  Added in refinement.

### Show the fix under the line

The panel explains the problem in the user's terms and hands the fix to their own agent session with nothing left for them to write. It is not the **Bring in something new** panel, which is for material that isn't in the repository yet.

- [ ] **AC-FIX-01 — See what to fix opens a panel under the line.** Pressing **See what to fix** opens the panel directly under the line, and the button then reads **Close**; pressing it again closes the panel. Assistive technology is told whether the panel is open. Opening the panel, and copying from it, change nothing in the repository or in Kiln's records and start no session.
  - Superseded in part by: AC-RECENT-03 in `docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md` (pressed on a Recently changed row, the panel shows under that row; the rest remains).
- [ ] **AC-FIX-02 — The panel says why the line isn't ready.** Its first part is headed **Why it isn't ready** and says: "Kiln starts a folder from a brief named `{folder}-brief.md`, or from an intake record. None of the files in this folder has either name, so Kiln can't tell which one says what to build. Nothing new needs bringing in; the folder just needs finishing." Under that, it lists the folder's files by their paths within the folder.
- [ ] **AC-FIX-03 — Step 1 opens an agent session in the line's repository.** The first of three numbered steps reads "Open Claude Code or Codex in this repository. From a terminal, this does it." and gives a command that changes to the folder's repository and starts Claude Code, with **Copy command** and the note saying what to type for Codex instead, as the **Bring in something new** panel's first step has them. In a folder of repositories, the command is for the line's own repository.
- [ ] **AC-FIX-04 — Step 2 gives a complete prompt.** The second step reads "Paste this. It's complete; there's nothing to add." and gives the prompt with **Copy prompt**: "Use the Enso Method's requirements-intake skill. `source-material/{folder}/` is already in this repository, but it was brought in without that skill, so Kiln can't find its brief. Finish bringing it in, commit it on `{shared branch}`, and stop there." Both copy buttons confirm a copy, and handle a copy the browser refuses, as the **Bring in something new** panel's do.
- [ ] **AC-FIX-05 — Step 3 says what happens next.** The third step reads "The session names the brief, or asks you which file it is, and commits. This line then moves up to Ready to start by itself."
- [ ] **AC-FIX-06 — The panel survives the home screen's updates.** An open panel stays open while the home screen updates itself, and its files and prompt follow the folder's latest state. When the line leaves Not ready yet, is no longer listed or loses **See what to fix**, such as once the folder is finished, the panel goes with it.

### Say the same in the Bring in panel, the terminal and the guide

The Bring in panel stops saying that every other folder is left out, and the command line and the guides describe the new line as the page shows it.

- [ ] **AC-BRING-01 — Bring in something new says only feedback folders are left out.** Wherever the panel shows the sentence "Other folders in `source-material/`, such as a stakeholder's feedback, are not listed.", it now reads "Feedback folders in `source-material/` are not listed." Nothing else in the panel changes.
  - Replaces in part: AC-HOME-06 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (the panel says feedback folders are not listed, instead of other folders; the rest remains).
- [ ] **AC-CLI-01 — The list command shows the line too.** The command that lists the home screen's lines lists a folder Kiln can't start from under Not ready yet, with its summary, a next step whose lead is "Needs you" and whose words are the line's sentence (or, where AC-FOLDER-05 gives the line a **Next step** lead, that lead and its words as the page shows them), and `track` set to null.
  - Replaces in part: AC-CLI-01 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (this line gives no track; the rest remains).
- [ ] **AC-GUIDE-01 — The guides describe the line as built.** The README says that a folder holding no brief or intake record by Kiln's names, and not feedback, is listed under Not ready yet with **See what to fix**, and that feedback folders are not listed; none of it still says other folders are not listed. `docs/kiln-command-line-and-bot-control.md` says what `list` gives for this line, including that its `track` is null. The changelog's Unreleased entry describes the line and its panel.

## Design to Build

The mockup starts from the prototype the owner approved on 2026-12-11. The parts on the design list are built in the mockup's arrangement on the home screen. Everything else stays as Kiln has it.

**Design list**, all on the home screen:

- The line under Not ready yet: its summary, its amber **Needs you** sentence, no track, and the filled amber **See what to fix**, which becomes a quiet **Close** while the panel is open.
- The panel under the line: its **Why it isn't ready** heading, sentence and list of files, and its three numbered steps with their copy buttons and complete prompt.

**Context**, drawn only to show where the design sits:

- The rest of the home screen: the header, the Idle line, the group headings and notes, the Finished fold, **Set aside**, **More**, and Kiln's own colors, type and button styles.
- The **Bring in something new** panel, drawn to show its changed sentence; the rest of it is today's.
- The sample data: the folder's name, its files, the Idle line, `~/code/shop`, the Kiln version and `develop` stand in for a real repository's.

The mockup departs from the approved prototype in two places, both to keep today's conventions (UI-002): the line's summary has **More**, with when the folder last changed under it, instead of "changed today" beside the summary; and step 1 has the note saying what to type for Codex.

## Out of Scope

- Looser name matching: Kiln still starts only from `{folder}-brief.md` or `{folder}-requirements-intake.md`.
- A banner or warning at the top of the home screen.
- Kiln renaming, moving or committing anything in the folder itself.
- What `kiln run` says when pointed at such a folder: it names the missing document, as today.
- The panel's files and prompt in the list command's output.
- Any change to how the Enso Method's `requirements-intake` skill finishes such a folder. The prompt relies on its ability to finish a folder holding neither a brief nor a record, which is published in the method.
