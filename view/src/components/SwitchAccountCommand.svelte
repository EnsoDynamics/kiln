<script lang="ts">
  // How to switch Claude accounts, on the waiting screen and a usage-limit Needs you (usage-limit
  // recovery AC-LIMIT-02): `claude auth login` to copy, and the form that fills in another
  // account's email as text to type, since its address is the person's to fill in.
  import TerminalCommand from "./TerminalCommand.svelte";

  let { agentId = "claude_code" }: { agentId?: "claude_code" | "codex" | "cursor" | "antigravity" | undefined } = $props();
  const COMMAND = $derived(agentId === "antigravity" ? "agy login" : agentId === "cursor" ? "agent login" : agentId === "codex" ? "codex login" : "claude auth login");
</script>

<div class="block">
  <TerminalCommand command={COMMAND} />
  {#if agentId === "claude_code"}<p class="hint">To fill in the other account’s email, add it: <span class="mono typed">claude auth login --email &lt;address&gt;</span></p>{/if}
</div>

<style>
  .block { display: flex; flex-direction: column; gap: 10px; }
  .hint { margin: 0; font-size: 13px; color: var(--dim); line-height: 1.6; }
  .typed { color: var(--muted); }
</style>
