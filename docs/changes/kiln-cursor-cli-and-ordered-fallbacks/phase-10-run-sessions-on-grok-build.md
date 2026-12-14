# Phase 10: Run Cursor sessions on Cursor CLI 2.x (Grok Build)

**Closed:** 2026-12-09
**Added by implement-from-discovery:** 2026-12-07, after every planned phase closed. Cursor's updater replaced the CLI behind `agent` with Grok Build 2.0.13 on 2026-12-05, and Kiln's session driver was built against the earlier CLI. It rebuilds the driver for the criteria below.
**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Cursor CLI 2.x (Grok Build), measured 2026-12-07", "Cursor execution and controls", "Delivering a literal instruction", "Phase 5 control qualification", "Phase 6 packaged qualification"
**Model tier:** demanding — AC-RUN-02 and AC-RUN-06 require interrupted and delegated work to be accounted for before another writer enters the worktree (concurrent work; lost records)

**Cursor CLI account:** Use the PRD's [Cursor CLI authorization](kiln-cursor-cli-and-ordered-fallbacks-prd.md#cursor-cli-authorization) and its remaining balance. The 2026-12-07 probes ran three short Composer 2.5 turns on included allowance with pay-as-you-go off. The build's probes and packaged runs through 2026-12-09 ran on Composer 2.5 within the same included allowance, with pay-as-you-go still off; the account read 8.6% of the monthly included usage used afterwards, resetting 2026-12-24. Nothing was charged.

## Summary
Kiln launches, steers, pauses, hands back and resumes a Cursor session on Cursor CLI 2.x as it did on `2026.11.22`, and lifts the billing check's hold on Grok Build launches once the packaged run passes.

## Acceptance criteria covered
AC-MODEL-02 (completes it; owned by phase 4), AC-MODEL-08 (completes it; owned by phase 4), AC-RUN-01 (completes it; owned by phase 4), AC-RUN-02 (completes it; owned by phase 4), AC-RUN-03 (completes it; owned by phase 5), AC-RUN-05 (completes it; owned by phase 5), AC-RUN-06 (completes it; owned by phase 5), AC-RUN-04 (completes it; owned by phase 6), AC-RUN-07 (completes it; owned by phase 6), AC-RUN-08 (added by Doug’s ruling on 2026-12-09, after this phase moved Cursor to always-approve mode)

## What the fix found broken
Each item serves the defect Doug reported on 2026-12-07; the measurements are in the technical design's Grok Build section.

- **AC-MODEL-02:** `src/session/cursor-session.ts` launches with `--model <id>[params]`, which leaves 2.0.13's screen blank; it takes a plain ID and `--reasoning-effort`. `checkCursorParent` and `checkReportedCursorModel` (`src/session/cursor-admission.ts`) read the hook's `model` and the profile's `cli-config.json`; 2.0.13 sends no model in any hook and ignores `CURSOR_CONFIG_DIR`. The qualified presets in `cursorParent` (Opus 4.8 Thinking High) are no longer in the catalog.
- **AC-MODEL-08, AC-RUN-01, AC-RUN-02:** the attempt plugin's `hooks/hooks.json` uses Cursor's own entries, which 2.0.13 does not run from a plugin, so no event reaches Kiln and every launch times out waiting for `sessionStart`. Matcher groups do run (`SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`). The event names, `conversation_id`, `generation_id`, Cursor tool names and `workspace_roots` the driver checks have changed or gone. `cursorTranscriptPath` looks under `~/.cursor/projects`, and turn end waits for a `turn_ended` row the new transcript never writes. The editor and confirmation patterns (`cursorEditorReady`, `CONFIRMATION`, the delete menu) match the earlier screen. Cursor's skill directories (`src/agents/cursor-skills.ts`) may differ under 2.x. Delegates (`Task`, `subagents/`) are unverified.
- **AC-RUN-03, AC-RUN-05, AC-RUN-06:** steering, Pause now, takeover and hand-back were qualified on `2026.11.22` only. `requireNoCursorTerminal` matches the earlier process command line; 2.x runs through `~/.grok/bin/agent-host`, and Kiln's own `agent usage --json` reads and headless runs leave agent-host background services (`~/.grok/runtime/<hash>/node/bin/node`) running, which the check must not take for an open terminal. A private profile per conversation needs a replacement for `CURSOR_CONFIG_DIR`.
- **AC-RUN-04, AC-RUN-07:** the packaged evidence and `docs/release/kiln-cursor-macos-validation.md` name CLI `2026.11.22-e9042b2`. The hold in `inspectCursor` (`src/billing/cursor.ts`) that refuses launches on 2.x comes off once a packaged run on 2.x passes.

## Phase dependencies
None: every earlier phase is closed.
