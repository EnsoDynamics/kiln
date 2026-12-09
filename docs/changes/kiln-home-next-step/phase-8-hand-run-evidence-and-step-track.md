# Phase 8: Answer from the repository's evidence, step by step

**Closed:** 2026-12-09

**Added by delivery audit:** 2026-12-09, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** [Kiln Home Next Step](kiln-home-next-step-prd.md)
**Technical design:** [Reading the method and the repository](kiln-home-next-step-technical-design.md#reading-the-method-and-the-repository) · [Phase membership and audit decisions](kiln-home-next-step-technical-design.md#phase-membership-and-audit-decisions) · [The home list contract](kiln-home-next-step-technical-design.md#the-home-list-contract)
**Phase plan:** [Execution order](kiln-home-next-step-phase-plan.md)
**Model tier:** standard

## Summary

Work done by hand, or between Kiln sessions, gets the one next step the method's map and the repository's history support, and Unknown, with the last fact Kiln can establish, wherever the evidence is incomplete, conflicting or older than the work. Each step of the track is done, skipped or to come by its own evidence rather than by a count, and a hand-run delivery audit stays current only while nothing it covered has changed in any repository the plan names.

## Acceptance criteria covered

AC-NEXT-03 (completes it; owned by phase 4), AC-NEXT-07 (completes it; owned by phase 4), AC-PATH-03 (completes it; owned by phase 5), AC-PATH-05 (completes it; owned by phase 5), AC-PATH-09 (completes it; owned by phase 3)

## What the audit found missing

- **AC-NEXT-03:** header markers can't be read. `Observation` and `readObservations` in `src/requirements/plan.ts`, and `holds` in `handRunStage` (`src/home/next-step.ts`), know only `file`, `noFile` and `commit`. So a follow-on PRD (`**Follow-on to:**`) that is refined but has no review package is named `technical-design-writing-standards`, where the method's map puts the package first. `prompts/requirements-plan.txt` asks for no marker evidence.
- **AC-NEXT-03:** freshness can't be read: the overview's recorded design hash and the package's source hashes. A stale overview or an early package counts as done. `handRunStage` takes the furthest stage done, so an early package moves a refined PRD past the whole design to phase-split. The second `technical-design-overview` occurrence is satisfied by the first overview's file. A freshness observation belongs in `plan.ts` (`Observation`, `readObservations`), `handRunStage` and the plan-read prompt.
- **AC-NEXT-03:** shallow or incomplete history is read as complete. `commitReader` in `src/home/next-step.ts` never checks `git rev-parse --is-shallow-repository`, and its scopes come only from the current folder name, so a renamed PRD folder's earlier commits are missed.
- **AC-NEXT-03:** conflicting records resolve by priority instead of Unknown. One example is a refinement state file beside a completion commit for the same stage. `handRunStage` evaluates routes first and returns `done: furthest + 1`.
- **AC-NEXT-03:** a `{name}-pending-feedback-changes.md` file is ignored once the build has begun. Routes are checked only in `handRunStage`, which only `requirementsNext` reaches. The `buildFrom` branch and the ready-to-merge branch of `scanRepository` (`src/home/scan.ts`) name a phase, an audit or the merge instead.
- **AC-NEXT-03:** phase documents written by hand after a stopped run whose record still has its requirements open give "Build the whole PRD". `buildReached` (`src/home/scan.ts`) is false, so `requirementsNext` → `handRunStage` → `answerStep` names the whole build instead of the first open phase by `phaseStep`.
- **AC-NEXT-03:** the run's recorded step wins over the evidence when the evidence gives no known step. That covers a failed history read, a plan without bindings, and evidence that shows stages done past the recorded one. The `fromRecord` return in `requirementsNext` (`src/home/scan.ts`) should give Unknown when the report is older than what the repository shows.
- **AC-NEXT-03:** a paused, held or not-started run's line ignores work done by hand while it is stopped. The `probe?.line` branch of `scanRepository` goes to `liveNext` and never weighs the repository's evidence as `requirementsNext` does.
- **AC-NEXT-07:** `liveNext` (`src/home/scan.ts`) returns `unknown("Its run doesn't say what it runs next.")` with no last fact, though the line's `stand` is known.
- **AC-NEXT-07:** with the plan unavailable, a paused, held or not-started run's reported next skill is used unchecked. The `!plan && !active` row in `src/engine/snapshot.ts` comes from `expectedStage(state)`, `runSteps` returns it as `following`, and `liveNext` names it. None of `recordedStep`'s checks apply: report against tip, files unchanged, skill placed exactly once.
- **AC-NEXT-07:** a run started from source material always gets the reason "The work changed after the run last reported what runs next." when the plan is unavailable. The source-run loop of `scanRepository` calls `requirementsNext` with `tip: undefined`, so `recordedStep` never compares the report with the run branch's tip.
- **AC-PATH-03 / AC-PATH-05:** requirements steps are filled by count. `buildTrack` (`src/home/track.ts`) draws every step before `requirements.done` done, and every step done once `requirements.finished`. `scanRepository` passes `finished: true` whenever `buildFrom` holds. So a step the work went past without running, such as a design overview never made, is drawn done instead of Skipped. Only a wholly missing design is drawn Skipped, through `designSkip`. Each step should be marked done, skipped or to come from its own record or evidence.
- **AC-PATH-05:** the technical design is drawn done for a PRD the method will build whole without one. With `wholeNext`, `scanRepository` passes `finished: false` and a full count, and `designSkipped` applies only when `finished`.
- **AC-PATH-03:** in a plan that repeats a skill, the track fills up to that skill's first occurrence. `recordedDone` takes its index from `recordedStep`'s `findIndex` by skill.
- **AC-PATH-09:** a hand-run delivery audit stays current after a later commit changes a file outside `owned`, such as a new source file or a module only a refactor touched. In `handRunAudits` (`src/home/audits.ts`), `owned` holds only files changed by commits that also touched the PRD folder.
- **AC-PATH-09:** a hand-run delivery audit stays current after a change in another repository the plan's phases name. `handRunAudits` and its call in `scanRepository` read only the PRD repository's history.

## Phase dependencies

3 (`handRunAudits`), 4 (the method plan, its bindings and `handRunStage`), 5 (`buildTrack`), 7 (occurrence keys in `recordedStep` and the run's audit status)
