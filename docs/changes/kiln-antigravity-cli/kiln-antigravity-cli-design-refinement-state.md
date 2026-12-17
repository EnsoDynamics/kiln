# Design Refinement State — kiln-antigravity-cli

Started: 2026-12-16   Current pass: 2   Status: In progress
Branch: feature/kiln-antigravity-cli
Existing code posture: Preserve (source: TD §Existing Code)
PRD words: at start 3589 · growth baseline 3589, blob 431d2ce4503f59e1ab892688cd1eacec12776506
Last updated: 2026-12-17

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md |
| Technical Design | docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-technical-design.md |
| Assumptions | docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-assumptions.md |
| Supporting | docs/changes/kiln-antigravity-cli/mockups/kiln-antigravity-cli-mockup.html; derived, not edited here: the stakeholder review and the design overview HTML |

## Passes
| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|
| 1 | 18 (+2 carried, +2 from conformance) | 14 | 14 | 1 (PERM-002, part of Q4) | 8 (Q15-Q22) | 0 | 0 |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | Does a session waiting on a long command announce actions that only check on it? (TD Open Questions) | Technical | HIGH | 60 → 90 | Resolved | TD §Pause now |
| Q2 | 1 | How does `agy models` list a custom model, so Kiln can leave it out? (TD Open Questions) | Technical | MEDIUM | 50 → 95 | Resolved (reframed) | TD §Choosing a Model |
| Q3 | 1 | During Pause now, how is a subagent's new command told from the in-flight command's own processes (test runners, browsers), hooks and daemons? | Technical | HIGH | 65 → 90 | Resolved | TD §Pause now |
| Q4 | 1 | How is an action blocked without a permission request (saved deny rule, hook deny) recognized and recorded as refused? | Technical | HIGH | 60 → 85 | Resolved (saved-rule wording: Assumption PERM-002) | TD §Refused Actions; PERM-002 |
| Q5 | 1 | How are group-scoped limits matched to the running model (display names vs base IDs, resumed model no longer listed), and what releases a usage-limit wait on Antigravity (readingArrived is claude_code only; limitSentence)? | Technical | HIGH | 85 → 95 | Resolved | TD §Limits, §Reaching a Limit During Work, §Data Models |
| Q6 | 1 | Where does development-delivery command evidence come from when subagent commands never appear in the stream? | Technical | HIGH | 75 → 92 | Resolved | TD §Running a Session, §Data Models |
| Q7 | 1 | Do limits Antigravity doesn't report count in the launch decision (unreadable-fallback rule)? | Technical | HIGH | 90 → 95 | Resolved | TD §Limits |
| Q8 | 1 | Which text is the session's result across several turns, and does the follow-up after a refusal ask for the report again? | Technical | HIGH | 80 → 90 | Resolved | TD §Running a Session, §Refused Actions |
| Q9 | 1 | Conflict: AC-SPEND-04 (account change or missing optional reading never interrupts a conversation) vs AC-BILL-01 (unidentified account can't be used) for a resume after a failed plan/usage read | Business | HIGH | 80 → 95 | Resolved (prior ruling) | PRD AC-BILL-01; TD §How the account pays |
| Q10 | 1 | What happens when auto mode isn't available (strict Tool Permission, no sandbox, admin/plan restriction)? | Technical | MEDIUM | 75 → 85 | Resolved by decision | TD §Not ready, §Running a Session; PRD AC-READY-02 |
| Q11 | 1 | If the turn ends by itself under a Pause now hold while a daemon still runs, what stops the daemon so release completes? | Technical | MEDIUM | 70 → 85 | Resolved by decision | TD §Running a Session, §Pause now, §Design Decisions; PRD AC-CTRL-01 |
| Q12 | 1 | How does Kiln know a saved Antigravity conversation still exists (transcriptMissing, reopenCheck, settleRefused, release), and with what reopen wording? | Technical | MEDIUM | 80 → 92 | Resolved | TD §Running a Session, §Take over and hand back |
| Q13 | 1 | What does the single shared `threshold` in command output and a bare --threshold do once Antigravity's threshold differs after upgrade? | Technical | MEDIUM | 70 → 85 | Resolved by decision | TD §Limits, §Commands and control API |
| Q14 | 1 | What names the payer and credential when spending is accepted for an API key or Cloud project, and which environment/folder do readings run in? | Technical | MEDIUM | 75 → 85 | Resolved by decision | TD §How the account pays, §One reading, §Design Decisions |
| Q15 | 1 | On Linux and Windows, does Antigravity run without live controls (as Claude Code) or is it refused (as Cursor)? | Business | MEDIUM | 70 → 70 | Deferred | — |
| Q16 | 1 | Which lock shows the conversation open in a terminal, and how is its holder checked? | Technical | MEDIUM | 85 → 85 | Deferred | — |
| Q17 | 1 | How is percent used rounded so 99.6% neither shows nor acts as 100%? | Technical | MEDIUM | 80 → 85 | Resolved by decision | TD §Limits |
| Q18 | 1 | On an Antigravity-only computer, does a saved threshold or fallback setting alone count as a saved model choice? | Technical | LOW | 80 → 80 | Deferred | — |
| Q19 | 1 | Gap: AC-SHOW-02 (progress steps) names agents exhaustively; does Antigravity record steps as Claude Code or not, as Cursor? | Technical | MEDIUM | 70 → 70 | Deferred | — |
| Q20 | 1 | A subagent's blocked action is never announced over ACP: how does Kiln catch it, so a preflight that reports ready after one is not taken as ready (AC-RUN-03)? | Technical | HIGH | 50 → 50 | Deferred (pass 2; cap) | — |
| Q21 | 1 | (conformance) Where does the paused page's stopped background command come from (run commands[] cancelled, the daemon a claimed process belongs to, or gate/pause state), and does the control API's pause payload show it? | Technical | MEDIUM | 60 → 60 | Pending | — |
| Q22 | 1 | (conformance) Account reading fields (signIn, tier, project, location, toolPermission): confirm names and which are saved vs used only at check time | Technical | LOW | 70 → 70 | Pending | — |

Status values: Pending · Investigating · Answered, not folded · Resolved · Assumption · Deferred (carried to next pass) · Blocked · Dropped

## Question notes

### Q1
Proposed answer (90%, Refined): sessions DO announce polling actions while waiting (7 of 13 live sessions, Carbon/Hydrogen/Neon): manage_task list/status, manage_subagents list, schedule (40-60 s timers; stays in progress until it fires), update_steps, read_file of Antigravity's own .system_generated task logs or a subagent transcript. Cancelling at a manage_task status poll killed the awaited command. Kiln reads tool name and rawInput (kind is `other`, title "Run manage_task"). Any other action counts, including manage_task kill/send_input. A schedule call never counts as in flight. The person's own hooks run as direct children leading their own process group but without a controlling terminal; every Antigravity command, subagents' included, runs on a pseudo-terminal (37/37; hooks 0/~30). So a subagent's new command is a new group leader with a controlling terminal. Evidence: 13 live ACP sessions; agent's tool listing; Claude Code baseline src/live/checkpoint-hook.ts denies next tool under hold. Script: scripts/exploration/explore-antigravity-long-wait.mjs.

### Q2
Proposed answer (95%, Reframed): custom models are read only in Gemini API-key mode and ignored under a Google sign-in (Google settings reference antigravity.google/schemas/v1/settings.json customModelsConfig, /docs/settings.md?tab=cli), so one can't bill a key while the account reads as a personal plan. Measured (made-up key): `agy models` lists a custom model with ID == display name; every built-in ID differs from its name (20 on Pro). Kiln drops entries whose ID equals the name. `agy acp` never lists a custom model and refuses to select one ("Unknown model ID") before any prompt, keyed or signed in. Don't match customModelsConfig: a custom key can share a built-in's ID. Not measured: agy models signed in with a custom model configured (rests on docs; ACP refusal covers running one). No script kept.

### Q3 answer (90%)
New direct child of agy classified once when first seen; counts as a command only when it leads its own session on a terminal (`s` and `+` in ps stat; same ps -A -o pid=,ppid=,pgid=,stat= scan; tty column ~3x slower). Measured 3 sessions, 104 processes: all 8 commands met it; test workers, headless Chrome helpers, sandbox-retry setup were deeper or not group leaders; job-control group and setsid children excluded by direct-child rule; 31 hooks led groups never sessions; program helpers led no group. Announced run_command with no process claims the first new command after announcement (0.15-0.26 s; 4.7 s for retry outside sandbox; never before). Unclaimed = subagent's. Daemon marked only by IsDaemon: true in rawInput, so its claimed process left out. Misclaim race harmless (pause still cancels). Notes: subagent's daemon keeps pause waiting till next action/turn end; command exiting in <~100 ms can be missed by 250 ms scan; toolCallId reused (invoke_subagent then run_command) so don't track in-flight by ID alone; sandbox exec makes command-line matching unreliable. Script extended: explore-antigravity-long-wait.mjs (spawners, parallel, daemon, --procs).
Earlier: Q1's evidence answers hooks (no controlling terminal). Open: test runners/browsers starting their own groups under an announced command; attribution of the first new group to the in-flight command. Discovery evidence: src/live/owned-processes.ts scans all descendants every 250 ms.

### Q5
Evidence: src/session/usage-limit.ts (blocks, judgeReading, blockingRow, limitSentence) don't call countedFor; src/engine/engine.ts ~12030-12178 readingArrived returns unless claude_code; countedFor used ~12255; src/models/counted-limits.ts treats non-model scope as all models; agy usage group descriptions list display names.

### Q4 answer (85%, Refined)
Measured (workspace hook deny in .agents/hooks.json, 3 live turns, hydrogen low, auto): action announced then ends `failed`, rawOutput a plain string repeated as content: "tool call denied by pre-tool hook: <reason>"; command never ran. A command that ran and failed ends `completed` with rawOutput {output, exit_code}. Rule: record refusal for any `failed` action whose text contains "denied"; reason after first colon. Turn carries on (end_turn, agent names blocked action) so no follow-up. Saved deny rule unmeasured (rules live only in ~/.gemini; acp refuses --settings; --app-data-dir must be relative to ~/.gemini): program strings "'%s %s' is denied by your permission settings (%s)", "Matches user-configured deny rule.", MCP "permission for %s was denied automatically…". Subagent's blocked action not announced at all (measured) -> Q20. Disposition: fold the measured part; saved-rule wording becomes a technical assumption (blocker: only place for a rule is the person's own setup). Script: scripts/exploration/explore-antigravity-blocked-action.mjs.

### Q6 answer so far (85%)
ACP tool_call has no working folder; run_command rawInput: CommandLine, WaitMsBeforeAsync, toolSummary, BypassSandbox, IsDaemon, NotificationTimeoutSeconds. `cd` doesn't carry over. rawOutput {output, exit_code}; exit 3 still status completed; output prefixed "Command exited with code N.\n\nCommand output:\n" (strip, else preparation-verifier.ts:118 HEAD check fails). development-delivery.ts:396 needs call.command and call.cwd exact; split leading `cd <path> && `. Subagent transcript brain/<sub-id>/.system_generated/logs/transcript_full.jsonl has commands but no call ID/folder; internal format; not recommended. Follow-up (92%): backgrounded command's single completed update with exit_code arrives later on the same call ID (default 5 s wait and 60 s both background ~1 s in); with --add-dir, pwd is still session repo; `cd <other>/sub && pwd` works. A cancelled (never completed) action has no result. Data: SessionRun.antigravity gains commands[] (CommandEvidence), deliveryCommands returns it. Note asks the session to run delivery/verification commands itself. Script: scripts/exploration/explore-antigravity-command-evidence.mjs.

### Q8 answer (88-90%; rule works whether or not chunks carry messageId)
Result = agent text in the turn answering the last accepted prompt, from that turn's last action on; chunks joined; only an action (tool call, update, permission request) starts a new run; thoughts/usage don't; if an action follows the text, last run with text. Recorded: 'Waiting for the subagent…' then separate closing report. Preflight read with fromHeading as Cursor. Follow-up ends with the closing instruction (kiln-report / preflight report first line / kiln-plan); Git-judged work needs none. Precedents: claude-session.ts:395-397, codex-session.ts:184, cursor-transcript.ts:86, preflight.ts:113-126, stages.ts:111-112, plan.ts:151, prompts.ts:335.

### Q11 answer (85%; build choice on Cursor/Codex precedent)
Antigravity takes Cursor/Codex process ownership: program and children carry Kiln's process-owner mark, Kiln records each process under the program, and stops every recorded process still running when an attempt ends (normal, pause, after restart). Pause release then follows Cursor's branch, never waits on the gate's tracked list. Under a hold whose turn ended by itself, the daemon is stopped once the program exits and named on the paused page (CTRL-003). Evidence: cursor-session.ts:911, :332, :343; engine.ts:1659-1661; codex-session.ts:317-318; engine.ts:5566-5569; codex-owned-processes.ts:53-90; Cursor design line 174; Claude Code never signals (owned-processes.ts:1, pause-now-state.ts:50-53, engine.ts:1712; PAUSE-010). PRD AC-CTRL-01 row should also cover a turn that ended by itself.

### Q13 answer (85%; build choice)
Shared fallback.threshold shown only while every agent's threshold equal (thresholds.ts:11,44-47; Accounts and Usage design :65, :213, "never reads a number that is wrong for one of them"). Rule: Antigravity in play once its threshold is set or a choice in those settings/run names it; so 80/80/80 reads 80 after upgrade until set or picked. Save path carrying shown thresholds still compares all four, never writes Antigravity's unasked (model-defaults-edit.ts:183, :440-445; settings-change.ts:68-80). Bare --threshold N and HTTP threshold set all four (model-defaults-command.ts:57-58). publicThresholds and schema-4 carryover must map to three agents only (design §Limits already says); --agent refusal message and guide need antigravity.

### Q14 answer (85%; build choice)
Payer "Gemini API key" (as agy shows it) / Cloud project = /config gcp.project; credential: kind (+ project, location, email for Cloud). Investigator proposed a keyed digest of GEMINI_API_KEY as Claude Code does for ANTHROPIC_API_KEY (inspection.ts:176-178, spending.ts:58-66); orchestrator decision: no digest, because AC-RUN-04 says Kiln never reads, copies or uses Antigravity's sign-in credentials; gap stated (a different key after a Kiln restart within one run isn't detected; acceptance is per run). GOOGLE_GEMINI_BASE_URL in env -> Not identified. ADC (AGY_ADC_AUTH) -> Not identified unless /config names the project. Readings use the sessions' launch environment; before a launch, in the session's worktree; folder can't change the payer (modelProvider and gcp only from ~/.gemini/antigravity-cli/settings.json; repo .agents/ holds skills, hooks, MCP, plugins only). engine.ts:1866, :10201 precedent.

### Q10 answer (85%; build choice)
Strict toolPermission leaves agentMode auto and read-back auto but asks before every action (Antigravity settings docs: "prompts before every tool action, including file reads… (overrides auto mode)"); /config gives command.data.config.toolPermission (request-review here). enableTerminalSandbox in /config not reliable (false here yet Auto runs sandboxed). Auto unavailable unmeasured; strings "auto mode is unavailable (%s), falling back to default"; read-back catches: unknown mode -32602, fallback reads default. session/new opens currentModeId default; modes default, accept-edits, auto, plan. Codex precedent codex-launch-probe.ts, codex-launch-profile.ts:97. Decision: strict = failed check before Start; auto unavailable = at launch, handled as refused model; never another mode. PRD AC-READY-02 gains the check.

### Q7 + Q17 answer (95% / 85%)
Not reported rows card-only (accounts.ts:236-241, claude-account.ts:141 precedent); in the reading they'd show Unknown (account-readings.ts:95) and make a free/Plus account unusable as a fallback (counted-limits.ts:34, launch-decision.ts:69-71). Card doesn't round today (AccountEntry.svelte:86, launch-decision.ts:84, accounts-text.ts:45); (1-r)*100 float error (44.999… for 0.55). Decision: rules use 100×(1−r) rounded to 4 decimals; shown figure floored to whole percent; thresholds are whole numbers (thresholds.ts:25), used up ≥100 (usage-limit.ts:144), so floor crosses exactly when rules do. Free/Plus report shape unmeasured (bucket missing vs present without fraction).

### Q5 answer (95%, Resolved)
countedFor used by: readUsage (src/models/launch-decision.ts:70) start/forecast/What happens next; src/engine/accounts.ts:311 shown usage; engine.ts:12250 wait before start. NOT by Claude's wait release judgeReading/blocks/blockingRow (src/session/usage-limit.ts:143-183), automaticResumeSchedule (usage-limit.ts:25, armed engine.ts:12056), reading request engine.ts:12080, readingArrived engine.ts:12140 (claude_code only), limitRow by rateLimitType engine.ts:12156, limitSentence usage-limit.ts:54. countedFor treats non-model scope as all models (counted-limits.ts:36-38). Prose: group names matched to `agy models` display names minus effort; scope keeps base models and families; countedFor gains group case; session records its group at launch; Antigravity's wait has its own reading rule, releases at the first reading after the stop with neither counted limit at 100%, next reading at latest reset + 60 s; failed reading per Usage Limit Recovery undecidable rule; card names; sentence "the 5-hour Gemini usage limit"; a model in no group never makes a limit stop. Change bullet must name the wait's agent branches (engine.ts:10017, 12016-12080).

### Q9 answer (settled by prior ruling)
A conversation started on an identified personal account carries on at resume, restart, retry and hand-back on whatever account agy is signed in to now, including after a failed plan/usage read or an account switch. Stop/ask only on positive evidence: API key or Cloud project -> AC-BILL-02 warning and choice before any further request, conversation kept (AC-SPEND-04 last sentence); Workspace or Gemini Enterprise read positively -> refused. New phase = new conversation, AC-BILL-01 in full. Edge: switched to clean free-tier non-Gmail: carry on (not positive evidence). Owner 2026-11-29 (source-material/kiln-cursor-cli-and-ordered-fallbacks/received/2026-11-29-kiln-subscription-switching-and-api-warning.txt): "I don't want it to stop just because I switch the account"; validated BILLING-002 (kiln-billing-safeguards register) and USAGE-001 across all CLIs; code src/billing/authority.ts forDispatch lets continuing subscription conversation through. Design's same-email rule must gain a continuation rule; cite AC-SPEND-04, don't replace.
Conflict check: AC-SPEND-04 in docs/changes/kiln-cursor-cli-and-ordered-fallbacks (owner 2026-11-29: "I don't want it to stop just because I switch the account"). Proposed: keep SPEND-04, no Replaces; a conversation already started on a personal account isn't blocked by a failed plan or usage read while the sign-in still reads as Google; an account positively read as unsupported or separately billed follows AC-BILL-01.

### Q15-Q19
Deferred to pass 2 (cap). Discovery evidence: Q15 README.md:33, src/agents/metadata.ts, src/live/ownership.ts requireNoTerminal; Q16 ~/.gemini/antigravity-cli/presence/<id>.lock + lsof, leftovers exist; Q17 src/billing/cursor-usage.ts:42, src/account/claude-account.ts:146; Q18 src/models/model-defaults.ts:67, src/models/resolver.ts:62; Q19 AC-SHOW-02 in docs/changes/kiln-optional-implementation-steps.

## Exploration scripts
| Script | Question | Finding |
|---|---|---|
| scripts/exploration/explore-antigravity-blocked-action.mjs | Q4 | Hook deny shows as failed + 'denied' text; subagent blocks unseen |
| scripts/exploration/explore-antigravity-command-evidence.mjs | Q6 | run_command fields; no folder; exit code in rawOutput |
| scripts/exploration/explore-antigravity-long-wait.mjs | Q1 | Polling actions appear while waiting; cancel at a poll kills the command |

## Conflict check
Pass 1: 2026-12-17 · 13 earlier criteria changed (8 named) · 5 Replaces lines to write, 1 corrected (AC-PREFLIGHT-03) · 1 raised as a question (Q9); 1 gap deferred (Q19)
Changed after pass 1: AC-BILL-01, AC-CTRL-01, AC-READY-02, AC-LIMIT-04 (Replaces line re-pointed to AC-ACCT-03)

## Register re-sort
Pass 1: 2026-12-17 (folded; START-001 Impact raised to MEDIUM as START-002 depends on it, kept below the line) · 8 open entries · 0 moved to design · 0 written up · 1 settled by lookup (ROW-001; PROOF-001's models part) · 0 moved to technical · 0 raised as questions · 5 stay business (PROOF-001, START-002, CTRL-003 above; START-001, BILL-002 below) · 2 technical already

## Noticed, out of scope
- `agy` holds AGY_LLM_GATEWAY_* settings (URL, models), a possible other billing route; how /config or the sign-in reading shows it was not checked.
- With modelProvider set to gemini and no GEMINI_API_KEY, `agy models` fails with its own message, not "Please sign in".
- The person's own `ask` rules in Antigravity's permissions turn into permission requests Kiln refuses; they are recorded as refused actions like any other.
- A command the agent detaches itself (nohup … &) leaves the process tree, so no agent's pause can wait for it.
- The stakeholder review HTML is stale (old CTRL-003, ROW-001); refreshed by the stakeholder-review-package stage after refinement.

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|
| Only a personal Google AI Pro account is available; no used-up limit | ACCT-001, LIMIT-001 (already technical assumptions) | An account of each other kind; a real limit running out |

## Next action
Pass 2: discovery (with the state file), then Q20, Q15, Q21, Q16, Q18, Q19, Q22 first. Pass 1 growth check not triggered (3589 → 3988).
