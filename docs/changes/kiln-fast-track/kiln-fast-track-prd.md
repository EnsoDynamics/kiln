# PRD: Kiln Fast Track

**Track:** Full (recommended). The change alters how Kiln reads the method's stages, switches tracks during unattended runs, and decides which audits a PRD still owes on the home screen — a mistake there could silently skip reviews and audits on a PRD that needed Full or stall a run mid-flight.

**Source:** The product owner's design approved on 2027-01-01, updated for the released Enso Method tracks.

**Changes:** the start page, Settings tab, Plan tab, Models tab, run page, home screen, and terminal controls to run a PRD on the Enso Method's Full or Fast track ([Kiln Follow Your Run UI](../kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md), [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md), [Kiln Home Next Step](../kiln-home-next-step/kiln-home-next-step-prd.md), [Kiln Bot Control](../../prds/kiln-bot-control/kiln-bot-control-prd.md)). Each criterion names the earlier ones it is known to change.

**Assumptions:** [Kiln Fast Track assumptions](kiln-fast-track-assumptions.md)

**Review alongside:** [the mockups](mockups/kiln-fast-track.html), 8 numbered states in one file, picked from the strip at the top: starting from a written PRD, source material or finished documents (1.1 to 1.5), and track offers and automatic moves during a run (2.1 to 2.3).

## Summary

Kiln will let a person run any PRD on the Enso Method's **Full** or **Fast** track. Full runs every requirements stage, stakeholder review and audit that Kiln runs today. Fast shortens the requirements and the audits for clear, low-risk changes — running one PRD review round, a technical design only when needed, phase planning, every phase built and tested the same way, and one delivery audit — while starting the build without waiting for a stakeholder review.

When a PRD exists, Kiln reads the track it is on, the track it recommends, and the PRD's own reasons from the PRD itself, preselects the recommended track, and lets the person pick either track and still adjust any stop or audit limit. Before anything starts, the start card and the Settings tab make plain what Fast skips. During a run started from a brief or source material, Kiln offers Fast when a newly written PRD fits it, and moves a Fast run to Full without asking when the PRD turns out to need Full. The home screen and terminal controls follow the same two tracks.

## Business Context

Today there is no middle ground between a single-session change (`implement-from-discovery`, often finished in under an hour) and a full change PRD. A full change PRD runs every requirements stage, every phase, and up to four loops of both the delivery audit and the test audit. Across 12 past Kiln runs, the average took about 34 hours: 8.5 hours on requirements, 8.7 on planned phases, and 16.1 on audits and the fixes they produced. Even a small change just too big for one session routinely takes 10 hours or more. Worked out from those same runs, Fast is projected at roughly 14 hours, though no run on Fast has been made yet and Kiln makes no promise about time.

The Enso Method already defines both tracks (`using-the-enso-method`, "The Two Tracks", and `prd-writing-standards`, "Recommend a Track"). A PRD's header carries a **Track line** under its title stating the track it is on, which track is recommended, and the reasons specific to that PRD — for example, `**Track:** Full (Fast recommended). The search and filter are settled, they work like the rest of the orders page, and nothing stored changes.` A PRD with no Track line is on Full.

Kiln stays an optional way to run the Enso Method: this change adds no step to the method and writes nothing into a repository that the method's skills don't already write. The goal is that a clear change slightly too big for one session no longer takes a full run's time, and the person can tell before starting exactly what was left out.

Terms used below:

- A **track** is one of the Enso Method's two routes through a PRD: **Full** (every requirements stage, both stakeholder reviews, and both audits) or **Fast** (one PRD review round, a technical design only if needed, phase planning, every phase built the same way, and one delivery audit by default).
- The **Track line** is the `**Track:**` header line under a PRD's title that states which track the PRD is on, which track is recommended, the PRD's own reasons, and any extra audits requested on Fast.
- A **start from source material** begins before a PRD exists (such as from a brief or intake record). A **start from a written PRD** begins after a PRD draft already exists. A **start from finished documents** begins once requirements and phase planning are already done.

## Acceptance Criteria

### Read Each PRD's Track and Learn Both Tracks From the Method

Kiln reads each PRD's track and recommendation directly from the PRD and learns what each track runs from the installed Enso Method, rather than hardcoding method rules or inventing reasons of its own.

- [ ] **AC-METHOD-01 — Kiln reads the PRD's Track line.** For any PRD file it inspects, Kiln reads its `**Track:**` header line to determine: whether the PRD is on Fast (only when the line starts with the word `Fast`; every other case, including a missing line, is Full), which track is recommended (Fast, Full, or none), the PRD's own reasons as written on that line, and any extra delivery audit count or test audit request recorded on that line. Kiln never invents generic recommendation reasons when the PRD provides none.
- [ ] **AC-METHOD-02 — Kiln learns both tracks' stages from the installed method.** Kiln reads both Full's requirements sequence and how Fast moves through it — which stages Fast runs, replaces, or skips, and what repository evidence shows them — from the installed Enso Method, so stage changes in the method appear in Kiln without a Kiln code change.
- [ ] **AC-METHOD-03 — Kiln passes the person's track choice to requirements sessions.** Because an unattended method session never puts a PRD on Fast from a recommendation alone, Kiln tells each requirements session the track the person chose (and whether Fast was chosen against a Full recommendation) so the method writes and follows the Track line itself, without Kiln writing any Kiln-only file or format into the repository.
- [ ] **AC-METHOD-04 — An older installed method without Fast stays on Full and says why.** When the installed Enso Method defines no Fast track, Kiln runs on Full, disables choosing Fast, and states in the Track section that Fast requires updating the installed Enso Method.

### Choose a Track and See Every Difference Side by Side

Track is the first setting on a PRD's Settings tab, showing Full and Fast side by side so a person can see every skipped step before reading a paragraph.

- [ ] **AC-TRACK-01 — Track is the first section on the Settings tab.** Above **Where Kiln stops for you**, the **Track** section shows **Full** and **Fast** as two selectable columns headed by each track's name and short description of what kind of change it is for (**More to work out, or more at risk** for Full; **Clear, low-risk changes** for Fast), with no time promises and no loop numbers in those descriptions. The chosen column is highlighted from top to bottom. Beneath the headers, a comparison table lists each step as a row across both columns — **PRD review**, **Early stakeholder review**, **Technical design**, **Technical design overview**, **Design refinement**, **Final stakeholder review**, **Build, review and test**, **Delivery audit**, and **Test audit** — marking steps that run with a check and steps left out with a dash and **Skipped** (mockup 1.2).
  - Replaces in part: AC-SETTINGS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (adds the **Track** section first on the Settings tab, and makes **Early stakeholder review** and **Final stakeholder review** follow the active track; the rest remains).
- [ ] **AC-TRACK-02 — The PRD's recommendation and reasons stand above the columns.** Above the two columns sits a callout naming the recommended track and giving the PRD's own reasons, with a **Recommended** badge on that track's column header. When only source material exists and no PRD is written yet, the callout says there is no recommendation until the PRD is written and explains what Kiln will do once it is (offer Fast when Full is picked; switch to Full and say why when Fast is picked), with no badge on either column. Either track can always be selected regardless of what is recommended (mockups 1.2, 1.3 and 1.4).
- [ ] **AC-TRACK-03 — The comparison table follows the run's live settings.** Changing **Early stakeholder review**, **Final stakeholder review**, **Max delivery audit loops**, or **Max test audit loops** updates the corresponding cells in the comparison table immediately. A quiet line below the table notes that the stops and audits below can still be changed (mockup 1.2).
- [ ] **AC-TRACK-04 — The starting track follows the PRD's state and recommendation.** Before the person changes it, a PRD opens on the track given by the table below (mockups 1.1, 1.3, 1.4 and 1.5).

  | Starting from | Starting track | Recommended badge |
  |---|---|---|
  | Source material (no PRD yet) | Full | None |
  | A written PRD on Full that recommends Fast | Fast | Fast |
  | A written PRD on Full that recommends Full | Full | Full |
  | A written PRD on Full with no recommendation | Full | None |
  | A written PRD already on Fast | Fast | Whichever track the PRD recommends, if any |
  | Finished documents | The track the PRD was written on (fixed) | None |

- [ ] **AC-TRACK-05 — Track can be changed until requirements finish, then stays fixed.** A person can choose or change the track before starting and while requirements stages are still ahead (including at an early stakeholder review); a change made while a requirements stage is already running applies from the next stage to start (SWITCH-001). Once requirements are done — when starting from finished documents, at the final stakeholder review, or once the build has started — the Track section shows a single fixed row stating **Full, set when the PRD was written** or **Fast, set when the PRD was written** (mockup 1.5).

### See the Track and Five-Line Summary on the Start Card

Before a person starts a run, the start card surfaces the chosen track, the recommendation, and a uniform five-line summary of what will run and what will be skipped, so Fast is never buried in Settings.

- [ ] **AC-CARD-01 — The start card leads with the track, recommendation and reasons.** The card's first section is **Track**, showing **Full** or **Fast**, a **Recommended** badge when the chosen track matches the PRD's recommendation while requirements are ahead, the PRD's own reasons (labelled **Why Fast:** / **Why Full:** when following the recommendation, or **The PRD recommends Full:** / **The PRD recommends Fast:** when picking the other track), and a **Change track** link that opens the Settings tab at Track whenever the track can be changed and Settings is not already open. When no PRD exists yet, the reason line says there is no recommendation until the PRD is written and what Kiln will do once it is; for finished documents, it reads **Set when the PRD was written.** with no **Change track** link (mockups 1.1, 1.3, 1.4 and 1.5).
  - Replaces in part: AC-START-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (adds **Track** above the run summary and replaces the flat settings list with the five-line **This run** summary; the rest remains).
- [ ] **AC-CARD-02 — This run sums up the run in five lines on both tracks.** Under **This run** (with a **Change settings** link when Settings is not open), five labelled lines appear in the same order on both tracks and update immediately as the track or any setting changes: **Requirements**, **Build** (phases at once, any turned-off phase steps, and whether early merges are allowed), **Audits**, **Waits for you**, and **Skipped** (naming every stage of the full process this run leaves out, or **Nothing** when none is left out) (mockups 1.1, 1.3, 1.4 and 1.5).
- [ ] **AC-CARD-03 — The header names the track on finished documents and during a run.** Beside Repository and Branch in the page header, **Track** displays **Full** or **Fast** when starting from finished documents and throughout the run page (mockups 1.5, 2.1, 2.2 and 2.3).
- [ ] **AC-CARD-04 — Finished Fast documents ask to confirm the PRD review.** When starting from finished documents whose PRD was written on Fast, the confirmation checkbox reads **The PRD has been reviewed** and the prompt beneath the disabled start button reads **Confirm the review to start.**, in place of the requirements-refinement wording used for Full (mockup 1.5).
  - Replaces in part: AC-START-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (uses the review confirmation wording for finished documents written on Fast; the rest remains).

### Run Fast's Shorter Sequence Without Shortening the Build

Fast cuts review rounds and post-build audits to fit small, clear changes, while keeping every phase's build, review and test checks intact and leaving every stop and audit limit adjustable.

- [ ] **AC-FAST-01 — Fast runs only Fast's requirements stages and skips the rest.** On Fast, Kiln runs PRD drafting (if needed), one PRD review round, technical design and its review only when the PRD needs a design, and phase splitting. It skips full PRD refinement, early stakeholder review, technical design overview, design refinement, and — by default — final stakeholder review.
- [ ] **AC-FAST-02 — Fast starts the build without waiting unless Final stakeholder review is turned on.** On the Settings tab while on Fast, **Early stakeholder review** reads **Skipped on Fast**, and **Final stakeholder review** offers **Wait for me** and **Carry on without me** (defaulting to **Carry on without me** while requirements are ahead, and reading **Skipped on Fast** once requirements are done without it). With **Carry on without me**, Kiln starts the build automatically once phase planning finishes, pausing only if a build start hold blocks starting (such as a missing repository or a branch name already in use). With **Wait for me**, Kiln generates the stakeholder review package after phase planning and waits for the person before building (mockup 1.2).
- [ ] **AC-FAST-03 — Fast starts with one delivery audit loop and no test audit, and both stay adjustable.** On Fast, **Max delivery audit loops** starts at **1** and **Max test audit loops** starts at **0** (Skipped) — or at the person's saved Fast defaults (DEFAULTS-001). When starting from a written PRD or finished documents whose Track line explicitly asks for more delivery audits or adds a test audit, Kiln starts with that delivery audit count and enables the test audit (at Full's starting limit, or the count the Track line names). The person can change either limit on Settings before or during the run (never below loops already run) while keeping the PRD on Fast. Switching between Full and Fast on the same PRD remembers each track's edited audit limits for that PRD (mockup 1.2).
  - Replaces in part: AC-DEFAULTS-01, AC-DEFAULTS-02, AC-DEFAULTS-03 and AC-DEFAULTS-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (Fast keeps its own saved audit-loop defaults separate from Full's, allowing 0 for the test audit, and shows "These are your defaults for Fast." when unchanged on Fast; the rest remains).
- [ ] **AC-FAST-04 — Every phase is built, reviewed and tested the same way on both tracks.** On Fast, **Deliverable review**, **Test hardening**, and **Refactor pass** all start turned on, just as on Full, and remain individually toggleable per PRD in Settings.
- [ ] **AC-FAST-05 — A PRD built in one session gets neither audit on either track.** When phase planning confirms the work fits one session without splitting into phases, Kiln runs neither the delivery audit nor the test audit on Full or Fast, as today.
- [ ] **AC-FAST-06 — Full keeps its existing stages and audit defaults.** Full runs every requirements stage, waits at the final stakeholder review (and at the early stakeholder review according to its setting), and starts with up to **4** loops of each audit (or the person's saved Full defaults), unchanged from today.

### Keep the Plan and Models Tabs Clear on Both Tracks

The Plan tab keeps the full sequence visible with Fast's omitted stages marked Skipped, and the Models tab makes clear which work does not run on Fast.

- [ ] **AC-PLAN-01 — The Plan tab shows skipped stages in their place on Fast.** In the Plan tab's Requirements section, both tracks list Full's stages in order, with each stage Fast leaves out marked **Skipped** in place (with no model or Change control). Fast's PRD review row carries the tag **One round**, and its technical design and design review rows carry **If it needs one** and **If there is one**. The section count and overall progress bar count only the stages that run on the active track. When starting from finished documents, Requirements shows only the stages that ran, marked **Done before Kiln** (mockups 1.1, 1.5 and 2.2).
  - Replaces in part: AC-PLAN-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (shows Fast's skipped stages in place in Requirements while counting only active stages; the rest remains).
- [ ] **AC-PLAN-02 — The Models tab marks design refinement as Not on Fast.** While a PRD is on Fast, the **Refining the design** row on the Models tab reads **Not on Fast** and cannot be changed. Switching the PRD back to Full before design refinement passes re-enables that row.
  - Replaces in part: AC-MODELS-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (marks **Refining the design** as **Not on Fast** while on Fast; the rest remains).
- [ ] **AC-PLAN-03 — The run page header and progress card reflect Fast's next stop.** During a Fast run, the header's **Next stop for you** and the requirements section's rule reflect whether the build starts by itself or waits at a stakeholder review, and which audits follow the phases (mockup 2.2).

### Offer Fast or Move to Full While a Run Is Under Way

When a run begins before a PRD exists — or when a later requirements stage reveals unexpected complexity — Kiln reacts to the PRD's recommendation without silently blocking a Full run or letting a too-big Fast run slip through unchecked.

- [ ] **AC-LIVE-01 — A Full run whose new PRD recommends Fast offers to switch while carrying on.** When a run started on Full before a PRD existed and the drafted PRD recommends Fast, Kiln carries on with Full without stopping and shows a banner above the active stage card reading **Fast is recommended for this PRD**, followed by the PRD's own reasons, a sentence listing what Fast would skip under the current settings, and **Switch to Fast** and **Stay on Full** buttons. Pressing **Switch to Fast** moves the run to Fast from the next stage (SWITCH-001) and closes the banner; pressing **Stay on Full** closes the banner; changing the track in Settings or finishing requirements also clears it (mockup 2.1).
- [ ] **AC-LIVE-02 — A Fast run moves to Full without asking when the PRD turns out to need Full.** When a run on Fast — started before a recommendation existed, or started on a PRD that recommended Fast — has its PRD drafted or updated by a requirements stage (PRD review, technical design, or phase planning) to recommend Full, Kiln moves the run to Full without asking, runs the skipped Full stages the method puts next, switches stakeholder reviews and audit limits to Full's, and shows a banner above the active stage card reading **Kiln moved this to Full**, followed by the PRD's reasons, what Full now includes, and **Keep Full** and **Go back to Fast** buttons. Pressing **Keep Full** closes the banner; pressing **Go back to Fast** returns the run to Fast (restoring its Fast audit limits) and treats Fast as chosen against the recommendation (mockup 2.3).
- [ ] **AC-LIVE-03 — A person who chose Fast against a shown Full recommendation is never moved.** When a person chooses Fast while a Full recommendation is already shown (before starting, in Settings, or by pressing **Go back to Fast**), Kiln keeps the run on Fast through the rest of requirements and never switches it to Full automatically.

### Show Fast PRDs Accurately on the Home Screen

Kiln's home screen works out what runs next and which audits a PRD still owes, so it must understand Fast PRDs whether they were run in Kiln or by hand.

- [ ] **AC-HOME-01 — The home screen's next step and progress track follow a Fast PRD's route.** For a PRD on Fast, the home screen evaluates requirements progress along Fast's route from the installed method and marks stages Fast leaves out as **Skipped**, so a hand-run Fast PRD advances directly through Fast's stages without asking for Full-only stages.
- [ ] **AC-HOME-02 — The home screen counts a Fast PRD's audits by its Track line.** For a hand-run phased PRD on Fast, the home screen treats one completed whole-PRD delivery audit (either clean, or with every completion phase it added closed) as satisfying the delivery audit and marks the test audit **Skipped**, making the merge the next step — unless the PRD's Track line asks for more delivery audits or adds a test audit, in which case the home screen requires those before the merge. A PRD built in one session still shows both audits **Skipped**, and a started Kiln run still reads its audits from its own run record.
  - Replaces in part: AC-PATH-09 in `docs/changes/kiln-home-next-step/kiln-home-next-step-prd.md` (for a hand-run phased PRD on Fast, Delivery audit is satisfied after one delivery audit and its closed completion phases unless the Track line allows more, and Test audit is **Skipped** unless the Track line adds it; the rest remains).

### Control Tracks From a Terminal and Document Them in the Guides

Someone working from a terminal, or a bot acting for them, can inspect and change a PRD's track and answer mid-run offers with the same rules as the browser, and Kiln's guides explain both tracks.

- [ ] **AC-CLI-01 — Terminal status reports the track, recommendation and any active offer or move.** `kiln status` (text and `--json`) reports the PRD's active track, the PRD's recommendation and reasons when known, whether the track can still be changed, and any active mid-run Fast offer or automatic move to Full.
- [ ] **AC-CLI-02 — Terminal commands change the track and Fast settings with the same rules as the browser.** `kiln settings` lets the person set the track (`full` or `fast`), set **Final stakeholder review** (`wait` or `carry_on`) while on Fast with requirements ahead, and dismiss or answer an active mid-run track offer or move notice — enforcing the same refusals as the browser (such as once requirements are done or when the installed method has no Fast track). Starting from finished Fast documents from the terminal accepts confirming the PRD review.
  - Replaces in part: AC-ACT-01 and AC-ACT-03 in `docs/prds/kiln-bot-control/kiln-bot-control-prd.md` (adds track and Fast final-review controls to `kiln settings` and `kiln status`; the rest remains).
- [ ] **AC-CLI-03 — The guides describe Full and Fast tracks.** `README.md` explains the Full and Fast tracks, how a PRD recommends one, what Fast skips, and that every setting stays adjustable. `docs/kiln-command-line-and-bot-control.md` covers AC-CLI-01 and AC-CLI-02.

## Design to Build

The mockups start from the design the product owner approved on 2027-01-01.

**Design.** These parts are built in the mockups' arrangement on the screens named:

- On the Settings tab (before starting and during requirements): the **Track** section at the top — the recommendation callout box above the columns, the Full and Fast column headers with **Recommended** badge and top-to-bottom column highlight, the 9-row comparison table with check and dash marks, the note beneath it, and the fixed single-row Track display once requirements are done (mockups 1.2 and 1.5).
- On the Settings tab under **Where Kiln stops for you**: **Early stakeholder review** reading **Skipped on Fast**, and **Final stakeholder review** offering **Wait for me** / **Carry on without me** on Fast (mockup 1.2).
- On the start card (all start states): the **Track** section (track name, **Recommended** badge, reasons or no-recommendation note, **Change track** link) and the five-line **This run** summary (**Requirements**, **Build**, **Audits**, **Waits for you**, **Skipped**, with **Change settings** link), plus **The PRD has been reviewed** confirmation on finished Fast documents (mockups 1.1, 1.3, 1.4 and 1.5).
- In the page header beside Repository and Branch: the **Track** item on finished documents and on the run page (mockups 1.5, 2.1, 2.2 and 2.3).
- On the Plan tab in the Requirements section: Fast's skipped stages shown in place marked **Skipped**, with **One round**, **If it needs one**, and **If there is one** tags on Fast's active stages (mockups 1.1 and 2.2).
- On the run page above the active stage card: the **Fast is recommended for this PRD** offer banner and the **Kiln moved this to Full** notice banner, each with its two action buttons (mockups 2.1 and 2.3).

**Context.** These are drawn only to show where the design sits and stay as they are built in Kiln:

- The rest of the start page and run page: top header bar, progress bar layout, tabs, Models tab structure, Accounts card, live session cards, and the other Settings sections (**Phases**, **Audits, after the last phase**, **While it runs**, **Branch**).
- Kiln's home screen layout (not drawn; only its stage routing and audit calculations change per AC-HOME-01 and AC-HOME-02).
- All sample content: the example PRDs (Order history search and Customer returns), their reasons, times, models, version numbers and usage percentages.
- The light strip across the top of the mockup file, which is for the reviewer.

The product owner reviewed and approved the start card, the Track section in Settings, and the recommendation. The two banners during a run (mockups 2.1 and 2.3) were shown and not commented on.

## Out of Scope

- Separate settings for how many PRD refinement rounds or design refinement passes to run. One track choice sets them.
- Time estimates or promises for how much faster Fast will be.
- Locking a PRD to either track based on its recommendation; either track can always be chosen.
- Changes to any Enso Method skill (the two-tracks specification is already released in the Enso Method).
- Retroactively changing runs already started before this feature is released; they continue on Full as today.
