<script lang="ts">
  // Where a stopped phase built beside others has its work, and what marking it complete does with
  // it (Kiln Parallel Phases AC-TREE-02, AC-MERGE-03). Every Needs you layout shows it for such a
  // phase; nothing for any other activity.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { capitalized, phaseName } from "../lib/progress.js";
  import { workspaceNote } from "../lib/workspace.js";

  let { snapshot }: { snapshot: Snapshot } = $props();
  const stop = $derived(snapshot.needsYou);
  const note = $derived(stop?.workspace && workspaceNote(stop.workspace, capitalized(phaseName(stop.phaseId, snapshot)), snapshot.feature.multiRepository));
</script>

{#if note}
  <section class="card workspace" aria-label={note.heading}>
    <strong>{note.heading}</strong>
    {#each note.lines as line (line)}<p>{line}</p>{/each}
  </section>
{/if}

<style>
  .workspace { gap: 8px; }
  strong { font-size: 15.5px; font-weight: 600; color: var(--text); }
  p { margin: 0; font-size: 14.5px; line-height: 1.55; color: var(--muted); overflow-wrap: anywhere; }
</style>
