# Brief: Kiln follow your run (UI)

Source material for a PRD. Nothing here is a requirement until the PRD states it.

**Owner:** Kiln's product owner · **Started:** 2026-12-15 · **Status:** Approved 2026-12-22. Asked whether this is what they want built, the owner answered: "Okay, well, let's go ahead then." Before that they had said "Okay, I think it looks good", and asked for two passes over the whole for inconsistencies, because "It's probably better for us to make sure that we don't have anything weird and inconsistent now than to try to make PRDs out of this."
**Prototype:** [kiln-follow-your-run-ui-prototype.html](kiln-follow-your-run-ui-prototype.html) (mock data only), one file with all 36 screens. It opens on starting a new PRD, and Start the requirements goes on to the run page. Every other screen has its own address (Placeholders in the Prototype). It shows what to build; its data and wording are placeholders. `design-canvas-sources/` holds the Claude Design board it was made from.

## Why This, Why Now (required)

The pages a person uses to start a PRD and to watch Kiln work on it grew by addition. The owner: "we just kind of kept adding things, and we never gave this a whole ton of love." What is wrong today, in the owner's words:

- **No view of the whole journey.** Requirements and implementation are "all part of a journey, and there's a halfway point". Sometimes a run starts from source material, "other times you start with all the phases already cut". In either case: "shouldn't there be something at the top that just sort of gives you this kind of overall progress bar of where you're at, so you can see in an eye shot of where you're at in the whole process?"
- **The current-activity card shows little.** "It's kind of the output. It's not really all that great. You only see the top line or so of what it's doing." "You don't really get to see much of what Claude is actually doing, or whatever agent is actually doing in there."
- **The link to the session is misnamed.** "'Control Live Session' ... is weird because you're not actually controlling it. It's really just another screen where you're seeing it in more detail." That screen needs work too: "You don't really get that good of a view there, and I'd like it to show whatever model it's using a little bit better."
- **The merge shows nothing happening.** Watching a merge session, the owner asked: "Can you tell if this is actually merging or if it is just spinning here?" They had missed Watch the session: "Somehow, that wasn't super evident. On all the other pages, you get to see something happening while it's doing."
- **Running phases in parallel is hidden.** "the Kiln Parallel Phases thing in and of itself is a huge feature, and it has kind of its own UI, but it's hidden behind this tiny little link to even get to it. To say whether you want to do things sequentially or in parallel or whatever, already, that in and of itself is a needed UI/UX improvement."
- **The choices differ by how a run starts.** "The options were slightly different if you were continuing from the final stakeholder page from a PRD versus if you had just started the Kiln run after that. It really shouldn't." The page before the PRD is written leaves out Phases run, Auto merge when done, Allow early merges, the worktree, the base branch and Resume after a usage limit.

## How We Got Here

The run page was built up one feature at a time: the current-phase card, the phase plan, the requirements plan and its feedback box, the Accounts card, the settings for the PRD, Pause, and the session page. Each was designed on its own. The start page, the final review and the page for finished documents grew separately too.

A first version of this design was approved on 2026-12-16 ("Okay, looks good to me") and held until Kiln Parallel Phases landed, since both change the same pages. The owner: "I feel like that should land first, and then we should redo this with that in mind to have that incorporated into it as well, and then we can implement this." It has landed. This version was compared with what was built and covers the pages before the build as well.

## Where This Is Headed

The owner: "I don't know. We're going to continue to iterate. We will have to wait and see."

## What It Should Do (required)

### Before anything is built

**One page, whichever way a run starts.** Starting a new PRD, the final review and starting from finished documents share one layout: tabs on the left, and beside them a card with the start button that stays in view. The tabs are Plan, Models and Settings, in that order. A start opens on Models. The final review adds a Review tab after them, which it opens on, with the two review pages and the feedback box, so the other three never move. All three pages have the overall progress bar on top, in the same place as during the run; before anything has run it says "Not started yet". The owner: "for starting a new PRD, one page, three tabs, is good". On the tabs: "I kind of like how the settings and the plan are two separate tabs like that", and "I think I like how you did the Models tab alongside Settings and Plan, since Models has a lot going on there."

**Everything is chosen when a run starts and, except the branch, base branch and worktree, can be changed at the final review.** There is no separate set-up step. The owner: "You have to have some options when you first start the PRD because you still have to select what models you want to use and things like that." And: "I want to make sure that I have basically all the options, then it's not like I should only have certain ones later." The branch fields stay where they were at the final review and during the run, filled in and no longer editable.

**The start card** asks the person to look over the models and settings first, in the same words on every page before the build. Settings are three short lines: how many phases at once, the audit loops, and where Kiln waits. Models say only that they are the person's defaults, or how many changes this PRD has. Change models and Change settings open those tabs; the one for the open tab isn't shown, and nothing else on the card moves. The owner: "Hey, review the models and settings tabs", with a link to each "because if they didn't notice the tabs at the top to the left, that way you have one more thing". On listing models: "the models are so complicated that I don't think you can just say something like, 'Claude Code, then Codex, then Antigravity.'" The card has no list of what starting lets Kiln do: "That just sounds like fluff. There's so much on here already." The owner likes the final review's "Happy with it?" headline. Starting from finished documents, the card also says what Kiln checked in them, lists them on request, and holds the tick that they have been through requirements refinement.

**Feedback at the final review** works as it does today: sent with "Show me this review again" or "Go on to the build", it is worked in, and then the review comes back or the build starts by itself. "Start the build" is the name of the start button alone.

### The Models tab, before and during a run

It holds everything today's Model defaults page sets for a PRD. The owner on that page: "I actually don't mind the screen that we have right now. There's a lot to it, but it gives you pretty good flexibility for selecting your model, your fallback, and then your second fallback for everything."

- By kind of work or One for everything, as today: "I like the slider".
- All eight kinds of work on every page, each with a first choice and two fallbacks. A kind of work that is over stays in its place, marked Done, and can't be changed. Demanding, Standard and Mechanical sit together as Building the phases, because they "are really just all 'implement from requirements' for different phases ... They're more grouped together than the rest of those things".
- Every choice names its own provider, model and effort. The defaults start with one provider per column: "I might want to always say one family, like Anthropic models, for this, and then always Codex models as a fallback, and then always anti-gravity as another fallback ... Sometimes you might mix and match things."
- Clicking a choice opens its provider, model and effort in place. Picking a provider starts on the model Kiln recommends from it for that kind of work.
- **It keeps its shape at every width.** The owner: "there is a lot of text there between the provider, the model, and the effort. As we do responsive design, if it gets into some smaller territory, they don't wind up being sort of jagged or lopsided". The provider is on one line and the model with its effort on the next. The three choices in a row are always the same height. As the tab narrows, the name of the work moves from beside its three choices to above them, before any name has to wrap; narrower still, each choice takes a full line of its own, labelled First choice, Fallback 1 or Fallback 2. The change follows the tab's own width, not the window's.

### The Settings tab, before and during a run

Named rows with one line each, none collapsed, since an earlier round that collapsed them "just reads more like a wall of text". During a run, everything still changeable stays reachable: "these are all things that you can change along the way, like the max delivery loops, whether you want to turn off things like test hardening or refactor pass for future phases." "It all needs to be on here somewhere."

- **Where Kiln stops for you.** The early stakeholder review: Wait for me, or Carry on without me ("Do you want to wait here on this, or just carry on after it?"). The final stakeholder review always waits. Both reviews stay listed once they are over, marked Done, or Done before Kiln when the run started from finished documents. The final pull request: Wait for me, or Merge automatically ("Do you want to wait on the pull request, the final pull request at the end, or do you want Kiln to automatically proceed to merge the pull request at the end?").
- **How many phases to build at once**: one at a time, up to 2 or up to 3, with the time and tokens of each side by side. The owner: "you have to specify here the stuff about how many more tokens and how much time you're going to save". Before the phases are planned there is nothing to estimate from, so the page shows the most each choice can do, says "At best", and says some plans can't run any phases together. This replaces the reason for leaving the choice out there (MODE-002 in the Kiln Parallel Phases assumptions). With 2 or 3 chosen and the phases planned, a small diagram beneath shows which would run together.
- **Max delivery audit loops and Max test audit loops**, in the owner's words: "This is the max number of delivery audit loops and the max number of test audit loops."
- Turning on Merge automatically or Allow early merges asks once, under its own row, because a merge may set off a deployment. It asks before the build as well as during it; today it asks only during it.
- The optional steps of each phase, early merges, resuming after a usage limit, keeping the computer awake, and the branch, base branch and worktree, as today.

**A change saves as it is made, for this PRD only**, and the top of the Models and Settings tabs says so. With nothing changed: "These are your defaults. A change saves right away, for this PRD only." After a change: "Saved for this PRD only.", with Save as my defaults and Go back to my defaults beside it. The owner: "there's no save button, so as soon as you make any of these selections, they're pretty much immediately saved", and asked: "Would they be confused about the settings being saved just for that PRD?" Models save this way today. **Saved defaults for the other settings are new**: today every PRD starts those at Kiln's own.

### The Plan tab, before and during a run

Before a run, during it and at the merge it is the same four sections: Requirements, Phases, Audits and Merge. Preflight is the first row of Phases. The owner: "I like how we have requirements, phases, audits, and merge as separate sections." Every section is open by default, except one that is 100% complete: "I hope by the time it gets to each section, they're all expanded by default, unless you think ... if it's 100% complete, gets collapsed by default." At the final review Requirements is collapsed too, since only the review itself is left in it. It sits below the cards: "that's an important part, but it's obviously not going to be above the fold because there's way too much going on there."

Everything that hasn't started shows its provider, model and effort, with Change: "I'd almost rather the model be printed there and there be a change button". Once a row starts, what it runs on stays in the same place, without Change. When usage sends the next phase to a fallback, its row shows that fallback. Rows where Kiln stops say Waits for you. An audit set to no loops stays in its place, marked Skipped, here and in the bar. When phases run in parallel, each phase that hasn't started says which phases it comes after, before the build and during it. With early merges allowed, a phase that merges early says Runs alone, and the time and token figures count it that way. While the run is paused, stopped or waiting to be resumed, no row says Next. Phases an audit adds are listed under Audits, below the audit that added them, so Phases stays complete and the bar never moves back.

### While it runs

**The journey, at the top.** One continuous bar from source material to merge, above everything else on every page, from before the start to the merge. The owner: "Above that whole thing, it seems like it should be this greater roadmap of where we're at in the whole process", and "something a little more continuous, and clear that this is the overall progress for delivering the PRD, where the current one is below". It has four labelled quarters, each saying how much of it is done (as in "2 of 8 done"), a marker that names the current stage or phases and points to their cards, and the run's times: "the total running time and total waiting time, I would think, belong as part of the overall progress bar". It is the same whether the run began from source material or from phases already cut.

**What Kiln is doing now.** The card for the running stage or phase leads with the last thing the agent said, then the command it is running and its last three actions. Command output never appears there. Agent, model, effort and running time sit in one labelled strip. A message field, Pause and Watch the session are on the card. The owner had left the form open: "I don't know if that means we should be able to see a full line, or one or two lines, or no lines at all."

**Phases in parallel.** What Kiln does is the Kiln Parallel Phases PRD's; this design places it.

- A button over the cards names the current choice, One phase at a time or Up to 2 phases at once, in the same words as the start card. It opens the same block as the Settings tab, and a change in one shows in the other. It is there while the requirements are written too.
- A heading says how many phases are in progress, and what starts next or what is held up. Pause the run sits beside it, with Pause now and Pause after these phases.
- Each phase in progress has its own card: agent, model, effort, running time, steps, last message, running command, message field and Watch the session. The last three actions and Pause are only on the larger card, which a phase on its own keeps.
- The session page has a tab for each phase in progress. Its Pause now is for that phase alone and says which phases carry on and which wait.
- A stop of the whole run has a card above the phases' cards, with what Kiln found, the command to fix it in a terminal, and Check again. After a restart, that card has one Resume Kiln for every phase. After Pause now, one Resume them all does the same.

**When a phase needs the person**, its card shows the question, or what is missing when the phase ended early, and what the agent said last. Below that are two ways on: a reply with Resume, or the command that reopens the conversation in a terminal, with Check again for when that is done. The owner: "what I would often want to do is just copy-paste the `Claude --resume` command, and that's not even there." Every command anywhere in the design is shown the same way, with a clipboard icon that copies all of it.

**Every stop has that command.** The owner: "if it's stopping you because it needs you, one of the key things that you might need to do is get the `--resume` command. I just want to make sure that that's doable everywhere." It is on the card, never behind a link:

- A phase that asks a question, ends early, is paused or was interrupted by a restart: the command that resumes its conversation, for whichever agent it ran on. A requirements stage, preflight, an audit or a merge that stops uses the same card.
- A stakeholder review, and the final pull request waiting to be merged: the command that resumes the conversation that wrote it.
- A stop no session ran into, such as a phase plan Kiln can't read or a feature branch that isn't current: there is no conversation to resume, so the command starts a new one that is told what Kiln found, and one line says so. The same goes for a conversation that can't be reopened.
- When Kiln's billing rules don't allow a terminal session, the reason stands where the command would, as today.

**Going on without fixing it.** When Check again finds nothing has changed, one more choice appears beside it, as Kiln allows today: Mark phase 3 done anyway on a phase, or Carry on without fixing it on a phase plan problem. The owner asked of the earlier wording, "What does that mean?" So choosing it says exactly what happens before anything does, such as which phase file Kiln builds from and which it leaves out, and asks once. What was waived stays marked on its row in the plan. A feature branch that isn't current has no such choice, as today.

**The session page** is a closer view of the same session. Its button says Watch the session while it runs and Read the session once it has ended. The owner was "on the fence" about "Open the session" and left the name to Claude. At the top it repeats the strip with the agent, model and effort, and adds the start time. The page shows what the agent said and did, with command output a click away or all shown, the message field under it, and beside it the phase's steps, Pause, commits and the command that takes the session over in a terminal. Times are on by default: "I would check off the Times by default."

The way back is easy to see, and the browser's back button works too: "the back button all the way at the top, seems not that noticeable ... and if the user hits the browser's back button, that should work too so we just need to note that requirement". One style for every back link in Kiln: "that is more of a global change wherever we might have such a button". Today those are All work above each PRD's pages, the session page's link back to the run, and Model defaults' link back to the PRD.

**Pausing.** The owner asked whether Pause should "just immediately pause or give some confirmation with information on how a pause works". Pause opens its two choices, each with a line saying what it does, and choosing one acts at once. There is no further confirmation, since nothing is lost and one click undoes it. The build keeps Kiln's short pausing state and its Cancel, which the prototype skips.

**Messages to a running session.** The owner: "is that current functionality? Do we actually support that? ... is that a reliable thing?" Kiln has it for Claude Code, Cursor and Antigravity CLI sessions and shows whether the agent received each message. Codex doesn't, so a Codex phase says that where the field would be.

**Accounts** stay glanceable beside the cards: every limit of the account in use, one line for each fallback, when they were last read, and a warning with "Use another Claude account" when a limit nears its fallback threshold. The same card is in the right-hand column of every page, from before the start to the merge; the session page has the phase's steps and Pause there instead. The owner: "if my Claude subscription is getting too close and I don't want it to fall back to Codex, then I might need to log into a new subscription. That is something I glance at."

### The merge

**The wait before it.** With the final pull request set to Wait for me, the card says the pull request is ready to merge and how long it has waited, and the page says Needs you. Its main button is Merge with Claude, with the pull request on GitHub beside it, and one sentence says what the merge will do. Kiln merges only when that button is pressed, as today. Pressing it starts the merge session on the same card.

**While it merges.** The same page, with the same bar, plan and card as any other stage: the agent's last message, the command it is running now and for how long, its last actions, the agent and model, and Watch the session as the main button. It has no message field or Pause, since Kiln allows neither during a merge, and says so in one line where they would be. The Accounts card is where it always is. The Models and Settings tabs show what the PRD ran with and change nothing. Beside the activity, under "Before #118 merges", are three facts Kiln reads from GitHub itself, never from what the agent says: whether the pull request is up to date with its base branch, the checks GitHub runs on it (each listed on request), and whether it is merged. The time of that reading is shown; when GitHub can't be read, it says so and keeps the last one. The card replaces today's paragraph explaining the merge session.

The owner asked of the checks: "Does that apply to everything? What is this 'required checks' part?" Which checks are required depends on each repository, so the row is "Checks on GitHub", and a repository without checks shows no row. The agent's own words about GitHub stay in its last message: "that doesn't sound like we should always just jam it under required checks."

## How It Should Work and Feel

- **The same choices in the same places, on every page.** The owner: "the UI is consistent. I have the same options that are in the same places, meaning some of those earlier problems we had: if I started after the requirements versus at the beginning of the run for requirements that were already done, I saw slightly different options. I don't want to see anything like that. It should always be the same, and it should always be in the same spot." So the tabs, the rows in them, their order, their names and their controls don't depend on how a run started or how far it has got. What no longer applies stays in its place, quiet, instead of disappearing.
- "I think we really have to give a lot of thought to what sort of goes either above the fold or at least towards the top of it, because we do have a lot of options." Today "you scroll way down".
- Simple. An early bar with seven stops was "okay, but it just still seems really complicated."
- "Approach this like a really high-end designer to say, 'How would we make it not only look good but just be very intuitive?'"
- The owner's comments are not instructions: "Don't take any of my comments as an order to do it in a certain way."
- **Few pages, shared controls.** The owner on the number of screens: "I hope to God that we have a sane structure for reusable UI controls, rather than just have this ridiculous spaghetti mess of a million different HTML pages", and "it's definitely something that we need to give some thought to when we go to implement this." The 36 screens are three pages in different states: the page before the build, the run page with its session view, and the merge. The Models tab, the Settings tab, the model editor, the choice of how many phases run at once, the plan, a phase's card, the progress bar, the accounts and a command with its clipboard icon each appear in several places and are drawn as one control each. The view already shares its settings controls between screens this way.

## What Matters Most

The settings for a PRD. The owner, on an earlier drawing of them and of how the phases run: "These are some of the most important UI/UX parts of the whole thing." With that comes consistency, in the owner's words under How It Should Work and Feel. The owner hasn't said what can wait (O1).

## What It Is Not

- No agent logos unless their owners allow it: "are we allowed to use logos for Claude and Codex or whatever? If that's allowable, it would be nice. If not, then of course skip it." Checked 2026-12-15: Anthropic requires written permission beyond naming the product, and OpenAI sends requests to its partner team. Neither has been asked, so the design names each agent in words.
- No control that sets a whole column of models at once. The owner: "I think it would be very unlikely that you would use the same exact model for every single cell in that column. If so, I don't think we should have an option for that."

## Approach

Claude's read, not confirmed: one redesign of the existing screens, in Kiln's existing look, regrouping what Kiln already shows and lets a person change. Three things are new: saved defaults for the settings, the merge's facts from GitHub, and every choice being offered before the PRD is written.

## What Good Looks Like (required)

At a glance and without scrolling, the owner can tell how far the PRD has got, what each running phase is doing and on which model, and how close the account is to its fallback; and they can start a run knowing which models and settings it will use. Claude proposed that and the owner answered: "I agree with what you said, but also that the UI is consistent. I have the same options that are in the same places". So the second measure is that starting from source material, from the final review and from finished documents, and every moment after, show the same choices in the same places.

## Still Open

### O1. What can wait if the build has to be cut down
- **Why it matters:** the PRD needs to know what the first version must not lose.
- **Proposed default:** the merge page's live facts from GitHub. They are the one part that needs a new regular reading from outside Kiln; without them the merge card still shows what the agent is doing.

## What the Prototype Settles (required)

The owner went through the pages before the build, the Models tab, the Settings tab, the Plan tab, the start card, the run page, the phase that needs you and the merge over several rounds; build these as drawn. On the run page's states: "there's a lot of screenshots there, I can't really quickly tell at a glance what's different about all of them but I think it looks good." On the run page and the merge: "these two screens look good."

Drawn by Claude late and approved with the whole on 2026-12-22, without a comment of the owner's on each:

- The narrower layouts of the Models tab, which answer the owner's request, and of the plan and the agent's strip on a phone.
- The two consistency passes: the Review tab after the other three; the progress bar on every page before the build; finished kinds of work and reviews staying in place as Done; the branch fields staying in place; the same four-section plan before the build, with Preflight in it, in place of the marks around phases that run at the same time; one wording for how many phases run at once; Change models and Change settings as links in the start card, so its start button stays put; what each finished or running row ran on, in the Plan tab; the same question before Merge automatically or Allow early merges is turned on, on every page; skipped audits staying in place; the pull request waiting for the person before the merge; the command at every stop, and what appears after Check again finds nothing changed; the merge page's plan, Accounts card, and Models and Settings tabs.
- "Waits for you" on every row where Kiln stops, and one name each for the early stakeholder review, the final stakeholder review and the final pull request.

Three points go beyond or differ from the Kiln Parallel Phases PRD, and the owner approved them named on 2026-12-16: one Resume for all phases after the whole run is paused (there, resuming any one phase starts the run again); the line about what is next sits over the cards, not beside the status pill, which the owner found crowded; and how phases run is changed in place, not behind a Change link.

Drawn only roughly:

- The Kiln header bar and the All work link.
- The model editor leaves out each account's usage, which today's shows beside each provider.
- A PRD across several repositories, whose Branch row lists each repository's base branch, isn't drawn.
- The stopped audit's page isn't drawn, because Kiln Run It Again (`docs/changes/kiln-run-it-again/` on `feature/kiln-run-it-again`) is changing it. Nor is the update notice, which shows on every screen.

## Placeholders in the Prototype

Each screen opens by adding its address to the file's, as in `kiln-follow-your-run-ui-prototype.html#two-phases-at-once`. The numbers are the ones on the board.

| | Screen | Address |
|---|---|---|
| 1.1 | New PRD: models tab (opens here) | `#starting-a-new-prd` |
| 1.2 | New PRD: models tab, one model changed for this PRD | `#starting-a-new-prd-one-model-changed` |
| 1.3 | New PRD: settings tab | `#starting-a-new-prd-settings` |
| 1.4 | New PRD: plan tab | `#starting-a-new-prd-plan` |
| 2.1 | Final review: review tab (opens here) | `#final-review` |
| 2.2 | Final review: settings tab, with real figures for this plan | `#final-review-settings` |
| 2.3 | Final review: plan tab, two phases at once | `#final-review-plan` |
| 2.4 | Final review: review tab, while your feedback is worked in | `#final-review-feedback-being-worked-in` |
| 3.1 | Finished documents: models tab (opens here) | `#starting-from-finished-documents` |
| 3.2 | Finished documents: settings tab | `#starting-from-finished-documents-settings` |
| 4.1 | The requirements have just started | `#requirements-just-started` |
| 4.2 | Midway through the requirements | `#writing-the-requirements` |
| 4.3 | The build has just started | `#build-just-started` |
| 4.4 | One phase at a time | `#building-one-phase-at-a-time` |
| 4.5 | Two phases at once | `#two-phases-at-once` |
| 4.6 | Three phases at once | `#three-phases-at-once` |
| 4.7 | Two at once, one of them on Codex | `#one-phase-on-codex` |
| 4.8 | Two at once, one merging back | `#a-phase-merging-back` |
| 4.9 | A phase that has to run by itself | `#a-phase-that-runs-alone` |
| 4.10 | Extra phases an audit added | `#phases-an-audit-added` |
| 5.1 | One phase asks a question | `#one-phase-needs-you` |
| 5.2 | One phase ended early | `#one-phase-ended-early` |
| 5.3 | The whole run is stopped | `#the-whole-run-is-stopped` |
| 5.4 | Reopened after a restart | `#reopened-after-a-restart` |
| 6.1 | Changing how the phases will run, during the requirements | `#how-phases-run-during-the-requirements` |
| 6.2 | Changing how the phases run | `#how-phases-run` |
| 6.3 | Watching the sessions | `#watching-the-sessions` |
| 6.4 | Watching one session | `#watching-one-session` |
| 6.5 | Models during the run | `#models-during-the-run` |
| 6.6 | Settings during the run | `#settings-during-the-run` |
| 6.7 | An account close to its limit | `#an-account-close-to-its-limit` |
| 7.1 | Merge: ready, and waiting for you | `#ready-to-merge` |
| 7.2 | Merge: waiting on GitHub’s limit | `#merging-waiting-on-github-s-limit` |
| 7.3 | Merge: bringing in develop | `#merging-bringing-in-develop` |
| 7.4 | Merge: waiting for checks | `#merging-waiting-for-checks` |
| 7.5 | Merge: merged | `#merged` |

Invented for the prototype:

- One made-up timeline that every page follows, starting Dec 14 at 9:05 AM: the times of day, how long each stage, phase and audit took, and the totals in the bar.
- The project (`acme-shop`, Customer returns), its phases, commits, usage figures, the agents' sentences, the worktree path, the session ids and the plan problem.
- Which phases run together, and every time and token figure. The "Up to 10%" and "Up to 15%" more tokens shown before the phases are planned assume 2% for each phase that merges back after another, in a plan of about ten phases.
- Nine requirements stages and their names. Kiln reads the real list from the installed method.
- The models each provider offers, which one it starts on for each kind of work, and `claude /login` as the command for another Claude account.
- The merge's Watch the session doesn't open; its session page is the one drawn for a single session (6.4). Screens 4.9 and 4.10 are runs of their own: 4.9 has early merges allowed, and 4.10 has phases an audit added.
- Pull request #118, its checks and their names, and every time and count on the merge page.
- The spacing of the activity lines, and "12s" on the running command.

## What It Touches

The pages before the build (starting from source material, the final review, documents found), the run page, the session page, the merge, and the data each reads. Claude's read, not confirmed: it changes screens people already run on. Most of it is layout; these need more:

- The settings the page before the PRD leaves out today, offered there and carried through to the build.
- A person's saved defaults for settings, which don't exist today.
- The command at every stop. Kiln has it today for a phase, a requirements stage and a stakeholder review. It is new for a stop of the whole run, an audit that has used all its loops and the wait before the merge, and so is a command that carries what Kiln found.
- The activity card's facts (last message, running command, recent actions), which the session output already carries, for the merge session as well as for phases.
- A fresh reading of the pull request from GitHub every few minutes while the merge session runs. Today Kiln reads it only when Merge is pressed and when the session ends, and doesn't read checks at all. Claude's read, not confirmed: the readings use GitHub's GraphQL allowance, a few calls an hour per pull request.

Running phases together won't help every plan. Checked 2026-12-21 with Kiln's own estimate on this repository's 19 plans of three or more phases, leaving out phases an audit added: 2 would have saved any time, and 12 have at least one phase whose dependencies Kiln can't read, which it then runs after every earlier one.

## People

Kiln's product owner.
