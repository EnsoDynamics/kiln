<script lang="ts">
  // The exit page (Kiln Home Status and Navigation AC-EXIT-02 to 04, AC-EXIT-06, AC-EXIT-08; the
  // prototype's Exit page states): its heading says how many runs stop, and under it each run it
  // stops, marked with an X that is not a control, in a list that scrolls by itself so the choices
  // stay in view. With runs to stop it offers Exit after the current step and Exit now; with none, one
  // Exit Kiln. Keep Kiln open always. What isn't stopped gets one quiet line, set apart from the card.
  // The home screen's page and a run's own page both draw it; each says what its choices send.
  import type { ExitMode } from "../../../src/engine/engine.js";
  import { afterNote, exitHeading, NOW_NOTE } from "../lib/exit.js";

  // `stops`: each run exiting interrupts, with its line (`stopLine`). `noneText`: what the page says
  // when nothing is interrupted. `keepsText`: the quiet line. `waitingText`: set while an Exit after
  // the current step waits, when the page offers Exit now and Keep Kiln open only. `pressing`: the
  // choice whose request is in flight.
  let { stops, noneText, keepsText, waitingText, connected, pressing, problem, onChoose, onKeepOpen }: {
    stops: { key: string; title: string; line: string; unreadable?: true }[]; noneText: string; keepsText?: string; waitingText?: string;
    connected: boolean; pressing?: ExitMode | "keep_open"; problem?: string;
    onChoose: (mode: ExitMode) => void; onKeepOpen: () => void;
  } = $props();
  const busy = $derived(!connected || pressing !== undefined);
</script>

<main class="exit-page">
  <section class="card" aria-labelledby="exit-h">
    <h1 id="exit-h">{exitHeading(stops.length)}</h1>
    {#if waitingText}<p class="waiting" role="status" data-exit-waiting>{waitingText}</p>{/if}
    {#if stops.length}
      <ul class="stops" data-stops>
        {#each stops as stop (stop.key)}
          <li class="stop" data-stop={stop.key}><svg class="stopmark" aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round"><path d="M3 3l8 8M11 3l-8 8"></path></svg><span class="xt"><span class="t">{stop.title}</span><span class="d">{stop.line}</span></span></li>
        {/each}
      </ul>
    {:else}
      <p class="none">{noneText}</p>
    {/if}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    <div class="choices">
      {#if stops.length}
        {#if !waitingText}<div class="choice"><button type="button" class="button solid" disabled={busy} onclick={() => onChoose("after_current_step")} data-mode="after_current_step">{pressing === "after_current_step" ? "Exiting…" : "Exit after the current step"}</button><span class="d">{afterNote(stops.length)}</span></div>{/if}
        <div class="choice"><button type="button" class="button" class:solid={!!waitingText} disabled={busy} onclick={() => onChoose("now")} data-mode="now">{pressing === "now" ? "Exiting…" : "Exit now"}</button><span class="d">{NOW_NOTE}</span></div>
      {:else}
        <div class="choice"><button type="button" class="button solid" disabled={busy} onclick={() => onChoose("nothing_working")} data-mode="nothing_working">{pressing === "nothing_working" ? "Exiting…" : "Exit Kiln"}</button></div>
      {/if}
      <div class="choice"><button type="button" class="button quiet" disabled={pressing !== undefined} onclick={onKeepOpen} data-keep-open>Keep Kiln open</button></div>
    </div>
  </section>
  {#if keepsText}<p class="keeps" data-keeps><span class="lead">Not affected.</span> {keepsText}</p>{/if}
</main>

<style>
  .exit-page { max-width: 640px; margin: 0 auto; padding: 32px clamp(16px, 4vw, 32px) 96px; box-sizing: border-box; display: flex; flex-direction: column; gap: 20px; }
  .card { display: flex; flex-direction: column; gap: 24px; padding: 32px; }
  h1 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: clamp(32px, 5vw, 42px); line-height: 1.08; color: var(--text); }
  /* A long list scrolls by itself, so the choices under it stay in view (AC-EXIT-02). */
  .stops { list-style: none; margin: 0; padding: 0; max-height: 372px; overflow-y: auto; border-top: 1px solid var(--line); }
  .stop { display: flex; align-items: flex-start; gap: 14px; padding: 13px 0; border-bottom: 1px solid var(--line); }
  .stopmark { flex: 0 0 auto; margin-top: 5px; color: var(--red); }
  .xt { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .t { font-size: 16px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  .d { font-size: 13.5px; color: var(--muted); }
  .none { margin: 0; font-size: 15px; color: var(--muted); }
  .waiting { margin: 0; padding: 12px 16px; border-radius: 12px; border: 1px solid var(--amber-border); color: var(--amber); font-size: 14.5px; font-weight: 500; }
  .problem { margin: 0; font-size: 13.5px; color: var(--amber); }
  .choices { display: flex; flex-direction: column; gap: 12px; }
  .choice { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; }
  .choice .button { flex: 0 0 236px; }
  .choice .d { flex: 1 1 220px; min-width: 0; }
  .button.quiet { border-color: transparent; }
  .keeps { margin: 0; padding: 0 32px; font-size: 13.5px; color: var(--dim); }
  .keeps .lead { color: var(--muted); font-weight: 600; }
</style>
