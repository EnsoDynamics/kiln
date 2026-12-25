<script lang="ts">
  // A question asked in place, under the row it is about, before anything is saved (Kiln Follow Your
  // Run UI AC-SETTINGS-04; Kiln Optional Implementation Steps AC-STEPS-04): letting Kiln merge, and
  // skipping deliverable review.
  let { title, body, yes, no = "Cancel", busy = false, onyes, onno }: { title: string; body: string; yes: string; no?: string; busy?: boolean; onyes: () => void; onno: () => void } = $props();
  const uid = $props.id();
</script>

<div class="ask" role="alertdialog" aria-labelledby="{uid}-t" aria-describedby="{uid}-b">
  <strong id="{uid}-t">{title}</strong>
  <p id="{uid}-b">{body}</p>
  <span class="ways">
    <button type="button" class="button small agree" disabled={busy} onclick={onyes}>{yes}</button>
    <button type="button" class="button small" disabled={busy} onclick={onno}>{no}</button>
  </span>
</div>

<style>
  .ask { display: flex; flex-direction: column; gap: 8px; margin: 4px 0 8px; padding: 14px 16px; border: 1px solid var(--amber-border); border-radius: 12px; font-size: 13.5px; line-height: 1.55; color: var(--muted); overflow-wrap: anywhere; }
  strong { font-size: 14.5px; font-weight: 600; color: var(--text); }
  p { margin: 0; }
  .ways { display: flex; flex-wrap: wrap; gap: 8px; }
  .button { min-height: 40px; white-space: normal; }
  .agree { border-color: var(--amber-border); color: var(--amber); }
</style>
