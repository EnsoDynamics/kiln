# Phase 12: Draw each track step and audit by its own evidence

**Closed:** 2026-12-10

**Added by delivery audit:** 2026-12-09, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Reading the method and the repository](kiln-home-next-step-technical-design.md#reading-the-method-and-the-repository) · [Phase membership and audit decisions](kiln-home-next-step-technical-design.md#phase-membership-and-audit-decisions) · [The home list contract](kiln-home-next-step-technical-design.md#the-home-list-contract) (Drawing the track)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

Each requirements step on the track is done only when its own record or the repository shows it, never while that evidence is still being read, and a step a Kiln run went past without running is drawn Skipped. The phase-plan step of a PRD built whole is done once its build is. A hand-run delivery audit stops being current when the build's own Markdown changes. The Source material tip names `requirements-intake` whenever the material has an intake record, and every line's track lines up.

## Acceptance criteria covered

AC-PATH-03 (completes it; owned by phase 5), AC-PATH-05 (completes it; owned by phase 5), AC-PATH-06 (completes it; owned by phase 5), AC-PATH-08 (completes it; owned by phase 5), AC-PATH-09 (completes it; owned by phase 3)

## What the audit found missing

- **AC-PATH-03:** the phase-plan step of a PRD built whole by hand is drawn Skipped. `statusesOf` (`src/home/scan.ts`) has no case for `builtWhole`. With a phase-split binding such as `{ file: "phase-*.md" }`, the evidence shows that stage `not_done`, and because it is behind the frontier it falls into the `"skipped"` branch, with the tip "The method doesn't run it for this PRD."
- **AC-PATH-03 / AC-PATH-05:** while a line's evidence is still being read, `statusesOf` draws every stage behind the frontier done (its last branch, documented in its comment). On a build line in a deferred scan, steps the evidence later shows not done, such as a design overview never made, are filled while the line says Checking, then flip to Skipped. A stage with evidence still pending should stay to come.
- **AC-PATH-05:** a requirements stage a Kiln run passed without a session is drawn done. In `statusesOf`, `index < covered` (every stage up to the last milestone the run's record accepted, or all once its requirements closed) is checked before `shows[index] === "not_done"`, so a stage the run's record shows it passed without running ("Passed X, which the method didn't run for this PRD", `advanceCursor` in `src/requirements/rows.ts`) is filled. Only a wholly missing design escapes, through `bypassed`. Both `statusesOf` calls are affected: the PRD line's and the run-from-source line's in `scanRepository`.
- **AC-PATH-06:** tracks don't align on lines whose end mark is highlighted. In `view/src/components/HomeTrack.svelte`, each end column (`.end`) is `flex: none`, as wide as its name, and that name turns bold (`.name.now`, `font-weight: 600`) when its mark holds the highlighted step: Source material on a Not ready yet line, Merge on a line waiting for its merge. The bold name is wider, so those lines' bars start later or end earlier than other lines'.
- **AC-PATH-08:** the Source material mark's Done tip leaves out `requirements-intake` when the folder holds both a brief and an intake record. The source loop of `scanRepository` (`named()`) and `src/requirements/source.ts` pick the brief first, so `kind` and `origin.kind` are `"brief"`. That feeds `sourceTrack` (ready source lines), the run-from-source line's `source` skill, and `fromIntake`'s `record.origin` branch (PRD lines). Each should name the skill when the material has an intake record.
- **AC-PATH-09:** a hand-run delivery audit stays current after a later commit changes Markdown that is part of the build. `handRunAudits` (`src/home/audits.ts`) treats every `.md` file outside the PRD folder as a note (`otherWork`), not only notes such as a changelog entry, so an edit to a guide this PRD requires (`README.md`, `docs/kiln-command-line-and-bot-control.md`) or to a `SKILL.md` in a repository whose implementation is Markdown leaves the audit done and the line Ready to merge. A Markdown file the phase or build commits changed is part of the build.

## Phase dependencies

5 (`buildTrack` and `HomeTrack`), 8 (`statusesOf` and `handRunAudits`), 10 and 11 (their changes to the same scan, which this phase builds on)
