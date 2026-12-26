<script lang="ts">
  // A run's own exit page, at `/<PRD folder name>/exit` (Kiln Home Status and Navigation AC-EXIT-08,
  // technical design "A run's own Exit Kiln"): while the run is working it names the run with what it
  // is in the middle of and since when, and offers the two choices; otherwise it says nothing is
  // interrupted and offers one Exit Kiln. A home screen that lists the run keeps running, in one quiet
  // line. Keep Kiln open returns to the run's main page, and on a run waiting on its own exit, cancels it.
  import type { ExitMode } from "../../../src/engine/engine.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import ExitPage from "../components/ExitPage.svelte";
  import type { PageConfig } from "../lib/api.js";
  import { cancelRunExit, exitRun, runWaitingText, stopLine } from "../lib/exit.js";
  import type { Router } from "../lib/router.svelte.js";

  let { snapshot, config, router, connected, now }: { snapshot: Snapshot; config: PageConfig; router?: Router; connected: boolean; now: number } = $props();
  const exit = $derived(snapshot.exit);
  const name = $derived(snapshot.feature.name);
  const stops = $derived(exit?.working ? [{ key: "run", title: name, line: stopLine({ ...(exit.doing ? { doing: exit.doing } : {}) }, connected ? new Date(now) : undefined) }] : []);
  let pressing = $state<ExitMode | "keep_open">();
  let problem = $state<string>();

  async function choose(mode: ExitMode) {
    if (pressing) return;
    pressing = mode; problem = undefined;
    try {
      const answer = await exitRun(config, mode);
      if (!answer.ok) problem = answer.reason;
      // Exit after the current step: back to the run's page, which now says it exits after this step.
      else if (mode === "after_current_step") router?.go(config.base);
    } finally { pressing = undefined; }
  }

  async function keepOpen() {
    if (pressing) return;
    if (exit?.waiting) {
      pressing = "keep_open"; problem = undefined;
      try { const answer = await cancelRunExit(config); if (!answer.ok) { problem = answer.reason; return; } }
      finally { pressing = undefined; }
    }
    router?.go(config.base);
  }
</script>

{#if exit && !exit.available && !exit.waiting}
  <main class="exit-page"><section class="card"><h1>Exit Kiln</h1><p class="reason">{exit.reason}</p>{#if snapshot.home?.startedHere}<a class="button solid" href="{snapshot.home.address.replace(/\/$/, "")}/exit">Exit the home screen</a>{/if}</section></main>
{:else}
  <ExitPage {stops} noneText="This run isn't working, so nothing is interrupted." keepsText={snapshot.home ? `The ${snapshot.home.name ? `${snapshot.home.name} ` : ""}home screen keeps running, with the runs it started.` : undefined} waitingText={exit?.waiting ? runWaitingText(name, exit.doing?.text, connected) : undefined} {connected} {pressing} {problem} onChoose={choose} onKeepOpen={keepOpen} />
{/if}

<style>
  .exit-page { max-width: 640px; margin: 0 auto; padding: 32px clamp(16px, 4vw, 32px) 96px; box-sizing: border-box; }
  .card { display: flex; flex-direction: column; gap: 16px; padding: 32px; }
  h1 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: 36px; color: var(--text); }
  .reason { margin: 0; color: var(--muted); }
  .button { align-self: flex-start; }
</style>
