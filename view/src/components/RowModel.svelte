<script lang="ts">
  // The model line of a merge or push session where it stands outside the plan: under the pull
  // request and beside a check for new phases. It says what the session will run on, runs on or ran
  // on, that Claude Code isn't installed (Kiln Phase Model Tiers AC-DEFAULT-04), a choice that can't
  // be used (AC-PICK-06), its choices in order with where each stands (Kiln Home Status and
  // Navigation AC-BILL-05), and why it runs on a fallback or has none (AC-WHEN-02, AC-WHEN-03). It
  // changes nothing: the plan's own rows and the Models tab do (Kiln Follow Your Run UI AC-PLAN-02).
  import type { LaunchDecisionView, ModelView } from "../../../src/engine/activity-models.js";
  import { choiceLine, choicePosition, choicesShown, choiceStanding, codexStandInNote, fallbackNotUsedNote, forecastLine, launchDecisionNote, noFallbackNote, rowModelLine } from "../lib/models.js";

  let { model, underway, decision, unnamed = false }: {
    model: ModelView; underway: boolean;
    /** The recorded decision, on a row whose phase detail can't tell it. */
    decision?: LaunchDecisionView | undefined;
    /** The row already names its agent and model. */
    unnamed?: boolean;
  } = $props();
  const line = $derived(unnamed && (model.state === "ran_on" || model.state === "running_on") ? undefined : rowModelLine(model, underway));
  const decided = $derived(launchDecisionNote(decision, model.state !== "ran_on" && model.state !== "running_on"));
  // The Fallback tag, the "fallback wasn't used" note and the heads-up (AC-FALLBACK-03, AC-FALLBACK-04).
  const notUsed = $derived(fallbackNotUsedNote(model.fallback));
  // A row that lists its choices says why each is skipped there, so the heads-up doesn't say it again (AC-BILL-05).
  const headsUp = $derived(forecastLine(model.forecast && choicesShown(model) ? { ...model, forecast: { ...model.forecast, skipped: [] } } : model));
  // The usual note that the row runs on Codex gives way to the one saying it has no fallback.
  const noFallback = $derived(noFallbackNote(model));
</script>

{#if line || decided || model.fallback?.used || model.problem || headsUp || choicesShown(model)}
  <span class="model-line">
    {#if line}<span class="model" data-model-state={model.state}>{line}</span>{/if}
    {#if model.fallback?.used}<span class="tag" data-fallback>{model.forecastAt ? "Forecast · " : ""}Fallback{model.fallback.slot ? ` ${model.fallback.slot}` : ""}</span>{/if}
    {#if model.claudeCodeMissing && !noFallback}<span class="note">{codexStandInNote(model, model.state === "running_on" || model.state === "ran_on")}</span>{/if}
    {#if model.from === "changed"}<span class="note">Changed by you</span>{/if}
    {#if model.problem}<span class="problem">{model.problem}</span>{/if}
    {#if choicesShown(model)}
      <span class="full choices" data-choices>
        {#each model.choices ?? [] as choice (choice.slot)}
          <span class="choice" data-standing={choice.standing}><span class="position" class:skipped={choice.standing === "skipped"}>{choicePosition(choice.slot)}</span> {choiceLine(choice.choice)} · {choiceStanding(choice)}</span>
        {/each}
      </span>
    {/if}
    {#if noFallback}<span class="full note" data-no-fallback>{noFallback}</span>{/if}
    {#if decided}<span class="full note" data-launch-decision>{decided}</span>{/if}
    {#if notUsed && !decided}<span class="full note" data-fallback-not-used>{notUsed}</span>{/if}
    {#if model.forecastAt && model.fallback?.first}
      <!-- A row that lists its choices says why each is skipped there, so this note doesn't say it again (AC-BILL-06). -->
      <span class="full note">First choice: {model.fallback.first.agent} · {model.fallback.first.modelName}. Forecast as of {model.forecastAt}. {choicesShown(model) ? "" : model.fallback.skipped?.join(" ") ?? ""}</span>
    {/if}
    {#if headsUp}<span class="full note" data-forecast>{headsUp}</span>{/if}
  </span>
{/if}

<style>
  .model-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px; margin-top: 4px; }
  .model { font-size: 13.5px; color: var(--muted); }
  .note { font-size: 12.5px; color: var(--dim); }
  .tag { font-size: 11.5px; font-weight: 600; letter-spacing: 0.02em; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--amber); color: var(--amber); }
  .problem, .full { flex-basis: 100%; min-width: 0; overflow-wrap: anywhere; }
  /* Each choice's tag and text share two columns across the list, so a wrapped line starts under its text. */
  .choices { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: baseline; gap: 3px 8px; margin-top: 2px; }
  .choice { display: contents; font-size: 12.5px; color: var(--muted); line-height: 1.5; }
  .position { justify-self: start; padding: 0 8px; border-radius: 999px; border: 1px solid var(--line-strong); font-size: 11.5px; white-space: nowrap; }
  .position.skipped { border-style: dashed; color: var(--dim); }
  .problem { font-size: 12.5px; color: var(--amber); line-height: 1.5; }
</style>
