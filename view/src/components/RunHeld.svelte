<script lang="ts">
  // What holds back every instruction that changes the run, directly under the bar (Kiln Run It Again
  // AC-HOLD-03; Kiln Follow Your Run UI AC-STOP-05): state Kiln couldn't save, and an instruction
  // whose result it can't tell. Nothing while neither holds.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import HeldInstruction from "./HeldInstruction.svelte";
  import StorageFault from "./StorageFault.svelte";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
</script>

{#if snapshot.storageFault}<StorageFault fault={snapshot.storageFault} />{/if}
{#if snapshot.heldInstruction}{#key snapshot.heldInstruction.receiptId}<HeldInstruction held={snapshot.heldInstruction} {connected} {now} />{/key}{/if}
