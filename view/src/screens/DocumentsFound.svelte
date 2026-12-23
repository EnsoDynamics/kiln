<script lang="ts">
  import { mergeAllowedLine, NEVER_LINE, pushAllowedLine } from "../../../src/engine/authority-statement.js";
  import BusyStatus from "../components/BusyStatus.svelte";
  import AccountsCard from "../components/AccountsCard.svelte";
  // Documents found (docs/design/mockups/kiln-screen-documents-found.html): what Kiln found
  // beside the PRD (PRD AC-START-04), the PRD's settings, changeable before Start and saved as
  // they are made (AC-START-06), the refinement confirmation (AC-START-05), what Kiln may and
  // may not do (AC-START-08), and Start. A multi-repository PRD (docs/changes/
  // kiln-multi-repo-delivery/mockups/kiln-screen-documents-found-repositories.html) shows each
  // phase's repositories, the workspace folder in place of the worktree, and a base per
  // repository (multi-repo AC-REPO-03, AC-SPACE-01, AC-PRS-04); a field Start already set up is
  // shown fixed. Either says sessions can add a repository (AC-ADD-01, AC-SPACE-03). Under
  // keep-awake, "Resume after a usage limit", in the waiting screen's words (usage-limit recovery
  // AC-AUTO-04). Then the Audit loops section's two limits (Kiln Deliver When Audit Loops Run Out
  // AC-CHOICE-01, mockup screen 1), and Effort's help says Claude Code starts at Medium (Kiln Audit
  // Loop Limits AC-EFFORT-01).
  // Start from (run restart AC-FROM-01 to 05, AC-CURRENT-01, mockup docs/changes/kiln-run-restart/
  // mockups/kiln-run-restart.html): a new feature branch or one that already exists; on an existing
  // branch What Kiln found reads the plan where the first session starts, Feature branch is a list,
  // the base reads PR into, and an untouched branch behind its base gets the catch-up offer.
  // The plan ends with the Delivery audit and Test audit rows the run will have, each with its
  // choices and their standings and no Change; the Models card says how models are picked and
  // links to Model defaults, where they are changed (Kiln Accounts and Usage AC-MODELS-01 to 03).
  // Each phase Kiln will start says what it will skip, and an audit at a limit of 0 says it is
  // skipped for this PRD in place of its choices (Kiln Optional Implementation Steps AC-SHOW-03,
  // AC-ZERO-03, mockup 3).
  import DevelopmentDelivery from "../components/DevelopmentDelivery.svelte";
  import AutoMergeSetting from "../components/AutoMergeSetting.svelte";
  import NeedsYouThere from "../components/NeedsYouThere.svelte";
  import CatchUpOffer from "../components/CatchUpOffer.svelte";
  import type { PhaseView, RepositoryRow, Snapshot } from "../../../src/engine/snapshot.js";
  import type { Settings } from "../../../src/state/records.js";
  import type { StartPause } from "../../../src/engine/start-from.js";
  import TierTag from "../components/TierTag.svelte";
  import RowModel from "../components/RowModel.svelte";
  import ModelsCard from "../components/ModelsCard.svelte";
  import type { ModelView, TierView } from "../../../src/engine/activity-models.js";
  import { rowModelLine, type ModelTarget } from "../lib/models.js";
  import { inUseAgent, mergeAgent, neededAgents } from "../lib/agents.js";
  import DisconnectedBanner from "../components/DisconnectedBanner.svelte";
  import FeatureHeader from "../components/FeatureHeader.svelte";
  import { changeRepositoryLocation, changeSettings, locateRepository, start, type PageConfig } from "../lib/api.js";
  import RepositoryQuestion from "../components/RepositoryQuestion.svelte";
  import {
    adoptedWorktreeHelp,
    assumptionsLine,
    closedPhasesLine,
    planSourceLine,
    startCountLine,
    designLine,
    linkedDocumentsLine,
    planCountLine,
    planRows,
    prdLine,
    startState,
  } from "../lib/documents-found.js";
  import { addedLabel, countWord, repositoryLabel } from "../lib/progress.js";
  import AuditLoopSettings from "../components/AuditLoopSettings.svelte";
  import PhasesRunSettings from "../components/PhasesRunSettings.svelte";
  import OptionalStepsSettings from "../components/OptionalStepsSettings.svelte";
  import { byHandText } from "../../../src/audit/audit-names.js";
  import { auditsCanRun } from "../lib/optional-steps.js";
  import { shownLoopSettings } from "../lib/audit-loops.js";
  import { rowSkipsLine, type RowSkips } from "../../../src/state/optional-steps.js";
  import { SKIPPED_FOR_PRD } from "../lib/optional-steps.js";
  import { instructionLock } from "../lib/view-context.js";

  /** What sessions may do in a repository they add (multi-repo AC-ADD-01, AC-PRS-04), on both Documents found screens. */
  const SESSIONS_ADD = "Sessions can add a repository they find they need. There Kiln may commit and push to the feature branch, started from develop or its default branch, and open one pull request into that base.";

  let { snapshot, config, connected, lastSeenAt, now = Date.now() }: { snapshot: Snapshot; config: PageConfig; connected: boolean; lastSeenAt?: number | undefined; now?: number } = $props();
  const lock = instructionLock();

  const documents = $derived(snapshot.documents!);
  const settings = $derived(snapshot.settings);
  let savingPhasesRun = $state(false);
  let changingToParallel = $state(false);
  const inParallel = $derived(changingToParallel || settings.phasesRun?.choice === "in_parallel");
  const rows = $derived(documents.plan ? planRows(documents.plan.phases) : []);
  // The planned Preflight row, above the activity it comes before, or after the phases (build preflight AC-PREFLIGHT-08).
  const preflightBefore = $derived(snapshot.preflight?.planned?.before);
  const planHas = (list: typeof rows, id: string): boolean => list.some(row => row.id === id || planHas(row.children, id));
  // Each agent the run can use, its account and readiness (Kiln Phase Model Tiers AC-AGENTS-01 to 03).
  const agents = $derived(neededAgents(snapshot));
  const fallbackWarning = $derived(settings.models.fallback.warning);
  // A fallback-only agent's problem is told by the warning instead.
  const readiness = $derived(agents.filter((agent) => agent.readinessErrors?.length && agent.agentId !== fallbackWarning?.agentId));
  const preflightModel = $derived(snapshot.preflight?.planned?.model);
  // The audits' and the pull request session's planned rows the server puts in `activities` before Start, in its order (AC-MODELS-03; Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-05).
  const auditRows = $derived((snapshot.activities ?? []).filter((row) => row.plannedActivity && (row.kind === "delivery_audit" || row.kind === "test_audit" || row.kind === "final_delivery")));
  const baseChoices = $derived(settings.baseBranches && settings.baseBranches.length > 0 ? settings.baseBranches : settings.baseBranch ? [settings.baseBranch] : []);
  const fixedLocked = $derived(lock.on || !connected || documents.starting === true);
  const multi = $derived(snapshot.feature.multiRepository);
  const repositoryName = $derived(snapshot.feature.repositoryName);
  const prdLabel = $derived(snapshot.feature.repositoryLabel);
  // The PRD's repository's row: its base is fixed once Start set it up.
  const prdRow = $derived(snapshot.repositories.find((row) => row.kind === "prd"));
  const startFrom = $derived(documents.start);
  const existing = $derived(startFrom?.from === "existing");
  const sourceLine = $derived(startFrom ? planSourceLine(startFrom) : undefined);
  const startRepository = (name: string) => startFrom?.repositories.find((repository) => repository.name === name);
  const prdStart = $derived(startRepository(repositoryName));
  const adopted = $derived(existing ? prdStart?.worktree : undefined);
  const pullRequest = $derived(existing ? prdStart?.pullRequest : undefined);
  const offer = $derived(existing ? startFrom?.catchUp : undefined);
  const catchUpTicked = $derived(startFrom?.bringUpToDate ?? true);
  const startLabel = $derived(startFrom?.startAt ? `Start at Phase ${startFrom.startAt.id}` : "Start");
  const closedLine = $derived(documents.plan ? closedPhasesLine(documents.plan.phases, startFrom) : undefined);
  const branchFixed = $derived(fixedLocked || settings.fixed.featureBranch);

  // The confirmation box belongs to the view: the same tab keeps it ticked, and a reload asks again.
  let refined = $state(false);
  let pressing = $state(false);
  let startReason = $state<string | undefined>(undefined);
  // A paused Start takes the button's place until Start anyway or a settings change (run restart AC-FROM-06).
  let paused = $state<StartPause | undefined>(undefined);
  const startNow = $derived(startState(snapshot, refined, connected));
  // While a row asks, the status line says what to tell Kiln first (find repositories anywhere "Asking Before Start").
  const asking = $derived(snapshot.repositories.filter((row) => row.question !== undefined));
  const lead = $derived(asking.length === 0
    ? "Review what Kiln found and how it will deliver, then start."
    : asking.length > 1
      ? `Tell Kiln where ${countWord(asking.length)} repositories are, then review and start.`
      : asking[0]!.question!.kind === "which" ? "Tell Kiln which checkout to use, then review and start." : "Tell Kiln where one repository is, then review and start.");

  /** An answer to a row's question, through POST /api/repository-location (AC-ASK-03). */
  async function answer(row: RepositoryRow, folder: string): Promise<{ ok: boolean; reason?: string }> {
    const result = await locateRepository(config, row.question!.repository, folder);
    return result.ok ? { ok: true } : { ok: false, reason: result.reason };
  }

  /** Change: the row asks again, its remembered answer standing until another is accepted (AC-ASK-05). */
  async function change(row: RepositoryRow) {
    startReason = undefined;
    const result = await changeRepositoryLocation(config, row.addressPath);
    if (!result.ok) startReason = result.reason;
  }

  // Text fields keep what the person types; the saved value comes back with the next snapshot.
  // A folder is shown with its trailing slash, as the mockup draws it; Kiln reads it either way.
  const withSlash = (folder: string) => (folder === "" || folder.endsWith("/") ? folder : `${folder}/`);
  type TextField = "workspaceFolder" | "worktreePath" | "featureBranch";
  let drafts = $state<Partial<Record<TextField, string>>>({});
  const timers: Partial<Record<TextField, ReturnType<typeof setTimeout>>> = {};

  async function save(change: Partial<Omit<Settings, "phasesRun">> & { start?: { from: "new" | "existing"; bringUpToDate: boolean } }) {
    startReason = undefined;
    paused = undefined;
    const answer = await changeSettings(config, change);
    if (!answer.ok) startReason = answer.reason;
  }

  function typed(field: TextField, value: string) {
    drafts[field] = value;
    clearTimeout(timers[field]);
    timers[field] = setTimeout(() => save({ [field]: value }), 400);
  }

  function committed(field: TextField) {
    clearTimeout(timers[field]);
    const value = drafts[field];
    if (value !== undefined && value !== settings[field]) save({ [field]: value });
    delete drafts[field];
  }

  /** The PRD's repository's base is v1's `baseBranch`; every other repository's goes under `bases`, by name (multi-repo HTTP API). */
  function chooseBase(row: RepositoryRow, base: string) {
    save(row.kind === "prd" ? { baseBranch: base } : { bases: { [row.name]: base } });
  }

  /** A row's choices: its origin's branches, or its base alone until they arrive. */
  const rowChoices = (row: RepositoryRow) => (row.baseBranches && row.baseBranches.length > 0 ? row.baseBranches : row.baseBranch ? [row.baseBranch] : []);

  /** Start from and the catch-up box are saved with the settings (run restart "The starting point"). */
  function chooseStart(from: "new" | "existing") {
    save({ start: { from, bringUpToDate: startFrom?.bringUpToDate ?? true } });
  }
  function tickCatchUp(ticked: boolean) {
    save({ start: { from: "existing", bringUpToDate: ticked } });
  }

  async function pressStart() {
    if (!startNow.enabled || pressing) return;
    pressing = true;
    startReason = undefined;
    const answer = await start(config, refined, startFrom?.previewId);
    pressing = false;
    paused = answer.ok ? undefined : answer.paused;
    // A refused press says why beside the button, unless it paused; a field message, once the snapshot carries it, says it by name.
    if (!answer.ok && !answer.paused) startReason = answer.unreachable ? "Couldn’t reach Kiln. Check that kiln run is still running in your terminal. This page reconnects by itself, and shows the run if Start did go through." : answer.reason;
  }
  // What holds Start that someone must fix: the held note, else the last press's refusal, else a failed setup. A pause shows only the first.
  const cantStart = $derived(startNow.fix ? startNow.note : paused ? undefined : startReason ?? documents.startError);
  const startNote = $derived(startNow.fix ? undefined : startNow.note);
</script>

<main>
  <FeatureHeader repositoryName={snapshot.feature.repositoryLabel} prdFolder={snapshot.feature.prdFolder} location={snapshot.feature.location} name={snapshot.feature.name}>
    <span class="pill">Not started</span>
    <span class="lead">{lead}</span>
  </FeatureHeader>
  {#if !connected && lastSeenAt !== undefined}<DisconnectedBanner {lastSeenAt} {now} />{/if}

  <div class="columns">
    <section class="panel found" aria-labelledby="found-h">
      <h2 id="found-h" class="eyebrow found-eyebrow">What Kiln found</h2>
      <ul class="found-list">
        <li>
          {@render check(16)}
          <div class="item">
            <div class="item-head"><span class="item-name">PRD</span><span class="mono file">{documents.prd.file}</span></div>
            <span class="item-line">{prdLine(documents.prd)}</span>
          </div>
        </li>
        {#if documents.design}<li>
          {@render check(16)}
          <div class="item">
            <div class="item-head"><span class="item-name">Technical design</span><span class="mono file">{documents.design.file}</span></div>
            <span class="item-line">{designLine(documents.design, documents.prd.criteriaCount)}</span>
          </div>
        </li>{/if}
        <li>
          {@render check(16)}
          <div class="item">
            <div class="item-head"><span class="item-name">Assumptions</span>{#if documents.assumptions}<span class="mono file">{documents.assumptions.file}</span>{/if}</div>
            <span class="item-line">{assumptionsLine(documents.assumptions)}</span>
          </div>
        </li>
        {#if documents.plan}<li>
          {@render check(16)}
          <div class="item plan">
            <div class="item-intro">
              <div class="item-head"><span class="item-name">Phase plan</span><span class="mono file">{documents.plan!.phaseDocCount} {documents.plan!.phaseDocCount === 1 ? "phase doc" : "phase docs"}</span></div>
              {#if !sourceLine}<span class="item-line">{startCountLine(documents.plan!, startFrom)}</span>{/if}
            </div>
            {#if sourceLine}
              <!-- Where the plan was read and the count, in a box: amber when phases are closed where it was read (run restart AC-LOOK-01). -->
              <div class="source-box" class:closed-on={!!startFrom?.startAt && documents.plan!.closedCount > 0}>
                <span>{sourceLine.lead}<span class="mono code">{sourceLine.code}</span>{sourceLine.tail ?? ""}</span>
                <span>{startCountLine(documents.plan!, startFrom)}</span>
              </div>
            {/if}
            <ol class="phases">
              {#each rows as row (row.id)}
                {#if preflightBefore === row.id}{@render preflight()}{/if}
                {#if row.children.length > 0 || row.splitNote}
                  <li class="split">
                    <span class="phase"><span class="circle dashed mono">{row.id}</span><span class="phase-body"><span class="phase-head"><span class="name"><span class="title split-title">{row.title}</span>{" "}{@render attended(row.attended)}{" "}<span class="note">{row.splitNote}</span></span>{@render repositories(row.repositories)}</span></span></span>
                    <ol class="phases">
                      {#each row.children as child (child.id)}
                        {#if preflightBefore === child.id}{@render preflight()}{/if}
                        {@render phase(child)}
                      {/each}
                    </ol>
                  </li>
                {:else}
                  {@render phase(row)}
                {/if}
              {/each}
              {#each auditRows as row (row.id)}{#if preflightBefore === row.id}{@render preflight()}{/if}{@render audit(row)}{/each}
              {#if preflightBefore && !planHas(rows, preflightBefore) && !auditRows.some((row) => row.id === preflightBefore)}{@render preflight()}{/if}
            </ol>
          </div>
        </li>{/if}
        {#if documents.unfollowedLinks?.length}
          <!-- Neither passed nor failed: Kiln starts anyway and tells the agent (Kiln Linked Documents AC-LINK-04). -->
          <li class="linked">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--dim)" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" class="found-mark"><circle cx="8" cy="8" r="5.5"></circle><path d="M5.5 8h5"></path></svg>
            <div class="item">
              <div class="item-head"><span class="item-name">Linked documents</span></div>
              <span class="item-line">{linkedDocumentsLine(documents.unfollowedLinks.length)}</span>
              <ul class="links">
                {#each documents.unfollowedLinks as link (`${link.from} ${link.target}`)}
                  <li><span class="mono link-target">{link.target}</span><span class="link-from">linked from <span class="mono">{link.from}</span> · {link.reason}</span></li>
                {/each}
              </ul>
            </div>
          </li>
        {/if}
      </ul>
      <div class="checks">
        {#each documents.checks as passed (passed.name)}
          {@const named = passed.name.split(` ${prdLabel}`)}
          {#if passed.locate}
            <span class="locate"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="var(--amber)" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6.2"></circle><path d="M8 4.8v3.8M8 11.2v.2"></path></svg><span>{passed.name}</span></span>
          {:else if !passed.passed}
            <!-- A start check that failed on a page a reset built, in kiln run's words (run restart AC-RESET-04). -->
            <span class="failed"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="var(--amber)" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"></path></svg>{passed.text ?? passed.name}</span>
          {:else if passed.name === "Repositories found on this computer"}
            <span class="passed">{@render check(12)}<span>{passed.name}</span></span>
          {:else if multi && named.length === 2 && (named[1] === "" || named[1]!.startsWith(" "))}
            <span class="passed">{@render check(12)}<span>{named[0]} <span class="mono check-name">{prdLabel}</span>{named[1]}</span></span>
          {:else}
            <span class="passed">{@render check(12)}{passed.name}</span>
          {/if}
        {/each}
      </div>
    </section>

    <section class="panel settings" aria-labelledby="settings-h">
      <h2 id="settings-h" class="eyebrow">How Kiln will deliver it</h2>

      {#if startFrom && !settings.fixed.featureBranch}
        <fieldset class="start-from">
          <legend>Start from</legend>
          <div class="choices">
            <label class="choice" class:selected={!existing}>
              <input type="radio" name="start-from" checked={!existing} disabled={fixedLocked} onchange={() => chooseStart("new")} />
              <span class="choice-text"><span class="choice-name">A new feature branch</span><span class="help">Kiln cuts it from the base branch. What Kiln does today.</span></span>
            </label>
            <label class="choice" class:selected={existing}>
              <input type="radio" name="start-from" checked={existing} disabled={fixedLocked} onchange={() => chooseStart("existing")} />
              <span class="choice-text"><span class="choice-name">A branch that already exists</span><span class="help">Work already begun on this PRD, by you or by Kiln before a reset. Kiln carries on from it.</span></span>
            </label>
          </div>
        </fieldset>
      {/if}

      {#if multi}
        <div class="field">
          <label for="workspace">Workspace folder</label>
          {#if existing && startFrom?.workspaceFolder}
            <input id="workspace" type="text" class="mono" class:changed={paused?.changed.includes("worktree")} value={withSlash(startFrom.workspaceFolder)} readonly disabled />
          {:else}
            <input id="workspace" type="text" class="mono" class:changed={paused?.changed.includes("worktree")} value={drafts.workspaceFolder ?? withSlash(settings.workspaceFolder)} disabled={fixedLocked || settings.fixed.workspaceFolder} oninput={(event) => typed("workspaceFolder", event.currentTarget.value)} onblur={() => committed("workspaceFolder")} />
          {/if}
          {#if settings.fieldErrors.workspaceFolder}<span class="message">{settings.fieldErrors.workspaceFolder}</span>{/if}
          {#if existing && startFrom?.workspaceFolder}
            <span class="help">The branch's worktrees are in this folder, so Kiln works here: {startFrom.repositories.filter((repository) => repository.worktree).map((repository) => `${repositoryLabel(snapshot, repository.name)} with ${repository.worktree!.uncommittedFiles === undefined ? "an unknown number of" : repository.worktree!.uncommittedFiles === 0 ? "no" : repository.worktree!.uncommittedFiles} uncommitted ${repository.worktree!.uncommittedFiles === 1 ? "file" : "files"}`).join(", ")}. These are set once, before the first phase; keep-awake can be changed later.</span>
          {:else}
            <span class="help">Holds a worktree of each repository below, all on the feature branch.{inParallel ? "" : " Every phase works here in turn."} These are set once, before the first phase; keep-awake can be changed later.</span>
          {/if}
        </div>

        <div class="field">
          <label for="branch">Feature branch</label>
          {@render branchField()}
          {#if settings.fieldErrors.featureBranch}<span class="message">{settings.fieldErrors.featureBranch}</span>{/if}
          <span class="help">Used in every repository.</span>
          {#if existing}<span class="help">Kiln adds its commits to this branch and pushes them. It never rewrites, resets or force-pushes it.</span>{/if}
        </div>
        {#if offer}<CatchUpOffer {offer} where="start" ticked={catchUpTicked} disabled={fixedLocked} onchange={tickCatchUp} />{/if}

        <div class="field">
          <div class="repos-head"><span id="repos-h" class="label">Repositories</span><span class="help">Branch from, and PR into</span></div>
          <ul aria-labelledby="repos-h" class="repos">
            {#each snapshot.repositories as row (row.name)}
              <li>
                <div class="repo-line">
                  <span class="repo-text">
                    <span class="repo"><label for="base-{row.name}" class="mono repo-name">{row.label}</label>{#if row.kind === "prd"}<span class="tag">PRD’s repository</span>{:else if row.addedInPhase !== undefined}<span class="tag">{addedLabel(row.addedInPhase)}</span>{/if}{#if existing && startRepository(row.name)?.hasBranch}<span class="tag">PR into</span>{/if}{#if row.located === "answer" && !row.question}<span class="told">You told Kiln where this is · <button type="button" class="change" disabled={fixedLocked || documents.checksFailed} onclick={() => change(row)}>Change</button></span>{/if}</span>
                    <span class="where"><span class="mono">{row.addressPath}</span>{#if row.checkoutFolder}<span class="dot">{" · "}</span><span class="mono">{row.checkoutFolder}</span>{/if}</span>
                  </span>
                  {#if row.question}
                    <select id="base-{row.name}" class="mono" disabled><option value="">—</option></select>
                  {:else}
                    <select id="base-{row.name}" class="mono" value={row.baseBranch} disabled={fixedLocked || row.fixed} onchange={(event) => chooseBase(row, event.currentTarget.value)}>
                      {#if row.baseBranch === ""}<option value=""></option>{/if}
                      {#each rowChoices(row) as base (base)}<option value={base}>{base}</option>{/each}
                    </select>
                  {/if}
                </div>
                {#if row.fieldErrors.baseBranch}<span class="message row-message">{row.fieldErrors.baseBranch}</span>{/if}
                {#if row.question}{#key row.question.kind + row.question.checkouts.length + (row.question.field ?? "")}<RepositoryQuestion question={row.question} disabled={fixedLocked} onanswer={(folder) => answer(row, folder)} />{/key}{/if}
              </li>
            {/each}
          </ul>
          <span class="help sessions">{SESSIONS_ADD}</span>
          <span class="help">Sessions follow each repository’s CLAUDE.md, but not its .claude/settings.json or hooks.</span>
        </div>
      {:else}
        <div class="field">
          <label for="worktree">Worktree</label>
          {#if adopted}
            <input id="worktree" type="text" class="mono" class:changed={paused?.changed.includes("worktree")} value={adopted.path} readonly disabled />
          {:else}
            <input id="worktree" type="text" class="mono" class:changed={paused?.changed.includes("worktree")} value={drafts.worktreePath ?? settings.worktreePath} disabled={fixedLocked || settings.fixed.worktreePath} oninput={(event) => typed("worktreePath", event.currentTarget.value)} onblur={() => committed("worktreePath")} />
          {/if}
          {#if settings.fieldErrors.worktreePath}<span class="message">{settings.fieldErrors.worktreePath}</span>{/if}
          <span class="help">{adopted ? adoptedWorktreeHelp(adopted.uncommittedFiles) : `${inParallel ? "The PRD has its own worktree and feature branch." : "One worktree and one branch for the whole PRD. Every phase works here in turn."} These three are set once, before the first phase; keep-awake can be changed later.`}</span>
        </div>

        <div class="field">
          <div class="pair">
            <div class="field">
              <label for="branch">Feature branch</label>
              {@render branchField()}
              {#if settings.fieldErrors.featureBranch}<span class="message">{settings.fieldErrors.featureBranch}</span>{/if}
            </div>
            <div class="field">
              <label for="base">{existing ? "PR into" : "Branch from, and PR into"}</label>
              <select id="base" class="mono" value={settings.baseBranch} disabled={fixedLocked || prdRow?.fixed === true} onchange={(event) => save({ baseBranch: event.currentTarget.value })}>
                {#if settings.baseBranch === ""}<option value=""></option>{/if}
                {#each baseChoices as base (base)}<option value={base}>{base}</option>{/each}
              </select>
              {#if settings.fieldErrors.baseBranch}<span class="message">{settings.fieldErrors.baseBranch}</span>{/if}
            </div>
          </div>
          {#if existing}<span class="help">Kiln adds its commits to this branch and pushes them. It never rewrites, resets or force-pushes it.</span>{/if}
          {#if offer}<CatchUpOffer {offer} where="start" ticked={catchUpTicked} disabled={fixedLocked} onchange={tickCatchUp} />{/if}
          <span class="help">{SESSIONS_ADD}</span>
        </div>
      {/if}

      <PhasesRunSettings {snapshot} {config} disabled={fixedLocked || pressing} bind:saving={savingPhasesRun} bind:inParallel={changingToParallel} />

      <div class="field models">
        <ModelsCard {snapshot} />
        {#each agents as agent (agent.agentId)}{#if agent.modelListError}<span class="message">{agent.modelListError}</span>{/if}{/each}
        {#if settings.models.problem}<span class="message">{settings.models.problem}</span>{/if}
        {#if fallbackWarning}<span class="fallback-warning"><strong>The fallback’s agent, {fallbackWarning.agent}, isn’t ready</strong><span class="message">{fallbackWarning.problem} {fallbackWarning.remedy} Until then, this run waits at a usage limit as if the fallback were off.</span></span>{/if}
        <span class="help">Listed models do not guarantee account access.</span>
      </div>
      {#each readiness as agent (agent.agentId)}<p class="message">{agent.readinessErrors!.join(" ")}</p>{/each}


      <label for="awake" class="awake">
        <input id="awake" type="checkbox" checked={settings.keepAwake} disabled={lock.on || !connected} onchange={(event) => save({ keepAwake: event.currentTarget.checked })} />
        <span class="awake-text"
          ><span class="awake-label">Keep this computer awake while a session works or Kiln waits</span><span class="help">Stops idle sleep only. Closing a laptop’s lid can still put it to sleep; Kiln picks up where it left off afterwards.</span
          >{#if settings.keepAwakeError}<span class="message">{settings.keepAwakeError}</span>{/if}</span
        >
      </label>

      <label for="resume-after-limit" class="awake">
        <input id="resume-after-limit" type="checkbox" checked={settings.resumeAfterUsageLimit} disabled={lock.on || !connected} onchange={(event) => save({ resumeAfterUsageLimit: event.currentTarget.checked })} />
        <span class="awake-text"><span class="awake-label">Resume after a usage limit</span><span class="help">Switch off to finish the phase yourself; Needs you then shows how.</span></span>
      </label>

      <!-- Each implementation phase runs, directly above the Audit loops settings and disabled as they are (Kiln Optional Implementation Steps AC-STEPS-01). -->
      <OptionalStepsSettings steps={settings.steps} canRun={auditsCanRun(snapshot)} {config} disabled={lock.on || !connected || documents.starting === true} />
      <AuditLoopSettings settings={shownLoopSettings(snapshot)} {config} disabled={lock.on || !connected || documents.starting === true} />

      <dl class="fixed">
        <dt>Pushes</dt><dd>After every phase</dd>
        <dt>Ends at</dt><dd>{settings.developmentDeployments?.enabled ? (settings.autoMerge?.on ? "Confirmed development deliveries and any remaining PRs, merged by Kiln once every phase is done" : "Confirmed development deliveries and any remaining review PRs") : settings.autoMerge?.on ? multi ? "One PR in each repository that changed, merged by Kiln once every phase is done" : `One PR into ${settings.baseBranch}, merged by Kiln once every phase is done` : multi ? "One PR in each repository that changed, ready for review. Kiln won’t merge." : "One PR, ready for review. Kiln won’t merge."}</dd>
      </dl>
      <DevelopmentDelivery {snapshot} {config} {connected} editable />
      <!-- Auto merge when done, the same plain checkbox Start the build shows (Kiln After Delivery AC-MERGE-10). -->
      <AutoMergeSetting {snapshot} {connected} choice />
      <AccountsCard {snapshot} {connected} {now} />
    </section>
  </div>

  <section class="panel before" aria-labelledby="start-h">
    <h2 id="start-h" class="eyebrow wide">Before you start</h2>

    <div class="column">
      <span class="explain">Kiln can’t tell from the files whether these documents went through requirements refinement; that workflow deletes its working file when it finishes.</span>
      <label for="refined" class="refined">
        <input id="refined" type="checkbox" bind:checked={refined} disabled={lock.on || !connected || documents.starting === true} />
        <span>These documents have been through requirements refinement</span>
      </label>
    </div>

    <div class="column">
      <span class="lets">Starting lets Kiln</span>
      <ul class="allowed">
        {#if multi}
          {#if offer && catchUpTicked}<li>{@render check(14, true)}<span>Bring <span class="mono code nowrap">{settings.featureBranch}</span> up to date with each repository’s base where offered, as ticked above</span></li>{/if}
          <li>{@render check(14, true)}<span>In each repository, commit and push to <span class="mono code nowrap">{settings.featureBranch}</span></span></li>
          {#if existing}{#each startFrom?.repositories.filter((repository) => repository.pullRequest) ?? [] as repository (repository.name)}<li>{@render check(14, true)}<span>{#if repository.pullRequest && "number" in repository.pullRequest}In <span class="mono code">{repositoryLabel(snapshot, repository.name)}</span>, use its open pull request <a href={repository.pullRequest.url}>#{repository.pullRequest.number}</a>{:else}In <span class="mono code">{repositoryLabel(snapshot, repository.name)}</span>: {repository.pullRequest && "unknown" in repository.pullRequest ? repository.pullRequest.unknown : ""}{/if}</span></li>{/each}{/if}
          <li>{@render check(14, true)}<span>{settings.developmentDeployments?.enabled ? "Early merges may happen on approved repository branches; remaining work stays open for review" : "In each repository, open one pull request into its base branch once every phase closes"}</span></li>
        {:else}
          {#if offer && catchUpTicked}<li>{@render check(14, true)}<span>Bring <span class="mono code">{settings.featureBranch}</span> up to date with <span class="mono code">{offer.repositories[0]!.base}</span>, as ticked above</span></li>{/if}
          <li>{@render check(14, true)}<span>Commit and push to <span class="mono code">{settings.featureBranch}</span></span></li>
          {#if settings.developmentDeployments?.enabled && pullRequest}<li>{@render check(14, true)}<span>{#if "number" in pullRequest}Use its open pull request into <span class="mono code">{settings.baseBranch}</span>, <a href={pullRequest.url}>#{pullRequest.number}</a>, for the work that stays open{:else}Use its open pull request into <span class="mono code">{settings.baseBranch}</span>, or open one, for the work that stays open. {pullRequest.unknown}{/if}</span></li>{/if}
          <li>{@render check(14, true)}<span>{#if settings.developmentDeployments?.enabled}Early merges may happen on approved repository branches; remaining work stays open for review{:else if pullRequest && "number" in pullRequest}Use its open pull request into <span class="mono code">{settings.baseBranch}</span>, <a href={pullRequest.url}>#{pullRequest.number}</a>, once every phase closes{:else if pullRequest}Use its open pull request into <span class="mono code">{settings.baseBranch}</span>, or open one, once every phase closes. {pullRequest.unknown}{:else}Open one pull request into <span class="mono code">{settings.baseBranch}</span> once every phase closes{/if}</span></li>
        {/if}
        <!-- After delivery: the merge and, in the PRD's repository, the plan push (Kiln After Delivery AC-MERGE-08). -->
        <li>{@render check(14, true)}<span>{mergeAllowedLine(mergeAgent(snapshot), settings.autoMerge?.on === true)}</span></li>
        <li>{@render check(14, true)}<span>{multi ? `In the PRD’s repository, p${pushAllowedLine(settings.baseBranch).slice(1)}` : pushAllowedLine(settings.baseBranch)}</span></li>
        <li><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#8c8577" stroke-width="2" stroke-linecap="round" aria-hidden="true" class="mark"><path d="M4 4l8 8M12 4l-8 8"></path></svg><span>{settings.developmentDeployments?.enabled ? "Early merges only into approved repository branches; no unrelated or destructive actions" : NEVER_LINE}</span></li>
      </ul>
    </div>

    <div class="column end">
      {#if paused}
        <div class="paused" role="alert">
          <span class="paused-tag">Paused · nothing has started</span>
          <strong class="paused-head">{paused.headline}</strong>
          <span class="paused-detail">{paused.detail}</span>
          <button type="button" class="start anyway" class:ready={startNow.enabled} class:busy={pressing} aria-busy={pressing} disabled={lock.on || !startNow.enabled || pressing || savingPhasesRun} onclick={pressStart}>Start anyway</button>
          <span class="help">{paused.caution}</span>
        </div>
      {:else}
        <button type="button" class="start" class:ready={startNow.enabled} class:busy={pressing} aria-busy={pressing} disabled={lock.on || !startNow.enabled || pressing || savingPhasesRun} onclick={pressStart}>{startLabel}</button>
      {/if}
      {#if pressing}<BusyStatus text={`Setting up the run and launching ${inUseAgent(snapshot)?.agent ?? "Claude Code"}.`} />{/if}
      {#if startNow.asks && closedLine}<span class="help">{closedLine} <span class="asks">{startNote}</span></span>
      {:else if closedLine || startNote}<span class="help" class:asks={startNow.asks}>{[closedLine, startNote].filter(Boolean).join(" ")}</span>{/if}
      {#if cantStart}<div class="cant-start" role="alert"><strong>Can’t start</strong><span>{cantStart}</span></div>{/if}
    </div>
  </section>
</main>

{#snippet check(size: number, inline = false)}
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="#9cc49a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class={inline ? "mark" : size === 16 ? "found-mark" : undefined}><path d="M3 8.5l3 3 7-7"></path></svg>
{/snippet}

{#snippet preflight()}
  <li class="phase preflight-row"><span class="circle mono">PF</span><span class="phase-body"><span class="phase-head"><span class="name"><span class="title">Preflight</span>{" "}<span class="note">checks access and stops, then goes straight on</span></span></span>{@render model(preflightModel, "preflight", "Preflight")}</span></li>
{/snippet}

{#snippet audit(row: PhaseView)}
  <!-- Before Start an audit's or the pull request session's model is changed on Model defaults, so its row offers no Change (AC-MODELS-03). -->
  <li class="phase" data-phase={row.id}><span class="circle mono">{row.kind === "delivery_audit" ? "DA" : row.kind === "test_audit" ? "TA" : "PR"}</span><span class="phase-body"><span class="phase-head"><span class="name"><span class="title">{row.title}</span>{#if row.byHand}{" "}<span class="closed">done</span>{/if}</span></span>{#if row.byHand}<span class="phase-model by-hand">{byHandText(row.byHand)}</span>{:else if row.skippedByLimit}<span class="phase-model skipped-model">{SKIPPED_FOR_PRD}</span>{:else}{@render model(row.model, undefined, row.title)}{/if}</span></li>
{/snippet}

{#snippet phase(row: { id: string; title: string; closed: boolean; repositories: string[]; attended?: string | undefined; tier?: TierView | undefined; model?: ModelView | undefined; skips?: RowSkips | undefined })}
  {@const here = startFrom?.startAt?.id === row.id}
  <li class="phase" data-phase={row.id}><span class="circle mono" class:here>{row.id}</span><span class="phase-body"><span class="phase-head"><span class="name">{#if here}<strong class="title">{row.title}</strong>{" "}{@render tag(row.tier)}{" "}{@render attended(row.attended)}{" "}<span class="starts">Kiln starts here</span>{:else}<span class="title">{row.title}</span>{" "}{@render tag(row.tier)}{" "}{@render attended(row.attended)}{/if}{" "}{#if row.closed}<span class="closed">closed</span>{/if}</span>{@render repositories(row.repositories)}</span>{@render model(row.model, { phase: row.id }, row.title)}{#if row.skips && rowSkipsLine(row.skips)}<span class="phase-model skips">{rowSkipsLine(row.skips)}</span>{/if}</span></li>
{/snippet}

{#snippet tag(tier: TierView | undefined)}
  {#if tier}<TierTag {tier} models={settings.models} />{/if}
{/snippet}

{#snippet model(shown: ModelView | undefined, target?: ModelTarget, title?: string)}
  <!-- Each phase shows the model it will run on, with Change for one that hasn't started (Kiln Phase Model Tiers AC-PICK-02, AC-PICK-03); the Preflight row's Change sets this PRD's Preflight choice (Kiln Preflight and Pull Request Models AC-SPLIT-01). -->
  {#if shown && (rowModelLine(shown, false) || shown.problem || shown.change)}<span class="phase-model"><RowModel model={shown} underway={false} {target} agents={snapshot.agents} {connected} label={`${title ?? "Preflight"} model`} /></span>{/if}
{/snippet}

{#snippet branchField()}
  {#if existing && startFrom}
    <!-- Every name, available or not; an unavailable name's reason is the field's message (run restart "The branch list"). -->
    <select id="branch" class="mono" class:changed={paused?.changed.includes("branch")} value={settings.featureBranch} disabled={branchFixed} onchange={(event) => save({ featureBranch: event.currentTarget.value })}>
      {#if !startFrom.branches.some((branch) => branch.name === settings.featureBranch)}<option value={settings.featureBranch}>{settings.featureBranch}</option>{/if}
      {#each startFrom.branches as branch (branch.name)}<option value={branch.name}>{branch.name}</option>{/each}
    </select>
  {:else}
    <input id="branch" type="text" class="mono" value={drafts.featureBranch ?? settings.featureBranch} disabled={branchFixed} oninput={(event) => typed("featureBranch", event.currentTarget.value)} onblur={() => committed("featureBranch")} />
  {/if}
{/snippet}

{#snippet attended(text: string | undefined)}
  {#if text !== undefined}<NeedsYouThere {text} />{/if}
{/snippet}

{#snippet repositories(names: string[])}
  {#if multi && names.length > 0}<span class="phase-repos mono">{names.join(" · ")}</span>{/if}
{/snippet}

<style>
  .phase-model { min-width: 0; }
  .skipped-model { font-size: 13.5px; color: var(--muted); }
  .by-hand { font-size: 13.5px; color: var(--muted); overflow-wrap: anywhere; }
  .skips { font-size: 12.5px; color: var(--dim); }
  main { max-width: 1160px; margin: 0 auto; padding: 48px clamp(16px, 4vw, 32px) 96px; box-sizing: border-box; display: flex; flex-direction: column; gap: 32px; }
  .pill { display: inline-flex; align-items: center; gap: 7px; padding: 6px 14px; border-radius: 999px; font-size: 13.5px; font-weight: 600; border: 1px solid var(--line-stronger); color: var(--text); }
  .lead { font-size: 14px; color: var(--muted); }
  .columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(460px, 100%), 1fr)); gap: 24px; align-items: start; }
  .panel { background: var(--panel); border: 1px solid var(--line); border-radius: 18px; padding: 28px; box-sizing: border-box; }
  .eyebrow { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); }
  .found { display: flex; flex-direction: column; gap: 6px; }
  .found-eyebrow { margin-bottom: 8px; }
  .found-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .found-list > li { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 0 14px; padding: 14px 0; border-top: 1px solid var(--line); }
  .found-mark { margin-top: 4px; }
  .item { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .item.plan { gap: 10px; }
  .item-intro { display: flex; flex-direction: column; gap: 2px; }
  .item-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 12px; }
  .item-name { font-size: 15px; font-weight: 600; color: var(--text); }
  .file { font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .item-line { font-size: 14px; color: var(--muted); }
  .links { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .links li { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .link-target { font-size: 12.5px; color: var(--text); overflow-wrap: anywhere; }
  .link-from { font-size: 13px; color: var(--dim); overflow-wrap: anywhere; }
  .link-from .mono { font-size: 12.5px; }
  .phases { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
  .split { display: flex; flex-direction: column; gap: 8px; }
  /* The circle keeps its own column, so a long title wraps beside it and the tier tag follows its last word. */
  .phase { display: grid; grid-template-columns: 28px minmax(0, 1fr); column-gap: 12px; align-items: start; }
  .phase-body { display: flex; flex-direction: column; min-width: 0; padding-top: 3px; }
  .phase-head { display: flex; align-items: baseline; gap: 4px 12px; }
  .name { flex: 1 1 auto; min-width: 0; }
  /* With the word space between them, 12px apart, as the mockup draws them. The space keeps the words apart in the page's text. */
  .name > :global(*:not(:last-child)) { margin-right: 8px; }
  .circle { flex: 0 0 auto; width: 28px; height: 28px; border-radius: 999px; border: 1px solid var(--line-stronger); display: inline-flex; align-items: center; justify-content: center; font-size: 12px; color: var(--muted); box-sizing: border-box; }
  .circle.dashed { border-style: dashed; color: var(--dim); }
  .title { font-size: 14.5px; color: var(--text); }
  .split-title { color: var(--muted); }
  .note { font-size: 12.5px; color: var(--dim); }
  .closed { font-size: 12.5px; color: var(--green); }
  .circle.here { border-color: var(--text); color: var(--text); }
  .starts { font-size: 12.5px; color: var(--amber); }
  .source-box { display: flex; flex-direction: column; gap: 4px; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--line-strong); font-size: 13.5px; color: var(--muted); }
  .source-box.closed-on { border-color: var(--amber-border); }
  .start-from { margin: 0; padding: 0; border: 0; min-width: 0; }
  .start-from legend { padding: 0; margin-bottom: 8px; }
  .choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: 12px; }
  .choice { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 0 12px; align-items: start; padding: 14px; border-radius: 12px; border: 1px solid var(--line-strong); cursor: pointer; }
  .choice.selected { padding: 13px; border: 2px solid var(--text); }
  .choice input { width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--red); }
  .choice-text { display: flex; flex-direction: column; gap: 3px; }
  .choice-name { font-size: 14.5px; font-weight: 600; color: var(--text); }
  .phase-repos { margin-left: auto; padding-left: 12px; font-size: 12px; color: var(--dim); text-align: right; }
  .checks .failed { display: inline-flex; align-items: center; gap: 6px; color: var(--amber); flex-basis: 100%; }
  .checks { display: flex; flex-wrap: wrap; gap: 6px 18px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 13px; color: var(--muted); }
  .passed { display: inline-flex; align-items: center; gap: 6px; }
  .check-name { font-size: 12px; color: var(--text); }
  .settings { display: flex; flex-direction: column; gap: 20px; }
  .field { display: flex; flex-direction: column; gap: 6px; }
  label, .label, legend { font-size: 13px; font-weight: 500; color: var(--muted); }
  input[type="text"], select { height: 44px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--field); color: var(--text); font-size: 13px; box-sizing: border-box; width: 100%; }
  select { padding: 0 10px; }
  input:disabled, select:disabled { opacity: 0.6; }
  .help { font-size: 12.5px; font-weight: 400; color: var(--dim); line-height: 1.55; }
  .message { font-size: 12.5px; font-weight: 400; color: var(--amber); line-height: 1.55; }
  .pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr)); gap: 16px; }
  .repos-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 12px; }
  .repos { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; border-top: 1px solid var(--line); }
  .repos li { display: flex; flex-direction: column; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--line); }
  .repo-line { display: grid; grid-template-columns: minmax(0, 1fr) 132px; gap: 12px; align-items: center; }
  .repo-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .where { font-size: 12px; line-height: 1.5; color: var(--muted); overflow-wrap: anywhere; }
  .where .mono { font-size: 12px; }
  .dot { color: var(--dim); }
  .told { font-size: 12px; color: var(--dim); white-space: nowrap; }
  .change { padding: 0; border: 0; background: none; font: inherit; line-height: normal; color: var(--red); text-decoration: underline; cursor: pointer; }
  .change:disabled { cursor: not-allowed; opacity: 0.6; }
  .help.asks, .help .asks { color: var(--amber); }
  .checks .locate { display: inline-flex; align-items: center; gap: 6px; color: var(--amber); }
  .repo { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-width: 0; }
  .repo-name { font-size: 13px; font-weight: 400; color: var(--text); overflow-wrap: anywhere; }
  .repos select { height: 36px; padding: 0 8px; border-radius: 8px; }
  .row-message { grid-column: 1 / -1; }
  .sessions { padding-top: 2px; }
  .sub { font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .fallback-warning { display: flex; flex-direction: column; gap: 2px; font-size: 13px; color: var(--text); }
  legend { padding: 0; margin-bottom: 8px; }
  .awake { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 0 12px; align-items: start; cursor: pointer; }
  .awake input, .refined input { width: 18px; height: 18px; margin: 2px 0 0; }
  .awake input { accent-color: var(--red); }
  .awake-text { display: flex; flex-direction: column; gap: 2px; }
  .awake-label { font-size: 14.5px; color: var(--text); font-weight: 400; }
  .fixed { margin: 0; padding-top: 16px; border-top: 1px solid var(--line); display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 16px; font-size: 13.5px; }
  .fixed dt { color: var(--dim); }
  .fixed dd { margin: 0; color: var(--muted); }
  .before { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 24px 32px; align-items: start; }
  .wide { grid-column: 1 / -1; }
  .column { display: flex; flex-direction: column; gap: 10px; }
  .column.end { justify-content: flex-end; }
  .explain { font-size: 14px; color: var(--muted); line-height: 1.55; }
  .refined { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 0 12px; align-items: start; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--amber-border); cursor: pointer; }
  .refined input { accent-color: var(--amber); }
  .refined span { font-size: 14.5px; color: var(--text); font-weight: 400; }
  .lets { font-size: 14px; font-weight: 600; color: var(--text); }
  .allowed { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; font-size: 14px; color: var(--muted); }
  .allowed li { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 0 10px; }
  .mark { margin-top: 4px; }
  .code { font-size: 12.5px; color: var(--text); }
  .nowrap { white-space: nowrap; }
  .start { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; padding: 0 24px; border-radius: 999px; font-family: var(--sans); font-size: 15.5px; font-weight: 600; box-sizing: border-box; background: transparent; color: var(--dim); border: 1px solid var(--line-strong); width: 100%; cursor: not-allowed; }
  .start.ready { background: var(--text); color: var(--bg); border-color: var(--text); cursor: pointer; }
  /* A paused Start, in the button's place: nothing has started, what changed, and the one button that goes on (run restart AC-FROM-06). */
  .paused { display: flex; flex-direction: column; gap: 10px; padding: 18px 20px; border: 1px solid var(--amber-border); border-radius: 16px; background: rgba(230, 180, 80, 0.06); }
  .paused-tag { font-size: 11.5px; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; color: var(--amber); }
  .paused-head { font-size: 17px; font-weight: 600; line-height: 1.35; color: var(--text); }
  .paused-detail { font-size: 13.5px; line-height: 1.5; color: var(--muted); overflow-wrap: anywhere; }
  .start.anyway.ready { background: var(--amber); color: var(--bg); border-color: var(--amber); }
  .cant-start { display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; border: 1px solid var(--amber-border); border-radius: 14px; background: rgba(230, 180, 80, 0.06); font-size: 13.5px; line-height: 1.55; overflow-wrap: anywhere; }
  .cant-start strong { font-size: 14.5px; font-weight: 600; color: var(--amber); }
  input.changed, select.changed { border-color: var(--amber-border); opacity: 1; }
</style>
