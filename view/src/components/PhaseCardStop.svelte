<script lang="ts">
  // What a card of stopped work holds (Kiln Parallel Phases AC-PAGE-01): the paused conversation, the
  // reply and recovery of a stopped session, any other stop, or the wait for usage. What was typed is
  // kept by the work's key, so it is still there on the work's own page.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { BILLING_LAUNCH_HOLD, type CardEntry } from "../lib/phases-in-progress.js";
  import { RecoveryPages } from "../lib/recovery-pages.svelte.js";
  import { viewContext } from "../lib/view-context.js";
  import NeedsYou from "./NeedsYou.svelte";
  import PausedHold from "./PausedHold.svelte";
  import PhaseHandoff from "./PhaseHandoff.svelte";
  import Waiting from "./Waiting.svelte";

  let { snapshot, entry, now }: { snapshot: Snapshot; entry: CardEntry; now: number } = $props();
  const pages = viewContext().recoveryPages ?? new RecoveryPages();
  const page = $derived(pages.of(entry.key));
  $effect(() => pages.follow(entry.key, snapshot.needsYou?.phaseRecovery));
</script>

{#if entry.launchHeldByBilling && entry.resumeHeldBy?.reason !== "billing"}<p class="billing-hold">{BILLING_LAUNCH_HOLD}</p>{/if}
<!-- A held Pause now until Resume finds the work complete, when the reply and recovery take over with their choice to advance (Kiln Pause Now, "The Paused Page"). -->
{#if snapshot.needsYou?.phaseRecovery && snapshot.liveControl?.pauseNow && !page.choice && !page.rechecked}<PausedHold {snapshot} {now} {page} />
{:else if snapshot.needsYou?.phaseRecovery}<PhaseHandoff {snapshot} {now} {page} />
{:else if snapshot.needsYou}<NeedsYou {snapshot} {now} />
{:else if snapshot.waiting}<Waiting {snapshot} {now} heldBy={entry.resumeHeldBy} />{/if}

<style>
  .billing-hold { margin: 0; font-size: 14px; color: var(--muted); }
  .billing-hold + :global(.embedded) { margin-top: 12px; }
</style>
