# Kiln Home Next Step implementation phase plan

The [PRD](kiln-home-next-step-prd.md) has 28 acceptance criteria. The five phases follow the decisions a home line needs: which phases count, where completed work landed, which audits remain, what runs next, and how to show that answer on the page and in the terminal.

| Phase | What it does | Depends on |
|---|---|---|
| [1. Exclude cancelled phases](phase-1-eligible-build-phases.md) | Kiln skips cancelled work throughout a run and counts it separately on the home screen. | None |
| [2. Show where finished work landed](phase-2-finished-build-history.md) | Finished lines show the build or cancellation that reached the shared branch, including the three Kiln changes the owner flagged. | 1 (eligible leaves and cancellation counts) |
| [3. Show which audits remain](phase-3-outstanding-build-audits.md) | Show audits on phased builds and the human merge after a build completed without phases. | 1 (eligible phases and completed build counts) |
| [4. Name the next session](phase-4-next-session-headlines.md) | Show verified next actions, Checking while slow reads run, and Unknown when evidence is inconclusive. Other lines stay usable. | 1 (the next eligible phase and its place in the plan), 3 (audit status and the merge decision) |
| [5. Show the progress track and line details](phase-5-home-progress-track.md) | The home page and list command show the same progress, and the guides explain how to read it. | 1 (eligible phase counts), 2 (Finished lines and their delivery references), 3 (the two audit steps), 4 (method rows, step evidence and the current or next action) |

Each phase adds the back-pointers to earlier requirements and designs for the behavior it delivers. The verification cases for all five phases are in the [technical design](kiln-home-next-step-technical-design.md#verification-and-delivery).
