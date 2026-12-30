<script lang="ts">
  // A command to run in a terminal, one line for each part of it, with its copy icon (Kiln Follow Your
  // Run UI AC-SAME-02). A part too long for its line opens when pressed, and the icon copies it all.
  import Icon from "./Icon.svelte";
  import Shortened from "./Shortened.svelte";

  let { command, label = "Copy the command" }: { command: string; label?: string } = $props();
  const parts = $derived(command.split(/(?<= && )|\n/).map(part => part.trim()).filter(Boolean));
  let copied = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function copy() {
    await navigator.clipboard.writeText(command);
    copied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = false), 2000);
  }
</script>

<div class="cmd" data-command={command}>
  <span class="lines mono">{#each parts as part, index (index)}<Shortened text={part} />{/each}</span>
  <!-- Copying needs no Kiln; a page that has lost it shows no agent's command at all. -->
  <button type="button" class="copy" class:copied aria-label={copied ? "Copied" : label} title={copied ? "Copied" : label} onclick={copy}><Icon name={copied ? "check" : "copy"} size={16} /></button>
</div>

<style>
  .cmd { display: flex; align-items: flex-start; gap: 10px; min-width: 0; padding: 8px 6px 8px 14px; border-radius: 10px; background: var(--deep); border: 1px solid var(--line-strong); }
  .lines { flex: 1 1 auto; align-self: center; min-width: 0; padding: 4px 0; display: flex; flex-direction: column; font-size: 12.5px; line-height: 1.55; color: var(--text); }
  .copy { flex: 0 0 auto; width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 8px; background: none; color: var(--muted); cursor: pointer; }
  .copy:hover { color: var(--text); background: rgba(237, 232, 221, 0.08); }
  .copy.copied { color: var(--green); }
</style>
