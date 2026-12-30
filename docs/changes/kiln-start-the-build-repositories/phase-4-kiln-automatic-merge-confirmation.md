# Phase 4: Confirm automatic merging into the chosen branches

**Closed:** 2026-12-27

**Added by delivery audit:** 2026-12-27, after every planned phase closed. It builds what earlier phases left out of the criteria below.
**Parent PRD:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-prd.md
**Technical design:** docs/changes/kiln-start-the-build-repositories/kiln-start-the-build-repositories-technical-design.md — “Permissions to Merge” and “HTTP”
**Model tier:** demanding — AC-MERGE-01 and AC-MERGE-02 require consent to hold its scope across concurrent settings changes (concurrent work and merge authority).

## Summary

Keep the chosen bases in both merge settings while a checkout is being changed. Make automatic merge confirmation apply to the bases the person saw.

## Acceptance criteria covered

AC-MERGE-01 (completes it; owned by phase 2), AC-MERGE-02 (completes it; owned by phase 2)

## What the audit found missing

- **AC-MERGE-01** While a remembered checkout is being changed before a finished-document start, `engine.ts::mergeBranches` omits its saved base from both merge prompts and help lines. In `SettingsTab`, the automatic confirmation also sends only `autoMerge: true`, with no check in `/api/settings` or `applySettings` that the displayed targets still match the chosen bases.
- **AC-MERGE-02** A base change restores Wait for me, but the outstanding Yes in another browser tab can enable automatic merging into the new base with the old branch still shown. The reapproval goes through `SettingsTab` → `/api/settings` → `engine.ts::applySettings` without the branch choices being confirmed.

## Phase dependencies

2 (saved base changes and merge permission settings)
