# Phase 6: Publish the run evidence

**Closed:** 2026-11-30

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


## Verification

[Kiln Cursor CLI prerequisites and macOS validation](../../release/kiln-cursor-macos-validation.md) is the published evidence: the prerequisites, the supported controls and the platforms exercised, and for each provider and billing route what is documented, observed live, simulated through a Kiln entry point, or missing (AC-RUN-07). The README, `docs/kiln-command-line-and-bot-control.md` and `kiln --help` name Cursor's prerequisites and controls (AC-RUN-04).

The packaged proof, [`scripts/proof-run/cursor-packaged-workflow-proof.mjs`](../../../scripts/proof-run/cursor-packaged-workflow-proof.mjs), ran the installed archive on 2026-11-30 UTC in the private repository `EnsoDynamics/kiln-temp-cursor-proof-20261130`. On `composer-2.5[fast=false]` one run went from Start to Complete: phase 1 launched on Fallback 2 after a controlled Codex refusal with no Codex turn, both phases were built and pushed, both audits ran twice with a test-fixing batch, and Kiln opened ready-for-review pull request #1 with `main` unchanged. A literal message reached a running phase and a running audit, Pause now and its cancellation, Pause after the activity and its cancellation, Pause now to release, terminal takeover and hand-back on the saved preset all worked. Earlier runs on the Opus 4.8 300K preset proved the same phase controls, a restart that reopened an audit's own conversation, and a real usage limit handled by keeping the conversation for a manual Resume.

**Decision, 2026-11-30.** The proof runs used up the account's included Opus allowance until 2026-12-24. Doug chose to qualify `composer-2.5[fast=false]` for Cursor runs and finish the proof on it ("Okay, yes, that sounds like a good plan to me."), recorded against MODEL-001 in the assumptions register and in the technical design's "Phase 6 packaged qualification", which also records the native Cursor behaviors these runs established and how Kiln follows each. The live control proof passed on the Composer preset, and a substituted fast preset was refused before any prompt.

The runs found and fixed, each with a test: an unsent long launch prompt and the hang after it; delegate tool events refused, then refused before Cursor saved the delegate's file; prompts Cursor saves with whitespace normalized; refusal notices the model never saw; Cursor preflight reports read as no report; a repeated admission request for the same call; Cursor's delete confirmation, which Kiln now answers only inside an assigned worktree; a Pause now that cut off a delegate and never released; a single failed account read that held a launch; and start-ups that stalled past 30 seconds. Two independent reviews of these fixes found nothing high-severity; their medium and low findings are fixed.

The live threshold matrix stays simulated through the engine's Start and launch paths, as AC-RUN-07 allows. Live-account threshold crossings were out of scope. The Opus runs reached one anyway, without charge.

Spending: no on-demand charge; the $20 authorization is untouched. The runs used the account's included allowance.
