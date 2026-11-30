# Phase 6: Publish the run evidence

**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Delivery and evidence"
**Model tier:** standard

**Cursor CLI account:** Use the PRD’s [Cursor CLI authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#cursor-cli-authorization) and its remaining balance.

**Proof repository:** Create the clearly named private temporary repository under Doug’s [phase 6 repository authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#phase-6-repository-authorization).

## Summary
A packaged copy of Kiln records a real Cursor build through both audits and the expected pull request, a launch on the second fallback, and a resumed conversation on the requested model. The published note says which controls, platforms and billing routes were proved, and which evidence is still missing.

## Acceptance criteria covered
AC-RUN-04, AC-RUN-07

## Out of scope for this phase
Live-account threshold crossings, building Requirements Stages itself, adding another provider, and publishing a Kiln release.

## Phase dependencies
1 (the two-scope save the release record recovers); 2 and its Phase 4 correction (subscription switching without approval, and the upfront warning for separate metered routes); 3 (ordered choices below, at and above the threshold); 4 (a Cursor build that reaches the pull request); 5 (steering, pause, takeover and named-model resume)

Exercise packaged same-chat resume without a user-installed hook and record the requested model separately from provider-confirmed evidence. Include the revised subscription and API billing cases in the provider comparison test plan.

## Carried forward from Phase 5

- **The presets changed.** Cursor's catalog no longer offers a `fast` parameter for Opus 4.8. Run the packaged proof on `claude-opus-4-8[thinking=true,context=300k,effort=high]` or its `context=1m` form. The technical design's “Phase 5 control qualification” has the detail.
- **Running without a user hook file.** `scripts/proof-run/cursor-live-control-proof.mjs` wraps the CLI in `sandbox-exec` so it cannot read the person's hooks file, and changes nothing in their setup. Use the same wrapper as the packaged run's Cursor executable. That script proves the adapter with a stand-in for the engine at the gate. The packaged proof still owes the controls through installed Kiln (AC-RUN-07).
- **Guidance that still names only Claude.** `README.md` and `docs/kiln-command-line-and-bot-control.md` describe Message and Pause now as Claude Code features. The installation guidance this phase publishes names the Cursor controls and their prerequisites: macOS, `tmux` on PATH, and the tested CLI version.
- **One message at a time.** CONTROL-003 is open. The published controls say Cursor takes one live message at a time unless that entry is corrected first.
- **Spending.** Phase 5's runs used included allowance. No charge was observed against the $20 authorization.

