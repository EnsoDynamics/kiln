<script lang="ts">
  // The planned-as-needing-you note (build preflight AC-ATTEND-03): first on the card of a stopped or
  // paused phase whose document carries an Attended line, giving that line's text. A heads-up only.
  let { text }: { text: string } = $props();
</script>

<section class="attended" aria-label="Planned as needing you">
  <span class="label">This phase was planned as needing you</span>
  {#if text}<p>{text}</p>{/if}
</section>

<style>
  .attended { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line-stronger); min-width: 0; }
  .label { font-size: 13px; font-weight: 600; color: var(--amber); }
  p { margin: 0; font-size: 14.5px; line-height: 1.55; color: var(--text); overflow-wrap: anywhere; }
</style>
