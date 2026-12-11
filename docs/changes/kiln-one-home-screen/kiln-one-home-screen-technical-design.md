# Technical Design: Kiln One Home Screen

**PRD:** [Kiln One Home Screen](kiln-one-home-screen-prd.md)

Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §Process under The Home Screen (a second `kiln` for the same scope opens the first one's address and exits, unless it takes over, and it says where the first one runs).

## Why a Run Survives Its Home Ending

The hand-over ends the old home process and leaves its runs alone. That is already how Kiln treats a home that dies (Kiln Home Status and Navigation technical design, §One Tab, "Noticing the home is gone"). It is also what the integration test that kills a home outright while its run is working proves: the run drops the home, its phase lands and its next phase starts. The parts that make it safe:

- A run the home starts is spawned `detached`, so it leads its own session and process group: no terminal hang-up and no Ctrl+C aimed at the home reaches it.
- Its agents and their processes have their own pipes from the run. Nothing they start writes to the home.
- The run's standard input is a pipe the home holds. When the home ends, the pipe closes, and the run treats its home as gone: it drops `home`, lifts any exit hold and follows any home that lists it within five seconds.
- The run's standard output and error are pipes the home reads. Once the home is gone a write fails with `EPIPE`, which `kiln-main.ts` drops for a run a home started.

One condition is new: **the old home keeps reading its runs' output until it ends.** On Linux, Node writes to a pipe synchronously, so a home that stayed alive but stopped reading would block a run as soon as the pipe filled. The old home therefore never stops reading and then lingers. It reads as before until it lets its children go, which it does as the last step before it exits (below).

## The Home's Lock Records Its Build (AC-ONE-02, AC-ONE-05)

`InstanceLockContent` gains an optional `home`, written only by a home process:

```
home: { version: string; build?: BuildInfo; handsOver: 1 }
```

`version` is `package.json`'s, `build` is `dist/build-info.json` as `readBuildInfo` reads it (absent when Kiln runs from source), and `handsOver` says this home answers the hand-over request. A home from before this change writes no `home`, and that absence is how a newer Kiln knows it can't hand over. A run's lock is unchanged. `takeInstanceLock` takes the extra content as an option, and its `already_running` outcome now carries the holder's lock content beside its port.

**Newer** (`isNewerBuild(mine, theirs)` in `src/home/hand-over.ts`): the versions are compared as `major.minor.patch` numbers; a higher one is newer and a lower one is not. With equal versions, mine is newer only when both are development builds and mine's `builtAt` is later. A release and a development build of the same version, or a build run from source, are never newer than each other, so two installs on one computer can't take a home screen back and forth.

## The Hand-Over Request

`POST /api/home/hand-over`, behind the home's token and same-origin checks like every other route. The new `kiln` has the token: it is the file in the scope's state directory that both processes use. The body is `{ by: "<the new Kiln's version line>", pid: <the new Kiln's pid> }`.

The old home answers:

| State | Answer |
|---|---|
| Already exiting, or already handing over | `409 { code: "exiting" }` |
| Waiting to exit after the current step (AC-ONE-04) | `409 { code: "exit_waiting" }` |
| Open | `202 { ok: true, keepsRunning: [<title of each run it started that hasn't ended>] }`, then it hands over |

Handing over, in order:

1. Mark the home as handing over. From then on every request, page or API, gets `503` with "This home screen is handing over to a newer Kiln", so neither an open page nor the new `kiln` mistakes the old server for the new one.
2. Send each open page the `replaced` event, `{ by }`.
3. Abort the plan read and the origin fetch, clear the timers and pending checks: the same abort Exit Kiln and Ctrl+C use. A plan read aborted this way saves no failure, and the next home reads it again. A `git fetch` stopped this way is ended with SIGTERM, which Git handles by removing its lock files.
4. Let each child go without stopping it: stop listening for its exit, destroy its three pipes and `unref` it. Destroying the pipes is what tells the run its home is gone. From that moment a write the run makes fails with `EPIPE` and is dropped, so it never blocks.
5. After the delay Exit Kiln already waits (250 ms), close the server and release the lock as every home exit does, print the terminal line, and return 0. With its children `unref`'d and their pipes closed, nothing keeps the process alive.

The terminal line names the new build and each run that keeps running, and says its lines now show only on its page:

```
Kiln's home screen handed over to Kiln 1.6.0 · dev 4a5b6c7 · built Dec 12, 9:10 AM EST (process 41022). Customer returns keeps running; its lines now show only on its page.
```

## The New Kiln (AC-ONE-02, AC-ONE-04 to 07)

`runHome` takes the scope's lock as today. When the lock is `already_running`, `src/home/hand-over.ts` decides with the holder's lock content:

- **The holder can hand over and this build is newer:** post the request, with a five-second limit.
  - `202`: print `Taking over <name>'s home screen from Kiln <its version line>…`, then wait for the holder's process to end, checking every 100 ms with the lock's own liveness check, for up to 30 seconds. Then take the lock again. Taken: carry on as any home does, on the same port, which the port registry keeps for the scope, and after the address line print `<runs> keep running.` when the old home named any. Not taken, because another `kiln` won the race (AC-ONE-07): treat the new holder as below, without asking it to hand over.
  - `409 exit_waiting` or `exiting`: the "opens it" path below, with a line saying it is exiting and to run `kiln` again once it has.
  - No answer, any other answer, or a holder still running after 30 seconds (AC-ONE-06): write to standard error what happened and the holder's process, open nothing, and exit 1.
- **Otherwise:** the "opens it" path. Open the address, print today's line, and print a second line about the holder (below). Exit 0.

The second line comes from the lock and from `ps -o etime= -o tty= -p <pid>` on macOS and Linux. `etime` (`[[dd-]hh:]mm:ss`) gives when it started, and `tty` gives its terminal; `?` or `??` means it has none. On Windows, or when `ps` gives nothing it can read, those parts are left out:

```
Kiln's home screen for acme-shop is already running at http://127.0.0.1:4913/home
It runs Kiln 1.5.1 · dev 70282d01 · built Dec 8, 4:59 PM EST, and started Dec 10, 8:41 AM EST in terminal pts/29 as process 41873.
```

For a holder from before this change:

```
It started Dec 10, 8:41 AM EST in terminal pts/29 as process 41873, on a Kiln from before home screens could hand over. To use this Kiln, use Exit Kiln there once nothing it started is working, then run kiln again.
```

## The Page (AC-ONE-02)

On `replaced`, the home page closes its event stream, shows a strip under the top bar reading "Moving to Kiln <by>…", and asks for `/api/home/list` with its token every second. The first `200` comes from the new home, because the old server answers `503` until it closes, and the page then reloads, loading the new build's view. The token is the scope's, so it still holds after the reload.

## Tests

- `src/home/hand-over.test.ts`: `isNewerBuild` across version, kind and build time; reading `ps` output (`etime` forms, terminal or none); the holder line for a home that hands over, for one from before this change, and without `ps` details.
- `src/state/instance-lock.test.ts`: the extra content is written, and `already_running` carries the holder's content.
- `src/home/home-hand-over.integration.test.ts`, with real home processes, the real run they start and scripted sessions gated on a file. The older home runs from a copy of `dist` whose `build-info.json` records an earlier build time. One test covers AC-ONE-02, 03 and 04 with one setup: a run the older home started is working, and a headless Chrome page is open on the older home. While the older home waits to exit, a newer `kiln` refuses and says why. After Keep Kiln open, a newer `kiln` takes over at the same address. The older home's process ends with its line, the run's process is still the same one and its next phase starts once its gate opens, the new home lists the run as working and as one Exit Kiln keeps running, and the page has reloaded from the new home. The existing integration test of a second `kiln` for the same scope now also checks the holder line.
