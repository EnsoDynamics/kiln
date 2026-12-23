<script lang="ts">
  // The session page (Kiln Follow Your Run UI AC-SAME-02, AC-SAME-03): one session closer up, under the
  // same header and bar as the run, which stay the whole run's. Work that stopped while other phases
  // run beside it shows its own card here, with what the person can do about it.
  import type { PhaseInProgressView, Snapshot } from "../../../src/engine/snapshot.js";
  import PrdPage from "../components/PrdPage.svelte";
  import SessionBody from "../components/SessionBody.svelte";
  import WorkCard from "../components/WorkCard.svelte";
  import { phaseSnapshot, withoutCommands } from "../lib/phases-in-progress.js";

  // `progress`: the phase in progress the page is about, while phases run side by side.
  let { snapshot, phaseId, execution, progress, connected, now, lastSeenAt }: { snapshot: Snapshot; phaseId: string; execution?: string | undefined; progress?: PhaseInProgressView | undefined; connected: boolean; now: number; lastSeenAt?: number | undefined } = $props();
  const own = $derived.by(() => { const shown = progress ? phaseSnapshot(snapshot, progress) : snapshot; return connected ? shown : withoutCommands(shown); });
  // While it is still pausing with its session, the session itself stays on show.
  const card = $derived(progress && (progress.needsYou || progress.waiting) && !(progress.headerState === "pausing" && progress.current) ? progress : undefined);
</script>

{#snippet session()}
  {#if card}{#key card.key}<fieldset disabled={!connected}><WorkCard snapshot={own} entry={{ ...card, ...(own.needsYou ? { needsYou: own.needsYou } : {}) }} {connected} {now} /></fieldset>{/key}
  {:else}{#key phaseId}<SessionBody snapshot={own} phaseId={progress?.phaseId ?? phaseId} {execution} {progress} {connected} {now} {lastSeenAt} />{/key}{/if}
{/snippet}

<PrdPage {snapshot} {connected} {now} {lastSeenAt} page="session" {session} sessionOf={progress?.phaseId ?? phaseId} />

<style>
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
</style>
