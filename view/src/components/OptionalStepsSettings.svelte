<script lang="ts">
  // Each implementation phase runs (Kiln Optional Implementation Steps AC-STEPS-01 to 05, mockups 1
  // to 5), drawn directly above the Audit loops settings wherever they are drawn: a phase's six
  // steps down a rail, the fixed ones ticked with Always runs, each optional one a checkbox and one
  // sentence, a step that is off dimmer with a line saying what is lost. Unticking Deliverable
  // review opens the question in place and saves nothing (`asking`); Skip it saves, Keep it on or
  // a change to either other step closes it. Every other change saves at once, one request naming
  // the one step. While a phase is under way, a line says a change applies from the next phase.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { changeSettings, type PageConfig } from "../lib/api.js";
  import { answered, ALWAYS_RUNS, offLine, PHASE_STEPS, skipQuestion, toggled, underWayLine, type StepKey, type StepsChange } from "../lib/optional-steps.js";
  import Icon from "./Icon.svelte";
  import { instructionLock } from "../lib/view-context.js";

  let { steps, canRun, config, disabled = false, asking = $bindable(false) }: {
    steps: Snapshot["settings"]["steps"]; canRun: { delivery: boolean; test: boolean }; config: PageConfig; disabled?: boolean; asking?: boolean;
  } = $props();
  const lock = instructionLock();
  let reason = $state<string | undefined>(undefined);
  const question = $derived(skipQuestion(canRun.delivery));

  async function save(change: StepsChange): Promise<boolean> {
    reason = undefined;
    const answer = await changeSettings(config, { steps: change });
    if (!answer.ok) reason = answer.reason;
    return answer.ok;
  }

  async function changed(key: StepKey, box: HTMLInputElement) {
    const next = toggled(key, box.checked);
    asking = next.asking;
    // The box stays ticked while the question asks; the saved value comes back with the next snapshot.
    if (!next.save) { box.checked = true; return; }
    if (!(await save(next.save))) box.checked = steps[key];
  }

  async function answer(choice: "skip" | "keep") {
    const next = answered(choice);
    asking = next.asking;
    if (next.save) await save(next.save);
  }
</script>

<fieldset class="steps-settings">
  <legend class="eyebrow">Each implementation phase runs</legend>
  <ol class="rail">
    {#each PHASE_STEPS as step, index (step.name)}
      <li class="step" class:line={index < PHASE_STEPS.length - 1}>
        {#if step.fixed}
          <span class="dot"><Icon name="check" size={10} strokeWidth={2.4} /></span>
          <span class="fixed"><span>{step.name}</span><span class="help">{ALWAYS_RUNS}</span></span>
        {:else}
          {@const on = steps[step.key]}
          <input id={`step-${step.key}`} type="checkbox" checked={on} disabled={disabled || lock.on} onchange={(event) => changed(step.key, event.currentTarget)} />
          <span class="body">
            <label class="name" class:off={!on} for={`step-${step.key}`}>{step.name}</label>
            <span class="what">{step.what}</span>
            {#if step.key === "deliverableReview" && asking && on}
              <span class="ask" role="alertdialog" aria-label={question.title}>
                <span class="ask-title">{question.title}</span>
                <span class="what">{question.body}</span>
                <span class="actions"><button type="button" class="button small amber" disabled={disabled || lock.on} onclick={() => answer("skip")}>Skip it</button><button type="button" class="button small" onclick={() => answer("keep")}>Keep it on</button></span>
              </span>
            {/if}
            {#if !on}<span class="note">{offLine(step.key, canRun)}</span>{/if}
          </span>
        {/if}
      </li>
    {/each}
  </ol>
  {#if reason}<span class="note">{reason}</span>{/if}
  {#if steps.underWay}<span class="help under-way">{underWayLine(steps.underWay)}</span>{/if}
</fieldset>

<style>
  .steps-settings { margin: 0; padding: 16px 0 0; border: 0; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .steps-settings legend { float: left; width: 100%; padding: 0; margin: 0; }
  .steps-settings legend + * { clear: both; }
  .rail { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .step { position: relative; display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 0 12px; padding-bottom: 14px; }
  .step:last-child { padding-bottom: 0; }
  .step.line::before { content: ""; position: absolute; left: 8.5px; top: 24px; bottom: 2px; width: 1px; background: var(--line-strong); }
  .dot { width: 18px; height: 18px; margin-top: 2px; border-radius: 999px; border: 1px solid var(--line-stronger); background: rgba(237, 232, 221, 0.07); color: var(--muted); box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; }
  .fixed { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 14.5px; font-weight: 600; line-height: 22px; color: var(--text); }
  input[type="checkbox"] { width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--red); }
  .body { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .name { font-size: 14.5px; font-weight: 600; line-height: 22px; color: var(--text); cursor: pointer; }
  .name.off { color: var(--muted); }
  .what { font-size: 13px; line-height: 1.5; color: var(--muted); }
  .help { font-size: 12.5px; font-weight: 400; color: var(--dim); line-height: 1.5; }
  .note { font-size: 12.5px; line-height: 1.5; color: var(--amber); }
  .under-way { padding-top: 2px; }
  .ask { display: flex; flex-direction: column; gap: 8px; margin: 6px 0 4px; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--amber-border); }
  .ask-title { font-size: 13.5px; font-weight: 600; color: var(--amber); }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; padding-top: 2px; }
  .button.amber { border-color: var(--amber); color: var(--amber); }
</style>
