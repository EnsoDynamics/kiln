<script lang="ts">
  // A phase's whole document, over the page (Kiln Follow Your Run UI AC-PLAN-05). The page has the one
  // panel, outside its cards and rows, so it stays open while the run moves on beneath it.
  import type { DocumentPanel } from "../lib/phase-summary.svelte.js";
  import DocumentText from "./DocumentText.svelte";

  let { panel }: { panel: DocumentPanel } = $props();
  let dialog: HTMLDialogElement | undefined = $state();
  $effect(() => { if (panel.document) dialog?.showModal(); });
</script>

{#if panel.document}
  <!-- Escape and focus are the browser's own; a press beside the panel lands on the dialog itself. -->
  <dialog bind:this={dialog} aria-label={panel.document.title} data-phase-document onclose={() => panel.close()} onclick={(event) => { if (event.target === dialog) dialog?.close(); }}>
    <div class="panel">
      <div class="top"><span class="file mono">{panel.document.file}</span><button type="button" class="button small" onclick={() => dialog?.close()}>Close</button></div>
      <DocumentText markdown={panel.document.markdown} />
    </div>
  </dialog>
{/if}

<style>
  dialog { width: min(720px, 100vw); max-width: none; height: 100dvh; max-height: none; margin: 0 0 0 auto; padding: 0; box-sizing: border-box; border: 0; border-left: 1px solid var(--line-strong); background: var(--panel); color: var(--muted); font-size: 15px; line-height: 1.6; overflow-y: auto; overscroll-behavior: contain; }
  dialog::backdrop { background: rgba(0, 0, 0, 0.55); }
  .panel { padding: 0 clamp(16px, 4vw, 32px) 48px; }
  .top { position: sticky; top: 0; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px 0 12px; background: var(--panel); }
  .file { min-width: 0; font-size: 12.5px; color: var(--muted); }
</style>
