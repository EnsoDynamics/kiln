<script lang="ts">
  // One card for each account the run can be billed on (Kiln Home Status and Navigation AC-BILL-01
  // to AC-BILL-04, AC-BILL-06). The snapshot puts the cards together; nothing here runs a billing rule.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import BillingPanel from "./BillingPanel.svelte";
  let { snapshot, connected = true }: { snapshot: Snapshot; connected?: boolean } = $props();
</script>

{#each snapshot.billingCards ?? [] as card (card.id)}
  <BillingPanel {snapshot} {card} {connected} />
{/each}
