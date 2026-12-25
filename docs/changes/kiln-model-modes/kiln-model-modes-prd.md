# PRD: Kiln Model Modes

**Source:** Doug's requests and decisions, 2026-11-26, after using Kiln Phase Model Tiers: a way to run everything on one model, a way to keep a run off an account that needs sparing, a choice of where a change is saved, a clear way back from Model defaults, and a lighter model for the preflight.

**Changes:** [Kiln Phase Model Tiers](../kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md), which owns Model defaults, the fallback and each activity's model choice today.

**Assumptions:** [Kiln Model Modes assumptions](kiln-model-modes-assumptions.md)

**Review alongside:** the mockups of [Model defaults](mockups/kiln-model-modes-1-model-defaults.html), [one model for everything](mockups/kiln-model-modes-2-one-model-for-everything.html), [the fallback for everything](mockups/kiln-model-modes-3-fallback-for-everything.html), [a PRD with its own settings](mockups/kiln-model-modes-4-saved-for-this-prd-only.html), [Documents found](mockups/kiln-model-modes-5-documents-found.html), [Documents found with one model picked](mockups/kiln-model-modes-6-documents-found-one-model.html) and [other states](mockups/kiln-model-modes-7-other-states.html)

## Summary

Model defaults gains a second way to pick models. Beside the recommended model for each phase, which stays the default, a person can choose one model for everything.

The fallback gains a third setting. Besides never and "when usage is nearly out", it can be used for everything, which keeps a run off an account the person wants to spare while each phase still gets the fallback that fits its tier. The preflight and the pull request session get a row of their own, on a lighter setting than the audits.

Changes on the page are no longer saved as they are made. The person presses Save and chooses whether the change is for every PRD on the computer, which is the default, or for this PRD only. The page also gets a clear way back to the PRD it was opened from.

## Business Context

Kiln Phase Model Tiers lets Kiln pick a model for each phase from the phase's tier. Using it showed four gaps.

- **One model throughout.** A person who wants a whole PRD on one model has to change every phase by hand. That PRD left a single control out on purpose; in use, it is missed.
- **Sparing an account.** A person close to a weekly limit on one account, with days until it resets, wants Kiln to stay off that account now. The fallback only acts once usage reaches its threshold. Moving every phase to its fallback does what they want and keeps the match between tier and model: the stronger fallback for a demanding phase, the lighter one for the rest.
- **Where a change is saved.** Every change on Model defaults applied to every PRD at once and for good, which is wrong for a change meant to last a few days. The page also had no obvious way back. Its only button was Restore Kiln's defaults, so a person couldn't tell whether leaving would keep what they had changed.
- **The preflight's model.** The preflight and the pull request session run on the audits' model at high effort, which is more than a check before the run needs, and neither can be given a setting of its own.

This PRD uses the terms Kiln Phase Model Tiers defines: activity, tier, model choice, start and Model defaults. Two more recur below:

- The **mode** is which of the two ways of picking models is in force: the recommended model for each phase, or one model for everything.
- A PRD's **own settings** are a copy of everything on the Model defaults page, kept for that one PRD.

## Acceptance Criteria

### Choose between a model for each phase and one model for everything

Most people keep the recommended model for each phase. A person who wants one model throughout picks it once, in one place, and sees only the settings that go with the choice they made.

- [ ] **AC-MODE-01 — Model defaults offers two ways to pick models.** The page shows two choices, **Recommended model for each phase** and **One model for everything**. The first is selected until the person saves the other. Each shows its settings only while it is selected: the tier table and the fallback setting (AC-WHEN-01) under the first, and one agent, model family and effort under the second. The settings of the choice that isn't selected are kept, and return when it is selected again.
  - Replaces in part: AC-DEFAULT-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (the table and the fallback setting sit inside the recommended choice, beside a second choice; the rest remains).
  - Superseded in part by: AC-VIEW-07 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (for a PRD's own settings, the settings of the choice that isn't selected are not kept once a change for this PRD only returns the PRD to the defaults, so selecting that choice again shows the defaults' settings; the rest remains).
  - Superseded in part by: AC-NAME-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the name of the first choice; the rest remains).
  - Superseded in part by: AC-CHOOSE-06 in `docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md` (on a computer that has Antigravity CLI but neither Claude Code nor Codex, while no model choice is saved, One model for everything is the choice selected; the rest remains).
  - Superseded in part by: AC-MODELS-01 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the groups, the names of the choices, and one percentage for each provider the table names, not for each agent installed; the rest remains)
  - Superseded in part by: AC-MODELS-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (rows for work that is over stay in view beside the one model; the rest remains)

- [ ] **AC-MODE-02 — One model runs everything that hasn't started.** While One model for everything is in force, every activity that hasn't started and that the person hasn't changed runs on that one agent, model and effort: every phase whatever its tier, both audits, the preflight, the pull request session, and the merge and push sessions after delivery. The model is a family, resolved to its newest version as AC-DEFAULT-01 says. Until the person picks, the choice is Claude Code · Opus · high, or Codex · GPT Sol · high on a computer where Claude Code isn't installed. Each phase still shows its tier, and Change and Use the default work as AC-PICK-03 says, the default being the one model. Where Kiln says where a choice came from (AC-PICK-06), it names the one model.
  - Superseded in part by: AC-MODEL-07 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (first-use named selection on Cursor-only installations).
  - Superseded in part by: AC-CHOOSE-06 in `docs/changes/kiln-antigravity-cli/kiln-antigravity-cli-prd.md` (the one model Kiln starts with on a computer that has Antigravity CLI but neither Claude Code nor Codex; the rest remains).
  - Replaces in part: AC-DEFAULT-04, AC-PICK-01, AC-PICK-03, AC-PICK-06, AC-OTHER-01 and AC-TIER-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (while one model is in force, an activity the person hasn't changed runs on that model, not on its tier's or its row's first choice, a computer without Claude Code runs everything on the one model, not on each row's Fallback column choice, Use the default returns to it, Needs you names it as where the choice came from, and the Standard tag's explanation names it as where the model is set; the rest remains).
  - Superseded in part by: AC-PLAN-02 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (**Use the default** reads **Use the model from the Models tab** and stands in the row's editor; the rest remains)

- [ ] **AC-MODE-03 — One model has no fallback.** While One model for everything is in force, the fallback setting has no effect, whatever it says: Kiln launches no activity on a fallback, and checks, bills and shows only the agents the activities will run on (AC-AGENTS-01 to AC-AGENTS-03). At a usage limit the run waits and picks up again, as it does with the fallback set to Never.
  - Replaces in part: AC-FALLBACK-01, AC-FALLBACK-02, AC-AGENTS-01 and AC-AGENTS-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (while one model is in force, the fallback setting doesn't apply, no launch goes to a fallback, no agent is checked because a fallback names it, and no limit is marked as above the threshold; the rest remains).
  - Superseded in part by: AC-ACCT-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (while one model is in force the card still lists every signed-in account; what Kiln checks and bills is unchanged).

### Use the fallback never, when usage is nearly out, or for everything

The fallback was a switch with a threshold. It becomes three settings in one place. The third is how a person keeps a run off an account they want to spare, without giving up the model that fits each phase.

- [ ] **AC-WHEN-01 — The fallback has three settings.** Under the tier table, **Use the fallback** offers **Never**, **When the first choice's usage reaches** a threshold, and **For everything, until you change this**. Never is selected until the person saves another. Never and the threshold setting behave as the switch's off and on do today, and the threshold keeps the limits AC-FALLBACK-01 gives it.
  - Replaces in part: AC-FALLBACK-01 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (three settings in place of a switch, shown inside the recommended choice; the rest remains).
  - Superseded in part by: AC-ROUTE-01 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (ordered fallback routing).

- [ ] **AC-WHEN-02 — For everything launches each activity on its fallback.** While that setting is in force, Kiln launches each activity that hasn't started as the table says, without reading usage first, and never on the first choice because the fallback can't be used. An activity's fallback is the one AC-FALLBACK-02 gives it.

  | The activity | Kiln launches it on |
  |---|---|
  | Has a fallback | The fallback. Its agent is the one the activity will run on: before Start it is checked and billed as AC-AGENTS-01 and AC-AGENTS-02 say for such an agent, and at a usage limit the run waits for its account |
  | Has none, because its fallback is on the same agent as its own choice | Its own choice, and its row says it has no fallback |
  - Replaces in part: AC-FALLBACK-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (with For everything in force, a launch goes to the fallback whatever usage reads, and a fallback that can't be used makes the run wait or stop, or keeps Start unavailable, where the threshold setting launches on the first choice; the rest remains).
  - Replaces in part: AC-AGENTS-01 and AC-AGENTS-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (with For everything in force, the agent an activity will run on is its fallback's, its first choice's agent isn't needed for it, and no limit is marked as above the threshold; the rest remains).
  - Replaces in part: AC-COMPAT-01 in `docs/prds/kiln-codex-support/kiln-codex-support-prd.md` (with For everything in force, a PRD saved before agent selection launches on its Codex fallbacks and needs Codex ready; the rest remains).
  - Superseded in part by: AC-ROUTE-01 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (ordered fallback routing).

- [ ] **AC-WHEN-03 — Every place that shows a model shows the fallback while it is used for everything.** Wherever Kiln shows the plan, an activity that hasn't started and will launch on its fallback shows that fallback as its model choice, with a **Fallback** tag, and AC-FALLBACK-04's warning line isn't shown. On Model defaults, the First choice column is marked as skipped and the Fallback column as in use. An activity that started this way shows what AC-FALLBACK-03 says, and its card gives the reason as the fallback being used for everything, in place of a limit reading.
  - Replaces in part: AC-PICK-02, AC-FALLBACK-03 and AC-FALLBACK-04 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (with For everything in force, a row that hasn't started shows its fallback, the started activity's card gives that setting as its reason, and the warning line isn't shown; the rest remains).
  - Superseded in part by: AC-ROUTE-04 in `docs/changes/kiln-cursor-cli-and-ordered-fallbacks/kiln-cursor-cli-and-ordered-fallbacks-prd.md` (ordered fallback routing).

### Give the preflight and the pull request session their own model

The preflight checks access before the run, and the pull request session closes it. Neither checks the whole PRD the way an audit does, so they no longer share the audits' setting.

- [ ] **AC-ROW-01 — The preflight and the pull request session share a row of their own.** Model defaults has a fifth row, **Preflight and pull request**, changed like the others, and both activities run on it. Until the person changes it, it holds the choices in the table. The Audits row now covers the delivery audit and the test audit only; every other activity that isn't a phase, the merge session and Continue's push session included, runs on the new row (ROW-002). A person changes the row's choice for one PRD with **Change** on the Preflight row or the pull request row while that activity hasn't started. Once the run is complete, no row offers Change, the finished page's planned Preflight row for the next run included, since no activity of the run is left to change. The change reaches every activity on the row that hasn't started, and is marked and undone as AC-PICK-03 says.

  | Row | First choice | Fallback |
  |---|---|---|
  | Preflight and pull request | Claude Code · Opus · medium | Codex · GPT Sol · medium |

  - Replaces in part: AC-DEFAULT-01, AC-DEFAULT-02, AC-FALLBACK-02, AC-PICK-06, AC-OTHER-01 and AC-AGENTS-04 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (a fifth row holds the choice of every activity that isn't a phase or an audit, the merge and push sessions after delivery included, which no longer comes from the Audits row, and its fallback is the new row's, not the Audits row's, the preflight's and the pull request session's rows offer Change, Needs you names that Change as where to change their choice, and the agent whose installed method is checked for the preflight comes from that row, not the Audits choice; the rest remains).
  - Replaces in part: AC-PICK-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (at a preflight stop the Models card also offers the Preflight and pull request choice, through the pull request row's Change, where AC-PICK-03 changed AC-PREFLIGHT-03 in `docs/changes/kiln-build-preflight/kiln-build-preflight-prd.md`; the rest remains).
  - Replaces in part: AC-MERGE-01 and AC-MERGE-05 in `docs/changes/kiln-after-delivery/kiln-after-delivery-prd.md` (the merge and push sessions run on the Preflight and pull request row's choice, not on one agent, model and effort for the run, and Merge with {agent} names the agent the merge session will run on; the rest remains).
  - Superseded in part by: AC-SPLIT-01 in `docs/changes/kiln-preflight-and-pull-request-models/kiln-preflight-and-pull-request-models-prd.md` (two rows, Preflight and Pull request, in place of the one Preflight and pull request row, each with its own choices; the merge and push sessions after delivery run on the Pull request row; each row's Change in the plan changes only its own row's choice for this PRD, and at a preflight stop the pull request row's Change no longer reaches the preflight; the rest remains).
  - Superseded in part by: AC-MODELS-04 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the pull request's row is named **Final pull request**, and can be changed until the merge starts; the rest remains)

### Save a change on purpose, for every PRD or for this one

A person changing a setting should know that it was saved, where it applies, and how to get back. Some changes are meant for every PRD from now on. Others are meant for the PRD in hand.

- [ ] **AC-SAVE-01 — Nothing on the page takes effect until Save.** Every change to the settings on the Model defaults page, Restore Kiln's defaults included, is held on the page until the person presses **Save**. A bar at the foot of the page always shows **Save changes for**, with **Every PRD on this computer** and **This PRD only**, and Save. Every PRD on this computer is selected unless AC-SAVE-05 says otherwise. Save is unavailable until something has changed, and **Discard** returns the page to what was last saved. After a save, the bar says where the changes were saved until the next change.
  - Replaces in part: AC-DEFAULT-02 and AC-DEFAULT-03 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (a change is kept, and reaches activities, when the person saves it, not as it is made; the rest remains).
  - Superseded by: AC-VIEW-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (changes are saved as they are made, and the switch at the top of the page says where).

- [ ] **AC-SAVE-02 — The page has a way back that never loses a change silently.** At the top of the page, a button named for the PRD the page was opened from returns to that PRD. With unsaved changes, pressing it, the Kiln mark, or Use my defaults here (AC-SAVE-05), leaves the page as it is, and the save bar tells the person to save or discard the changes first.
  - Superseded in part by: AC-VIEW-03 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (there are no unsaved changes to save or discard first; the way back to the PRD stays).

- [ ] **AC-SAVE-03 — A change saved for every PRD is a default.** It is kept as AC-DEFAULT-02 says and reaches what AC-DEFAULT-03 says, except a PRD that has its own settings. Saved from the page of such a PRD, only what was changed on the page goes into the defaults and into that PRD's own settings, and the rest of each stays as it was (SAVE-004). A choice changed there goes in with what the page shows under it: One model for everything with its one model, the threshold setting with its threshold. Restore Kiln's defaults, saved for every PRD, restores all of the defaults, the mode and the fallback setting included, and a PRD with its own settings that it was saved from follows them again (SAVE-008).
  - Replaces in part: AC-DEFAULT-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (Restore Kiln's defaults also returns the mode, the one model and the fallback setting with its threshold to Kiln's choices, not only the rows, and takes effect on Save; the rest remains).
  - Superseded in part by: AC-VIEW-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (a change for every PRD no longer writes into the own settings of the PRD the page was opened from; the rest remains).
  - Superseded in part by: AC-VIEW-04 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (Restore Kiln's defaults applies once confirmed, not on Save, and no longer returns the PRD the page was opened from to the defaults; the rest remains).

- [ ] **AC-SAVE-04 — A change saved for this PRD only gives the PRD its own settings.** The PRD keeps its own copy of everything on the page: the mode, the one model, the rows and the fallback setting. A setting the person never set, in the defaults or for this PRD, follows Kiln's current choice in the copy too, so a Kiln release that changes that choice reaches this PRD as it reaches the defaults (SAVE-006). Its activities that haven't started take their choices and fallbacks from that copy, and a change saved later for every PRD reaches them only as AC-SAVE-03 says. Other PRDs and the defaults are unchanged. The copy adds no file to the repository, and is kept, across restarts and upgrades of Kiln, until the PRD goes back to the defaults as AC-SAVE-05 or AC-PRD-02 says (SAVE-003), or Kiln is reset for the PRD, which forgets them as AC-RESET-03 in `docs/changes/kiln-run-restart/kiln-run-restart-prd.md` says (SAVE-007). Where Kiln says where a choice came from (AC-PICK-06), it names this PRD's own settings.
  - Replaces in part: AC-DEFAULT-02, AC-DEFAULT-03, AC-FALLBACK-01, AC-FALLBACK-02, AC-PICK-01, AC-PICK-06, AC-OTHER-01 and AC-TIER-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (a PRD can hold its own settings, the fallback setting among them, and a change saved for This PRD only is kept for that PRD alone, not for every PRD on the computer; its activities take their choices and fallbacks from them, a change to the defaults doesn't reach it, a change saved for one PRD reaches no other PRD, Needs you names them as where a choice came from, and the Standard tag's explanation names them as where the model is set; the rest remains).
  - Superseded in part by: AC-VIEW-07 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (a PRD's own settings also end when a change for this PRD only makes what the page shows of them the same as the defaults, and a setting the page hides that was picked for this PRD alone is then not kept; the rest remains).

- [ ] **AC-SAVE-05 — A PRD with its own settings says so, with a way back to the defaults.** Opened from such a PRD, the page shows that PRD's own settings, is titled for the PRD, says the PRD has its own settings and that every other PRD keeps the defaults, has This PRD only selected, and offers **Use my defaults here**. Use my defaults here removes the PRD's own settings at once, and the PRD follows the defaults again.
  - Replaces in part: AC-DEFAULT-02 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (opened from a PRD with its own settings, the page shows and is titled for those settings, not the defaults; the rest remains).
  - Superseded in part by: AC-VIEW-05 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (a PRD's own settings show while This PRD only is in view, whichever view the page opened on (AC-VIEW-06), and the page is titled Model defaults, the panel of AC-VIEW-01 naming the PRD; the rest remains).
  - Superseded in part by: AC-MODELS-06 in `docs/changes/kiln-follow-your-run-ui/kiln-follow-your-run-ui-prd.md` (the page has no switch to one PRD: a PRD's own choices are made, shown and given up on its Models tab; the rest remains)

### Pick the way models are chosen where the PRD starts

The choice between the two modes is offered where the person starts a PRD and where they watch it run, so one model for a PRD is one step and not a visit to another page.

- [ ] **AC-PRD-01 — Documents found and the run's settings show the two choices.** In place of the line saying the models are chosen for each phase, the Models block shows both choices, with the one in force for this PRD selected. **Recommended model for each phase** carries one line saying when the fallback is used, with its threshold when it has one, and a link to Model defaults. The other reads **One model for this PRD** and, while selected, shows its agent, model and effort. When the PRD has its own settings, the block says so and offers Use my defaults here (AC-SAVE-05). The Audits line shows while the recommended choice is in force; while one model is in force, it shows only if the audits' choice has been changed for this PRD.
  - Replaces in part: AC-DEFAULT-02, AC-FALLBACK-01, AC-KEEP-01 and AC-OTHER-01 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (the two choices replace the line saying models are chosen for each phase and the line saying whether the fallback is on, Documents found and the run's settings again offer one model for the PRD, as one of two choices, the Folder missing setup panel shows the Models block's choice in force, without its controls, in place of the model lines, and the Audits line is hidden under one model unless the audits' choice was changed for this PRD; the rest remains).
  - Superseded by: AC-MODELS-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the summary replaces the two choices, the Audits line and Use my defaults here on a run's pages).

- [ ] **AC-PRD-02 — A choice made there applies to this PRD alone, at once.** Selecting a choice, or changing the one model's agent, model or effort, takes effect without a Save, changes nothing for other PRDs or the defaults, and leaves this PRD as the table says (SAVE-005). In a run underway a choice reaches the activities that haven't started.
  | After the choice, this PRD's settings | This PRD |
  |---|---|
  | Differ from the defaults | Has its own settings (AC-SAVE-04), starting from the defaults if it had none |
  | Are the same as the defaults, leaving out the one model while the recommended choice is selected | Follows the defaults again, as after Use my defaults here (AC-SAVE-05) |

  - Replaces in part: AC-KEEP-01 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (in a run underway the run's settings again offer one model for the PRD, and choosing it reaches every activity that hasn't started at once, not each through its row, where AC-KEEP-01 changed AC-VIEW-08 and AC-WATCH-07 in `docs/prds/kiln-v1/kiln-v1-prd.md`; the rest remains).
  - Superseded by: AC-MODELS-02 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the choice is no longer made on a PRD's page, and a PRD's return to the defaults is AC-VIEW-07's).

### Do the same from a terminal

Whatever a person can save on Model defaults, a person or a bot can save with a command.

- [ ] **AC-CLI-01 — Everything the page saves has a command.** Whatever Model defaults can save, for every PRD or for one PRD, Restore Kiln's defaults and Use my defaults here included, the Model defaults commands can save too, with the same effect and limits as the page. One PRD is an option on those commands, not a second set of them, so a save for every PRD made from a PRD with its own settings (AC-SAVE-03) is one command for every PRD and one for that PRD. The command that prints Model defaults shows what the page shows, for the defaults or for one PRD. The change AC-ROW-01 allows for one PRD has a command as AC-PICK-05 says. The commands that exist today keep their meaning: turning the fallback on selects the threshold setting, turning it off selects Never, and restoring Kiln's defaults does what Restore Kiln's defaults does on the page (SAVE-008).
  - Replaces in part: AC-DEFAULT-05 and AC-PICK-05 in `docs/changes/kiln-phase-model-tiers/kiln-phase-model-tiers-prd.md` (the commands also cover the mode, the third fallback setting, the fifth row, one PRD's own settings, saved with an option on the same commands, and Use my defaults here, and the restore command also resets the mode and the fallback setting, as the page's Restore does; the rest remains).
  - Superseded in part by: AC-SPLIT-02 in `docs/changes/kiln-preflight-and-pull-request-models/kiln-preflight-and-pull-request-models-prd.md` (the change AC-ROW-01 allows for one PRD is two changes, one for each row, and the commands name the two rows; the rest remains).
  - Superseded in part by: AC-CLI-01 in `docs/changes/kiln-accounts-and-usage/kiln-accounts-and-usage-prd.md` (the commands also cover each agent's threshold; the rest remains).

### Keep what people already set

Nobody's saved settings change meaning when they upgrade.

- [ ] **AC-CARRY-01 — Settings saved before this change keep their meaning.** After the upgrade, the mode is the recommended model for each phase, no PRD has its own settings, and what was saved reads as the table says. An activity that has started is untouched (AC-PICK-04).

  | Saved before this change | After it |
  |---|---|
  | A row's first choice or fallback | Kept |
  | The fallback on, with its threshold | When the first choice's usage reaches that threshold |
  | The fallback off, or never set | Never |
  | The Audits row, changed for every PRD | The new row starts with the Audits row's first choice and fallback as they were (CARRY-001) |
  | The Audits row, never changed | The new row starts at Kiln's choices (AC-ROW-01) |
  | An Audits choice the person changed for one PRD | Kept for that PRD's audits, and for its preflight, pull request session, merge session and push session that haven't started |

  - Superseded in part by: AC-SPLIT-03 in `docs/changes/kiln-preflight-and-pull-request-models/kiln-preflight-and-pull-request-models-prd.md` (what was saved for the Preflight and pull request row, the Audits row's carried choices and a choice changed for one PRD now reach both the Preflight and Pull request rows; the rest remains).

### Explain it where people install Kiln

People learn Kiln's settings from its public guide, so the guide explains the new ones.

- [ ] **AC-GUIDE-01 — The public guide covers the new settings.** Kiln's installation and usage documentation says how to choose one model for everything or for one PRD, what the three fallback settings do and what For everything is for, that the preflight and the pull request session have a row of their own, and that a change is saved for every PRD or for one PRD, in the browser and from a terminal.
  - Superseded in part by: AC-SPLIT-04 in `docs/changes/kiln-preflight-and-pull-request-models/kiln-preflight-and-pull-request-models-prd.md` (the guide says the preflight and the pull request session each have a row of their own; the rest remains).

## Out of Scope

- Switching an agent off by name. For everything covers sparing an account while every first choice is on it.
- A setting that lapses on its own, such as one that lasts until a usage limit resets.
- A fallback for the one model.
- A third agent, or more than one fallback for a row.
- Changing the models Kiln ships for the three tiers and the audits.
