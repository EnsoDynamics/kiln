# Phase 3: Exit Kiln from the home screen, and the home commands

**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "Exit Kiln"; "The Home List" (What a line says: a held line); "Design Decisions" (how Exit after the current step holds a run, how the home stops a run it started, what an exit request carries, where the home commands run); "Interfaces" (`GET /home/exit`, `POST /api/home/exit`, `POST /api/home/keep-open` and the `exited` event; `POST /api/control/v1/stop`; `held` in the status `line` and the snapshot's `home`; `exit` in the snapshot; the exit notice; Command line); "Integration Points"; "Delivery" (Expected build spend); "Changes to Earlier Designs"
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** standard

## Summary
The header of the home screen, and of every run it started, carries Exit Kiln. It opens a page that lists exactly the runs exiting would interrupt and offers to exit after each finishes its current step, to exit now, or to keep Kiln open; afterwards the page names what exited. The home screen's list, Set aside, Put back, Fetch and the exit choices can also be run from a terminal with `kiln home`.

## Acceptance criteria covered
AC-EXIT-01, AC-EXIT-02, AC-EXIT-03, AC-EXIT-04, AC-EXIT-05, AC-EXIT-06, AC-EXIT-07, AC-CLI-01, AC-CLI-02, AC-GROUP-04 (also applies to this phase's work)

## Out of scope for this phase
The billing cards and the README (Phase 4).

## Phase dependencies
1 (the home list, Working now and unreadable lines, the set-aside file and its functions, the status `line`); 2 (the home's message to a run, the home identity a started run carries, noticing the home is gone, the header's All work and counts, and the fetch).

## Phase-specific notes
- Real-session proofs from Delivery owned here: with each of the three agents, one session interrupted by Exit now and one left to finish under Exit after the current step.
- This phase's share of AC-GROUP-04: the Idle state `held`.
- `docs/kiln-command-line-and-bot-control.md` gains the `kiln home` commands here.
