# Phase 5: Terminal controls and user guides

**Parent PRD:** docs/changes/kiln-fast-track/kiln-fast-track-prd.md
**Technical design:** docs/changes/kiln-fast-track/kiln-fast-track-technical-design.md — relevant sections: "Interfaces" (`HTTP` `GET /api/control/v1/settings`, `Command Line (AC-CLI-01, AC-CLI-02, AC-CLI-03)`, `Control Journal (settings Instructions)`)
**Model tier:** standard

## Summary
Expose Full and Fast track status, settings, mid-run notice actions, and confirmation-free Fast build starts through the `kiln` command line and durable control journal (online and offline), and document both tracks in `README.md` and the CLI guide.

## Acceptance criteria covered
AC-CLI-01, AC-CLI-02, AC-CLI-03

## Out of scope for this phase
None; this is the final planned phase.

## Phase dependencies
1 (PRD track parser, v3 method bindings, schema 39 record fields, and `settings-defaults.json` schema 2); 2 (Track settings, `atFinalReview`, `fastSupport` refusals, separate Fast defaults, `finalReviewSkipped`, and Fast refinement-confirmation omission); 3 (mid-run track notices, `POST /api/track-notice`, skipped-stage model checks, and Models tab `Not on Fast`)
