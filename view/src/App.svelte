<script lang="ts">
  import Requirements from "./screens/Requirements.svelte";
  // The browser view: the shared frame, and the screen for where the feature stands, rendered
  // from the snapshot the event stream carries (technical design, "Snapshot"), at the route the
  // address names ("HTTP API", the phase route). Once the view loses Kiln, every screen keeps
  // the last snapshot and says so ("Connection").
  import { onDestroy, onMount } from "svelte";
  import ExecutionHistory from "./components/ExecutionHistory.svelte";
  import FeatureHeader from "./components/FeatureHeader.svelte";
  import Pill from "./components/Pill.svelte";
  import ResetFooter from "./components/ResetFooter.svelte";
  import TopBar from "./components/TopBar.svelte";
  import { newerVersion, type PageConfig } from "./lib/api.js";
  import { Connection } from "./lib/connection.svelte.js";
  import { modelDefaultsDraft } from "./lib/model-defaults-draft.svelte.js";
  import { Router } from "./lib/router.svelte.js";
  import { setViewContext } from "./lib/view-context.js";
  import Complete from "./screens/Complete.svelte";
  import Exited from "./screens/Exited.svelte";
  import DocumentsFound from "./screens/DocumentsFound.svelte";
  import FolderMissing from "./screens/FolderMissing.svelte";
  import PhaseHandoff from "./screens/PhaseHandoff.svelte";
  import PausedHold from "./screens/PausedHold.svelte";
  import type { PhaseRecoveryPage } from "./lib/phase-recovery-page.js";
  import NeedsYou from "./screens/NeedsYou.svelte";
  import Paused from "./screens/Paused.svelte";
  import PhaseDetail from "./screens/PhaseDetail.svelte";
  import Running from "./screens/Running.svelte";
  import Waiting from "./screens/Waiting.svelte";
  import ModelDefaults from "./screens/ModelDefaults.svelte";

  let { config }: { config: PageConfig } = $props();
  // The page's config never changes after load.
  // svelte-ignore state_referenced_locally
  const connection = new Connection(config);
  // svelte-ignore state_referenced_locally
  const router = new Router(config.base);
  // svelte-ignore state_referenced_locally
  setViewContext({ config, router, connection });
  let now = $state(Date.now());
  let ticker: ReturnType<typeof setInterval> | undefined;
  let stopRouting: (() => void) | undefined;

  let recoveryPage = $state<PhaseRecoveryPage>({ key: "", draft: "", choice: false, unsent: false });
  const snapshot = $derived(connection.snapshot);
  $effect(() => {
    const recovery = snapshot?.needsYou?.phaseRecovery;
    const target = recovery?.target;
    const key = target ? JSON.stringify(target) : undefined;
    const attemptKey = target && recovery?.attemptStartedAt ? JSON.stringify([target.executionId, target.phaseKey, target.sessionId, recovery.attemptStartedAt]) : undefined;
    if (key && key !== recoveryPage.key) {
      // A deferred refusal creates a new stop/hold, but did not deliver the reply or start a turn.
      // Rebind that exact attempt's draft only; another turn/session always starts empty.
      const draft = attemptKey && attemptKey === recoveryPage.attemptKey ? recoveryPage.draft : "";
      recoveryPage = { key, attemptKey, draft, choice: false, unsent: !!draft };
    }
  });
  const connected = $derived(connection.connected);
  // Both settings files' revision; the Model defaults page reads them again when it changes.
  const modelsKey = $derived(snapshot?.settings.models.revision ?? "");
  const lastSeenAt = $derived(connection.lastEventAt);

  /**
   * The phase route renders the live Phase detail while that phase is current, and Full session
   * output while it is stopped with a session or waiting for usage (usage-limit recovery,
   * technical design "Screens"); otherwise it gives way to the progress view. While
   * disconnected, a route keeps its screen.
   */
  const phaseScreen = $derived.by(() => {
    const route = router.route;
    if (route.screen !== "phase" || !snapshot) return undefined;
    if (snapshot.activities?.some(row => row.id === route.phaseId && row.details)) return route.phaseId;
    if (snapshot.current?.phaseId === route.phaseId) return route.phaseId;
    if (snapshot.needsYou?.phaseId === route.phaseId && snapshot.needsYou.sessionId) return route.phaseId;
    if (snapshot.waiting?.phaseId === route.phaseId) return route.phaseId;
    return undefined;
  });

  $effect(() => {
    if (router.route.screen === "phase" && snapshot && connected && phaseScreen === undefined) router.replace(config.base);
  });

  // Unsaved changes on Model defaults are kept in page memory, so reloading, closing the tab or
  // leaving Kiln's address would lose them: the browser asks first (Kiln Model Modes AC-SAVE-02).
  const beforeUnload = (event: BeforeUnloadEvent) => { if (modelDefaultsDraft.pending) { event.preventDefault(); event.returnValue = ""; } };

  let latest = $state<string | undefined>();
  onMount(() => {
    connection.open();
    void newerVersion(config).then(answer => (latest = answer));
    stopRouting = router.start(window.location);
    ticker = setInterval(() => (now = Date.now()), 1000);
  });
  onDestroy(() => {
    connection.close();
    stopRouting?.();
    clearInterval(ticker);
  });
</script>

<svelte:window onbeforeunload={beforeUnload} />

<div class="page">
  <TopBar {connected} lastEventAt={lastSeenAt} {now} home={config.base} {router} {latest} exited={!!connection.exited} />
  {#if connection.exited}
    <!-- Exit Kiln (Kiln After Delivery AC-EXIT-02): the exited state replaces every screen and the page stops updating. -->
    <Exited exit={connection.exited} several={(snapshot?.pullRequests?.length ?? 0) > 1 || (snapshot?.repositories.length ?? 0) > 1} {now} />
  {:else}
  {#if connection.notice}<div class="command-notice" role="status">{connection.notice}<button type="button" onclick={() => { connection.notice = undefined; }}>Dismiss</button></div>{/if}
  {#if snapshot}
    {#if snapshot.compatibility?.length}
      <div class="command-notice" role="status" aria-label="Agent compatibility"><div><strong>Agent compatibility</strong>{#each snapshot.compatibility as line}<p>{line}</p>{/each}</div></div>
    {/if}
    {#if snapshot.continuation?.preparation && !snapshot.phases.find(phase => phase.id === snapshot.continuation?.preparation?.phaseId)?.doneAt}
      {@const preparation = snapshot.continuation.preparation}
      <div class="command-notice" role="status"><div><strong>Phase {preparation.phaseId}: {preparation.stage === "preparation" ? "Preparing prerequisites" : preparation.stage === "verification" ? "Verifying prepared work" : "Implementing additional work"}</strong>
        {#if preparation.reason}<p>{preparation.reason}</p>{/if}
        {#each preparation.checks as check}<p>{check.argv.join(" ")}: {check.outcome} <a href={check.output}>Check output</a></p>{/each}
      </div></div>
    {/if}
    {#if snapshot.continuation?.planCheck}
      <div class="command-notice" role="alert"><div><strong>Plan needs reconciliation</strong><p>{snapshot.continuation.planCheck.problem}</p></div></div>
    {:else if snapshot.continuation?.handback}
      {@const notice = snapshot.continuation.handback}
      <div class="command-notice" role="status"><div><strong>Added work accepted</strong><p>Phases {notice.addedPhaseIds.join(", ")} added · {notice.remainingCount} unfinished phases remain.</p><p>Plan: {notice.source}</p></div></div>
    {/if}
    {#if router.route.screen === "model-defaults"}
      <!-- Model defaults, a page of its own: the settings in force for this PRD, its own or every PRD's (Kiln Phase Model Tiers AC-DEFAULT-02; Kiln Model Modes AC-SAVE-05). -->
      <ModelDefaults featureName={snapshot.feature.name} {connected} changed={modelsKey} agents={snapshot.agents} />
    {:else if phaseScreen !== undefined}
      {#key phaseScreen}<PhaseDetail {snapshot} phaseId={phaseScreen} {connected} {now} {lastSeenAt} />{/key}
    {:else if snapshot.feature.state === "folder_missing" && snapshot.folderMissing}
      <FolderMissing {snapshot} {connected} {now} {lastSeenAt} />
    {:else if snapshot.requirements && ["not_started", "early_review", "final_review"].includes(snapshot.feature.state)}
      <Requirements {snapshot} {config} {connected} {now} {lastSeenAt} />
    {:else if snapshot.feature.state === "not_started" && snapshot.documents}
      <DocumentsFound {snapshot} {config} {connected} {lastSeenAt} {now} />
    {:else if snapshot.requirements?.beforePrd}
      <!-- The method puts a step before the PRD next, which Kiln doesn't run (Kiln Requirements Stages AC-PLAN-08). -->
      <main class="page-main">
        <FeatureHeader repositoryName={snapshot.feature.repositoryLabel} prdFolder={snapshot.feature.prdFolder} location={snapshot.feature.location} name={snapshot.feature.name} layout="progress"><Pill tone="amber" icon="warning" large>Needs you</Pill><span class="before-prd-fact">{snapshot.requirements.beforePrd.title} comes first</span></FeatureHeader>
        <section class="card before-prd"><h2>{snapshot.requirements.beforePrd.title} comes before the PRD.</h2>
          <p>The Enso Method puts <span class="mono">{snapshot.requirements.beforePrd.skill}</span> next for this work, and Kiln starts at the PRD. Run it in a session of your own, commit what it writes, then reset Kiln for this PRD below and start again.</p></section>
      </main>
    {:else if snapshot.feature.state === "needs_you" && connected}
      <!-- A held Pause now gets its own screen until Resume finds the work complete, when the recovery page's advance flow takes over (Kiln Pause Now, "The Paused Page"). -->
      {#if snapshot.needsYou?.phaseRecovery && snapshot.liveControl?.pauseNow && !recoveryPage.choice && !recoveryPage.rechecked}<PausedHold {snapshot} {now} page={recoveryPage} />
      {:else if snapshot.needsYou?.phaseRecovery}<PhaseHandoff {snapshot} {now} page={recoveryPage} />{:else}<NeedsYou {snapshot} {now} />{/if}
    {:else if snapshot.feature.state === "waiting" && connected}
      <Waiting {snapshot} {now} />
    {:else if snapshot.feature.state === "paused"}
      <Paused {snapshot} {connected} {now} {lastSeenAt} />
    {:else if snapshot.feature.state === "complete"}
      <Complete {snapshot} {connected} {now} {lastSeenAt} {config} />
    {:else}
      <Running {snapshot} {connected} {now} {lastSeenAt} />
    {/if}
    {#key snapshot.continuation?.acceptance?.newExecutionId}<ExecutionHistory {snapshot} {config} {connected} />{/key}
    <!-- The reset line comes after everything else on the page, Earlier deliveries included (run restart AC-RESET-01). -->
    {#if snapshot.reset}<ResetFooter control={snapshot.reset} {config} {connected} />{/if}
  {/if}
  {/if}
</div>

<style>
  .command-notice button { flex-shrink: 0; white-space: nowrap; overflow-wrap: normal; }
  .command-notice { overflow-wrap: anywhere; margin: 16px 28px; padding: 16px; border: 1px solid var(--line); border-radius: 10px; color: var(--text); display: flex; justify-content: space-between; gap: 16px; }
  .page { min-height: 100vh; }
  .before-prd-fact { font-size: 14px; color: var(--muted); }
  .before-prd { border-color: var(--amber-border); }
  .before-prd h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(26px, 3.4vw, 34px); line-height: 1.15; color: var(--text); }
  .before-prd p { margin: 0; max-width: 640px; font-size: 15px; color: var(--muted); }
</style>
