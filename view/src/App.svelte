<script lang="ts">
  // The browser view: the shared frame, and the page the address names, rendered from the snapshot
  // the event stream carries: the PRD's start page or its run page, whichever its state gives, a
  // session's page, or Model defaults (Kiln Follow Your Run UI, "Pages and Addresses"). Once the view
  // loses Kiln, every page keeps the last snapshot, stops its clocks and says so ("Connection").
  import { onDestroy, onMount, untrack } from "svelte";
  import BackButton from "./components/BackButton.svelte";
  import ExecutionHistory from "./components/ExecutionHistory.svelte";
  import ResetFooter from "./components/ResetFooter.svelte";
  import PageNotice from "./components/PageNotice.svelte";
  import TopBar from "./components/TopBar.svelte";
  import { dismissNotice, isDismissed } from "./lib/dismissed-notices.svelte.js";
  import { clockTime } from "./lib/time.js";
  import type { PageConfig } from "./lib/api.js";
  import PhaseDocumentPanel from "./components/PhaseDocumentPanel.svelte";
  import KilnUpdateStrip from "./components/KilnUpdateStrip.svelte";
  import { KilnUpdateState, pillVersion } from "./lib/kiln-update.svelte.js";
  import { Connection } from "./lib/connection.svelte.js";
  import { dropsTab, Router, tabPath } from "./lib/router.svelte.js";
  import { addressed, sessionRow } from "./lib/plan.js";
  import { DocumentPanel } from "./lib/phase-summary.svelte.js";
  import { PlanSections } from "./lib/plan-sections.svelte.js";
  import { RecoveryPages } from "./lib/recovery-pages.svelte.js";
  import { setViewContext } from "./lib/view-context.js";
  import Exited from "./screens/Exited.svelte";
  import FolderMissing from "./screens/FolderMissing.svelte";
  import RunPage from "./screens/RunPage.svelte";
  import SessionPage from "./screens/SessionPage.svelte";
  import StartPage from "./screens/StartPage.svelte";
  import ModelDefaults from "./screens/ModelDefaults.svelte";
  import RunExit from "./screens/RunExit.svelte";
  import RunHeld from "./components/RunHeld.svelte";
  import ExitWaitingBanner from "./components/ExitWaitingBanner.svelte";
  import { exitedLabel, runExitHref } from "./lib/exit.js";
  import { focusPhase } from "./lib/api.js";
  import { ACCOUNT_LAUNCH_HOLD, BILLING_LAUNCH_HOLD, phaseInProgress, showsCards } from "./lib/phases-in-progress.js";

  let { config }: { config: PageConfig } = $props();
  // The page's config never changes after load.
  // svelte-ignore state_referenced_locally
  const connection = new Connection(config);
  // svelte-ignore state_referenced_locally
  const router = new Router(config.base);
  const documentPanel = new DocumentPanel();
  // svelte-ignore state_referenced_locally
  setViewContext({ config, router, connection, shown: () => connection.snapshot, planSections: new PlanSections(), recoveryPages: new RecoveryPages(), documentPanel });
  let now = $state(Date.now());
  let ticker: ReturnType<typeof setInterval> | undefined;
  let stopRouting: (() => void) | undefined;

  // A held instruction has the run read Needs you, and its card says why: every screen beneath shows what the run is at (Kiln Run It Again, "What is held").
  const snapshot = $derived.by(() => {
    const now = connection.snapshot;
    return now?.feature.underlyingState ? { ...now, feature: { ...now.feature, state: now.feature.underlyingState } } : now;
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
  // Every clock on a page stands still at the last word from Kiln once the connection is lost.
  const shownNow = $derived(connected ? now : (lastSeenAt ?? now));
  // The exit page says it itself.
  const exitWaiting = $derived(router.route.screen !== "exit" && (!!snapshot?.exit?.waiting || !!snapshot?.home?.exiting || !!snapshot?.home?.held));

  /**
   * The session page's address opens for work in progress, and for finished or stopped work with a
   * session to read; otherwise it gives way to the PRD's own page. While disconnected it stays.
   */
  const phaseScreen = $derived.by(() => {
    if (router.route.screen !== "phase" || !snapshot) return undefined;
    const route = { ...router.route, phaseId: addressed(snapshot, router.route.phaseId) };
    // While phases run side by side, each has a page of its own (Kiln Parallel Phases AC-PAGE-01).
    if (showsCards(snapshot) && phaseInProgress(snapshot, route.phaseId)) return route.phaseId;
    const row = sessionRow(snapshot, route.phaseId, route.execution);
    if (row?.details || row?.byHand) return route.phaseId;
    if (snapshot.current?.phaseId === route.phaseId) return route.phaseId;
    if (snapshot.needsYou?.phaseId === route.phaseId && (snapshot.needsYou.sessionId || snapshot.needsYou.ranBefore)) return route.phaseId;
    if (snapshot.waiting?.phaseId === route.phaseId) return route.phaseId;
    return undefined;
  });

  // A snapshot that moves the PRD between its start page and its run page opens the new page's own tab, at its top. The run page that takes the Folder missing page's place opens at its top too.
  let pageBefore: "start" | "run" | undefined;
  let missingBefore = false;
  $effect(() => {
    const page = snapshot?.page;
    const missing = snapshot ? snapshot.feature.state === "folder_missing" : missingBefore;
    const moved = dropsTab(pageBefore, page);
    if ((moved || missingBefore && !missing) && untrack(() => router.route.screen === "progress")) {
      if (moved && untrack(() => router.tab)) router.replace(config.base);
      window.scrollTo(0, 0);
    }
    pageBefore = page ?? pageBefore;
    missingBefore = missing;
  });
  // The one way back, to a fixed place, so it also works on a page opened from a link (AC-BACK-01).
  const back = $derived.by(() => {
    if (!snapshot || connection.exited) return snapshot?.home ? { href: snapshot.home.address, label: "All work" } : undefined;
    if (router.route.screen === "phase") return { href: config.base, label: "Back to the run", router };
    if (router.route.screen === "model-defaults") return { href: tabPath(config.base, "models"), label: `Back to ${snapshot.feature.name}`, router };
    return snapshot.home ? { href: snapshot.home.address, label: "All work" } : undefined;
  });

  $effect(() => {
    if (router.route.screen === "phase" && snapshot && connected && phaseScreen === undefined) router.replace(config.base);
  });
  // A phase page acts on its own phase; the progress view on the phase each card names.
  const pagePhase = $derived(phaseScreen !== undefined && snapshot && showsCards(snapshot) ? phaseInProgress(snapshot, phaseScreen) : undefined);
  $effect(() => { focusPhase(config, pagePhase?.key); });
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
  <KilnUpdateStrip {update} where="run" workKnown={!!snapshot} keeps={update.view && (snapshot?.feature.state === "implementing" || snapshot?.feature.state === "waiting") ? `Updating stops nothing. This build keeps going on ${update.view.running} until it finishes.` : undefined} />
  <!-- Notices stand beside the way back where there is room, so they push little of the page down (Kiln Follow Your Run UI AC-NOW-03). -->
  <div class="above" class:beside={back}>
  {#if back}<BackButton {...back} />{/if}
  {#if !connection.exited && (connection.notice || snapshot?.compatibility?.length || preparation || snapshot?.continuation?.planCheck || handback || exitWaiting || billingLaunchNotice)}
    <!-- Notices sit in the page's column, one line each where they can be: a dismiss only on what merely happened. -->
    <div class="notices">
      <!-- While an exit waits for the current step, every page of the run says so (Kiln Home Status and Navigation AC-EXIT-05, AC-EXIT-08). -->
      {#if exitWaiting && snapshot}<ExitWaitingBanner {snapshot} {config} {connected} />{/if}
      {#if connection.notice}<PageNotice tone="info" onDismiss={() => { connection.notice = undefined; }}>{connection.notice}</PageNotice>{/if}
      {#if billingLaunchNotice}<PageNotice tone="info">{snapshot?.runStops?.some(stop => stop.accountCheckFailed) ? ACCOUNT_LAUNCH_HOLD : BILLING_LAUNCH_HOLD}</PageNotice>{/if}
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
  </div>
  {#if connection.exited}
    <!-- After an exit (Kiln Home Status and Navigation AC-EXIT-07): the exited state replaces every screen, All work above stays as it was, and the page stops updating. -->
    <Exited exit={connection.exited} runName={snapshot?.feature.name} {now} />
  {:else}
  {#if snapshot}
    <!-- Every page of the PRD has the card of a held instruction under its bar; these two pages have no bar. -->
    {#if router.route.screen === "model-defaults" || router.route.screen !== "exit" && phaseScreen === undefined && snapshot.feature.state === "folder_missing"}<div class="notices"><RunHeld {snapshot} {connected} now={shownNow} /></div>{/if}
    {#if router.route.screen === "exit"}
      <!-- A run's own exit page (Kiln Home Status and Navigation AC-EXIT-08). -->
      <RunExit {snapshot} {config} {router} {connected} {now} />
    {:else if router.route.screen === "model-defaults"}
      <!-- Model defaults, a page of its own for every PRD's models, each change saved as it is made (Kiln Follow Your Run UI AC-MODELS-06). A PRD's own are on its Models tab. -->
      <ModelDefaults {snapshot} {connected} now={shownNow} />
    {:else if phaseScreen !== undefined}
      <SessionPage {snapshot} phaseId={phaseScreen} execution={router.route.screen === "phase" ? router.route.execution : undefined} line={router.route.screen === "phase" ? router.route.line : undefined} session={router.route.screen === "phase" ? router.route.session : undefined} progress={pagePhase} {connected} now={shownNow} {lastSeenAt} />
    {:else if snapshot.feature.state === "folder_missing" && snapshot.folderMissing}
      <FolderMissing {snapshot} {connected} now={shownNow} {lastSeenAt} />
      {#key snapshot.continuation?.acceptance?.newExecutionId}<ExecutionHistory {snapshot} {config} {connected} />{/key}
    {:else if snapshot.page === "start"}
      <StartPage {snapshot} {config} {connected} now={shownNow} {lastSeenAt} />
    {:else}
      <RunPage {snapshot} {config} {connected} now={shownNow} {lastSeenAt} />
    {/if}
    <!-- The reset line comes after everything else on the page, Earlier deliveries included (run restart AC-RESET-01). -->
    {#if router.route.screen !== "exit" && snapshot.reset}<ResetFooter control={snapshot.reset} {config} {connected} />{/if}
  {/if}
  {/if}
  <PhaseDocumentPanel panel={documentPanel} />
</div>

<style>
  /* In the page's column, with the screen beneath starting a short gap below rather than at its usual top padding. */
  .notices { max-width: 1240px; margin: 0 auto; padding: 10px clamp(16px, 4vw, 32px) 0; box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; }
  @media (min-width: 960px) {
    .above { display: flex; align-items: flex-start; max-width: 1240px; margin: 0 auto; }
    .above > :global(.back-row) { flex: 0 1 auto; margin: 0; max-width: 40%; }
    .above > .notices { flex: 1 1 0; min-width: 0; margin: 0; }
    .above.beside > .notices { padding: 12px clamp(16px, 4vw, 32px) 0 0; }
  }
  .page { min-height: 100vh; }
</style>
