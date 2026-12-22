<script lang="ts">
  // A requirements run where it waits for the person (Kiln Requirements Stages mockups 4, 5, 8, 9,
  // 11, 12, 14 and 15): the screen before Start, with what Kiln found, the plan and how it will
  // run (AC-BEGIN-04, AC-BEGIN-08, AC-PLAN-01, AC-MODEL-01); the early review (AC-EARLY-02,
  // AC-EARLY-03); and the final review with the phase plan and Start the build on one screen
  // (AC-FINAL-02, AC-FINAL-04, AC-FINAL-06). Laid out as Documents found is: two panels, the same
  // fields, choices and Start button. Both screens before a Start carry Each implementation phase runs
  // and the Audit loops settings above the Accounts card, so both can be set before the run or the
  // build starts (Kiln Optional Implementation Steps AC-STEPS-01, mockup 7).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import AccountsCard from "../components/AccountsCard.svelte";
  import AuditLoopSettings from "../components/AuditLoopSettings.svelte";
  import BusyStatus from "../components/BusyStatus.svelte";
  import CopyButton from "../components/CopyButton.svelte";
  import DisconnectedBanner from "../components/DisconnectedBanner.svelte";
  import FeatureHeader from "../components/FeatureHeader.svelte";
  import ModelsCard from "../components/ModelsCard.svelte";
  import PhasesRunSettings from "../components/PhasesRunSettings.svelte";
  import OptionalStepsSettings from "../components/OptionalStepsSettings.svelte";
  import PhaseCircle from "../components/PhaseCircle.svelte";
  import RequirementsFeedback from "../components/RequirementsFeedback.svelte";
  import RequirementsPlan from "../components/RequirementsPlan.svelte";
  import RowModel from "../components/RowModel.svelte";
  import SettingsPanel from "../components/SettingsPanel.svelte";
  import EarlyMergesSetting from "../components/EarlyMergesSetting.svelte";
  import AutoMergeSetting from "../components/AutoMergeSetting.svelte";
  import StateHeader from "../components/StateHeader.svelte";
  import TierTag from "../components/TierTag.svelte";
  import { inUseAgent } from "../lib/agents.js";
  import { changeSettings, continueReview, refreshMetadata, resumeNow, start, startBuild, type CommandAnswer, type PageConfig } from "../lib/api.js";
  import { shownLoopSettings } from "../lib/audit-loops.js";
  import { agentsHoldStart, plural } from "../lib/documents-found.js";
  import { auditsCanRun } from "../lib/optional-steps.js";
  import { withPlannedPreflight } from "../lib/progress.js";
  import { rowSkipsLine } from "../../../src/state/optional-steps.js";
  import { stageRows } from "../lib/requirements.js";
  import { clockTime, shortDuration } from "../lib/time.js";

  let { snapshot, config, connected, now = Date.now(), lastSeenAt }: { snapshot: Snapshot; config: PageConfig; connected: boolean; now?: number; lastSeenAt?: number | undefined } = $props();
  const requirements = $derived(snapshot.requirements!);
  const review = $derived(requirements.review);
  const settings = $derived(snapshot.settings);
  let savingPhasesRun = $state(false);
  const origin = $derived(requirements.origin);
  const final = $derived(review?.kind === "final");
  const nowDate = $derived(new Date(now));
  const time = (iso: string) => clockTime(iso, nowDate, { afterWord: true });
  const fileName = (path: string) => path.split("/").at(-1) ?? path;
  // The final review's phase plan, as the screen before Start shows it: each phase's tier and model with Change, the Preflight row above the first (AC-FINAL-02, AC-FINAL-04).
  const phaseRows = $derived(withPlannedPreflight(snapshot.phases.filter(p => p.id !== "pr" && p.state !== "split"), snapshot));
  // The audits and the pull request session after the phases, each with its choices and where they stand (Kiln Cursor CLI and Ordered Fallbacks AC-ROUTE-05).
  const afterRows = $derived((snapshot.activities ?? []).filter(row => row.plannedActivity && !row.skippedByLimit && !row.fixing && (row.kind === "delivery_audit" || row.kind === "test_audit" || row.kind === "final_delivery")));
  const stages = $derived(stageRows(snapshot));
  const noPhasePlan = $derived(requirements.build?.noPhasePlan === true);
  const assumptions = $derived(review?.openAssumptions ?? 0);
  const overview = $derived(review?.overviewFile);
  let confirmed = $state(false);
  let reason = $state("");
  // Which button the reason answers, so a refused Start the build says why beside that button.
  let lastPress = $state<"start" | "build" | undefined>(undefined);
  let busy = $state(false);
  let pressing = $state<"start" | "build" | undefined>(undefined);
  let showStages = $state(false);

  // What holds Start, in the words Documents found uses for the same holds.
  const hold = $derived(!connected ? "Not connected to Kiln."
    : agentsHoldStart(snapshot) ?? settings.startBlockedBy
    // A taken branch name is explained beside its field, with its button; Start points there (AC-BEGIN-06).
    ?? (settings.fieldErrors.featureBranch && settings.branchSuggestion ? "The feature branch name is taken. Choose a free one above." : Object.values(settings.fieldErrors)[0])
    ?? (settings.baseCheck === "ok" ? undefined : `Checking ${settings.baseBranch || "the base branch"} on origin…`));
  const buildHold = $derived(!connected ? "Not connected to Kiln."
    : noPhasePlan ? "The requirements finished without a phase plan. Kiln builds only from phase documents."
    : requirements.build?.checksFailed?.[0]
    ?? requirements.build?.routeHold
    ?? (requirements.build?.refinementConfirmation === "needed" && !confirmed ? "Confirm refinement to start." : undefined));

  // Where the documents stand before Start, for the header's lead.
  const lead = $derived.by(() => {
    const first = requirements.standsAt ? "Started by hand." : "No PRD yet.";
    const plan = requirements.plan.status;
    if (plan === "reading") return `${first} Kiln is still reading the plan, and you can start now.`;
    if (plan === "failed") return `${first} Kiln couldn't read the plan, and you can still start.`;
    return requirements.standsAt ? `${first} Review where the PRD stands and what Kiln will run, then start.` : `${first} Review what Kiln found and what it will write, then start.`;
  });
  const foundKind = $derived(origin.kind === "brief" ? "Brief" : origin.kind === "intake" ? "Intake" : origin.kind === "planned_prd" ? "Planned PRD" : "PRD");
  const requirementsTook = $derived.by(() => {
    const first = stages.find(row => row.startedAt)?.startedAt;
    const last = stages.filter(row => row.finishedAt).at(-1)?.finishedAt;
    return first && last ? shortDuration(Date.parse(last) - Date.parse(first)) : undefined;
  });

  // Check again beside Start the build, when the hold waits on an account reading that failed: every account is read again, as the Accounts card's Refresh does (AC-ROUTE-05).
  let checking = $state(false);
  let recheckFailed = $state("");
  async function checkAgain() {
    if (checking) return;
    checking = true;
    try { const answer = await refreshMetadata(config); recheckFailed = answer.ok ? "" : answer.reason; }
    finally { checking = false; }
  }

  async function act(action: () => Promise<CommandAnswer>, press?: "start" | "build") {
    if (busy) return;
    busy = true;
    pressing = press;
    lastPress = press;
    try { const result = await action(); reason = result.ok ? "" : result.reason; }
    finally { busy = false; pressing = undefined; }
  }
</script>

{#snippet ownSession(text: string)}
  <div class="own" data-own-session>
    <span class="own-title">{noPhasePlan ? "Write the phase plan" : "Rather talk it through?"}</span>
    <span class="what">{text}</span>
    <!-- With no command its billing allows, the page says why instead of offering one (AC-SPEND-04). -->
    {#if !review!.resumeCommand && review!.terminalSpendingReason}<p class="what" data-terminal-reason>{review!.terminalSpendingReason}</p>{/if}
    <div class="command">{#if review!.resumeCommand || review!.freshSessionCommand}<span class="mono">{review!.resumeCommand ?? review!.freshSessionCommand}</span><CopyButton text={review!.resumeCommand ?? review!.freshSessionCommand} label="Copy" compact />{/if}<button type="button" class="button small" data-resume disabled={!connected || busy || review!.resumeAvailable === false} onclick={() => act(() => resumeNow(config))}>Recheck the documents</button></div>
  </div>
{/snippet}

{#snippet phaseSettings()}
  <OptionalStepsSettings steps={settings.steps} canRun={auditsCanRun(snapshot)} {config} disabled={!connected || busy} />
  <AuditLoopSettings settings={shownLoopSettings(snapshot)} {config} view={snapshot.auditLoops} disabled={!connected || busy} />
{/snippet}

{#snippet opensTab()}<svg class="opens-tab" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h4v4"></path><path d="M13 3 7 9"></path><path d="M11 9.5V13H3V5h3.5"></path></svg>{/snippet}

{#snippet reviewCard()}
  <section class="review" aria-labelledby="review-h" data-review={review!.kind}>
    {#if final}
      <div class="review-words final-words">
        <span class="eyebrow">{noPhasePlan ? "At the end of the requirements" : "After the design and the phase plan"} · {review!.refreshedAt ? `refreshed at ${time(review!.refreshedAt)} with your feedback` : `ready since ${time(review!.readySince)}`}</span>
        <h2 id="review-h">{review!.refreshedAt ? "Your final review, with your feedback in" : "Your final review is ready"}</h2>
        <p>{overview ? "Two pages, both made from the requirements as they now stand." : "The page from the early review, refreshed, as the requirements now stand."}</p>
      </div>
      <!-- The review for what is being built, the overview for how, side by side as equals (AC-FINAL-02). -->
      <div class="pages">
        <div class="page" data-page="review">
          <span class="eyebrow">What will be built</span>
          <h3>Stakeholder review</h3>
          <span class="what">The requirements in plain language, with every assumption still open. Only what is still open since the early review.</span>
          <div class="fact"><b>{assumptions}</b><span>{assumptions === 1 ? "assumption" : "assumptions"} not yet confirmed{assumptions ? ". The build can go ahead on them." : ""}</span></div>
          <div class="page-open"><a class="button solid large" href={config.base + "/stakeholder-review"} target="_blank" rel="noopener" data-open-review>Open the stakeholder review{@render opensTab()}</a><span class="mono file">{fileName(review!.file)}</span></div>
        </div>
        {#if overview}
          <div class="page" data-page="overview">
            <span class="eyebrow">How it will be built</span>
            <h3>Technical design overview</h3>
            <span class="what">The technical design on one page: how the new work runs, where its data lives, its interfaces and the choices that are costly to change later.</span>
            <div class="page-open"><a class="button solid large" href={config.base + "/technical-design-overview"} target="_blank" rel="noopener" data-open-overview>Open the technical design overview{@render opensTab()}</a><span class="mono file">{fileName(overview)}</span></div>
          </div>
        {/if}
      </div>
    {:else}
      <div class="review-top">
        <div class="review-words">
          <span class="eyebrow">Before the technical design · {review!.refreshedAt ? `refreshed at ${time(review!.refreshedAt)} with your feedback` : `ready since ${time(review!.readySince)}`}</span>
          <h2 id="review-h">The early stakeholder review{review!.refreshedAt ? ", with your feedback in" : " is ready"}</h2>
          <p>{review!.refreshedAt ? "The same page, refreshed from the PRD as your feedback left it. You get it again at the end, refreshed, as the last stop before the build."
            : "One page in plain language, made from the refined PRD alone. No design rests on it yet, so this is the cheapest moment to change what is being built. You get it again at the end, refreshed, as the last stop before the build."}</p>
        </div>
        <div class="open"><a class="button solid large" href={config.base + "/stakeholder-review"} target="_blank" rel="noopener" data-open-review>Open the stakeholder review{@render opensTab()}</a><span class="mono file">{fileName(review!.file)}</span></div>
      </div>
    {/if}
    <div class="choices">
      <RequirementsFeedback {snapshot} {connected} refinementConfirmed={confirmed} />
      <div class="choice">
        {#if !final}
          <div class="lead"><h3>Nothing to change</h3><span class="what">Or no time to read it now. Kiln carries on, and the review comes back at the end as the final review, showing only what is still open.</span></div>
          <button type="button" class="button start-left" data-action="continue" disabled={!connected || busy} onclick={() => act(() => continueReview(config))}>Continue to the technical design</button>
          {@render ownSession("Open a session of your own on these documents. When you're done, commit your changes, exit it and press Recheck the documents. If your session changed the requirements, Kiln refreshes the review, then carries on to the technical design.")}
        {:else if noPhasePlan}
          {@render ownSession("The requirements finished without a phase plan, and Kiln builds only from phase documents. Open a session of your own on these documents and write the phase plan there. One phase document is enough for work that fits one session. When you're done, commit the phase plan, exit the session and press Recheck the documents. Kiln then shows this screen again with the phase plan, ready to start the build.")}
        {:else}
          <div class="lead"><h3>Nothing to change</h3><span class="what">The build runs the phase plan below, each phase on the model shown.{assumptions ? ` It goes ahead on the ${plural(assumptions, "open assumption", "open assumptions")} unless you answer ${assumptions === 1 ? "it" : "them"}.` : ""}</span></div>
          <a class="button start-left" href="#found-h">Check the plan and start the build</a>
          {@render ownSession(`Open a session of your own on these documents. When you're done, commit your changes, exit it and press Recheck the documents. If your session changed the requirements, Kiln brings ${overview ? "both pages" : "the review"} up to date, then shows this screen again.`)}
        {/if}
      </div>
    </div>
    {#if reason && lastPress !== "build"}<p class="problem" role="alert">{reason}</p>{/if}
  </section>
{/snippet}

<main class="requirements">
  {#if review}
    <StateHeader {snapshot} {connected} {now} />
    {#if !connected && lastSeenAt !== undefined}<DisconnectedBanner {lastSeenAt} {now} />{/if}
    {@render reviewCard()}
    {#if final}
      <div class="done-bar">
        <div class="done-words"><PhaseCircle id="R" tone="done" /><span>Requirements · {stages.filter(row => row.state === "done").length} of {stages.length} stages done{requirementsTook ? ` in ${requirementsTook}` : ""}, all on <span class="mono">{settings.featureBranch}</span></span></div>
        <button type="button" class="button small" aria-expanded={showStages} onclick={() => (showStages = !showStages)}>{showStages ? "Hide" : "Show"} the {plural(stages.length, "stage", "stages")}</button>
      </div>
      {#if showStages}<RequirementsPlan {snapshot} {connected} {now} heading="Requirements" />{/if}
      <div class="columns">
        <section class="panel" aria-labelledby="found-h">
          <h2 id="found-h" class="eyebrow">What Kiln will build from</h2>
          <ul class="found" data-source-files>
            <li><span class="found-name">Stakeholder review</span><span class="mono file">{fileName(review.file)}</span><span class="found-line">{plural(assumptions, "assumption", "assumptions")} not yet confirmed</span></li>
            {#if overview}<li><span class="found-name">Technical design overview</span><span class="mono file">{fileName(overview)}</span><span class="found-line">The technical design on one page</span></li>{/if}
            <li><span class="found-name">Documents</span><span class="mono file">{snapshot.feature.prdFolder}</span><span class="found-line">The PRD, its technical design and its assumptions, as the last stage left them</span></li>
          </ul>
          <div class="plan-head"><span class="found-name">Phase plan <span class="mono file count">{noPhasePlan ? "no phase documents" : plural(phaseRows.filter(row => row.kind !== "preflight").length, "phase doc", "phase docs")}</span></span><span class="quiet">{noPhasePlan ? "Kiln builds only from phase documents" : "Each phase runs on the model shown"}</span></div>
          {#if noPhasePlan}
            <p class="empty">No phase plan yet. Write it in a session of your own, commit it and press Recheck the documents in the review above. Its phases then show here, each with its model.</p>
          {:else}
            <ol class="phases">{#each phaseRows as phase (phase.id)}
              <li data-phase={phase.id}>
                <PhaseCircle id={phase.kind === "preflight" ? "PF" : phase.id} tone="planned" />
                <span class="names"><span class="title-line"><span class="title">{phase.title}</span>{#if phase.tier}<TierTag tier={phase.tier} models={settings.models} />{/if}</span>
                  {#if phase.file}<span class="mono file">{phase.file}</span>{/if}
                  {#if phase.model}<RowModel model={phase.model} underway={false} target={phase.kind === "preflight" ? "preflight" : { phase: phase.id }} agents={snapshot.agents} {connected} label={`${phase.title} model`} />{/if}
                  {#if phase.skips && rowSkipsLine(phase.skips)}<span class="skips">{rowSkipsLine(phase.skips)}</span>{/if}</span>
              </li>
            {/each}{#each afterRows as row (row.id)}
              <li data-phase={row.id}>
                <PhaseCircle id={row.kind === "final_delivery" ? "PR" : row.kind === "delivery_audit" ? "DA" : "TA"} tone="planned" />
                <span class="names"><span class="title-line"><span class="title">{row.title}</span></span>
                  {#if row.model}<RowModel model={row.model} underway={false} target={row.kind === "final_delivery" ? "pull_request" : "audits"} agents={snapshot.agents} {connected} label={`${row.title} model`} />{/if}</span>
              </li>
            {/each}</ol>
          {/if}
        </section>
        <section class="panel settings" aria-labelledby="how-h">
          <h2 id="how-h" class="eyebrow">How Kiln will deliver it</h2>
          <ModelsCard {snapshot} />
          <div class="set"><span class="lab">Feature branch</span><span class="mono value">{settings.featureBranch}</span><span class="help">Already holds the requirements. The build carries on from it and {settings.earlyMerges?.on ? "merges early where a phase needs a deployment, then opens a PR for the rest into" : "opens one PR into"} <span class="mono">{settings.baseBranch}</span>{settings.autoMerge?.on ? ", merged by Kiln once every phase is done" : ""}.</span></div>
          <div class="set"><span class="lab">Refined</span>
            {#if requirements.build?.refinementConfirmation === "needed"}
              <label class="refined"><input type="checkbox" bind:checked={confirmed} disabled={!connected || busy} /><span>I confirm the documents have been through requirements refinement.</span></label>
            {:else}<span class="value">By Kiln</span><span class="help">Kiln ran the refinements, so it doesn't ask you to confirm the PRD has been refined.</span>{/if}
          </div>
          {@render phaseSettings()}
          <AccountsCard {snapshot} {connected} {now} />
          <PhasesRunSettings {snapshot} {config} disabled={!connected || busy} bind:saving={savingPhasesRun} />
          <!-- Allow early merges, as on Documents found, beside Start the build (Kiln Development Deployments AC-PERMIT-01). -->
          <EarlyMergesSetting {snapshot} {connected} choice />
          <!-- Auto merge when done, a plain checkbox beneath it (Kiln After Delivery AC-MERGE-10). -->
          <AutoMergeSetting {snapshot} {connected} choice />
          <div class="go">
            <button type="button" class="start" class:ready={!buildHold} class:busy={pressing === "build"} aria-busy={pressing === "build"} data-action="start-build" disabled={!!buildHold || busy || savingPhasesRun} onclick={() => act(() => startBuild(config, confirmed), "build")}>Start the build</button>
            {#if pressing === "build"}<BusyStatus text={`Starting the build and launching ${inUseAgent(snapshot)?.agent ?? "Claude Code"}.`} />{/if}
            {#if (reason && lastPress === "build") || requirements.build?.startRefusal}<div class="cant-start" role="alert" data-build-refusal><strong>Kiln didn't start the build</strong><span>{reason && lastPress === "build" ? reason : requirements.build!.startRefusal}</span></div>{/if}
            {#if buildHold && connected && (noPhasePlan || requirements.build?.checksFailed?.length)}<div class="cant-start" role="status"><strong>Can't start the build</strong>{#if noPhasePlan}<span>{buildHold}</span>{:else}{#each requirements.build?.checksFailed ?? [] as failure}<span>{failure}</span>{/each}{/if}</div>
            {:else if buildHold && requirements.build?.routeRecheck}<span class="caption recheck" data-build-recheck>{buildHold}<button type="button" class="linkbtn" data-action="check-account-again" disabled={!connected || busy || checking} onclick={checkAgain}>{checking ? "Checking…" : "Check again"}</button>{#if recheckFailed}<span role="alert">{recheckFailed}</span>{/if}</span>
            {:else if buildHold}<span class="caption">{buildHold}</span>
            {:else}<span class="caption">Starting the build is how you say the review is done. From here on, Kiln comes back to you only if a phase needs you.</span>{/if}
          </div>
        </section>
      </div>
    {:else}
      <div class="columns-main">
        <div class="column-wide"><RequirementsPlan {snapshot} {connected} {now} heading="Requirements" /></div>
        <div class="column-side"><SettingsPanel {snapshot} {connected} /><AccountsCard {snapshot} {connected} {now} /></div>
      </div>
    {/if}
  {:else}
    <FeatureHeader repositoryName={snapshot.feature.repositoryLabel} prdFolder={snapshot.feature.prdFolder} location={snapshot.feature.location} branch={snapshot.feature.branch} name={snapshot.feature.name}>
      <span class="pill">Not started</span><span class="lead-line">{lead}</span>
    </FeatureHeader>
    {#if !connected && lastSeenAt !== undefined}<DisconnectedBanner {lastSeenAt} {now} />{/if}
    <div class="columns">
      <section class="panel" aria-labelledby="found-h">
        <h2 id="found-h" class="eyebrow">What Kiln found</h2>
        <ul class="found" data-source-files>
          {#if requirements.standsAt}
            <!-- A PRD started by hand (AC-BEGIN-04): where its documents stand, and Kiln continues from there. -->
            <li><span class="found-name">Started by hand</span><span class="found-line" data-stands-at>{requirements.standsAt}. Kiln continues from there{#if !requirements.standsAt.startsWith("Technical design") && !requirements.standsAt.startsWith("Phase plan")}, with the early review once the PRD is refined{/if}.</span></li>
          {/if}
          {#each requirements.standsAt ? origin.files.filter(file => file.endsWith("-prd.md")) : origin.files as file (file)}
            <li><span class="found-name">{requirements.standsAt ? "PRD" : foundKind}</span><code class="mono file">{requirements.standsAt ? fileName(file) : file}</code></li>
          {/each}
          <li><span class="found-name">Committed</span><span class="found-line"><code class="mono">{origin.commit.slice(0, 8)}</code> on {requirements.start?.holds ?? settings.baseBranch}{requirements.start?.holds ? ", not merged yet" : ""}{origin.committedAt ? `, ${time(origin.committedAt)}` : ""}</span></li>
        </ul>
        <RequirementsPlan {snapshot} {connected} />
        <p class="footnote">Kiln's two stops follow milestones, not this list: the PRD refined, and the requirements finished. When a stage ends, its session says what the method puts next, and Kiln updates this list if the answer differs.</p>
      </section>

      <section class="panel settings" aria-labelledby="how-h">
        <h2 id="how-h" class="eyebrow">How Kiln will run it</h2>
        <ModelsCard {snapshot} />

        {#if settings.waitAtEarlyReview}
          <div class="field">
            <span class="label">Your review</span>
            <label class="check"><input type="checkbox" checked={settings.waitAtEarlyReview.value} disabled={!connected || busy || !settings.waitAtEarlyReview.canChange} onchange={e => act(() => changeSettings(config, { waitAtEarlyReview: e.currentTarget.checked }))} />
              <span class="check-text"><span class="check-label">Wait for me at the early review</span><span class="help">Turn it off for an overnight run. Kiln always stops at the final review. You can change this until the refinement finishes.</span></span></label>
          </div>
        {/if}

        {#if requirements.start}
          <!-- Start from (AC-BEGIN-08): the branch that holds the PRD's documents is selected first. -->
          <fieldset class="start-from">
            <legend>Start from</legend>
            <div class="options">
              <label class="option" class:selected={requirements.start.from === "new"}><input type="radio" name="start-from" checked={requirements.start.from === "new"} disabled={!connected || busy} onchange={() => act(() => changeSettings(config, { start: { from: "new", bringUpToDate: true } }))} />
                <span class="check-text"><span class="option-name">A new feature branch</span><span class="help">Kiln cuts it from the base branch.</span></span></label>
              <label class="option" class:selected={requirements.start.from === "existing"}><input type="radio" name="start-from" checked={requirements.start.from === "existing"} disabled={!connected || busy} onchange={() => act(() => changeSettings(config, { start: { from: "existing", bringUpToDate: true } }))} />
                <span class="check-text"><span class="option-name">A branch that already exists</span><span class="help">Work already begun on this PRD, by you or by Kiln before a reset. Kiln carries on from it.</span></span></label>
            </div>
          </fieldset>
        {/if}

        <div class="field">
          <label for="feature-branch">Feature branch</label>
          {#if requirements.start?.from === "existing"}
            <select id="feature-branch" class="mono" value={settings.featureBranch} disabled={!connected || busy} onchange={e => act(() => changeSettings(config, { featureBranch: e.currentTarget.value }))}>{#each requirements.start.branches as branch}<option value={branch.name} disabled={!branch.available}>{branch.name}</option>{/each}</select>
            {#if requirements.start.holds === settings.featureBranch}<span class="help">The branch that holds this PRD's documents and hasn't merged. Every stage and phase lands on it, and Kiln adds its commits and pushes them. It never rewrites, resets or force-pushes it.</span>{/if}
            {#if requirements.start.problem}<span class="message" role="alert">{requirements.start.problem}</span>{/if}
          {:else}
            <input id="feature-branch" type="text" class="mono" value={settings.featureBranch} disabled={!connected || busy} onchange={e => act(() => changeSettings(config, { featureBranch: e.currentTarget.value }))} />
            <span class="help">Cut from <span class="mono">{settings.baseBranch}</span> when the first stage starts, and kept whatever the PRD's folder is named. Every stage and phase lands on it, with one PR into <span class="mono">{settings.baseBranch}</span> at the end of the build.</span>
          {/if}
          {#if settings.branchNote}<span class="help branch-note">{settings.branchNote}</span>{/if}
          {#if settings.fieldErrors.featureBranch}<span class="message">{settings.fieldErrors.featureBranch}</span>{/if}
          {#if settings.fieldErrors.featureBranch && settings.branchSuggestion && requirements.start?.from !== "existing"}<button type="button" class="use-name" data-action="use-free-branch" disabled={!connected || busy} onclick={() => act(() => changeSettings(config, { featureBranch: settings.branchSuggestion! }))}>Use <span class="mono">{settings.branchSuggestion}</span></button>{/if}
        </div>

        {#if !settings.keepAwakeNotNeeded}
        <label class="check"><input type="checkbox" checked={settings.keepAwake} disabled={!connected} onchange={e => act(() => changeSettings(config, { keepAwake: e.currentTarget.checked }))} />
          <span class="check-text"><span class="check-label">Keep this computer awake while a session works or Kiln waits</span><span class="help">Stops idle sleep only. Closing a laptop's lid can still put it to sleep; Kiln picks up where it left off afterwards.</span>{#if settings.keepAwakeError}<span class="message">{settings.keepAwakeError}</span>{/if}</span></label>
        {/if}

        {@render phaseSettings()}

        <AccountsCard {snapshot} {connected} {now} />

        <div class="go">
          <button type="button" class="start" class:ready={!hold} class:busy={pressing === "start"} aria-busy={pressing === "start"} data-action="start" disabled={!!hold || busy} onclick={() => act(() => start(config, false, requirements.start?.previewId), "start")}>Start</button>
          {#if pressing === "start"}<BusyStatus text={`Setting up the run and launching ${inUseAgent(snapshot)?.agent ?? "Claude Code"}.`} />{/if}
          {#if hold && connected && !hold.endsWith("…")}<div class="cant-start" role="alert"><strong>Can't start</strong><span>{hold}</span></div>
          {:else if hold}<span class="caption">{hold}</span>{/if}
          {#if reason}<div class="cant-start" role="alert"><strong>Kiln didn't start</strong><span>{reason}</span></div>{/if}
          <span class="caption">{requirements.standsAt ? `Continues from where the PRD stands${requirements.start?.from === "existing" ? `, on ${settings.featureBranch}` : ""}.` : "Starts with the PRD."} Stops at the early review, and at the final review before the build. Only Start the build begins implementation.</span>
        </div>
      </section>
    </div>
  {/if}
</main>

<style>
  .recheck { display: inline-flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 10px; }
  .linkbtn { display: inline-flex; align-items: center; min-height: 36px; padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .linkbtn:hover { color: var(--text); }
  .linkbtn:disabled { opacity: 0.4; cursor: not-allowed; }
  main { max-width: 1160px; margin: 0 auto; padding: 48px clamp(16px, 4vw, 32px) 96px; box-sizing: border-box; display: flex; flex-direction: column; gap: 32px; }
  .pill { display: inline-flex; align-items: center; gap: 7px; padding: 6px 14px; border-radius: 999px; font-size: 13.5px; font-weight: 600; border: 1px solid var(--line-stronger); color: var(--text); }
  .lead-line { font-size: 14px; color: var(--muted); }
  .columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(460px, 100%), 1fr)); gap: 24px; align-items: start; }
  .panel { min-width: 0; background: var(--panel); border: 1px solid var(--line); border-radius: 18px; padding: clamp(20px, 3vw, 28px); box-sizing: border-box; display: flex; flex-direction: column; gap: 20px; }
  .found { list-style: none; margin: 0; padding: 0 0 18px; display: flex; flex-direction: column; gap: 10px; border-bottom: 1px solid var(--line); }
  .found li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; min-width: 0; }
  .found-name { font-size: 15px; font-weight: 500; color: var(--text); }
  .found-line { font-size: 14px; color: var(--muted); min-width: 0; overflow-wrap: anywhere; }
  .file { font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .file.count { margin-left: 8px; font-weight: 400; }
  code { font-family: var(--mono); font-size: 12.5px; }
  .footnote, .quiet { margin: 0; font-size: 12.5px; color: var(--dim); line-height: 1.55; }
  .settings { gap: 22px; }
  .field, .set { display: flex; flex-direction: column; gap: 6px; }
  .set { gap: 3px; padding-top: 18px; border-top: 1px solid var(--line); }
  label, .label, legend { font-size: 13px; font-weight: 500; color: var(--muted); }
  .lab { font-size: 12.5px; color: var(--dim); }
  .value { font-size: 14.5px; color: var(--text); }
  .value.mono { font-size: 13px; }
  input[type="text"], select { height: 44px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--field); color: var(--text); font-size: 13px; box-sizing: border-box; width: 100%; }
  select { padding: 0 10px; }
  input:disabled, select:disabled { opacity: 0.6; }
  .help { font-size: 12.5px; font-weight: 400; color: var(--dim); line-height: 1.55; }
  .use-name { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 18px; border-radius: 999px; border: 1px solid var(--amber-border); background: rgba(230, 180, 80, 0.08); color: var(--text); font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; }
  .use-name:disabled { cursor: not-allowed; opacity: 0.6; }
  .message { font-size: 12.5px; font-weight: 400; color: var(--amber); line-height: 1.55; overflow-wrap: anywhere; }
  .check, .option, .refined { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 0 12px; align-items: start; cursor: pointer; }
  .check input, .option input, .refined input { width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--red); }
  .check-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .check-label { font-size: 14.5px; font-weight: 400; color: var(--text); }
  .start-from { margin: 0; padding: 0; border: 0; min-width: 0; }
  .start-from legend { padding: 0; margin-bottom: 8px; }
  .options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: 12px; }
  .option { padding: 14px; border-radius: 12px; border: 1px solid var(--line-strong); }
  .option.selected { padding: 13px; border: 2px solid var(--text); }
  .option-name { font-size: 14.5px; font-weight: 600; color: var(--text); }
  .refined { margin-top: 4px; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--amber-border); }
  .refined input { accent-color: var(--amber); }
  .refined span { font-size: 14.5px; font-weight: 400; color: var(--text); }
  .go { display: flex; flex-direction: column; gap: 10px; padding-top: 20px; border-top: 1px solid var(--line); }
  .start { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; padding: 0 24px; border-radius: 999px; font-family: var(--sans); font-size: 15.5px; font-weight: 600; box-sizing: border-box; background: transparent; color: var(--dim); border: 1px solid var(--line-strong); width: 100%; cursor: not-allowed; }
  .start.ready { background: var(--text); color: var(--bg); border-color: var(--text); cursor: pointer; }
  .caption { font-size: 12.5px; color: var(--dim); line-height: 1.55; text-align: center; }
  .cant-start { display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; border: 1px solid var(--amber-border); border-radius: 14px; background: rgba(230, 180, 80, 0.06); font-size: 13.5px; line-height: 1.55; overflow-wrap: anywhere; }
  .cant-start strong { font-size: 14.5px; font-weight: 600; color: var(--amber); }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); line-height: 1.5; overflow-wrap: anywhere; }

  /* The review card: the one thing the screen asks for, so it carries the accent. */
  .review { display: flex; flex-direction: column; gap: 28px; padding: clamp(22px, 3vw, 32px); border-radius: 18px; background: var(--deep); border: 1px solid rgba(226, 105, 79, 0.55); }
  .review-top { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 20px 32px; }
  .review-words { flex: 1 1 420px; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  .review-words h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(30px, 4vw, 40px); line-height: 1.1; color: var(--text); }
  .review-words p { margin: 0; max-width: 560px; color: var(--muted); }
  .open { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
  .pages { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 20px; }
  .page { min-width: 0; display: flex; flex-direction: column; gap: 12px; padding: 22px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line-strong); box-sizing: border-box; }
  .page h3 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: 28px; line-height: 1.1; color: var(--text); }
  .page-open { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; margin-top: auto; padding-top: 6px; }
  .page-open .file { overflow-wrap: anywhere; }
  /* In the card's column the words take their own height, not the side-by-side basis the early review gives them. */
  .final-words { flex: none; }
  .page-open .button { max-width: 100%; white-space: normal; text-align: center; height: auto; padding-top: 10px; padding-bottom: 10px; }
  .opens-tab { margin-left: 10px; flex: 0 0 auto; }
  .button.large { min-height: 52px; padding: 0 26px; font-size: 15px; }
  .fact { display: flex; align-items: baseline; gap: 10px; font-size: 13.5px; color: var(--muted); }
  .fact b { font-family: var(--serif); font-weight: 400; font-size: 32px; line-height: 1; color: var(--text); }
  .choices { display: flex; flex-wrap: wrap; gap: 20px; align-items: stretch; }
  .choice { flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 14px; padding: 22px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); box-sizing: border-box; }
  .lead { display: flex; flex-direction: column; gap: 4px; }
  .lead h3 { margin: 0; font-size: 17px; font-weight: 600; color: var(--text); }
  .what { font-size: 13.5px; color: var(--muted); line-height: 1.55; }
  .start-left { align-self: flex-start; }
  .own { display: flex; flex-direction: column; gap: 8px; margin-top: auto; padding-top: 14px; border-top: 1px solid var(--line); }
  .own:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
  .own-title { font-size: 14.5px; font-weight: 500; color: var(--text); }
  .own:first-child .own-title { font-size: 17px; font-weight: 600; }
  .command { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; background: var(--bg); border: 1px solid var(--line-strong); }
  .command .mono { flex: 1 1 180px; min-width: 0; font-size: 12.5px; color: var(--text); overflow-wrap: anywhere; white-space: pre-wrap; }

  .done-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px; padding: 16px 22px; border-radius: 14px; border: 1px solid rgba(156, 196, 154, 0.3); }
  .done-words { display: flex; align-items: center; gap: 14px; min-width: 0; font-size: 14.5px; color: var(--text); overflow-wrap: anywhere; }
  .done-words .mono { font-size: 13px; }
  .plan-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; }
  .empty { margin: 0; font-size: 14px; color: var(--muted); line-height: 1.55; }
  .phases { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  .phases li { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; padding: 14px 0; border-bottom: 1px solid var(--line); }
  .phases li:last-child { border-bottom: 0; padding-bottom: 0; }
  .names { flex: 1 1 240px; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .title-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
  .title { font-size: 16px; font-weight: 500; color: var(--text); }
  .skips { font-size: 12.5px; color: var(--dim); }
</style>
