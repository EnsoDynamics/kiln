# Design Refinement State — Kiln Accounts and Usage

Started: 2026-12-04   Current pass: 2   Status: In progress
Branch: develop
Existing code posture: Preserve (source: TD)
PRD words: at start 6138 · growth baseline 6138, blob 6b3a3cb943ac8a959ce03c321111ee1e19f43771 (reset by each growth check, and by a feedback amendment applied on a resume)
Last updated: 2026-12-04 23:50 EST
Pass 1 conformance: done (6 fixes; 2 candidates → Q19, Q20). Growth check: not triggered (6138 → ~6700).

## Documents
| Document | Path |
|---|---|
| PRD | docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md |
| Technical Design | docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-technical-design.md |
| Assumptions | docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-assumptions.md |
| Supporting | docs/changes/kiln-accounts-and-usage/mockups/ (12 HTML, approved as drawn); account and billing card code is on the unmerged Kiln Home Status and Navigation branch (verify there read-only) |

## Passes
| Pass | Surfaced (new) | Taken | Resolved | Assumptions | Deferred | Blocked | Dropped |
|---|---|---|---|---|---|---|---|
| 1 | 18 | 12 | 9 | 2 | 1 (+5 not taken) | 0 | 0 |

## Questions
| ID | Pass | Question (one line) | Type | Impact | Conf. start → now | Status | Landed in |
|---|---|---|---|---|---|---|---|
| Q1 | 1 | Billing `pending` is global, so reading an unneeded agent's billing would hold Start, the acceptance and continuations (authority.ts:77,95) — contradicts AC-READ-03 | Technical | HIGH | 85 → 92 | Resolved | TD §Account Readings, The schedule; §Design Decisions; §Existing Code |
| Q2 | 1 | Before Start, should the audits' choices and standings still show somewhere once the Audits line goes (Home Status AC-BILL-05, Cursor AC-ROUTE-05; TD Open Question 2)? | Business | HIGH | 50 → 70 | Assumption | MODELS-004; PRD AC-MODELS-03; TD §Model Defaults "The audits before Start" |
| Q3 | 1 | Where Cursor's one per-account reading lives and how it relates to inspectCursor's launch read (unused model "" is refused today) | Technical | MEDIUM | 70 → 90 | Resolved | TD §Account Readings Cursor CLI; §The Accounts Card Details |
| Q4 | 1 | Tags for an activity already started: plannedChoices gives no choices; take them from the saved launch decision? | Technical | MEDIUM | 70 → 90 | Resolved | TD §Design Decisions tag row; §The Accounts Card Tags and order |
| Q5 | 1 | Is a needed Cursor read on the 5-minute schedule with no page connected (timer skips Cursor today)? | Technical | MEDIUM | 70 → 90 | Resolved | TD §Account Readings The schedule; decision rows; Existing Code Kept |
| Q6 | 1 | With no Save bar, where a refused save (400/409/422/500) shows and what the control shows after | Technical | MEDIUM | 70 → 88 | Deferred | — |
| Q7 | 1 | What an entry limit's `scope` holds so the page computes a model's headline as the launch does | Technical | MEDIUM | 80 → 90 | Resolved | TD §Model Defaults picker; §Design Decisions marks row; §Snapshot limits[]; §Account Readings Cursor |
| Q8 | 1 | Can one full Refresh finish inside the control route's 35 s (reads are serial; Cursor tmux ~20 s)? | Technical | MEDIUM | 70 → 92 | Resolved | TD §Design Decisions The one Refresh; §Command line --refresh; §Snapshot reading?; §Accounts Card Refresh |
| Q9 | 1 | AC-NEXT-02 line when the next activity holds no position on this account, or no activity follows | Business | MEDIUM | 65 → 85 | Assumption | NEXT-001; PRD AC-NEXT-02; TD What happens next |
| Q10 | 1 | Under Always use fallbacks, before Start, which entry comes first and carries the next line | Business | LOW | 60 → 90 | Resolved | ROLE-002 (Written up); PRD AC-ACCT-02, AC-NEXT-02; TD Tags and order |
| Q11 | 1 | Models card thresholds vanish when a reading fails (entry.threshold only on read limits) vs AC-MODELS-01 | Technical | LOW | 80 → 92 | Resolved | TD §Model Defaults Models card; §Snapshot |
| Q12 | 1 | Usage Limit Recovery AC-LIMIT-01 labels limits as the account panel does; do AC-ACCT-03 labels change the wait screen Out of Scope keeps? | Technical | LOW | 70 → 95 | Resolved | TD §The Accounts Card Limit names; §Snapshot; Delivery |
| Q13 | 1 | Does an unused installed agent get an entry before its sign-in is known or when the read fails? | Technical | LOW | 70 → 70 | Deferred | — |
| Q14 | 1 | AC-NEXT-03 wording once the limit is back below the threshold while still on the fallback | Technical | LOW | 70 → 70 | Deferred | — |
| Q15 | 1 | Does `accounts.reading` show for scheduled and on-connect reads too, disabling Refresh? | Technical | LOW | 70 → 70 | Deferred | — |
| Q16 | 1 | Tags and order when one agent has two entries (two payers) | Technical | LOW | 75 → 75 | Deferred | — |
| Q18 | 1 | The 422 "change both sides in one save" (model-defaults-edit.ts:174) assumes a whole row is saved; with one-position cell saves (mockup 9) can a row's first choice move onto its fallback's agent at all? | Technical | MEDIUM | 50 → 50 | Pending | — |
| Q19 | 1 | Paused page's switch-accounts line goes on "the account the next activity will run on" (AC-ACCT-05), which can differ from the lead entry while an activity is in use — always the lead entry? | Technical | LOW | 60 → 60 | Pending | — |
| Q20 | 1 | Billing line keeping the last good on-demand setting after a failed read is only in the TD and mockup 10 A — does the PRD need it? | Technical | LOW | 70 → 70 | Pending | — |
| Q17 | 1 | `followsAgain` when the PRD already followed the defaults and the save changed nothing | Technical | LOW | 75 → 75 | Deferred | — |

## Question notes

### Q1
Proposed answer: `BillingAuthority.pending` counts only requests whose agent the run needs (`isNeeded`, checked at read time); a target's own view also reports its own in-flight request. Readers unchanged. Rejected: pending per target (a needed agent's view carries only its first route's billing; a reread of its second route would stop holding Start). Evidence: authority.ts:77,94,96; documents-found.ts:197; engine.ts:5137,2716 (Home Status branch).

### Q2
Proposed answer (~70%, business → assumption): before Start, Documents found's plan lists Delivery audit and Test audit rows with choices and standings (Home Status AC-BILL-05, Cursor AC-ROUTE-05), no Change (MODELS-003). Mockups stay as drawn. Other answer: Replaces lines dropping the standings before Start. Folded as MODELS-004 (below the line); also added Replaces in part on Phase Model Tiers AC-PICK-02.

### Q3
Proposed answer (85%): Cursor's account reading held by Cursor's agent reader beside inspectCursor, same passive checks; launch's fresh read parses the whole panel and replaces the reading when the account is unchanged; last finished attempt is the reading; a model's meter is its pool's row. Billing line for Cursor comes from the account reading (plan; on-demand off/on with limit; last good on-demand after a failure, mockup 10A); Details and separate-charge warning stay the card's. Evidence: authority.ts:58-59, metadata.ts:144, engine.ts:2258-2290, billing-cards.ts:42,107-118, cursor-usage.ts:11-32,63, cursor.ts:67-100, cards.ts:50. Follow-up → 90%: the billing line is new for EVERY agent (no code builds mockup 1's credits line; provider-terms.ts:25,31 only), so the line comes from each entry's account reading — plan, then credits or on-demand; Cursor on-demand off/on with limit whether or not used; after a failed attempt keep last good on-demand (10A); no good reading yet → says Kiln couldn't read it. Details and separate-charge warning stay the card's; unused Cursor's card stays billed Unknown. Drop the TD claim that the billing line is the card's "unchanged in content". Fold waits for Q2's writer.

### Q4
Proposed answer (85%): tags come from the subject's positions under the settings in force (`routesFor`, as preview and launch read them), not the saved launch decision (a started activity never moves to a fallback; AC-ACCT-02 "while"; mockup 10 D). Subject = Home Status's in-use activity (needsYou ?? waiting ?? current, else first unfinished; inUseAgent); its agent is In use now whatever its session state; with none, the next to start and its position 0 is First choice. plannedChoices stays as is (billing-cards relies on choices: []). Evidence (Home Status): engine.ts:1924,1829,2208,2248,2333-2360,2566; snapshot.ts:961; billing-cards.ts:17; records.ts:666. Follow-up → 90%: one_model and Never both empty the fallbacks (model-defaults.ts:102, engine.ts:2248). Subject wording: Needs you, else waiting, else the one Kiln is implementing (current exists only while implementing, snapshot.ts:891), else first unfinished; with none of the first three, incl. a run paused between activities, subject is next to start, no In use now, its position 0 is First choice. Fold waits for Q2's writer, after Q3.

### Q5
Proposed answer (90%): no schedule reads Cursor's usage today (metadata.ts:144,173-194; billing reads only via inspectCursor engine.ts:709 at start/choices/Start/launch/Refresh). Cursor's panel read joins the 5-min schedule only while a page is connected, needed or not; on connect, every account older than the interval (Cursor included) is read at once; Claude Code and Codex keep always-on schedule when needed; a launch takes its own fresh read. A wait whose fallback is Cursor can end on it from a scheduled reading only while a page is connected (fallbackEndsWait engine.ts:11074); with none, as today. Prose: replace first sentence of TD §Account Readings "The schedule"; decision-table rows "Cursor's usage reading" (while a page is connected, needed or not) and "When an account the run doesn't need is read" (connect clause covers Cursor even when needed). Fold waits after Q3, Q4.

### Q6
Proposed answer (88%; remaining gap is a build choice for case 4): controls disabled while a save is in flight (busy, as today). A refused cell keeps its editor open with the reason inside. Any other change (mode, fallback setting, one model, threshold, Use my defaults here, Restore) — control shows settings as last read; status line shows the reason in place of "Saved" until the next change or a view switch (AC-VIEW-08); Use my defaults here / Restore move from reasons.page to the status line. Only a 409 carrying `source` shows the unreadable-file notice; the older-Kiln 409 ("Close the older Kiln controller…", settings-transaction.ts:93) and 400/422/500/failed request are refusals as above; the revision 409 can't reach the page (no revision sent). Threshold being typed when leaving: invalid on the page → dropped, action goes ahead; valid → saved first; if refused, action stops, field shows saved value, status line the reason (alternative: go ahead and lose it silently). Evidence: ModelDefaults.svelte:119,149-152,174-181,193,203,260-306; api.ts:95; local-server.ts:522-540; model-defaults-edit.ts:215,222,224. Prose drafted for TD §Model Defaults after "Saving" ("A refused save"). Next pass: decide case 4 (Resolved by decision if confidence unchanged).

### Q7
Proposed answer (90%): server doesn't resolve scopes; snapshot copies the limit fields countedFor reads (scope, modelSlug, limitName) unchanged; page calls the same rule with agents[].models (same list the launch reads, snapshot.ts:2528-2530; engine.ts:2419). Cursor's model→pool mapping is part of the rule, from the model ID. Build constraint: launch-decision.ts value-imports AGENT_NAMES from records.ts (node:fs, node:crypto), so countedFor, the recorded-limit rule and Cursor's mapping move into a module with no value imports from file-access modules; launch decision calls them there. Cursor pool scope: { by: "pool", name: "cursor_models" | "other_models" }. Prose for TD §Model Defaults "The Accounts card and the picker", §Interfaces Snapshot limits[] line, §Account Readings Cursor. Residual: exact Cursor DecisionChoice.model string (toDecisionChoice) not traced.

### Q8
Proposed answer (85%): No — concurrency alone has no bound (step timeouts 5–120 s). kiln account --refresh runs the one Refresh and nothing after (drop the route's second refreshBilling, which rereads Cursor's terminal); every installed agent's reads start together; only billing for newly reachable routes waits for model lists; one Cursor terminal read per Refresh serves every Cursor target; route waits at most 30 s then answers from the snapshot; reads still running land later; needed agent unfinished → provider_unavailable; unneeded still reading → entry `reading: true`, failed → `failed`, never a command error (AC-READ-03); page's POST /api/metadata/refresh has no deadline. New snapshot field: entries[].reading?. Evidence: control/server.ts:84; engine.ts:2580; authority.ts:128-130; control/client.ts:51,245; local-server.ts:633; cursor.ts; cursor-usage.ts; cursor-catalog.ts; codex-metadata.ts:145; helper-process.ts:6; engine.ts:737. Follow-up → 92%: a needed agent with an earlier good reading would NOT be flagged at the deadline (reread sets only state.pending; control/server.ts:90 checks missing/error/limitsError/limitsObservedAt). Replace sentence: "An agent the run needs is named in a provider_unavailable error when its account or usage couldn't be read, or when its reread, or a billing read for one of its routes, is still running when the route answers. An earlier good reading still held never counts as read by this Refresh." Cursor's new account reading must feed this check. A second Refresh joins reads in flight (metadata.ts refresh(), BillingAuthority.refresh). Fold waits for Q7's writer.

### Q9
Proposed answer (85% a / 90% b; business → assumption): in both cases the line keeps only its first sentence ("Close to its threshold." / "Past its threshold.") and drops the what-happens-next clause. Rule: add the clause only when the next activity would start on this account if its limit were below its threshold. Evidence: AccountPanel.svelte:15 drops the forward advice during the last activity (PR); headsUp() engine.ts:2290 silent when nothing follows; AC-NEXT-02's two outcomes assume the next activity starts on this account; owner: "the very next thing you do could be on a different agent"; mockups 1, 4, 10 A/C only draw the matching case. Other answers: always name the next activity's agent (drop condition); or hide the line at the last activity (next absent). Fold waits for Q8's writer.

### Q10
Proposed answer (90%; ordering/tags are the designer's call the owner delegated, as ROLE-001 → written up, not an assumption): under Always (chooseRoute in src/models/ordered-route.ts launches Fallback 1 first, never drops back to the first choice), while nothing is running the entry the route preview picks for the next activity (normally Fallback 1, else Fallback 2) comes first, keeps its true tag, and carries the AC-NEXT-02 line; the first choice comes next, still First choice; then table order. The AC-NEXT-02 line goes on the entry of the account the activity runs on or will launch on (matches TD's switch-accounts line). Literal table would put a non-running first choice on top with a wrong-account close line, miss a Fallback 1 at 80%+, and reorder at Start. Owner: "the one in use first … the actively running one is obviously the most important"; mockup 10 E "Every phase runs on its fallback for now". Fold: PRD AC-ACCT-02/AC-NEXT-02, TD Tags and order / What happens next, validated row Written up. Waits for Q8's writer.

### Q11
Proposed answer (92%): Models card lists, at a threshold, each agent whose entry isn't Not used by this run and whose usage is read or unknown (not separate, not none = no account to read), once, in card order; the number from settings.models.fallback.thresholds, not entry.threshold (Accounts card stays per AC-NEXT-01). Snapshot's fallback.thresholds holds every agent Kiln can run, from the settings in force, with Kiln's 95 where unset. Evidence: PRD AC-MODELS-01 table row (~l.126), AC-NEXT-01, AC-PAY-01; mockups 3, 4, 10 A/E; Home Status view/src/lib/models.ts:121. Prose drafted for TD §Model Defaults "The Models card" and §Snapshot fallback line. Waits for Q8's writer.

### Q12
Proposed answer (95%): they share UsageLimit.label (claude-account.ts:154-163; wait screen engine.ts:10660-10665, snapshot.ts:1505-1550, LimitAccount.svelte:27,30; limitSentence usage-limit.ts:54-58 matches "5-hour window" exactly). Card names limits with its own map where accounts entries are built; readers' label and TYPE_LABELS unchanged, so the wait screen keeps today's wording; no PRD line needed. Claude: session "5-hour", weekly_all "Weekly", weekly_scoped "Weekly · <name>". Codex (today raw "<id> · primary", codex-metadata.ts:63): by window, durationMinutes 300 "5-hour", 10080 "Weekly", + " · <model>" when limitName/modelSlug; any other window keeps the reading's label (durations unverified live). Cursor pools "Cursor models"/"Other models". headline, next.limit, handedOver.limit use the same names; saved records keep theirs. Snapshot limits[].label = the card's name. Waits for the Q9–Q11 writer.

## Exploration scripts
| Script | Question | Finding |
|---|---|---|

## Conflict check
Pass 1: 2026-12-04 · 30 earlier criteria changed (19 already had Replaces lines) · 10 Replaces lines written (9 as proposed, item 9 split across AC-NAME-01 and AC-MODELS-02; items 3 and 8 narrowed to what the earlier criteria say) · 1 raised as a question (audits' choices before Start vs Home Status AC-BILL-05 / Cursor AC-ROUTE-05; merges with the design's Open Question 2)
Side note: Usage Limit Recovery AC-LIMIT-01 shows a limit "by the label the account panel has"; if AC-ACCT-03's labels are shared, the wait screen's wording changes while Out of Scope keeps that panel unchanged — candidate question.
Changed after pass 1: AC-MODELS-03 (audit rows before Start); AC-MODELS-03 / AC-PICK-02 Replaces line; AC-ACCT-02 (order, lead entry); AC-NEXT-02 (lead entry; NEXT-001 rule); AC-ACCT-02 (in-use subject wording); AC-ACCT-03 (limit names)

## Register re-sort
Pass 1: 2026-12-04 · 5 open entries · 0 moved to design · 0 written up · 2 settled by lookup (SCOPE-001, MODELS-003) · 0 moved to technical · 0 raised as Technical questions · 2 stay business (VIEW-005 above, THRESH-001 below the line); READ-001 stays technical. Folded.
Also raised: the design's Open Question 2 (audits' choices before Start show on no page, reversing Home Status AC-BILL-05) as a question for the pass.

## Noticed, out of scope
- inspectCursor accepts only Cursor's "Pro" plan; other plans read no usage (existing behavior).
- cursorAccount sets Cursor's nearLimit at 95% where other agents use 80%; entries recompute near at 80%.

## Blockers
| Blocker | Questions affected | What unblocks it |
|---|---|---|
| No Cursor account with the current two-pool panel (READ-001) | READ-001 | A Cursor account on the current plan layout |

## Next action
Pass 2: discovery (with state file), then Q6 (decide case 4), Q18, Q13–Q17, Q19, Q20 compete with new questions; backlog first.
