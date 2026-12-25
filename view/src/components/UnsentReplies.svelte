<script lang="ts">
  // The replies Kiln kept because the work was already complete when they were sent, on the work's card
  // (Kiln Follow Your Run UI AC-KEEP-01), with going on without them where that is offered.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
  import type { StopActions } from "../lib/stop-actions.svelte.js";

  // `name`: the work as a sentence has it, "phase 3".
  let { snapshot, page, actions, name }: { snapshot: Snapshot; page: PhaseRecoveryPage; actions: StopActions; name: string } = $props();
</script>

{#if snapshot.unsentReplies?.length}
  <section class="unsent" aria-label="Replies that were not sent">
    <h3>Replies that were not sent</h3>
    <p>Kiln kept them because {name} was already complete. Going on leaves them unsent.</p>
    {#each snapshot.unsentReplies as reply (reply.id)}<pre>{reply.text}</pre>{/each}
    {#if !page.choice && snapshot.needsYou?.phaseRecovery}<button type="button" class="button" class:busy={page.pending === "advance"} aria-busy={page.pending === "advance"} disabled={actions.busy} onclick={actions.advance}>Go on without sending them</button>{/if}
  </section>
{/if}

<style>
  .unsent { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  h3 { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.45; color: var(--text); }
  p { margin: 0; font-size: 13px; line-height: 1.55; color: var(--dim); overflow-wrap: anywhere; }
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 12.5px/1.6 var(--mono); padding: 10px 12px; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; }
  .button { align-self: flex-start; }
</style>
