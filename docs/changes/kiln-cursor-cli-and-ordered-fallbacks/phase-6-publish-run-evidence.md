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


## State of the packaged proof

The driver, its fixture and the Cursor prerequisites, controls and evidence are published: [Kiln Cursor CLI prerequisites and macOS validation](../../release/kiln-cursor-macos-validation.md), with the native behaviors in the technical design's "Phase 6 packaged qualification". Packaged runs on 2026-11-30 UTC proved the second-fallback launch, both phases, a restart that resumed an audit, and every control on a phase. They found six faults, each fixed on this branch with tests.

Still owed before this phase closes:

1. One packaged run from preflight through both audits to the pull request, which also sends the message to a running audit. Run `node scripts/proof-run/cursor-packaged-workflow-proof.mjs run <folder>` on the fixed build and fold its result into the evidence page, replacing its two **Missing** packaged entries.
2. `npm run verify` on the finished branch.

**Blocked until 2026-12-24.** The proof runs used up the Cursor account's included Opus allowance ("API" 100%; Included 5%, Auto 3%; on-demand disabled). Cursor execution is limited to the two qualified Opus presets, so no other model can run the build. One of these unblocks it:

- the allowance resets on 2026-12-24;
- Doug turns on on-demand usage with a spend limit in the Cursor dashboard, within the PRD's remaining $20 authorization;
- Doug decides to qualify another preset, such as `composer-2.5[fast=false]`, which draws on the Auto pool.

**Decision, 2026-11-30.** Doug chose to qualify `composer-2.5[fast=false]` for Cursor runs and finish the proof on it, drawing on the Cursor Models pool (3% used) at no charge. Grok 4.7 Low is the alternative if Composer can't carry the build. His words in this phase's chat: "Okay, yes, that sounds like a good plan to me." The plan he approved:

1. Qualify the preset on the real CLI as MODEL-001 did for Opus: a guarded launch, a same-chat resume, and a mismatched model refused.
2. Allow it alongside the two Opus presets, recording the ruling against MODEL-001 in the assumptions register.
3. Rerun the packaged proof with `KILN_PROOF_CURSOR_PRESET='composer-2.5[fast=false]'` through both audits to the pull request, and fold the result into the evidence page.

If a failure comes from the model's own limits rather than Kiln, label it so in the evidence.

The private proof repository `EnsoDynamics/kiln-temp-cursor-proof-20261130` holds only the seed on `main`. A new `seed` makes a different commit, so a fresh seed needs a new repository name and `publish`, or the retained proof folder is reused with its state set aside and the remote feature branch removed.

Spending so far: no on-demand charge; the $20 authorization is untouched. The runs consumed the account's included allowance.
