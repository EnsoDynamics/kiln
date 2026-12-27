# Kiln command line and bot control

Everything the browser view does with existing work can also be done from a terminal, which
lets a script or a chat bot on the same machine report progress and answer stops. Choosing where a
run starts, a new feature branch or one that already exists, and choosing settings before it starts
stay in the browser, on the start page. `kiln --help`
is a short guide for people; every command has complete `kiln <command> --help`, and
`kiln --help --json` lists every command with full machine-readable metadata. Help works
without a running controller.

```sh
kiln --help
kiln status --json                # every live controller, stopped unfinished run and home screen
kiln status <PRD-path> --json     # one run: stop message, failed checks, available controls
```

## Starting and resuming

`kiln run <PRD-path>` starts or reopens the controller. A brand-new execution is configured
and started only in the browser, on the start page, including whether it starts on a
new feature branch or on a branch that already exists.

`kiln run <PRD-path> --resume` immediately continues an already-started execution with its saved model choices and branches. It preserves intentional pauses and all recovery/billing/delivery restrictions. It cannot configure or start a brand-new execution; that still uses the start page. For an already-running controller that waits for **Resume Kiln** after a restart, use the status-bound `kiln continue` command.

## What to run for a stop

`kiln status <PRD-path>` prints, for each stop, pause, waiting review and waiting pull request, the terminal command the page shows for it, and what GitHub last said of each pull request. In `--json`:

- `terminal_command` stands on `stop`, `pause`, `requirements.review`, `after_delivery`, each entry of `phases_in_progress`, `preflight_in_progress` and each of `run_stops`. Its `kind` is `reopens` (the command reopens that conversation), `starts_new` (it starts a new session that knows what is missing) or `signs_in` (sign in to the agent first), and `command` is the line to run. With nothing to run, as when a pause holds no work, it is `null`, and `terminal_command_reason` says why or when there will be one, such as while the phase has to be paused first. At a usage limit it gives the conversation's command, not the one that signs in to another account. Beside the command on `pause`, `terminal_work` names the one piece of work it belongs to, such as `the preflight` or `phase 4`.
- With Kiln closed the command is the last one saved: `state` reads `stale` in place of `current`, `observed_at` says when it was saved, and the text says "last known".
- `after_delivery.pullRequests[].github` is what GitHub itself says of a pull request: how far it is behind its base branch and whether it conflicts with it, how the checks on its last push stand with each one listed, and when each was read. `readAt` and `mergedAt` stand beside it.

When you finish in a terminal, exit the agent. `kiln verify-and-advance` then checks a phase or audit and moves on if it passes, as **Check again** on its card does; `kiln check-again` checks a stop of the whole run again, and `kiln resume` carries on in the same conversation.

## Choosing models

`kiln status <PRD-path> --json` gives each activity its `tier` and `model`, and `plan_models` lists every row of the plan, phases Kiln hasn't allocated and planned audit rows included, with the choice each will run on, runs on or ran on and whether it can change (`model.change`). While the usage fallback can be used, a row's `model.fallback` records the launch decision it started on, with `forEverything` when the fallback is used for everything, and `model.forecast` is the heads-up on the next activity. A row that hasn't started also lists `model.choices`: its first choice and its fallbacks in order, each with `standing` (`used`, `alternative` or `skipped`) and `why`.

`billing_cards` holds one card for each account the run can be billed on, as the page shows them: the account, its plan and how it is billed (`billed` is `subscription`, `separate` or `unknown`), Cursor CLI's `usage` readings with the time each was read (`percent` is `null` for a reading Kiln couldn't get), the billing at the agent's last launch once it has run (`lastLaunch`), and `unusable.reason` when Kiln can't use the account. A route billed separately from a subscription carries `separate`: the charge terms, the activities that would use it and as which choice, and whether it is accepted. Accepting it is done on the account's card in the browser; no command accepts or withdraws it.

`kiln model` changes one phase that hasn't started, this PRD's Audits choice (`--audits`), its Preflight choice (`--preflight`), or its Final pull request choice (`--pull-request`), which the merge and push sessions after delivery also run on, in a run underway. `--preflight-pr`, from before the preflight and the pull request had a row each, is refused. Like the other changing commands it takes a command ID and the status token:

```sh
kiln model <PRD-path> --phase 3 --agent codex --model gpt-6.2-sol --effort high --only-if-status-matches <token> --command-id <id>
kiln model <PRD-path> --audits --use-default --only-if-status-matches <token> --command-id <id>
```

A phase that has started keeps what it started on, so it is refused. An omitted `--effort` takes the default effort the agent reports for that model; Claude Code reports none, so a Claude Code model that takes effort needs one. Before the start, change models on the start page's **Models** tab.

`kiln model-defaults` prints Model defaults, the settings for every PRD on this computer, and its subcommands save whatever the Model defaults page saves, with the same limits. Like the pages, each command saves one change at once, to one place: without `--prd`, Model defaults, as that page does; with `--prd <PRD-path>`, that PRD only, as its **Models** tab does. A save with `--prd` gives the PRD settings of its own when it has none, and every other PRD keeps Model defaults. When the save leaves the PRD's settings showing the same as Model defaults, they are removed and the PRD follows the defaults again: the result reads `source: defaults` and the text says it follows the defaults again, or still does. They need no safety flags, and no running Kiln except as noted below:

```sh
kiln model-defaults
kiln model-defaults --prd <PRD-path>
kiln model-defaults mode --one-model --agent codex --model sol --effort high
kiln model-defaults mode --each-kind-of-work --prd <PRD-path>
kiln model-defaults one-model --agent claude_code --model opus --effort high
kiln model-defaults set --row mechanical --first-agent claude_code --first-model sonnet --first-effort high
kiln model-defaults set --row pull-request --first-agent claude_code --first-model opus --first-effort high
kiln model-defaults fallback --at-threshold --threshold 90
kiln model-defaults fallback --threshold 80 --agent cursor
kiln model-defaults set --row standard --first-agent antigravity --first-model gemini-neon --first-effort high
kiln model-defaults fallback --threshold 90 --agent antigravity
kiln model-defaults fallback --for-everything --prd <PRD-path>
kiln model-defaults restore
kiln model-defaults use-defaults --prd <PRD-path>
kiln model-defaults save-as-defaults --prd <PRD-path>
```

`mode` chooses how models are picked: by kind of work (`--each-kind-of-work`; `--recommended`, its earlier spelling, still works) or one for everything (`--one-model`); the result's `mode` field keeps the values `recommended` and `one_model`. `--one-model` without `--agent` and `--model` saves the one model the command would print. `one-model` saves the one model alone and leaves the mode as it is, so you can pick it while every PRD's models are picked by kind of work. One model has no fallback, so a run on it waits at a usage limit. `set` takes a model family (`fable`, `opus`, `sonnet`, `haiku`, `sol`, `astra`, or one Antigravity CLI offers, such as `gemini-neon`, `gemini-carbon`, `gemini-hydrogen` or `claude-opus`), resolved when each activity launches to the newest version its agent offers, for the `demanding`, `standard`, `mechanical`, `audits`, `preflight`, `pull-request`, `requirements` or `refining-design` row; `preflight` covers the preflight, and `pull-request` the pull request session and the merge and push sessions after delivery. `preflight-pr`, the row they replaced, is refused. A row can't have its first choice and fallback on the same agent.

Antigravity CLI is chosen with `--agent antigravity` (or `--first-agent`, `--fallback-agent`, `--fallback-2-agent`) and a family from its model list; `kiln model-defaults --json` lists each family under `data.agents[].families`, with `group` naming the pair of limits it draws on (`gemini`, or `claude_gpt` for Claude and GPT models). A save naming Antigravity CLI while it isn't signed in is refused with "Not signed in. Run agy login in a terminal, then press Refresh in the Accounts card." Gemini Pro Orchestrator is refused with its reason: it chooses between models itself, and Kiln runs the one model you picked.

Antigravity CLI needs `agy` 1.5.32 or later on the PATH, signed in with `agy login` and opened once in a terminal to finish its first-run screens. It reads the method's skills from `.agents/skills` in the repository, `~/.agents/skills` and `~/.gemini/config/skills`, and Kiln checks Antigravity's own `/skills` list before Start. A personal Google account, free or on a Google AI plan, runs within the plan's limits and isn't charged outside the plan; with AI credits on, which is your own setting in Antigravity, a session that uses up a limit goes on spending the plan's prepaid AI credits. A Gemini API key or a Google Cloud project is billed by Google for every request: `kiln status` shows its billing card, and Kiln makes no request on it until you allow it for the run ([Antigravity CLI prerequisites and validation](release/kiln-antigravity-macos-validation.md)).

`fallback` chooses when an activity launches on its row's fallback: `--never`; `--at-threshold`, the page's **Near a usage limit**, when a limit on the first choice's account reads at or above the threshold and the fallback can take it; or `--for-everything`, the page's **Always**, without reading usage, which keeps a run off the first choices' account until you change it. `--on` and `--off` still work and mean `--at-threshold` and `--never`. Each agent has its own threshold, and each choice is measured against its own agent's: `--threshold <1..100>` sets every agent's, and with `--agent <claude_code|codex|cursor|antigravity>` only that agent's, installed or not. Antigravity CLI's threshold is 95 until you set it; an upgrade never copies another agent's threshold to it. The commands print each agent's threshold, and their data carries `fallback.thresholds`. Set the setting and the threshold in one call (`--at-threshold --threshold 80`): a threshold alone, saved with `--prd` for a PRD that follows defaults set to Never, is a setting the page wouldn't show, so the PRD still follows the defaults. The fallback spends the other agent's account. `restore` returns the mode, the eight rows, the one model and the fallback setting to Kiln's choices. `use-defaults --prd` is the Models tab's **Go back to my defaults**: it removes a PRD's own settings, so it follows Model defaults again. `save-as-defaults --prd` is its **Save as my defaults**: every choice of that PRD that differs becomes the one in Model defaults, which every PRD without models of its own follows, and the PRD follows them too. When nothing differs, or the PRD's build is over, it is refused as `nothing_to_save` (exit 3).

A save without `--prd` changes Model defaults and never a PRD's own settings, as a change on the Model defaults page does.

Some saves with `--prd` need the PRD's running Kiln, because they change the PRD's record:

- `set` with a first choice for `--row preflight`, `--row audits` or `--row pull-request`, or `restore`, while that record holds a choice of the PRD's own for that work, made with **Change** on its row in the plan or with `kiln model`. The save then also returns the work to its row.
- `use-defaults` or `save-as-defaults`, when a row that can no longer change would show another choice than the one its work ran with. The running Kiln keeps what such a row shows. While Kiln is running for the PRD, both always go through it. Once you have accepted new phases, both are refused as `nothing_to_save` until those phases have started, since they start on the models the PRD shows.

With no Kiln running for the PRD these are refused with `controller_unreachable` (exit 4) and change nothing; start it with `kiln run <PRD-path>` and run the command again. `control_unavailable` (exit 3) means the running Kiln can't change that work just now, and `state_unavailable` (exit 4) with a message that the row was saved means the settings file was written but the record was not.

`kiln account <PRD-path>` reports the run's accounts. From a live controller its `accounts` lists every signed-in account as the Accounts card shows it: its tag (`in_use`, `first_choice`, `fallback`, `used_later` or `not_used`), identity and plan, each limit with its percent used and reset or that it is unknown (Antigravity CLI's four are named for their window and the models they cover: `5-hour · Gemini`, `Weekly · Gemini`, `5-hour · Claude and GPT` and `Weekly · Claude and GPT`, and only the pair of the chosen model counts), its threshold, how it is billed and when it was read. An account the run doesn't use that no page has read since Kiln started has `usage: "unknown"` until `--refresh`, which rereads every account.

## Command IDs and status tokens

Existing-run control commands require a caller-generated command ID and the status token returned by a fresh status read. Keep both when retrying the same instruction; inspect `kiln command-status <PRD-path> --command-id <id> --json` after a lost response. A new intention needs a new ID. Reply accepts a literal UTF-8 file or stdin. A reply or resume that discovers an already-complete phase never advances it: use explicit `verify-and-advance`, acknowledging any retained unsent reply with `--without-sending-reply`. See `kiln reply --help` and `kiln verify-and-advance --help` for complete examples and error handling.

## Repositories at the final review

Run `kiln status <PRD-path>` to see each repository's phases, checkout, base branch and what
it needs before the build can start. With `--json`, `review_repositories` gives the card's
`line`, `checking` and `repositories`. It is null outside a final review and its feedback,
or for a single repository. Use `address_path` to identify a row. A fixed base has `base_set`
and `base_can_change: false`. With `base_set: null`, false means not now: Kiln is asking where the
checkout is, hasn't read the origin's branches yet, or the origin has none. With Kiln closed you can read saved choices. Then, and until
a check has read the repository, `needs: null` means unchecked. An empty list means nothing is needed.

Each need gives `next_argv` and `next_command` when an answer can run. Replace the placeholders.
For `where`, you can first run `git_command` to clone into `clone_folder`, or supply an existing
checkout. For `which`, pick a listed checkout. For `taken`, read the warning about `other_prd`
and `taken_branch` before running the rename command. `taken_branch` says where the branch is and how
many commits it holds that the base branch doesn't. When `renames_on_origin` is true, the command
renames the branch on GitHub too, which closes any pull request open from it. Check again after
making the change.

```sh
kiln locate-repository "$prd" acme/api "$HOME/code/api" --only-if-status-matches "$token" --command-id "$id"
kiln settings "$prd" --repository acme/api --base-branch main --only-if-status-matches "$token" --command-id "$id"
kiln check-again "$prd" --only-if-status-matches "$token" --command-id "$id"
kiln start-build "$prd" --only-if-status-matches "$token" --command-id "$id"
```

Use a fresh status and a new ID for each instruction. Location and base choices can also change
while Kiln works in feedback. The two settings flags go together, alone. Restart an older
controller if it lacks `final_review_repositories`. A missing branch returns `invalid_input`
with the available branches. An unreadable origin, or a repository Kiln hasn't read yet, returns
`check_unavailable`: try again once it has. A repository whose checkout Kiln is asking about
returns `control_unavailable`: answer that first. The receipt's `operation.ended` names
permissions the change ended, and `operation.ended_by` the repository, its new base branch and
whether early merges stay on for others. Give them again in the browser.

At the review itself, `check-again` also works in a single repository. Its completion means
the check finished. Read status for any remaining needs.

`start-build` doesn't wait for a clear review. While anything holds the build it is refused with
`control_unavailable`, and when the check it makes itself finds something, its receipt fails. In a
PRD in several repositories the reason gives every sentence the start card lists: each need, failed
checks, documents that changed since their review, what holds the models, and a check still running.
Settle those, then send a new instruction. The build follows the browser's choice about bringing an
existing branch up to date. If the branch or its worktree changed, read the reason in status. Once
you are sure it is safe, use a new `start-build` instruction to go ahead. If setup stopped partway,
fix the reported problem first.

## When the conversation can't be reopened

Two commands start a new session for a stopped phase, where the browser offers the matching button; `kiln status <PRD-path> --json` lists each among the controls with whether it is available and why not.

- `kiln start-again <PRD-path>` launches the phase's first session again when Kiln couldn't start the agent and no conversation began. It takes no reply and runs no completion check first.
- `kiln carry-on <PRD-path>` starts a new session when the phase's earlier conversation can't be reopened, including for a phase paused for takeover whose paused session has ended. It takes an optional reply from at most one of `--message-file <path>` or `--message-from-stdin`, and on a takeover pause the `--message-reviewed <receipt-id>` acknowledgements `kiln resume` takes. It checks completion first: already-complete work returns `phase_already_complete`, starts nothing and keeps the reply unsent, listed in `unsent_replies`, so advancing then needs `--without-sending-reply` as after a reply.

Neither reopens the earlier conversation. Each receipt's `operation.effects.session` reads `started` once the new session's prompt is submitted and it reports its start. Both take the command ID and status-token flags above.

## When an audit stops without finishing

`kiln run-audit-again <PRD-path>` is the page's **Run the delivery audit again** or **Run the test audit again**. It starts a new session of the stopped audit, told what the earlier one left: its last message, its commits, the phases it added to the plan, and whether it wrote its report. The new session carries the same audit on, in the same loop, and Kiln judges its report against the plan as it stood when the audit began. The earlier conversation isn't reopened.

It is available when that conversation can't be reopened, or none began. While it can be, use `kiln resume` or `kiln reply`; `kiln status <PRD-path> --json` lists all three among the controls, each with whether it is available and why not. It is also unavailable while a session runs, while billing would stop a launch, and while Kiln can't tell what the earlier session left; `kiln check-again` reads that again.

- A note for the new session comes from at most one of `--message-file <path>` or `--message-from-stdin`.
- `--agent <id> --model <value>`, with `--effort <value>` where the model has one, runs this audit on another choice, as `kiln model` takes them. It holds for this audit alone, and is kept only once a session on it has its instructions. Without them the audit runs on what its card shows.
- The command ID and status-token flags above are required. Sending the same command ID again returns its receipt and starts nothing more.

Kiln checks completion first. An audit whose report is already complete goes on from it: the receipt completes with `audit_already_complete`, no session starts, and the note stays unsent, listed in `unsent_replies`. Otherwise it completes with `session_started`, with `operation.effects.session` `started`. It fails with `check_unavailable` when the audit couldn't be checked, `choice_unavailable` when the choice can't run now, and `dispatch_not_started` or `dispatch_unconfirmed` as [below](#when-a-session-ends-before-it-begins). The audit is then still stopped, on the choice it had.

## When a session ends before it begins

When a session's process fails to start, or ends before the agent has its instructions, Kiln starts it again by itself, up to three launches in all, waiting 5 and then 15 seconds between them. A usage limit, a billing hold, an agent that isn't installed or signed in, and an agent's own refusal keep their usual handling and are not tried again this way. Meanwhile `kiln status` reports the run as `implementing`, as for any start, with `working_sessions` not counting the step while Kiln waits for its next launch. The command that launched it stays `in_progress`: its receipt settles once, on the last launch's outcome. Commands that don't act on that step, such as settings, a pause request and exit, are taken between launches as usual.

- When a launch gets through, `kiln status <PRD-path> --detail full` lists the ones before it under that session's `earlier_launches`, each with `at`, when it ended, and `found`, what Kiln found.
- When the third launch ends this way too, the receipt fails with `dispatch_not_started` and the step stops at Needs you, saying what Kiln found on the last launch and that it tried again by itself. A preflight finishes as No report instead, and the run goes on.
- When Claude Code ends without saying whether it had its instructions, Kiln never sends them again by itself. The receipt fails with `dispatch_unconfirmed`. If Kiln couldn't settle it from the session's processes and its saved conversation, the step's checks say so and it starts nothing else until `kiln check-again` can.
- A Kiln started again settles these receipts from what it finds: the launch it was making when it ended counts as one of the three. A launch Kiln made by itself goes on with its next try once the restart review is continued, or at once with `--resume`. A launch you asked for isn't made again: the receipt fails with `dispatch_not_started`, and the step is back at the stop or wait you answered, checked again.

## When Kiln can't tell whether a session is running

Every five seconds Kiln checks that each session it is running still has its process. One that has ended is recorded as ended within a few seconds, even when Kiln never saw it end, and the run goes on from there. A Kiln started again checks every saved session the same way before it answers anything.

Sometimes the computer can't answer the check, usually because it is too busy. Kiln then calls the session unconfirmed, neither working nor ended, and checks again every five seconds. `kiln status <PRD-path> --json` shows it:

- `working_sessions` counts only sessions Kiln has confirmed.
- `unconfirmed_sessions` lists the others, each with `activity_key`, `phase_id` (`null` for work that isn't a phase), `session_id`, `since` and `reason`. It is `[]` when there are none.
- `activity`, its row in `progress[]` and its entry in `phases_in_progress[]` have `state` `unconfirmed`, with `unconfirmed` holding `since` and `reason`, and its running time stops at the last check that got an answer. The text output says `checking session`.

The run's own `state` doesn't change. Until the check gets an answer, Kiln starts nothing in that session's place, and it takes no `reset`, no `take-over` and no message for that session. `kiln exit --now` still works, and `kiln exit --after-current-step` waits for the answer.

A Kiln started again picks up watching only a Claude Code session, and not a pull request's. When it can't check any other session's process, it holds that step at Needs you instead, naming the process and why. Meanwhile `reset` and `handoff` are refused. Once a check gets an answer, the stop clears by itself, and a usage wait it had taken the place of is back. The step then waits in the restart review, or goes straight on after `--resume` or once **Resume Kiln** has been pressed.

With no Kiln running for the PRD, `working_sessions` is 0, the times are the last ones known, and work the last Kiln was in the middle of when it ended reads as interrupted: `activity` and its row in `progress[]` have `state` `next` with `interrupted` true, as in a Kiln started again before it picks the work up, and its entry in `phases_in_progress[]` has `state` `interrupted`. That doesn't say whether the session's process is still running.

## When Kiln can't tell whether an instruction finished

Kiln takes one instruction at a time. Sometimes it can't tell whether one finished, for example when Kiln was killed while it was saving a model choice for every PRD on this computer. It then holds every other instruction that changes the run, and the run's page shows a card naming the one it is waiting for. `kiln status <PRD-path> --json` shows it:

- `state` is `needs_you`, and `held_instruction` holds `receipt_id`, `command`, `origin` (`browser`, `command_line`, `kiln`, or `unknown` for one an older Kiln saved), `by` where a Mark complete was given with a name, and `accepted_at`. It is `null` when nothing is held. The text output opens with the same facts.
- A command refused because of it fails with `busy` (exit 3), and the result carries the same facts as `held_by`. Sending the same command ID again returns that refusal; use a new ID once the held one is settled.
- `kiln exit` and `kiln cancel-exit` work as usual. An exit leaves the held instruction for the next start, which settles it if it can.

`kiln stop-waiting <PRD-path>`, with the command ID and status-token flags above, is the page's **Stop waiting and check the run**. Kiln records the held instruction as not finished (`not_finished` on its receipt), then reads the run again from its documents, git and processes. It starts no session, undoes nothing and doesn't carry the instruction out again; a session already working is left alone. The receipt completes with `stopped_waiting`, and `released` lists the receipt it let go. Read `kiln status` to see where the run stands. Work that is ready to start waits for `kiln continue`, also after a restart with `--resume`. On a finished run that includes a merge **Merge automatically** would open and new phases already accepted.

A step that was running when Kiln lost track goes on meanwhile. The status `line` then has `going_on`, with its words and when it started, though `working` is false, and an exit after the current step waits for it. With the run's folder missing, `held_instruction` and `stop-waiting` are there as usual.

`stop-waiting` is unavailable while a process may still be carrying the instruction out; its reason in `controls` says which. Kiln settles that instruction by itself once the process has ended. A live message Kiln isn't sure was delivered isn't held this way: see [Live messages and takeover](#live-messages-and-takeover).

If the run can't be read, `stop-waiting` fails with `check_unavailable` (exit 4), and the instruction stays released. `kiln status` then has `check_failed`, with `reason` and `released_receipt_id`, and reads `paused` unless a phase running in parallel is still working. Nothing starts and nothing else is taken until `kiln check-again <PRD-path>`, without `--phase`, has read the run; `exit` and `reset` still work.

When Kiln can't save an instruction or its result, for example on a full disk, it takes no other until it is started again. Once no step is running, `state` is `needs_you` and `storage_fault` holds the `reason`; it is `null` otherwise, and the text output opens with it. Stop Kiln where it runs and start it again: it reads what was saved and shows where the run stands.

## Resuming everything a pause stopped

`kiln resume <PRD-path> --all` is the page's **Resume them all**: one instruction that goes on with every phase the run's **Pause now** stopped, one after the other. A phase that can't go on stays stopped with its reason and doesn't keep the others. It takes the command ID and status-token flags above, and neither `--phase` nor a reviewed message. It is refused as `control_unavailable` when no pause of the run holds a stopped phase, or while the run is still pausing. `kiln resume --phase <id>` resumes one of them alone.

## Saving a run's settings as your defaults

With a run under way, two flags do what the Settings tab's buttons do, each as one instruction with the command ID and status-token flags above:

```sh
kiln settings <PRD-path> --save-as-defaults --only-if-status-matches <token> --command-id <id>
kiln settings <PRD-path> --back-to-defaults --only-if-status-matches <token> --command-id <id>
```

`--save-as-defaults` is **Save as my defaults**: the settings that differ become the ones new PRDs start with, and those that haven't started and follow your defaults take. `--back-to-defaults` is **Go back to my defaults**: each setting that can still change takes your default. Your defaults hold the early stakeholder review, how many phases to build at once, both audit loop limits, resuming after a usage limit and keeping the computer awake. The final pull request, the extra steps, early merges, the branch and an audit limit of 0 are chosen on each PRD; going back turns an audit set to 0 on again. Each flag goes alone, without the other or a setting to change. When nothing that counts differs, both are refused as `nothing_to_save` (exit 3). The models have a command of their own, `kiln model-defaults save-as-defaults --prd <PRD-path>` ([Choosing models](#choosing-models)).

Both flags and `kiln resume --all` need a run started with a Kiln that has them: an older one refuses them as `instance_incompatible`.

## Bringing an untouched branch up to date

`kiln reply`, `kiln resume`, `kiln carry-on` and `kiln start-again` on a stopped phase first move a branch with no commits of its own and nothing uncommitted, that is behind its base, forward to the base's latest commit and push it, as the browser's ticked **Bring the branch up to date** box does. `--leave-branch-as-is` leaves the branch as it stands. A branch that doesn't qualify is left alone and the command goes on. Each receipt's `branch_catch_up` lists what moved, empty when nothing did; a catch-up that fails starts nothing and the command fails `branch_catch_up_failed`. A phase paused for takeover is never caught up.

## Audit loop limits

Each loop is one audit plus the work it finds. A run makes only the loops it needs; these are the most it will make. Kiln builds whatever each audit finds, and once a kind of audit has used its last loop it runs no more audits of that kind and goes on: from the delivery audit to the test audit, and from the test audit to the pull request. It never stops to ask at a limit.

`kiln settings <PRD-path>` with no flags prints every setting, including **Max delivery audit loops** and **Max test audit loops** (each 4 by default). During a run, `--delivery-audit-loops N` and `--test-audit-loops N` change them, with the command ID and status-token flags above. A limit is a whole number of 0 or more and never below the audits of that kind already run, the one under way included; a lower value is refused as `invalid_input`, naming the lowest allowed. 0 skips that audit: the run goes on as if it had passed, and `kiln status` shows it as `skipped (max 0)`. A change applies from Kiln's next decision whether to run an audit of that kind. Once the pull request's session has started, a change is refused; the limits can change again when the finished run offers new phases, for the run they start. `kiln status` prints the audit loop the run is on, such as `Delivery audit loop 2 · max 4`, then the loop counts; `--json` carries the same as `audit_loops`.

When a test audit plans its test fixes as batches, one for each later session, `kiln status` lists each batch that has not started after the activities reached, with the state `planned`. A batch row's `fixing.batch` carries its `number`, `of`, the plan's current count, and `gaps`; its state says whether it has started or finished, and `audit_loops.position.batch` names the batch running.

`kiln allow-more-loops`, `kiln accept-and-deliver` and `kiln settings --after-last-test-audit-loop` were removed; each is refused as `removed_command`.

## Optional implementation steps

`kiln settings <PRD-path>` with no flags shows **Extra steps in each phase**, saying whether each optional step is on: deliverable review, test hardening and the refactor pass. Every step is on for each PRD until turned off. `--deliverable-review on|off`, `--test-hardening on|off` and `--refactor-pass on|off` change them, with the command ID and status-token flags above; a flag left out leaves its step as it is. The page asks before deliverable review is turned off; the command doesn't, so check `kiln status` first if you want the same caution. A phase is asked to skip what is off when Kiln starts it and keeps that request; a change made during a phase applies from the next phase to start.

`kiln status` names the steps that are off, the current phase's steps when one is skipped or ran though the phase was asked to skip it, and each plan row's skipped steps. `--json` carries `optional_steps` (each `on` or `off`), `steps` with a `skipped` state and `asked_to_skip`, and each `plan_models` row's `skips` and `skipped_by_limit`.

A step flag or a limit of 0 sent to a Kiln started on an earlier version is refused as `instance_incompatible`; restart that Kiln with the updated version.

A skip request needs the section **Steps the User Can Skip**, added to the Enso Method on 5 December 2026, in the implement skill of each agent's copy of the method. [Update the method](https://github.com/EnsoDynamics/enso-method#get-started) in every agent you use. An older method may run a skipped step anyway, or skip test hardening together with the full test suite run before the commit.

## Phases in parallel

`kiln settings <PRD-path>` opens with **How many phases to build at once**, as the Settings tab names
it: "One at a time", "Up to 2 at once" or "Up to 3 at once". Two changing flags set it, each with `--command-id` and
`--only-if-status-matches`:

- `--phases-run in-parallel` chooses up to 2 at once, or keeps the number already
  chosen. `--phases-run one-at-a-time` removes the choice, so a later `in-parallel` starts again at
  2; it takes no `--at-most`.
- `--at-most 2|3` sets how many phases run at once. Alone it changes the number while more
  than one is chosen; while One at a time is chosen it changes nothing and is refused: add
  `--phases-run in-parallel`.

The flags work whenever the settings control does, a requirements run's final review included, so
a build started from a terminal with `kiln start-build` runs as chosen from its first phase. A
change applies to the phases that haven't started. Once the pull request's session has started
they are refused, until the finished run offers new phases. The README's
[Phases in parallel](../README.md#phases-in-parallel) says what the estimate shows, that
parallel uses more tokens, which work runs alone, the worktrees each parallel phase gets and when
they are removed, how an account's threshold comes down 5 points for each other phase on it, and
what the other phases do when one stops or is paused. A plan split before the Enso Method's
dependency rules of 15 December 2026 may leave a dependency unlisted; run the method's phase-split
to re-check its lists before choosing more than one at once.

`kiln status <PRD-path> --json` adds `phases_run` (the choice and `at_most`), `header` (the run's
state as the page's header gives it, such as "Running phases 3 and 4", with "up to 2 at once", which
the page shows on the button over the phases' cards),
`phases_in_progress[]` (each phase holding a place, reported as one phase is: its state, `activity`
with agent, model and latest activity, steps, `live_control`, `pause_status`, `unsent_replies`, its
stop with each check, the resume command, fresh-session instructions, recovery, whether it can go on without a fix, and
locate facts, or its usage wait, `launch_held_by` while its launch waits on the run's billing
approval, with the phase that approval is pending on (its `state` is then `interrupted`, since
nothing runs for it), its own `controls`, each with an
`invocation` that names the phase only where the command takes `--phase`, and its own
`status_token`; a phase that split
itself is named by the part it is on, as `--phase` takes it), `preflight_in_progress` (the key,
`header_state` and terminal command of an unfinished preflight beside those phases, or `null` with
none; it takes no `--phase`), `phases_waiting[]` (each phase that hasn't started and
what it waits for, as its plan row says) and `run_stops[]` (each stop of the whole run; a billing approval names the phase it is pending on in `phase_id` and its agent in `agent`). The
single-phase fields stay, so a script written for one phase still reads a true report.

**Naming a phase.** `message`, `reply`, `resume`, `carry-on`, `start-again`,
`verify-and-advance`, `waive-and-advance`, `check-again`, `take-over` and `locate-repository`
take `--phase <id>`, with that phase's own `status_token` from `phases_in_progress` in
`--only-if-status-matches`. With one phase in progress it may be left out. With more, a command
without it changes nothing and fails with `phase_required`, whose error lists each phase it can
act on now with its status token; for `waive-and-advance` without `--confirm`, those whose stop
it can check again. While the whole run is stopped, `check-again` and
`waive-and-advance` without `--phase` act on the run's stops. `kiln logs --phase <id>` and
`kiln handoff --phase <id>` read that phase's latest conversation. Every other command acts on the
run. A controller started by an earlier Kiln refuses these options; restart it with updated Kiln.

## New phases after a run finished

On a finished run, `kiln check-for-new-phases <PRD-path>` checks the plan for phases added after it finished, as **Check for new phases** under the pull request does. It takes no command ID or status token, and its result carries the check and any offer to continue, with the offer's proposal ID. `kiln continue-with-phases <PRD-path> --proposal <ID>`, with the command ID and status-token flags above, continues with the phases offered, as **Continue with N phases** does. An offer that still needs **Authorize early merges** is refused, since that stays in the browser.

When an unmerged branch holds later work on the PRD, phases added or closed by hand there, Kiln offers to continue on that branch as it stands. `kiln status` lists what **Start from** on the page offers, with the one selected, the phases closed on that branch and each audit run by hand that Continue counts as done, with its commit; `--json` carries them under `continuation.answer`. With every phase closed, Continue goes on to the next audit or the pull request. `kiln continue-with-phases` acts on the start selected. `--branch <name>` continues on another branch listed there, and `--new-branch` on a new branch from the base branch where the base branch holds unfinished phases; either also becomes the page's selection, and `--proposal` is then optional. Continuing on a branch merges and pushes nothing to the base branch, and ends with that branch's pull request. If the branch moved since the offer named by `--proposal` was read, the command is refused as `proposal_changed`: someone may be working there.

## Starting over

`kiln reset <PRD-path>` does what the browser's **Reset Kiln for this PRD** button does: Kiln forgets its progress on the PRD and returns to the start page, as if it had never run it. It can't be undone. Kiln forgets which phase it was on and each phase's result, its sessions and their output, stops, completion waivers and audit results, its settings for the PRD and its record of earlier deliveries. Nothing in Git changes: the branch and its commits, the worktree and its uncommitted files, any pull request and the phases closed in the plan stay as they are.

It takes the command ID and status-token flags above and nothing else; there is no confirming flag, so read `kiln reset --help` before using it. It is refused while the button is unavailable: while a session is working (stop it with `kiln take-over` where offered, or `kiln request-pause` and reset once the phase or audit ends) and for a PRD not started. While a run's folder is missing it is the one control `kiln status` offers. The command exits once the reset is admitted, `in_progress`; read its outcome, `reset`, with `kiln command-status <PRD-path> --command-id <id> --json`, which keeps answering after the reset discards everything else. Afterwards nothing runs until someone opens the browser view with `kiln run <PRD-path>` and presses **Start the requirements**, **Continue the requirements** or **Start the build**.

## Live messages and takeover

For a running Claude Code, Cursor CLI or Antigravity CLI phase or audit, `kiln message <PRD-path>` sends exact text from `--message-file <path>` or `--message-from-stdin`, preserving outer whitespace. The agent reads it at its next opportunity; the current tool may finish first. Cursor takes one message at a time: until it has received the last one, a further message is refused and nothing is sent. Cursor's controls need macOS with `tmux` on the PATH ([Cursor CLI prerequisites and validation](release/kiln-cursor-macos-validation.md)). Antigravity's need macOS; a message accepted while the one before hasn't read Received waits in Kiln, reading Submitting, and is written once it does. Its paused card gives one command, `cd <worktree> && agy --conversation <id> --model <model with effort>`, the model such as `gemini-4-neon-high`, and Kiln won't resume the conversation while it sees it open in a terminal ([Antigravity CLI prerequisites and validation](release/kiln-antigravity-macos-validation.md)). `kiln take-over <PRD-path>` is the browser's **Pause now**: it holds progression and waits for the next safe stopping point. Cancelling a pending pause is a browser control only; a pause started by mistake completes, and `kiln resume` then carries on. Both require the same command ID and fresh status-token flags above. Use `kiln handoff` only after status reports safe release; it reads instructions and never opens a terminal.

`reply` resumes a stopped conversation. `request-pause` lets the entire phase/audit and its completion checks finish first. These remain separate from live messaging and takeover. If delivery is uncertain, inspect the message receipt and conversation, then use `resume`, `verify-and-advance` or, when the conversation can't be reopened, `carry-on` with `--message-reviewed <receipt-id>` for each reviewed uncertain message. Review never resends or confirms provider receipt; only successful explicit hand-back releases the hold. See each command's `--help`.

## The home screen from a terminal

`kiln home` does what the home screen does, for the home screen of the folder the command is run in, found as `kiln` finds it: the repository the folder is in, else the repositories directly inside it. When a home screen is running for that folder the command asks it, since only it knows which runs it started and whether it is waiting to exit. Otherwise `list`, `set-aside`, `put-back` and `fetch` do the work in the command's own process. None takes a PRD path, a command ID or a status token, apart from the exit token below; each takes `--json`.

```sh
kiln home list --json
kiln home set-aside docs/changes/gift-wrap
kiln home put-back docs/changes/gift-wrap
kiln home fetch
kiln home exit [--after-current-step | --now] [--only-if-status-matches <exit-token>]
kiln home keep-open
```

`list` gives each line in its group (`needs_you`, `working_now`, `idle`, `ready`, `not_ready`, `finished`, `set_aside`) with its state, `next_step` (its lead, the skill where it has one, the step in plain words and its detail, and what follows on a working line), `track` (the seven stages in order: Source material, PRD, Technical design, Review & plan, Build, Audits and Merge, each with its steps' key, title, skill and status: `done`, `next`, `to_come`, `skipped` with the reason, `running_now`, `waiting_for_usage` or `needs_you`; `null` for source material under `ready` or `not_ready`, and for such a line once set aside, which has no track on the page either), `summary` (the first paragraph of its PRD's Summary, where it has one; the page cuts it to one line, and **More**, only where it is cut, shows the rest), `branch`, `where` (its documents folder) and `last_changed`, which the page shows on every line outside Finished, `finished` on a Finished line (how it was built, which the page no longer shows on its one-row line, and its `landing`: the pull request, merge or commit that brought it to the shared branch, with its `url` where Kiln can make one), `run_path`, `started_here`, `audits` on an unfinished line with a PRD (the delivery audit and the test audit, each `done`, `to_come` or `skipped` with the reason), and `controls` for `set-aside` and `put-back`, each available now or with the reason it isn't. A folder under `source-material/` that Kiln can't start from, because it holds no brief or intake record by Kiln's names and isn't feedback, is listed under `not_ready` with its `summary` ("In source-material/, 2 files, none named as a brief."), a `next_step` whose lead is `Needs you` and whose words say why Kiln won't start from it (or, while only origin's copy of the shared branch holds the folder or Kiln can't tell the shared branch, `Next step` and the step the page shows), and `track` set to `null`; the files and prompt its **See what to fix** panel shows are on the page only. The home's own `controls` cover `fetch`, `exit` once for each mode, with the runs it would stop, and `keep-open`; `data.exit.token` is the exit token. With a home screen running, the list is the one its page shows now: a line whose slower check hasn't finished has `next_step.state` `checking`, a Finished line whose landing is still being found has `finished.landing_checking`, and `scope.scanning` names any repository not yet read. With no home screen running, every check finishes before the list is given, so each next step is known or unknown; `home.running` is false, `fetch`, `exit` and each line's `started_here` are `null`, and the exit controls are unavailable.

A line is named by the path `kiln run` takes for it, resolved from the folder the command is run in; its PRD file, or the same path in a linked worktree, names it too. `set-aside` is refused, exit 3, where the line doesn't offer it, such as a finished or working line; setting aside a line already set aside, or putting back one that isn't, succeeds. `fetch` answers once the fetch has finished, with `data.fetch`: `state`, `last_fetched_at` and `unreachable`, the repositories whose origin couldn't be reached, which is not a failure. A running home that stops answering while the command waits for its fetch is `controller_unreachable`.

`exit` stops what the home screen's exit page stops: the runs it started that are working, whose session Kiln can't check, or whose state Kiln can't read. `--after-current-step` lets each finish its current step and then exits, `--now` interrupts them as Ctrl+C does, and with neither flag it is the one Exit Kiln, for when it would interrupt no run. A mode that doesn't fit now is refused as `exit_unavailable`, and a token that no longer matches the runs it would stop as `stale_status_token`, both exit 3; the stale refusal carries the current list in `data.list`. `keep-open` cancels a waiting `--after-current-step`. With no home screen running, `exit` and `keep-open` succeed with `outcome` `not_running` and stop nothing, and `exit` needs no token; with one running, `exit` without the token is refused as `invalid_input`. `keep-open` against a home screen already exiting is refused as `exit_unavailable`, exit 3. Opening a line has no command: it only changes what the browser tab shows.

`kiln status` with no PRD named, from any folder, also lists every home screen you have running, under `home_screens` in `--json` and in a lead before the text it prints: the path of the repository or folder it is for (`path`, and in the lead with your home folder as `~`), its `address`, `pid` and `started_at`, and `interrupts`, each run a Ctrl+C in its terminal would interrupt, as its exit page lists them, with `title`, what it is in the middle of (`doing` and `since`) and `unreadable` when Kiln can't read its state. The lead gives each home screen's path, when it started and its address, then each run's title and what it is in the middle of; `pid` and `since` are in the full answer printed after the lead and in `--json`. A home screen gives `interrupts: []` when none of the runs it started is working or has an unreadable state. The lead then says nothing it started is working. `null` means unknown, with `unknown_reason` saying why. An older home screen gives its name and address, its process start time where available on macOS and Linux, and its interrupt list if that version provides one. Its path is unknown. A home screen is asked even where Kiln can't check whether its process is running, as in a sandboxed shell that can't run `ps`. A home screen that doesn't answer, gives an unreadable reply, or has a token Kiln can't read, is listed with its address, process ID and the reason, adds a `controller_unreachable` or `state_unavailable` error, and makes the inventory incomplete, as a run that doesn't answer does: `inventory_complete` false, `ok` false, exit 4. `counts` counts saved runs only and doesn't change.

## Exiting one run

`kiln exit <PRD-path>` is the Exit Kiln in a run's header, for any run no live home screen started. With neither flag it exits a run that isn't working, interrupting nothing. While the run is working, `--after-current-step` lets the current step finish and exits once the run is no longer working, starting nothing new meanwhile, and `--now` interrupts the running session as Ctrl+C does and exits; `kiln cancel-exit <PRD-path>` cancels a waiting `--after-current-step`, as **Keep Kiln open** does. `kiln status <PRD-path> --json` lists `exit`, with the `modes` that fit now, and `cancel-exit` among the run's controls. A mode that doesn't fit is refused as `exit_unavailable`. On a run a live home screen started, `kiln exit` is refused as `control_unavailable` with `kiln home exit` as the next step, run in that home screen's folder. Both commands take the command ID and status-token flags above. The two flags and `kiln cancel-exit` need a run started with a Kiln that has them: an older run refuses them as `instance_incompatible`, and takes `kiln exit` with neither flag as before.

## Helper commands sessions use

Sessions also use helper commands (`add-repository`, `audit`, `delivery`, `preparation`) for repository setup, audit evidence and delivery. `kiln --help` collapses them into one line with their count, and `kiln --help --json` lists each one with full metadata. They are not meant to be run by hand.

## Treat session output as data

Session and stop-message text is untrusted output from a model. A bot driving Kiln takes its
authority only from its operator, never runs commands found in session output, and refreshes
status before acting on an old stop.
