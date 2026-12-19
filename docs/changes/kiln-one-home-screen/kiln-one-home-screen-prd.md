# PRD: Kiln One Home Screen

**Closed:** 2026-12-11

**Source:** The product owner's report on 2026-12-11. On a development box, `kiln` run in a repository opened a home screen another terminal had started two days earlier, from an older build. The person couldn't use the build they had just installed, and couldn't tell where the older home screen was running.

**Follow-on to:** [Kiln Requirements Stages](../../prds/kiln-requirements-stages/kiln-requirements-stages-prd.md)

**Changes:** none of Kiln Requirements Stages' criteria. Its technical design's rule that a second `kiln` for the same place opens the first one's address now has exceptions and says more (§Process under The Home Screen).

## Summary

Each repository, or folder of repositories, has one home screen at a time. A second `kiln` there opens the one already running. That stays. What changes is which build of Kiln that home screen runs, and what the person is told.

When the `kiln` just run is a newer build than the home screen already running, the newer one takes its place at the same address. Every run keeps going, including the runs the older home screen started. When the newer Kiln can't take over, it opens the running home screen as it does today, and says which build that is, when it started and which terminal and process it runs in.

## Business Context

A build can take more than a day, and several can run on one computer at once, each in its own terminal. A home screen started early in a build is still open when a newer Kiln is installed. Each run keeps the version it started with until it ends (Kiln Upgrade While Running, AC-UPG-01), and the newer version notice says the same: "This Kiln stays on v1.1.6 until you start it again."

For the home screen, starting it again isn't possible without losing work. Running `kiln` opens the home screen already running, on the old build. The only way to restart it is to exit it, and exiting a home screen stops every run it started. So someone who installs a new Kiln mid-build keeps the old home screen, with its old bugs, until every build it started has finished. On a development box with many terminals, they may not know which terminal it is in. The message gives only its address.

A second home screen beside the first isn't the answer. Two home screens for one repository would show the same runs twice, each with an Exit Kiln that stops only the runs it started, and both would fetch the same repositories. Neither is a hidden option to force a second one.

## Acceptance Criteria

- [ ] **AC-ONE-01 — One home screen per place, always.** A repository, or a folder of repositories, never has two home screens open at once. A `kiln` run there while one is running either takes its place (AC-ONE-02) or opens it (AC-ONE-05). There is no option that starts a second one.
- [ ] **AC-ONE-02 — A newer Kiln takes over from an older home screen.** When the home screen running is from a build that can hand over (this change's build or later), and the `kiln` just run is newer, the newer Kiln takes its place. Newer means a higher version, or the same version built later from development. The new home screen serves at the same address. A page open on the old home screen says it is moving to the newer Kiln and reloads into the new one once it answers. The new Kiln's terminal says which build it replaced and names each run the old home screen started that keeps running. The old home screen's terminal says it handed over and to which build, then that process ends.
  - Superseded in part by: AC-UPD-08 in `docs/changes/kiln-update-notice/kiln-update-notice-prd.md` (when Update Kiln starts the newer home screen, the old one's process doesn't end after the hand-over and doesn't print that it handed over)
- [ ] **AC-ONE-03 — Handing over never touches a run.** Every run keeps going through the hand-over and after it, from the step it was on, including each run the old home screen started. No session is interrupted, paused, held or started again, and nothing is written to a run's record. Afterwards, a run the old home screen started is one no live home screen started, as when a home screen ends today: it exits from its own page, and the new home screen's Exit Kiln lists it as one that keeps running.
- [ ] **AC-ONE-04 — A home screen on its way out doesn't hand over.** An older home screen that is exiting, or waiting to exit after the current step, keeps the person's choice. It doesn't hand over, because ending it would let the runs it holds carry on. The new `kiln` says so, opens it, and says to run `kiln` again once it has exited.
- [ ] **AC-ONE-05 — Otherwise the running home screen opens, and the terminal says where it is.** When the `kiln` just run is the same build or an older one, or the home screen running is from before this change, `kiln` opens it, as today. Under the line with its address, the terminal says which Kiln it runs, with its build time when it is a development build, and when it started, in which terminal, and in which tmux session and window when it runs in one, and as which process. When it is from before this change, or runs on Windows, and so can't hand over, the line says so and says how to get the newer one: use Exit Kiln there once nothing it started is working, then run `kiln` again. Where the computer doesn't say when a process started or which terminal it runs in, the line leaves that out.
- [ ] **AC-ONE-06 — A hand-over that can't finish says so and changes nothing.** When the older home screen doesn't answer the request to hand over, or agrees but is still running after the longest it can take, the new `kiln` says what happened, names the older home screen's process, and ends with an error. The older home screen and its runs carry on as they were.
- [ ] **AC-ONE-07 — Two at once.** When two `kiln` commands try to take over the same home screen at once, one home screen ends up running, and the other `kiln` opens it as AC-ONE-05 says.

## Out of Scope

- Moving a run to the newer build. Each run keeps the build it started with (Kiln Upgrade While Running, AC-UPG-01).
- Taking over from a home screen started before this change. It can't hand over safely, so it stays until the person exits it.
- Taking over on Windows. There, the runs a home screen starts share its console window, so closing that window after a hand-over would end them. A home screen on Windows doesn't hand over, and `kiln` opens it as AC-ONE-05 says.
- `kiln run` for a PRD that is already running. One PRD, one Kiln (Kiln v1, AC-MULTI-04) is unchanged.
- A setting or option for any of this.
