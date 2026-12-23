<script lang="ts">
  // The Models tab: how this PRD's models are picked, with the way to change them (Kiln Accounts and
  // Usage AC-MODELS-01), and whatever `children` says about the agents before a start.
  import type { Snippet } from "svelte";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import ModelsCard from "./ModelsCard.svelte";

  let { snapshot, note, children }: { snapshot: Snapshot; note?: string | undefined; children?: Snippet } = $props();
</script>

<div class="models-tab"><ModelsCard {snapshot} heading={false} {note} />{@render children?.()}</div>

<style>
  .models-tab { max-width: 560px; display: flex; flex-direction: column; gap: 20px; }
</style>
