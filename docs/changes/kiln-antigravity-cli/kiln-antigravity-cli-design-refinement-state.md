# Design Refinement State — kiln-antigravity-cli

Started: 2026-12-16   Current pass: 4   Status: In progress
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
| 2 | 8 (+1 from investigation, +2 from conformance) | 12 | 12 | 0 | 5 (Q22, Q27, Q30, Q31, Q32) | 0 | 1 (Q33) |
| 3 | 6 (+3 from investigation, +4 from conformance) | 12 | 12 | 0 | 2 (Q41, Q42) | 0 | 0 |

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
| Q15 | 1 | On Linux and Windows, does Antigravity run without live controls (as Claude Code) or is it refused (as Cursor)? | Business | MEDIUM | 70 → 92 | Resolved (prior ruling) | TD §Existing Code, §Integration Points |
| Q16 | 1 | Which lock shows the conversation open in a terminal, and how is its holder checked? | Technical | MEDIUM | 85 → 97 | Resolved | TD §Take over and hand back |
| Q17 | 1 | How is percent used rounded so 99.6% neither shows nor acts as 100%? | Technical | MEDIUM | 80 → 85 | Resolved by decision | TD §Limits |
| Q18 | 1 | On an Antigravity-only computer, does a saved threshold or fallback setting alone count as a saved model choice? | Technical | LOW | 80 → 90 | Resolved | TD §Choosing a Model |
| Q19 | 1 | Gap: AC-SHOW-02 (progress steps) names agents exhaustively; does Antigravity record steps as Claude Code or not, as Cursor? | Technical | MEDIUM | 70 → 92 | Resolved | TD §Running a Session; PRD AC-RUN-05 (Replaces AC-SHOW-02) |
| Q20 | 1 | A subagent's blocked action is never announced over ACP: how does Kiln catch it, so a preflight that reports ready after one is not taken as ready (AC-RUN-03)? | Technical | HIGH | 50 → 85 | Resolved by decision | TD §Refused Actions, §Running a Session; PRD AC-RUN-03 |
| Q21 | 1 | (conformance) Where does the paused page's stopped background command come from (run commands[] cancelled, the daemon a claimed process belongs to, or gate/pause state), and does the control API's pause payload show it? | Technical | MEDIUM | 60 → 85 | Resolved by decision | TD §Pause now, §Data Models, §Interfaces |
| Q22 | 1 | (conformance) Account reading fields (signIn, tier, project, location, toolPermission): confirm names and which are saved vs used only at check time | Technical | LOW | 70 → 90 | Resolved | TD §Data Models, §One reading, §How the account pays |
| Q23 | 2 | §Pause now step 3 cancels at any new action, so a subagent's new command would cut off a foreground command the agent is waiting on, contradicting 'a long test run the agent is waiting on finishes'; commands also move to the background after ~5 s. What exactly is waited for, and what triggers the cancel? | Technical | HIGH | 50 → 85 | Resolved by decision | TD §Pause now |
| Q24 | 2 | How does Antigravity's limit wait schedule its next reading when a counted limit is at 100% with no reset time, or its reset has passed but it still reads 100%? | Technical | HIGH | 70 → 93 | Resolved | TD §Reaching a Limit During Work |
| Q25 | 2 | Does a session/resume error caused by being signed out (or quota) count as "can't be reopened"? | Technical | MEDIUM | 70 → 90 | Resolved | TD §Running a Session, §Interfaces |
| Q26 | 2 | Which Antigravity failures follow AC-AGENT-04 compatibility notices (feature unavailable, run carries on), and does dropping a run_command with unknown fields contradict AC-AGENT-07? | Technical | MEDIUM | 70 → 85 | Resolved by decision | TD §Running a Session, §Data Models, §Existing Code |
| Q27 | 2 | For a refused permission request, which fields give the action text and reason, and what makes two refusals "the same action"? | Technical | LOW | 70 → 90 | Resolved | TD §Refused Actions, §Interfaces, §Data Models |
| Q28 | 2 | Which wrapper/switch: cmux's `agy` wrapper and CMUX_ANTIGRAVITY_HOOKS_DISABLED=1, set on every agy process Kiln starts | Technical | MEDIUM | 80 → 90 | Resolved | TD §Running a Session |
| Q29 | 2 | Does loading a schema 5 settings file write Antigravity's threshold (it mustn't: an absent entry reads 95; "set" = present) | Technical | MEDIUM | 85 → 90 | Resolved | TD §Choosing a Model, §Limits, §Data Models |
| Q30 | 2 | Is the 'denied' text test case-insensitive, and is a false positive (OS "Permission denied") accepted? | Technical | LOW | 75 → 90 | Resolved | TD §Refused Actions |
| Q31 | 2 | Data Models omissions: SessionRun.antigravity processOwner, ownedProcesses[]; session resumeError? | Technical | LOW | 85 → 92 | Resolved | TD §Data Models, §Existing Code, §Running a Session |
| Q32 | 2 | (conformance) A pause marks every unsettled top-level action as stopped and names it 'running in the background', including an action announced at the cancel that never ran (second command, a file edit): limit to commands that ran, or say how the others show | Technical | MEDIUM | 60 → 90 | Resolved | TD §Pause now, §Data Models |
| Q33 | 2 | (conformance) Does the subagent preflight stop need a register entry? | Business | LOW | — | Dropped (it is now a PRD statement, AC-RUN-03, following from 'Kiln can't take its word'; no open business choice) | PRD AC-RUN-03 |
| Q34 | 3 | Which actions count as handing work to a subagent for the preflight stop (invoke_subagent only, or also browser_subagent, send_message to a subagent)? | Technical | MEDIUM | 65 → 90 | Resolved | TD §Running a Session, §Refused Actions |
| Q35 | 3 | A message replaces the turn under way: what keeps the phase going after the agent answers it (note clause as Cursor's live instruction)? | Technical | MEDIUM | 65 → 90 | Resolved | TD §Running a Session (note), §Send a message |
| Q36 | 3 | How many unsettled messages may wait on an Antigravity session (design cites Claude Code's limit but describes Cursor's one-at-a-time), and what does a message whose turn is replaced before output show? | Technical | MEDIUM | 70 → 92 | Resolved | TD §Send a message |
| Q37 | 3 | A session launched with no known limit group (usage unreadable): can a later reading place it? | Technical | MEDIUM | 75 → 90 | Resolved | TD §Reaching a Limit During Work, §Data Models |
| Q38 | 3 | Where does AC-CTRL-03's open-terminal check run: hand-back on macOS only, or every resume (would block every off-macOS resume)? | Technical | MEDIUM | 75 → 90 | Resolved | TD §Two controllers, §Existing Code |
| Q39 | 3 | Which Antigravity events count as "a model response" for start line, conversation begun, refused-again and sleep checks? | Technical | LOW | 80 → 90 | Resolved | TD §Running a Session, §Interfaces |
| Q40 | 3 | (from Q39 investigation) Antigravity's rule for "the conversation began" (stopped-phase.ts:13-26), which decides resume vs fresh launch (AC-PICK-07) | Technical | MEDIUM | 70 → 90 | Resolved | TD §Running a Session, §Existing Code |
| Q41 | 3 | (from Q36 investigation) A turn replaced by a person's message after a refused request: does Kiln still send the refusal follow-up (which would replace the message's turn), or does the message's turn take its place? | Technical | MEDIUM | 60 → 60 | Deferred | — |
| Q42 | 3 | (from Q34/Q35 investigation) `ask_question` is offered over ACP: how does it arrive, can it hold an unattended session open, and how does Kiln answer it? | Technical | MEDIUM | 50 → 50 | Deferred | — |
| Q43 | 3 | (conformance) Messages one at a time (Q36) contradicts AC-CTRL-02 "follow the rules for Claude Code's" (32 waiting) and CTRL-001 allows only CTRL-003 as a difference: Kiln queues further messages and writes the next once the last reads Received, or raise an assumption (as Cursor's CONTROL-003)? | Business | MEDIUM | 60 → 60 | Pending | — |
| Q44 | 3 | (conformance) `stop.refusedActions[]` API shape lacks the `tool` refusal records now carry | Technical | LOW | 80 → 80 | Pending | — |
| Q45 | 3 | (conformance) A failed terminal check (lsof error) shows "Exit Antigravity CLI, then press Resume.", misleading when no terminal holds it | Technical | LOW | 75 → 75 | Pending | — |
| Q46 | 3 | (conformance) "Received at the first agent output or new action" vs the new model-response list: does a thought or plan mark a message Received? | Technical | LOW | 80 → 80 | Pending | — |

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

### Q26 answer (85%; build choice)
No-record rule for unknown run_command fields doesn't contradict AC-AGENT-07 (Codex precedent: readiness design row 45, codex-evidence.ts:396-402) but needs an AC-AGENT-04 notice: new feature "Antigravity CLI command evidence" (antigravity_commands) with the agy version from initialize; detail names the field; evidence stays on for other commands; a later read on another version clears it unless it writes its own, as Codex. Missing ACP capability, /skills unreadable, non-JSON-RPC stay failed checks/sessions (Codex PowerShell precedent row 47). Don't reuse live_messages/takeover (clearNoticeForOtherVersion compatibility-notices.ts:25 ignores agent; liveNotice hard-codes claude_code). Data: CompatibilityFeature gains antigravity_commands; SessionRun.antigravity gains version. Update featureNames (compatibility-notices.ts:7) and prompts/kiln-command-contracts.json:56. Out of scope: unrecognised -p command readings show unknown with no notice (toolPermission, /skills); read_file Path rename would silently drop steps (same for Claude); Cursor writes no notices.

### Q25 answer (90%)
Signed out: session/resume and session/new return ACP auth_required -32000 "Authentication required" before reading the conversation (measured with ADC sign-in, no credentials; Google path per string "Silent sign-in failed; session requests fail with auth_required…"). Match -32000 -> not-signed-in failure (AC-READY-01 sentence), conversation kept and reopenable. Any other error -> not reopenable. Signed-in unknown ID -32603 "Failed to read session <id>; retry, or load it with session/load" (protocol wording; don't show verbatim on the page). Precedent: engine.ts:10199-10205 sign-in read before launch/resume; 13513-13521. Quota on resume shows on the turn, not resume (changelog; inferred).

### Q16 answer (97%)
Lock = ~/.gemini/antigravity-cli/presence/<id>.lock; terminal session creates it on open, holds exclusive flock (shows as open descriptor; lsof doesn't report flocks on macOS), leaves zero-byte file on exit; taken at once even during first-run setup screen. agy acp never takes it (session/new, session/load). Check: lsof -t <file>; any PID = holder; exit 1 or missing file = none. 0.1-0.35 s. Binary: third_party/jetski/presence/lock_unix.go, tryLockExclusive, "presence: held by another process".

### Q24 answer (93%)
Readings every 5 min as other agents, plus once at latest reset among counted limits at 100% + 60 s while ahead; no-reset limit (Claude and GPT report none) counts as latest -> 5-min readings only; passed reset still at 100% not re-read. Waiting screen no-reset wording from ULR: "Kiln resumes this session by itself at the first reading that shows usage left." footer "Kiln reads again every 5 minutes". Fix line "longer wait when both are used up" -> "the later reset when both are used up, and none when either has no reset time". ULR design lines 42, 84, 88, 243; usage-limit.ts:31-43; claude-info.ts:21.

### Q19 answer (92%)
Antigravity has no skill tool; a session opens a skill with read_file of its SKILL.md (measured: kind read, rawInput {Path: absolute SKILL.md}). Record steps as Codex does (real-path match against the skill's file in the /skills list; first read in the main session starts a step). Subagent reads unseen, but invoke_subagent rawInput.Prompt carries the full prompt (measured) -> a reviewer sent to a path ending deliverable-review/SKILL.md or test-hardening/SKILL.md is the run-anyway sign, as Claude Code (Optional Implementation Steps design §Seeing a Step Run Anyway). Precedent: session-output.ts (Claude), codex-output.ts (Codex); Cursor none by scope (STEPS-005). PRD: Replaces in part AC-SHOW-02 in docs/changes/kiln-optional-implementation-steps/kiln-optional-implementation-steps-prd.md (Antigravity CLI is an agent where Kiln records a phase's progress steps, as Claude Code and Codex are; the rest remains).

### Q28/Q29 (from discovery evidence)
Q28: /Applications/cmux.app/Contents/Resources/bin/agy lines 134-152: inside cmux runs `cmux hooks agy install --yes` for anything but --help/--version and listed built-ins (agent, agents, changelog, help, install, mcp, models, plugin, plugins, mic-serve, remote-control, update); acp, usage, -p, login, conversations trigger it; then exec real agy; Homebrew launcher also execs (PID unchanged). Cursor precedent cursor-session.ts:343 (GROK_*_HOOKS_ENABLED=false). Q29: thresholds.ts:1-3, 31-33 (file holds only agents the person set); everyThreshold reads absent as 95; model-defaults.ts:68, 121-122. Reword TD "adds the threshold of 95"/"adds Antigravity's threshold": nothing written.
Pass 2 discovery out of scope: agy shared CLI server (cli-server.lock) not observed under acp; subagents may run another model (gemini-flash-worker-agy), Claude Haiku subagents precedent; non-JSON stdout line ends attempt (Homebrew sets AGY_CLI_DISABLE_AUTO_UPDATE; others unmeasured); artifactReviewPolicy affects /plan mode only; AGY_ACCOUNT env consistent via launch env; queuedMessages is a terminal-UI setting.

### Q23 answer (85%; build choice)
At the hold Kiln notes what it waits for: every action announced and not completed (incl. backgrounded commands) and every subagent command then running; never schedule timers or daemons; nothing added after the hold. Cancel at first of: nothing waited for still running; the session announces an action that does more than check (agent moved on); a subagent starts a new command and none of the session's announced actions is still waited for. Measured (twomain, Hydrogen low, WaitMsBeforeAsync 10000): second command announced exactly 10.1 s after the first (agent blocked during wait window); while both ran in background the agent announced nothing until each completed; write_file only after both. Rewording: claim-race sentence (announcement after hold cancels by itself); "What the process check misses" subagent daemon wait. Risk: fan-out where hold falls between announcements stops the first (CTRL-003 wording covers it); same-response tool calls not observed.

### Q21 answer (85%; build choice)
Home is the live gate: Pause Now keeps each command's label in the gate and derives lastCommand at draw time (pause-now design :32, :113; pause-now-state.ts:26-31; live/pause-now.ts:12-40, 88-91; PausedHold.svelte:121; gate.ts:13-22; Cursor precedent cursor-session.ts:557, 586-590). Mark unsettled top-level actions stopped when the cancelled turn ends; at release before signalling, also mark any action whose claimed process is alive (daemon, or command left by a turn that ended itself). Subagent commands stopped but not named. Card: "Kiln stopped after {last command} finished. It also stopped {a}[ and {b}], which [was/were] running in the background. Nothing is running." / "Kiln stopped before Antigravity's next command." Data: Gate operation gains stopped?: true, process?: { pid, startTime }. Interfaces: pauseNow.stoppedCommands?[]: { tool, input? } oldest first; kiln status text stays "Paused." Note: stopCodexOwnedProcesses returns nothing, so check claimed processes before signalling.

### Q20 answer (85%; build choice)
invoke_subagent call reaches the stream (update completed 0.4 s later, no output); subagent's report reaches the main agent as a system message. Subagent log records the block ({"status":"ERROR","error":"tool call denied by pre-tool hook: …"}) and sub-id ties via main conversation's subagents/<sub-id>.json, but internal format -> rejected. Decision: the note tells a preflight session to run every check itself, without subagents; a preflight that reports ready after announcing any invoke_subagent stops with refused_actions and the item "Antigravity CLI ran part of this preflight in a subagent, so Kiln can't tell whether any of its actions were refused." Blocks without a request unlikely in a preflight (hooks/deny rules only if person/project adds them; build-preflight skill's "in parallel" means commands). PRD AC-RUN-03 and its AC-PREFLIGHT-02 parenthesis need the clause.

### Q15 answer (settled by prior ruling, 92%)
Runs off macOS as Claude Code and Codex do, without message/Pause now/takeover; existing reason text names Antigravity too; validation page marks Linux and Windows not tested; README line unchanged. PLAT-002 (docs/prds/kiln-v1/assumptions.md:317, 2026-10-25: "Windows and Linux should definitely build okay. We're just not going to try running them"); Codex AC-COMPAT-02 "best efforts"; public release AC-SYNC-01. Cursor blocked for a technical reason (tmux; metadata.ts:247). Antigravity uses no tmux. Windows leftover cleanup relies on Job Objects (codex-owned-processes.ts:26-28): validation page should say so. agy ships for macOS, Linux, Windows.

### Q15-Q19
Deferred to pass 2 (cap). Discovery evidence: Q15 README.md:33, src/agents/metadata.ts, src/live/ownership.ts requireNoTerminal; Q16 ~/.gemini/antigravity-cli/presence/<id>.lock + lsof, leftovers exist; Q17 src/billing/cursor-usage.ts:42, src/account/claude-account.ts:146; Q18 src/models/model-defaults.ts:67, src/models/resolver.ts:62; Q19 AC-SHOW-02 in docs/changes/kiln-optional-implementation-steps.

### Q32 (pass 3, answered)
Proposed answer: a run_command is named stopped only if announced before the stop, it claimed a process, and the cancelled turn left it unsettled or failed; at release also mark any action whose claimed process still lives. Not named: the action whose announcement triggered the cancel, a command with no process, a file edit, schedule/check/subagent calls, subagent commands. Last command = newest completed action that does more than check. Accepted <1 s races. Gate operation: "only a command with one can be named as stopped". Evidence: AC-CTRL-01; src/engine/pause-now-state.ts:26; process appears 0.15–4.7 s after announcement.

### Q31 (pass 3, answered)
Proposed answer: SessionRun.antigravity gains processOwner, ownedProcesses?[] (as Cursor/Codex); SessionRecord.antigravity gains resumeError? and skills[] (as Cursor). Existing code: codex-owned-processes.ts reads run.codex ?? run.cursor; engine restart cleanup handles only Cursor (~5564); snapshot shows only codex resumeError (snapshot.ts:159).

### Q22 (pass 3, answered)
Proposed answer: AgentAccount gains accountKind, authMethod, project?, location?, aiCredits? (credits is Codex's WorkspaceCredits[]; kind is the limit kind); reading time from AccountAttempt.at; models from MetadataState.models; tier and toolPermission check-time only. Evidence: src/agents/metadata.ts:36,59; src/account/claude-account.ts:45; src/engine/account-readings.ts:44-51.

### Q27 (pass 3, answered, measured)
Proposed answer: record action = rawInput.CommandLine for run_command (also its title); other tools = tool name + first location's path. Requests carry no reason (params: sessionId, toolCall, options allow_once/reject_once, _meta.antigravity.autoReview escalated/default_fallback). After reject_once the same toolCallId ends failed with "user denied permission to run command: …" — belongs to the recorded refusal, no second record. Same action = same tool name + identical action text. Evidence: explore-antigravity-blocked-action.mjs perm/permnet scenarios. A forced push to a local bare remote ran with no request; only the https destination escalated.

### Q30 (pass 3, answered; orchestrator raised 85 → 90)
Proposed answer: case-insensitive; catches OS "permission denied" from read_file/write_file on mode-000 files (measured), accepted: it only turns a ready preflight into a stop, Mark complete stays. A tighter wording test is rejected: the deny rule's wording is unmeasured (PERM-002), and missing it would let a preflight through as ready (unsafe direction). Binary wording: "tool call denied by pre-tool hook", "is denied by your permission settings", "Matches user-configured deny rule.", "denied automatically", "User denied permission for", COMMAND_DENIED:, PERMISSION_DENIED:.

### Q36 (pass 3, answered)
Proposed answer: one message at a time as Cursor (a later prompt replaces the earlier turn); Message unavailable with "Antigravity CLI is still taking in your last message…" until Received; a message whose turn is cancelled/replaced before output is Delivery uncertain. Evidence: cursor design :107; engine.ts:1369, 1466; AC-MSG-01.

### Q37 (pass 3, answered)
Proposed answer: group recorded at launch; while null, the first later reading that places the base model records it (turn-end reading before the turn's verdict); then kept. Pattern: Claude's refusal account/label filled from first reading (engine.ts:12151-12163).

### Q38 (pass 3, answered; orchestrator verified 85 → 90)
Proposed answer: terminal check before every launch that reopens the conversation, as Cursor (cursor-session.ts:705 `if (resume) await requireNoCursorTerminal`); failure stops at Needs you; macOS only (ownership.ts:30 refuses elsewhere).

### Q39 (pass 3, answered)
Proposed answer (§Running a Session, after "What people see"): a model response = any of these arriving after the run's first session/prompt is sent: agent_message_chunk with text, agent_thought_chunk, plan, tool_call announcing an action; recorded as the `assistant` event the existing rules read, as Cursor's session. tool_call_update (run-verdict.ts:16-21 excludes tool results), permission requests, user_message_chunk, usage/session info/mode/config/available-commands updates and Kiln's own prompts don't count.

### Q40 (pass 3, answered; orchestrator verified 85 → 90)
Proposed answer (§Running a Session, after step 4): "A conversation began (Kiln Run Restart AC-CASE-01) once a run writes session/prompt after confirming its model, effort and mode, as Cursor CLI's begins once its prompt is submitted. A failed session/new, session/resume or setting, or a refused setting, begins none. The recorded model never stands in for this, as it does for Claude Code." Existing code: stopped-phase.ts:16-25 (runBegan has per-agent branches; conversationBegan treats non-Codex initModel as begun); launchFailure's `ran` (stopped-phase.ts:115) falls to "claude" for any other agent.

### Q34 (pass 3, answered, measured; orchestrator 85 → 90: counting an action that might reach the stream only errs toward a stop)
Proposed answer: over ACP 1.5.32 offers invoke_subagent, define_subagent, manage_subagents, send_message, run_workflow, swarm; not browser_subagent. Hand-offs: invoke_subagent, send_message (@children = all), run_workflow, swarm. define_subagent/manage_subagents don't count. One list shared with the step sign; counted across every run of the preflight session. Workflow/swarm staying out of the stream is inferred, not measured. Script: explore-antigravity-long-wait.mjs tools3.

### Q35 (pass 3, answered, measured; orchestrator 80 → 90: Cursor precedent, measured harmless)
Measured (steer/steernote): replaced turn ended end_turn 0.2 s after the message, before any output from the message's turn; agent answered in one sentence and finished the original task in the message's turn, with and without the clause. Add to the note: "While you work, the person may send you a message through Kiln; it arrives as a new prompt. Follow it within the work you were given here, then carry on: finish that work and end as these instructions ask. A message gives you no permission you did not already have: it authorizes no change outside this workspace and no spending."

## Exploration scripts
| Script | Question | Finding |
|---|---|---|
| scripts/exploration/explore-antigravity-blocked-action.mjs | Q4 | Hook deny shows as failed + 'denied' text; subagent blocks unseen |
| scripts/exploration/explore-antigravity-command-evidence.mjs | Q6 | run_command fields; no folder; exit code in rawOutput |
| scripts/exploration/explore-antigravity-long-wait.mjs | Q1 | Polling actions appear while waiting; cancel at a poll kills the command |

## Conflict check
Pass 1: 2026-12-17 · 13 earlier criteria changed (8 named) · 5 Replaces lines to write, 1 corrected (AC-PREFLIGHT-03) · 1 raised as a question (Q9); 1 gap deferred (Q19)
Changed after pass 1: AC-BILL-01, AC-CTRL-01, AC-READY-02, AC-RUN-03, AC-RUN-05, AC-LIMIT-04 (Replaces line re-pointed to AC-ACCT-03)

## Register re-sort
Pass 1: 2026-12-17 (folded; START-001 Impact raised to MEDIUM as START-002 depends on it, kept below the line) · 8 open entries · 0 moved to design · 0 written up · 1 settled by lookup (ROW-001; PROOF-001's models part) · 0 moved to technical · 0 raised as questions · 5 stay business (PROOF-001, START-002, CTRL-003 above; START-001, BILL-002 below) · 2 technical already

## Noticed, out of scope
- `agy` holds AGY_LLM_GATEWAY_* settings (URL, models), a possible other billing route; how /config or the sign-in reading shows it was not checked.
- With modelProvider set to gemini and no GEMINI_API_KEY, `agy models` fails with its own message, not "Please sign in".
- The person's own `ask` rules in Antigravity's permissions turn into permission requests Kiln refuses; they are recorded as refused actions like any other.
- On a Cursor-only computer, saving a threshold first counts as a saved choice (src/models/model-defaults.ts:67-69) and moves it to Claude Code and Codex rows that can't run there; Cursor's rule is left as it is (Preserve).
- A command the agent detaches itself (nohup … &) leaves the process tree, so no agent's pause can wait for it.
- The stakeholder review HTML is stale (old CTRL-003, ROW-001); refreshed by the stakeholder-review-package stage after refinement.
- (pass 3 discovery) No agent checks for an open terminal at a Needs you Resume, even after the person opened the stop's terminal command (all agents)
- (pass 3 discovery) A skill read with a shell `cat` instead of read_file isn't counted as a step start (only a missing step line)
- (pass 3 discovery) When both counted limits are used up, the design doesn't say which limit's name the stop shows
- (pass 3) A forced push to a local bare remote ran with no permission request; only the https destination escalated
- (pass 3) A run_command can start another agent CLI (e.g. `agy -p`), which no agent's Kiln sees as a subagent

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|
| Only a personal Google AI Pro account is available; no used-up limit | ACCT-001, LIMIT-001 (already technical assumptions) | An account of each other kind; a real limit running out |

## Next action
Pass 4: discovery (with the state file); Q43 (business: research with answer withheld), Q41, Q42, Q44, Q45, Q46 first. Pass 3 growth check not triggered (3589 → 4077, +488).
