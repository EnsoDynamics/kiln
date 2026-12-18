<script lang="ts">
  // One phase's stop, pause or wait on its card on the run's page while phases run in parallel
  // (Kiln Parallel Phases AC-PAGE-01): the screen today's page shows for one phase in that state,
  // embedded, chosen as the phase's own page chooses it, with page state of its own.
  import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";
  import { recoveryPageFor, type PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
  import NeedsYou from "../screens/NeedsYou.svelte";
  import PausedHold from "../screens/PausedHold.svelte";
  import PhaseHandoff from "../screens/PhaseHandoff.svelte";
  import Waiting from "../screens/Waiting.svelte";

  let { snapshot, entry, now }: { snapshot: Snapshot; entry: PhaseInProgressView; now: number } = $props();
  let page = $state<PhaseRecoveryPage>({ key: "", draft: "", choice: false, unsent: false });
  $effect(() => {
    const next = recoveryPageFor(page, snapshot.needsYou?.phaseRecovery);
    if (next !== page) page = next;
  });
</script>

{#if snapshot.needsYou?.phaseRecovery && snapshot.liveControl?.pauseNow && !page.choice && !page.rechecked}<PausedHold {snapshot} {now} {page} embedded />
{:else if snapshot.needsYou?.phaseRecovery}<PhaseHandoff {snapshot} {now} {page} embedded />
{:else if snapshot.needsYou}<NeedsYou {snapshot} {now} embedded />
{:else if snapshot.waiting}<Waiting {snapshot} {now} embedded heldBy={entry.resumeHeldBy} />{/if}
