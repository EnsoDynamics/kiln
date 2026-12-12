# Kiln Home "Why Is This Here?": Business Intent

**Owner:** the product owner · **Started:** 2026-12-11 · **Status:** Approved 2026-12-11
**Prototype:** `kiln-home-why-is-this-here-prototype.html` (mock data only), a standalone export of the Claude Design canvas whose sources are in `design-canvas-sources/`. Add `#prompt-shown` to its address to open with the last line's panel and prompt open. It shows what to build; its data and wording are placeholders.

## Why This, Why Now (required)

The home screen shows lines the owner believes are finished. "We just implemented a bunch of new stuff in Kiln on the home screen and for the requirements, but it seems like some of the stuff that shows up is things that are already done." Two cases set this off: a change shown as idle and waiting for a stakeholder review, whose branch was never merged, and a brief shown as ready to start whose PRD had been written and built under another name. In both, Kiln placed the line correctly from what the repository held; the repository was what was out of step.

A person who sees such a line today has two choices, and neither helps them. "Set Aside" hides it, but it "would be in that 'Set Aside' list for eternity, unless somebody actually had a Claude Code session asking about it. I don't even know for sure if somebody else would be able to figure that out." Fixing the repository by hand needs knowledge of Kiln and the Enso Method most users don't have: "I want to try to handle this in a way that normal users might do it: who might not be having a chat conversation like this and might be confused about such a thing."

## How We Got Here

A "this is already complete" button was considered and dropped: "that's really the exact same thing as 'Set Aside,' so I don't think that that's a good idea."

## Where This Is Headed

Not discussed.

## What It Should Do (required)

**A way to ask an agent where the work really stands.** "If the user is confused about any of these or has any question (whether it's 'Hey, is this really done?' or just what I'm asking here), I almost wonder if there should be a button to launch a Claude Code session for it to investigate it, to find out where it's really at, if it was really done, or whatever the situation is, to help the user with it." Kiln does this by giving the user a ready-made prompt to paste into a new agent session: "I guess we would have to have a whole prompt in it to kick off for it, so that the user could copy-paste that."

**The button reads "Why is this here?"** It sits with the line's other actions, before Set aside. It names the question the user is asking when a line looks wrong: "they are thinking, 'Why is this here? Didn't I already do this?'" Of the button as built: "it's definitely more noticeable. I think it's good."

**It appears only on lines whose place Kiln works out from the repository:** Idle, Ready to start and Not ready. It does not appear on Working now (Kiln is running it), Needs you (Kiln's own run stopped and says what it needs), Set aside (the user put it there) or Finished (merged, and rarely wrong). "If it's every single state, I feel like that might be overkill." "I think the idle is like a big one. I'm not sure if that would be the only state, though." The owner agreed to the three groups above.

**Clicking it opens a panel under the line, in two parts.**
- *Why it's under {group}*: Kiln's reason for the line's place in one sentence, then the facts it found in the repository that led there (where the documents are and on which branch, what is marked built, whether the branch is merged, how a brief is linked to its PRD). This answers the user's question directly, before any agent is involved.
- *Already done, or further along than this?*: one sentence on what an agent can do for them, and a **Copy a prompt for an agent** button. After copying, the button reads "Copied" and a line says where to paste it: a new Claude Code, Codex or Cursor session in the repository's folder. A **Show the prompt** link opens the prompt in a box headed "Prompt" with its own **Copy** button, and turns into **Hide the prompt**. Either copy button copies the same text.

**The prompt is complete on its own.** It names the line, the repository and its local path, the shared branch, the group Kiln shows it under, Kiln's next step for it, the documents' path, the branch and whether it is merged, and Kiln's reason with the facts it found, stamped with the Kiln version. It asks the agent to:
1. Read only, first: check the documents, the git history and every branch, local and on origin, for whether the work was already written, built or merged, under this name or another.
2. Say in a few lines where it really stands and whether Kiln has it right.
3. If Kiln has it wrong, say what in the repository would make Kiln show it correctly, following the Enso Method's conventions, and change, commit, merge or delete nothing until the user says so.

**No skill behind it.** "I don't think it should be an Enso method skill. It's really specific to Kiln. The easiest thing to me seems like it would just be whatever they would copy-paste directly in the prompt." The prompt carries everything the agent needs, and the user may not have Kiln's source to hand: "I guess they're not going to have the source code to Kiln installed like we do here."

## How It Should Work and Feel

Both the button and the panel explain themselves. The owner's test for an earlier version was what a confused user would make of it: "what does 'Look into this' mean?" and "it doesn't really explain what that means: why, and look into it for what reason? Both, I think, even what you click to show this to begin with and then what it shows up with, need improvement for it to be more intuitive."

## What Matters Most

Not discussed.

## What It Is Not

- Not a "mark as complete" button (see How We Got Here).
- Not an Enso Method skill.
- Not shown on every line (see What It Should Do).
- Kiln changes nothing itself; the agent proposes and the user decides.

## Approach

Explain the line's place in Kiln's own terms first, then hand the user a self-contained prompt for any agent they use, so Kiln needs no agent integration of its own for this.

## What Good Looks Like (required)

Claude's read, not confirmed: a user who thinks a line is in the wrong place can find out why, and get it put right, from the home screen alone, without knowing Kiln's placement rules or the Enso Method's conventions, and lines stop going to Set aside only because nobody could tell why they were there.

## Still Open

None.

## What the Prototype Settles (required)

Settled, to build as drawn: the "Why is this here?" button and where it sits among the line's actions; the panel's two parts, their headings and order; the copy button, its "Copied" state and the paste hint; the Show/Hide the prompt link; the prompt box with its header and its own Copy button; the prompt's structure and its three numbered asks; which groups carry the button.

Drawn only roughly, to show where the design sits: the rest of the home screen (header, line layout, stage bars, Finished list), which is the current home screen and is not to be restyled.

## Placeholders in the Prototype

- The lines, their reasons and the facts listed under them are sample data. The real panel shows the reason and facts behind each line's actual placement.
- `~/code/kiln`, the Kiln version and the branch names stand in for the real repository's path, version and branches.
- The panel open by default on the last line is only so the prototype opens on it.

## What It Touches

The Kiln home screen, and the reasons Kiln already works out when it places each line in a group. Claude's read, not confirmed: brand new and read only. It adds to the home screen without changing how lines are placed, and nothing that runs builds depends on it.

## People

The product owner owns it.
