<script lang="ts">
  // One setting that is on or off, applied as it is pressed (Kiln Follow Your Run UI AC-SETTINGS-01).
  let { label, on, disabled = false, onflip }: { label: string; on: boolean; disabled?: boolean; onflip: (on: boolean) => void } = $props();
</script>

<button type="button" role="switch" aria-label={label} aria-checked={on} {disabled} onclick={() => onflip(!on)}><span class="track"></span></button>

<style>
  button { display: inline-flex; flex: none; align-items: center; justify-content: center; min-width: 44px; min-height: 40px; padding: 0; border: 0; background: none; cursor: pointer; }
  button:disabled { cursor: default; opacity: 0.6; }
  .track { position: relative; width: 36px; height: 21px; border-radius: 999px; background: rgba(237, 232, 221, 0.2); transition: background 0.15s; }
  .track::after { content: ""; position: absolute; top: 3px; left: 3px; width: 15px; height: 15px; border-radius: 50%; background: var(--muted); transition: left 0.15s; }
  [aria-checked="true"] .track { background: var(--text); }
  [aria-checked="true"] .track::after { left: 18px; background: var(--bg); }
  @media (prefers-reduced-motion: reduce) { .track, .track::after { transition: none; } }
</style>
