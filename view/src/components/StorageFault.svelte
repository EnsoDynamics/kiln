<script lang="ts">
  // Kiln couldn't save what it was doing (Kiln Run It Again, "What is held"): why, and what starts
  // it going again. It has no button, because nothing pressed here could be saved either.
  import type { Snapshot } from "../../../src/engine/snapshot.js";

  let { fault }: { fault: NonNullable<Snapshot["storageFault"]> } = $props();
</script>

<section class="storage-fault" aria-labelledby="fault-h" data-storage-fault>
  <span class="eyebrow">Kiln can’t save this run</span>
  <h2 id="fault-h">Kiln takes no instruction until it is started again.</h2>
  <p>{fault.reason} Nothing is running for this run now.</p>
  <p><strong>To go on:</strong> stop Kiln with Ctrl+C where it runs, then open the run again. Kiln reads what was saved and shows you where the run stands.</p>
</section>

<style>
  .storage-fault { padding: 24px 28px; border-radius: 18px; background: var(--deep); border: 1px solid var(--amber-border); display: flex; flex-direction: column; gap: 12px; }
  .eyebrow { color: var(--amber); }
  h2 { margin: 0; font-size: 20px; font-weight: 600; color: var(--text); overflow-wrap: anywhere; }
  p { margin: 0; max-width: 820px; font-size: 14.5px; line-height: 1.55; color: var(--muted); overflow-wrap: anywhere; }
  strong { color: var(--text); font-weight: 600; }
</style>
