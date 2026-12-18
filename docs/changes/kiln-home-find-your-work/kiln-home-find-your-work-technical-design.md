# Technical Design: Kiln Home Find Your Work

**PRD:** [Kiln Home Find Your Work](kiln-home-find-your-work-prd.md) · **Assumptions:** [assumptions](kiln-home-find-your-work-assumptions.md) · **Design references:** [the home screen](mockups/kiln-home-find-your-work-home-screen.html) and [the terminal](mockups/kiln-home-find-your-work-terminal.html)

## Overview

The home screen stays one Kiln process with no engine, serving one list to its page and to `kiln home list`. Five things carry the design:

- **Finding work is the page's job.** Search, Recently changed, the progress line and the folds are worked out in the browser from the list the home already sends. The list gains no search, no ordering and no reading counts, so `kiln home list` stays as the PRD's Out of Scope leaves it (§The List Page).
- **The scan decides which lines have a track.** Source material leaves the scan with no track, so the page and the list command agree without either deciding (§The List Page, Lines).
- **One rule says what Ctrl+C would interrupt.** The exit page's `exit.stops`, kept current from the runs' own answers, supplies the terminal tab's count and what `kiln status` prints for a home screen. Each Ctrl+C applies the same rule to fresh answers from the runs it would stop (§Ctrl+C).
- **A home screen describes itself.** The list carries where the home screen runs from and when it started. `kiln status` finds each running home screen from its lock and asks it, as `kiln home` already does for one folder (§Where Kiln Is Running).
- **The terminal tab's title is saved, set and put back,** by the terminal's own title stack where it keeps one and by an empty title where it doesn't, and only when the home's output is a terminal (§Where Kiln Is Running, The tab's title).

No new service, storage, dependency or saved file. Nothing here writes into a repository or changes an Enso Method skill.

## Existing Code

**Posture: Preserve.** Kiln is released; nobody said otherwise, so this is the default. The parts on the PRD's design list are used only by the home screen's pages, except the header, which a run's pages share: there it changes only on the home screen's pages, as the PRD's Out of Scope says.

- **Reused:** the home process, its lock, token, event stream and list; the per-repository scan and rescan; `exit.stops` and its token; each line's `nextStep.state`, `branch`, `where`, `lastChanged`, `kind` and `finished`; the page's repository filter, folds and panels; the measuring that shows a Finished line's More only where its summary is cut; the words the exit page gives a run it stops; the reader behind `kiln`'s already-running line, which gives a running process's start as a time on macOS and Linux and nothing on Windows (the start value in a lock is an identity, not a time); `kiln status`'s inventory and its result shape; `kiln home`'s way of finding and asking a running home screen.
- **Kept, and not visible from the code alone:**
  - A run started with `kiln run` in its own terminal is untouched: no title, no question, never listed under a home screen.
  - Every stop AC-STOP-02 keeps (PLAT-001).
  - A second press that stops runs the same stop path, with the same exit code, as Ctrl+C today.
  - Exit Kiln, its page, its token check and Exit after the current step are unchanged.
  - A line's group, its buttons and what they do, and every fact the list command gives for a line except a source line's `track`.

## Architecture

**Workload and starting point.** A change inside Kiln's existing local process and its Svelte page; it copies the patterns of the home screen code it changes. **Storage:** none added. Search text, the open folds, the Show/Hide of empty repositories and the reading counts are page state and are gone when the page is left (Out of Scope: remembering the search). **Dependencies:** none added. The terminal title uses escape sequences written to the home's own output.

## Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Where search, Recently changed and the reading counts are worked out | In the page, by pure functions over the list and the page's state | Every fact they need is already on each line. Out of Scope keeps them out of the list command, and the criterion counts what the page has shown since its progress line appeared, which is the page's own history |
| How many rows Recently changed holds (UI-003, rows) | Three, whenever no search text is typed | The approved prototype draws three, and more rows push the groups the person still needs further down. The list is drawn even when its groups hold few lines, because a list that comes and goes moves everything under it |
| What Finished's and Set aside's headings are during a search | A plain group heading with its count, as the open groups' are, with no button | Nothing pressed during a search may change how the person left the folds (AC-SEARCH-02), and a fold during a search is not briefly unavailable, which is all the home screen's dimmed, untooltipped disabled buttons ever mean. A plain heading matches the open groups' and reads to a screen reader as a heading |
| Which lines carry a track | The scan builds none for source material; the list command gives `null` | One fact for the page and the command (AC-TRACK-01, AC-CLI-01). The command already gives `null` for a folder Kiln can't start from |
| What Ctrl+C would interrupt | The scan's placing rule applied to fresh probes of the runs this home started. Their repositories are rescanned once the question is printed (§Ctrl+C) | AC-STOP-01 defines the runs as the exit page's. The shared placing rule keeps the question, the title, `kiln status` and the exit page aligned. Each press checks the current runs even if the list's refresh is late |
| When a first press may stop at once | When Home has no live children or its fresh probes find no run it would interrupt | The list can lag the runs it shows. A run that starts working between scans still needs confirmation |
| Whether a press waits for the repository rescan | No. It decides from the runs' answers alone | A run can start work while a press waits for a scan, and would then be stopped without being named. The scan adds nothing to the decision: each run's record and answer already say whether it has a line of its own and is working. It only refreshes the page, which nothing needs to wait for |
| What keeps `exit.stops` current | Each live run's latest answer, whichever scan, fingerprint or press asked for it, over what its line says | A repository's scan can fail or take a long time while the runs' answers keep arriving. The title, `kiln status` and the exit page read this one list |
| How long the second press counts (RULE-001, seconds) | 10 seconds from the question being printed, one named constant | Long enough to read a list of a few runs and press again; short enough that a stray press later is a first press |
| The terminal's wording (UI-005, rest) | The terminal mockup's words | They say what would stop and that nothing has, which the owner asked for: "what it's stopping and what it's not" |
| How the tab's title is put back | Push the terminal's title before the first set; at the end set an empty title, then pop | What a terminal with a title stack, and one without, then shows: §Where Kiln Is Running, The tab's title. Either way the tab no longer shows Kiln's (AC-WHERE-02). The empty title goes first because, sent after the pop, it would wipe the title the pop restored |
| When the tab's title is set and put back | Set in the step that starts listening for Ctrl+C and stop signals, once start-up is complete; put back in the home's ending, right after it releases its lock, and nowhere else | Every ending the home sees passes that point, so the title is put back exactly once, through the home's own output. A handler on the process's exit would not run when a default signal ends the process, would write around the home's own output, and could pop a second time, taking the terminal's earlier title off its stack |
| How `kiln status` learns of home screens | Each live lock under the state root's `home/` folder, then that home's own list, asked with its token | Only a home knows which runs it started. Its lock and token are where `kiln home` already finds it, and they belong to the current user |
| Where the home's path and start time come from | The home's list (`runsFrom`), set once when the home takes its place | The page can't know the person's home folder, and `kiln status` asks the same list, so one field serves both |

## The List Page

One function gives the lines the page shows: the list, narrowed by the chosen repository, then by the search text. The groups, their counts, the folds and the match count all read its result, so a line Kiln reads after the text was typed is narrowed like the rest (AC-SEARCH-01). Recently changed reads the repository-narrowed lines before search.

**Progress line (AC-READING-01 to 04).** The page keeps one small record while reading goes on: the ids of the lines that have said Checking next step… since the progress line showed. It is updated from each list shown on the list page and cleared when the progress line leaves, including when the exit page replaces the list. A line’s id uses its main checkout path and start path, so distinct repositories with the same name and document path each count once.

| Shown while | Words | Count | Note |
|---|---|---|---|
| A folder has `scope.scanning` | Reading repositories | read of total | the first name in `scope.scanning` |
| The one repository is in `scope.scanning` | Reading the repository | none | none |
| Nothing is scanning and a line's `nextStep.state` is `checking` | Working out next steps | checked of recorded lines | that every repository is read, or `Reading the requirements plan` while the plan is being read |
| Nothing is scanning, no line's `nextStep.state` is `checking`, and the plan is being read | Reading the requirements plan | none | none; the bar is indeterminate |

The bar fills by repositories read plus lines checked, over repositories plus recorded lines, except on the plan's row, where it moves without filling. A recorded line that has settled or left the list counts as checked. A Finished line still finding its landing says something else and is not counted. Lines waiting on the plan stay checking until it lands, so on a first open the count can hold for the whole plan read; the note says why. The counts are for everything Kiln reads, whatever repository or search is chosen. The line is sticky at the top of the window, announces its words politely and not each count, and leaves once nothing is scanning, no line is `checking` and the plan has stopped reading, showing again whenever any of these is no longer true. It shows while the plan is being read, so Read again and a plan read that starts once billing is approved or an account signs in keep it in view, though neither scans or checks a line. The home reports the plan status independently of repository refreshes. A live plan lock held by another Kiln keeps the plan reading, and a change to the plan file prompts a recheck. A read can run alongside another repository’s failure or billing notice. If a repository refresh fails after its plan settles, its checking lines show Next step unknown and the reason, with their last established facts. The plan's route text (`data-plan-fallback`, AC-MODEL-06 and AC-ROUTE-04 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md`) stays its own line: it names the choice the read runs on, not how far the reading has got. Home shows it only when it explains something, a fallback, a stand-in or a failed read; a read on its first choice has no route line there. Which status lines go and which stay: AC-READING-03. The moving mark beside Checking next step… is the page's existing spinner. Under reduced motion nothing on the progress line moves: its mark is that same spinner, which already stands still, the fill changes width at once rather than sliding, and on the plan's row the track stays empty, since a still segment would read as progress the read hasn't made. The words and their polite announcement say the plan is being read.

**Search (AC-SEARCH-01 to 03).** The field shows whenever the list has a line, progress is showing or a search is active. An active search stays available to clear even if the last repository lands empty or a live update removes the last line. Filters select the main checkout path. When repository names repeat, their filter labels and lines include the checkout path. Matching is a case-insensitive substring test of the trimmed text against a line's title, its branch name (on a Finished line, `finished.sharedBranch`, which its landing words show), its `where`, and, on a folder home whose `scope.repositories` holds more than one repository with none chosen in the filters, its repository; text that is only spaces is no search. A line's kind, summary, next step and track are not matched, and the field's placeholder and the no-match words name repositories only where they are matched. While searching, a group with no match is not drawn and Recently changed is not drawn. Finished and Set aside are drawn open, each under a plain group heading with its count, as the open groups' headings are: no fold button and no turn mark, so nothing pressed during a search can change how the person left them; clearing the search gives back each fold's button, open or shut as it was left. The repository filters and their counts ignore the search. With text typed and no line to show, the page draws the mockup's no-match state in place of the groups, naming the chosen repository when there is one.

**Recently changed (AC-RECENT-01 to 03).** The three lines with the newest `lastChanged` among Idle, Ready to start and Not ready yet, newest first; a line with no `lastChanged` is never among them. A row's button and the line's button share one handler and one state, keyed by the line's id: Opening…, the reason a line didn't open, and an open See what to fix panel show in both places. A row is not a link and moves nothing. A row's next step is not announced: the line's own next step, always drawn in its open group while its row shows, already announces each change politely, so the row draws the same words outside any live region. A row's Changed time has one fixed style, the one an older Last changed has. AC-FACTS-03's emphasis belongs to the line's Last changed, which the same line still shows in its own group below.

**Lines (AC-FACTS-01 to 03, AC-TRACK-01, AC-FINISHED-01).**

- The facts sit under the summary on every line outside Finished. Source material shows its kind first among the facts. A folder Kiln can't start from shows its summary there and uses the same More and Less controls as other summaries. For source material waiting to be committed on a known shared branch, Branch names that destination. Without a known shared branch, Branch names the branch holding the material or shows Detached HEAD for a detached checkout.
- More shows only where the measured summary is cut at the end of its first line, measured again when the width or the words change. It opens the summary and nothing else.
- Last changed is drawn stronger while it is under 24 hours before the page's clock, which already ticks each second.
- The scan builds no track for source material, set aside or not. The Why is this here? panel already follows the next step and the track, so with no track it sits under the next step.
- A Finished line is one row: title, repository in a folder, where and when it landed, its link. For a plan cancelled whole, that is its cancellation's landing, as `landedWords` and `landingReference` already give it (AC-FINISHED-01). Its `finished` record is unchanged; the page stops drawing the summary and how it was built.
- A line's branch, marks and Last changed all describe the copy its next step was read from. A mark tests the file that gives the line its kind, such as the brief, not the folder: the folder may be on disk or on a local branch while that file is only at `origin`.
- An open page rescans a repository when one of its refs or worktrees changes, or when a file Git has no commit for in a folder Home lists is saved. Each such file's save time counts, in every worktree, because saving a file that already had changes leaves `git status` as it was. Files Git ignores count where the folder is listed from one of them.
- A finished row's landing is the merge that first brought in the closing lines or the cancellation, followed through folder and phase document moves. A later merge of an older branch that still has the uncancelled plan isn't the cancellation's.
- Answers read from commits are kept while scans ask for them and dropped only after an hour unused, with no cap on how many are in use. A cap smaller than one scan's reads leaves a large folder's lines checking forever.

**Top of the page (AC-TOP-01, AC-TOP-02).** The paragraph under the heading is drawn only on the page that found nothing. In a folder, once `scope.scanning` is empty and `scope.nothingFound` has names, one line after the filters counts them; Show and Hide are page state.

Replaces in part: `docs/changes/kiln-home-next-step/kiln-home-next-step-technical-design.md`, §The home list contract, Line layout (the facts show without More, More is offered only where the summary is cut, and a Finished line shows no summary) and Drawing the track (source material has no track).

Replaces in part: `docs/prds/kiln-requirements-stages/kiln-requirements-stages-technical-design.md`, §The Home Screen (the paragraph under the heading, the reading lines and naming the repositories with nothing found).

## Where Kiln Is Running

**On the page (AC-WHERE-01).** The list carries `runsFrom` (§Interfaces). The header shows it beside Exit Kiln on the home screen's list page and exit page, and not once the home screen has exited or is handing over, when the header already drops Exit Kiln. A run's pages pass nothing and show nothing. Home compares the resolved paths when shortening the user's home directory, including when it is a symlink or a filesystem root.

**The tab's title (AC-WHERE-02).** Written only when the home's output is a terminal, each as one write so a run's relayed lines can't split it:

- **Text:** `Kiln · <name>`, and ` · <n> working` when `exit.stops` holds `n` runs. `<name>` is the scope's name with control characters removed, so a folder's name can't carry an escape sequence. For a filesystem root the name is the root path.
- **Set:** after the address line and before opening the browser, with the signal handlers already in place. A `kiln` that finds a home already running writes no title.
- **Kept current:** after each list the home builds once the title is set, when the text differs from the last one written. Lists built before then write no title. Home builds the list again as soon as a run it started ends, or gives an answer that changes what it is doing, without waiting for a scan. So `exit.stops` is right for the title, `kiln status` and the exit page while a repository's scan is slow or fails. A run that has ended is in neither `exit.stops` nor `exit.keepsRunning`, even while its repository's last lines still show it working.
- **Put back:** right after the home releases its lock, before its last line, a point every ending reaches: Ctrl+C, a stop signal (closing the terminal included), Exit Kiln from the page or the command line, and a hand-over to a newer Kiln. It goes through the home's own output, like the rest of what the home prints. When the terminal has closed, the write fails as the home's last line already does, after the lock is released and with no one to see it; writing on that signal also puts the title back when the signal is sent with the terminal still open. An end that skips this point is a crash, not an exit: a hard kill, or an error that escapes a callback. It leaves the title as it leaves the lock: a later `kiln` replaces the stale lock, and the terminal's next title replaces the title. A crash is a bug to fix, so the home installs no process-wide crash handler for the title: such a handler would write outside the home's own output, fix only the title while the lock, server and runs stay as they are, and could pop a second time when the last line fails after the terminal closes.
- **What the tab shows then.** A terminal with a title stack shows its earlier title when the pop arrives; one without ignores the pop and falls back to its own title on the empty one, never a blank. A shell that sets the title at each prompt replaces it at the next prompt anyway.
  - iTerm2 keeps the stack: the pop restores the earlier title, or resets the tab to the profile's name where none had been set (its source: `VT100Terminal.m`, `iTermSessionNameController.m`, `PTYSession.m`).
  - The integrated terminals of VS Code and Cursor (xterm.js) ignore push and pop, because the host never turns them on. Their tab is titled by its process unless the person adds `${sequence}` to `terminal.integrated.tabs.title`, so Kiln's title shows there only then, and the empty title falls back to the process name (xterm.js `InputHandler.ts`; VS Code's `xtermTerminal.ts`, `terminalConfiguration.ts`, `terminalInstance.ts`; checked in VS Code 1.145.1 and Cursor 3.22.7). This is the terminal set not to take a program's title that the PRD's Design to Build already allows for.
  - Terminal.app: PLAT-002.

**`kiln status` (AC-WHERE-03).** With no PRD named, the inventory also reads each folder under the state root's `home/` whose lock names a live process, checked by process id and start time as today, and asks that home for its list with the token beside the lock. The homes are asked all at once, alongside the runs' probes and not after them, within the inventory's own deadline. A home whose token can't be read fails on its own row, so one bad token never stops the rest of the inventory. A home writes its token before it takes its lock, so a token missing or unreadable beside a live lock is a lasting fault, such as a removed file or changed permissions, not a start-up race.

| The home | Its row |
|---|---|
| Gives `runsFrom` and `exit` | Path, address, start time, and each of `exit.stops` |
| Is from before this change | Address, its name, its runs where its list has `exit`, and its process's start time on macOS and Linux; the path is unknown, and so is the start time on Windows |
| Doesn't answer | Address and process id; the rest unknown, with the reason: no answer in time, an answer refused or unreadable, or the home's own reason, such as handing over to a newer Kiln. The inventory adds one `controller_unreachable` error naming the address and process id, and is incomplete as for a run that doesn't answer: `inventory_incomplete`, `ok: false`, exit 4. `counts` doesn't change, because it counts saved runs |
| Its lock names a live process but Kiln can't read its token | Address and process id, from the lock; the rest unknown, with the reason "Kiln couldn't read its token". The home isn't asked. The inventory adds one `state_unavailable` error naming the address and process id, and is incomplete: `inventory_incomplete`, `ok: false`, exit 4. A lock that can't be read is a home that isn't running, as in `kiln home` |

The text form opens with a lead, as `kiln status <PRD-path>` does: `Home screens: N`, then one block per home screen in the terminal mockup's layout. A block's first line is the path with the home folder as `~`, `started` and the time in the words Kiln's already-running line uses (`Dec 15, 9:12 AM EST`), and the address. One line follows per run a Ctrl+C there would interrupt (`working`, its title, what it is doing), or "nothing it started is working". A fact Kiln can't tell reads `unknown`; a home screen that doesn't answer, or whose token can't be read, shows its address, process id and the reason. With none running, the lead is `Home screens: none`. The lead goes out the way the targeted status's does, so it prints only in text mode and is dropped when the result can't be written. A blank line follows it, then the key/value dump `kiln status` prints today.

Text and JSON share one result object (`docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §Common result and errors), so the home screens join it as `home_screens` (§Interfaces) and the text dump lists them too. Every existing key, `runs` and `counts` included, stays byte-for-byte as today in both forms, except that a home screen that doesn't answer, or whose token can't be read, adds its error and makes the inventory incomplete, as a run that doesn't answer does; the text form gains only the lead and the `home_screens:` key. The text form is not a machine contract: the docs send bots to `--json`.

Replaces in part: `docs/prds/kiln-bot-control/kiln-bot-control-technical-design.md`, §Outstanding-work inventory (the inventory also lists running home screens).

## Ctrl+C

The home asks only when all three hold: the signal is an interrupt, the home's output is a terminal, and the platform is not Windows. Otherwise it stops at once, as today (AC-STOP-02, PLAT-001).

| Press | The home |
|---|---|
| No run it started is alive | Stops at once |
| A first press, with a run it started alive | Asks every live run at once what it is doing. The answers and the scan's placing rule decide which runs the press would interrupt; no repository scan is waited for. One run can take its whole 2 seconds to answer, so a run that said it wasn't working is asked again until every such answer is at most a quarter of a second old, along with any run opened meanwhile. A run with no answer that recent 5 seconds after the press is listed as one whose state can't be read. A run with no line of its own yet is omitted: it has no saved record, or its readable source record shows Start has yet to be saved. If a saved record can't be read, Home lists the run because it can't tell whether Start was saved. A run with its own line whose controller can't be read is also listed, including while it has yet to take its lock. One the scan would place under Working now is named with what it is doing. If none is named, Home stops at once. Otherwise it prints the question, records the line ids and time, and requests a rescan of those runs' repositories |
| A press while the first press is still deciding | Does nothing more: the window opens when the question is printed |
| Within 10 seconds of the question, while it would interrupt the same runs | Stops everything, by the stop path Ctrl+C runs today |
| Any other press | Is a first press |

Only the repositories holding this home's runs are rescanned after the question, and the press never waits for them. A request for a scan shares a queued regular scan when there is one. A regular scan keeps its own fingerprint and probes together, so the next fingerprint check can detect a change the scan missed. A repository whose scan fails keeps its last lines on the page, while the title, `kiln status` and the exit page go on following the runs' answers (§Where Kiln Is Running, The tab's title). The next rescan that lands, on a run's exit or readiness, a fingerprint move or a fetch, refreshes the lines. Every call that starts a rescan catches its failure, a run's exit and readiness included.

A run's answer counts only when it says what state the run is in. An error answer with no state, one whose view couldn't be put together (an error, with no status line), or one whose status line is malformed, is a run whose state can't be read. A missing folder's answer has a state and no line, and is read as it stands.

Working is what the scan's placing reads from a run's probe answer: the status line's `working`, or, for a run from an older Kiln with no status line, a feature state of implementing or waiting for usage; a run waiting for a review is not named. So a run merging, pushing, setting up after Start or waiting for usage is named, and one held until the home exits is not; the probe's coarse run state reads those differently and is not used. One function beside the scan's placing takes a run's record and probe answer and says whether the run has a line of its own, and whether it is working, can't be read, or neither; the scan's placing and the press both call it, so placing is unchanged. A line's id is `<checkout path>:<source folder a started run began from, else the folder the line reads>`, each part encoded, one function the scan and the press share, so a run started from source material keeps the id its line had before its PRD folder existed.

A second press reads the runs afresh. It confirms within the window when it would interrupt exactly the line ids the question named. A child starting or ending while a decision is under way is accounted for before Home acts. Idle children and scans of unrelated repositories do not affect confirmation.

Home can accept requests as soon as it listens, so signal handlers and exit completion are ready by then. On exit or handover, Home releases its wait for the browser opener and lets the browser carry on. Once shutdown begins, Home refuses new runs, including open requests already in flight.

The question lists each run it names by title with the exit page's own words for it, from one function the page and the terminal share, then the mockup's two closing lines with the constant's seconds. A stop signal that arrives while the home is asking stops at once. A home waiting to exit after the current step asks like any other; one already exiting or handing over stops as today.

Replaces in part: `docs/changes/kiln-home-status-and-navigation/kiln-home-status-and-navigation-technical-design.md`, §Existing Code (Ctrl+C in the home's terminal asks first while it would interrupt a run) and §Interfaces, The home list (the list carries `runsFrom`).

## Interfaces

**The home list** (`GET /api/home/list` and the event stream) gives `runsFrom`, which `kiln home list` omits. The plan has status `reading` while it is being read. If a failure or billing notice is also present, the plan keeps the notice status and carries the live route in `plan.reading`.

```
runsFrom:
  path: string        absolute path of the repository or folder the home screen is for
  shown: string       the same, with the person's home folder as "~"
  startedAt: string   ISO 8601 instant, UTC, when this home screen took its place
```

**`kiln home list`:** a line outside Finished with no track gives `track: null`. The same line fields give the corrected branch, kind and date, with an opaque `id` built from the checkout and start path.

**`kiln status`'s result** with no PRD named gains `home_screens`, after `runs` and before `errors`, in both forms:

```
home_screens: [
  name: string | null            the repository's or folder's name
  path: string | null            its absolute path; the lead shortens the home folder to "~"
  address: string                http://127.0.0.1:<port>/home
  pid: number
  started_at: string | null      ISO 8601 instant, UTC
  interrupts: [                  the runs a Ctrl+C there would interrupt; null when unknown
    title: string
    doing: string | null         what it is in the middle of
    since: string | null         ISO 8601 instant, when that step began
    unreadable: boolean          Kiln can't read its state
  ] | null
  unknown_reason: string | null  why a null above is unknown
]
```

`null` means unknown, never empty: a home with nothing working gives `interrupts: []`. Home screens are ordered by path, then address; one whose path is unknown comes after the known ones, by address. `counts` is unchanged. A home that doesn't answer adds one `controller_unreachable` error, the code the home commands already use for a home that doesn't answer, whose message names its address and process id, and a live home whose token Kiln can't read adds one `state_unavailable` error, the code `kiln home` gives then, naming the same; errors have a fixed shape and carry no row field. `inventory_complete`, `ok` and the exit status cover the home screens as well as the runs, and a home not asked before the inventory's deadline gets `inventory_incomplete`, as an unprobed run does. `home_screens` is an added optional field within `schema_version` "1", which Bot Control's readers already accept, so the version stays.

**The terminal,** on the home's output and only when it is a terminal: save the title (`CSI 22 ; 0 t`), set it (`OSC 0`), and at the end set it empty, then restore (`CSI 23 ; 0 t`).

## Verification

- **The scan and the command:** in disposable repositories, a brief, an intake record, a planned PRD, each of them set aside, and a folder Kiln can't start from have no track, and `kiln home list` gives `null` for each and still gives every other field. The existing tests that expect a source line's track change with AC-TRACK-01.
- **The page's rules:** the functions for the shown lines, Recently changed and the reading record are tested alone, fed successive lists: repositories landing one by one, lines settling, a line checking again after the progress line left, a list where every repository is read and the plan is reading (the plan's row, with an indeterminate bar, which leaves when the plan read lands), every repository read, lines checking and the plan reading (the count row with the plan's note), text typed before a repository is read, a chosen repository, and no match. Text that matches only a repository's name finds that repository's lines in a folder of several with none chosen, and nothing in one repository or with a repository chosen, where the placeholder and the no-match words leave repositories out.
- **What a press names:** the function the scan's placing and the press share is fed a run's record and probe answer, and the scan places each run under Working now exactly when the function says working: a run merging, setting up after Start, waiting for usage, or from an older Kiln implementing is working; one held until the home exits, or waiting for a review, is not; one that doesn't answer can't be read; a run from source material with Start not yet saved has no line of its own.
- **The real page:** in the headless browser the screen tests already use, against the built view served as the home process serves it, fed fixture lists as the home's event stream sends them (the lists themselves are proved by the scan and command tests): the progress line stays in view while scrolling and leaves when reading ends; More shows only on a summary that is cut, at a narrow and a wide window; a Recently changed button opens what the line's does; a Recently changed row's next step sits in no live region, and the same line's next step in its group sits in exactly one; while text is typed, Finished and Set aside show their matches under plain headings with no button, and clearing the search gives back each fold's button, open or shut as it was left; with reduced motion asked for (the headless browser's `reducedMotion` option the screen tests already use), the progress line's mark and bar run no animation or transition, and the plan's row draws no segment; the header's path and time; each mockup state side by side.
- **The terminal:** a real home process whose output is a pseudo-terminal, with a scripted session held working as the exit tests hold one. The test starts the home under the system's `script` program, so no library is added, and types Ctrl+C (`\x03`) into script's input, which proves the press reaches the home and not the runs it started. It types only after the home's first output has arrived: a byte typed earlier arrives before the session has a process in the foreground, and no interrupt is sent (seen on macOS). It keeps script's input open between the two presses: closing it sends the home end-of-input, which doesn't end it, and script waits for the home. What it checks: the title's sequences once start-up is complete, at each change of the number and at each ending; none with piped output. A first press that stops nothing and prints the list, a second that stops with Ctrl+C's exit code, a press after the window, a press after the runs changed, a press with nothing working, a press while the rescan is held with one run working and one idle (only the working one is named, with no wait for the rescan), the same with a rescan that fails, a press while one run answers slowly, or never, and an idle one starts working (it is named), a press on a run whose controller answers its status with an error (named as one that can't be read, and in the title and `kiln status`), runs starting, ending and stopping work while every scan fails (the title and both forms of `kiln status` follow), a second press after a run the question didn't name started working (it asks again), and an interrupt with piped output. The held rescan comes from a `git` placed first on the PATH, as the home tests already slow one: once the test has written an armed file holding the home's process id, the fake waits, up to a bound, for a release file before running the repository scan's first read (`for-each-ref` with `committerdate:unix`, called by the home's own process), so the runs' reads and the fingerprint's go through. The bound is there because the scan's `git` calls aren't cancelled when the home ends. The test releases it after the question and sees the late rescan land. A failing `git` can't fail a rescan, since each read's error becomes an unknown fact and the scan lands; the failing rescan comes from a folder under `source-material/` made unreadable after start-up, whose listing throws. That test first checks that the scan of the repository rejects, and is skipped when run as root, as the other unreadable-folder tests are. No test-only hook is added to production code.
  - **On Linux** (util-linux 2.35 or later; `ubuntu-latest`, Ubuntu 24.04, carries 2.39.3): `script -q -e -E never -c '<command>' /dev/null`, run with `SHELL=/bin/sh`. `-c` takes one string the shell runs, so the command's arguments are shell-quoted; `-e` makes script exit with the command's code, where it otherwise exits 0 whatever the command returns; `-E never` keeps the typed ^C out of the output. The test's input pipe goes to script as it is. By util-linux's source, script opens the pseudo-terminal with the default settings, Ctrl+C as the interrupt, and makes it the command's controlling terminal. Untried (PLAT-003).
  - **On macOS:** `/bin/sh -c 'cat | script -q /dev/null "$@"' sh <command> <arguments…>`. BSD script refuses a socket as its input, and Node's piped input is one, so `cat` puts a real pipe between them. Tried: the command sees a terminal, gets the interrupt, and script passes its exit code on (130).
  - **If PLAT-003 is wrong,** the terminal tests are gated to macOS one by one, as the tmux tests are (`src/engine/cursor-build.integration.test.ts`). That is the fallback, not the plan: CI's `macos-integration` job runs only for a `main` candidate, so a macOS-only test never runs on a pull request. The build first runs `node scripts/exploration/pty-ctrl-c-under-script.mjs` on the Ubuntu runner, as a CI step, which settles PLAT-003 (it passes on macOS).
- **`kiln status`:** two real home screens for different folders, in text and `--json`, from a third folder; and a stand-in answering the list as a Kiln before this change gives it, for the unknowns. A home that hangs, and one answering 503 as it hands over, each give a row with only the address and process id plus the reason, one `controller_unreachable` error, exit 4, and `counts` as it was. A live home whose token file has been removed gives a row with only the address and process id plus the reason, one `state_unavailable` error and exit 4, and the other homes are still listed. With none running, the lead is `Home screens: none`; with or without home screens that answer, every key the result had before reads as it did.
- Not proved: anything on Windows, where the question is not built and the title and `kiln status` run the same code untested (PLAT-001); and what Terminal.app draws once the home ends (PLAT-002). What iTerm2 and the VS Code and Cursor terminals draw is settled from their source (§Where Kiln Is Running, The tab's title).

## Delivery

- **Before the build:** nothing from a person. The tests use scripted sessions and make no paid calls.
- **In the build:** the README, `docs/kiln-command-line-and-bot-control.md` and the changelog's Unreleased entries with a highlight (AC-GUIDE-01), and the `Superseded in part by:` lines under each earlier criterion the PRD's `Replaces in part:` lines name and each earlier design section named above, in the same commits as the code.
- **After the build:** once the PRD's audits have closed, its pull request merges. It adds functionality, so the release that carries it is a minor one.

## Criteria Coverage

| Criteria | Section |
|---|---|
| AC-READING-01 to 04 | The List Page, Progress line |
| AC-SEARCH-01 to 03 | The List Page, Search |
| AC-RECENT-01 to 03 | The List Page, Recently changed; Design Decisions |
| AC-FACTS-01 to 03, AC-TRACK-01, AC-FINISHED-01 | The List Page, Lines |
| AC-TOP-01, AC-TOP-02 | The List Page, Top of the page |
| AC-WHERE-01 to 03 | Where Kiln Is Running; Interfaces |
| AC-STOP-01, AC-STOP-02 | Ctrl+C |
| AC-CLI-01 | The List Page, Lines; Interfaces |
| AC-GUIDE-01 | Delivery |

## Open Questions

None.
