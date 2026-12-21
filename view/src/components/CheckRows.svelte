<script lang="ts">
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { ItemChange } from "../../../src/engine/waivers.js";
  import type { CheckResult } from "../../../src/state/records.js";
  import { verdict } from "../lib/waivers.js";
  import CheckFacts from "./CheckFacts.svelte";
  import Icon from "./Icon.svelte";

  // `accountCheckFailed`: the Billing approval row is the failed account check, so it is named for it.
  let { snapshot, checks, changes, accountCheckFailed = false }: { snapshot: Snapshot; checks: readonly CheckResult[]; changes: readonly ItemChange[]; accountCheckFailed?: boolean } = $props();
  const VERDICT = { passed: "Yes", waived: "Waived", failed: "Not yet" } as const;
</script>

<ul class="checks">
  {#each checks as check, index (index)}
    {@const state = verdict(check)}
    <li>
      <span class="mark" class:passed={state === "passed"} class:waived={state === "waived"}>{#if state === "passed"}<Icon name="check" size={11} strokeWidth={2.4} />{/if}</span>
      <span class="check"><span class="check-head">{accountCheckFailed && check.name === "Billing approval" ? "Account check" : check.name}<span class="verdict" class:passed={state === "passed"} class:waived={state === "waived"}>{VERDICT[state]}</span></span><CheckFacts {snapshot} {check} {changes} /></span>
    </li>
  {/each}
</ul>

<style>
  .checks { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  .checks li { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 0 12px; padding: 14px 0; border-bottom: 1px solid var(--line); }
  .mark { width: 20px; height: 20px; border-radius: 999px; border: 1px dashed rgba(230, 180, 80, 0.5); box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; }
  .mark.passed { background: rgba(156, 196, 154, 0.09); border: 1px solid rgba(156, 196, 154, 0.45); color: var(--green); }
  .check { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .check-head { display: flex; justify-content: space-between; gap: 8px; font-size: 14px; color: var(--text); }
  .verdict { font-size: 12px; color: var(--amber); }
  .verdict.passed { color: var(--green); }
  .verdict.waived { font-weight: 600; }
  .mark.waived { border: 1px solid var(--amber-border); }
</style>
