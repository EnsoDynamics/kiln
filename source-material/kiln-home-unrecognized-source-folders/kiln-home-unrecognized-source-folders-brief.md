# Kiln Home: Source Folders Kiln Can't Start From: Business Intent

**Owner:** the product owner · **Started:** 2026-12-11 · **Status:** Approved 2026-12-11
**Prototype:** `kiln-home-unrecognized-source-folders-prototype.html` (mock data only). It is a standalone export of the Claude Design canvas whose sources are in `design-canvas-sources/`. Add `#fix-open` to its address to open it with the line's panel already open. It shows what to build; its data and wording are placeholders.

## Why This, Why Now (required)

The owner brought source material for new work into a client repository's `source-material/` folder, and Kiln's home screen did not show it. "I was pretty sure that we wrote it out in the correct source material folder, but it's not showing up in Kiln. Shouldn't it? I'm not supposed to use the "bring in something new" for that, right? Because "bring in something new," I thought, just put it in the proper source material folder to begin with, which I thought I already did."

The folder was in the right place. Its brief was not named `{folder}-brief.md`, so Kiln skipped the folder without saying anything. This happened because the session that wrote the folder never loaded the Enso Method's requirements-intake skill; that skill has since been changed to cover the case. The owner wants the friction gone for users, not only for this one folder: "Don't just fix it by renaming the file. I need to fix this permanently so that it works better in the future." "I don't want users to experience this friction and to have to do what we just did here."

## How We Got Here

- **Looser name matching was considered, and the owner asked about it:** "Should Kiln be a little bit more flexible in the name? Please think through it well for the pros and cons of that." Claude's read, not confirmed: Kiln keeps its exact names. The exact name is how Kiln tells new work apart from feedback folders. A loose match such as "any file with `brief` in its name" would list a stakeholder's feedback folder as new work.
- **The owner chose to have Kiln name such folders:** "as for the thing in Kiln where you're saying that, "Hey, maybe we should at least name things that are in source material that are not showing up right," I guess I'm in favor of that because otherwise it's just very confusing."
- **Three earlier designs were dropped, each for a stated reason:**
  - A warning banner at the top of the home screen. It was confusing: "the message is still a little bit confusing: what do you mean it's there? It's just named the wrong thing. ... my perception of it is just that the file or the folder is named wrong". It was also too loud: "It's a big warning sign right at the top of the thing. I'm not sure that I love that."
  - A line that looked like every other line, whose "Bring it in" button opened the existing "Bring in something new" panel. On how it looked: "I can't tell how this is any different than any normal PRD that is ready to be worked on and is proper". "I think when people are just glancing down, it just looks like the same thing, and I don't know if they would really get it." On the button: "They would be like, "Well, what are you talking about? Isn't it already brought in?" I would want to make sure that it's clear". "There's really just a little kind of fix that has to be made to it."
  - An amber label "Kiln can't find its brief" beside a plain "Fix it" button: "It almost looks like a badge or a label rather than a button that you can click." The owner wants the button "worded in a way that makes the user think that they can and should click on it".

## Where This Is Headed

Not discussed.

## What It Should Do (required)

**A folder Kiln can't start from gets a line instead of being skipped.**
- Which folders: those in `source-material/` that hold no brief, no intake record and no `received/` by the names Kiln looks for, and that are not feedback.
- Which folders count as feedback: a folder whose name ends in `-feedback-YYYY-MM-DD` or is `discovery-findings-YYYY-MM-DD`, or whose path a document under `docs/` names on any branch. The Enso Method's requirements-intake skill uses this same test to find such folders. Claude's read, not confirmed.
- Where the line goes: under Not ready yet, the existing group whose note reads "One step from ready to start".

**The line does not look like a normal one.**
- Its only button is a filled amber "See what to fix". Amber is Kiln's color for what needs the person.
- Under the title, the summary says there are 2 files in `source-material/` and none is named as a brief.
- An amber "Needs you" line says what's wrong: one file here is probably the brief, but it isn't named `{folder}-brief.md`, so Kiln won't start from it.
- It has no stage track, because nothing can run until it is fixed.

**"See what to fix" opens a panel under the line itself.** It is not the "Bring in something new" panel. That panel is for material that isn't in the repository yet, and its prompt ends with a line the user fills in. While this panel is open, the button reads "Close". The panel shows:
- *Why it isn't ready*:
  - The name Kiln starts from.
  - That none of the files in the folder has that name or an intake record's name.
  - That nothing new needs bringing in, because the folder just needs finishing.
  - The folder's files, listed by name.
- Three numbered steps, in the style of the existing panel:
  1. Open Claude Code or Codex in this repository, with the command and a **Copy command** button.
  2. Paste a prompt that is complete, with nothing to add, and a **Copy prompt** button. The prompt names the requirements-intake skill and the folder, says the folder was brought in without that skill so Kiln can't find its brief, and asks the session to finish bringing it in, commit it on the shared branch and stop.
  3. A note that the session names the brief, or asks which file it is, and commits, and that the line then moves up to Ready to start by itself.

**"Bring in something new" changes by one sentence.** It currently says "Other folders in `source-material/`, such as a stakeholder's feedback, are not listed." That becomes "Feedback folders in `source-material/` are not listed."

**Older folders.** The owner raised them: "there could be source material for a bunch of things that predated all of this. If it finds anything in source material, is it always going to have it here? Do we need to have a set-aside kind of thing, or is it only for things that were recently written? If so, for how long?" Claude's read, not confirmed: there is no time window. Set aside clears a folder for good. On one real repository, 3 of its 17 folders would show; the rest are feedback or are named from `docs/`.

## How It Should Work and Feel

A user glancing down the home screen can tell this line is different from a normal one. They can tell what the button does before they press it, and they are not told to bring in something they already brought in. "You have to think through how a user would use this and whether they would intuitively understand or be confused by it."

## What Matters Most

Not discussed.

## What It Is Not

- Not looser name matching.
- Not a banner or warning at the top of the home screen.
- Kiln does not rename or fix the folder itself. Choosing the brief takes judgment, and sometimes a question to the user, so the fix happens in the user's own agent session.

## Approach

The owner's view of the work's size: "I want to say that this is probably a small enough change that we would just do it as a change PRD".

## What Good Looks Like (required)

Claude's read, not confirmed: a folder of source material that Kiln can't start from is never invisible. The user can fix it from the home screen without knowing Kiln's naming rules.

## Still Open

- **"Why is this here?" on the same line.** `kiln-home-why-is-this-here` puts that button on Not ready yet lines. The PRD settles whether a line from this work carries it too, or only "See what to fix".

## What the Prototype Settles (required)

**Settled, to build as drawn:**
- the line under Not ready yet, with its summary and its amber Needs you line, and no track;
- the single amber "See what to fix" button, which reads "Close" while the panel is open;
- the panel under the line: its heading, its explanation, the list of files, its three steps and their copy buttons, and the complete prompt.

**Drawn only roughly, to show where the design sits:** the rest of the home screen (header, the Idle line, the Finished fold). This is the current home screen and is not to be restyled.

## Placeholders in the Prototype

- The line, the folder's name, its files and the Idle line are sample data.
- `~/code/shop`, the Kiln version and `develop` stand in for the real repository's path, version and shared branch.

## What It Touches

- The Kiln home screen's scan of `source-material/`, which today skips these folders (AC-HOME-13).
- The Not ready yet group.
- One sentence of the "Bring in something new" panel.

The panel's prompt depends on the requirements-intake skill being able to finish a folder that has neither a brief nor a record. That change is in the Enso Method and has to be published before this ships.

## People

The product owner owns it.
