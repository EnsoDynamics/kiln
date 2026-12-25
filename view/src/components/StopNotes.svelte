<script lang="ts">
  // What the person needs to know of stopped or paused work before the ways on (Kiln Follow Your Run UI
  // AC-KEEP-01): where its model choice came from, what it left for the person, the actions that were
  // refused, and where the work is when it is in a place of its own.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { WorkCardView } from "../../../src/engine/work-cards.js";
  import { choiceSourceLine } from "../lib/agents.js";
  import type { workspaceNote } from "../lib/workspace.js";
  import PersonItems from "./PersonItems.svelte";
  import RefusedActions from "./RefusedActions.svelte";

  let { snapshot, card, work }: { snapshot: Snapshot; card: WorkCardView; work?: ReturnType<typeof workspaceNote> | undefined } = $props();
  const stop = $derived(snapshot.needsYou!);
</script>

{#if stop.choiceSource && !card.stop?.items}<p class="quiet" data-choice-source>{choiceSourceLine(stop.choiceSource, stop)}</p>{/if}
{#if card.kind !== "phase"}<PersonItems {snapshot} />{/if}
{#if !stop.preflight}<RefusedActions actions={stop.refusedActions} />{/if}
{#if work}<p class="quiet" data-own-place>{work.line}</p>{/if}
{#if stop.work && "unknown" in stop.work}<p class="problem" role="status">{stop.work.unknown}</p>{/if}

<style>
  p { margin: 0; font-size: 13px; line-height: 1.55; overflow-wrap: anywhere; }
  .quiet { color: var(--dim); }
  .problem { color: var(--amber); }
</style>
