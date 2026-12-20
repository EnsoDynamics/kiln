<script lang="ts">
  import type { SessionIdentityView } from "../../../src/engine/snapshot.js";
  import { modelAndEffort } from "../lib/progress.js";
  // `details`: the session's own details page, where an Antigravity CLI conversation that couldn't be
  // opened shows `agy`'s message; the stopped page gives Kiln's own sentence instead (Kiln Antigravity
  // CLI, "Whether the conversation still exists").
  let { facts, details = false }: { facts: SessionIdentityView; details?: boolean } = $props();
</script>

{#if facts.agentId === "codex"}
  <section class="codex-facts">
    <details>
      <summary>Codex conversation details</summary>
      <div class="metadata">
        {#if facts.providerSessionId}<p>Conversation ID <span class="mono">{facts.providerSessionId}</span></p>{/if}
        {#if facts.requested}<p>Requested: {modelAndEffort(facts.requested.model, facts.requested.effort)}</p>{/if}
        {#if facts.effective}<p>Effective configuration: {modelAndEffort(facts.effective.model, facts.effective.effort)}</p>{/if}
        {#if facts.originalAccount}<p>Original account: {facts.originalAccount.email ?? facts.originalAccount.accountId ?? "Unknown"}</p>{/if}
        {#if facts.attemptAccount}<p>Attempt account: {facts.attemptAccount.email ?? facts.attemptAccount.accountId ?? "Unknown"}</p>{/if}
        {#if !facts.observed?.length}<p>Execution settings unobserved.</p>{/if}
        {#each facts.observed ?? [] as turn (turn.turnId)}<p>Observed turn {turn.turnId}: {modelAndEffort(turn.model, turn.effort)}</p>{/each}
        {#if facts.recoveryObserved?.length}
          <p>Kiln did not record the account or launch settings for recovery turns.</p>
          {#each facts.recoveryObserved as turn (turn.turnId)}<p>Observed recovery turn {turn.turnId}: {modelAndEffort(turn.model, turn.effort)}</p>{/each}
        {/if}
        {#each facts.humanRequests ?? [] as request, index (index)}
          <p>Codex request: {request.method}</p>
          <pre>{JSON.stringify(request.request, null, 2)}</pre>
          <p>Client decision: {JSON.stringify(request.decision)}</p>
        {/each}
      </div>
    </details>
    {#each facts.humanRequests ?? [] as request, index (index)}
      {#if request.stopped}<p class="warning">Codex request: {request.method} — needs a person</p>{/if}
    {/each}
    {#if facts.historyError}<p class="warning">{facts.historyError}</p>{/if}
    {#if facts.failure}<p class="warning">{facts.failure}</p>{/if}
    {#if facts.cleanupFailure}<p class="warning"><strong>Cleanup failed:</strong> {facts.cleanupFailure} Automatic continuation is blocked. Check again reconciles the tracked processes before rechecking the work.</p>{/if}
    {#if facts.resumeError}<p class="warning">{facts.resumeError}</p>{/if}
    {#if facts.cleanupWarning}<p class="warning">{facts.cleanupWarning}</p>{/if}
  </section>
{:else if facts.agentId === "antigravity" && details && facts.resumeError}
  <section class="codex-facts" data-resume-error><p class="warning">{facts.resumeError}</p></section>
{/if}

<style>
  .codex-facts { display: flex; flex-direction: column; gap: 8px; overflow-wrap: anywhere; font-size: 13px; color: var(--muted); }
  summary { cursor: pointer; width: fit-content; max-width: 100%; }
  .metadata { display: grid; gap: 6px; margin-top: 8px; }
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; }
  p { margin: 0; line-height: 1.6; }
  .warning { color: var(--amber); }
</style>
