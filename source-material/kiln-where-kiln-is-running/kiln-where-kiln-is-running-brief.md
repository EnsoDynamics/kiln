# Brief: Where Kiln is running

Source material for a PRD. Nothing here is a requirement until the PRD states it.

There are no screens. This came out of a conversation on 2026-12-15 between Kiln's product owner and Claude, alongside the home screen design in `source-material/kiln-home-find-your-work/`. The owner left it to Claude whether the two are one change: "There's something that is kind of separate from it, but if we're going to do all this, it may or may not be good to group in the same change period. I'll let you ultimately make that decision or recommendation anyway later." Claude's decision: two changes, each with its own brief, because this one is about Kiln's terminal and commands and that one is about the list on the home page. Everything quoted is the owner's, as typed or dictated, with only obvious dictation errors fixed. Everything else is labelled.

## Kiln's product owner, 2026-12-15: the concern

> "The other thing that I'm often confused about now is that it used to be, when I used the kiln run command, that if I used that, that was an instance running. If I killed it, it was only related to that one. Now that we just start kiln in some directory and I can launch multiple things from it, it's sort of like it's still running somewhere, but I often don't really know where it's running anymore. Even as the creator of this thing, I still don't even exactly know what's going on."

> "I think that it will have one homepage per directory that you started in, and I'm not even totally sure about that. That means if I start kiln from a different directory, I could have two home screen kiln instances running at the same time. If I actually click Review and Start, does that launch another process, or only once I click Start, the build? Meaning, if I killed the original kiln that was just the homepage, the other build would continue to run, or would that wind up getting killed too?"

> "Right? You can probably start to see why I'm a little bit concerned about this, because now, if I have some kiln running somewhere and one of the 100 terminal windows that I have open at any given point (and I don't know where it's at), it's like a whole bunch of things could sort of be dependent on that. I'm not really sure what to do about that at all. I just feel some discomfort with it."

They asked for a recommendation.

## How it works today

Claude's reading of the code on 2026-12-15 (`src/home/home.ts`, `src/home/hand-over.ts`, `src/control/private-state.ts`), not the owner's words. It answers the owner's questions above.

- There is one home screen per folder or repository `kiln` is started in. Two folders means two home screens running at once. Running `kiln` again in the same one does not start a second: the same version of Kiln says which terminal and process already has it, and a newer version takes the home screen over (Kiln One Home Screen).
- Review and start, or Open, launches a separate Kiln process for that item. Start then runs the build inside that process.
- Ctrl-C in the home screen's terminal, or closing that terminal, stops every build that home screen launched, at once and without asking. A crash or a hard kill leaves them running, and so does a takeover by a newer Kiln: the builds the old home screen started carry on.
- A build started with `kiln run` in its own terminal is not affected by any home screen.
- `kiln status` lists builds and leaves home screens out.
- The home page does not say which terminal it runs in. Kiln does not set its terminal's title. The only name it has for its terminal is a device name such as `ttys012`.
- Exit Kiln on the home page stops the home screen and what it launched from the browser.

## Kiln's product owner, 2026-12-15: on letting builds outlive the terminal

Claude first recommended that closing the terminal should no longer stop builds. The owner turned that down:

> "your whole thing about closing the terminal no longer stops builds. I'm actually slightly concerned about that. That makes me feel like you're doing some sort of nohup thing, where we're launching it in the background, I'm not sure that that makes me more comfortable. It's just one of many terminal windows that I probably have open somewhere, and I'm just not clear where it is."

Claude's revised recommendation, which the owner accepted below, therefore keeps today's rule: the terminal `kiln` was run in is Kiln, and closing it stops what it started. Nothing is moved into the background.

## What the owner agreed to

Claude's revised recommendation, in Claude's wording. The owner's answer to it: "Okay, that sounds good. I'm good with your revised recommendations, so let's write this up now." Option chosen, wording not theirs.

1. **Kiln names its terminal tab.** The tab title reads something like "Kiln · {folder} · 2 building", so it stands out among many open terminals.
2. **Ctrl-C asks first when builds are running.** It lists what would stop and needs a second Ctrl-C.
3. **`kiln status` lists home screens.** From any terminal it shows each one's folder, when it started and what it is building.
4. **The home page says where it runs from.** It shows the folder and the start time, next to Exit Kiln.

Said with the recommendation, also Claude's:

- Kiln cannot ask anything when a terminal window is closed outright. Most terminal apps warn before closing a tab with a program running; this was not checked for the owner's terminal.
- The wording of the tab title, of the Ctrl-C question and of the new `kiln status` lines is not settled.

## What it is not

No background or `nohup` style running: the owner's concern, quoted above. No change to what closing the terminal does: part of Claude's revised recommendation, which the owner accepted.
