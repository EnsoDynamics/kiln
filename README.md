# Kiln

**Plan it together. Then walk away.**

Kiln builds a PRD you already planned with the [Enso Method](https://github.com/EnsoDynamics/enso-method), one phase after another or up to three at once, with nobody sitting in the loop. Every phase gets a fresh Claude Code, Codex, Grok Build (formerly Cursor) or Antigravity session. Git confirms a phase landed before any phase that depends on it starts. When the last phase closes, delivery and test audits check the whole PRD, and the work waits for you as pull requests.

You come back when it's done, or when a phase genuinely needs you.

Kiln can carry the requirements too. Point it at source material, such as a brief in your own words, and it writes the PRD, refines it, writes and refines the technical design and plans the phases, each stage in a fresh session using the Enso Method skill for that stage. It waits for your review once, before the design, and always stops before the build.

[ensomethod.org/kiln](https://ensomethod.org/kiln/) · [Install](#install) · [Quick start](#quick-start) · [Update](#update) · [How it works](#how-it-works)

![A run's page in Kiln: how far the PRD has got, the phase in progress with what its agent last said and did, and the accounts it uses](docs/assets/kiln-running-screen.webp)

## Why Kiln

The Enso Method puts the hard thinking first. A PRD in business language, a technical design checked against the real code, open questions answered or written down as assumptions, and a plan cut into phases small enough for one AI session each. That half deserves your attention.

The other half used to need a babysitter. Start a session for phase 1, wait, start a fresh one for phase 2, wait, then run the delivery and test audits and act on what they find. A dozen phases meant a dozen interruptions across a day, and none of it ran overnight. Kiln runs that loop for you.

Kiln is optional. Everything it does, a person can do by hand with the same skills. It never edits the skills, and nothing in your repository depends on it.

## Requirements

| | |
| --- | --- |
| Node.js | 22.15 or later |
| Git | 2.29 or later |
| [GitHub CLI](https://cli.github.com/) | Signed in to github.com (`gh auth login`). The repository's `origin` must be on GitHub. |
| An agent | [Claude Code](https://docs.claude.com/en/docs/claude-code) 2.1.311 or later, signed in, Codex 0.162.1 or later, signed in through ChatGPT on a Plus, Pro or Business (formerly Team) plan, or [Grok Build](https://cursor.com/docs/cli/overview) signed in (`agent login`), on macOS with `tmux` on the PATH; Kiln runs Grok Build sessions on Grok Build 2.x (tested with CLI 2.0.15) and on Composer 2.5 only, with an individual Pro, Pro+ or Ultra plan, or Antigravity 1.5.32 or later, signed in (`agy login`); a personal Google account is used without asking |
| PowerShell | 7.5.2 or later, for Codex on Windows only |
| [Enso Method](https://github.com/EnsoDynamics/enso-method#get-started) skills | Installed in that agent |
| Platform | macOS is validated. Linux and Windows are best effort; please [open an issue](https://github.com/EnsoDynamics/kiln/issues) if something breaks. |

Kiln accepts every version at or above these minimums and checks them before it starts work. If a newer Claude Code or Codex changes what messages to Claude, **Pause now** or Codex command evidence relies on, that feature turns off with a compatibility notice in the browser view and `kiln status`, and the rest of the run carries on. Billing details Kiln doesn't recognise show the neutral **Claude Code settings** summary instead ([Billing](#billing)). Codex details and limits are in [Codex prerequisites and validation limits](docs/release/kiln-codex-macos-validation.md). Grok Build's prerequisites, the controls it supports and what has been proven for it are in [Grok Build prerequisites and validation](docs/release/kiln-cursor-macos-validation.md), and Antigravity's in [Antigravity prerequisites and validation](docs/release/kiln-antigravity-macos-validation.md).

## Install

```sh
npm install -g @ensodynamics/kiln
```

This installs the `kiln` command along with its browser view. Check it worked:

```sh
kiln --help
```

If you don't have the Enso Method skills yet, install them in your agent too:

```sh
# Claude Code
claude plugin marketplace add EnsoDynamics/enso-method
claude plugin install enso-method@enso-method

# Codex
codex plugin marketplace add EnsoDynamics/enso-method
codex plugin add enso-method@enso-method

# Other agents, such as Grok Build and Antigravity, with the skills CLI
npx skills add EnsoDynamics/enso-method -g
```

Grok Build reads skills from `~/.grok/skills`, `~/.agents/skills`, `~/.claude/skills` and `~/.cursor/skills`, and from the same folders in the workspace; it never reads `~/.codex/skills`. Kiln checks that every skill a run needs is there before Start.

Antigravity reads skills from `.agents/skills` in the repository, `~/.agents/skills` and `~/.gemini/config/skills`. Kiln checks Antigravity's own `/skills` list before Start, so a skill file Antigravity can't read is reported as missing. Open `agy` once in a terminal and finish its first-run screens before the first run.

## Quick start

From anywhere in a repository, run:

```sh
kiln
```

Kiln opens its home screen in your browser. It lists every piece of work in the repository by what you do next, and from a folder that holds several repositories it lists them all in one place. `kiln new` does the same.

| Group | What is in it |
|---|---|
| **Needs you** | A run stopped for you: a question, a review that is ready, a finished run ready to merge |
| **Working now** | A run Kiln is working on, with what it is doing and since when |
| **Idle** | A PRD under way with nothing running: not started, paused, or not open in Kiln |
| **Ready to start** | Source material Kiln can start from |
| **Not ready yet** | Material one step from ready, with what it still needs |
| **Finished** | Work whose build reached the shared branch, or a plan cancelled in full before any phase was built whose cancellation reached that branch |
| **Set aside** | Work you put out of the way |

Each unfinished line leads with its next step: the skill the next session runs and the step in plain words, what a working run is on, or what you need to do, such as a merge. Under it a track runs from **Source material** to **Merge**, with **PRD**, **Technical design**, **Review & plan**, **Build** and **Audits** between, each cut into its steps: done steps are filled, the next one is outlined, and pointing at a piece, or moving to it with the keyboard, says what it is. While a phase is next, Build reads as in "Build · 4 of 7 phases". The line's Summary sits under its title, cut to one line; **More** shows only where it is cut, and shows the rest. Under the summary every line outside Finished shows its **Branch**, the folder its **Documents** are in, and when it **Last changed**, drawn brighter within the last 24 hours. Source material shows its kind, such as Brief, first among them, and has no track. Opened, Finished is one row a line. It shows the title, the repository in a folder of repositories, and the shared branch where the build or full cancellation landed, with the date when Kiln can find it. When a link is available, it points to the pull request, merge or commit that brought it there.

A search field under the heading narrows the whole list as you type, Finished and Set aside included, to the lines whose title, branch or documents folder contains what you typed, or, in a folder of repositories with none chosen in the filters, whose repository does. With a repository chosen, search covers only that repository's lines. **Recently changed**, directly under Needs you or first when nothing needs you, shows up to three lines that changed last under Idle, Ready to start and Not ready yet. Each row shows the line's next step and includes its main button when the line offers one. Recently changed follows the repository filter and is hidden during a search. While Kiln is still reading the repositories, checking next steps or reading the requirements plan, one progress line at the top of the page says how far it has got, and stays in view until it has finished. Kiln fetches `origin` in the background each time the home screen is shown, and **Fetch** at the top fetches again, so work that is only on origin shows too. The fetch never pulls, merges or changes a local branch, checkout or worktree.

- **Open**, or **Review and start** on source material, shows the run in the same tab. **All work** at the top of the start page and the run's page returns to the home screen; a session's page has **Back to the run** there instead, and Model defaults leads back to the PRD it was opened from. The header of every page counts the runs that need you and the runs working.
- **Why is this here?** is on each line under Idle, Ready to start and Not ready yet, where Kiln worked out the line's place from the repository. It opens a panel under the line that says why the line is in that group, lists the facts Kiln read for it, such as its branch, which phases have a Closed line and whether the branch is merged, and says what Kiln would need to find to show it elsewhere. If you think the work is already done or further along, **Copy a prompt for an agent** copies a prompt to paste into a new Claude Code, Codex, Grok Build or Antigravity session in the repository's folder; **Show the prompt** lets you read it first. The prompt asks the agent to check the documents, the git history and every branch without changing anything, say where the work really stands and whether Kiln has it right, and, if not, what in the repository would make Kiln show it correctly, changing nothing until you agree. Opening the panel and copying the prompt change nothing.
- **Set aside** moves a line under Needs you, Idle, Ready to start or Not ready yet to the Set aside group at the end, and **Put back** returns it. Use it for work you have already dealt with outside Kiln. It is remembered on this machine only: nothing in the repository changes, and work whose run starts or works again returns to its group.
- **Exit Kiln** is in the header of every page. It opens a page that lists what exiting would interrupt. From the home screen it ends the runs the home screen started; a run started with `kiln run` in its own terminal exits alone. While a run is working, choose **Exit after the current step**, which lets it finish the step it is on, or **Exit now**, which interrupts it. **Keep Kiln open** cancels.
- **Where Kiln is running.** The home screen names the tab of the terminal it runs in, as in `Kiln · acme · 2 working`, with the number of runs a Ctrl+C there would interrupt, and the tab no longer shows that title once the home screen ends. Beside **Exit Kiln**, its page's header says which folder it runs from and when it started. `kiln status`, run from any folder, lists every home screen you have running, with the runs a Ctrl+C in each would interrupt.
- **Ctrl+C in the home screen's terminal** asks first on macOS and Linux while it would interrupt a run the home screen started. That includes runs that are working or whose state Kiln can't read. The first press stops nothing and lists those runs. Pressing Ctrl+C again within 10 seconds stops the home screen and every run it started if it would interrupt the same runs. If that list changes and any run would still be interrupted, Kiln asks again. With no run to interrupt, Ctrl+C stops at once. Closing the terminal, and Ctrl+C on Windows, stop everything at once.

To go straight to one piece of work, name it:

```sh
kiln run source-material/<name>                # a brief or an intake record
kiln run docs/initiatives/<name> --prd <prd>   # a planned PRD in an initiative
kiln run docs/prds/<name>                      # a PRD, at whatever stage it reached
```

A PRD path is the PRD's directory (`docs/prds/<name>/` or `docs/changes/<name>/`) or the PRD file in it.

1. **Look it over.** Kiln checks what you pointed it at and opens the **start page**. Its **Plan**, **Models** and **Settings** tabs show every stage and phase it will run, the model for each, and every choice you can make, through to the merge. Nothing runs yet.
2. **Start.** The card beside the tabs sums up what the run will use, says what Kiln checked, and holds the start button: **Start the requirements**, **Continue the requirements** or **Start the build**. For a PRD you already refined, designed and split into phases it asks you to confirm it was refined. Anything that holds the start back is named on the same card, with what settles it.
3. **Walk away.** Kiln runs one session per stage or phase in the feature's own worktree and checks in Git that each one landed. Keep the terminal open. Ctrl+C interrupts the current session, and `kiln run` again picks up where it stopped. The run's page shows how far the PRD has got, what each agent last said and did, and your accounts' usage; see [The run's page](#the-runs-page).
4. **Come back to pull requests.** When every phase is done and the whole PRD has passed its delivery and test audits, the feature branch is pushed with its pull request ready. Merge it on GitHub, or have Kiln merge it when you press **Merge with** the agent's name.

### The run's page

- **How far it has got.** A bar across the top runs from **Requirements** through **Phases** and **Audits** to **Merge**, marked where the run is now. The line above it says what Kiln is doing, or what needs you, and the next stop that will wait for you.
- **What is in progress.** Each piece of work has one card, from the first requirements stage to the merge: its agent, model, effort and time, its steps, what the agent last said, what it is doing and its last actions. The same card carries a message to the agent, **Pause** and **Watch the session**, and says what is missing when the work [needs you](#when-a-phase-needs-you).
- **Your accounts.** The [Accounts card](#the-accounts-card) stands beside it, from before the start to the merge.
- **Plan, Models and Settings.** The same three tabs as on the start page. **Plan** lists every stage, phase and audit in the order they run, and a finished row opens its session. **Summary** beside a phase shows what it delivers, and opens its whole document. **Models** and **Settings** change what hasn't started yet. A setting that can't change any more stays in its place and says why.

### Settings and your defaults

Every setting has its own row on the **Settings** tab, and a change is saved as you make it, for this PRD only. The line at the top of the tab says how the PRD stands against your defaults.

- **Save as my defaults** makes this PRD's settings the ones new PRDs start with. **Go back to my defaults** returns the rows that can still change. The **Models** tab has the same two buttons for its models.
- **What your defaults hold**: **Early stakeholder review**, **How many phases to build at once**, **Max delivery audit loops** and **Max test audit loops**, **Resume after a usage limit** and **Keep this computer awake**. A PRD that hasn't started follows them until you change one of these on it. A run that has started keeps the settings it has.
- **What you choose on each PRD**: **Final pull request** starts at **Wait for me**, **Extra steps in each phase** with all three on, and **Allow early merges** off. An audit limit of 0 isn't saved either: a new PRD starts with the number of loops you last saved, or 4.

`kiln settings --save-as-defaults` and `--back-to-defaults` do the same from a terminal while a run is under way.

## Starting from source material

**Source material** is what a PRD is written from, committed in the repository on its shared branch (`develop`, or the branch origin's HEAD names):

| Kind | Where Kiln looks |
|---|---|
| A brief: what you want and why, in your own words, with mockups or a prototype for anything with a screen | `source-material/<name>/<name>-brief.md` |
| An intake record, made from transcripts, threads and documents | `source-material/<name>/<name>-requirements-intake.md` |
| A planned PRD in an initiative | A row with status `planned` in `docs/initiatives/<name>/<name>-initiative-prds.md` |

A folder under `source-material/` holding neither a brief nor an intake record by those names, and not feedback, is listed under **Not ready yet** with **See what to fix**: its panel lists the folder's files and gives the command and a complete prompt for your own agent session to finish bringing it in with the `requirements-intake` skill, after which it moves up to **Ready to start**. Feedback folders, such as `source-material/acme-feedback-2026-11-03/`, `source-material/discovery-findings-2026-12-04/` or a folder a document under `docs/` names, are not listed. Several paragraphs on what you want and why, with screens wherever there is something to look at, is enough: everything Kiln writes afterwards is only as good as this.

**Bringing it in** is a conversation about what you have and what you meant, so it happens in your own agent session, not in Kiln. Open Claude Code, Codex, Grok Build or Antigravity in the repository, with the command the home screen gives you to copy when Kiln was run in one repository, and paste the prompt it offers, finishing its last line with what you have and where it is. The prompt asks the session to use the Enso Method's `requirements-intake` skill, bring what you have into `source-material/`, commit it on the shared branch and stop. The home screen picks it up by itself, under **Ready to start**. Sorting raw material and cutting something bigger into an initiative stay with you and your session; each planned PRD then appears on the home screen in its place.

**Where Kiln waits and stops.** The plan before Start lists every requirements stage your installed copy of the method runs, read from it once and again whenever the method changes, then the build. Kiln makes two stops:

- **The early review**, once the PRD is refined and before any design work, where a change costs least. Kiln has a stakeholder review made from the refined PRD and waits on the start page, with a **Review** tab open beside the other three. Read the review, send feedback there, press **Continue to the technical design**, or change the documents in a session of your own with the command on the tab and press **Recheck the documents**. **Early stakeholder review** on the Settings tab is **Wait for me** by default. For an overnight run choose **Carry on without me**, before the start or until the refinement finishes: Kiln still has the review made and carries on.
- **The final review**, always, when the requirements are finished. The start page's **Review** tab holds the refreshed review and, when the method made one, the technical design overview. Plan now lists the phases with each one's model, and Settings says what building two or three at once would save on this plan. Feedback says what comes next: **Show me this review again**, or **Go on to the build** once it is worked in. The build never starts by itself: only **Start the build** begins it, or feedback you send with **Go on to the build** chosen, on the same feature branch, and it goes ahead on any assumption still unconfirmed.

If the plan spans several repositories, the final review lists them under **Settings → Branch**. Choose each repository’s base branch there. The start card links to any checkout or branch that still needs attention. If you started on an existing branch, Kiln uses it wherever it exists and offers to bring it up to date. Changing a saved base turns off automatic merging for the PRD and ends early merges for that repository.

**Giving feedback.** Say it whenever it comes to mind, and nothing stops to hear it. While a stage runs, feedback goes to its session, which works it in; otherwise, or when it is too long to deliver live, a fresh session applies it to every requirements document already written before the next stage starts. Each message shows as waiting, sent, read or applied, with the commit that applied it. Use the message field on a stage's card, the **Review** tab or `kiln feedback`.

**A PRD started by hand** continues from where it stands. `kiln run` on a PRD with no phase plan, or **Open** on its line on the home screen, shows where its documents stand, and the first session finds the next stage with the method, so nothing already done runs again. A PRD whose documents are on a branch of its own that hasn't merged, such as the one the method makes for a PRD started by hand, has that branch selected in the Settings tab's **Branch** section, and every stage and phase lands on it. If a PRD refinement or a stakeholder feedback round is part-way through with its work not committed, Kiln says where and opens nothing until it finishes or stops. Every stage can still be run by hand.

## When a phase needs you

When a phase doesn't land, its card on the run's page is marked **Needs you**. It lists each thing the work still lacks and gives the agent's last message. The rest of the page stays as it was, and a requirements stage, an audit, the pull request session or a merge that stops has the same card. Then you choose.

- **Reply** in the browser. Write what the agent needs and press **Send and resume**, or press **Resume** on its own. Kiln carries on in that same session, with its full history.
- **Finish it in a terminal.** Copy the command on the card. It reopens that exact conversation, or starts a new session that knows what is missing when the conversation can't be reopened. When you're done, exit it and press **Check again**: Kiln runs the same checks and moves on only if they pass.
- **Go on without a fix.** When **Check again** still finds something missing, or can't finish, **Mark phase 3 done anyway** appears beside it, named for the work. It says exactly what is passed over and what happens next, and asks once.

A stop of the whole run, such as a plan Kiln can't read, has a card of its own above the others. A paused session, a review and a pull request that waits for you have a terminal command too, and `kiln status` prints each one.

A Resume that finds the phase already complete asks before advancing and keeps any reply you hadn't sent.

## Running Kiln on a remote machine

Over SSH, Kiln doesn't try to open a browser. It prints the view's address and an example tunnel command to run on your own computer, with `<this host>` standing for the name you SSH to:

```sh
ssh -N -L 4700:127.0.0.1:4700 <this host>
```

Then open the printed address in your browser. Forward the same port number on both ends, since the view only answers on its own port.

If you run Kiln on several machines and tunnel them all to one computer, give each machine its own block of ports so their addresses don't collide: set `KILN_PORT_RANGE=<first>-<last>` in that machine's environment, for example `KILN_PORT_RANGE=4800-4899`. The default is 4700-4799. Kiln refuses a value that isn't two ports from 1024 to 65535 with the first no greater than the last.

## Update

Stop any running Kiln first. Kiln reads its prompts and hooks from the installed package while it works, so replacing the package underneath a live run can mix two versions. List what's running with

```sh
kiln status
```

then press Ctrl+C in each Kiln terminal. On macOS and Linux, a home screen asks first if any run it started is working or has a state Kiln can't read. Press Ctrl+C again within 10 seconds while it would interrupt the same runs. If Kiln asks again, check the new list before confirming. To avoid interrupting a phase, use **Pause after this phase** and stop Kiln once the phase finishes. Then update:

```sh
npm install -g @ensodynamics/kiln@latest
```

Run `kiln run <PRD-path>` again for each unfinished PRD. Its saved progress carries forward automatically, and Kiln opens the run's page so you can look it over before pressing **Resume Kiln**.

To see which version you have and whether a newer one exists:

```sh
npm ls -g @ensodynamics/kiln
npm outdated -g @ensodynamics/kiln
```

Saved runs move forward only. Once a newer Kiln has opened a run, an older Kiln refuses to read it and asks you to update, so don't downgrade in the middle of a PRD. Never delete saved state to get around that message.

Keep the Enso Method skills current too, since Kiln's sessions run whatever version you have installed:

```sh
# Claude Code, then restart it
claude plugin marketplace update enso-method
claude plugin update enso-method@enso-method

# Codex
codex plugin marketplace upgrade enso-method

# Other agents, such as Grok Build and Antigravity
npx skills update -g
```

Release notes for each version are on the [GitHub Releases](https://github.com/EnsoDynamics/kiln/releases) page.

## Uninstall

```sh
npm uninstall -g @ensodynamics/kiln
```

That removes the command. Two things stay behind on purpose.

- **Saved run history** lives in `~/.local/state/kiln` (or `$XDG_STATE_HOME/kiln`) on macOS and Linux, and `%LOCALAPPDATA%\kiln` on Windows. Delete that folder if you no longer need it.
- **Worktrees and branches** Kiln created for your PRDs stay in your repositories, with your work in them. The default worktree location is a `.worktrees` folder beside your checkout. Remove them with `git worktree remove` once their pull requests are merged.

## How it works

Each phase runs the same way.

1. **A fresh session.** Kiln starts a new agent session in the feature's worktree, pointed at the next phase document. It says only what you would have typed yourself.
2. **The skills do the work.** Build, deliverable review, test hardening, commit, refactor pass and push, all by the Enso Method skills exactly as published.
3. **Git says if it's done.** The phase document is closed, everything is committed and the branch matches origin. All three pass or the phase isn't done, whatever the session said about itself.
4. **Then the next one.** Kiln rereads the plan and starts the next phase. When the last one closes, delivery and test audits check the whole PRD, and any repairs they require get another audit cycle before Kiln finishes.

A few things worth knowing:

- **Interruptions.** Ctrl+C, a closed terminal, a restart or a laptop that slept. Running `kiln run` again checks the saved work and opens the run's page without starting model work. Look it over, then press **Resume Kiln**.
- **Usage limits.** When a session hits your plan's limit, Kiln waits for usage to come back and resumes that same session. A session refused before the model ever responded has nothing to resume, so Kiln launches a new one on the activity's current choice. With the [usage fallback](#the-usage-fallback) on, an activity that hasn't started, a waiting one included, can start on your other agent instead.
- **Background work.** If a subprocess, test run or reviewer is still needed, the session waits for it and carries on. A progress message saying "waiting" does not mean Kiln needs you. Kiln also tells the session to stop any background command it no longer needs before it finishes, because a session stays open while one is running. The [subprocess completion validation](docs/design/kiln-required-subprocess-completion-validation.md) describes the checks and their limits.
- **Plans that grow.** Phases appended or split in the assigned worktree join the remaining plan once the current activity passes its checks, with a notice. Changes made in your original checkout or on other branches don't affect a running PRD until you deliberately integrate them into its worktree.
- **Several repositories.** When a PRD spans repositories, each gets its own worktree, feature branch and pull request.
- **Pause.** **Pause** on a card opens two choices, and picking one acts at once. **Pause now** stops at the next safe point. **Pause after this phase** lets the current phase finish, commit and push, then starts nothing new until you press **Resume**. Until a pause takes hold you can take it back. When it stopped several phases, **Resume them all** goes on with every one.
- **Watch live.** **Watch the session** opens the session's page, with everything the agent said and did in order, the commits, and a message field under it. Once the session ends, **Read the session** or its row in the plan opens the same page.
- **Message or pause now.** On macOS, a phase or audit on Claude Code 2.1.311 or later, on Grok Build with `tmux` on your PATH, or on Antigravity has a message field on its card and on its session's page. A phase on Codex can't be messaged, and says so. The agent reads your note at its next opportunity. Grok Build accepts one message at a time, and Antigravity takes one at a time, holding the next until the one before reads Received. **Pause now** lets the running command finish before releasing the conversation. On Antigravity, a command the agent left running in the background is stopped at the release, and the paused card names it. You can cancel before release. Once paused, press **Resume** or open the same conversation in your terminal. Kiln asks Claude Code to take each message as plain text but can't guarantee how every version handles it. If Kiln stops recognising what a newer Claude Code sends back, that control turns off with a compatibility notice and the phase carries on.

### Phases in parallel

**How many phases to build at once** on the Settings tab offers **One at a time**, the default, **Up to 2 at once** and **Up to 3 at once**. Choose it before anything runs, at a requirements run's final review, or during the build, where a button over the cards, such as **Up to 2 phases at once**, opens the same choice. A change applies to the phases that haven't started. Nothing else is set; Kiln makes the worktrees itself.

- **The estimate.** Each choice says about how much time it saves and how many more tokens it uses on this plan, and a diagram shows which phases would run together. It counts the phases in the plan that haven't started, not the audits or the merge; phases the audits add are counted once they are added. Before the phases are planned it says the most each choice can do, worked out for a plan of six phases that can all run together. Many plans can't run any together.
- **More tokens.** Running phases at once uses more tokens than one at a time, up to about 2% more for each phase that merges back after another, because each such phase brings in the work merged before it and re-runs the tests. It also reaches a usage limit sooner.
- **Which phases run together.** A phase starts once every phase its document says it depends on is done and a place is free. Kiln reads only those lists; it never guesses from which files phases change. A phase planned as needing you there (an **Attended** line), one that merges early, and one that first merges in earlier phases' work run alone. The preflight, the delivery and test audits and the pull request session also run with nothing beside them; the phases an audit adds run at once like planned ones, and a test audit's batches of fixes run one at a time.
- **Plans split before 15 December 2026.** The Enso Method's rules for when one phase depends on another were tightened on 2026-12-15. A plan split before then may leave a dependency unlisted, and Kiln would then start two phases together that shouldn't be. Run the method's phase-split on the plan to re-check its lists before choosing more than one at once.
- **Worktrees.** Each phase that may run beside another gets a worktree and a branch of its own, next to the PRD's worktree and named for the PRD and the phase; in a PRD with several repositories, a workspace folder with a worktree of each. The phase's own session merges its work back into the PRD's feature branch, so its last step reads **Merge back**. Kiln removes that worktree and branch once its work is in the feature branch on origin, and keeps one that holds work that hasn't merged back, saying where it is.
- **The usage fallback.** With **Near a usage limit** chosen, an account's threshold comes down 5 points for each other phase of the PRD on it, never below 1: at 95%, two phases on one account fall back at 90% and three at 85%. The Accounts card shows the figure in force.
- **When one stops.** A phase that needs you or waits for usage keeps its place; the other phases carry on and merge back, and only the phases that wait for it are held. A stop of the whole run, such as a plan Kiln can't read or a pending billing approval, lets the running phases finish while nothing new starts until you resolve it. **Pause the run**, over the cards, offers both pauses: **Pause now** pauses every running phase, and **Pause after these phases** starts nothing new and pauses once every phase holding a place is done. **Resume them all** goes on with every phase the pause stopped. Pausing or taking over one phase holds only the phases that wait for it.
- **The run's page.** Each phase in progress has a card of its own, side by side, with its own steps, messages and pause. A stop of the whole run has a card above them, and so does **Resume Kiln** after a restart. The heading over the cards says how many phases are in progress and what starts next, and the plan says what each phase that hasn't started waits for.

### Steps you can skip

**Extra steps in each phase** on the Settings tab lists the three optional steps of a phase: **Deliverable review**, **Test hardening** and **Refactor pass**. Kiln still builds, tests and commits every phase without them. Every step is on for each PRD until you turn it off, and turning one off says what that costs; deliverable review asks first. A phase is asked to skip whatever is off when Kiln starts it, and keeps that request through stops and resumes. A change made during a phase applies from the next phase to start. Skipped steps show on the phase's card, on the plan and in the pull request.

**Max delivery audit loops** and **Max test audit loops** each also accept 0, which skips that audit for the PRD.

A skip request needs the section **Steps the User Can Skip**, added to the Enso Method on 5 December 2026, in the implement skill of each agent's copy of the method. [Update the method](https://github.com/EnsoDynamics/enso-method#get-started) in every agent you use. An older method may run a skipped step anyway, or skip test hardening together with the full test suite run before the commit.

Completion checks use the assigned worktrees' Git state and the audit and delivery receipts. Other checkouts and worktrees can change normally while Kiln runs.

### Choosing models

Kiln picks the agent, model and effort for each phase from the phase document's `**Model tier:**` line, which the Enso Method's phase split writes: **demanding**, **standard** or **mechanical**, with the reason after it. A phase document with no such line is **Not rated** and runs as standard. Each phase row in the plan shows its tier, with the reason behind the tier's own button, and the model it will run on, runs on or ran on. The delivery and test audits have no tier: they share one **Audits** choice. The preflight has a row of its own, **Preflight**, on a light setting. The pull request session, and the merge and push sessions after delivery, which can mean resolving merge conflicts, have theirs, **Final pull request**.

There are two ways to pick models:

- **By kind of work**, the default: each phase runs on its tier's row, and the audits and the preflight on theirs.
- **One for everything**: every phase, both audits, the preflight, and the pull request, merge and push sessions run on one agent, model and effort that you pick, Claude Code · Opus · high until you do (Codex · GPT Sol · high where Claude Code isn't installed, and Antigravity · Gemini Neon · high where neither Claude Code nor Codex is). Each phase still shows its tier. One model has no fallback: at a usage limit the run waits and picks up again.

The **Models** tab holds a PRD's own choices, and **Model defaults** the ones PRDs follow until you change them there. Kiln ships with these rows, using the newest version of each model family the agent offers when an activity launches:

| Row | First choice | Fallback |
|---|---|---|
| Demanding | Claude Code · Fable · high | Codex · GPT Astra · high |
| Standard, and Not rated | Claude Code · Opus · medium | Codex · GPT Sol · high |
| Mechanical | Claude Code · Sonnet · high | Codex · GPT Sol · high |
| Audits | Claude Code · Opus · high | Codex · GPT Sol · extra high |
| Requirements stages, and the sessions that read the plan and apply feedback | Claude Code · Fable · high | Codex · GPT Astra · high |
| Refining the design | Claude Code · Opus · high | Codex · GPT Sol · extra high |
| Preflight | Claude Code · Opus · medium | Codex · GPT Sol · medium |
| Final pull request, and the merge and push sessions after delivery | Claude Code · Opus · high | Codex · GPT Sol · high |

On a computer with only Codex installed, every activity whose first choice is on Claude Code runs on its row's Codex fallback, with no setup.

Antigravity can be any row's first choice or fallback, or the one model for everything. Its picker lists the models your Google account offers in two groups, **Gemini limits** and **Claude and GPT limits**, because each group draws on its own pair of limits (see [the Accounts card](#the-accounts-card)). A new Antigravity choice starts on Gemini Neon at high effort. Kiln always names the model and effort it starts Antigravity on, and never lets Antigravity pick. Gemini Pro Orchestrator isn't offered: it chooses between models itself.

- **Change the models for one PRD.** The **Models** tab, on the start page and the run's page, lists every kind of work in three groups, **Requirements**, **Building the phases** and **Checks and delivery**, with its **First choice**, **Fallback 1** and **Fallback 2**. Press a choice to change it where it stands. Each change is saved as you make it, for this PRD only, and reaches everything that hasn't started. A row whose work is over says so and can't change. A PRD's own models are kept outside the repository, across restarts and upgrades of Kiln, until it goes back to your defaults or is reset.
- **Your defaults.** The line at the top of the tab says how this PRD's models stand against them. **Save as my defaults** makes this PRD's models the ones every PRD follows, and **Go back to my defaults** drops its changes. A PRD with no model changes of its own follows your defaults, from the next thing it starts.
- **Change the defaults themselves.** **Open Model defaults** on the tab opens the page that holds them, with the same table and **Restore Kiln's defaults**. A change there never reaches a PRD with models of its own.
- **Change one phase.** In the plan, before the start or during the run, press **Change** on a phase that hasn't started. It is marked **Changed by you** and keeps that choice, whatever its tier or the Models tab later say, until you press **Use the model from the Models tab**. **Change** on a Delivery audit or Test audit row changes this PRD's Audits choice, **Change** on the Preflight row its Preflight choice, and **Change** on the Final pull request row its Final pull request choice. Each of the three keeps that choice until you press **Use the model from the Models tab** there or pick a first choice for the same row on the Models tab.
- **Change one requirements stage.** Every stage row in the plan shows its model, with **Change** on a stage that hasn't started. Tick **Use this for {skill} on every PRD** to remember the choice against the skill the method names for that stage; its row then reads **Saved for every PRD**. A remembered choice that no stage runs any more falls back to its row's default, and the row says so.
  Remembered skill choices apply with **By kind of work**. **One for everything** takes precedence over them.
- **A started activity never switches.** Once a phase, audit or session has had its first response from the model, every later session of it, after a usage limit, a Resume or a carry-on, runs on what it started on. A choice the agent doesn't offer, or an account that refuses the model, stops the work at **Needs you**; Kiln runs nothing else in its place.

### The usage fallback

With models picked **By kind of work**, **Use a fallback** under the table has three settings, on a PRD's Models tab and on Model defaults:

- **Never**, the default: at a usage limit the run waits and picks up again.
- **Near a usage limit.** Each agent has its own threshold, a whole-number percent of a limit from 1 to 100, 95 until you change it. The setting has one field for each provider the table names, beside what its account reads now; a percentage is saved when you leave its field or press Enter. Each time Kiln is about to launch an activity that hasn't started, it reads the accounts' usage and measures each choice against its own agent's threshold. When a limit on the first choice's account reads at or above that agent's threshold, and a fallback's agent is ready, offers its model, has any billing approval it needs and is itself under its own threshold, the activity starts on the fallback instead. Only a usage reading does this: a refused model, a sign-in problem or an error never sends an activity to the fallback. Each launch is decided on its own, so the next one returns to its first choice once that account is back under its threshold.
- **Always**: every activity that hasn't started launches on its row's fallback without reading usage. This is how you keep a run off an account you want to spare, say one close to its weekly limit with days until it resets, while each phase still gets the fallback that fits its tier. An activity whose own choice is already on its fallback's agent has no fallback and runs on its own choice, and its row says so. A fallback that can't be used makes the run wait or stop; it never goes back to the first choice.

It is decided only at launch, never partway through an activity. Kiln always says when an activity runs on its fallback: the row shows a **Fallback** tag, the Accounts card and the session's page say which limit read what, or that the fallback is used for everything, the terminal prints a line, and with **Near a usage limit** the next activity's row warns in advance while it would launch on the fallback. When the fallback couldn't be used, the row says why. **The fallback spends your other agent's account**: it changes which account an activity uses, not how much it may use. If the fallback's agent isn't ready, the start page warns and a run waits at a usage limit as if the fallback were set to Never.

### The Accounts card

The **Accounts** card stands in the right-hand column from before the start to the merged page. It lists each signed-in agent account this PRD's choices name, Grok Build's included with its two usage pools and Antigravity's with its four limits. Each entry is tagged with its place in the run: **In use now**, **First choice**, **Fallback 1** or **Fallback 2**, or **Used later**. Each choice shows who is signed in and on which plan, each limit with its percent used and when it resets, and how it is billed. A limit Kiln couldn't read says **Unknown**, never 0%. With **Near a usage limit** chosen, each limit's meter is marked at its account's threshold and the entry says so, as in "Fall back to Codex at 95%". The last fallback shows the percentage it must stay below.

An account the next work would use that is close to its limit says how many points are left and where new work goes then. **Use another Claude account**, named for the agent, shows the command that signs in to one.

Antigravity has two pairs of limits. Its Gemini models share **5-hour · Gemini** and **Weekly · Gemini**; its Claude and GPT models share **5-hour · Claude and GPT** and **Weekly · Claude and GPT**. Using up one pair leaves the other untouched, and only the pair of the model an activity runs on decides whether it starts on its fallback or waits, so a full Claude and GPT limit never holds back a Gemini phase. A free account or Google AI Plus has only the weekly Gemini limit; the others read **Not reported**. Antigravity has its own threshold beside the other agents', 95% until you change it.

Fallbacks show their usage, billing and thresholds without a click. **Unused accounts** lists the accounts that none of the PRD's choices name, tagged **Not used by this run**. Kiln reads these accounts too, and reading one never holds the start or changes where an activity launches. The card says when the limits were last read, and **Refresh** rereads every account's sign-in, usage and billing, and each agent's model list. Model defaults shows the same card above its table, with every account in full, so you can see each account's usage while you choose where work runs.

### What Kiln may do with your code

Starting a run lets Kiln do the following, and no more:

- **Commit and push to feature branches**, and open the final pull request for your review. This is all it does by default.
- **Merge the final pull request** when you press **Merge with Claude**, named for the agent the Final pull request row names. While the pull request waits and while it merges, the card shows what GitHub itself says: whether it is up to date with its base branch or conflicts with it, how its checks stand, and whether it is merged.
- **Merge it by itself**, only with **Final pull request** set to **Merge automatically** on the Settings tab. Kiln then merges once every phase is done, unless the final audits report a critical finding. It is **Wait for me** until you choose otherwise, and can change until the pull request opens.
- **Merge during the build**, only with **Allow early merges** on. That approves each repository of the run at its base branch for this run; a stop can also ask you to approve one named repository and base branch. Kiln may then merge there early when a PRD criterion needs deployment or verification, and the repository's existing CI/CD controls the deployment. Switched on or off during a run, it holds from the next session Kiln starts, and merges already made stay merged. Remaining work still ends in a review pull request.
- **Push the PRD's documents to its base branch**, only when you press **Continue** for new phases on a finished run.

Choosing **Merge automatically** or **Allow early merges** asks first, naming each repository's base branch and saying that a merge may start a deployment. Required checks and reviews still apply to every merge. Other branches, separate release workflows and destructive actions stay unauthorized.

### Billing in brief

Before every model run, Kiln shows how the next session will be billed, your Claude subscription, ChatGPT account, Grok Build account or Google account with its email and plan, or a detected API key or alternate provider. API billing needs your explicit approval for that PRD before any work starts. While the [usage fallback](#the-usage-fallback) can be used, an activity can be billed to your other agent's account; Claude Code on API billing is used as a fallback only once you approve it. Kiln never changes your provider settings or spending limits, and it is not a spending cap. [Billing](#billing) below has the details for Claude, Codex and Antigravity.

### Driving Kiln from the terminal or a bot

The browser view is the main interface, but every control for existing work is also a command, so a script or a bot on the same machine can report progress and answer stops. Start with `kiln status --json` and `kiln <command> --help`. `kiln feedback`, `kiln continue` past the early review and `kiln start-build` mirror the review controls. `kiln model` changes a phase's model, or the Audits, Preflight or Final pull request choice, in a run underway. Use `kiln model --stage` for a requirements stage. `kiln model-defaults` prints and saves everything the Model defaults page does, for every PRD or, with `--prd`, for one, each agent's threshold included, and `kiln account` reports every account as the Accounts card shows it. `kiln settings --phases-run in-parallel --at-most 3` sets how many phases to build at once, at a requirements run's final review too, before `kiln start-build`. `kiln settings --save-as-defaults` saves a run's settings as your defaults, `--back-to-defaults` goes back to them, and `kiln model-defaults save-as-defaults --prd` saves its models. `kiln resume --all` goes on with every phase a pause stopped. `kiln status` prints the terminal command for each stop, pause, review and waiting pull request, and what GitHub last said of each pull request; while more than one phase is in progress, a command that acts on one phase names it with `--phase <id>`. [Kiln command line and bot control](docs/kiln-command-line-and-bot-control.md) covers command IDs, status tokens, live messages and takeover.

## Writing requirements for Kiln

Kiln reads the PRD, technical design, assumptions and phase documents, then each local Markdown file they link to. It does not follow the links inside a linked file, so what it reads grows with the PRD, not with the repository. A link in the PRD's own documents that Kiln can't follow, because its file isn't in the repository, is outside it, or is a symbolic link, never stops a run. Kiln lists it in the Settings tab's **Branch** section and names it in each phase session's prompt, so the agent can find the document if the phase needs it.

The PRD's own documents, the phase plan, and `Superseded by:` / `Replaces:` pointers written in the PRD's own documents are still required: Kiln stops when one is missing. When a pointer's document is in another repository, name that repository on the same line, directly before or after the path: ``in the `billing-service` repository's `docs/event-history.md` ``, or ``in `docs/event-history.md` in the `billing-service` repository``. Kiln then treats it like any link it can't follow. To keep Kiln from reading a background link at all, give it the exact title `kiln:reference`:

```markdown
[Original handoff](../../../source-material/handoff/index.md "kiln:reference")
```

## Billing

Before every model run, Kiln shows how the next session will be billed and blocks separately charged access until you approve it. When a run can use more than one agent, the Accounts card shows the billing for each, and with the usage fallback on, either account may be billed for an activity. The details differ by agent.

### Claude

Before Start or Resume, Kiln shows billing for the next Claude run. The account's email stands at the top of its entry in the Accounts card, and a confirmed subscription says **Claude subscription.** Billing follows your Claude account settings. If Claude reports that paid overflow is enabled for that same account, Kiln shows a factual notice and links to [Claude usage settings](https://claude.ai/settings/usage); it does not ask for another approval or change your spending limits. Missing overflow details do not mean paid usage is disabled.

An API key, authentication helper, alternate endpoint or provider setting can select access charged separately from a subscription. Kiln shows the detected source and asks you to tick **Allow separate charges for this run** before model work. The choice covers only this run of this PRD, its later phases and restarts included, while its detectable billing context stays the same. Approval and the Accounts card's Refresh never start or resume work. Once given, the approval lasts for the run and can't be cleared. A changed provider, credential source, known payer or detectable credential requires approval again; switching away invalidates the old choice.

If you intended subscription use, change the displayed override at its source, then press Refresh in the Accounts card. For an inherited environment variable, stop Kiln and restart it from the corrected environment. Kiln never deletes credentials, edits provider settings or silently chooses a different route. A sign-in failure still needs `claude auth login`, followed by Refresh in the Accounts card; billing approval cannot bypass readiness or add provider support.

When authentication works but additional billing details cannot be established and no override is detected, the neutral **Claude Code settings** summary lets work continue. Unavailable details are not a subscription guarantee. Running screens retain the billing recorded at launch; different fresh readings apply to the next run. Disconnected screens show last-known information with no approval or launch controls.

These checks run before each model-consuming launch or resume, including recovery, audits and final delivery. They inspect settings without making a model request and preserve local completion checks. They detect observable overrides; they are not a per-request billing firewall or a spending cap. A running CLI may reread settings or rotate credentials, and a helper can rotate its secret without Kiln observing it. Kiln does not interrupt an active session over a later settings change and makes no zero-cost guarantee. Set spending limits with [Anthropic](https://console.anthropic.com/settings/limits), [Claude](https://claude.ai/settings/usage), or the configured provider.

### Codex

Kiln runs Codex on a personal ChatGPT Plus or Pro plan, or on a seat in a ChatGPT Business (formerly Team) workspace. Kiln shows the reported account email and plan, and **ChatGPT plan.** Billing follows your ChatGPT account settings, or your workspace's, which its owner controls. A Business seat that pays only with workspace credits may report no usage limits. Under **Near a usage limit**, Kiln then passes over Codex as a fallback, because it can't read how much is left. Check your [ChatGPT usage and spending settings](https://chatgpt.com/codex/settings/usage). ChatGPT sign-in does not guarantee included-only or zero-extra-cost usage: eligible work may use account or workspace credits under those settings.

When Codex reports attributable workspace credits, Kiln shows each reported bucket separately, as a balance or availability fact. A balance is not a dollar amount or proof that paid usage or auto-reload is enabled, and it does not mean this run is using credits. Missing, stale or unattributable optional credits add no warning or confirmation and do not prevent Start or Resume. Existing usage gauges and Codex's recovery permission, credit and administrative restrictions still apply. Kiln never buys credits, changes spending preferences or redeems usage resets.

Running screens retain the account and credit facts recorded at launch; a different fresh reading is labelled for the next run. Older runs with no saved billing remain unavailable. Disconnected views mark their information last known and disable launch, resume and refresh controls. The launch-time checks and no-spending-cap boundary above apply to Codex too.

Codex requires ChatGPT sign-in and the OpenAI provider before every launch and resume, including after restart. API-key-only or missing authentication requires `codex login`, then Refresh in the Accounts card. A different provider requires changing the provider in Codex settings, then Refresh in the Accounts card; Kiln never rewrites it. Required authentication/configuration errors remain blockers. Claude billing approval never authorizes Codex API-key access.

### Antigravity

A personal Google account, free or on a Google AI plan, is used without asking: its limits come with the plan. Its billing line names the plan and whether AI credits are on. With AI credits on, which is your own setting in Antigravity, a session that uses up a limit goes on spending the plan's prepaid credits; the threshold still decides where each activity starts. Kiln never changes that setting.

A Gemini API key or a Google Cloud project has no plan behind it, and Google bills every request. Kiln shows the warning and asks, as for any separately billed account, and makes no request on it until you allow it for that run. A Google Workspace account, Gemini Enterprise, or an account Kiln can't identify as a personal one can't be used; the entry says why and what works instead. A conversation that started on an account Kiln uses carries on at resume and hand-back, unless Antigravity has since been signed in with an API key or a Cloud project, which asks first again.

Kiln runs the installed `agy` program and never reads its sign-in credentials or changes your Antigravity settings.

Kiln runs Antigravity in its `auto` mode, which reviews risky commands and needs Antigravity's terminal sandbox. Some Linux computers can't run that sandbox: Ubuntu 24.04 blocks it by default, and some containers may. Kiln works there with nothing to change. It starts Antigravity in always-approve mode, with no sandbox and no safety review of Antigravity's own, and the **Always-approve** tag on its account says so. Your own `deny` rules in Antigravity still block what they name; your `ask` rules don't, since the action runs without asking.

To have the sandbox and the review on Ubuntu, let `agy` alone create user namespaces, one of the two fixes Antigravity itself names. Kiln hasn't tested it with Antigravity yet. Save this as `/etc/apparmor.d/agy`, with the full path `readlink -f "$(which agy)"` prints:

```
abi <abi/4.0>,
include <tunables/global>

profile agy /home/you/.local/bin/agy flags=(unconfined) {
  userns,
}
```

Then run `sudo apparmor_parser -r /etc/apparmor.d/agy` and press **Refresh** in the Accounts card. The tag goes away once Antigravity finds its sandbox; if it stays, the profile didn't take effect.

## Troubleshooting

`kiln run` prints every problem it finds before starting. The common ones:

| Message | Fix |
| --- | --- |
| `gh isn't signed in to github.com` | `gh auth login`, then run the same command again |
| `The checkout … has uncommitted changes` | Commit or stash them. Kiln starts from a clean checkout. |
| `The checkout has no origin remote` or origin isn't on GitHub | Kiln pushes branches and opens pull requests on GitHub, so `origin` must point there |
| This PRD already has a running Kiln | Use the browser address it prints, or `kiln status` |
| Port unavailable | Kiln uses ports 4700 to 4799, or the block `KILN_PORT_RANGE` sets. Free the reported port or stop a Kiln you no longer need. |
| `KILN_PORT_RANGE is …` | Set it to a block such as `4800-4899`: two ports from 1024 to 65535, the first no greater than the last, or unset it |
| Written by a newer Kiln | [Update Kiln](#update) |
| Claude, Codex, Grok Build or Antigravity sign-in fails | `claude auth login`, `codex login`, `agent login` or `agy login`, then press Refresh in the Accounts card |

For anything else, `kiln status <PRD-path>` shows the full state of a run, and issues are welcome on [GitHub](https://github.com/EnsoDynamics/kiln/issues).

## Contributing

Issues, feedback and forks are welcome; pull requests generally aren't accepted. [CONTRIBUTING](CONTRIBUTING.md) explains why, and [SECURITY](SECURITY.md) says how to report a vulnerability privately.

## Documentation

- [Kiln v1 PRD](docs/prds/kiln-v1/kiln-v1-prd.md), what v1 delivers and its acceptance criteria. Later changes are in [docs/changes](docs/changes/) and [docs/prds](docs/prds/).
- [Architecture proposal](docs/design/kiln-architecture-proposal.md), with principles, the done check and the stop path.
- [Interface scenarios](docs/design/kiln-interface-scenarios.md) and the [mockups](docs/design/mockups/), the design of record for the screens.
- [Kiln roadmap](docs/kiln-roadmap.md) and the [future feature index](docs/design/kiln-after-v1-ideas.md).

Kiln was built with the Enso Method, so its own requirements, designs and phase plans in `docs/` are a working example of the method.

## Development

Requires Node.js 22.15 or later and Git 2.29 or later.

```sh
npm install
npm run verify
```

`verify` runs the dependency audit, lint, typecheck, unit tests, and the integration tests, which build `dist/` first and run real `git` against temporary repositories. `npm run test:package` packs Kiln, installs the archive globally into a temporary folder and runs that `kiln`.

To try a local build installed the way npm installs it (its `kiln --version` adds ` · dev <commit> · built <when built>`):

```sh
npm ci
npm pack
npm install -g ./ensodynamics-kiln-*.tgz
```

Development CI runs audit, lint, types, unit and contract tests, build and pack on Ubuntu. Release candidates also require full macOS verification with installation of the exact candidate archive, plus Windows build and pack. Run `npm run hooks:install` in the shared checkout for the local version gate, and `npm run release:prepare` before a release merge. Approved releases on `main` publish the checked archive to npm and attach it to a GitHub Release, as described in [Kiln npm release setup and operation](docs/release/kiln-npm-release-steps.md).

`npm run test:live-proof` is the authenticated live control tier. It runs on macOS with Claude Code 2.1.311 or later and a signed-in account, and fails when those are unavailable. Under `npm run`, `claude` resolves to the development dependency pinned at the minimum, so set `KILN_LIVE_PROOF_CLAUDE=<path>` to prove another installed Claude Code. It creates disposable conversations and local Git repositories to check live input, fresh turn context, checkpoint yield and terminal hand-back. The first run on a Claude Code version records its message and hook contract fixtures in `test/fixtures/live-control/`. It spends model usage and runs separately from credential-free CI. The normal offline integration suite checks the packaged hook, real process ownership and every recorded message and hook contract without a fresh model run.

## License

Kiln is [MIT licensed](LICENSE), copyright Enso Dynamics. Bundled browser libraries and fonts keep their own licenses. Their texts are in [Kiln third-party notices](view/public/kiln-third-party-notices.txt), also shipped as `dist/view/kiln-third-party-notices.txt` in the npm package.
