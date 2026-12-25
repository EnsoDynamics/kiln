# PRD: Kiln Preflight and Pull Request Models

**Closed:** 2026-12-02 · [landed in 6be54f81](https://github.com/EnsoDynamics/kiln/commit/6be54f81)

**Follow-on to:** [Kiln Model Modes](../kiln-model-modes/kiln-model-modes-prd.md)

**Source:** Doug's request, 2026-12-02, after using Model defaults: "the preflight and the pull request model should definitely not be the same model. Preflight, I think, is pretty easy, and the pull request could potentially be pretty hard if there are a lot of merge conflicts."

**Changes:** [Kiln Model Modes](../kiln-model-modes/kiln-model-modes-prd.md), which gave the preflight and the pull request session one shared row.

**Assumptions:** [Kiln Preflight and Pull Request Models assumptions](kiln-preflight-and-pull-request-models-assumptions.md)

**Review alongside:** the mockup of [Model defaults](mockups/kiln-preflight-and-pull-request-models-model-defaults.html)

## Summary

Model defaults' **Preflight and pull request** row becomes two rows. **Preflight** keeps the light setting the shared row had. **Pull request** runs the pull request session and the merge and push sessions after delivery, on Opus at high effort.

## Business Context

Kiln Model Modes moved the preflight and the pull request session off the audits' setting onto one shared row at medium effort, because the preflight is only a check before the run. The two jobs aren't alike. The preflight checks access and stops. The pull request session, and the merge after delivery, can face a branch with many merge conflicts and failing checks to fix, which is real engineering work. One row can't give both the setting each needs.

## Acceptance Criteria

### The preflight and the pull request each have their own row

A person sets the preflight's model and the pull request's model separately, and Kiln ships them at different settings.

- [ ] **AC-SPLIT-01 — Model defaults has a Preflight row and a Pull request row.** In place of the Preflight and pull request row, Model defaults has two rows, changed like the others. **Preflight** holds the choice the preflight runs on. **Pull request** holds the choice the pull request session runs on, and the merge and push sessions after delivery (PULL-002). Until the person changes them, they hold the choices in the table. A person changes either for one PRD while its activity hasn't started: **Change** on the plan's Preflight row changes this PRD's Preflight choice, and **Change** on the pull request row changes its Pull request choice. Each change reaches only its own row's activities that haven't started, and is marked and undone as AC-PICK-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` says. At a preflight stop the Models card offers the Pull request choice through the pull request row's Change; the stopped preflight has started, so it keeps the choice it started on, and a later run's preflight takes the Preflight choice. Every place that names the row a choice came from, or where to change it, names the activity's own row.

  | Row | First choice | Fallback |
  |---|---|---|
  | Preflight | Claude Code · Opus · medium | Codex · GPT Sol · medium |
  | Pull request | Claude Code · Opus · high | Codex · GPT Sol · high (PULL-001) |

  - Replaces in part: AC-ROW-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (two rows, Preflight and Pull request, in place of the one Preflight and pull request row, each with its own choices; the merge and push sessions after delivery run on the Pull request row; each row's Change in the plan changes only its own row's choice for this PRD, and at a preflight stop the pull request row's Change no longer reaches the preflight; the rest remains).
  - Replaces in part: AC-MODEL-02 in `docs/prds/kiln-requirements-stages/kiln-requirements-stages-prd.md` (Model defaults shows eight rows, the Preflight and Pull request rows in place of the Preflight and pull request row; the rest remains).
  - Superseded in part by: AC-MODELS-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the pull request's row is named **Final pull request**, and can be changed until the merge starts; the rest remains)
  - Superseded in part by: AC-PLAN-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (picking the row's first choice on the PRD's Models tab also undoes a choice made on the plan; the rest remains)

- [ ] **AC-SPLIT-02 — Each row has its own command.** `kiln model` changes this PRD's Preflight choice with `--preflight` and its Pull request choice with `--pull-request`, and `kiln model-defaults` names the rows `preflight` and `pull-request`, and prints both. `--preflight-pr` and the `preflight-pr` row name are refused with a message naming the two that replace them.
  - Replaces in part: AC-CLI-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the change AC-ROW-01 allows for one PRD is two changes, one for each row, and the commands name the two rows; the rest remains).

### Keep what people already set

- [ ] **AC-SPLIT-03 — Settings saved before this change keep their meaning.** After the upgrade, what was saved reads as the table says, in Model defaults and in a PRD's own settings alike. An activity that has started is untouched (AC-PICK-04 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md`).

  | Saved before this change | After it |
  |---|---|
  | The Preflight and pull request row's first choice, changed | Both rows' first choice is that choice |
  | The Preflight and pull request row's fallbacks, changed | Both rows' fallbacks are those fallbacks, in the same order |
  | A side of that row never changed | That side of each row is Kiln's choice for the row (AC-SPLIT-01) |
  | Settings from before Kiln Model Modes with the Audits row changed, which the Preflight and pull request row started from | Both rows start with the Audits row's first choice and fallbacks |
  | A Preflight and pull request choice the person changed for one PRD, or Use the default | Kept for that PRD's preflight, and for its pull request, merge and push sessions, that haven't started |

  - Replaces in part: AC-CARRY-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (what was saved for the Preflight and pull request row, the Audits row's carried choices and a choice changed for one PRD now reach both the Preflight and Pull request rows; the rest remains).

### Explain it where people install Kiln

- [ ] **AC-SPLIT-04 — The public guide shows the two rows.** Kiln's installation and usage documentation, and its command line guide, list the Preflight and Pull request rows with Kiln's choices, says which activities each runs, and names the commands that change them.
  - Replaces in part: AC-GUIDE-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the guide says the preflight and the pull request session each have a row of their own; the rest remains).

## Out of Scope

- A separate row for the merge and push sessions after delivery.
- Changing any other row's choices.
