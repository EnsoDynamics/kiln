# PRD: Kiln Preflight and Pull Request Models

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

- [ ] **AC-SPLIT-01 — Model defaults has a Preflight row and a Pull request row.** In place of the Preflight and pull request row, Model defaults has two rows, changed like the others. **Preflight** holds the choice the preflight runs on. **Pull request** holds the choice the pull request session runs on, and the merge and push sessions after delivery (PULL-002). Until the person changes them, they hold the choices in the table. A person changes either for one PRD while its activity hasn't started: **Change** on the plan's Preflight row changes this PRD's Preflight choice, and **Change** on the pull request row changes its Pull request choice. Each change reaches only its own row's activities that haven't started, and is marked and undone as AC-PICK-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` says. Every place that names the row a choice came from, or where to change it, names the activity's own row.

  | Row | First choice | Fallback |
  |---|---|---|
  | Preflight | Claude Code · Opus · medium | Codex · GPT Sol · medium |
  | Pull request | Claude Code · Opus · high | Codex · GPT Sol · high (PULL-001) |

  - Replaces in part: AC-ROW-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (two rows, Preflight and Pull request, in place of the one Preflight and pull request row, each with its own choices, and each row's Change in the plan changes only its own row's choice for this PRD; the rest remains).

- [ ] **AC-SPLIT-02 — Each row has its own command.** `kiln model` changes this PRD's Preflight choice with `--preflight` and its Pull request choice with `--pull-request`, and `kiln model-defaults` names the rows `preflight` and `pull-request`, and prints both. `--preflight-pr` and the `preflight-pr` row name are refused with a message naming the two that replace them.
  - Replaces in part: AC-CLI-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the change AC-ROW-01 allows for one PRD is two changes, one for each row, and the commands name the two rows; the rest remains).

### Keep what people already set

- [ ] **AC-SPLIT-03 — Settings saved before this change keep their meaning.** After the upgrade, what was saved reads as the table says, in Model defaults and in a PRD's own settings alike. An activity that has started is untouched (AC-PICK-04 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md`).

  | Saved before this change | After it |
  |---|---|
  | The Preflight and pull request row, changed | The Preflight row and the Pull request row both start with its first choice and fallback as they were |
  | The Preflight and pull request row, never changed | Both rows start at Kiln's choices (AC-SPLIT-01) |
  | A Preflight and pull request choice the person changed for one PRD, or Use the default | Kept for that PRD's preflight, and for its pull request, merge and push sessions, that haven't started |

  - Replaces in part: AC-CARRY-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the Audits row's carried choices now reach both new rows; the rest remains).

### Explain it where people install Kiln

- [ ] **AC-SPLIT-04 — The public guide shows the two rows.** Kiln's installation and usage documentation lists the Preflight and Pull request rows with Kiln's choices, says which activities each runs, and names the commands that change them.
  - Replaces in part: AC-GUIDE-01 in `docs/changes/kiln-model-modes/kiln-model-modes-prd.md` (the guide says the preflight and the pull request session each have a row of their own; the rest remains).

## Out of Scope

- A separate row for the merge and push sessions after delivery.
- Changing any other row's choices.
