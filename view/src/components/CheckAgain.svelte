<script lang="ts">
  // Check again at a stop, with what stands beside it, when the stop was last checked and whether
  // anything changed (Kiln Follow Your Run UI AC-STOP-01). At a preflight's stop it is a new preflight.
  import type { Snippet } from "svelte";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { StopCardView } from "../../../src/engine/stop-words.js";
  import { feedbackOf, type PhaseRecoveryPage } from "../lib/phase-recovery-page.js";
  import type { StopActions } from "../lib/stop-actions.svelte.js";
  import BusyStatus from "./BusyStatus.svelte";
  import CheckedLine from "./CheckedLine.svelte";
  import Icon from "./Icon.svelte";

  // `name`: the work within a sentence, "Phase 3". `solid`: this is the first way on.
  let { snapshot, found, page, actions, now, name, solid = false, children }: { snapshot: Snapshot; found: StopCardView; page: PhaseRecoveryPage; actions: StopActions; now: number; name: string; solid?: boolean; children?: Snippet } = $props();
  const stop = $derived(snapshot.needsYou!);
  const checking = $derived(page.pending === "verify" || !!stop.checking);
  const problem = $derived(feedbackOf(page, found, "verify"));
</script>

<div class="check">
  <div class="row">
    <button type="button" class="button" class:solid class:busy={checking} aria-busy={checking} disabled={actions.checkBlocked} data-check-again onclick={actions.check}><Icon name="check-again" size={15} />{checking ? "Checking…" : "Check again"}</button>
    {@render children?.()}
  </div>
  {#if page.pending === "verify"}<BusyStatus text={found.items ? "Starting a new preflight." : `Checking ${name} again.`} />
  {:else if !found.items}<CheckedLine checked={found.checked} tried={found.unfinished?.at} checkedAt={stop.checkedAt} {now} />{/if}
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  {#if !found.items && !stop.rowsAreCompletionChecks && !stop.nothingToCheck && stop.recheckRunsAll}<p class="quiet">Check again runs all of {name}’s completion checks.</p>{/if}
</div>

<style>
  .check { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
  p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--dim); }
  .problem { color: var(--amber); }
</style>
