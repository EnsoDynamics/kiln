<script lang="ts">
  import { mergeAllowedLine, NEVER_LINE, pushAllowedLine } from "../../../src/engine/authority-statement.js";
  import BusyStatus from "./BusyStatus.svelte";
  import AccountsCard from "./AccountsCard.svelte";
  // Documents found (docs/design/mockups/kiln-screen-documents-found.html): what Kiln found
  // beside the PRD (PRD AC-START-04), the refinement confirmation (AC-START-05), what Kiln may and
  // may not do (AC-START-08), and Start. A multi-repository PRD (docs/changes/
  // kiln-multi-repo-delivery/mockups/kiln-screen-documents-found-repositories.html) shows each
  // phase's repositories (multi-repo AC-REPO-03). Either says sessions can add a repository
  // (AC-ADD-01, AC-SPACE-03).
  // Start from (run restart AC-FROM-01 to 05, AC-CURRENT-01, mockup docs/changes/kiln-run-restart/
  // mockups/kiln-run-restart.html): a new feature branch or one that already exists; on an existing
  // branch What Kiln found reads the plan where the first session starts, Feature branch is a list,
  // the base reads PR into, and an untouched branch behind its base gets the catch-up offer.
  // It fills the start page's Models and Settings tabs and its start card (Kiln Follow Your Run UI
  // AC-START-01). Each phase Kiln will start says what it will skip, and an audit at a limit of 0 says it is
  // skipped for this PRD in place of its choices (Kiln Optional Implementation Steps AC-SHOW-03,
  // AC-ZERO-03, mockup 3).
  import ExecutionHistory from "./ExecutionHistory.svelte";
  import ModelsTab from "./ModelsTab.svelte";
  import PrdPage from "./PrdPage.svelte";
  import SettingsTab from "./SettingsTab.svelte";
  import UnreadableSettings from "./UnreadableSettings.svelte";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { StartPause } from "../../../src/engine/start-from.js";
  import { inUseAgent, mergeAgent, neededAgents } from "../lib/agents.js";
  import { start, type PageConfig } from "../lib/api.js";
  import {
    assumptionsLine,
    closedPhasesLine,
    planSourceLine,
    startCountLine,
    designLine,
    prdLine,
    startState,
  } from "../lib/documents-found.js";
  import { countWord, repositoryLabel } from "../lib/progress.js";

  let { snapshot, config, connected, lastSeenAt, now = Date.now() }: { snapshot: Snapshot; config: PageConfig; connected: boolean; lastSeenAt?: number | undefined; now?: number } = $props();

  const documents = $derived(snapshot.documents!);
  const settings = $derived(snapshot.settings);
  /** A setting on its way: Start waits, so the run never begins on another than the page shows. */
  let savingSettings = $state(false);
  // Each agent the run can use, its account and readiness (Kiln Phase Model Tiers AC-AGENTS-01 to 03).
  const agents = $derived(neededAgents(snapshot));
  const fallbackWarning = $derived(settings.models.fallback.warning);
  // A fallback-only agent's problem is told by the warning instead.
  const readiness = $derived(agents.filter((agent) => agent.readinessErrors?.length && agent.agentId !== fallbackWarning?.agentId));
  const multi = $derived(snapshot.feature.multiRepository);
  const repositoryName = $derived(snapshot.feature.repositoryName);
  const prdLabel = $derived(snapshot.feature.repositoryLabel);
  const startFrom = $derived(documents.start);
  const existing = $derived(startFrom?.from === "existing");
  const sourceLine = $derived(startFrom ? planSourceLine(startFrom) : undefined);
  const startRepository = (name: string) => startFrom?.repositories.find((repository) => repository.name === name);
  const prdStart = $derived(startRepository(repositoryName));
  const pullRequest = $derived(existing ? prdStart?.pullRequest : undefined);
  const offer = $derived(existing ? startFrom?.catchUp : undefined);
  const catchUpTicked = $derived(startFrom?.bringUpToDate ?? true);
  const startLabel = $derived(startFrom?.startAt ? `Start at Phase ${startFrom.startAt.id}` : "Start");
  const closedLine = $derived(documents.plan ? closedPhasesLine(documents.plan.phases, startFrom) : undefined);

  // The confirmation box belongs to the view: the same tab keeps it ticked, and a reload asks again.
  let refined = $state(false);
  let pressing = $state(false);
  let startReason = $state<string | undefined>(undefined);
  // A paused Start takes the button's place until Start anyway or a settings change (run restart AC-FROM-06).
  let paused = $state<StartPause | undefined>(undefined);
  // Every document read and every check passed, or something to look at first.
  const allPassed = $derived(documents.checks.every(one => one.passed && !one.locate));
  const startNow = $derived(startState(snapshot, refined, connected));
  // While a row asks, the status line says what to tell Kiln first (find repositories anywhere "Asking Before Start").
  const asking = $derived(snapshot.repositories.filter((row) => row.question !== undefined));
  const lead = $derived(asking.length === 0
    ? "Review what Kiln found and how it will deliver, then start."
    : asking.length > 1
      ? `Tell Kiln where ${countWord(asking.length)} repositories are, then review and start.`
      : asking[0]!.question!.kind === "which" ? "Tell Kiln which checkout to use, then review and start." : "Tell Kiln where one repository is, then review and start.");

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

{#snippet modelsTab()}
  <ModelsTab {snapshot} {connected}>
    <div class="field">
      {#each agents as agent (agent.agentId)}{#if agent.modelListError}<span class="message">{agent.modelListError}</span>{/if}{/each}
      {#if settings.models.problem && snapshot.modelsTab.table}<span class="message">{settings.models.problem}</span>{/if}
      {#if fallbackWarning}<span class="fallback-warning"><strong>The fallback’s agent, {fallbackWarning.agent}, isn’t ready</strong><span class="message">{fallbackWarning.problem} {fallbackWarning.remedy} Until then, this run waits at a usage limit as if the fallback were off.</span></span>{/if}
      <span class="help">Listed models do not guarantee account access.</span>
    </div>
    {#each readiness as agent (agent.agentId)}<p class="message">{agent.readinessErrors!.join(" ")}</p>{/each}
  </ModelsTab>
{/snippet}

{#snippet settingsTab()}<SettingsTab {snapshot} {connected} bind:saving={savingSettings} changed={paused?.changed} onchange={() => { startReason = undefined; paused = undefined; }} />{/snippet}

{#snippet startCard()}
  <section class="panel before" aria-labelledby="start-h">
    <h2 id="start-h">Ready to build?</h2>
    <p class="lead">{lead}</p>
    {#if snapshot.settingsRows.unreadable}<UnreadableSettings unreadable={snapshot.settingsRows.unreadable} />{/if}
    <details class="found" open={!allPassed}>
      <summary><span class="found-name">What Kiln found</span><span class="item-line">{allPassed ? "Every check passed." : "A check needs you."}</span></summary>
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
          </div>
        </li>{/if}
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
    </details>
    <span class="explain">Kiln can’t tell from the files whether these documents went through requirements refinement; that workflow deletes its working file when it finishes.</span>
    <label for="refined" class="refined">
      <input id="refined" type="checkbox" bind:checked={refined} disabled={!connected || documents.starting === true} />
      <span>These documents have been through requirements refinement</span>
    </label>
    <div class="go">
      {#if paused}
        <div class="paused" role="alert">
          <span class="paused-tag">Paused · nothing has started</span>
          <strong class="paused-head">{paused.headline}</strong>
          <span class="paused-detail">{paused.detail}</span>
          <button type="button" class="start anyway" class:ready={startNow.enabled} class:busy={pressing} aria-busy={pressing} disabled={!startNow.enabled || pressing || savingSettings} onclick={pressStart}>Start anyway</button>
          <span class="help">{paused.caution}</span>
        </div>
      {:else}
        <button type="button" class="start" class:ready={startNow.enabled} class:busy={pressing} aria-busy={pressing} disabled={!startNow.enabled || pressing || savingSettings} onclick={pressStart}>{startLabel}</button>
      {/if}
      {#if pressing}<BusyStatus text={`Setting up the run and launching ${inUseAgent(snapshot)?.agent ?? "Claude Code"}.`} />{/if}
      {#if startNow.asks && closedLine}<span class="help">{closedLine} <span class="asks">{startNote}</span></span>
      {:else if closedLine || startNote}<span class="help" class:asks={startNow.asks}>{[closedLine, startNote].filter(Boolean).join(" ")}</span>{/if}
      {#if cantStart}<div class="cant-start" role="alert"><strong>Can’t start</strong><span>{cantStart}</span></div>{/if}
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
  </section>
{/snippet}

{#snippet accountsCard()}<AccountsCard {snapshot} {connected} {now} />{/snippet}

{#snippet below()}{#key snapshot.continuation?.acceptance?.newExecutionId}<ExecutionHistory {snapshot} {config} {connected} />{/key}{/snippet}

<PrdPage {snapshot} {connected} {now} {lastSeenAt} page="start" models={modelsTab} settings={settingsTab} start={startCard} accounts={accountsCard} {below} />

{#snippet check(size: number, inline = false)}
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="#9cc49a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class={inline ? "mark" : size === 16 ? "found-mark" : undefined}><path d="M3 8.5l3 3 7-7"></path></svg>
{/snippet}

<style>
  .lead { font-size: 14px; color: var(--muted); }
  .panel { background: var(--panel); border: 1px solid var(--line); border-radius: 18px; padding: 28px; box-sizing: border-box; }
  .found { border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); padding: 12px 0; }
  .found summary { cursor: pointer; }
  .found-name { font-size: 14px; font-weight: 600; color: var(--text); margin-right: 10px; }
  .found-list { margin-top: 12px; }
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
  .source-box { display: flex; flex-direction: column; gap: 4px; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--line-strong); font-size: 13.5px; color: var(--muted); }
  .source-box.closed-on { border-color: var(--amber-border); }
  .checks .failed { display: inline-flex; align-items: center; gap: 6px; color: var(--amber); flex-basis: 100%; }
  .checks { display: flex; flex-wrap: wrap; gap: 6px 18px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 13px; color: var(--muted); }
  .passed { display: inline-flex; align-items: center; gap: 6px; }
  .check-name { font-size: 12px; color: var(--text); }
  .field { display: flex; flex-direction: column; gap: 6px; }
  label { font-size: 13px; font-weight: 500; color: var(--muted); }
  input:disabled { opacity: 0.6; }
  .help { font-size: 12.5px; font-weight: 400; color: var(--dim); line-height: 1.55; }
  .message { font-size: 12.5px; font-weight: 400; color: var(--amber); line-height: 1.55; }
  .help.asks, .help .asks { color: var(--amber); }
  .checks .locate { display: inline-flex; align-items: center; gap: 6px; color: var(--amber); }
  .fallback-warning { display: flex; flex-direction: column; gap: 2px; font-size: 13px; color: var(--text); }
  .refined input { width: 18px; height: 18px; margin: 2px 0 0; }
  .before { display: flex; flex-direction: column; gap: 16px; padding: 24px clamp(16px, 4vw, 26px); }
  .before h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: 26px; line-height: 1.15; color: var(--text); }
  .before .lead { margin: 0; }
  .go { display: flex; flex-direction: column; gap: 10px; }
  .column { display: flex; flex-direction: column; gap: 10px; }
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
</style>
