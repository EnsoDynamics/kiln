# Brief: Kiln home, find your work and where Kiln is running

Source material for a PRD. Nothing here is a requirement until the PRD states it.

**Owner:** Kiln's product owner · **Started:** 2026-12-15 · **Status:** Approved 2026-12-15
**Prototype:** [kiln-home-find-your-work-prototype.html](kiln-home-find-your-work-prototype.html) (mock data only). It opens by playing the reading of the folder; add `#reading` to the address to hold it part way through, or `#read` to open it with everything read. Its Claude Design sources are in `design-canvas-sources/`. It shows what to build; its data and wording are placeholders.

The owner on the board, 2026-12-15: "I think it looks good now. The UI part looks good anyway." And then: "let's write this up now", with the prototype brought into the repository "so that we can proceed to build it from there."

This brief has two parts, built as one change. The first is the list on the home page, which the prototype shows. The second is knowing where Kiln is running, under "Second part: where Kiln is running"; it has no screens.

## Why This, Why Now (required)

Reported by the owner on 2026-12-15, after the home screen's first redesign and its follow-ons had shipped:

> "It still just seems very overwhelming when you get here."

> "It's better than it used to be, but again, it's still kind of a little overwhelming."

Three things on the screen, and one thing missing:

**Reading goes quiet before it is finished.** In a folder with many repositories: "It starts out with the spinner, but then the spinner kind of goes away. It's still loading stuff, but you can't really tell that."

**The thing just worked on is hard to find.** "Most of the time, if I'm here, it's because I was just working on something that now I want to actually kick off and continue with. I always have a hard time finding it." And: "It seems like the ones that were most recently modified are highly likely to be ones that you want to do anything with, and it's hard to find them." The owner was unsure of the answer: "I don't know if it should be the default view or what, because grouping them in these whole things about 'ready to start' or whatever is helpful."

**Branch, folder and last change are hidden behind More.** "My original thought with the 'more' and 'less' links was that that would just be for the short description that goes with the name of it. It would basically display the first line of it, and then you'd have to click 'more' for the rest of it. Somehow, the stuff like the branch, the folder, and the last change got grouped with that somehow, and I don't think it should. I feel like that stuff should be on here with it and with all of this stuff."

**There is no search.** "If you know the name of what you want to work on, or at least some portion of the name, you could start typing it somewhere at the top in a search bar."

## How We Got Here

The home screen came from Kiln Home Status and Navigation, then Kiln Home Next Step (the next skill and the track on every line), Kiln Home Why Is This Here and Kiln Home Unrecognized Source Folders. Kiln Home Next Step put Branch, Documents and Last changed behind More, on the owner's remark then that they were unsure what they were doing on the line. Having used it, they want them back on the line.

Read from the code on 2026-12-15 (`view/src/screens/Home.svelte`, `view/src/components/LineDetails.svelte`): the page shows a small "Reading …" line only while repositories are still being scanned. After that, each line still being read says "Checking next step…" in its own place with nothing moving, and nothing at the top of the page says reading continues.

## Where This Is Headed

Not discussed.

## What It Should Do (required)

**One progress line stays until reading is finished.** While repositories are read it says how many of them are read and which one is being read; then it says how many lines have their next step worked out. It stays in view while the page scrolls and leaves when everything is read. A line still being checked has a moving mark beside "Checking next step…".

**Search at the top.** Typing narrows the whole list as each letter is typed, over each line's name, repository, branch and folder, including Finished and Set aside. It says how many match, and what to do when nothing does.

**Branch, Documents and Last changed are on every line.** More and Less only open and close a summary too long for one line. A change in the last day reads brighter than an older one.

**Recently changed, on top.** A short list above the groups holds the lines changed most recently, each also still in its own group below. The owner on seeing it: "it looks better on the recently changed". Each row says what the next session would run, in the same words as the full line, and has one button, so nothing has to be found further down first. The owner's reason:

> "If there's a whole ton of stuff on the screen and I see it, and I'm like, 'Well, yeah, that's it,' before I just say 'open' or whatever, I want to see what the next step is: that it would run or something like that."

A row does not jump down to its line in the list. The owner on that idea: "it's a little bit weird between that selection and the selection to just open it. That seems nonstandard to me."

**Every line with a next step says it before it is opened.** That includes Ready to start lines.

Two parts of the board are Claude's proposals. Each was named to the owner as an addition, and the owner approved the board with them on it without speaking to either one:

- **Ready to start and Not ready yet lines have no track.** Every one showed the same empty track, which was most of that group's height. They keep the one line saying what the next session runs. This reverses "a track on every line" from Kiln Home Next Step for these two groups.
- **The top of the page is shorter.** The paragraph under the heading is gone, the two "Reading …" lines are folded into the progress line, and the repositories with nothing in them are one line, "Nothing in 8 others", with Show.

## Second part: where Kiln is running

There are no screens for this part. It came out of the same conversation on 2026-12-15 between Kiln's product owner and Claude. Everything quoted is the owner's, as typed or dictated, with only obvious dictation errors fixed. Everything else is labelled.

### Kiln's product owner, 2026-12-15: the concern

> "The other thing that I'm often confused about now is that it used to be, when I used the kiln run command, that if I used that, that was an instance running. If I killed it, it was only related to that one. Now that we just start kiln in some directory and I can launch multiple things from it, it's sort of like it's still running somewhere, but I often don't really know where it's running anymore. Even as the creator of this thing, I still don't even exactly know what's going on."

> "I think that it will have one homepage per directory that you started in, and I'm not even totally sure about that. That means if I start kiln from a different directory, I could have two home screen kiln instances running at the same time. If I actually click Review and Start, does that launch another process, or only once I click Start, the build? Meaning, if I killed the original kiln that was just the homepage, the other build would continue to run, or would that wind up getting killed too?"

> "Right? You can probably start to see why I'm a little bit concerned about this, because now, if I have some kiln running somewhere and one of the 100 terminal windows that I have open at any given point (and I don't know where it's at), it's like a whole bunch of things could sort of be dependent on that. I'm not really sure what to do about that at all. I just feel some discomfort with it."

They asked for a recommendation.

### How it works today

Claude's reading of the code on 2026-12-15 (`src/home/home.ts`, `src/home/hand-over.ts`, `src/control/private-state.ts`), not the owner's words. It answers the owner's questions above.

- There is one home screen per folder or repository `kiln` is started in. Two folders means two home screens running at once. Running `kiln` again in the same one does not start a second: the same version of Kiln says which terminal and process already has it, and a newer version takes the home screen over (Kiln One Home Screen).
- Review and start, or Open, launches a separate Kiln process for that item. Start then runs the build inside that process.
- Ctrl-C in the home screen's terminal, or closing that terminal, stops every build that home screen launched, at once and without asking. A crash or a hard kill leaves them running, and so does a takeover by a newer Kiln: the builds the old home screen started carry on.
- A build started with `kiln run` in its own terminal is not affected by any home screen.
- `kiln status` lists builds and leaves home screens out.
- The home page does not say which terminal it runs in. Kiln does not set its terminal's title. The only name it has for its terminal is a device name such as `ttys012`.
- Exit Kiln on the home page stops the home screen and what it launched from the browser.

### Kiln's product owner, 2026-12-15: on letting builds outlive the terminal

Claude first recommended that closing the terminal should no longer stop builds. The owner turned that down:

> "your whole thing about closing the terminal no longer stops builds. I'm actually slightly concerned about that. That makes me feel like you're doing some sort of nohup thing, where we're launching it in the background, I'm not sure that that makes me more comfortable. It's just one of many terminal windows that I probably have open somewhere, and I'm just not clear where it is."

Claude's revised recommendation, which the owner accepted below, therefore keeps today's rule: the terminal `kiln` was run in is Kiln, and closing it stops what it started. Nothing is moved into the background.

### What the owner agreed to

Claude's revised recommendation, in Claude's wording. The owner's answer to it: "Okay, that sounds good. I'm good with your revised recommendations, so let's write this up now." Option chosen, wording not theirs.

1. **Kiln names its terminal tab.** The tab title reads something like "Kiln · {folder} · 2 building", so it stands out among many open terminals.
2. **Ctrl-C asks first when builds are running.** It lists what would stop and needs a second Ctrl-C.
3. **`kiln status` lists home screens.** From any terminal it shows each one's folder, when it started and what it is building.
4. **The home page says where it runs from.** It shows the folder and the start time, next to Exit Kiln.

Said with the recommendation, also Claude's:

- Kiln cannot ask anything when a terminal window is closed outright. Most terminal apps warn before closing a tab with a program running; this was not checked for the owner's terminal.
- The wording of the tab title, of the Ctrl-C question and of the new `kiln status` lines is not settled.

### What it is not

No background or `nohup` style running: the owner's concern, quoted above. No change to what closing the terminal does: part of Claude's revised recommendation, which the owner accepted.

## How It Should Work and Feel

The owner asked that the screen keep Kiln's overall look and feel, and added: "If there's something to improve the UI/UX of it, I would definitely consider doing that."

## What Matters Most

Not discussed.

## What It Is Not

For the list on the home page: not discussed. For where Kiln is running: under "What it is not" in the second part.

## Approach

Claude's read, from the approved prototype: rework the existing home screen in place, with the same groups, lines, buttons and flows.

The owner raised a second concern in the same conversation, not knowing where Kiln is running, and left it to Claude whether it belongs in this change: "There's something that is kind of separate from it, but if we're going to do all this, it may or may not be good to group in the same change period. I'll let you ultimately make that decision or recommendation anyway later." Claude first brought it in as a brief of its own. The owner, on seeing two lines on the home page: "well i'd have to run all of these skills twice, but you tell me, which way is better and why?" Claude's decision: one change with two parts. The second part is small, both parts change the home page, and one change is one PRD, one design and one build.

## What Good Looks Like (required)

The owner was asked twice and did not answer. Their statement of the problem is the nearest thing to a measure: "Most of the time, if I'm here, it's because I was just working on something that now I want to actually kick off and continue with. I always have a hard time finding it."

Claude's read, not confirmed: the owner opens the home screen in a folder of many repositories and has the thing they were just working on in front of them without scrolling, and can tell at any moment whether the page is still reading.

## Still Open

None.

## What the Prototype Settles (required)

The prototype covers the first part only. Nothing in the second part is drawn, including the folder and start time next to Exit Kiln.

The whole home screen list is the design, to be built as drawn: the progress line, the search and its results, the repository chips with "Nothing in 8 others", the Recently changed rows, the full lines with their facts and next step, the lines without a track under Ready to start and Not ready yet, and the folded Finished and Set aside groups.

Drawn only to show where the design sits, and not changed by it: the top bar, the line with the folder and its repositories, the heading and Bring in something new, the Needs you panel, the track itself, Why is this here?, Set aside with its Undo, and Put back.

## Placeholders in the Prototype

The folder, repositories, work items, times, branches and counts are invented. Three rows under Recently changed is a first guess, and so is which lines can appear there (Idle, Ready to start and Not ready yet, and not Needs you or Working now, which are already at the top). "Brighter within the last day" and "a summary too long for one line" are drawn with invented cut-offs. Open, Review and start, Why is this here?, See what to fix, Bring in something new and Exit Kiln are drawn but do nothing; their flows do not change. Fetch replays the reading so it can be watched.

## What It Touches

The first part: Kiln's home screen (`view/src/screens/Home.svelte` and its line components). Claude's read, not confirmed: it changes a screen people already use, but only how the list is shown and searched, and nothing a run does depends on it. Every fact on a line is one the home screen already reads. The one thing it may not have today is how far the reading has got, as counts, for the progress line.

The second part: how the home screen handles Ctrl-C (`src/home/home.ts`), the terminal tab title, `kiln status` (`src/control/private-state.ts`), and one line on the home page. Claude's read, not confirmed: the Ctrl-C change is the one that touches something people already run on, since it decides when running builds are stopped.

## People

Kiln's product owner.
