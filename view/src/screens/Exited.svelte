<script lang="ts">
  // After Exit Kiln (Kiln Home Status and Navigation AC-EXIT-07; the prototype's Exited states): the
  // page names what exited, the home screen or the run by its name, never "Kiln has exited" or that
  // nothing is running. After the home screen's exit: each run interrupted with where (or that Kiln
  // couldn't read what it was doing), each run started in its own terminal that keeps running, and the
  // command that opens the home screen again. After a run's own exit: where it was interrupted when
  // Exit now interrupted it, the command that opens it again, and that the page no longer updates.
  // Shown from the `exited` event, so the page never shows the disconnected banner. A notice from an
  // older Kiln names nothing and reads as a run's exit, by the page's own run name.
  import type { ExitNotice } from "../../../src/engine/engine.js";
  import CopyButton from "../components/CopyButton.svelte";
  import { exitedHeading, interruptedNote, keepsRunningText } from "../lib/exit.js";
  import { clockTime } from "../lib/time.js";

  // `runName`: the run's name from the page's last snapshot, for a notice that doesn't carry one.
  let { exit, runName, now }: { exit: ExitNotice; runName?: string; now: number } = $props();
  const home = $derived(exit.what === "home");
  const when = $derived.by(() => { const time = clockTime(exit.at, new Date(now), { afterWord: true }); return /^\d/.test(time) ? `at ${time}` : time; });
  const where = $derived(exit.via === "browser" ? `You exited ${home ? "the home screen" : "it"} from this page ${when}.` : `${home ? "The home screen" : "It"} was exited from the command line ${when}.`);
  const keeps = $derived(home ? keepsRunningText(exit.keepsRunning ?? []) : undefined);
</script>

<main class="exited">
  <section class="card" aria-labelledby="exited-h">
    <h2 id="exited-h">{exitedHeading(exit, runName)}</h2>
    <p>{home ? where : `${where} This page no longer updates.`}</p>
    {#if exit.interrupted?.length}
      <ul class="interrupted" data-interrupted>
        {#each exit.interrupted as run, index (index)}<li><span class="t">{run.title}</span><span class="d">{interruptedNote(run)}</span></li>{/each}
      </ul>
    {/if}
    {#if keeps}<p class="keeps" data-keeps><span class="lead">Not affected.</span> {keeps}</p>{/if}
    <p class="sub">{home ? "To open the home screen again:" : "To open it again:"}</p>
    <div class="command"><pre class="mono">{exit.command}</pre><CopyButton text={exit.command} /></div>
  </section>
</main>

<style>
  .exited { max-width: 1120px; margin: 0 auto; padding: 40px 32px; }
  .card { display: flex; flex-direction: column; gap: 12px; }
  h2 { margin: 0; font-family: var(--serif); font-size: 32px; font-weight: 400; line-height: 1.1; }
  p { margin: 0; color: var(--muted); }
  .sub { font-size: 13.5px; }
  .interrupted { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  .interrupted li { display: flex; flex-direction: column; gap: 2px; padding: 12px 0; border-bottom: 1px solid var(--line); }
  .t { font-size: 16px; font-weight: 600; color: var(--text); }
  .d { font-size: 13.5px; color: var(--muted); }
  .keeps { font-size: 13.5px; color: var(--dim); }
  .keeps .lead { color: var(--muted); font-weight: 600; }
  .command { display: flex; align-items: center; gap: 10px; padding: 10px 12px 10px 14px; border-radius: 12px; background: var(--deep); border: 1px solid var(--line); }
  .command pre { flex: 1 1 auto; margin: 0; font-size: 13px; color: var(--text); white-space: pre-wrap; }
</style>
