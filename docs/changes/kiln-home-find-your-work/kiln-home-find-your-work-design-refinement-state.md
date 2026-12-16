# Design Refinement State — kiln-home-find-your-work

Started: 2026-12-16   Current pass: 2   Status: In progress
Branch: feature/kiln-home-find-your-work
Existing code posture: Preserve (source: TD)
PRD words: at start 4119 · growth baseline 4119, blob 5b1431f0b6980eba5eecac591bbdcd81aa881a73 (reset by each growth check, and by a feedback amendment applied on a resume)
Last updated: 2026-12-16 01:21 UTC

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-prd.md |
| Technical Design | docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-technical-design.md |
| Assumptions | docs/changes/kiln-home-find-your-work/kiln-home-find-your-work-assumptions.md |
| Supporting | docs/changes/kiln-home-find-your-work/mockups/kiln-home-find-your-work-home-screen.html, docs/changes/kiln-home-find-your-work/mockups/kiln-home-find-your-work-terminal.html |

## Passes
| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|
| 1 | 5 (4 discovery + 1 conflict check; 2 repeats) + 3 carried from TD Open Questions | 8 | 3 | 3 | 2 | 0 | 0 |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | (TD Open Questions) What do terminals Kiln is validated with show in the tab after the home ends — neither Kiln's title nor a blank one? | Technical | MEDIUM | 55 → 85 | Assumption | TD §Where Kiln Is Running, §Design Decisions, §Verification; PLAT-002 |
| Q2 | 1 | (TD Open Questions) Does Linux `script` give the command a terminal, turn Ctrl+C into its interrupt and pass the exit code, on the Ubuntu runners the integration tests use? | Technical | MEDIUM | 60 → 85 | Assumption | TD §Verification; PLAT-003 |
| Q3 | 1 | (TD Open Questions) PLAT-001: Windows run started apart from the home's console — entry already a technical assumption with blocker named; the Open Questions bullet duplicates it | Technical | LOW | 80 → 80 | Assumption | PLAT-001 (TD §Ctrl+C, §Verification) |
| Q4 | 1 | (Conflict check, unintended) A Finished line for a plan cancelled in full no longer says it was cancelled (Next Step AC-READ-01 "0 phases built, 2 cancelled"; AC-FINISHED-01 drops how work was built) — should its row still say Cancelled? | Business | LOW | ? → 95 | Resolved | PRD AC-FINISHED-01; TD Lines; home-screen mockup |
| Q5 | 1 | Ctrl+C fresh read: rescanOne joins a queued scan behind a running one (home.ts:534-538), likely overrunning 3 s and naming idle runs unreadable — change the read? | Technical | MEDIUM | 55 → 85 | Deferred | — |
| Q6 | 1 | Where to set / put back the tab title so a Ctrl+C during start-up (handlers registered only at home.ts:912) or a crash doesn't leave Kiln's title | Technical | LOW | 75 → 92 | Resolved | TD §Where Kiln Is Running, §Design Decisions, §Verification |
| Q7 | 1 | `kiln status` text form is a raw key/value dump (client.ts:194, result.ts:75): how does the home-screen block sit beside it? | Technical | LOW | 65 → 90 | Resolved | TD §Where Kiln Is Running, §Interfaces, §Verification; terminal mockup |
| Q8 | 1 | Pressing the Finished/Set aside fold while a search forces it open flips the remembered state unseen (mockup line 530) — what does a press do? | Technical | LOW | 70 → 85 | Deferred | — |
| Q9 | 1 | (Conformance) AC-WHERE-02 says the title goes on any exit, but the TD leaves it on an uncaught error, which the process does see — put it back there too (without a double pop) or narrow? | Technical | LOW | ? → ? | Pending | — |

## Question notes

### Q1
Proposed answer: keep the order (push CSI 22;0 t, OSC 0 title; at end empty OSC 0, then pop CSI 23;0 t). iTerm2 keeps the stack (source); VS Code/Cursor xterm.js ignore push/pop and default tab title to ${process}, empty falls back to process name (source, installed builds). Terminal.app unverifiable without a person looking at a tab: write as technical assumption PLAT-002 (85%), settle with `printf '\e[22;0t\e]0;Kiln · test\a'; sleep 3; printf '\e]0;\a\e[23;0t'`. terminfo.dev is not evidence. Folded: order and iTerm2/xterm.js into TD; Terminal.app as PLAT-002.

### Q2
Proposed answer: Linux util-linux 2.39.3 (ubuntu-24.04): `script -q -e -E never -c '<shell-quoted cmd>' /dev/null` with SHELL=/bin/sh; -e needed for exit code. macOS: Node's stdio pipe is a socketpair, BSD script refuses it; use `/bin/sh -c 'cat | script -q /dev/null "$@"' sh <cmd> <args>` (tried: isTTY, SIGINT, exit 130). Type \x03 only after the home's first output; keep stdin open (EOF sends ^D). Linux runtime untried (no Linux host reachable, Docker off) → technical assumption, settle by running scripts/exploration/pty-ctrl-c-under-script.mjs on Ubuntu. Fallback gating: it.skipIf(process.platform !== "darwin") as in src/engine/cursor-build.integration.test.ts; macos-integration CI job runs only when preflight full == true (main candidates).

### Q3
Proposed answer: PLAT-001 already a technical assumption with blocker named; remove the TD Open Questions bullet, keep the Windows-untested clause in its proper section. Folded.

### Q4
Proposed answer (95%, settled by rulings + today's code): a plan cancelled in full says so in its row by today's landing words ("Cancellation on develop …", landedWords in view/src/lib/home.ts) with the link to the change that carried the cancellation, all as today; no counts. Next Step PHASE-002 ("Also decided" in review 0b115045) + UI-001. Mockup: add one cancellation row to the Finished open state. Fold writer running.

### Q6
Proposed answer (92%, build choice): set the title once start-up is complete (after the address line and browser open, home.ts:842-844), in the same synchronous step that registers the signal handlers (:903-912), saving the terminal's title first; nothing that can end the home lies between. Interrupted/failed start-up writes nothing; lists built before then write no title (drop "a start that fails after the title is set puts it back"). Put back right after lock.release() in the finally (:918), before the last line, on every ending incl. SIGHUP (write fails with EIO like the existing last line, after release; covers kill -HUP with terminal open). No process.on("exit") (doesn't fire on default-signal death; bypasses context.stdout; double-pop risk; listener leaks). Crash/hard kill leaves title as it leaves the lock (lock heals: instance-lock.ts:71-89). Evidence: home.ts:380,:504,:782-844,:903-924; Node 26 probe: default SIGINT → no exit event, no finally.

### Q8
Proposed answer (85%, build choice): while search text is typed, Finished and Set aside headings are native `disabled` buttons with aria-expanded="true"; a press does nothing, so the remembered state (page memory only, Home.svelte:73-74 finishedOpen/asideOpen, toggle via folded() :290-293) can't change unseen; clearing restores it. Beat: a press closes it for the rest of the search (contradicts AC-SEARCH-02 "open to show their matches", needs a third search-scoped state). APG: disabled standalone controls leave tab order; aria-disabled would leave a dead tab stop. Styling: `.fold:disabled { cursor: default }`, no hover change (Home.svelte:447-448; theme.css:47 dims only .button). Mockup: :531-533 `toggle: q ? undefined : …`, `disabled` on fold button (:103) when q. Checked: Home.svelte, PRD AC-SEARCH-02 line 66, TD lines 31/63/166, APG disclosure + focusability. Next pass: confirm or take as decision.

### Q7
Proposed answer (90%, build choice): text lead via write's existing `lead` arg (client.ts:136-157), text mode only: `Home screens: N` then one block per home (path with ~, started + time in `moment` words from src/home/hand-over.ts, address; one line per run it would interrupt, or "nothing it started is working"; unknown facts "unknown"; non-answering home: address, pid, reason); none → `Home screens: none`; blank line; today's dump unchanged. Keep `home_screens` in the result object (after `runs`, before `errors`) so text and JSON share it (Bot Control TD:154; statusLead precedent repeats facts). Optional field in schema_version "1" (Bot Control TD:82), counts unchanged; unknown-path homes sort after known, by address. Mockup: redraw the dimmed "Runs: 3 live, 2 working …" as the real dump's first lines (schema_version: 1 / ok: true / … runs:). Evidence: client.ts:80-123, :200; result.ts:38-71; ran installed kiln status read-only.

### Q5
Refined (85%): the design's fallback breaks AC-STOP-01 after any commit to develop. Measured on a Kiln checkout (5 worktrees, 49 lines, 20 runs; scripts/exploration/home-rescan-timing.mjs): rescan warm 270 ms; during deferred checks 470 ms; behind a running scan ~0.55 s; after develop's tip moves 4.4 s (474 cached reads lost); after origin/develop moves 0.8 s; first scan 5.6-5.9 s; probe of a live run 66-87 ms. Queue (home.ts:530-538): one scan per repo, requests during a scan share one more (againGiven replaces probe); scanForHome probes every run at start (:130-151); probeRun 2 s → unreadable (client.ts:368). exit.stops' working comes from probe (scan.ts:1292-1300), not git reads.
Proposed TD §Ctrl+C: first press takes one fresh probe of each live run it started at once (2 s deadline), then rescans each repo holding one, handing it that probe (a rescan waiting behind a running one gets the same answers). Rescan lands within 3 s → decide on exit.stops. Otherwise/fails → decide from the fresh probes: working → named with what it's doing; no answer or still starting → named as unreadable; answered and not working → not named. None named → stop at once; else ask, recording the named runs in place of the token. Design Decisions reason: probe bounds the press, not the git reads. Next pass: verify (e.g. "still starting" handling, token/named-runs second-press rule, how rescanOne takes a given probe) then fold.

## Exploration scripts
| Script | Question | Finding |
|---|---|---|
| scripts/exploration/home-rescan-timing.mjs | Q5 | Rescan 0.27 s warm, 4.4 s after develop moves; probe <0.1 s. Keep (needs a throwaway build with `export const __cache = cache;` appended to its requirements/commit-reads.js for the moved-tip section). |
| scripts/exploration/pty-ctrl-c-under-script.mjs | Q2 | Passes on macOS; run on Ubuntu settles Linux. Keep. |

## Conflict check
Pass 1: 2026-12-16 · 16 existing Replaces lines verified · 8 earlier criteria changed without a pointer → Replaces lines to write (FINISHED-01→Next Step READ-01; STOP-01→v1 KEEP-01/KEEP-02 and Usage Limit Recovery AUTO-03; RECENT-01→Status&Nav GROUP-01 and Req Stages HOME-13; SEARCH-02→GROUP-01/DONE-01/ASIDE-01; READING-03→Req Stages PLAN-04; WHERE-01→v1 LOOK-05; TRACK-01 PATH-01 line + PATH-08; RECENT-03→Unrecognized Source Folders FIX-01) · 8 Replaces lines written · 1 raised as a question (Q4)
Changed after pass 1: AC-FINISHED-01

## Register re-sort
Pass 1: 2026-12-16 · 1 open entry (PLAT-001, already in Technical Assumptions with its blocker named) · 0 moved to design · 0 written up · 0 settled by lookup · 0 moved to technical · 0 raised as Technical questions · 0 stay business (none open, so no second-reader check)

## Noticed, out of scope
- Kiln Home Next Step's assumptions register still lists PHASE-002 as open, though it stood as decided in review 0b115045 (another PRD's register).
- A deferred check whose read throws is never cached (src commit-reads.ts:12-18), so its line stays "Checking next step…" forever; with the new progress line the page would say it is still reading. Existing behaviour.
- runHome doesn't release its lock if the server fails to listen (home.ts:781-784). Existing behaviour.

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|
| No Windows machine available (owner's ruling 2026-10-25: Kiln validated on macOS only) | Q3 / PLAT-001 | A Windows machine |

## Next action
Pass 1 committed. Pass 2: discovery (with the state file), then Q5, Q8 (deferred, notes) and Q9 first.
