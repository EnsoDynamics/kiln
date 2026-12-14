# Phase 3: Exit Kiln from every page, and the home commands

**Closed:** 2026-12-03

**Parent PRD:** [Kiln Home Status and Navigation](kiln-home-status-and-navigation-prd.md)
**Technical design:** [Kiln Home Status and Navigation technical design](kiln-home-status-and-navigation-technical-design.md) — relevant sections: "Exit Kiln", including "A run's own Exit Kiln"; "One Tab" (where the header's Exit Kiln leads); "The Home List" (What a line says: a held line); "Design Decisions" (how Exit after the current step holds a run, how the home stops a run it started, how a run started with `kiln run` exits from its own header, what an exit request carries, where the home commands run); "Interfaces" (`GET /home/exit`, `POST /api/home/exit`, `POST /api/home/keep-open` and the `exited` event; `POST /api/control/v1/stop`; the `exit` action's `mode`, `cancel-exit` and a run's `/exit` page; `held` in the status `line` and the snapshot's `home`; `exit` in the snapshot; the exit notice; Command line); "Integration Points"; "Delivery" (Expected build spend); "Changes to Earlier Designs"
**Phase plan:** [Execution order](kiln-home-status-and-navigation-phase-plan.md)
**Model tier:** standard

## Summary
Every page's header carries Exit Kiln, and no page has another. On the home screen and the runs it started it stops them all together; on a run started with `kiln run` it stops that run alone. It opens a page that lists exactly the runs exiting would interrupt and offers to exit after each finishes its current step, to exit now, or to keep Kiln open; afterwards the page names what exited. The home screen's list, Set aside, Put back, Fetch and the exit choices can also be run from a terminal with `kiln home`.

## Acceptance criteria covered
AC-EXIT-01, AC-EXIT-02, AC-EXIT-03, AC-EXIT-04, AC-EXIT-05, AC-EXIT-06, AC-EXIT-07, AC-EXIT-08, AC-CLI-01, AC-CLI-02, AC-GROUP-04 (also applies to this phase's work)

## Out of scope for this phase
The billing cards and the README (Phase 4).

## Phase dependencies
1 (the home list, Working now and unreadable lines, the set-aside file and its functions, the status `line`); 2 (the home's message to a run, the home identity a started run carries, noticing the home is gone, the header's All work and counts, and the fetch).

## Phase-specific notes
- Real-session proofs from Delivery owned here: with each of the three agents, one session interrupted by Exit now and one left to finish under Exit after the current step.
- This phase's share of AC-GROUP-04: the Idle state `held`.
- `docs/kiln-command-line-and-bot-control.md` gains the `kiln home` commands here, with `kiln exit`'s two flags and `kiln cancel-exit`.

## Carried forward from stakeholder feedback, 2026-12-03

- Exit Kiln is in the header of every page, a run started with `kiln run` included, and a finished run's pages lose their own button on every run: amended AC-EXIT-01 (EXIT-001).
- A run started with `kiln run` exits alone from its own exit page, with the same two choices, Keep Kiln open and the page afterwards: new AC-EXIT-08, and AC-EXIT-07's second row.
- `kiln exit` for such a run takes the exit choices, and a command cancels a waiting exit: amended AC-CLI-01.

## Carried forward from Phase 2's build

- The home's message is built and sent by `tellRuns` in `src/home/home.ts` after every list it builds, with `exit: "open"` only; this phase adds `waiting` and sends it at once when the exit state changes.
- The run takes it at `POST /api/control/v1/home` in `src/server/local-server.ts`, which answers `held: false` for now; the run's side, including `startedHere` and noticing the home is gone, is `HomeLink` in `src/home/home-link.ts`. Lifting a hold and restoring the run's own `exit` control when the home is gone belong in its `homeGone`.
- `kilnProcess` in `src/home/home.integration.test.ts` runs the built `kiln` as its own process; a home run that way can be killed outright to prove what its runs do.
