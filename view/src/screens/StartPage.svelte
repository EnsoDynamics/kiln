<script lang="ts">
  // The start page (Kiln Follow Your Run UI AC-START-01): one page before any run starts and at both
  // reviews, whether Kiln writes the requirements or the documents are finished already. The two kinds
  // of start fill the same tabs and the same card.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import FinishedDocumentsStart from "../components/FinishedDocumentsStart.svelte";
  import RequirementsStart from "../components/RequirementsStart.svelte";
  import type { PageConfig } from "../lib/api.js";
  import { withoutCommands } from "../lib/phases-in-progress.js";

  let { snapshot, config, connected, now, lastSeenAt }: { snapshot: Snapshot; config: PageConfig; connected: boolean; now: number; lastSeenAt?: number | undefined } = $props();
  const shown = $derived(connected ? snapshot : withoutCommands(snapshot));
</script>

{#if snapshot.requirements}<RequirementsStart snapshot={shown} {config} {connected} {now} {lastSeenAt} />
{:else if snapshot.documents}<FinishedDocumentsStart {snapshot} {config} {connected} {now} {lastSeenAt} />{/if}
