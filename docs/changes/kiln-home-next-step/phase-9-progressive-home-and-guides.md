# Phase 9: Show each line as it is ready, and describe the line as built

**Closed:** 2026-12-09

**Added by delivery audit:** 2026-12-09, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Reading the method and the repository](kiln-home-next-step-technical-design.md#reading-the-method-and-the-repository) · [The home list contract](kiln-home-next-step-technical-design.md#the-home-list-contract)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

The home screen shows each line, with its facts and controls, as soon as it is ready, on a first visit and on every rescan, and in a folder of repositories as well as in one. Every slow read leaves only its own line Checking. The list command's help and the command-line guide describe the line as it is now built.

## Acceptance criteria covered

AC-NEXT-08 (completes it; owned by phase 4), AC-CLI-01 (completes it; owned by phase 5), AC-GUIDE-01 (completes it; owned by phase 5)

## What the audit found missing

- **AC-NEXT-08:** the page can't load until every repository's full scan finishes. `runHome` in `src/home/home.ts` awaits `build()` and the first `fingerprint(...)` before `serve(...)`.
- **AC-NEXT-08:** in a folder of repositories, one repository's ready lines wait for the others' scans and run probes, on the first visit and on every rescan. `buildHomeList` scans repositories one after another and returns one list, and `rebuild` publishes only after every repository is rescanned. Each `probeRun` (up to 2 s) is awaited serially (`input.probe` calls in `scanRepository`).
- **AC-NEXT-08:** the hand-run audit history read runs inline and holds up every line in the scope, though it decides the next step and whether a line is Ready to merge. The `handRunAudits` call in `scanRepository` (`src/home/scan.ts`) should be deferred into `scan.checks` behind Checking, as `requirementsNext` defers its evidence read.
- **AC-NEXT-08:** a Finished line's landing walk runs inline and holds up other ready lines. The `landingFor` call in `scanRepository` should settle afterwards.
- **AC-CLI-01:** `kiln home list --help` and `--json` help describe the old output. The `home list` entry in `prompts/kiln-command-contracts.json` still says each line gives "group, state, sentence, steps and branch". Its `result_fields` list `sentence`, `steps (source, prd, design, plan, build…)` and `built`, and leave out `next_step`, `track` and `finished.landing`.
- **AC-GUIDE-01:** the `kiln home list` paragraph in `docs/kiln-command-line-and-bot-control.md` ("The home screen from a terminal") names the track only as "the seven stages in order, Source material to Merge". It doesn't name PRD, Technical design, Review & plan, Build and Audits. It also doesn't say what opens with More or where the list gives the documents folder and last changed.

## Phase dependencies

4 (the deferred Checking queue), 5 (the line's track and facts), 7 and 8 (the line as the guides must describe it, and the audit read this phase defers)
