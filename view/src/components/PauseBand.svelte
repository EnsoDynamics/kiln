<script lang="ts">
  // Where a pause that was chosen stands (Kiln Follow Your Run UI AC-PAUSE-02, AC-PAUSE-03): one that
  // waits for work to finish, one that is stopping what runs, and one that has taken hold. Each line
  // has its own way back, and taking one pause back leaves the other as it was.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { BACKGROUND_NOTE, COMMAND_FOLLOW, LID_SENTENCE, OTHERS_CARRY_ON, pausingRow } from "../../../src/live/pause-now.js";
  import { MESSAGE_FIRST, Pausing } from "../lib/pausing.svelte.js";
  import { showsCards } from "../lib/phases-in-progress.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import Shortened from "./Shortened.svelte";

  // `alone`: only the pause of the one phase `snapshot` is about, on its own card. `offers`: whether the band of a later pause has Pause now too.
  let { snapshot, connected, alone = false, offers = true }: { snapshot: Snapshot; connected: boolean; alone?: boolean; offers?: boolean } = $props();
  const lock = instructionLock();
  const pausing = new Pausing(viewContext().config, () => snapshot, () => alone);
  const words = $derived(snapshot.pause.words);
  const run = $derived(alone ? undefined : snapshot.pause.run);
  const view = $derived((alone || words?.scope === "work" || !snapshot.pause.run && !showsCards(snapshot)) && snapshot.liveControl?.pauseNow?.phase === "pausing" ? snapshot.liveControl.pauseNow : undefined);
  const row = $derived(view ? pausingRow(view) : undefined);
  const lost = $derived(connected ? "" : "Last known: ");
  const cancel = $derived(run?.phase === "pausing" ? run.cancel : view && (!view.stopped || view.cancel.available) ? view.cancel : undefined);
  const held = $derived(!alone && !view && run?.phase !== "pausing" ? words?.held : undefined);
</script>

{#if view && row}
  <section class="band" role="status" data-pause-band="stopping">
    <div class="words"><p class="lead">{lost}{row.title}</p>
      {#if row.kind === "obstacle"}<p>{view.obstacle?.reason}</p>{/if}
      {#each row.lines as line, index (index)}<p class="line"><Shortened text={line} mono /></p>{/each}
      <p>{row.kind === "background" ? BACKGROUND_NOTE : row.kind === "obstacle" ? "" : `${row.kind === "command" ? `${COMMAND_FOLLOW} ` : ""}${view.othersCarryOn ? OTHERS_CARRY_ON : LID_SENTENCE}`}</p>
      {#if row.waiting}<p>{row.waiting}</p>{/if}
      {@render refused()}</div>
    {@render back()}
  </section>
{:else if run?.phase === "pausing" && words?.stopping}
  <section class="band" role="status" data-pause-band="stopping"><div class="words"><p class="lead">{lost}{words.stopping}</p>{@render refused()}</div>{@render back()}</section>
{:else if held}
  <section class="band" role="status" data-pause-band="held"><div class="words"><p class="lead">{held}</p>{#if !snapshot.pause.pending && pausing.reason}<p role="alert">{pausing.reason}</p>{/if}</div>
    {#if snapshot.pause.resumeAll}<button type="button" class="button solid" class:busy={pausing.pressing} aria-busy={pausing.pressing} disabled={!connected || lock.on || pausing.pressing} data-resume-all onclick={pausing.resumeAll}>Resume them all</button>{/if}
  </section>
{/if}
{#if !alone && words?.pending}
  <section class="band" role="status" data-pause-band="pending">
    <div class="words"><p class="lead">{lost}{words.pending}</p>{#if pausing.messageFirst}<p>{MESSAGE_FIRST}</p>{/if}{#if pausing.reason}<p role="alert">{pausing.reason}</p>{/if}</div>
    <div class="buttons">{#if offers && words.now.available && !cancel}<button type="button" class="button" disabled={!connected || lock.held || pausing.pressing || pausing.messageFirst} onclick={pausing.now}>Pause now</button>{/if}
      <button type="button" class="button" disabled={!connected || lock.held || pausing.pressing || snapshot.pause.after?.available === false} onclick={pausing.keepGoing}>Keep going instead</button></div>
  </section>
{/if}

{#snippet back()}{#if cancel}<button type="button" class="button" disabled={!connected || lock.held || pausing.pressing || !cancel.available} onclick={pausing.cancel}>Cancel</button>{/if}{/snippet}
{#snippet refused()}
  {#if connected && cancel && !cancel.available && cancel.reason}<p>{cancel.reason}</p>{/if}
  {#if pausing.reason && !snapshot.pause.pending}<p role="alert">{pausing.reason}</p>{/if}
{/snippet}

<style>
  .band { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--amber-border); }
  .words { flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted); overflow-wrap: anywhere; }
  p:empty { display: none; }
  .lead { font-size: 14.5px; color: var(--amber); }
  .line { font-size: 12.5px; color: var(--text); }
  .buttons { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
