<script lang="ts">
  // The actions Antigravity CLI asked permission for in a stop's session, which Kiln refused (Kiln Antigravity CLI AC-RUN-03): on the Needs you screen and on a phase's hand-back page.
  import type { RefusedAction } from "../../../src/state/records.js";
  let { actions }: { actions: RefusedAction[] | undefined } = $props();
</script>

{#if actions?.length}
  <div class="refused" data-refused-actions>
    <span class="eyebrow">Refused by Antigravity CLI in this session</span>
    {#each actions as refused, index (index)}<span><code>{refused.action}</code></span>{/each}
  </div>
{/if}

<style>
  .refused { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: 12px; border: 1px solid rgba(230, 180, 80, 0.5); }
  .refused .eyebrow { color: var(--amber); }
  .refused code { font-family: var(--mono); font-size: 13px; color: var(--text); background: var(--deep); border: 1px solid var(--line); border-radius: 6px; padding: 2px 6px; overflow-wrap: anywhere; }
</style>
