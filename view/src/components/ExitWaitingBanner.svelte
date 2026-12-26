<script lang="ts">
  // What every page of a run says while an exit waits for its current step (Kiln Home Status and
  // Navigation AC-EXIT-05, AC-EXIT-08; the prototype's Waiting to exit state). A run waiting on its own
  // exit names the step it finishes first and offers Keep Kiln open, which cancels the exit. A run its
  // waiting home screen started says the home screen exits after this step, or once it holds, that it
  // finished its step; Keep Kiln open for that is on the home screen.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { PageConfig } from "../lib/api.js";
  import { cancelRunExit, HELD_TEXT, HOME_EXITING_IDLE_TEXT, HOME_EXITING_TEXT, HOME_WAITED_TEXT, runWaitingText } from "../lib/exit.js";

  let { snapshot, config, connected }: { snapshot: Pick<Snapshot, "exit" | "home" | "feature">; config?: PageConfig; connected: boolean } = $props();
  const own = $derived(!!snapshot.exit?.waiting);
  const text = $derived(own ? runWaitingText(snapshot.feature.name, snapshot.exit?.doing?.text, connected) : !connected && (snapshot.home?.held || snapshot.home?.exiting) ? HOME_WAITED_TEXT : snapshot.home?.held ? HELD_TEXT : snapshot.home?.exiting ? (snapshot.exit?.working ? HOME_EXITING_TEXT : HOME_EXITING_IDLE_TEXT) : undefined);
  let pressing = $state(false);
  let problem = $state<string>();
  async function keepOpen() {
    if (!config || pressing) return;
    pressing = true; problem = undefined;
    try { const answer = await cancelRunExit(config); if (!answer.ok) problem = answer.reason; }
    finally { pressing = false; }
  }
</script>

{#if text}
  <div class="exiting" role="status" data-exit-banner>
    <span>{text}</span>
    {#if own}<button type="button" class="button" disabled={!connected || !config || pressing} onclick={keepOpen} data-keep-open>{pressing ? "Keeping Kiln open…" : "Keep Kiln open"}</button>
    {:else if snapshot.home}<a class="button" href="{snapshot.home.address.replace(/\/$/, "")}/exit">Keep Kiln open</a>{/if}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  </div>
{/if}

<style>
  .exiting { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 20px; padding: 8px 10px 8px 18px; border-radius: 12px; border: 1px solid var(--amber-border); color: var(--amber); font-size: 14.5px; font-weight: 500; }
  .exiting .button { min-height: 36px; padding: 0 14px; font-size: 13px; }
  .problem { margin: 0; flex-basis: 100%; font-size: 13px; }
</style>
