# PRD: Kiln Phase Progress Steps

**Closed:** 2026-12-06 · [landed in 82fa8c4d](https://github.com/EnsoDynamics/kiln/commit/82fa8c4d)

**Source:** Doug's report on 2026-12-05 about a run of Kiln Accounts and Usage. Phase 1's card had read **Commit** for hours. Build, Deliverable review and Test hardening were all ticked, and the only line under the steps was "test-hardening skill started · 1h 13m ago". In fact the session had finished test hardening and was 40 minutes into the full integration suite it runs before closing the phase. Nothing on the page said so, and a step called Commit taking that long looked like Kiln was stuck.

**Follow-on to:** [Kiln v1](../../prds/kiln-v1/kiln-v1-prd.md)

**Changes:** AC-WATCH-04 of Kiln v1, the names in AC-STEPS-01 of Kiln Optional Implementation Steps and AC-VIEW-03 of Kiln Codex Support, and the Commit row of Kiln v1's UI-010 item 11.

## Summary

The fourth of a phase's six progress steps becomes **Test & commit**, and it starts only once the session's work is ready to close, not at its first commit. While one tool call has been running for over a minute, the current phase's card says what it is and for how long, so a long build or test run reads as work in progress.

## Business Context

AC-WATCH-04 starts the Commit step at the session's first `git commit`. When it was written, a phase committed once, at the end. Now `implement-from-requirements` commits work in progress during Build, after deliverable review and after test hardening. So the Commit step started at the first in-progress commit. From then on it was the highest step started, Deliverable review and Test hardening were ticked as soon as they began, and the card read Commit for most of the phase.

The step's work is also not what its name says. Before the phase closes, the session builds, type-checks and lints, then runs the whole test suite: about half an hour on a large repository. The commit itself takes seconds. A person who sees Commit for 40 minutes reasonably concludes something is wrong. The card gives no way to tell a long test run from a hang.

## Acceptance Criteria

- [ ] **AC-PROG-01 — The step before the refactor pass is Test & commit, and starts when the work is ready to close.** A phase's six progress steps are Build, Deliverable review, Test hardening, **Test & commit**, Refactor pass and Push, in that order, wherever they are listed. Test & commit starts at the first `git commit` the session runs after it calls the `test-hardening` skill; a commit made earlier belongs to the step it was made in. When Kiln sees the session's `git push` before Test & commit has started, Test & commit starts then, back at the first commit after the last of Build, Deliverable review and Test hardening that started, or else at the session's latest commit, so a session that hardened without the skill, or committed before calling it, still shows the step it reached. Push starts at a `git push` once Test & commit has started. Once Test & commit has started, its line on Phase detail reads **"git commit after test hardening seen"**, with the time and "Bash call" on the right. Before then, it reads **"Starts at the session's first git commit after test hardening. The full test suite runs first, so it can take a while."** Every other step, its trigger and the rest of AC-WATCH-04 are unchanged. For a Codex session the step is named Test & commit too; any `git commit` still counts as activity observed for it, as AC-VIEW-03 says, because Codex steps never claim which step is current.
  - Replaces in part: AC-WATCH-04 in `docs/prds/kiln-v1/kiln-v1-prd.md` (the fourth step's name, and what starts it and Push; the other steps, Follow-up and recovery remain)
  - Replaces in part: AC-STEPS-01 in `docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md` (the fourth step's name in the settings list; the section and its rules remain)
  - Replaces in part: AC-VIEW-03 in `docs/prds/kiln-codex-support/kiln-codex-support-prd.md` (the fourth step's name; how Codex evidence is shown remains)
  - Replaces in part: UI-010 item 11 in `docs/prds/kiln-v1/assumptions.md` (the Commit row's line)
  - Superseded in part by: AC-MERGE-01 in `docs/changes/kiln-parallel-phases/kiln-parallel-phases-prd.md` (for a parallel phase, the sixth step's name and when it starts; the rest remains).
- [ ] **AC-PROG-02 — A long-running tool call shows on the current phase's card.** While the current phase's Claude Code session is running and one tool call it started has been running for a minute or more with no result yet, the card shows **"Running for &lt;time&gt;: &lt;tool call&gt;"** on its own line, below the line of what was seen in the session. The time counts up, in the form the card already uses for running time ("40 min", "1h 5m"). The tool call is shown the way its line in the live output shows it: `Bash npm run build && vitest run …`, cut to one line. When several are open, the one that has run longest is shown. The line goes away when the call returns, when the session stops or ends, and when the view loses Kiln. A call left without a result by a session that stopped is never shown as running after the session starts again.
  - Superseded in part by: AC-NOW-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the last message and the running command, shown from when it starts, in place of the latest lines of output; the rest remains)

## Mockups

- [Running, during Test & commit](mockups/kiln-phase-progress-steps-1-running-test-and-commit.html): the current phase's card 40 minutes into the full test suite. The rest of the Running screen is as `docs/design/mockups/kiln-screen-running.html` draws it.

## Out of Scope

- Splitting the full test suite and the commit into steps of their own. The commit that closes a phase can't be told reliably from test hardening's own commit, so a separate Commit step would light up at the wrong time.
- Naming what the session is testing, or estimating how long the suite will take.
- The audit sessions' Commit and Push activity lines, which record what they saw and are not progress steps: they keep their name and still start at the session's first `git commit`.
- The Running line for Codex and Cursor sessions, whose output Kiln reads differently; their cards stay as they are.
- Steps already recorded by an earlier version of Kiln for a session still going when this version is installed keep the start they were recorded with.
