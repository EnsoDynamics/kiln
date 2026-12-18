# Brief: Kiln follow your run (UI)

Source material for a PRD. Nothing here is a requirement until the PRD states it.

**Owner:** Kiln's product owner · **Started:** 2026-12-15 · **Status:** On hold until Kiln Parallel Phases lands. The owner approved the mockups on 2026-12-16: "Okay, looks good to me." The merge stage was added on 2026-12-17 (The merge stage, below).
**Prototype:** [kiln-follow-your-run-ui-prototype.html](kiln-follow-your-run-ui-prototype.html) (mock data only), exported from `design-canvas-sources/`. It opens on two phases at once; Placeholders in the Prototype lists the addresses of its other states. It shows what to build; its data and wording are placeholders. The merge stage is drawn in its own file, [kiln-follow-your-run-ui-merge-stage-prototype.html](kiln-follow-your-run-ui-merge-stage-prototype.html), exported from `design-canvas-sources/merge-stage/`.
**Build after:** Kiln Parallel Phases, `docs/changes/kiln-parallel-phases/`, on `feature/kiln-parallel-phases` until it lands. See Order of Work.

## Why This, Why Now (required)

The page a person watches while Kiln works on one PRD grew by addition. The owner: "we just kind of kept adding things, and we never gave this a whole ton of love."

Three things are wrong with it today, in the owner's words:

- No view of the whole journey. Requirements and implementation are "all part of a journey, and there's a halfway point". Sometimes a run starts from source material, "other times you start with all the phases already cut". In either case: "shouldn't there be something at the top that just sort of gives you this kind of overall progress bar of where you're at, so you can see in an eye shot of where you're at in the whole process?"
- The current-activity card shows little. "It's kind of the output. It's not really all that great. You only see the top line or so of what it's doing." "You don't really get to see much of what Claude is actually doing, or whatever agent is actually doing in there."
- The link to the session is misnamed. "'Control Live Session' ... is weird because you're not actually controlling it. It's really just another screen where you're seeing it in more detail." That screen needs work too: "You don't really get that good of a view there, and I'd like it to show whatever model it's using a little bit better."
- The merge shows nothing happening. Watching a merge session on 2026-12-17, the owner asked: "Can you tell if this is actually merging or if it is just spinning here?" They had missed Watch the session: "Somehow, that wasn't super evident. On all the other pages, you get to see something happening while it's doing."

## How We Got Here

The run page was built up one feature at a time: the current-phase card, the phase plan, the requirements plan and its feedback box, the Accounts card, the settings for the PRD (models, keep awake, usage limits, the early review wait, each implementation phase's steps, the audit loops), Pause, and the session page with its output, messages and progress steps. Each was designed on its own.

## Where This Is Headed

Not discussed.

## Order of Work

This is designed now and built later. Kiln Parallel Phases is being built on its own branch and changes the same pages. The owner: "I feel like that should land first, and then we should redo this with that in mind to have that incorporated into it as well, and then we can implement this." And: "maybe we could just build all of that now, and I just won't implement this PRD until after that lands."

The prototype already includes it, drawn from that PRD, its mockups and its phase documents as they stood on 2026-12-16 (`2dde1e3f`), when one of its seven phases was built. Once it lands on `develop`, compare this design with what was built, update both the prototype and this brief where they differ, and only then write the PRD.

## What It Should Do (required)

**The journey, at the top.** One track from source material to merge, above everything else on the run page and on the session page. The owner: "Above that whole thing, it seems like it should be this greater roadmap of where we're at in the whole process." It is one continuous bar, clearly the overall progress for delivering the PRD, with the current stage or phase shown below it. The owner asked for "something a little more continuous, and clear that this is the overall progress for delivering the PRD, where the current one is below", and of that version said: "ok thats good". The run's total running and waiting time belong on it: "the total running time and total waiting time, I would think, belong as part of the overall progress bar". It covers the requirements half (the PRD, the technical design, the review and phase plan) and the implementation half (the phases, the delivery and test audits, the merge), whether the run began from source material or from phases already cut.

**What Kiln is doing now.** The card for the running stage or phase shows what the agent is doing in a form a person can read, and names the agent and model plainly. The owner left the form open: "I don't know if that means we should be able to see a full line, or one or two lines, or no lines at all."

**The session page.** A closer view of the same session, reached by a link that says so. It gives a better view of the session than today's and shows the model clearly.

The way back to the run page is easy to see, and the browser's own back button returns there too. The owner: "the back button all the way at the top, seems not that noticeable ... and if the user hits the browser's back button, that should work too so we just need to note that requirement". The more visible back button is one style for every back link in Kiln, not only this page's: "if we're changing the back button at the top that is more of a global change wherever we might have such a button". Kiln has three today: All work above each PRD's pages, the session page's link back to the run, and Model defaults' link back to the PRD. The prototype cannot show the browser's back button working. The times beside each line of the session are shown by default: "I would check off the Times by default."

**Phases in parallel.** Drawn by Claude from the Parallel Phases PRD and approved by the owner as drawn. What Kiln does is that PRD's; this design only places it:

- The bar stays one bar. Its marker names every phase in progress, as in "Now · phases 3 and 4", and points to their cards.
- A heading over the cards says how many phases are in progress, the most at once, and what starts next or what is held up. Pause the run sits beside it, with Pause now and Pause after these phases.
- Each phase in progress has its own card with its agent, model, steps, last message, running command, message field and Watch the session. A phase on its own keeps the larger card.
- The session page has a tab for each phase in progress. Its Pause now is for that phase alone and says which phases carry on and which wait.
- A phase that needs the person shows its question on its card, with a reply field. A stop of the whole run, or a restart, has a card above the phases' cards.
- The plan says what each phase that hasn't started waits for. Phases an audit adds are listed under Audits, below the audit that added them, so Phases stays complete and the bar never moves back.
- Settings opens with Phases run: one at a time or in parallel, two or three, with the estimate.

**Pausing.** The owner asked whether Pause should "just immediately pause or give some confirmation with information on how a pause works". Pause opens the two choices, each with a line saying what it does, and choosing one acts at once. There is no further confirmation, since nothing is lost and one click undoes it. The session page shows the same two lines. The prototype goes straight to Paused; the build keeps Kiln's short pausing state and its Cancel.

**Messages to a running session.** The owner asked of the message field: "is that current functionality? Do we actually support that? ... is that a reliable thing?" Kiln has it today for Claude Code and Cursor sessions and shows whether the agent received each message. It doesn't have it for Codex, so a Codex phase shows no field.

**Accounts.** Usage for the accounts in use stays glanceable from the run page. The owner: "if my Claude subscription is getting too close and I don't want it to fall back to Codex, then I might need to log into a new subscription. That is something I glance at."

**The plan.** The full plan stays on the page, lower down, as four sections: Requirements, Phases, Audits and Merge. The owner on round 1: "I like how we have requirements, phases, audits, and merge as separate sections." Every section is open by default, except one that is 100% complete, which starts collapsed: "I hope by the time it gets to each section, they're all expanded by default, unless you think ... if it's 100% complete, gets collapsed by default." On why it sits lower: "I do think that that's an important part, but it's obviously not going to be above the fold because there's way too much going on there."

**The merge stage.** Added on 2026-12-17, drawn in its own file. While Kiln's merge session runs, the run page shows the same card as any other stage or phase: the agent's last message, the command it is running now and for how long, its last actions, the agent and model, and Watch the session as the card's main button. Beside the activity, under "Before #118 merges", three facts Kiln reads from GitHub itself, never from what the agent says: whether the pull request is up to date with its base branch (or conflicts with it), the checks GitHub runs on it (passed, failed and running, each listed on request), and whether it is merged. The time of that reading is shown; when GitHub can't be read, the reading says so and keeps the last one. Today's paragraph explaining the merge session goes: what it said is now shown by the card itself.

The owner questioned the first draft's checklist: "Does that apply to everything? What is this 'required checks' part?" Which checks a pull request requires depends on each repository's branch protection, and some repositories have none, so the row is "Checks on GitHub", and a repository without checks shows no row. The draft also placed the agent's words about GitHub's API limit under that row: "that doesn't sound like we should always just jam it under required checks." The agent's words stay in its last message; the checklist holds only what Kiln reads.

The merge file draws the overall progress bar more simply than the main prototype. The owner: "don't change the progress bar on the rest of them." Build the bar as the main prototype draws it, with the merge stage as its last quarter.

**Settings.** Everything changeable during a run stays reachable: "these are all things that you can change along the way, like the max delivery loops, whether you want to turn off things like test hardening or refactor pass for future phases". "It all needs to be on here somewhere."

## How It Should Work and Feel

- "I think we really have to give a lot of thought to what sort of goes either above the fold or at least towards the top of it, because we do have a lot of options." Today "you scroll way down".
- The journey at the top must be simple. The owner on round 1's track of seven stops with a bar per stage: "it's okay, but it just still seems really complicated."
- "Approach this like a really high-end designer to say, 'How would we make it not only look good but just be very intuitive?'"

## What Matters Most

Not discussed.

## What It Is Not

No agent logos unless their owners allow it. The owner: "are we allowed to use logos for Claude and Codex or whatever? If that's allowable, it would be nice. If not, then of course skip it." Checked 2026-12-15: Anthropic's terms require written permission for any use of its logos beyond naming the product, and OpenAI's brand guidelines send permission requests to its partner team. Neither has been asked, so the design names each agent in words.

## Approach

Claude's read, not confirmed: one redesign of the two existing screens, in Kiln's existing look. Nothing new is added to what Kiln does; the same facts and controls are regrouped.

## What Good Looks Like (required)

Not yet given by the owner (O1).

Claude's read, not confirmed: at a glance and without scrolling, the owner can tell how far the PRD has got, what each running phase is doing and on which model, and how close the account is to its fallback.

## Still Open

### O1. How the owner will know the redesign worked
- **Why it matters:** the PRD needs the outcome it is meant to reach, and the owner hasn't named one.
- **Proposed default:** Claude's read under What Good Looks Like.

## What the Prototype Settles (required)

The owner on round 1: "it looks good". Confirmed by the owner: the plan as four sections (Requirements, Phases, Audits, Merge), open by default unless complete; the overall progress as one continuous bar in four labelled quarters, a marker at the current position that names the current stage or phase and points to its card below, and the run's running and waiting time in the bar's header. The rest was proposed by Claude and approved as drawn, not point by point:

- Under the title, the status pill and the person's next stop only. The owner found that line crowded with the times beside it.
- The current-activity card leads with the last thing the agent said, then the command it is running now and its last three actions. Command output never appears there. Agent, model, effort and running time sit in one labelled strip. A one-line message field (Kiln already sends a message to a running Claude Code or Cursor session, and already shows whether the agent received it; the field moves, it is not new), Pause (now, or after this stage or phase) and "Watch the session" are on the card.
- Accounts beside that card: every limit of the account in use, one line for each fallback, and a warning with "Use another Claude account" when a limit nears its fallback threshold.
- Below, two tabs. Plan: Requirements, Phases, Audits and Merge as groups that open and close, the current one open. Settings: three cards (each implementation phase runs; audits and while Kiln runs; models and what is fixed for the PRD).
- With phases in parallel: everything under Phases in parallel above. Three points go beyond or differ from the Parallel Phases PRD, and the owner approved with these named: one Resume them all after the whole run is paused (there, resuming any one phase starts the run again); the line about the most at once and what is next sits over the cards, not beside the status pill, which the owner found crowded; and Phases run is changed in place on the Settings tab, not behind a Change link.
- The session page keeps the journey, repeats the agent and model strip with the start time, and shows the session as what the agent said and did, with command output a click away or all shown. The message field sits under it. Beside it: the phase's steps or the stage's facts, Pause, commits, and the command that takes the session over in a terminal.

The merge stage (2026-12-17), proposed by Claude. The owner on its first draft: "the mockup looks pretty good"; after the changes above they asked for it to be combined with this design. The activity card, the three GitHub facts with the time of their reading, and the quieter pull request card below it, without today's paragraph.

Drawn only roughly: the Kiln header bar, the All work link. In the merge file, also the overall progress bar (build the main prototype's) and the Plan and Settings tabs.

## Placeholders in the Prototype

The prototype's states, each opened by adding its address to the file's: `#writing-the-requirements`, `#building-one-phase-at-a-time`, `#started-from-a-finished-phase-plan`, `#two-phases-at-once`, `#three-phases-at-once`, `#one-phase-on-codex`, `#a-phase-merging-back`, `#one-phase-needs-you`, `#a-phase-that-runs-alone`, `#the-whole-run-is-stopped`, `#reopened-after-a-restart`, `#phases-an-audit-added`. Adding `+close` to one shows Claude Code close to its fallback.

The merge file's states, opened the same way: `#waiting-on-github-s-limit` (the default), `#bringing-in-develop`, `#waiting-for-checks`, `#merged`.

Invented for the prototype:

- The project (`acme-shop`, Customer returns), its phases, times, commits, usage figures and the agent's sentences.
- Everything about the phases in parallel: which phases run together, the estimate's figures, the thresholds, the worktree path and the plan problem.
- Nine requirements stages and their names. Kiln reads the real list from the installed method.
- In the merge file: pull request #118, its checks and their names, every time and count, and the agent's sentences.
- `claude /login` as the command for another Claude account, and the `claude --resume` session id.
- The 34-second spacing of the activity lines, and "12s" on the running command.

## What It Touches

The same pages as Kiln Parallel Phases, above all its Phase 7 (the run's page), Phase 6 (the Accounts card) and Phase 5 (pausing). The run page and the session page of Kiln's view, and the snapshot they read. Claude's read, not confirmed: it changes screens people already run on, but only how they are laid out; what Kiln records and does is unchanged, apart from the activity card needing the agent's last message and recent tool calls, which the session output already carries.

The merge stage needs two things Kiln doesn't do today. Kiln reads the pull requests from GitHub only when Merge is pressed and when the merge session ends, so the page today shows the conflict state from the press for as long as the session runs; the checklist needs a fresh reading every few minutes while it runs, and Kiln doesn't read checks at all yet. And the activity card's facts (last message, running command, recent actions), which Kiln already shows for a phase, need carrying for the merge session too. Claude's read, not confirmed: the readings use GitHub's GraphQL allowance, a few calls an hour per pull request.

## People

Kiln's product owner.
