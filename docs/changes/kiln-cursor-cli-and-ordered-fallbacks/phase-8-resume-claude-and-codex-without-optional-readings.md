# Phase 8: Resume Claude Code and Codex without requiring optional account readings

**Closed:** 2026-12-01

**Added by delivery audit:** 2026-11-30, after every planned phase closed. It builds what earlier phases left out of the criterion below.
**Parent PRD:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md
**Technical design:** docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-technical-design.md — relevant sections: "Spending authority", "Account evidence and its limits"
**Model tier:** standard

## Summary
An ordinary resume, retry or hand-back on Claude Code or Codex continues on whichever subscription the CLI is signed in to, even when Kiln can't read the account at that moment. Only an actual sign-out, quota or model-access refusal, or a detected switch to separate API or cloud billing, stops it. Cursor already works this way.

## Acceptance criteria covered
AC-SPEND-04 (completes it; owned by phase 2)

## What the audit found missing
- **AC-SPEND-04, Claude Code:** on resume, `runProcessOnce` (`src/engine/engine.ts`) holds the session through `holdBilling` whenever the Claude reader has any blocker or the inspection has a `readinessError`. An unreadable `claude auth status` (a failed read, not `loggedIn: false`) sets one (`refreshClaudeForLaunch` in `src/agents/metadata.ts`, `classify` in `src/billing/inspection.ts`), and a missing plan makes `providerTerms` (`src/billing/provider-terms.ts`) unavailable. The Cursor branch already skips reader blockers on continuation (`session.cursor ? undefined : …`) and uses `inspectCursorContinuation`, which refuses only on positive evidence.
- **AC-SPEND-04, Codex:** `prepareCodexLaunch` (`src/session/codex-launch-profile.ts`), called from `execute` in `src/session/codex-session.ts` for every cause including resume and `limit_resume`, throws "Fresh Codex ChatGPT authentication is required before work." when the `account/read` call fails (`readCodexMetadata` in `src/agents/codex-metadata.ts` records it as an account error and blocker). A failed read should not stop a resume; a non-ChatGPT sign-in still should.

## Phase dependencies
2 (spending review); 4 (subscription continuation for all three agents)
