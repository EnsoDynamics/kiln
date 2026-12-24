<script lang="ts">
  // The run's Pause card while phases run in parallel (Kiln Parallel Phases AC-STOP-02, AC-STOP-03;
  // mockups 5 and 12): Now pauses every running phase, one that can't be paused finishing its phase
  // first; After lets every phase holding a place finish. While the run's Pause now stands, the
  // pausing panel has a row per phase, names a phase that finishes first in place of the lid line,
  // and offers Cancel until the stop.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { LID_SENTENCE } from "../../../src/live/pause-now.js";
  import { cancelPauseRun, keepGoing, pause, pauseRun } from "../lib/api.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  let { snapshot, connected = true }: { snapshot: Snapshot; connected?: boolean } = $props();
  const lock = instructionLock();
  const { config } = viewContext();
  const run = $derived(snapshot.pause.run);
  const offer = $derived(snapshot.pause.runOffer);
  const afterLabel = $derived(snapshot.pause.afterLabel ?? "Pause after this phase");
  const anyRunning = $derived(connected && (snapshot.inProgress?.length ? snapshot.inProgress.some(phase => (phase.headerState === "running" || phase.headerState === "pausing") && !!phase.current && !phase.current.unconfirmed) : !!snapshot.current && !snapshot.current.unconfirmed));
  let pressing = $state(false);
  let reason = $state<string | undefined>();
  async function press(action: "now" | "after" | "cancel") {
    if (pressing || !connected) return;
    pressing = true;
    const answer = await (action === "now" ? pauseRun(config, offer?.targets ?? [])
      : action === "cancel" ? cancelPauseRun(config, run!.instructionId, run!.targets)
      : snapshot.pause.pending ? keepGoing(config) : pause(config));
    pressing = false; reason = answer.ok ? undefined : answer.reason;
  }
</script>
<section class="card" aria-labelledby="run-pause-h">
  <h2 id="run-pause-h" class="eyebrow">Pause</h2>
  {#if run}
    <div class="pausing" role="status">
      <p class="title">{connected ? "" : "Last known: "}{run.phase === "paused" ? "The run is paused." : "Pausing the run."}</p>
      <ul class="rows">{#each run.rows as row (row.activityKey)}<li class="row {row.kind}">{row.text}</li>{/each}</ul>
      {#if run.phase === "pausing"}<p>{run.finishingFirst ?? LID_SENTENCE}</p>{:else}<p>Press Resume on a paused phase to carry on.</p>{/if}
    </div>
    {#if run.phase === "pausing"}
      <div class="actions"><button type="button" class="button" disabled={lock.held || !connected || pressing || !run.cancel.available} onclick={() => press("cancel")}>Cancel pause and keep going</button></div>
      {#if connected && !run.cancel.available && run.cancel.reason}<p>{run.cancel.reason}</p>{/if}
    {/if}
    {#if snapshot.pause.pending}<div class="also">{@render pending()}</div>{/if}
  {:else}
    <div class="choices">
      <section>
        <h3>Now</h3>
        <p><strong>Every running phase stops after the command it is running</strong>, usually within seconds. A phase that can’t be paused part way, as on Codex, finishes its phase and merges back first.</p>
        <p>Then press Resume on a paused phase when you’re ready, or take one over in your terminal.</p>
        <button type="button" class="button solid wide" disabled={lock.held || !connected || pressing || !offer?.available} onclick={() => press("now")}>Pause now</button>
        {#if offer && !offer.available && offer.reason}<p>{offer.reason}</p>{/if}
      </section>
      <section>
        <h3>After</h3>
        <p><strong>Lets the phases in progress finish.</strong> Kiln starts no new phase, and pauses once every phase holding a place is done.</p>
        {#if snapshot.pause.pending}<p>Will pause once the phases in progress are done.{anyRunning ? " Current work continues." : ""}</p>{/if}
        <button type="button" class="button wide" disabled={lock.on || !connected || pressing || snapshot.pause.after?.available === false} onclick={() => press("after")}>{snapshot.pause.pending ? "Cancel end-of-phase pause" : afterLabel}</button>
        {#if connected && snapshot.pause.after?.available === false && snapshot.pause.after.reason}<p>{snapshot.pause.after.reason}</p>{/if}
      </section>
    </div>
  {/if}
  {#if !connected}<p>Reconnect before acting. Last-known state.</p>{/if}
  {#if reason}<p role="alert" class="warning">{reason}</p>{/if}
</section>

{#snippet pending()}
  <p>Will pause once the phases in progress are done.</p>
  <button type="button" class="button" disabled={lock.on || !connected || pressing || snapshot.pause.after?.available === false} onclick={() => press("after")}>Cancel end-of-phase pause</button>
{/snippet}

<style>
  .choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: 22px 32px; }
  section { min-width: 0; } .choices > section { display: flex; flex-direction: column; gap: 14px; }
  .choices > section + section { border-left: 1px solid var(--line); padding-left: 32px; }
  .choices > section > .button { margin-top: auto; }
  h3 { margin: 0; font-size: 16px; } p { margin: 0; color: var(--muted); font-size: 14px; line-height: 1.6; } strong { color: var(--text); }
  .pausing, .also { display: flex; flex-direction: column; gap: 12px; }
  .title { font-size: 17px; font-weight: 600; color: var(--text); }
  .rows { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; }
  .row { font-size: 14px; color: var(--text); line-height: 1.5; }
  .row.finishing, .row.starts_after, .row.on_its_own { color: var(--muted); }
  .also { border-top: 1px solid var(--line); padding-top: 14px; }
  .also .button, .actions .button, section > .button { align-self: flex-start; }
  .actions { display: flex; flex-wrap: wrap; gap: 12px; }
  .warning { color: var(--amber); }
  .button:disabled { opacity: .45; }
  @media(max-width: 680px) { .choices { grid-template-columns: 1fr; } .choices > section + section { border-left: 0; padding-left: 0; border-top: 1px solid var(--line); padding-top: 18px; } }
</style>
