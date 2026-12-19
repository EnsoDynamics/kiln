# PRD: Kiln Update Notice

**Closed:** 2026-12-19

**Source:** The product owner's brief approved on 2026-12-19, after reviewing the prototype this PRD's mockup starts from.

**Follow-on to:** [Kiln Newer Version Notice](../kiln-newer-version-notice/kiln-newer-version-notice-prd.md)

**Changes:** three of Kiln Newer Version Notice's criteria. AC-NEWER-01 checked npm once per start, and Kiln now asks again every six hours. AC-NEWER-03's pill and panel give way to a strip under the top bar, with the pill kept as the strip folded away. AC-NEWER-04 listed what Kiln asks of npm, and Kiln now also reads its own changelog and runs `npm install -g` when asked to. Its Out of Scope left out a terminal notice and a button that installs Kiln, which this PRD adds.

**Assumptions:** [Kiln Update Notice assumptions](kiln-update-notice-assumptions.md)

**Review alongside:** [the prototype](mockups/kiln-update-notice-prototype.html). Add `#view=Run%20page` or `#view=Terminal` to its address for the other views, and `&outcome=` with `Needs%20permission`, `Can't%20switch` or `Other%20install` for the other outcomes.

## Summary

Kiln already notices when npm has a newer release, but says so only in a small amber pill in the browser view's top bar, on a run's pages. After this change Kiln says so in three places and makes updating one press:

- **In the terminal,** when `kiln` or `kiln run` starts, Kiln prints the new version, the running one and the exact command that updates it.
- **In the browser view,** a strip under the top bar on every screen, the home screen included, says the new version is out, opens what's new in it, and offers **Update Kiln**. **Later** folds it back into today's pill until Kiln is started again.
- **Update Kiln** installs the new release. On the home screen, Kiln then starts the home screen again on the new version, which takes over from the old one, and the page reconnects by itself. A build that is going is never stopped: it finishes on the version it started with.

## Business Context

Kiln releases often, and the releases matter. The product owner: "it's critical that they both know that another version is out and have a super easy way to do the update." Today's pill is easy to miss, shows the command only once selected, and isn't on the home screen at all, where most people spend their time. The Kiln Newer Version Notice PRD left a terminal notice and an install button out of scope; this PRD adds both and makes the notice harder to miss.

Installing while builds are going is already safe. Each run keeps the version it started with until it ends (Kiln Upgrade While Running, AC-UPG-01), and a newer home screen takes over from an older one without touching any run (Kiln One Home Screen, AC-ONE-02 and AC-ONE-03). So Update Kiln, unlike Exit Kiln, needs no check of what is running and no confirmation page. Because stopping nothing is not obvious, the strip says so before the press whenever something is working.

A development build, such as one installed from `develop`, is often ahead of npm's latest release and never gets the notice.

Terms used below:

- The **strip** is the full-width band directly under the browser view's top bar that carries the notice and Update Kiln.
- The **pill** is the amber `v<latest> available` button beside the running version in the top bar, as Kiln Newer Version Notice drew it.
- **A newer release** is npm's latest version of Kiln when the running Kiln is a release build and that version is strictly newer than it (AC-NEWER-02, unchanged).
- A run is **working** while it carries out a step or waits out a usage limit, as Kiln Home Status and Navigation defines it.

## Acceptance Criteria

### Say So in the Terminal

Someone who never opens the browser view still learns of a release, and sees the command to run.

- [ ] **AC-UPD-01 — The terminal says a newer release is out.** When `kiln` (the home screen) or `kiln run` starts and npm has a newer release, Kiln prints these lines as soon as npm answers, without holding anything up:

  ```
  ▲ Kiln 1.7.0 is out. You're on 1.6.1.
    To update, run:  npm install -g @ensodynamics/kiln
    Or press Update Kiln on the home screen. What's new: https://ensomethod.org/kiln/release-notes/
  ```

  `kiln run` says "on the run's page" in place of "on the home screen", and the "Or press Update Kiln" sentence is left out wherever Update Kiln isn't offered (AC-UPD-07). A run a home screen started prints nothing, since that home screen already said it. The notice follows the prototype's terminal view.

### Notice a Release Kiln Has Been Open Through

A home screen left open for days still learns of a release that comes out while it runs.

- [ ] **AC-UPD-02 — Kiln asks npm again every six hours.** While a `kiln` or `kiln run` stays running, it asks npm again every six hours (UPD-002). When a newer release appears that it hadn't seen, the strip shows it on every open page of that Kiln within a minute, and the terminal notice (AC-UPD-01) is printed once for that version, by the same processes AC-UPD-01 names.
  - Replaces in part: AC-NEWER-01 in `docs/changes/kiln-newer-version-notice/kiln-newer-version-notice-prd.md` (Kiln asks again while it runs, not only when it next starts).

### Show It on Every Screen

The browser view says a release is out on every screen, with one press to act on it and a way to put it aside for now.

- [ ] **AC-UPD-03 — A strip under the top bar on every screen.** When npm has a newer release, every screen of the browser view, the home screen's and each run's alike, shows the strip directly under the top bar: "Kiln 1.7.0 is out", "You're on 1.6.1", **What's new**, **Later** and **Update Kiln**. The strip, its states and their wording follow the prototype.
  - Replaces: AC-NEWER-03 in `docs/changes/kiln-newer-version-notice/kiln-newer-version-notice-prd.md` (the strip in place of the pill's panel; the pill now shows only after Later, AC-UPD-06).
  - Replaces in part: AC-LOOK-01 in `docs/prds/kiln-v1/kiln-v1-prd.md` (every screen carries the strip under its top bar while a newer release is out, as this PRD's mockup draws it).
- [ ] **AC-UPD-04 — The strip says updating stops nothing.** Whenever something is working, the strip says so under its first line before anyone presses Update Kiln. On the home screen it names each working run, as in "Updating stops nothing. Gift card balance keeps building on 1.6.1 until it finishes.", with the version they run on when the home screen knows it, because it started every run it names. On a run's page, while that run is working, it reads "Updating stops nothing. This build keeps going on 1.6.1 until it finishes." With nothing working, the line isn't shown.
- [ ] **AC-UPD-05 — What's new shows what changed since the running version.** What's new opens, inside the strip, the highlights of every release after the running version up to the latest, newest first, each under its version, taken from each release's Highlights in Kiln's changelog; a link to all release notes, `https://ensomethod.org/kiln/release-notes/`; and, under "Or update in a terminal", the command `npm install -g @ensodynamics/kiln` with Copy. While it is open the link reads Hide what's new. When Kiln couldn't read the changelog, the panel says so in one line in place of the highlights and still offers the link and the command.
- [ ] **AC-UPD-06 — Later folds the strip into the pill until Kiln starts again.** Later folds the strip into the pill in the top bar on every page of that Kiln, and it stays folded, reloads included, for as long as that Kiln keeps running. Selecting the pill opens the strip again. A release newer than the one folded away, found by a recheck (AC-UPD-02), opens the strip again too. The next time Kiln starts, the strip is back.

### Update With One Press

Update Kiln installs the new release and puts the home screen on it, without stopping anything that is going.

- [ ] **AC-UPD-07 — Update Kiln installs the latest release and stops nothing.** Pressing Update Kiln installs the release the strip names with npm, the way `npm install -g @ensodynamics/kiln` installs it, with no confirmation step. While npm runs, the strip reads "Updating Kiln to 1.7.0…" with "Builds that are going keep going." on the home screen and "This build keeps going while it installs." on a run's page, and every open page of that Kiln shows the same. No run is stopped, paused, held or started again, before, during or after the install. Update Kiln is offered only where it can install over the Kiln that is running (UPD-001); anywhere else the strip offers What's new and Later, and in place of the button its line under the first one says to update Kiln the way it was installed, giving the npm command with Copy.
- [ ] **AC-UPD-08 — On the home screen, the home screen starts again on the new version.** After the install, the home screen starts again on the new version in the same terminal, by the hand-over of Kiln One Home Screen (AC-ONE-02). Meanwhile the strip reads "Starting Kiln 1.7.0…" and "This page reconnects by itself in a few seconds.", and the page reloads onto the new home screen by itself. There the strip reads "You're on Kiln 1.7.0", names each build still finishing on the old version, as in "Gift card balance finishes on 1.6.1. Everything you start from now on uses 1.7.0.", links What's new to the release notes, and can be closed. The terminal shows the update and the takeover, as in:

  ```
  11:42  Updating Kiln to 1.7.0, from the home screen…
  11:42  ✓ Kiln 1.7.0 installed. Starting the home screen again on 1.7.0.
  Kiln 1.7.0 · reading 6 repositories in acme…
  Taking over acme's home screen from Kiln 1.6.1…
  ● Kiln's home screen for acme is at http://127.0.0.1:4700/home
  Gift card balance keeps building on 1.6.1 until it finishes.
  ```

  Afterwards that terminal is the new home screen's in every way, Ctrl+C included: the old home screen's process stays only as the terminal's hold on the new one, until it ends, and prints no line of its own about handing over.
  - Replaces in part: AC-ONE-02 in `docs/changes/kiln-one-home-screen/kiln-one-home-screen-prd.md` (when Update Kiln starts the newer home screen, the old one's process doesn't end after the hand-over and doesn't print that it handed over).
- [ ] **AC-UPD-09 — On a run's page, the build finishes on its version.** After an install pressed on a run's page, the run carries on to the end on the version it started with, and the strip reads "Kiln 1.7.0 is installed" and "This build finishes on 1.6.1. Everything you start from now on, and the home screen, use 1.7.0.", and can be closed. When a home screen lists that run, it starts again on the new version as AC-UPD-08 says, its own pages showing the same steps. When that home screen can't start again (AC-UPD-10), the run's strip says "This build finishes on 1.6.1. Everything you start from now on uses 1.7.0." followed by why the home screen stays and what to do, as AC-UPD-10 gives them.
- [ ] **AC-UPD-10 — A home screen that can't start again says why.** When the home screen can't hand over, Kiln still installs the new version, keeps the home screen running as it was, and the strip says the new version is installed, why the home screen stays, and what to do:

  | Why the home screen stays | What the strip says to do |
  |---|---|
  | It is exiting, or waiting to exit after the current step (AC-ONE-04) | Run `kiln` again once it has exited |
  | It can't hand over, as on Windows (AC-ONE-05) | Use Exit Kiln once nothing is working, then run `kiln` again |
  | The new home screen didn't take over (AC-ONE-06) | The reason the new Kiln gave, then use Exit Kiln once nothing is working and run `kiln` again |

  The terminal says the same. The command stays a click away under What's new for anyone who would rather update later.
- [ ] **AC-UPD-11 — A failed install says what npm said and how to do it by hand.** When npm can't install the release, nothing else changes, and the strip says "Kiln couldn't install 1.7.0", gives npm's own error line, and shows the command with Copy and **Try Update Kiln again**. When npm was refused permission to change the folder Kiln is installed in, the strip says so and to run the command in a terminal, with `sudo` in front if it asks for permission again (on Windows, from a terminal run as administrator). The terminal prints npm's error line and the command to run by hand.

### Keep Today's Limits

- [ ] **AC-UPD-12 — No notice for a development build, or one already up to date.** The terminal notice and the strip's notice of a newer release appear only for a release build that npm has a newer release for (AC-NEWER-02). When npm can't be reached, Kiln adds no notice and shows no error, as today, and a recheck that fails leaves what is already shown as it is.
- [ ] **AC-UPD-13 — What Kiln asks of outside services names nothing of the person's.** Kiln's request to npm for its latest version and its read of Kiln's changelog from Kiln's public GitHub repository name only Kiln's own package and changelog, and carry nothing Kiln handles: no repository, PRD, path, account or version of the person's. Update Kiln's install sends only what `npm install -g @ensodynamics/kiln` sends when typed in a terminal; Kiln adds nothing to it.
  - Replaces in part: AC-NEWER-04 in `docs/changes/kiln-newer-version-notice/kiln-newer-version-notice-prd.md` (Kiln also reads its changelog and installs its own update when asked).

## Design to Build

The mockup is the prototype the product owner approved on 2026-12-19, with two outcomes added for cases the prototype didn't draw: a home screen that can't start again, and an install Update Kiln can't update.

**Design list:**

- The strip under the top bar, on the home screen and on every run page: each of its states (a newer release, with the line saying updating stops nothing; What's new open; updating; starting again; updated; installed on a run's page; couldn't install; installed but the home screen stays; no Update Kiln) and its wording.
- The pill after Later.
- The terminal's notice and update lines.

**Context:** the top bar, the home screen's list, the run page's heading and phase list, and the terminal's other lines are drawn roughly to show where the design sits, and stay as Kiln has them.

## Out of Scope

- Stopping, pausing or restarting a build that is going, or moving one to the new version.
- Installing Kiln through any package manager but npm, or updating a Kiln installed some other way (UPD-001).
- A setting that turns the notice or the recheck off.
- Prerelease versions. Only the version npm marks as latest counts.
