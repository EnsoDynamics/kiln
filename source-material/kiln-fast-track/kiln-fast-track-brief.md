# Brief: Kiln fast track

Source material for a PRD. Nothing here is a requirement until the PRD states it.

**Owner:** Kiln's product owner · **Started:** 2027-01-01 · **Status:** Approved 2027-01-01. The owner: "Okay, I think it looks good now", and, once it was agreed that a person can still change the audit limits on Fast, "as far as the Kiln UI goes, we're square."
**Prototype:** [kiln-fast-track-prototype.html](kiln-fast-track-prototype.html) (mock data only), one file with all 8 screens. It opens on a short PRD ready to start. Every other screen has its own address (What the Prototype Settles). It shows what to build; its data and wording are placeholders. `design-canvas-sources/` holds the Claude Design board it was made from.

## Why This, Why Now (required)

There is nothing between a change small enough for `implement-from-discovery` and a full change PRD. With the first, "I can get it done pretty quickly, sometimes within an hour". The second runs every requirements stage, every phase, the delivery audit and the test audit: "Even a small one can be 10 hours." The owner: "Then we go from that all the way to a full-blown change PRD. Is there some ground in between?"

The changes caught in that gap are "things that you would hope to be able to do in a single session, but it's just a little bit too big."

## How We Got Here

Kiln runs every PRD the same way: the requirements stages, the phases, then up to 4 loops of each audit. A person can lower the audit limits or skip steps inside a phase for one PRD, but can't shorten the requirements.

On 12 past runs, the average was about 34 hours: 8.5 on requirements, 8.7 on the planned phases and 16.1 on the audits and the fixes they led to. Worked out from those same runs, Fast would take about 14. That is a projection. No run on Fast has been made.

## Where This Is Headed

The track belongs to the Enso Method, not to Kiln. The owner: "you should be able to use it entirely on your own, just drive Claude Code sessions on your own with it, and not have to use anything like Kiln. If you do use Kiln, Kiln can then do those settings for you."

The usual start is a chat. The owner works a small change out there, then asks: "do you think you can just do this in one session with Implement from Discovery?" When the answer is no, that chat writes the short PRD with its acceptance criteria and says which track it recommends. Kiln then starts from that PRD.

## What It Should Do (required)

**Choosing a track.** Every PRD runs on Full or Fast. The person chooses, before or during a run: "I'm on board with not forcing it to either full or fast, but letting the user choose." Track is the first thing on the Settings tab. Full and Fast are two columns there, each headed by its track, with the picked one lit from top to bottom. Every step has a row, and each column shows whether its track runs that step or skips it, so the difference can be seen before anything is read. The owner had found that "there's more that's skipped that it's just not telling me. I feel like we should point that out", and, of a plainer table, "it just reads as a lot of text."

**Recommending one.** The track the PRD recommends is marked Recommended and already picked. What is recommended, and why, stands on its own above the columns, because "people aren't going to understand when they need the full, and of course everyone wants it fast". The recommendation and its reasons come from the PRD: "Kiln shouldn't just be blindly saying that. It should be written into it." "[The] Enso method has to write that text out so that it's sitting right there already, and Kiln is just reading it." They are "specific to that PRD, not just a recommendation in general", and rest on "the nature of the requirements itself, not purely the number of phases."

**On the start card.** The card states the track, whether the PRD recommends it and why, with a Change track link to Settings, the same way it states models and settings. It has to be there as well as in Settings: "if it was buried in settings, then people might not realize that there is a faster method to do it."

**Seeing what will happen.** Under the track, the card sums up this run in five lines that are the same on both tracks: requirements, build, audits, where Kiln waits, and what is skipped. They follow the track and every setting. The plan lists the same stages on both tracks, with the ones Fast leaves out marked Skipped.

**What Fast runs.** One review round on the PRD, a technical design with one review only when the PRD needs a design, the phase split, the phases, and one delivery audit whose gaps are then built. It skips both stakeholder reviews, the technical design overview, design refinement and the test audit. Fast starts the build without waiting: "I definitely agree that fast starts building without waiting for you." Each phase is built, reviewed and tested the same way on both tracks.

**What Full runs.** What Kiln runs today, with up to 4 loops of each audit: "If we had a full PRD that, in theory, somebody reviewed the whole stakeholder review package in detail and said to go, I feel like it should default to 4 for that."

**Changing the settings on Fast.** One delivery audit loop and no test audit are where Fast starts, "kind of default", not a limit. "If you already have fast clicked off, you should still be able to go down below and set the delivery audit loops to 2 and the max test audit loops from 0 to 1 or something else. You could still basically override them if need be." The person can also have Kiln wait before the build. The PRD stays on Fast, and everything that says what runs or is skipped follows the change.

**When only a brief exists.** There is nothing to recommend yet, and the page says so. Full is picked. Once the PRD is written, a run on Full is offered Fast if the PRD recommends it, and carries on meanwhile. The offer says what Fast would skip.

**When Fast turns out not to fit.** A run on Fast moves to Full without asking if the PRD recommends Full, and says why: "I think I agree that Kiln moves a too-big fast run to full without asking." The person can move it back. A person who picks Fast against a recommendation already shown is never moved.

**Starting from finished documents.** There is no track to choose, because the requirements are done. The page states the track the PRD was written on. That track only sets the audit limits the run starts with, and they can be changed in Settings, as on any run.

**A PRD built in one session.** It gets neither audit on either track, as in Kiln today.

## How It Should Work and Feel

- **Not overwhelming.** "If you don't understand the method thoroughly, it can be overwhelming. I really don't want it to be overwhelming." So there is one choice that sets everything, and no setting for how many refinement rounds or design passes to run.
- **Each fact appears once.** A track's own description says what kind of change it is for. It never states a number that Settings can change: "It seems weird that we're even mentioning that there, because you can configure the number of delivery audit loops or test audit loops." The columns show the numbers as they are set now.
- **No promise about time.** "I don't want to give people too high of hopes if it's not true."

## What Matters Most

Claude's read, not confirmed: the owner came back to two things more than once. What Fast skips has to be plain before anyone picks it, and the recommendation has to be the PRD's own.

## What It Is Not

- A lock. Either track can be picked for any PRD, whatever is recommended.
- A way to cut checks from a PRD that was reviewed in full.

## Approach

One named choice that sets where every setting starts, rather than a separate setting for each loop and stage. The owner had first thought of limits on each loop, and was worried about "all these settings".

## What Good Looks Like (required)

The owner gave no measure. Claude's read, not confirmed: a change slightly too big for one session no longer takes a full run's 10 hours or more, and the person could tell before starting what was left out.

## Still Open

Nothing.

## What the Prototype Settles (required)

The owner worked through the Track section in Settings, the start card and the recommendation; these are to be built as drawn. Kiln's existing start page, run page, plan and other settings are drawn from the mockups they were built from, and nothing in them changes beyond the track.

| Screen | Address |
|---|---|
| A short PRD from a chat, Fast recommended | `#Main` |
| Settings, with the two tracks side by side | `#StartFastSettings` |
| A PRD with more to work out, Full recommended | `#StartRecommendsFull` |
| Only a brief so far, nothing to recommend | `#StartFromBrief` |
| A finished PRD, its track already set | `#StartFromDocs` |
| A run on Full whose new PRD fits Fast | `#Run` |
| A run on Fast | `#RunFast` |
| A run Kiln moved to Full | `#RunMovedToFull` |

The owner reacted to the start and Settings screens. The two messages during a run (`#Run`, `#RunMovedToFull`) were shown and not commented on.

## Placeholders in the Prototype

- The PRDs, Order history search and Customer returns, and the reasons shown for each.
- Every time, model, version number and percentage.

## What It Touches

- **Kiln's start page, run page, plan and settings.**
- **Kiln's home screen,** which is not drawn. It works out which audits a PRD still needs, so it has to know a PRD on Fast needs one delivery audit and no test audit, or it will keep asking for more.
- **The Enso Method, which comes first.** It decides the recommendation, writes it in the PRD and defines what Fast skips. That change was approved and released on 2027-01-01 (`enso-method` `bf25c4e`; `using-the-enso-method`, "The Two Tracks", and `prd-writing-standards`, "Recommend a Track"). A line under the PRD's title carries both the track the PRD is on and the recommendation, with the reasons after: `**Track:** Full (Fast recommended). {reasons}`. A PRD with no such line is on Full. In a run nobody is watching, a recommendation alone never puts a PRD on Fast, so Kiln has to pass the person's choice on.
- **How Kiln learns the stages.** Checked in the code on 2027-01-01: one session reads the method's list of requirements stages, and Kiln saves one list for each version of the method and uses it for every PRD (`src/requirements/plan-read.ts`, `src/requirements/plan.ts`). Read from the released method, that list is still Full's nine stages. How a PRD on Fast moves through them comes back only as separate routes, keyed on its Track line, which the home screen uses and a run's plan doesn't. Kiln also adds its own early and final stakeholder reviews to the list (`src/requirements/rows.ts`), which Fast skips.

Claude's read, not confirmed: this **changes something people already run on**, but Full stays the default and runs as it does now.

## People

Kiln's product owner, for everything here.
