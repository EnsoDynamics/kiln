<script lang="ts">
  // A branch that already has the build's name in one of its repositories (Kiln Start the Build
  // Repositories AC-TAKEN-01, AC-TAKEN-02): where it is, what it holds, and the command that renames
  // it, for the person to run in a terminal before Kiln checks again.
  import type { RepositoryNeed } from "../../../src/engine/repository-check.js";
  import { branchHolds, otherPrdWarning } from "../../../src/engine/taken-branch-words.js";
  import TerminalCommand from "./TerminalCommand.svelte";

  let { label, taken, disabled = false, checking = false, onagain }: { label: string; taken: NonNullable<RepositoryNeed["taken"]>; disabled?: boolean; checking?: boolean; onagain: () => void } = $props();
</script>

<div class="taken" data-taken-branch={taken.branch}>
  <p class="says"><span class="mono">{label}</span> already has a branch named <span class="mono">{taken.branch}</span>, {branchHolds(taken, new Date())}</p>
  {#if taken.otherPrd}<p data-other-prd>{otherPrdWarning(taken.otherPrd)}</p>{/if}
  <p>Kiln needs that name for this build. To keep the old work, rename its branch in a terminal:</p>
  <TerminalCommand command={taken.command} />
  {#if taken.renamesOnOrigin}<p data-renames-on-origin>This renames it on GitHub too, which closes any pull request open from it.</p>{/if}
  <button type="button" class="button small" data-check-repositories disabled={disabled || checking} onclick={onagain}>{checking ? "Checking…" : "Check again"}</button>
</div>

<style>
  .taken { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--amber-border); background: rgba(230, 180, 80, 0.05); }
  p { margin: 0; font-size: 13px; line-height: 1.55; color: var(--muted); overflow-wrap: anywhere; }
  .says { font-size: 14px; color: var(--text); }
  .says .mono { font-size: 13px; }
  .button { align-self: flex-start; }
</style>
