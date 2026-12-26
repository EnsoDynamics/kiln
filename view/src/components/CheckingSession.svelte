<script lang="ts">
  // What a card, a phase's page or the finished page says while Kiln can't tell whether an
  // activity's session still runs (Kiln Run It Again AC-LIVE-01): that it is checking, why it
  // can't tell, and why nothing takes the session's place meanwhile.
  import { CHECKING_WHETHER_RUNNING, NOT_REPLACED_WHILE_CHECKING, type UnconfirmedView } from "../../../src/engine/parallel-view.js";

  let { unconfirmed }: { unconfirmed: UnconfirmedView } = $props();
</script>

<div class="checking" role="status" data-session-unconfirmed>
  <strong>{CHECKING_WHETHER_RUNNING}</strong>
  <p class="reason">{unconfirmed.reason}</p>
  <p>{NOT_REPLACED_WHILE_CHECKING}</p>
</div>

<style>
  .checking { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-strong); }
  strong { font-size: 14px; font-weight: 600; color: var(--text); }
  p { margin: 0; font-size: 13.5px; color: var(--muted); line-height: 1.5; }
  .reason { overflow-wrap: anywhere; }
</style>
