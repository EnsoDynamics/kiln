<script lang="ts">
  // The run couldn't be read again after a held instruction was released (Kiln Run It Again
  // AC-HOLD-03): why, that nothing starts meanwhile, and Check again, in the card's place that says
  // how a reopened run goes on.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { checkAgainRun } from "../lib/api.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import BusyStatus from "./BusyStatus.svelte";
  import Icon from "./Icon.svelte";

  let { snapshot, problem, connected }: { snapshot: Snapshot; problem: string; connected: boolean } = $props();
  const { config } = viewContext();
  const lock = instructionLock();
  let pressing = $state(false);
  let reason = $state<string | undefined>();
  async function press() {
    pressing = true; reason = undefined;
    const answer = await checkAgainRun(config);
    pressing = false;
    if (!answer.ok && answer.reason !== problem) reason = answer.reason;
  }
</script>

<section class="failed" id={snapshot.runStops?.length ? undefined : "run-stops"} aria-labelledby="check-failed-h" data-check-failed>
  <span class="eyebrow">Could not check the run</span>
  <h2 id="check-failed-h">Kiln could not read the run again</h2>
  <p>{problem}</p>
  <p>Kiln stopped waiting for the instruction and recorded it as not finished. A session still working carries on; nothing else starts until Check again reads the run.</p>
  <div class="row"><button type="button" class="button solid" class:busy={pressing} aria-busy={pressing} disabled={!connected || lock.held || pressing} data-check-again onclick={press}><Icon name="check-again" size={15} />{pressing ? "Checking…" : "Check again"}</button></div>
  {#if pressing}<BusyStatus text="Reading the run again." />{/if}
  {#if reason}<p class="problem" role="alert">{reason}</p>{/if}
</section>

<style>
  .failed { padding: 22px clamp(16px, 4vw, 24px); border-radius: 18px; background: var(--deep); border: 1px solid var(--amber-border); display: flex; flex-direction: column; gap: 12px; min-width: 0; box-sizing: border-box; scroll-margin-top: 16px; }
  .eyebrow { font-size: 11.5px; color: var(--amber); }
  h2 { margin: 0; font-size: 22px; line-height: 1.35; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  p { margin: 0; max-width: 820px; font-size: 14.5px; line-height: 1.55; color: var(--muted); overflow-wrap: anywhere; }
  .row { display: flex; flex-wrap: wrap; gap: 10px; }
  .problem { font-size: 13px; color: var(--amber); }
</style>
