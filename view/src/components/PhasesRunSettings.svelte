<script lang="ts">
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { ParallelEstimate, EstimateFallback } from "../../../src/engine/parallel-estimate.js";
  import { phasesRunOf, type ParallelMaximum, type PhasesRunView } from "../../../src/state/phases-run.js";
  import { changeSettings, type PageConfig } from "../lib/api.js";
  import { instructionLock } from "../lib/view-context.js";

  let { snapshot, config, disabled = false, editInline = false, saving = $bindable(false), inParallel = $bindable(false) }: {
    snapshot: Snapshot;
    config: PageConfig;
    disabled?: boolean;
    editInline?: boolean;
    saving?: boolean;
    inParallel?: boolean;
  } = $props();
  const lock = instructionLock();

  const saved = $derived(snapshot.settings.phasesRun ?? phasesRunOf(undefined));
  let pending = $state<PhasesRunView>();
  let awaitingSnapshot = $state<PhasesRunView>();
  const shown = $derived(pending ?? saved);
  let editing = $state(false);
  let problem = $state<string>();
  const maximums = [2, 3] as const;
  const choices = [{ choice: "one_at_a_time", label: "One at a time" }, { choice: "in_parallel", label: "In parallel" }] as const;

  function choiceValue(choice: PhasesRunView): number {
    return choice.choice === "in_parallel" ? choice.atMost : 1;
  }

  $effect(() => { inParallel = shown.choice === "in_parallel"; });
  $effect(() => {
    // The POST can finish before its throttled snapshot. Keep the chosen estimate in place,
    // then let the streamed settings (including changes from another tab) take over again.
    if (awaitingSnapshot && (disabled || choiceValue(saved) !== choiceValue(awaitingSnapshot))) {
      awaitingSnapshot = undefined;
      pending = undefined;
    }
  });

  async function choose(choice: PhasesRunView["choice"], maximum?: ParallelMaximum) {
    if (saving || (choice === shown.choice && (shown.choice === "one_at_a_time" || maximum === undefined || maximum === shown.atMost))) return;
    const next: PhasesRunView = choice === "one_at_a_time" ? { choice } : { choice, atMost: maximum ?? 2 };
    awaitingSnapshot = undefined;
    pending = next;
    saving = true;
    problem = undefined;
    try {
      const answer = await changeSettings(config, { phasesRun: { choice, ...(maximum === undefined ? {} : { atMost: maximum }) } });
      if (!answer.ok) {
        problem = answer.reason;
        pending = undefined;
      } else if (choiceValue(saved) === choiceValue(next)) pending = undefined;
      else awaitingSnapshot = saved;
    } finally {
      saving = false;
    }
  }

  function fallbackLine(fallback: EstimateFallback, max: ParallelMaximum): string {
    const thresholds = fallback.thresholds;
    if (!thresholds) return `Each account's threshold drops 5 percentage points for each phase on it after the first, to a minimum of 1%. Up to ${max} phases at once.`;
    const [first, second, third] = thresholds;
    return max === 3
      ? `At ${first}% of a limit while three phases are in progress on an account, ${second}% with two, ${third}% with one.`
      : `At ${first}% of a limit while two phases are in progress on an account, ${second}% with one.`;
  }

  function diagramLabel(estimate: ParallelEstimate): string {
    return estimate.groups.map(group => group.length === 1 ? `Phase ${group[0]}` : `Phases ${group.join(", ")} together`).join(", then ");
  }
</script>

<div class="phases-setting">
  {#if editInline && !editing}
    <div class="choice-row summary">
      <div class="line-value"><span class="small-label">Phases run</span><span>{shown.choice === "one_at_a_time" ? "One at a time" : `In parallel, up to ${shown.atMost} at once`}</span></div>
      <button type="button" class="change" aria-label="Change how phases run" aria-expanded="false" disabled={lock.on || disabled || saving} onclick={() => { editing = true; }}>Change</button>
    </div>
  {:else}
    <div class="choice-row">
      <span class="choice-label">Phases run</span>
      <div class="segments" role="group" aria-label="Phases run">
        {#each choices as option (option.choice)}
          <button type="button" aria-pressed={shown.choice === option.choice} disabled={lock.on || disabled || saving} onclick={() => choose(option.choice)}>{option.label}</button>
        {/each}
      </div>
    </div>
    {#if shown.choice === "in_parallel"}
      {@const max = shown.atMost}
      {@const estimate = snapshot.estimates?.[max]}
      <div class="parallel">
        <div class="choice-row">
          <span class="maximum-label">At most, at once</span>
          <div class="segments" role="group" aria-label="At most, at once">
            {#each maximums as maximum (maximum)}
              <button type="button" aria-pressed={max === maximum} disabled={lock.on || disabled || saving} onclick={() => choose("in_parallel", maximum)}>{maximum}</button>
            {/each}
          </div>
        </div>
        {#if estimate}
          <div class="estimate" aria-live="polite">
            <span class="eyebrow">{editInline ? "Estimate for the phases that haven’t started" : "Estimate for this plan"}</span>
            <dl class="figures">
              <div><dt class="eyebrow">Phases</dt><dd class="value">{estimate.phases.together} of {estimate.phases.total}</dd><dd>can run beside another</dd></div>
              <div><dt class="eyebrow">Time</dt><dd class="value" class:saving-time={estimate.tokenIncrease > 0}>{estimate.time}</dd>
                <dd>{estimate.phases.total} planned {estimate.phases.total === 1 ? "phase" : "phases"}{estimate.tokenIncrease ? ` in the time of ${estimate.groups.length}` : estimate.phases.total > 1 ? ", one after another" : ""}. Audits and delivery not counted.</dd></div>
              <div><dt class="eyebrow">Tokens</dt><dd class="value" class:more-tokens={estimate.tokenIncrease > 0}>{estimate.tokenIncrease ? `Up to about ${estimate.tokenIncrease}% more` : "No change"}</dd>
                <dd>{estimate.tokenIncrease ? "Merging phases back and re-running tests" : "No extra merges from running together"}</dd></div>
            </dl>
            <div class="diagram">
              {#if estimate.groups.length}
                <div class="groups" role="img" aria-label={diagramLabel(estimate)}>
                  {#each estimate.groups as group (group[0])}
                    <span class="group" class:together={group.length > 1} aria-hidden="true">
                      {#each group as id (id)}<span class="phase mono">{id}</span>{/each}
                    </span>
                  {/each}
                </div>
              {/if}
              <p>{estimate.phases.together ? "Phases drawn together run at the same time. Phases the audits add are counted when they are added." : "No planned phase can run beside another. Phases the audits add may still run together and are counted when they are added."}</p>
            </div>
          </div>
          {#if estimate.fallback}<div class="fallback"><span class="small-label">Fallback</span><span>{fallbackLine(estimate.fallback, max)}</span></div>{/if}
        {/if}
        <p>Each phase that may run beside another gets a worktree of its own next to the PRD’s worktree. Kiln removes it once the phase has merged back.</p>
      </div>
    {/if}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    {#if editInline}<button type="button" class="change done" aria-label="Done changing how phases run" disabled={saving} onclick={() => { editing = false; }}>Done</button>{/if}
  {/if}
</div>

<style>
  .phases-setting { display: grid; gap: 12px; padding-top: 14px; border-top: 1px solid var(--line); min-width: 0; }
  .choice-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
  .summary { flex-wrap: nowrap; align-items: baseline; gap: 5px; }
  .summary .line-value { min-width: 0; }
  .summary .change { flex: none; }
  .line-value { display: flex; align-items: baseline; gap: 5px; font-size: 12px; }
  .line-value .small-label { flex: none; }
  .change { padding: 0; border: 0; background: transparent; color: var(--muted); font: inherit; font-size: 12px; text-decoration: underline; cursor: pointer; }
  .change:disabled { cursor: default; opacity: .6; }
  .done { justify-self: end; }
  .choice-label { font-size: 14.5px; font-weight: 600; }
  .maximum-label { font-size: 13.5px; }
  .segments { display: inline-flex; gap: 2px; border: 1px solid var(--line-strong); padding: 3px; border-radius: 999px; }
  .segments button { font: inherit; font-size: 13px; padding: 5px 10px; color: var(--muted); background: transparent; border: 0; border-radius: 999px; cursor: pointer; }
  .segments button[aria-pressed="true"] { background: var(--text); color: var(--bg); font-weight: 600; }
  .segments button:disabled { cursor: default; opacity: .7; }
  .parallel { container-type: inline-size; display: grid; gap: 14px; padding: 12px; border-radius: 12px; background: var(--bg); }
  .estimate { display: grid; gap: 10px; }
  .figures { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin: 0; }
  .figures > div { display: flex; flex-direction: column; gap: 4px; border: 1px solid var(--line); border-radius: 8px; padding: 8px; }
  .figures dd { margin: 0; font-size: 12px; line-height: 1.4; color: var(--muted); overflow-wrap: anywhere; }
  .figures dd.value { font-weight: 600; font-size: 15px; color: var(--text); }
  .figures dd.saving-time { color: var(--green); }
  .figures dd.more-tokens { color: var(--amber); }
  .diagram { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
  .diagram p { flex: 1 1 140px; }
  .groups { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .group { display: flex; flex-direction: column; align-items: stretch; gap: 3px; border: 1px solid transparent; border-radius: 12px; padding: 3px; }
  .group.together { border-color: var(--amber-border); }
  .phase { text-align: center; min-width: 20px; border-radius: 999px; padding: 3px 4px; border: 1px solid var(--line-strong); font-size: 11px; }
  p, .fallback, .small-label { margin: 0; font-size: 12px; line-height: 1.5; color: var(--dim); }
  .fallback { display: flex; align-items: baseline; gap: 8px; color: var(--muted); }
  .problem { color: var(--amber); }
  @container (max-width: 275px) {
    .figures > div { padding: 5px; }
    .figures dt { font-size: 10px; letter-spacing: .05em; }
    .figures dd.value { font-size: 13px; }
  }
</style>
