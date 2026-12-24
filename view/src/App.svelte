<script lang="ts">
  import Requirements from "./screens/Requirements.svelte";
  // The browser view: the shared frame, and the screen for where the feature stands, rendered
  // from the snapshot the event stream carries (technical design, "Snapshot"), at the route the
  // address names ("HTTP API", the phase route). Once the view loses Kiln, every screen keeps
  // the last snapshot and says so ("Connection").
  import { onDestroy, onMount, untrack } from "svelte";
  import ExecutionHistory from "./components/ExecutionHistory.svelte";
  import FeatureHeader from "./components/FeatureHeader.svelte";
  import Pill from "./components/Pill.svelte";
  import ResetFooter from "./components/ResetFooter.svelte";
  import PageNotice from "./components/PageNotice.svelte";
  import TopBar from "./components/TopBar.svelte";
  import { dismissNotice, isDismissed } from "./lib/dismissed-notices.svelte.js";
  import { clockTime } from "./lib/time.js";
  import type { PageConfig } from "./lib/api.js";
  import KilnUpdateStrip from "./components/KilnUpdateStrip.svelte";
  import { KilnUpdateState, pillVersion } from "./lib/kiln-update.svelte.js";
  import { Connection } from "./lib/connection.svelte.js";
  import { Router } from "./lib/router.svelte.js";
  import { setViewContext } from "./lib/view-context.js";
  import Complete from "./screens/Complete.svelte";
  import Exited from "./screens/Exited.svelte";
  import DocumentsFound from "./screens/DocumentsFound.svelte";
  import FolderMissing from "./screens/FolderMissing.svelte";
  import PhaseHandoff from "./screens/PhaseHandoff.svelte";
  import PausedHold from "./screens/PausedHold.svelte";
  import { recoveryPageFor, type PhaseRecoveryPage } from "./lib/phase-recovery-page.js";
  import NeedsYou from "./screens/NeedsYou.svelte";
  import Paused from "./screens/Paused.svelte";
  import PhaseDetail from "./screens/PhaseDetail.svelte";
  import Running from "./screens/Running.svelte";
  import Waiting from "./screens/Waiting.svelte";
  import ModelDefaults from "./screens/ModelDefaults.svelte";
  import RunExit from "./screens/RunExit.svelte";
  import HeldInstruction from "./components/HeldInstruction.svelte";
  import StorageFault from "./components/StorageFault.svelte";
  import ExitWaitingBanner from "./components/ExitWaitingBanner.svelte";
  import { exitedLabel, runExitHref } from "./lib/exit.js";
  import { focusPhase } from "./lib/api.js";
  import { BILLING_LAUNCH_HOLD, phaseInProgress, phaseSnapshot, showsCards } from "./lib/phases-in-progress.js";

  let { config }: { config: PageConfig } = $props();
  // The page's config never changes after load.
  // svelte-ignore state_referenced_locally
  const connection = new Connection(config);
  // svelte-ignore state_referenced_locally
  const router = new Router(config.base);
  // svelte-ignore state_referenced_locally
  setViewContext({ config, router, connection, shown: () => connection.snapshot });
  let now = $state(Date.now());
  let ticker: ReturnType<typeof setInterval> | undefined;
  let stopRouting: (() => void) | undefined;

  let recoveryPage = $state<PhaseRecoveryPage>({ key: "", draft: "", choice: false, unsent: false });
  // A held instruction has the run read Needs you, and its card says why: every screen beneath shows what the run is at (Kiln Run It Again, "What is held").
  const snapshot = $derived.by(() => {
    const now = connection.snapshot;
    return now?.feature.underlyingState ? { ...now, feature: { ...now.feature, state: now.feature.underlyingState } } : now;
  });
  $effect(() => {
    const next = recoveryPageFor(recoveryPage, (pageSnapshot ?? snapshot)?.needsYou?.phaseRecovery);
    if (next !== recoveryPage) recoveryPage = next;
  });
  const connected = $derived(connection.connected);

  const preparation = $derived(snapshot?.continuation?.preparation && !snapshot.phases.find(phase => phase.id === snapshot.continuation?.preparation?.phaseId)?.doneAt ? snapshot.continuation.preparation : undefined);
  // Accepted added work is news until it is built: the notice goes once no phase is left to build,
  // or when the person dismisses it (remembered in this browser, per PRD and acceptance).
  const handbackKey = (notice: { acceptedAt: string }) => `${config.base}|${notice.acceptedAt}`;
  const handback = $derived.by(() => {
    const notice = snapshot?.continuation?.handback;
    if (!notice || notice.remainingCount === 0 || isDismissed(handbackKey(notice))) return undefined;
    const unbuilt = snapshot!.phases.some(phase => (phase.kind ?? "implementation") === "implementation" && phase.state !== "split" && phase.state !== "done");
    return unbuilt ? notice : undefined;
  });
  const lastSeenAt = $derived(connection.lastEventAt);
  // The exit page says it itself.
  const exitWaiting = $derived(router.route.screen !== "exit" && (!!snapshot?.exit?.waiting || !!snapshot?.home?.exiting || !!snapshot?.home?.held));

  /**
   * The phase route renders the live Phase detail while that phase is current, and Full session
   * output while it is stopped with a session or waiting for usage (usage-limit recovery,
   * technical design "Screens"); otherwise it gives way to the progress view. While
   * disconnected, a route keeps its screen.
   */
  const phaseScreen = $derived.by(() => {
    const route = router.route;
    if (route.screen !== "phase" || !snapshot) return undefined;
    // While phases run side by side, each has a page of its own (Kiln Parallel Phases AC-PAGE-01).
    if (showsCards(snapshot) && phaseInProgress(snapshot, route.phaseId)) return route.phaseId;
    if (snapshot.requirements?.rows.some(row => row.details && `req-${row.activityId}` === route.phaseId)) return route.phaseId;
    if (snapshot.activities?.some(row => row.id === route.phaseId && (row.details || row.byHand))) return route.phaseId;
    if (snapshot.current?.phaseId === route.phaseId) return route.phaseId;
    if (snapshot.needsYou?.phaseId === route.phaseId && snapshot.needsYou.sessionId) return route.phaseId;
    if (snapshot.waiting?.phaseId === route.phaseId) return route.phaseId;
    return undefined;
  });

  $effect(() => {
    if (router.route.screen === "phase" && snapshot && connected && phaseScreen === undefined) router.replace(config.base);
  });
  // A phase page acts on its own phase; the progress view on the phase each card names.
  const pagePhase = $derived(phaseScreen !== undefined && snapshot && showsCards(snapshot) ? phaseInProgress(snapshot, phaseScreen) : undefined);
  $effect(() => { focusPhase(config, pagePhase?.key); });
  const pageSnapshot = $derived(pagePhase && snapshot ? phaseSnapshot(snapshot, pagePhase) : undefined);
  const billingLaunchNotice = $derived(pagePhase?.launchHeldByBilling && pagePhase.resumeHeldBy?.reason !== "billing");

  // Kiln's own updates: the strip under the top bar and, after Later, the pill (Kiln Update Notice).
  const update = untrack(() => new KilnUpdateState(config));
  onMount(() => {
    connection.open();
    update.start();
    stopRouting = router.start(window.location);
    ticker = setInterval(() => (now = Date.now()), 1000);
  });
  onDestroy(() => {
    connection.close();
    update.stop();
    stopRouting?.();
    clearInterval(ticker);
  });
</script>

<div class="page">
  <TopBar {connected} lastEventAt={lastSeenAt} {now} home={config.base} {router} latest={pillVersion(update.view)} onShowUpdate={() => void update.act("show")} exited={connection.exited ? exitedLabel(connection.exited, snapshot?.feature.name) : undefined} counts={snapshot?.home ? { needsYou: snapshot.home.needsYou, working: snapshot.home.working } : undefined} countsHref={snapshot?.home?.address} exitHref={snapshot ? runExitHref(snapshot, config.base) : undefined} />
  <KilnUpdateStrip {update} where="run" keeps={update.view && (snapshot?.feature.state === "implementing" || snapshot?.feature.state === "waiting") ? `Updating stops nothing. This build keeps going on ${update.view.running} until it finishes.` : undefined} />
  <!-- While a home screen lists this run, every page leads back to it, in whichever tab the page is (Kiln Home Status and Navigation AC-NAV-02). -->
  {#if snapshot?.home}<nav class="all-work-row" aria-label="All work"><a class="all-work" href={snapshot.home.address} data-all-work><svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 2.5L4 7l4.5 4.5"></path></svg>All work</a></nav>{/if}
  {#if connection.exited}
    <!-- After an exit (Kiln Home Status and Navigation AC-EXIT-07): the exited state replaces every screen, All work above stays as it was, and the page stops updating. -->
    <Exited exit={connection.exited} runName={snapshot?.feature.name} {now} />
  {:else}
  {#if snapshot?.storageFault && router.route.screen !== "exit"}
    <div class="notices"><StorageFault fault={snapshot.storageFault} /></div>
  {/if}
  {#if snapshot?.heldInstruction && router.route.screen !== "exit"}
    <!-- Above everything else on every page of the run, apart from the exit page (Kiln Run It Again AC-HOLD-03). -->
    <div class="notices">{#key snapshot.heldInstruction.receiptId}<HeldInstruction held={snapshot.heldInstruction} {connected} {now} />{/key}</div>
  {/if}
  {#if connection.notice || snapshot?.compatibility?.length || preparation || snapshot?.continuation?.planCheck || handback || exitWaiting || billingLaunchNotice}
    <!-- Notices sit in the page's column, one line each where they can be: a dismiss only on what merely happened. -->
    <div class="notices">
      <!-- While an exit waits for the current step, every page of the run says so (Kiln Home Status and Navigation AC-EXIT-05, AC-EXIT-08). -->
      {#if exitWaiting && snapshot}<ExitWaitingBanner {snapshot} {config} {connected} />{/if}
      {#if connection.notice}<PageNotice tone="info" onDismiss={() => { connection.notice = undefined; }}>{connection.notice}</PageNotice>{/if}
      {#if billingLaunchNotice}<PageNotice tone="info">{BILLING_LAUNCH_HOLD}</PageNotice>{/if}
      {#if snapshot?.compatibility?.length}
        <PageNotice tone="limited" title="Agent compatibility" label="Agent compatibility" stacked>{#each snapshot.compatibility as line}<p>{line}</p>{/each}</PageNotice>
      {/if}
      {#if preparation}
        {@const prepRunning = connected && preparation.active === true}
        <PageNotice tone={prepRunning ? "working" : "info"} title="Phase {preparation.phaseId} · {preparation.stage === "preparation" ? (prepRunning ? "Preparing prerequisites" : "Prerequisite preparation") : preparation.stage === "verification" ? (prepRunning ? "Verifying prepared work" : "Preparation verification") : (prepRunning ? "Implementing additional work" : "Additional work")}" stacked>
          {#if preparation.reason}<p>{preparation.reason}</p>{/if}
          {#each preparation.checks as check}<p class="mono">{check.argv.join(" ")}: {check.outcome} · <a href={check.output}>Check output</a></p>{/each}
        </PageNotice>
      {/if}
      {#if snapshot?.continuation?.planCheck}
        <PageNotice tone="alert" title="Plan needs reconciliation">{snapshot.continuation.planCheck.problem}</PageNotice>
      {:else if handback}
        <PageNotice tone="done" title="{handback.addedPhaseIds.length === 1 ? "Phase" : "Phases"} {handback.addedPhaseIds.join(", ")} added to the plan" meta={clockTime(handback.acceptedAt, new Date(now))} onDismiss={() => dismissNotice(handbackKey(handback))}>{handback.remainingCount} {handback.remainingCount === 1 ? "phase" : "phases"} left to build</PageNotice>
      {/if}
    </div>
  {/if}
  {#if snapshot}
    {#if router.route.screen === "exit"}
      <!-- A run's own exit page (Kiln Home Status and Navigation AC-EXIT-08). -->
      <RunExit {snapshot} {config} {router} {connected} {now} />
    {:else if router.route.screen === "model-defaults"}
      <!-- Model defaults, a page of its own: every PRD's settings or this PRD's, each change saved as it is made, so the browser never asks before the page is left (Kiln Accounts and Usage AC-VIEW-01 to AC-VIEW-08). -->
      <ModelDefaults {snapshot} {connected} {now} />
    {:else if connected && pagePhase && pageSnapshot && (pageSnapshot.needsYou || pageSnapshot.waiting) && !(["pausing", "unconfirmed"].includes(pagePhase.headerState) && pagePhase.current)}
      <!-- One phase's own stop or wait. While it is still pausing with its session, the phase detail keeps showing it. -->
      {#key pagePhase.key}
        {#if pageSnapshot.needsYou?.phaseRecovery && pageSnapshot.liveControl?.pauseNow && !recoveryPage.choice && !recoveryPage.rechecked}<PausedHold snapshot={pageSnapshot} {now} page={recoveryPage} />
        {:else if pageSnapshot.needsYou?.phaseRecovery}<PhaseHandoff snapshot={pageSnapshot} {now} page={recoveryPage} />
        {:else if pageSnapshot.needsYou}<NeedsYou snapshot={pageSnapshot} {now} />
        {:else}<Waiting snapshot={pageSnapshot} {now} heldBy={pagePhase.resumeHeldBy} />{/if}
      {/key}
    {:else if phaseScreen !== undefined}
      {#key phaseScreen}<PhaseDetail snapshot={pageSnapshot ?? snapshot} phaseId={pagePhase?.phaseId ?? phaseScreen} progress={pagePhase} {connected} {now} {lastSeenAt} />{/key}
    {:else if snapshot.feature.state === "folder_missing" && snapshot.folderMissing}
      <FolderMissing {snapshot} {connected} {now} {lastSeenAt} />
    {:else if snapshot.requirements && ["not_started", "early_review", "final_review"].includes(snapshot.feature.state)}
      <Requirements {snapshot} {config} {connected} {now} {lastSeenAt} />
    {:else if snapshot.feature.state === "not_started" && snapshot.documents}
      <DocumentsFound {snapshot} {config} {connected} {lastSeenAt} {now} />
    {:else if snapshot.requirements?.beforePrd && !snapshot.restartReviewCheckFailed}
      <!-- The method puts a step before the PRD next, which Kiln doesn't run (Kiln Requirements Stages AC-PLAN-08). -->
      <main class="page-main">
        <FeatureHeader repositoryName={snapshot.feature.repositoryLabel} prdFolder={snapshot.feature.prdFolder} location={snapshot.feature.location} name={snapshot.feature.name} layout="progress"><Pill tone="amber" icon="warning" large>Needs you</Pill><span class="before-prd-fact">{snapshot.requirements.beforePrd.title} comes first</span></FeatureHeader>
        <section class="card before-prd"><h2>{snapshot.requirements.beforePrd.title} comes before the PRD.</h2>
          <p>The Enso Method puts <span class="mono">{snapshot.requirements.beforePrd.skill}</span> next for this work, and Kiln starts at the PRD. Run it in a session of your own, commit what it writes, then reset Kiln for this PRD below and start again.</p></section>
      </main>
    {:else if connected && showsCards(snapshot)}
      <Running {snapshot} {connected} {now} {lastSeenAt} />
    {:else if snapshot.feature.state === "needs_you" && snapshot.needsYou && connected}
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
    {#if router.route.screen !== "exit"}
      {#key snapshot.continuation?.acceptance?.newExecutionId}<ExecutionHistory {snapshot} {config} {connected} />{/key}
      <!-- The reset line comes after everything else on the page, Earlier deliveries included (run restart AC-RESET-01). -->
      {#if snapshot.reset}<ResetFooter control={snapshot.reset} {config} {connected} />{/if}
    {/if}
  {/if}
  {/if}
</div>

<style>
  /* In the page's column, with the screen beneath starting a short gap below rather than at its usual top padding. */
  .notices { max-width: 1120px; margin: 0 auto; padding: 20px clamp(16px, 4vw, 32px) 0; box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; }
  .notices + :global(main) { padding-top: 24px; }
  .all-work-row { max-width: 1120px; margin: 0 auto; padding: 16px clamp(16px, 4vw, 32px) 0; box-sizing: border-box; }
  .all-work-row + :global(main) { padding-top: 24px; }
  .all-work-row + .notices { padding-top: 12px; }
  .all-work { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; font-size: 14px; color: var(--muted); text-decoration: none; }
  .all-work:hover { color: var(--text); }
  .page { min-height: 100vh; }
  .before-prd-fact { font-size: 14px; color: var(--muted); }
  .before-prd { border-color: var(--amber-border); }
  .before-prd h2 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(26px, 3.4vw, 34px); line-height: 1.15; color: var(--text); }
  .before-prd p { margin: 0; max-width: 640px; font-size: 15px; color: var(--muted); }
</style>
