# Kiln Update Notice and Update Kiln: Business Intent

**Owner:** the product owner · **Started:** 2026-12-19 · **Status:** Approved 2026-12-19
**Prototype:** `kiln-update-notice-prototype.html` (mock data only). Open it with `#view=Run%20page` or `#view=Terminal` for the other two views, and add `&outcome=Needs%20permission` to see an install that fails. Its Claude Design sources are in `design-canvas-sources/`. It shows what to build; its data and wording are placeholders.

## Why This, Why Now (required)
Kiln releases often, and the releases matter. The product owner: "We regularly make updates to Kiln, and they're really important for people to have. I would say it's critical that they both know that another version is out and have a super easy way to do the update."

Kiln already notices a newer version, but only says so in a small amber pill in the browser view's top bar, and the command shows only after selecting it (Kiln Newer Version Notice, AC-NEWER-03). That PRD left out a terminal notice and a button that installs the update. This change adds both, and makes the notice harder to miss.

## How We Got Here
The Kiln Newer Version Notice PRD (`docs/changes/kiln-newer-version-notice/`) built the check against npm and the top bar pill with `npm install -g @ensodynamics/kiln`, a copy button and a changelog link. Its Out of Scope listed "Updating Kiln automatically, or offering a button that installs it" and "A notice in the terminal". Kiln Upgrade While Running (`docs/changes/kiln-upgrade-while-running/`) made installing safe while runs are going: each run stays on the version it started with. Kiln One Home Screen lets a newer Kiln take over a running home screen from an older one, with runs left going.

## Where This Is Headed
Not discussed.

## What It Should Do (required)
**In the terminal.** When `kiln` (the home screen) or `kiln run` starts and npm has a newer release, Kiln prints a notice as soon as npm answers, without holding anything up: the new version and the running one, then the exact command to run, `npm install -g @ensodynamics/kiln`, then where to read what's new. The product owner: "It should literally give you the command to run to update it."

**In the browser view, on every screen.** A full-width strip sits directly under the top bar: "Kiln 1.7.0 is out", "You're on 1.6.1", What's new, Later and **Update Kiln**. What's new opens the highlights of every release between the running version and the latest, newest first (each release's Highlights from the changelog), a link to all release notes, and the terminal command with Copy for people who'd rather update themselves. Later folds the strip into today's amber pill in the top bar for as long as that Kiln keeps running; selecting the pill opens the strip again. The strip is back the next time Kiln starts.

**Update Kiln.** The product owner: "Even if they could just click something and it would just update it for them, that would probably be amazing in the web app, if possible." One press installs the latest release, with the strip saying so while it runs ("Updating Kiln to 1.7.0…", builds that are going keep going). Then:
- On the home screen, Kiln starts the home screen again on the new version, which takes over from the old one, and the page reconnects by itself. The strip then says "You're on Kiln 1.7.0", names any build still finishing on the old version, and can be closed. The terminal the home screen runs in shows the update and the takeover.
- On a run's page, the build carries on to the end on the version it started with. The strip says the new version is installed, that this build finishes on the old one, and that the home screen and anything started from now on use the new one.
- Update Kiln never stops a build, so unlike Exit Kiln it needs no check of what's running and no confirmation page. The product owner asked about exactly this: "We have to be careful that we can't just do it if something is running, right? You know how you click the Exit Kiln button, and it kind of checks if things are running... Wouldn't Update Kiln have to do kind of the same?" Installing while runs are going is already safe (each run stays on its own version, Kiln Upgrade While Running AC-UPG-01), and a home screen taking over never touches a run (Kiln One Home Screen AC-ONE-03). Since stopping nothing is not obvious, the strip says so before the press whenever something is working: "Updating stops nothing. Gift card balance keeps building on 1.6.1 until it finishes."
- When the home screen can't hand over, Kiln still installs the new version but doesn't switch, and says why and what to do: a home screen exiting or waiting to exit keeps that choice (AC-ONE-04), so the strip says to run `kiln` again once it has exited; where hand-over isn't available (AC-ONE-05, such as on Windows), it says to use Exit Kiln once nothing is working and run `kiln` again. The terminal command stays a click away under What's new for anyone who would rather update later.
- If the install fails, the strip says Kiln couldn't install it, gives npm's own error line, and shows the command with Copy to run by hand, plus Try Update Kiln again. The prototype draws the common case on a Mac or Linux machine where global npm packages need an administrator.

## How It Should Work and Feel
Hard to miss, one press to act on. On the first look at the prototype, 2026-12-19, the product owner: "Okay, the mockup looks good. I like it." The notice names both versions so nobody has to work out whether they're behind. Claude's read, not confirmed: a strip that can be folded away, rather than one that can't, so a person in the middle of a review isn't pushed into updating, while it still comes back every time Kiln starts.

## What Matters Most
Not discussed.

## What It Is Not
- No notice for a development build, or for a version already newer than npm's latest. People who install from `develop` run ahead of the latest release. The product owner: "It's possible that users are running an even newer version than whatever's on main." Today's check already skips development builds and only reports a strictly newer release; this change keeps that rule.
- It never interrupts or restarts a build that is going.

## Approach
Keep the existing check against npm and the existing pill, and add the terminal notice, the strip under the top bar and Update Kiln. Update Kiln reuses what already makes installing safe: runs keep their version while a new one installs, and a newer home screen takes over from an older one.

## What Good Looks Like (required)
The product owner did not name a measure. Claude's read, not confirmed, from their words: people running Kiln learn of a new release the first time they start Kiln after it is out, in the terminal and in the browser, and can be on it with one press: "it's critical that they both know that another version is out and have a super easy way to do the update."

## Still Open
### O1. Should a Kiln that stays open for days notice a release that comes out while it runs?
- **Why it matters:** today Kiln asks npm once, when it starts. A home screen left open all week never learns of a release.
- **Proposed default:** ask again every 6 hours, show the strip when a newer release appears, and print the terminal notice once for that version. The product owner approved the design without answering this; build the default unless they say otherwise.

## What the Prototype Settles (required)
The design, to be built as drawn: the strip under the top bar and its states (new version, with the line saying updating stops nothing, What's new open, updating, starting again, updated, couldn't install, folded into the pill after Later), the run page's wording after an install, and the terminal notice and update lines.

Drawn only roughly, to show where the design sits: the top bar, the home screen's list, the run page's heading and phase list, and the terminal's other lines. Engineering restyles nothing to match those.

## Placeholders in the Prototype
The versions (1.6.1, 1.7.0, 1.6.2), the release highlights, the npm error line, the clock times, the folder and PRD names, and the six-hour recheck in Still Open.

## What It Touches
The npm registry (already read today), a global `npm install` that Kiln now runs itself, the home screen's takeover, and the terminal output of `kiln` and `kiln run`. Claude's read, not confirmed: this changes something people already run on, since Kiln would install a new version of itself on the person's computer; how it was installed (npm, another package manager, a linked checkout) decides whether Update Kiln can be offered at all.

## People
The product owner.

## Approval
Approved by the product owner on 2026-12-19, after reviewing the prototype and the answer to their question about builds that are running: "Okay, great. In that case, are we just square here?"
