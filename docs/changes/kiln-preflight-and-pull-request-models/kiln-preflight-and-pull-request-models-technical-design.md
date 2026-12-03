# Technical Design: Kiln Preflight and Pull Request Models

**PRD:** [Kiln Preflight and Pull Request Models](kiln-preflight-and-pull-request-models-prd.md) · **Decisions:** [assumptions](kiln-preflight-and-pull-request-models-assumptions.md) · **Design reference:** the [Model defaults mockup](mockups/kiln-preflight-and-pull-request-models-model-defaults.html) · **Extends:** [Kiln Model Modes technical design](../kiln-model-modes/kiln-model-modes-technical-design.md)

## Overview

Kiln Model Modes gave every activity that isn't a phase or an audit one row, `preflight_pr`, and one per-PRD entry, `preflightPr`. This change splits both in two along the line the PRD draws: the preflight, and everything else (the pull request session, the merge, the plan push). The resolver, the launch decision, the save path and the page's draft are unchanged; they already work per row and per entry.

No new service, file, dependency or route.

## Existing Code

**Posture: Preserve.** Kiln Model Modes is built and released; AC-SPLIT-03 keeps what people saved.

## Design Decisions

| Decision | Choice | Why, and what it beat |
|---|---|---|
| Row keys | `preflight` and `pull_request` replace `preflight_pr` in `DefaultsRow` | Keeping `preflight_pr` as the pull request row's key would save edits but leave a name that says the opposite of what it holds, in saved files, the routes and the commands, for good |
| Per-PRD entry keys | `preflight` and `pullRequest` replace `preflightPr` in `ModelChoices` | The same reason |
| Which activities each row holds | `preflight` holds only preflight keys (the preflight session and the planned Preflight row). `pull_request` holds the pull request session, the merge and the plan push (PULL-002) | The split the PRD asks for. The merge and plan push keep their own stop wording (the `after_delivery` group) and only change row |
| Settings file schema | 4. A schema 2 or 3 file's `preflight_pr` row is read into both new rows, each side (first choice, fallbacks) with its own set flag, so a side the person never set follows each row's shipped choice; schema 1's carry from Audits fills both. A schema 4 file naming `preflight_pr` is unreadable | A schema 3 file with rows an older Kiln doesn't know would read as damaged and offer Restore Kiln's defaults; schema 4 makes an older Kiln say the file is from a newer Kiln, which is true. A file is rewritten in the new shape only when the person saves |
| Record schema | 31. A record below 31 with `preflightPr` gets it copied to `preflight` and `pullRequest`, a choice or `"default"` alike, and `preflightPr` removed. The schema 28 migration (Audits copied into the entry) now writes the two new entries | Saved choices keep their meaning (AC-SPLIT-03) |
| Continuation acceptance | `formatVersion` 4. One read at 3 or below gets the same split on its settings | Acceptances hold a record's settings and are read after the record migration has already run |
| Command and route names | `kiln model --preflight` and `--pull-request`; journal inputs `preflight: true` and `pull_request: true` (a `preflight_pr` input a Kiln from before the split recorded in the journal still reads, so the journal stays readable; Kiln never dispatches a recorded instruction again); `POST /api/model` targets `"preflight"` and `"pull_request"`; `kiln model-defaults --row preflight` and `--row pull-request`, and the route's rows `preflight` and `pull_request` | Each name says what it changes. `--preflight-pr`, the `preflight_pr` journal input and `--row preflight-pr` are refused with a message naming the two that replace them (AC-SPLIT-02), not mapped to one of them, since either mapping would silently change only half of what the person meant |
| Where to change a choice | A stop for the preflight names the Preflight row in Model defaults or the plan's Preflight row; a stop for the pull request session names the Pull request row or the plan's pull request row; the merge and plan push name only the Pull request row, since they run once the run is complete. The Models card at a preflight stop needs no new control: the pull request row's Change already sets the Pull request choice, and the stopped preflight has started | AC-SPLIT-01's last sentence |
| The agent whose installed method the build preflight checks | The Preflight row's choice, read for the planned Preflight key | It was the shared row's, read through the pull request key, which now resolves on the other row |

## Testing

The suites that cover the shared row today cover the two rows: the row keys and names, resolution per activity, the per-PRD changes through the plan rows, the commands, the routes and the page. The settings reader, the record migration and the acceptance read each get a case for a saved `preflight_pr` row or `preflightPr` entry, changed and unchanged.

## Traceability

| Criterion | Where |
|---|---|
| AC-SPLIT-01 | §Design Decisions: row keys, entry keys, which activities each row holds, where to change a choice, the build preflight's agent |
| AC-SPLIT-02 | §Design Decisions: command and route names |
| AC-SPLIT-03 | §Design Decisions: settings file schema, record schema, continuation acceptance |
| AC-SPLIT-04 | The README's model section, and `docs/kiln-command-line-and-bot-control.md` |
