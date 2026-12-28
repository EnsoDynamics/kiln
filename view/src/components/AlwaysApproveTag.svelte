<script lang="ts">
  // The Always-approve tag beside an agent's name in the Accounts card and Model defaults: Cursor
  // CLI's (Kiln Cursor CLI and Ordered Fallbacks AC-RUN-08), and Antigravity CLI's where its sandbox
  // can't run (Kiln Antigravity CLI AC-RUN-02). It states how Kiln runs the agent; nothing changes it.
  // Pointing at it, focusing its information control or pressing it shows the explanation, as a
  // phase's Model tier tag does; nothing of it shows otherwise.
  import type { AlwaysApproveExplanation } from "../lib/accounts.js";
  import CodeText from "./CodeText.svelte";

  let { explanation }: { explanation: AlwaysApproveExplanation } = $props();
  let open = $state(false);
  const uid = $props.id();
  const id = `always-approve-${uid}`;
</script>

<span class="aa" class:open data-always-approve>
  <span class="tag">Always-approve<button type="button" class="info" aria-label={explanation.heading} aria-expanded={open} aria-describedby={id} onclick={() => (open = !open)}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6.2"></circle><path d="M8 7.2v4M8 4.8v.2"></path></svg></button></span>
  <span {id} role="tooltip" class="explanation"><span class="heading">{explanation.heading}</span><span class="body"><CodeText text={explanation.body} /></span><span class="source">{explanation.source}</span></span>
</span>

<style>
  /* The explanation spans the nearest positioned ancestor, the account entry's head row, so it stays inside the narrow Accounts card. */
  .aa { display: inline-flex; flex: none; }
  .tag { display: inline-flex; align-items: center; gap: 2px; padding: 2px 4px 2px 10px; border-radius: 999px; border: 1px solid var(--amber-border); font-size: 12px; font-weight: 600; color: var(--amber); white-space: nowrap; }
  .info { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 22px; margin: -2px 0; padding: 0; border: 0; background: transparent; color: var(--amber); cursor: pointer; }
  .info:focus-visible { outline: 2px solid var(--red); outline-offset: 1px; border-radius: 6px; }
  .explanation { display: none; position: absolute; left: 0; right: 0; top: calc(100% + 6px); z-index: 5; box-sizing: border-box; padding: 12px 14px; border-radius: 12px; background: #0d0c0a; border: 1px solid rgba(237, 232, 221, 0.24); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5); flex-direction: column; gap: 6px; white-space: normal; text-align: left; font-weight: 400; }
  .heading { font-size: 13px; font-weight: 600; color: var(--text); }
  .body { font-size: 13px; color: var(--muted); line-height: 1.5; overflow-wrap: anywhere; }
  .source { font-size: 12.5px; color: var(--dim); }
  .aa:hover .explanation, .aa:focus-within .explanation, .aa.open .explanation { display: flex; }
</style>
