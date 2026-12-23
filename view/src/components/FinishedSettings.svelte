<script lang="ts">
  // The Settings tab of a finished run: which agents ran it, and the worktree or workspace folder Kiln
  // keeps until the person removes it (PRD AC-GIT-04; multi-repo AC-SPACE-05).
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { agentsThatRan } from "../lib/agents.js";
  import { folderShown, repositoriesLine } from "../lib/progress.js";

  let { snapshot }: { snapshot: Snapshot } = $props();
  const folder = $derived(folderShown(snapshot.settings.workspaceFolder));
</script>

<section class="card" aria-labelledby="set-h">
  <div class="intro"><h2 id="set-h" class="eyebrow">Settings for this PRD</h2><span class="sub">Set before the first phase.</span></div>
  <dl>
    <div><dt>Agent</dt><dd class="value">{agentsThatRan(snapshot)}</dd><dd class="help">Each phase’s Details show the model and effort it ran with.</dd></div>
    {#if snapshot.feature.multiRepository}
      <div>
        <dt>Workspace folder</dt>
        <dd class="value"><span class="mono path">{folder[0]}<wbr /><span class="nowrap">{folder[1]}</span></span></dd>
        <dd class="count">{repositoriesLine(snapshot.repositories)}</dd>
        <dd class="help">Kiln keeps the folder and its worktrees until you remove them.</dd>
      </div>
    {:else}
      <div><dt>Worktree</dt><dd class="value"><span class="mono path">{snapshot.settings.worktreePath}</span></dd><dd class="help">Kiln keeps it until you remove it.</dd></div>
    {/if}
  </dl>
</section>

<style>
  .intro { display: flex; flex-direction: column; gap: 4px; }
  .sub { font-size: 13px; color: var(--dim); }
  dl { margin: 0; display: flex; flex-direction: column; gap: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
  dl > div { display: flex; flex-direction: column; gap: 3px; }
  dt { font-size: 12.5px; color: var(--dim); }
  dd { margin: 0; }
  .value { font-size: 14.5px; color: var(--text); }
  .path { font-size: 13px; overflow-wrap: anywhere; }
  .nowrap { white-space: nowrap; }
  .count { font-size: 13px; color: var(--muted); }
  .help { font-size: 12.5px; color: var(--dim); line-height: 1.5; }
</style>
