# Changelog

What changed in each Kiln release, newest first. Each release's GitHub Release shows its
section. Each section opens with its highlights, which Kiln's update notice shows under What's
new and [ensomethod.org/kiln/release-notes](https://ensomethod.org/kiln/release-notes/)
shows.

Work merged since the last release goes under Unreleased. Preparing a release renames that
section to the new version.

<!-- Kiln 1.0.1, 1.1.5, 1.2.0, 1.2.1, 1.5.0, 1.6.1 and 1.7.0 were prepared but never published; their changes shipped in 1.0.2, 1.1.6, 1.2.2, 1.5.1 and 1.7.1. -->

## [Unreleased]

### Highlights

- **Summary** beside a phase’s name shows what that phase delivers, and opens its whole document.
- A slow moment on your computer no longer ends a Codex or Grok Build session that was working
  normally.
- Kiln waits for Claude Code’s new model list when you switch accounts.
- **Check again** works on the card for a phase plan that needs fixing.

### Added

- **Summary** beside the name of each phase, in the plan and on the card of the phase in progress.
  It stays closed until you press it, then shows the summary from the phase’s own document, with
  **Read the phase document** to open the whole document beside the page.

### Fixed

- Switching Claude Code accounts between sessions could stop a run at **Needs you** and
  suggest changing model settings while Kiln was still reading the new account’s models.
- When a phase’s session ended on a phase plan Kiln couldn’t read, **Check again** on the
  **Needs you · the whole run** card was refused every time with “Refresh the stopped
  conversation before acting”, even once the plan was fixed. It now checks again, and the run
  goes on once the plan reads.
- A Codex or Grok Build session could be ended in the middle of its work with **Could not establish
  Codex process ownership** when the computer took more than five seconds to list its processes. Kiln
  now keeps the session going and looks again, and the session's output says so if the list can't be
  read for a minute.
- After such a stop, or when an Antigravity session ended at a slow moment, **Resume** could stay
  hidden until you pressed **Check again**. Kiln now reads the process list again as the session
  ends, and if it still can't, keeps trying by itself. Once it knows nothing was left running, it
  offers Resume, or goes on if the work was already finished.

## [1.9.0] - 2026-12-29

### Highlights

- A PRD whose plan spans several repositories lets you choose each one's base branch before the
  build starts, and says everything any of them still needs, all at once.
- Codex works with a ChatGPT Business (formerly Team) login, and Grok Build (formerly Cursor) with an
  individual Pro+ or Ultra plan.
- Antigravity resumes by itself once a usage limit it reached resets, and works on Linux servers that
  can't run its sandbox, such as Ubuntu 24.04.
- Accounts shows usage, billing and fallback thresholds for every agent in the run at a glance.

### Added

- Kiln runs Codex on a ChatGPT Business (formerly Team) workspace seat, including one that pays with
  workspace credits. It used to accept only personal Plus and Pro plans. ChatGPT Enterprise and Edu
  still aren't supported, and the message now says which plans are.
- Kiln runs Grok Build on an individual Pro+ or Ultra plan. It used to accept only Pro. Team accounts
  still aren't supported.
- At the final review or before starting from finished documents, Settings lists every repository
  the phase plan names. Choose the branch each one starts from and its pull request merges into. The
  card beside **Start the build** says in one line where they stand, such as "3 from develop, 1 from
  main", and lists everything any of them still needs, each linked to its row. **Start the build**
  waits until nothing is needed.
- At either start, when Kiln can't find a repository, it gives you a clone command, the folder
  that command creates and **Check again**.
- At the final review, `kiln status` lists the repositories and the commands to settle each need.
  You can choose a base branch or checkout from the terminal.
- When a repository already has a branch with the feature branch's name, its row says where the
  branch is, how many commits it has and when the last one was made, and gives one command that
  renames it to a free name, on origin too, without losing a commit. If that name has been taken
  meanwhile, the command changes nothing. If the branch belongs to another PRD that Kiln has
  started, the row says so.

### Changed

- Accounts shows fallback usage bars immediately. Only unused accounts start collapsed.
- Kiln now calls Cursor CLI **Grok Build** and Antigravity CLI **Antigravity**. Existing settings and commands still work.
- Changing a saved base branch turns off automatic merging for the PRD and ends early merges
  for that repository. You can give permission again in Settings.
- If a repository or base branch named in the question for **Merge automatically** changed after the
  question appeared, agreeing saves nothing, and Kiln asks you to look at the branches again.
- On an existing branch, **Start the build** uses the worktree that already holds it, even outside
  the workspace. If the branch or worktree changed since your last check, Kiln asks before going on.
- **Start the build** makes the branch and worktree of every repository the phase plan names, from
  the base branches you chose, instead of adding each one just before its first phase. If one can't
  be set up, or Kiln stops partway, Kiln says why, and the next press makes only what's missing. A
  branch someone else made under that name meanwhile is left alone.
- A failed **Everything committed** check on a phase names what is uncommitted and tells new files
  from changed ones, with a folder of new files as one item, such as "18 new files in .remotion/,
  not committed". It gave only a count.
- Where a computer can't run Antigravity's terminal sandbox, Kiln starts its sessions in
  always-approve mode, without Antigravity's own safety review, and its account shows an
  **Always-approve** tag that says why. The README says how to turn the sandbox on instead.

### Fixed

- When you start on an existing branch and one of the plan's repositories no longer has it, Kiln
  makes it there from the base branch, even if an earlier PRD used the same name. It used to refuse
  the start.
- After a Start that set up only some of the plan's repositories, you can still tell Kiln where another
  one is. The folder field and **Check again** were greyed out. A folder on this computer that Kiln
  can't read no longer hides what the other repositories need.
- On a narrow screen, a command too long for its line opens when pressed, as it should. It could stay
  cut short if the page's fonts finished loading while its tab was hidden.
- **Model defaults** says each change was saved, with a check mark, as it did before 1.8.0. The
  change was saved, but nothing on the page said so.
- Antigravity sessions no longer end at launch with "Auto mode is not available" on Linux
  computers that block unprivileged user namespaces, as Ubuntu 24.04 does by default.
- Antigravity no longer shows as not ready with "Kiln couldn't read the skills Antigravity
  loads" before a run starts, or after a worktree is removed. Kiln was looking in a worktree that
  wasn't there, so **Refresh** couldn't clear it.
- Work on Antigravity that stops with "Individual quota reached" now waits for the limit and
  resumes by itself, as it does on the other agents. Antigravity can refuse work while its usage
  report still shows a little left, so Kiln took the stop for unfinished work and asked you to
  resume it.

## [1.8.0] - 2026-12-26

### Highlights

- Kiln has a new interface: one page follows a run from its requirements to its merge, with a bar
  for how far the PRD has got and a card for each piece of work.
- A PRD can build its phases in parallel, two or three at once, and Kiln shows how much time that
  saves and how many more tokens it uses before you choose.
- One start page offers every model and setting before anything runs, and any PRD's choices can be
  saved as your defaults.
- When a session ends before the agent has its instructions, Kiln starts it again by itself, and a
  step shows as working only while its session is running.
- When an audit stops and its conversation can't be reopened, one button has Kiln run it again, on
  another agent or model if you like.
- A pull request that waits or merges shows what GitHub itself says of it.

### Added

- A bar across the top of a run's page goes from **Requirements** through **Phases** and **Audits**
  to **Merge** and marks where the run is. The line above it says what Kiln is doing and the next
  stop that will wait for you.
- Every piece of work, from a requirements stage to the merge, has the same card: its agent, model,
  effort and time, its steps, what the agent last said, what it is doing and its last actions, with
  a message to the agent, **Pause** and **Watch the session**. The session's page shows everything
  the agent said and did, in order, and finished work's page has its steps and commits.
- **Save as my defaults** and **Go back to my defaults**, on the Models and Settings tabs, make a
  PRD's choices the ones new PRDs start with, or return it to them.
- Every stop, pause, review and waiting pull request has a terminal command to copy. When the
  conversation can't be reopened, the command starts a new session that knows what is missing.
- **Resume them all** goes on with every phase a pause stopped.
- While a pull request waits and while it merges, its card shows what GitHub itself says: whether it
  is up to date with its base branch or conflicts with it, how its checks stand, and whether it is
  merged, with when Kiln last read it.
- An account close to its limit says how many points are left and where new work goes then, and
  shows the command that signs in to another account.
- `kiln settings --save-as-defaults` and `--back-to-defaults`, `kiln model-defaults
  save-as-defaults --prd` and `kiln resume --all` do the same from a terminal while a run is under
  way. `kiln status` gives each stop's terminal command and what GitHub last said of each pull
  request.
- **How many phases to build at once** on the Settings tab: **One at a time**, as before, **Up to 2
  at once** or **Up to 3 at once**. With more than one, each phase builds in a folder and branch of
  its own, cut from the PRD's feature branch, with every repository the PRD uses. Its session brings
  its own work into the feature branch, and the phase's last step reads **Merge back**. Kiln counts
  the phase done once that work is in the feature branch on origin, then removes the folder and
  branch. One that still holds work is kept, and the plan and the phase's card say where it is.
- With more than one at once, Kiln starts each phase as soon as the phases it depends on are done,
  including phases an audit adds and the parts of a phase that splits itself. A phase that needs
  you, merges early or first merges in earlier work runs by itself. Changing the choice during a
  build applies to phases that haven't started.
- With more than one at once, a phase that needs you or waits for usage holds up only the phases
  that depend on it. One that would start on an account at its usage limit waits for that account
  too. A pending billing approval or a plan that can't be read starts nothing new, while the phases
  already running finish. After a restart, one **Resume Kiln** carries on every phase that was in
  progress.
- With phases side by side, **Pause the run** offers **Pause now**, which pauses every running phase
  after the command it is running, and **Pause after these phases**. A Codex phase, which can't be
  paused part way, finishes and merges back first, and the page says so. Until the pause takes hold
  you can take it back. Pausing one phase from its own card, or taking it over in a terminal, holds
  up only the phases that depend on it.
- Each number of phases at once says how much time it saves and how many more tokens it uses on this
  plan, and a diagram shows which phases would run together.
- With phases side by side, the heading over the cards says how many are in progress and what starts
  next, the plan says what each phase that hasn't started waits for and tags the phases that run
  alone, and a phase merging back says whose work it is bringing in. The home screen and the
  terminal say the same.
- `kiln settings --phases-run in-parallel --at-most 2|3` sets the choice from a terminal, at a
  requirements run's final review too, before `kiln start-build`. While more than one phase is in
  progress, `kiln status` reports each as it reports one phase, with its own controls and status
  token, and a command that acts on one phase names it with `--phase`, by the part it is on when
  the phase split itself. Restart any Kiln still running an earlier version
  before using these options.
- A session that fails to start, or ends before the agent has its instructions, is started again by
  Kiln itself, up to three launches in all, on every agent and for every kind of session. The run's
  page shows an ordinary start meanwhile. The session's details, and `earlier_launches` in
  `kiln status --detail full`, list the launches that didn't get through and what Kiln found. A
  usage limit, a billing hold or an agent that isn't installed or signed in is handled as before.
- When the computer is too busy to say whether a session is still running, its step reads
  **Checking session** on the run's page, the home screen and in `kiln status` instead of a running
  timer, and says why. Kiln checks again every five seconds and starts nothing in its place
  meanwhile. `kiln status --json` lists these under `unconfirmed_sessions`, and `working_sessions`
  counts only the sessions Kiln has confirmed.
- When Kiln can't tell whether an instruction finished, such as a model choice for every PRD that it
  was killed in the middle of saving, a card directly under the bar names it, says where it
  came from and when, and offers **Stop waiting and check the run**. That records the instruction as
  not finished, reads the run again and shows where it stands, starting nothing. `kiln stop-waiting`
  does the same, `kiln status` reports `held_instruction`, and every button or command refused
  meanwhile says which instruction holds it back.
- A stopped delivery audit or test audit whose conversation can't be reopened now has **Have Kiln
  run the audit again** on its card. The button starts a new session of the same audit, which is told what
  the earlier one said, committed and added to the plan, and carries on from there. **Change** picks
  another agent, model or effort for that audit alone, and you can add a note. While the
  conversation can be reopened, its card offers **Resume** as before.
- `kiln run-audit-again` does the same from the command line, with an optional note and
  `--agent`, `--model` and `--effort`.

### Changed

- One start page with **Plan**, **Models** and **Settings** tabs replaces Documents found, the
  requirements plan and the review screens, and the run's page keeps the same three tabs. At a
  review a fourth, **Review**, holds the review and your feedback. Settings that can't change any
  more stay in place and say why.
- A PRD's models are changed on its **Models** tab, for that PRD only. **Model defaults** no longer
  switches between every PRD and one PRD.
- **Auto merge when done** is now **Final pull request**, with **Wait for me** or **Merge
  automatically**, and **Wait for me at the early review** is **Early stakeholder review**. Letting
  Kiln merge asks first, naming the branches it would merge into.
- The pages no longer list what starting lets Kiln do. The README keeps the list.
- A run whose pull request waits for you reads **Needs you** until it is merged.
- **Mark phase N done anyway** stands beside **Check again** once a check still finds something
  missing or can't finish, says exactly what is passed over, and asks for no reason.
- **Pause** acts as soon as you pick one of its two choices, without a further question.
- `kiln run` prints its version first, as `kiln --version` gives it. While it checks where a run
  stands, the line it shows says what it is checking and, after five seconds, counts them, so a slow
  start no longer looks like a hang.
- The home screen no longer slows to a crawl near the end of reading a folder of repositories. It
  asks Git about all of a repository's branches at once and reads documents that several branches
  share once, rather than reading every branch one by one.
- Starting from source material no longer stops at "That branch already exists" when the branch
  name is left over from work already merged: Kiln proposes the next free name (`-2`, `-3`) and says
  why. A name held by a branch with unmerged work now says where that branch is, how many commits
  it has that the base lacks and its last commit, with one button for the next free name.
- Above the title, a run's page says which shared branch its source material is on before Start,
  and names the feature branch once it has started.
- With more than one phase at once and fallbacks used near a usage limit, an account's threshold comes down
  5 points for each other phase of the PRD on it, so phases hand over to the fallback earlier.
- When all three launches of a session end before the agent has its instructions, the stop says what
  Kiln found and that it tried again by itself, whichever step it is. A preflight still doesn't stop
  the run: it ends as No report, and its row says the same.
- On an Amazon EC2, Azure or Google Compute Engine server with no desktop installed, Kiln no longer
  shows **Keep this computer awake** or prints "Can’t keep this computer awake", because those
  servers don't go to sleep when idle. Older EC2 types such as T2, and every other computer, are
  unchanged.

### Fixed

- Reading an Antigravity CLI account's plan now works on Linux and other setups where `agy` keeps
  its sign-in token in a file instead of a system keyring, so the account no longer stays at
  **Plan unknown**.
- A long message you sent, such as a review reply pasted as feedback, no longer stretches the page. It
  scrolls in its own box, with all of its text there, and what your feedback changed still shows in
  full.
- A build whose repository holds a symbolic link, such as a `CLAUDE.md` that points at `AGENTS.md`,
  no longer stops before its audits with "Path escapes assigned repository or is not a regular
  file". Kiln records the link itself and never follows it. A run already stopped there carries on
  with **Check again** once it is on this version.
- **Update Kiln** waits until the page can tell you which builds will keep running.
- The terminal and `kiln status` name a requirements stage by its number, such as "stage 2", and no
  longer by the key Kiln saves it under.
- A pause set for the end of a phase takes hold there even when the next step can't start: a phase
  whose repository Kiln can't add, a plan or GitHub it can't read, an audit it can't get ready, or
  an item for you before the final pull request.
- Claude Code's own notice that a usage limit is reached, or that its API failed, no longer takes the
  place of what Claude last said.
- A pause that is set takes hold even when a pull request that is already open would complete the
  run.
- A run that finishes a second time waits for its new pull request, decides again whether to merge it
  by itself, and shows that merge rather than the earlier one's.
- Feedback sent while Kiln refreshes a review, from the page or with `kiln feedback`, keeps your
  choice of what comes next, and so does a pause between the final review and the build.
- A start on an existing branch lists every problem with that branch at once, and is no longer held
  by a repository that only your checkout's plan names.
- **Check again** finds a Codex CLI or Antigravity CLI you installed after opening Kiln.
- At a review, a feature branch that has newer commits on origin is named as what holds the start,
  with the command that brings them in, instead of the button being refused.
- When Kiln closes while a finished run goes on, the terminal says what was under way, such as
  preparing the new phases, and no longer that the run is complete. `kiln status` no longer says
  "Not started" while Kiln sets a run up.
- After a Start that failed, the page reads the phase plan again rather than keeping the one that
  Start read.
- A requirements stage marked done with a check waived stays in the plan and says so, and a phase
  skipped by a waiver counts as done.
- **Pause now** stops a background command that Antigravity CLI reported just before its
  turn ended, even if the next process scan hadn't run yet.
- Kiln stays responsive during handback by saving progress once when it replays a Claude Code
  session's recorded events.
- A run whose branch Kiln cut before the PRD was written and split into phases no longer stops
  with "No phase documents at …" on the home screen and in the terminal. Kiln now treats every
  phase on such a branch as closed during the run.
- A launch that failed no longer leaves the button or command that started it waiting for a result,
  which held back every later instruction. When Claude Code ends without saying whether it had its
  instructions, Kiln says so, doesn't send them again by itself, and **Check again** settles it from
  the saved conversation.
- When Codex refuses to start a session you asked for, such as while it is signed out, the run takes
  your next instruction again without restarting Kiln. A command whose session a check held back now
  says what the check found.
- Kiln no longer crashes when the computer has too many files open for a check it makes before a
  session starts. It makes the check again.
- A step no longer shows as working, with its timer running, after its session has ended. Kiln now
  checks every five seconds that each session is still running, so an open page changes by itself
  within a few seconds. Nor does a step that is waiting for a billing approval, a pause, an exit or
  **Resume Kiln** before it can start.
- A home screen page whose Kiln has stopped answering says so within 15 seconds, instead of showing
  its runs as working with their times going up. A page that has lost its Kiln no longer names a
  step, a pause or an exit as still under way.
- When Kiln can't save an instruction you give it, such as on a full disk, the run's page and
  `kiln status` now say that Kiln has to be started again, once the step it is on ends. The page used
  to go on showing that step as working.
- A Kiln started again after a crash no longer shows a session that is gone as working, or refuses
  every button and command because of it. It records the session as ended and goes on from there,
  including starting a session again that ended before the agent had its instructions.
- A Kiln started again reads from the run's record whether an instruction it was killed in the middle
  of took effect: a pause, **Continue**, **Start the build**, **Merge**, feedback, an exit, or a change
  of settings or model. One that didn't no longer holds up the run or is reported as done.
- **Exit Kiln** and `kiln exit` are no longer refused, or left waiting, because Kiln can't tell
  whether another instruction finished. The run's exit page still names the step it would interrupt.
- When Kiln can't resume a session because its conversation has gone, the stop describes the session's
  latest run instead of an older one, and no longer says Kiln was interrupted when the
  session had ended at a usage limit.
- **Pause now** on an Antigravity CLI session no longer leaves a command running that it says was stopped,
  when the session ended just after starting it.
- A Codex conversation whose saved file is gone no longer offers **Resume** again and again. The page
  now says Codex no longer has it and offers what works without it.
- Work started from a brief or an intake record goes by its PRD's title once the PRD is written.
  Until then its name leaves out a "Brief", "Business Intent" or "Requirements Intake" label
  before or after it, set off by a colon or dash. Runs already started change too.
- `kiln delivery status` answers on a long run instead of timing out, so a phase can still record
  its delivery assessment. If reading every session's commands takes more than 90 seconds, it reads
  the current phase's first and says the list is incomplete.
- A change made on a run's page is no longer refused with "The observed execution or control state
  changed" because Kiln's answer to an earlier change reached the page late.
- **Model defaults** no longer saves a threshold you were still typing when you reload or close the
  page, when Kiln exits, or when the page loses its connection to Kiln.
- On Linux, a Ctrl+C in the home screen's terminal that only asks before interrupting work no longer
  makes a repository's lines disappear from the list. It could end a Git command that Kiln was just
  starting.
- A PRD whose `Replaces:` or `Superseded by:` line names a document in another repository starts
  instead of stopping with "Linked document is missing". Write it as
  ``in the `billing` repository's `docs/refunds.md` ``; Kiln lists the document on the Settings
  tab and tells the agent. A path missing from the PRD's own repository still stops Kiln, and the
  message now names the document that points at it and says how to name another repository.
- A Codex session's file changes and tool calls no longer show twice, once as raw JSON.
- `kiln status` says of each pull request whether it is merged or was closed without merging. After
  a restart it also gives the terminal command of work that was waiting for usage.
- On the Folder missing page, models can be changed again before you start.
- When a Cursor CLI or Antigravity CLI session ends in an error, its stop gives the reason as Kiln's
  and keeps what the agent really said last.
- A stop keeps its usage limit, its reset time and the command for another account when Kiln
  couldn't read the repository or GitHub after the session ended.
- **Check again** tests what stopped Kiln in more cases: a repository or folder it can't get ready, a
  missing Enso Method skill, and a launch Codex refused. If the problem is still there, you can go
  on without fixing it.
- Feedback sent from a session's card or page during a review also asks what comes next, and a choice
  to start the build no longer stands once your feedback sends the PRD back to an earlier stage.
- The terminal's last line says a finished run needs you while its pull request waits or was closed,
  and names every phase that was in progress, not only one.
- **Check again** at the start drops early merges agreed for a repository the plan no longer names,
  so they no longer block the start.
- When Kiln can't read your account, the run says it keeps trying and carries on by itself, not that
  billing needs a decision.
- After an audit adds phases, the plan shows the delivery audit that checks them.
- Claude Code or Codex picked before Kiln has read its models starts on the model Kiln recommends once
  they are read, where it used to stay empty.
- A model chosen for the **Next stage** before the start is kept when the plan arrives.
- After a pause, and while an agent hasn't answered yet, the plan and the Accounts card go by the work
  that really comes next, a preflight included, when they say what it starts on.
- **Model defaults** offers the models of an agent whose list is read after the page opened, and a
  fallback you remove while it is still being saved stays removed.
- `kiln model-defaults use-defaults --prd` keeps what finished work ran with. Kiln does that itself
  while it is running for the PRD, and the command says when it has to be.
- A finished run that is working again lets you change the models of what is still to run, and the
  Accounts card shows the account the next work uses.
- A question from the session that prepares a phase's prerequisites is shown on its card.
- When Kiln itself found the problem, the stop's terminal command always starts a session that is told
  of it, where some reopened a conversation that knew nothing of it.
- A phase plan that can't be read stands above the cards whenever Kiln meets it, a repository Kiln
  can't add stands on its own phase's card, and a finished phase that stops again beside others has a
  card.
- After a restart, the card says which work can't carry its conversation on and what still holds each.
  A preflight goes on ahead of a phase that waits for usage.
- **Carry on without fixing it** and **Mark … done anyway** come at stops where they never did, or
  came once, such as an agent that can't start and an audit that can't be made ready. The question
  names what really starts next.
- Long PRD, model, tool, folder and repository names no longer push a page wider than a phone, and a
  long command or message that is cut can be opened to the whole of it.
- On a build whose plan names repositories that aren't set up yet, as when the run began at a
  requirements stage or the plan gained a repository after Start, the preflight reported adding
  them as an item to settle, and **Check Preflight again** reported it again. The preflight is now
  told which repositories Kiln sets up before which phase, and which phase will stop on one Kiln
  can't find.

## [1.7.1] - 2026-12-21

### Highlights

- Kiln can run a build on Antigravity CLI, Google's coding agent, beside Claude Code, Codex and
  Cursor CLI, and on macOS you can message, pause and take over its sessions.
- When a newer Kiln is out, every screen says so under its top bar with what's new, and
  **Update Kiln** installs it and starts the home screen again on it, without stopping a run.
- **Auto merge when done** has Kiln merge the pull request itself once every phase is done,
  unless the final audits report a critical finding, and agent merges now push first and run
  local tests beside CI.
- At the final review, choose when sending feedback whether Kiln shows the review again or starts
  the build once it is worked in, and change your mind while the feedback session runs.
- On Home, type to search the whole list. The lines you changed most recently sit near the top
  with their next step and the line's main button.
- Ctrl+C in the home screen's terminal on macOS and Linux asks before interrupting work or a
  run whose state Kiln can't read. A second press within 10 seconds confirms the same set of
  runs. The terminal tab and `kiln status` say where each home screen runs.
- Allow early merges can be switched on or off in a run's settings at any point, and the
  requirements' Start the build offers it beside the button.
- A busy computer no longer makes Kiln freeze or refuse a valid Claude subscription; Kiln retries
  a failed account check and carries on by itself once it passes.

### Added

- **Update Kiln**, on the home screen and on a run's page, when Kiln was installed with
  `npm install -g`: it installs the newer release with npm and the home screen starts again on
  it in the same terminal, while every build already going finishes on the version it started
  with. A Kiln that can't start the home screen again yet says why and what to do; a failed
  install shows npm's own error and the command to run by hand.
- **Auto merge when done**, off by default, beside Start the build, on Documents found and in a
  run's settings: with it on, Kiln starts the merge session itself when the build finishes, on
  the merge model, instead of waiting for you to press **Merge with Claude Code** (or Codex).
  Switching it on in the settings first names the base branch and that its CI/CD may deploy once
  the merge lands. A critical finding in For you holds the merge, and the finished page says why
  it didn't merge. It can be changed until the pull request opens.
- At the final review, sending feedback offers a **Once it's worked in** choice: **Show me this
  review again** (default) or **Start the build**, with the Send button naming the choice
  (**Send feedback** or **Send feedback and start the build**). While the feedback session runs,
  its card says what comes next and offers one button to switch (**Stop at the final review
  instead** or **Start the build instead**) before it finishes. If the build cannot start, Kiln
  stops at the final review and says why. `kiln feedback` accepts `--start-build` (and
  `--refinement-confirmed`) at the final review.
- **Allow early merges** in a run's settings can be switched at any point in the run. Switching
  it on first names each repository's base branch it covers and that their CI/CD may deploy as
  soon as a merge lands; switching it off asks nothing. Either change holds from the next
  session, and merges already made stay merged. The requirements' final review offers the same
  choice beside Start the build, as Documents found does.
- A search field on the home screen narrows the whole list as you type, Finished and Set aside
  included, by title, branch or documents folder. It also matches repository names in a folder
  of repositories when none is selected. Selecting a repository searches only its lines.
- **Recently changed**, under Needs you, shows up to three lines you changed last under Idle,
  Ready to start and Not ready yet, each with its next step and its main button when the line
  offers one.
- One progress line at the top of the home screen says how far Kiln has got reading the
  repositories, checking next steps and reading the requirements plan, and stays in view until
  it has finished.
- The home screen names its terminal tab, as in `Kiln · acme · 2 working`, and its page's header
  says which folder it runs from and since when.
- `kiln status` with no PRD named lists every home screen you have running, with the runs a
  Ctrl+C there would interrupt, under `home_screens` in `--json`. It lists the facts older home
  screens can provide and reports unreadable replies alongside the other screens.
- Antigravity CLI is a fourth agent. Pick one of its models, with an effort, for any kind of
  work in Model defaults or for one activity, and Kiln runs that work on it unattended: the
  requirements stages, the preflight, phases, both audits and their fixes, the pull request,
  the merge and the plan's push. The Accounts card shows its account and its four usage
  limits, named for their window and the models they cover. It needs Antigravity CLI 1.5.32 or
  later, signed in; the README covers the setup.
- Kiln never switches an Antigravity session to another model. If Antigravity refuses the
  model or effort you picked, the work stops and says so, or moves to your next fallback.
- When an Antigravity session uses up a limit, Kiln waits and resumes the same conversation,
  naming the limit as the Accounts card does, such as Weekly · Gemini. A limit on the Claude
  and GPT models never holds up work on a Gemini model, and the other way round.
- Kiln asks before work that Antigravity would bill separately, through an API key or a Google
  Cloud project, and never uses such an account as a fallback you haven't allowed.
- Nobody is there to approve an action in an unattended session, so Kiln refuses a request for
  approval and tells the agent to carry on with the rest. Needs you lists what was refused in
  a stopped session.
- On macOS you can message a running Antigravity session, pause it now, open the same
  conversation in your own terminal and hand it back, as with Claude Code. A second message
  waits in Kiln until Antigravity has received the first. Pause now lets the command the agent
  is waiting on finish, stops one it left running in the background, and the paused page names
  what it stopped. Kiln won't resume a conversation that is still open in a terminal: exit
  Antigravity CLI, then press Resume.

### Changed

- A newer Kiln is now announced in a strip under the top bar of every screen, with each
  release's highlights under **What's new**, in place of the small `available` pill, which now
  appears only after **Later**. `kiln` and `kiln run` print the newer version and the npm command
  in the terminal when they start, and Kiln checks again every six hours while it stays open.
- Merge with Claude Code, Codex or Cursor pushes the base branch merge straight away and runs
  the local tests while the pull request's checks run, instead of one after the other. It waits
  for the required checks for as long as they run, and stops only when one fails, when none has
  started 15 minutes after its push, or after 3 hours. It used to stop after 30 minutes.
- The requirements reviews' **Resume** button is now **Recheck the documents**, which is what it
  does after your own session; the command beside it is what reopens the conversation.
- At the final review, **Nothing to change**'s button now reads **Check the plan and start the
  build** and takes you to the phase plan and **Start the build**.
- The Models card's link is now a **Change models** button, and in a run's settings the line
  that a started phase keeps its model sits under it.
- A run's settings say less: where Kiln works is one group tagged Fixed for this PRD, and what
  Kiln does in each repository is a collapsed list of what it does and never does.
- Ctrl+C in the home screen's terminal on macOS and Linux asks first when a run it started is
  working or its state can't be read. The first press lists those runs and stops nothing. A
  second within 10 seconds stops them if it would interrupt the same runs. Ctrl+C stops at once
  when no run would be interrupted, and closing the terminal still stops at once.
- Every unfinished line on the home screen shows its branch, documents folder and last change
  without **More**, a change in the last day stands out, and **More** shows only where the
  summary is cut.
- A Finished line is one row showing the shared branch where its build or full cancellation landed,
  with the date and a link to the pull request, merge or commit when available. Source material
  has no track and `kiln home list` gives its `track` as `null`.
- The paragraph under the home screen's heading is gone, and repositories with nothing in them
  are counted in one line, with **Show** to name them.

### Fixed

- Relative times of a day or more — such as **Last changed** and **Recently changed** on the home
  screen — now show days, weeks, months or years instead of total hours.
- `kiln model-defaults` on a computer where Kiln had saved nothing yet lists Claude Code's models
  again, instead of saying it couldn't read the Claude Code account.
- In a folder whose repositories hold well over a thousand branches, Finished lines no longer stay
  on "Checking where it reached…" while Home rereads the repositories without end.
- A Finished line keeps the date and link of the merge that delivered or cancelled the work when its
  folder or a phase document is moved later, or an older branch is merged after a cancellation.
- A line's branch, **On origin only**, **Not committed** and **Not merged** marks and last change
  now describe the copy of the documents Home read. Source material's last change updates each time
  you save a file you haven't committed.
- In a folder of many repositories, the home screen's page appears as soon as Kiln prints its
  address, instead of staying blank while Kiln starts reading every repository.
- A line whose run is busy no longer flips between its state and "Kiln can't read its state" each
  time that run is slow to answer. Home keeps showing the run's last answer, and shows "Kiln can't
  read its state" once it has had no readable answer from that run for 30 seconds.
- Home no longer shows a line such as "Read on Claude Code · Fable 5.2 · high." under the search
  field. It names what read the requirements plan only when that read used a fallback or a stand-in,
  or failed.
- When Kiln can't check a Claude Code account, it now says so, with **Check again** beside
  **Start the build**, instead of saying it couldn't establish a personal Claude subscription.
  It also tries the check once more first.
- A failed account check no longer hides the command that resumes a conversation in your own
  terminal. A separately billed API or cloud route still does, until you accept it.
- The Claude Code account check no longer times out when Kiln was briefly busy as the check
  finished.
- Kiln no longer freezes for up to five seconds while other Kiln runs read their model settings,
  and uses much less CPU while a live session runs.
- A run stopped only because Kiln couldn't check the Claude Code account now checks again by
  itself and carries on, instead of waiting for you. The page says so in plain words, with what to
  try if the check keeps failing.
- The Accounts card shows usage percentages and workspace credits as whole numbers, not with a
  long run of decimal places.
- Pause now on Antigravity CLI no longer names the command that triggered the cancel among the
  stopped background commands, and resuming right after closing a terminal session re-checks
  ownership fresh instead of reusing an in-flight poll.

## [1.6.0] - 2026-12-13

### Highlights

- Kiln now runs the requirements stages too: start from a brief or an intake record, and Kiln
  drafts and refines the PRD and the technical design, then waits for you to choose **Start the
  build**.
- Home shows every piece of work across your repositories, grouped by who acts next, with each
  line's next step and how far it has come.
- Cursor CLI runs builds alongside Claude Code and Codex, and each model choice can fall back to
  up to two others on different agents.
- Work you did by hand counts: phases built, audits run and PRDs carried on outside Kiln are
  picked up, so Kiln builds only what is left.
- A PRD's settings can turn off deliverable review, test hardening or the refactor pass for its
  phases.

### Added

- Kiln picks up a finished PRD where you carried on by hand. When a branch that hasn't merged adds
  or changes the PRD's phases, the finished page offers to continue on that branch as it stands,
  with nothing merged into the base branch first. It lists the phases closed there, builds only
  what is left, runs the audits still owed and opens the branch's pull request. **Start from**
  selects the branch Home reads and lets you choose another, or a new branch from the base.
  `kiln status` reports the same, and `kiln continue-with-phases` takes `--branch` or
  `--new-branch`.
- A delivery audit or test audit you ran by hand counts when you press Start or Continue, while it
  still covers the work, so Kiln goes on to the next step instead of running it again. Its row says
  **Run by hand** with the commit that recorded it, and so do the finished page, the pull request's
  description and `kiln status`.
- Home lines under Idle, Ready to start and Not ready yet have a **Why is this here?** button.
  It opens a panel under the line that says why Kiln put it in that group, lists the facts
  Kiln read for it, such as its branch, which phases have a Closed line and whether the branch
  is merged, and says what would show it elsewhere. If you think the work is already done or
  further along, the panel copies a prompt for a new Claude Code, Codex or Cursor session: the
  agent checks the documents, the git history and every branch, says where the work really
  stands, and proposes what to change in the repository, changing nothing until you agree.

- The final review links the technical design overview beside the stakeholder review, each
  opening in a new tab: one page for what will be built, one for how. Feedback on either page
  goes in the same box, and Kiln refreshes the overview as well as the review whenever the
  technical design changes, before it shows you the final review.
- Home shows where every piece of work stands. Each unfinished line leads with its next step,
  and under it a track runs from Source material to Merge, with PRD, Technical design, Review &
  plan, Build and Audits between, each cut into its steps. A done step is filled and the next
  one outlined, in green while Kiln works on it. Point at any piece, or move to it with the
  keyboard, to see its step, the skill it runs and whether it is done, next, to come or skipped.
  While a phase is next, Build says how many are built, as in "Build · 4 of 7 phases". Under
  each line's title its Summary is cut to one line, with More to read the rest and see the
  line's branch, documents folder and last change. Lines are grouped by who acts next: Needs
  you, drawn as panels that stand out, Working now, Idle, Ready to start and Not ready yet. Finished work and work you set aside fold away. A PRD built in one session,
  without phases, counts as finished once its PRD carries a `**Closed:**` line and is merged. Lines under Needs
  you can be set aside too; set aside is remembered on this
  machine and can be put back.
- Home lists a folder under `source-material/` that Kiln can't start from, because nothing in
  it is named as a brief or intake record, under Not ready yet instead of skipping it. Its line
  says in amber what's wrong, and **See what to fix** opens a panel under it with the folder's
  files, a command to open Claude Code or Codex there and a complete prompt that has your own
  session finish bringing the folder in. Feedback folders stay off the home screen, and
  **Bring in something new** now says so.
- Kiln fetches each repository's origin whenever Home is shown, and the top line says what it
  read. It never pulls or changes anything local, and an origin it can't reach doesn't hold the
  list back.
- **Exit Kiln** is on every page. It lists the runs it would interrupt and offers **Exit after
  the current step** or **Exit now**. A run started with `kiln run` exits the same way.
- Set aside, Put back, Fetch and the exit choices have terminal commands, and a command lists
  Home's lines with what each allows now.
- Kiln runs the requirements stages, not just the build. Running `kiln` opens Home, where you
  start from a committed brief, an intake record or a planned PRD, or pick up a PRD started by
  hand. Kiln reads the stages from the installed Enso Method and runs each in a fresh session:
  the PRD draft and its refinement, an early review before technical design, the design and
  its refinement, and a final review where you ask for changes or choose **Start the build**.
  You can send feedback while a stage works, and choose the model for each stage, saved for
  that PRD or for every PRD. Requirements and build commits stay on one feature branch.
- Cursor CLI runs builds alongside Claude Code and Codex, for every activity or for chosen
  ones. Pick a Cursor model by name or ID, with the effort and speed settings Cursor CLI offers;
  each result names the model's context window, such as `Claude Opus 5.5 · reasoning_effort=high,
  fast=false · 300K context`. Kiln launches exactly that model, never Auto. Messages, Pause
  now, terminal takeover and hand-back work with Cursor as they do with Claude Code.
- Each model row takes up to two ordered fallbacks on different agents. Kiln moves to the
  next one only when the earlier choice refuses before any work starts, and says which
  fallback ran and why, on every activity's row, from the first requirements stage to the merge,
  and after a restart too. The finished page says what a merge, or a push of the plan, would run
  on before you press it. An existing single fallback becomes Fallback 1.
- When a test audit plans its test fixes as batches, the phase plan shows a row for each batch
  as soon as the audit ends, so you can see how many fixing sessions are coming. The audit's
  row says how many test gaps it found and how many batches it planned, each batch row names
  its batch and its number of gaps.
- A PRD's settings have a section, **Each implementation phase runs**, where you can turn off
  deliverable review, test hardening or the refactor pass for the PRD's phases. Every step is on
  until you turn it off. A requirements run shows it, with the audit loop limits, before Start
  and at the final review, so both can be set before the build begins. A phase is asked to skip
  what is off when it starts; a change made during a phase applies from the next phase.
  Skipped steps show on the phase's card, on the plan and in the pull request. `kiln settings` changes them with `--deliverable-review`,
  `--test-hardening` and `--refactor-pass`. Skipping needs the Enso Method from 5 December 2026
  or later in each agent.
- Every unfinished line on Home leads with its next step: the skill the next session would run and, beside it, the step in plain words, such as
  `autonomous-prd-refinement` "Refine the PRD". For work done by hand, Kiln reads the step from the
  files and commits the installed method says each stage leaves. A build names its next phase and
  its place in the plan, or the audit left; a line waiting for you says what to do, such as the
  merge. A working line says **Running now** or **Waiting for usage**, the step it is on and the
  skill that follows. Where Kiln can't settle the step, the line says **Next step unknown**, the
  last thing it could establish and why. A slow check shows **Checking next step…** on its own line
  while the rest of Home stays usable, and settles without a reload. Home opens before every
  repository is read: in a folder of repositories, each one's lines show as soon as that
  repository is read, on the first visit and each time the list refreshes, and the page names the
  repositories still being read.

### Changed

- Running `kiln` where an older Kiln's home screen is already open now replaces it with the
  newer one, at the same address, instead of opening the old one. Every run keeps going,
  including the runs the older home screen started; an open page moves to the new one by itself.
  A home screen waiting to exit after the current step is left alone. When `kiln` opens a home
  screen that is already running, it now says which Kiln that is, when it started, and which
  terminal, tmux session and process it runs in. Home screens from before this version, and
  home screens on Windows, can't be replaced this way: exit them once nothing they started is
  working.
- Bringing source material in takes less typing. On Home, the panel's first step now gives a
  command to copy that changes to the repository and starts Claude Code there, when Kiln was run
  in one repository. The prompt in its second step names the Enso Method's `requirements-intake`
  skill and ends with a line for you to finish, saying what you have and where it is.

- One **Accounts** card on a run's pages replaces the separate account and billing cards. It
  lists every signed-in Claude Code, Codex and Cursor CLI account, tagged with its place in the
  run (In use now, First choice, Fallback, Used later or Not used by this run), with its plan,
  each limit's percent used and reset, and one billing line. **Details** holds the rest, and
  **Refresh** rereads everything. Cursor CLI's two usage pools show as limits, and
  `kiln account` reports every account the same way.
- Each agent has its own fallback threshold instead of one shared percentage, so a small plan
  can hand over earlier than a large one. Model defaults shows and sets them, as do its
  terminal commands.
- Model defaults is the one place to choose how models are picked: a run's pages show a summary
  with a link to it. One switch chooses whether it shows and saves the settings for every PRD or
  for this PRD only, changes save as you make them, the accounts show above the table, and each
  model picker shows each agent's usage. "Recommended model for each phase" is now "Model for
  each kind of work"; scripts using the old option keep working.
- A phase's fourth progress step is now **Test & commit**, since it is mostly the full test
  suite the session runs before it closes the phase. It starts at the first commit after test
  hardening, so commits of work in progress no longer mark Deliverable review and Test
  hardening done while they are still running. When one tool call has been running for a
  minute or more in a Claude Code session, the current phase's card says what it is and for how long, such as
  "Running for 40 min: Bash npm test", so a long test run no longer looks stuck.
- Start is no longer refused for uncommitted files outside the PRD's folder, such as another
  PRD's documents part-way through an edit; Kiln doesn't mention them. Uncommitted changes in the
  PRD's own folder still stop Start, with a line naming the folder and its files, and the passed
  check on Documents found now reads "This PRD's documents are committed".
- Opening a run from Home shows it in Home's tab, and each run page has **All work** to go
  back, with a header counting what needs you and what is working. `kiln run` keeps its own tab.
- When Kiln's own step fails, such as a refused push, the Needs you page is headed by that step
  and shows the reason before the session's last message.
- The "Spending for this execution" card is gone. The warning about separate charges is in the
  account card that would pay, Cursor CLI has an account card, and each activity's choices are
  on its own row.
- The preflight and the pull request session no longer share one model. Model defaults has a
  **Preflight** row, on Opus at medium effort, and a **Pull request** row, on Opus at high
  effort, which also runs the merge and push sessions after delivery, since those can mean
  resolving merge conflicts. Settings you saved for the old shared row carry over to both.
  `kiln model` takes `--preflight` or `--pull-request` in place of `--preflight-pr`, and
  `kiln model-defaults set --row` takes `preflight` or `pull-request` in place of `preflight-pr`.
- A stopped phase shows its failed completion checks above the agent’s last message.
  Codex conversation details expand on demand, with requests that need attention and
  warnings still visible when collapsed.
- Notices at the top of the page are shorter and sit in line with the rest of the page. When
  added phases are accepted into the plan, the notice is one line you can dismiss, and it goes
  away by itself once every phase is built. A plan problem that needs you still stays until it
  is fixed.

- A loop is named with its maximum, "loop 1 · max 4", wherever "loop 1 of 4" appeared: the
  phase plan, the status line, `kiln status`, the finished page and each pull request's
  description. The **Audit loops** help now says a run makes only the loops it needs.
- `kiln status` lists the batches of test fixes not yet started, with the new `planned` state.
- Start no longer stops with "What Start would do has changed" when something moved after the
  page loaded. Kiln starts from what it finds, and **Settings for this PRD** says which commit it
  started from and what changed, such as new commits on the base branch.
- Start pauses only when you start from a branch that already exists and that branch got new
  commits, or its worktree changed, after the page loaded. The page says nothing has started
  and what changed, with a **Start anyway** button.
- When Start can't go ahead, a **Can't start** message beside the button says what is wrong and
  what to do, naming the setting or the failed check.
- Pressing Start while Kiln is still checking the base branch now waits for the check.
- Each audit loop limit accepts 0, which skips that audit for the PRD. Its row stays on the plan
  saying it is skipped. Restart any Kiln still running an earlier version: it refuses a run this
  version has opened.

- Cursor sessions need Cursor CLI 2.x: on an earlier CLI, Kiln asks you to install a 2.x
  release before it starts or resumes one. Composer 2.5 at standard speed is the Cursor model
  Kiln runs, now that the Opus 4.8 Thinking presets are gone from Cursor's catalog. Kiln no
  longer keeps a private Cursor profile: it uses your Cursor CLI settings as they are and
  marks each worktree it runs in as trusted. Cursor sessions run with Cursor CLI's sandbox off,
  as Claude Code sessions do, so they can use your GitHub credentials to push. They also run
  in Cursor's always-approve mode, because Cursor's auto-review stops for a person on ordinary
  commands such as a commit written with `$(…)`; Kiln's own checks still apply to each action.
  An Always-approve tag beside Cursor CLI in the Accounts card and Model defaults explains this.
  Your Claude Code and Cursor hook files are not loaded in Kiln's Cursor sessions. Kiln finds
  Enso Method skills in the folders Cursor CLI 2.x reads, including `~/.grok/skills`, and no
  longer counts `~/.codex/skills` for Cursor.

### Fixed

- Reading the requirements plan, in a run and on Home, now follows your model, fallback and billing
  settings the way every other session does. When an agent refuses the read before starting it,
  Kiln moves to your next fallback, and it passes over a fallback that doesn't have the Enso
  Method installed. A read that is waiting or couldn't start is tried again when you change the
  Requirements stages choice or sign in to another account. Both screens say which model read the
  plan, why it was that one, and the agent's own reason when a read fails, also after a restart.
- When Kiln can't read your Claude Code, Codex or Cursor account for a moment, a stopped or paused
  conversation still offers the command that reopens it in your own terminal, on the stopped and
  paused pages and from `kiln handoff`, as Kiln's own Resume already did. A sign-out still withholds it,
  and a separately billed route still needs its acceptance first.
- After a squash or rebase merge, Home shows a phase added later as still to build instead of
  Ready to merge, and a finished PRD stays under Finished.
- Phases closed by hand before Start no longer keep Continue unavailable when phases are added
  after a run started on an existing branch was merged by squash or rebase.
- A phase document with a `**Cancelled:**` line before its first section is out of the plan.
  Kiln never starts it, leaves it out of a run's phase count and of added work after delivery,
  and Home counts it apart: a plan whose other phases are built reads as built, and its Finished
  line says, for example, "11 phases built, 1 cancelled", or "0 phases built, 2 cancelled" when
  every phase was cancelled. A phase cancelled after it stopped, waited for usage or was
  interrupted is never started again, resumed or prepared: Start again, Resume and Resume now
  move the run on to the next phase, and Documents found's count of phase docs leaves cancelled
  ones out.
- A Finished line on Home now says where its build reached the shared branch and when, and
  links the pull request that brought it there. Work merged on the machine shows the merge, and
  work committed straight to the shared branch shows its commit with "No pull request recorded".
  The date is the build's own, not that of a later merge carrying it forward or of a later edit.
  A plan cancelled in full shows where its cancellation landed. A Finished line has no track and
  names its repository only on a Home over a folder of repositories.
- Home no longer offers the merge for phased work built by hand before its audits have run. Such
  a line says the delivery audit or the test audit is next, and moves to Ready to merge once a
  clean delivery audit and a finished test audit cover the work as it stands. A PRD built whole in
  one session skips both audits and goes straight to Ready to merge, and a run Kiln delivered
  keeps its audits done after a later fix to its branch.
- Home reads work done by hand more carefully. A follow-on PRD with no review package is sent to
  the package first, a stale design overview or a package made before the design doesn't count
  as done, and stakeholder feedback waiting to be applied comes first even once the build has
  begun. A shallow clone, records that disagree, or a run's report older than the work now leave
  the next step unknown instead of guessing, and a PRD folder that was renamed keeps its earlier
  history. On the track, a step the work went past without running, such as a design overview
  never made or a step a Kiln run passed, shows as skipped rather than done, while the phase plan
  of a PRD built whole shows done. A step Home is still checking stays to come until the check
  ends, every line's track lines up even when Source material or Merge is next, and the Source
  material tip names `requirements-intake` whenever the material has an intake record. A hand-run
  delivery audit stops counting as current after any later change to the build, including a new
  file, an edit to a guide or skill file the build wrote, or a change in another repository the
  plan names.
- A requirements run no longer reaches the final review with the phase plan unwritten because
  a stage's session reported the requirements finished early. Kiln counts them finished only
  once the phase plan is written or the method puts the build next. Otherwise it runs the
  stage the method names next and says so on the requirements plan.
- At a requirements stage's Needs you, **Mark complete** now becomes available once Check
  again still finds a failing check, as it does for a phase. Marking it records the failing
  checks as waived, pushes the feature branch and moves on to the next stage. Check again also
  keeps the time Kiln stopped rather than replacing it with the time of the check.
- Home no longer says a finished PRD's branch isn't merged after it was. When a phase is added
  on the shared branch after the merge, the line shows that phase waiting to be built instead
  of Ready to merge.
- A Claude session that read several large tool results at once, such as three screenshots,
  no longer stops partway with "Kiln checkpoint unavailable: Hook input too large." Kiln's
  checkpoint hook now reads results of any ordinary size, and keeps only the little it needs
  from each one.
- When a hook stops a Claude session, the stop page says so, and the session's last lines end
  with the hook's reason, which before was only in Claude Code's own transcript.
- A stop page's last lines start with the session's last message and show each tool call on
  one row, so a long tool output no longer fills the excerpt.
- Opening a line from Home no longer moves it to Idle for a moment, reading "Kiln can't read its
  state", when Home was refreshing its list as you opened it. The line stays where it was until
  its Kiln answers.
- Documents found for a branch that already exists now lists the "1 repository to locate" check
  when Kiln has to ask about every repository the plan names. Only the question showed before.
- Ctrl+C no longer leaves Kiln hanging when it lands just as a requirements stage ends, while
  Kiln checks whether the stage's work was committed. Kiln stops as it does at any other moment.
- In the phase plan, a long phase name now wraps beside its number instead of dropping below
  it, with its tier tag right after the name. A wrapped first-choice or fallback line lines up
  under its own text, and on the run's page each number and state line up with the phase name.
- The Accounts card always lists Claude Code, Codex and Cursor CLI. An agent the run doesn't
  need that isn't installed or isn't signed in now shows one line saying so, with how to install
  it or sign in, instead of disappearing; after you sign in, pressing Refresh shows its account.
- Cursor CLI's usage and models show again on Cursor CLI 2.x (Grok Build). The Cursor models
  pool is read with its reset time from `agent usage --json`, and Kiln no longer needs `tmux`
  to read it. Cursor CLI 2.x gives no figure for Other models, which shows as Not reported, so
  a model from another provider run through Cursor has unknown usage.
- Kiln runs Cursor sessions on Cursor CLI 2.x (Grok Build): launch, messages, Pause now,
  takeover in a terminal, hand-back and Resume all work as before.
- `kiln` and `kiln new` print their version and what they are reading as soon as they start,
  so a folder of many repositories, which can take a minute or two to read before the home
  screen's address appears, no longer looks like a hang.

- Kiln tells each session to stop background commands it no longer needs before it
  finishes. A leftover one, such as a watcher on a test run that had already been stopped,
  could hold a finished session open until the command's own time limit.
- A PRD whose documents link widely across its repository no longer fails to start with
  `plan_too_large`. Kiln reads the PRD's own documents and the documents they link to, and
  no longer follows the links inside a linked document. A run already in progress keeps its
  finished phases.

- Kiln no longer says "Claude Code doesn't offer Fable on this account" when a Claude Code
  version lists a model only by its full ID, with no short alias. Kiln now finds the family
  from the full ID listed among the current models.

- Claude Code and Codex can resume a saved subscription conversation when the CLI cannot report the account or plan.

- Both one-model editors keep the saved Cursor preset visible when the catalog is unavailable. The Audits line before Start and phase details show which Codex fallback stands in when Claude Code is missing.

- A failed phase resume now shows the reason beside the button you pressed. When a closed
  phase has changed, Kiln names the change and explains where to record follow-up work.
  After correcting it, you can retry with the same reply.
- A live session no longer gets stuck with "Kiln checkpoint unavailable: Admission lock is
  unresolved" after a checkpoint hook is killed partway through, as happens when a workflow's
  subagents are stopped. A session already stuck this way recovers the next time Kiln checks
  it, for example on **Check again**.

## [1.5.1] - 2026-11-26

Phases pick their model from their tier, Kiln finds repositories wherever they are checked out, and
a finished run can merge its pull requests and bring your base branch up to date. Kiln 1.5.0 did
not reach npm; its changes ship here.

### Highlights

- Each phase runs on the model for its tier (demanding, standard or mechanical), chosen once on
  the new **Model defaults** page.
- Kiln finds a repository's checkout wherever it is on your computer, from the path in its
  remote address.
- A finished run's pull requests merge in one press, conflicts resolved and required checks
  waited for, and Kiln then brings your local base branch up to date.
- An activity can switch to the other agent when the first one's usage is nearly out.

### Added

- Model tiers. Kiln picks the agent, model and effort for each phase from its phase document's
  `**Model tier:**` line, **demanding**, **standard** or **mechanical**, instead of one choice
  for the whole PRD. A phase without the line is **Not rated** and runs as standard. Each phase
  row shows its tier and the model it will run on, runs on or ran on, and **Change** sets a
  phase that hasn't started; `kiln model` does the same from the command line. The preflight,
  audits and pull request session share one **Audits** choice.
- **Model defaults**, a page holding the first choice and fallback behind each tier and Audits
  for every PRD on this computer, also set with `kiln model-defaults`. A computer with only
  Codex installed needs no setup.
- **Use the fallback when usage is nearly out**, off by default. With it on, an activity about
  to start launches on the other agent when the first choice's account reads at or above a
  threshold, 95% unless changed. The row shows a **Fallback** tag and says which limit read
  what. The fallback spends the other agent's account.
- A phase document's `**Repositories:**` line can name a repository by the path in its remote
  address, such as `acme-labs/admin`, which is the same on every computer. Kiln finds that
  repository's checkout by its `origin`, beside the PRD's repository or in the folders above it
  up to your home folder, without asking the system for access to Desktop, Documents, Downloads
  or other guarded folders. Lines that use folder names keep working as before.
- When Kiln can't find a checkout, or finds more than one, Documents found asks where it is or
  which to use, and Kiln remembers the answer on this computer for every PRD that names that
  repository. **Change** on the row asks again. The terminal says how many repositories need
  locating, and Start waits until each is answered.
- Two repositories with the same name under different organizations get separate worktree
  folders and are shown by their whole path, such as `acme/admin` and `acme-labs/admin`.
- After Start, `kiln add-repository acme-labs/admin` asks for a repository by the path in its
  remote address. When Kiln can't tell where it is, it tells the session where it searched and
  adds nothing, and the phase's next Needs you stop asks you where it is. A phase that comes to
  name such a repository stops before it starts and asks the same way; once answered, Kiln adds
  the repository and starts the phase.
- `kiln locate-repository` answers that question from the command line, and `kiln status`
  lists it with the command to run.
- **Merge with {agent}**: when every phase is done and the pull requests are open, one press
  starts a session that brings the base branch in, resolves conflicts, runs the project's
  checks, waits for GitHub's required checks and merges each pull request in order. The press
  authorizes that delivery only. `kiln merge <PRD-path>` does the same.
- **Exit Kiln** on a finished run's page closes Kiln without Ctrl+C, leaving pull requests,
  branches, worktrees and records as they are. `kiln exit <PRD-path>` does the same.
- A finished run whose pull request hasn't merged says it is waiting to merge, with
  **Merged it yourself? Check now**. Once Kiln sees the merge it checks for new phases
  itself, and the header reads **Merged** or **New phases found**. `kiln status` shows these
  states and controls.
- Once the delivery has merged, Kiln brings your checkout's base branch up to date with
  GitHub, fast-forward only. If the checkout has uncommitted changes or commits of its own,
  Kiln leaves it as it is, and the Merged card says how many commits it is behind and the
  command to run.

### Changed

- The PRD-wide agent and model choice is replaced by per-phase choices. A PRD's saved choice is
  kept on its phases as **Changed by you**, except Kiln's old default on a PRD not yet started.
- Documents found shows each repository's address path and the folder its checkout is in, and
  its passed check reads "Repositories found on this computer". A full remote address or a
  path on one computer on a `**Repositories:**` line is now refused with the name to use.
- A finished PRD whose documents gained phases afterwards offers one **Continue**, which
  pushes the plan before building them, in place of reconciling the documents.
  `kiln continue-with-phases` pushes too.
- Closing audits are named **Delivery audit** and **Test audit** with **Loop n of limit**, and
  the sessions fixing a test audit's findings read **Fixing tests**. "Round" and
  "Continuation" no longer appear.

### Fixed

- Stopping Kiln while it was still checking a branch for an open pull request no longer leaves
  a `gh` command running after Kiln exits.

- A finished run whose pull request hasn't merged no longer shows "Plan needs reconciliation".

- When a restarted run's setup can't be finished and Kiln returns to Documents found, Ctrl+C
  no longer leaves that setup's `claude` account and skill reads running after Kiln exits.
- Kiln no longer refuses a PRD whose retired criterion names the criteria that replaced it,
  such as `AC-X-03 — retired, split into AC-X-09 and AC-X-10`. Starting from a branch with
  such a PRD failed with "doesn't have this PRD's documents", and its audits could not start.
  When Kiln can't read a PRD's acceptance criteria, Documents found now says that and why,
  instead of saying the documents are missing.
- Fable no longer goes missing from Claude Code's models when Kiln reads them before Claude
  Code has loaded its model catalog. Kiln left Fable out of the Model list, and phases set to
  Fable said "Claude Code doesn't offer Fable on this account" until the next read, five
  minutes later.

## [1.4.0] - 2026-11-21

### Highlights

- **Pause now** stops after the current command, and the Paused page offers **Resume** or the
  command to take the session over in your terminal.
- Audits loop up to a limit and then move on instead of stopping to ask, and stop the run only
  for what the work cannot go on without.
- Each pull request's description opens with **For you**, what is left for you to do, and how
  many audit loops the run used.
- Buttons that take a while show a spinner and say what Kiln is doing.

### Added

- **Pause now** and **Pause after {activity}** replace **Pause & take over**. Pause now stops
  after the command the session is running, never interrupting it, and Cancel undoes it until
  that stop. While Kiln is pausing, the page says what it is waiting for and that you can close
  the lid. Once stopped, a calm **Paused** page offers both ways on, side by side: **Resume**,
  which carries on in the same conversation, or the command to take that conversation over in
  your terminal. Pause after lets the current phase or audit finish first.
- `kiln check-for-new-phases` checks a finished run for new phases, as the finished page's
  **Check for new phases** button does, and `kiln continue-with-phases` continues the run with
  the phases it offers. `kiln status` shows the offer, with its phases, whether it is ready and
  its proposal ID.
- `kiln status` lists `kiln handoff` among its controls, with whether it can open the run's
  session in a terminal and why not, even when Kiln isn't running.

### Changed

- A loop is now one run of an audit, and the settings are **Max delivery audit loops** and
  **Max test audit loops**, both 4 by default. Kiln builds whatever each audit finds, and once a
  kind of audit has used its last loop it moves on instead of stopping to ask: from the delivery
  audit to the test audit, and from the test audit to the pull request. The run's page says
  which loop is running, such as **Delivery audit loop 2 of 4**.
- An audit now stops the run only for what the work cannot go on without: a critical finding
  the next step would make worse stops it at once, and a blocker or a business question with no
  workable answer holds it before the pull request until you provide what it asks and press
  **Continue anyway**. Everything else an audit lists for you is reported with the delivery.
  Each item says its kind, the problem, what to do and what waits on it.
- Each pull request's description now opens with **For you**, listing what is left for you,
  and **Closing audits**, saying how many loops of each audit the run used, such as "Delivery
  audit: 4 of 4 loops. Test audit: 2 of 4 loops." The finished page and `kiln status` show the
  same. The **Remaining human actions** card is gone; those actions are listed under **For you**.
- A pull request that is already open, including one you opened yourself, no longer completes
  the run on its own: Kiln runs a pull request session that writes this run's **For you** and
  **Closing audits** into its description first. When an out-of-date description is all that
  stops final delivery, Check again starts that session, and you can mark final delivery complete
  without checking again first.
- `kiln run` now says "Checking where things stand…" in the terminal while it checks the
  work at startup. Rechecking a phase that needs you can take half a minute, and
  before, the terminal showed nothing while it did. The line disappears once Kiln has its answer.
- Buttons that take a while, such as Resume, Start, Send reply & continue, Check again, Mark
  complete and Reset, now show they are working. The pressed button keeps its full color and
  shows a spinner. A short line beneath it says what Kiln is doing, for example launching a new
  Claude Code or Codex session, and after 8 seconds it also shows how long it has been waiting.
  Before, the button just faded, which looked like the page had hung.

### Fixed

- While the preflight runs, its card is now headed "Preflight check" with PF in its circle.
  Before, the circle overflowed with the preflight's internal id, and the card listed a phase's
  build steps (Build, Deliverable review and so on), which the preflight doesn't have.

### Removed

- The loop stop page, with **Allow N more loops** and **Accept what is left and deliver**, and
  the commands `kiln allow-more-loops` and `kiln accept-and-deliver`, which now refuse with a
  message saying to change the limits with `kiln settings`.
- The **After the last test audit loop** setting and its `--after-last-test-audit-loop` flag,
  the sentence accepting Weak test rows, and the `kiln status` fields that described them. Test
  rows still missing, failing or Weak after the last test audit's work are listed under **For you**.

## [1.3.0] - 2026-11-16

### Highlights

- A build preflight checks access, tools and the plan before a run starts work, so nothing
  planned stops it without warning.
- Set how many times the delivery and test audits can send Kiln back for more work.
- Phases planned as needing a person are marked **Needs you there**.

### Added

- Audit loop limits. Before Start, Documents found has an **Audit loops** section: how many
  times the delivery audit and the test audit can send Kiln back for more work on its own (3 of
  each by default), and what happens after the last test audit loop: deliver unless something
  serious is left, or always stop and ask. When a limit is reached Kiln stops at Needs you with
  what the loops did and what the audit found, and you can **Allow N more loops**, take the audit
  over, or, after the test audit, **Accept what is left and deliver**. The limits can be changed
  while Kiln runs, from the page or with `kiln settings`, and `kiln allow-more-loops` and
  `kiln accept-and-deliver` do the same from the command line. A run already under way when
  Kiln is updated counts the loops it has made and stops and asks after the last one.
- Build preflight. Before a run starts work, Kiln runs the Enso Method's `build-preflight`
  skill in a session of its own, after each Start, Continue or Resume, to check that the access
  the plan needs is working, that this machine can build and test the project, and that nothing
  planned will stop the run without warning. It shows as a **Preflight** row in the plan. A clean
  preflight goes straight on, and its row says **Ready**. When it finds things to settle, Kiln
  stops at Needs you with the numbered items and the command that reopens the session in a
  terminal; **Check Preflight again** (`kiln check-again`) runs a fresh one, and **Mark complete**
  (`kiln waive-and-advance --confirm`) goes on with the items as they are. A method without the
  skill runs as before, and a preflight that ends without a report shows **No report** and the
  run goes on. The preflight changes nothing in the repository.
- Phases planned as needing a person. A phase whose document has an `**Attended:**` line shows a
  **Needs you there** marker beside its name on Documents found and in the phase plan, and a stop
  in that phase opens with a card saying so. Such a phase runs like any other.
- Documents found warns, beneath **Allow early merges**, when a phase this run will build has an
  `**Early merge:**` line and early merges are off, naming each phase where the run would stop.

### Changed

- A new PRD on Claude Code now starts at **Medium** effort instead of High. Codex still starts
  at High, and a PRD whose settings were already saved keeps its effort.
- A development build now names the commit it was built from, and when, with the time zone:
  `kiln --version` prints `1.2.2 · dev c363f8f · built Nov 14, 12:55 PM EST`, and the browser's
  top bar shows the same beside the version, in the browser's time zone. A build made from a
  checkout with uncommitted changes adds `(modified)`. Release builds still show the version alone.
- At Needs you, the rows saved when Kiln stopped are now labelled **Why Kiln stopped**, with any
  passing ones under **Also checked when Kiln stopped**, and the page says when **Check again**
  will run all of the activity's completion checks. Once those checks have run, the rows are
  labelled **Completion checks**.
- An item an audit lists for a person while Kiln carries on now reads **for your review**
  instead of **waiting for you**, since Kiln keeps working and nothing waits on it yet.
- A long fresh-session prompt at Needs you and on the hand-back page now scrolls inside a box
  of fixed height, so the copy button below it stays in view.
- **Early merges allowed** now shows one line per merge target, counting merges that landed,
  need attention, are waiting or were waived, with a link to the latest. Each merge that needs
  attention shows its reason under that line; the rest of each merge's evidence sits under
  **Merge details**. A merge replaced by a later one is no longer counted.
- When a field above holds **Start** on Documents found, the line under **Start** now says which
  field and why, or how many fields need fixing, and says **Not connected to Kiln.** when the
  page has lost Kiln. Before, Start was greyed out with nothing beside it.

### Fixed

- **Starting again from the Folder missing page now ends a pause for good.** When the run's
  folder went missing while Kiln was paused, pressing Start with the run's existing branch
  paused the run again straight away, before anything ran. Now the run goes on, beginning with
  a fresh preflight.
- A finished feature whose pull request hasn't merged no longer shows **Plan needs
  reconciliation**; it stays **Complete** and says Kiln checks for new phases once it merges.
- **Audits with early merges on no longer stop on "needs a current development-delivery
  assessment".** The audit session was never told to record that assessment, so its report
  was refused until a person marked the audit complete.
- **Mark complete keeps the phases an audit added while asking you something.** When an audit
  added completion phases and also listed something for you to decide, marking it complete
  failed with "Repair obligations require the accepted audit's matching open completion phase."
  It now completes, and Kiln builds the phases it added.
- **A phase split midway no longer stops Kiln once it is done.** When a phase's own session
  split it and built the first sub-phase, a later phase's edits to the shared PRD or design
  could stop Kiln on that sub-phase with "Phase N needs a current development-delivery
  assessment", though it had passed its checks when it finished. When Kiln has no record of the
  documents such a phase was finished against, it now reads them from the commit its session
  finished on, so later edits to the shared documents no longer reopen it.
- **A stop that is only Kiln's record says so.** When a finished phase stops Kiln only because
  its delivery assessment no longer matches the documents, Needs you says the phase is done,
  names the session that built it, and leads with **Mark complete**, instead of saying no Kiln
  session ran it and offering a prompt to pick it up yourself.

## [1.2.2] - 2026-11-14

The header shows the whole PRD's time, the top bar says when a newer Kiln is on npm, and a
stopped run can carry on, start again or be reset. Kiln 1.2.0 and 1.2.1 did not reach npm;
their changes ship here.

### Highlights

- A stopped phase says what happened and offers the button that gets it going again.
- Kiln can start on a branch that already exists, and **Reset** has it forget its progress on a
  PRD without touching Git.
- The header shows the PRD's total running and waiting time.
- The top bar tells you when a newer Kiln is on npm.

### Added

- **A stopped phase says what happened and how to get going again.** When a phase's session
  stops, the Needs you page names the case: the agent couldn't launch, the session ended
  having built nothing, or it stopped partway. It then offers the button that fits. **Start
  Phase N again** relaunches a phase that never began. **Send reply & continue** has Kiln
  carry on in a new session that is told what was already done, used when the earlier
  conversation can't be reopened; the card says why and offers **Check again** once the cause
  is cleared. A phase that built nothing shows **Nothing to check yet** instead of failing
  completion checks. A held phase can carry on the same way, and `kiln carry-on` and
  `kiln start-again` give bots the same controls.
- **Kiln can be reset for a PRD.** A **Reset** line at the bottom of every screen, or
  `kiln reset`, has Kiln forget its progress on the PRD and return to Documents found, as if it
  had never run it. It asks first, saying what goes and what stays, waits until no session is
  working, and touches nothing in git: branches, worktrees and pull requests stay as they are.
- **Kiln can start on a branch that already exists.** Documents found asks where to start
  from: a new feature branch, as before, or an existing branch, such as one where some phases
  were built by hand or Kiln's own branch from before a reset. Kiln reads the phase plan from
  that branch, starts at its first open phase, adds to the branch and never rewrites it. When
  the branch has no commits of its own yet, Kiln offers to bring it up to date with the base
  branch first, at the start or at a stop. Several repositories can share the one branch name.

- **The header shows the PRD's total time.** Once a PRD has started, every progress screen
  adds a **PRD total** line under the state: the running time and waiting time of the whole
  PRD so far, and when it started. Running time covers every session the PRD has run, its
  phases, audits, repairs and pull-request session; waiting time is the rest, including
  Needs you stops, usage-limit waits and pauses. The moving total goes up each minute, and
  the totals keep accumulating when added phases are continued or a run starts again after a
  missing folder. On Complete the line gives the span the PRD ran.
- **The top bar says when a newer Kiln is on npm.** Kiln asks the npm registry once when it
  starts, without holding up the page. When npm's latest release is newer than the running
  Kiln, an amber **v<version> available** pill appears beside the version. It opens the
  install command with a Copy button and a link to this changelog. A development build
  never asks, and a Kiln newer than npm's shows nothing. The request names only Kiln's own
  package, and if npm can't be reached nothing is shown.

## [1.1.6] - 2026-11-12

A finished phase or completion audit stays finished while later work builds, and a stopped
conversation on a Linux machine can be resumed again. Kiln 1.1.5 did not reach npm; its
changes ship here.

### Highlights

- A finished phase or audit is no longer reopened when later work edits the shared PRD or
  design.
- **Resume** is offered again on common Linux setups.
- The top bar shows the Kiln version.

### Fixed

- **A finished phase is no longer reopened by a later phase's edits.** Each phase's
  development-delivery decision was tied to the PRD, the technical design and the phase
  document together. A later phase that edited the shared PRD or design made every earlier
  decision out of date, so Kiln went back to Phase 1 and stopped at Needs you. A finished
  phase's decision, and a check you waived on it, now hold until that phase's own document
  changes or the phase is reopened. Split phases and the accounting after the last phase
  follow the same rule.
- **`kiln delivery` works beside a set-aside copy of the saved state.** A renamed copy of a
  PRD's saved state in the same folder made `kiln delivery`, `kiln audit`,
  `kiln preparation` and `kiln add-repository` refuse, because two records claimed the same
  workspace. A session then could not record its delivery decision and the phase stopped at
  Needs you. These commands now ignore a copy whose folder name doesn't match its PRD,
  prefer the record a running Kiln holds, and name the conflicting folders when they still
  refuse.
- **A finished audit is no longer reopened by the phases it added.** A completion audit's
  development-delivery decision was tied to the PRD, the technical design and the phase
  documents as they stood. The completion phases an audit adds edit those documents, so the
  audit's own decision went out of date and Kiln stopped at Needs you, asking for a decision
  that a finished audit can no longer record. A finished audit now keeps the documents its
  check passed against.
- **Resume is offered again on Linux.** Kiln judged every folder under Claude Code's
  history before offering to resume a conversation and refused if any of them was
  group-writable, which Claude Code's own folders are under a common Linux setup. The
  stopped page then said conversation recovery was unavailable. Kiln now judges only the
  history root, the conversation's own folder and its file, and says which path it refused
  and why.

### Changed

- **The top bar shows the Kiln version.** The version of the Kiln serving the page appears
  beside the Kiln mark.

### Upgrade

A run picks up the new rule when it is started with 1.1.6. A phase that finished under an
earlier version is bound to its own document the next time its completion check passes, so
it may stop at Needs you once more; record its delivery decision or choose **Mark complete**
and it stays finished after that. An audit that finished under an earlier version is bound the
same way: choose **Mark complete** once and it stays finished.

```sh
npm install -g @ensodynamics/kiln@1.1.6
```

## [1.1.4] - 2026-11-11

A clean audit no longer stops a run on a question that is already waiting for you.

### Highlights

- A clean audit no longer stops the run over a question already waiting for you.

### Fixed

- **Open questions ride along instead of stopping the run.** When an audit leaves you
  something to decide, for example test rows that stayed below Adequate, every later audit
  must list that item again until it is settled. A delivery audit that found nothing left to
  build had no way to do that and still pass, so Kiln stopped at Needs you on the earlier
  question even though the test audit that comes next did not depend on it. A passing audit
  can now list an outstanding item again by its id, and Kiln goes on to the next audit with
  the item still shown as waiting for you. A passing audit still cannot add a new item.
- **Delivery still waits for every answer.** A test audit that changed only tests leads to
  final delivery, so it passes only once every item is settled; otherwise it stops at Needs
  you as before. A test audit that changed implementation goes back to a delivery audit and
  can carry open items with it.
- **`kiln help` matches.** The audit submission contract it shows, the audit session's
  instructions and Kiln's requirements now state the same rule.

### Upgrade

A run already stopped at Needs you this way stays stopped until you answer, because a result
Kiln recorded doesn't change. Runs started on 1.1.4 or later get the new behavior.

```sh
npm install -g @ensodynamics/kiln@1.1.4
```

## [1.1.3] - 2026-11-11

Installing a new Kiln no longer breaks runs that are still going.

### Highlights

- Installing a new Kiln no longer breaks runs still going: each run keeps the version it started
  on.

### Fixed

- **A run keeps its own version.** Each installed version of Kiln now runs from its own
  private copy in `kiln-installs`, beside Kiln's state folder. When `npm install -g` puts a
  newer Kiln in place, a run that is still going carries on with the prompts, hooks, helper
  scripts, browser view and `kiln` command of the version it started on. Commands started
  after the install use the new version. Before, a run could read the newer version's files
  partway through and crash, for example with `Prompt placeholder {{outstanding}} has no
  value.`
- **No half-installed copies.** A `kiln` command started while npm is still installing Kiln
  stops with a message to run it again once the install finishes. It never runs from a
  partial copy.
- **Old copies are cleaned up.** A version's copy is removed once no Kiln process is using it
  and it hasn't been used for seven days. The installed version and any copy a run is still
  going on are never removed.

The first `kiln` command after installing a new version takes a few seconds longer while its
copy is made. A Kiln linked from a local checkout with `npm link` still runs from its own
files. On Windows, a bare `kiln add-repository` typed by an agent reaches the newly installed
version.

### Upgrade

This protects runs started on 1.1.3 or later. Runs started on an earlier version are not
protected, so let them finish before installing this one.

```sh
npm install -g @ensodynamics/kiln@1.1.3
```

## [1.1.2] - 2026-11-10

A link in the requirements that Kiln can't follow no longer stops a run.

### Highlights

- A link in the requirements that Kiln can't follow no longer stops a run.

### Fixed

- **Broken links don't block a run.** A local Markdown link to a file that isn't in the
  repository, is outside it, is reached through a symbolic link or isn't a file used to stop
  Kiln before a phase started, with a message about the phase plan. Kiln now starts the work
  anyway. A run already stopped on such a link continues on its next Check again.
- **The agent is told.** Each phase session's prompt names the links Kiln couldn't follow and
  asks the agent to find the document if the phase needs it.
- **Documents found lists them once.** A neutral **Linked documents** item shows each link Kiln
  didn't follow and the document that holds it. It isn't a failed check, and Start stays
  available.

The PRD's own documents (the PRD, technical design, assumptions and phase documents) and the
`Superseded by:` / `Replaces:` pointers written in them still stop a run when missing, as before.

### Upgrade

```sh
npm install -g @ensodynamics/kiln@1.1.2
```

## [1.1.1] - 2026-11-10

A delivery or test audit that adds completion phases no longer stops the whole run over a
question those phases don't depend on.

### Highlights

- Phases an audit adds are built while a question for you waits, when they don't depend on it.

### Fixed

- **Added phases get built while a person answers.** An audit that appends completion phases
  can now also list items for a person. When the added work doesn't depend on them, Kiln builds
  it; when it does, the audit stops at Needs you as before.
- **Nothing left for a person goes missing.** Kiln keeps each open item and lists it in every
  later audit's prompt. Each later audit must settle it, saying how, or list it again, and Kiln
  refuses a report that leaves one out. Open items show on the audit's row and detail page, and
  settled ones appear once on the settling audit's page and in the final pull request.

### Upgrade

```sh
npm install -g @ensodynamics/kiln@1.1.1
```

## [1.1.0] - 2026-11-08

Kiln now recovers a run whose worktree has gone missing, instead of reporting a stale status
for a folder that no longer exists.

### Highlights

- Kiln recovers a run whose worktree folder went missing, instead of reporting a stale status.

### Added

- **A Folder missing page.** When a saved run's worktree is deleted, moved or replaced, Kiln
  stops and says so, in the terminal and in the browser, before checking or starting anything.
  It shows which folder is gone, what it can still find about the branch and the plan, and
  what it couldn't check.
- **Set the run up again.** The page offers the same settings as a first Start. Start a fresh
  execution from the base branch, or make a new worktree on the existing feature branch and
  carry on from the first unfinished phase, resuming an interrupted session where it can.
  Nothing changes until you press Start, and any work that would be left behind is named first.
- **A folder put back by hand is found.** Restore the folder yourself and Check again picks
  the run back up.

### Fixed

- **`kiln status` no longer fails on old saved records** that can't affect the work it reports.
- **A repeated check name no longer blanks the Needs you page.**
- **Every stop that needs a person now prints a line in the terminal**, including one raised
  before the browser view is ready.

### Changed

- **Every push to `main` is now a release.** The separate publication setting is gone. This
  affects Kiln's own release process only.

### Upgrade

```sh
npm install -g @ensodynamics/kiln@1.1.0
```

## [1.0.3] - 2026-11-08

Fixes for runs with early merges and development deployments turned on, where phases stopped
again and again on development evidence they could not or no longer needed to provide.

### Highlights

- Runs with early merges on no longer stop again and again on phases that were already done.

### Fixed

- **Phases already Closed before a run starts no longer stop it.** With early merges on, a fresh
  run stopped on every phase that was Closed before Start with "Phase N needs a current
  development-delivery assessment", and each had to be marked complete by hand. Only a Kiln
  session writes that assessment, so such a phase could never pass. A phase Closed before the
  run, that the run never touched, now owes no development evidence, as with early merges off.
- **Marking a phase complete now lasts past later commits.** A waived "needs a current
  development-delivery assessment" item stopped matching as soon as any repository got a new
  commit, so the waived phase stopped the run again when the next phase pushed its work, and
  again at final delivery. The waiver now holds until that phase's own documents change.

### Upgrade

```sh
npm install -g @ensodynamics/kiln@1.0.3
```

Waivers saved by earlier versions were recorded against the repositories' commits, so a phase
waived before upgrading may stop once more; marking it complete again records a waiver that
lasts.

## [1.0.2] - 2026-11-07

Fixes for live Claude Code sessions that finished their work but never closed. Kiln 1.0.1 was
prepared but not published; its changes are included here.

### Highlights

- A phase no longer stays on Implementing after Claude Code has finished.
- Over SSH, `kiln run` tells you how to reach the browser view through a tunnel.

### Fixed

- **A phase no longer stays on Implementing after Claude has finished.** Kiln waited for a
  report from its own hook that each tool call had finished before it closed a session. When
  that report never came, the session stayed open after Claude's final turn, the phase showed
  Implementing indefinitely, and the run went no further. Kiln now closes a session once Claude
  has given its final result and answered every message, as designed. Reports of finished tool
  calls are still required before you take over a session from the terminal.
- **The report a tool call has finished no longer goes missing.** When two of Kiln's hooks
  reached its lock at the same moment, one could fail and lose that report.
- **A tool call the auto-mode classifier rejects no longer holds the session open.** Kiln now
  treats any rejected tool call as finished, since it never ran.
- **Taking over a long session is no longer refused.** Kiln kept every process a session had
  ever started on its list, even after it ended, so a long session passed the list's limit and
  Pause & take over stayed blocked. Ended processes now leave the list.

### Changed

- **Over SSH, `kiln run` says how to reach the view instead of reporting an error.** Kiln no
  longer tries to open a browser on a remote machine. It prints the view's address with an
  example `ssh -N -L` command for opening it from your own computer through a tunnel to the same
  port. On a machine with no way to open a browser, it says to open the address yourself. Only
  an attempt to open the browser that fails is still reported as an error.
- **`KILN_PORT_RANGE` is a supported setting.** Set `KILN_PORT_RANGE=<first>-<last>` to give a
  machine its own block of ports, for example when several machines are tunnelled to one
  computer. A value that isn't two ports from 1024 to 65535, first no greater than last, stops
  `kiln run` with a message instead of quietly using 4700-4799.
- **`kiln --version` says when a build is not a release.** A build packed or linked from a local
  checkout now prints `(dev build, <when it was built>)` after the version. Installed releases
  print the plain version, as before.

### Upgrade

```sh
npm install -g @ensodynamics/kiln@1.0.2
```

A run stuck on Implementing this way can be stopped and started again with `kiln run` after
upgrading.

## [1.0.0] - 2026-11-05

The first public release of Kiln.

Kiln builds a PRD you already planned with the [Enso Method](https://github.com/EnsoDynamics/enso-method), one phase after another, with nobody sitting in the loop. Every phase gets a fresh Claude Code or Codex session. Git confirms the phase landed before the next one starts. When the last phase closes, delivery and test audits check the whole PRD, and the work waits for you as pull requests. A local browser view shows each session live, and you come back when it's done or when a phase genuinely needs you.

### Highlights

- The first public release. Kiln builds a planned Enso Method PRD one phase at a time in fresh
  Claude Code or Codex sessions, checks each phase landed in Git, and ends with delivery and
  test audits and a pull request.

### Install

```sh
npm install -g @ensodynamics/kiln
kiln --help
```

Then, from the root of a repository whose PRD has been planned and split into phases:

```sh
kiln run docs/prds/<name>
```

### Requirements

- Node.js 22.15 or later and Git 2.29 or later.
- GitHub CLI signed in to github.com, with the repository's `origin` on GitHub.
- Claude Code 2.1.311 or later, or Codex 0.162.1 or later signed in through ChatGPT, with the Enso Method skills installed in it. Codex on Windows also needs PowerShell 7.5.2 or later.
- macOS is validated. Linux and Windows are best effort.

Kiln accepts every agent version at or above these minimums. When a newer Claude Code or Codex changes what live messaging, takeover or Codex command evidence relies on, that feature turns off with a compatibility notice and the rest of the run carries on.

### Reporting problems

Open an issue at [github.com/EnsoDynamics/kiln/issues](https://github.com/EnsoDynamics/kiln/issues). Report a suspected security vulnerability privately, as [SECURITY.md](https://github.com/EnsoDynamics/kiln/blob/main/SECURITY.md) describes, not in a public issue.

More at [ensomethod.org/kiln](https://ensomethod.org/kiln/).
