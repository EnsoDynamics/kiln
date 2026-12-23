<script lang="ts">
  // A row's model line (Kiln Phase Model Tiers AC-PICK-02): what the activity will run on, runs
  // on or ran on, with the note that Claude Code isn't installed (AC-DEFAULT-04) and a choice
  // that can't be used (AC-PICK-06). Where the row offers it, Change opens the agent, model and
  // effort choices, and a choice Changed by you offers Use the default (AC-PICK-03); a Delivery
  // audit or Test audit row's change is this PRD's Audits choice (AC-OTHER-01), a Preflight row's
  // its Preflight choice, and a pull request row's its Pull request choice (Kiln Preflight and Pull
  // Request Models AC-SPLIT-01). Every
  // row whose choice is the PRD's own is marked Changed by you, Change or not (AC-PICK-03,
  // AC-KEEP-02). While the fallback is used for everything, a row that hasn't started shows its
  // fallback with the Fallback tag, or says why it has none (AC-WHEN-02, AC-WHEN-03). A row
  // that hasn't started lists its first choice and its fallbacks in order, each used, an
  // alternative or skipped, and why (Kiln Home Status and Navigation AC-BILL-05). Change opens the
  // picker Model defaults uses, each agent with its headline usage and, while the threshold setting
  // is in force, its threshold mark (Kiln Accounts and Usage AC-DEFAULTS-04, mockup 10 G). The
  // accounts and the settings in force are the live snapshot's unless given.
  import { parseCursorSpec, cursorKey } from "../../../src/models/cursor-choice.js";
  import { AGENT_IDS } from "../../../src/state/agent-ids.js";
  import type { PickerUsage } from "../lib/accounts.js";
  import type { LaunchDecisionView, ModelView } from "../../../src/engine/activity-models.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { changeModel } from "../lib/api.js";
  import { choiceLine, choicePosition, choicesShown, choiceStanding, codexStandInNote, fallbackNotUsedNote, forecastLine, launchDecisionNote, noFallbackNote, rowEditorAgents, rowModelLine, thresholdInForce, type ModelTarget } from "../lib/models.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import ModelEditor from "./ModelEditor.svelte";

  // `rememberSkill`: a requirements stage's skill, for Use this for {skill} on every PRD (Kiln Requirements Stages AC-MODEL-03).
  let { model, underway, target, agents = [], connected = true, label = "Model", rememberSkill, accounts, settings, decision, unnamed = false }: {
    model: ModelView; underway: boolean; target?: ModelTarget | { stage: string } | undefined; agents?: Snapshot["agents"]; connected?: boolean; label?: string; rememberSkill?: string | undefined;
    /** The recorded decision, on a row whose phase detail can't tell it. */
    decision?: LaunchDecisionView | undefined;
    /** The row already names its agent and model. */
    unnamed?: boolean;
    accounts?: Snapshot["accounts"] | undefined; settings?: Pick<Snapshot["settings"]["models"], "mode" | "fallback"> | undefined;
  } = $props();
  const lock = instructionLock();
  let remember = $state(false);
  const { config, connection } = viewContext();
  const shownAccounts = $derived(accounts ?? connection?.snapshot?.accounts);
  const inForce = $derived(settings ?? connection?.snapshot?.settings.models);
  // Each option's headline reads the chosen model's limits from the agent's own list, the one the launch reads.
  const usage = $derived<PickerUsage>({
    entries: shownAccounts?.entries ?? [],
    models: Object.fromEntries(agents.map(agent => [agent.agentId, agent.models ?? []])),
    modelOf: (agentId, value) => { const entry = agents.find(agent => agent.agentId === agentId)?.models?.find(one => one.value === value); return entry ? entry.model ?? entry.value : undefined; },
    thresholds: inForce ? Object.fromEntries(AGENT_IDS.flatMap(agentId => { const threshold = thresholdInForce(inForce, agentId); return threshold === undefined ? [] : [[agentId, threshold]]; })) : undefined,
  });
  const line = $derived(unnamed && (model.state === "ran_on" || model.state === "running_on") ? undefined : rowModelLine(model, underway));
  const decided = $derived(launchDecisionNote(decision, model.state !== "ran_on" && model.state !== "running_on"));
  const offered = $derived(target !== undefined && model.change !== undefined);
  // The agents Change offers, each with its models or the reason it has none.
  const editorAgents = $derived(rowEditorAgents(agents));
  // The Fallback tag, the "fallback wasn't used" note and the heads-up (AC-FALLBACK-03, AC-FALLBACK-04).
  const notUsed = $derived(fallbackNotUsedNote(model.fallback));
  // A row that lists its choices says why each is skipped there, so the heads-up doesn't say it again (AC-BILL-05).
  const headsUp = $derived(forecastLine(model.forecast && choicesShown(model) ? { ...model.forecast, skipped: [] } : model.forecast));
  // The usual note that the row runs on Codex gives way to the one saying it has no fallback.
  const noFallback = $derived(noFallbackNote(model));
  let open = $state(false);
  let busy = $state(false);
  let reason = $state<string | undefined>(undefined);
  let draft = $state<{ agentId: string; value: string; effort?: string }>({ agentId: "", value: "" });

  function start() {
    draft = { agentId: model.choice?.agentId ?? "claude_code", value: model.choice?.agentId === "cursor" && model.choice.parameters ? cursorKey({ agentId: "cursor", model: model.choice.model, parameters: model.choice.parameters }) : model.choice?.model ?? "", ...(model.choice?.effort ? { effort: model.choice.effort } : {}) };
    reason = undefined;
    open = true;
  }

  async function save(choice: Parameters<typeof changeModel>[2]) {
    if (!target) return;
    // Done with nothing changed leaves a row that follows Model defaults following them.
    const current = model.choice;
    // A row showing its fallback, used for everything, saves only a choice that differs from that fallback.
    if (!remember && choice !== "default" && (model.from !== "changed" || model.fallback?.forEverything) && current && choice.agentId === current.agentId && choice.model === current.model && (choice.agentId !== "cursor" || current.parameters && draft.value === cursorKey({ agentId: "cursor", model: current.model, parameters: current.parameters })) && choice.effort === current.effort) { open = false; reason = undefined; return; }
    busy = true;
    const answer = await changeModel(config, target, choice, remember && choice !== "default");
    remember = false;
    busy = false;
    if (answer.ok) { open = false; reason = undefined; } else reason = answer.reason;
  }
</script>

{#if line || decided || model.fallback?.used || model.problem || offered || headsUp || choicesShown(model)}
  <span class="model-line">
    {#if line}<span class="model" data-model-state={model.state}>{line}</span>{/if}
    {#if model.fallback?.used}<span class="tag" data-fallback>{model.forecastAt ? "Forecast · " : ""}Fallback{model.fallback.slot ? ` ${model.fallback.slot}` : ""}</span>{/if}
    {#if model.claudeCodeMissing && !noFallback}<span class="note">{codexStandInNote(model, model.state === "running_on" || model.state === "ran_on")}</span>{/if}
    {#if model.from === "saved"}<span class="changed">Saved for every PRD{#if offered && model.useDefault}{" · "}<button type="button" class="link" disabled={lock.on || !connected || busy} onclick={() => save("default")}>Use the default</button>{/if}</span>{/if}
    {#if model.from === "changed"}<span class="changed">Changed by you{#if offered && model.useDefault}{" · "}<button type="button" class="link" disabled={lock.on || !connected || busy} onclick={() => save("default")}>Use the default</button>{/if}</span>{/if}
    {#if offered && !open}<button type="button" class="link" disabled={lock.on || !connected || busy || !model.change!.available} onclick={start}>Change</button>{/if}
    {#if offered && model.change && !model.change.available && model.change.reason}<span class="note">{model.change.reason}</span>{/if}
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
    {#if open}
      <span class="full"><ModelEditor agents={editorAgents} agentId={draft.agentId} value={draft.value} effort={draft.effort} {label} title={label.replace(/ model$/, "")} {usage} disabled={lock.on || !connected || busy} onchange={(choice) => (draft = choice)}>
        {#snippet actions()}
          {#if rememberSkill}<label class="note remember"><input type="checkbox" bind:checked={remember} disabled={!connected || busy} /> Use this for <code>{rememberSkill}</code> on every PRD</label>{/if}
          <!-- Antigravity CLI with no models to offer, as when it isn't signed in, can't be saved, even as the choice the row already has (Kiln Antigravity CLI AC-READY-01). -->
          <button type="button" class="button small solid" disabled={lock.on || !connected || busy || !draft.value || draft.agentId === "antigravity" && !!editorAgents.find(agent => agent.agentId === "antigravity")?.problem} onclick={() => save(draft.agentId === "cursor" ? parseCursorSpec(draft.value)! : { agentId: draft.agentId, model: draft.value, ...(draft.effort ? { effort: draft.effort } : {}) })}>Done</button>
          <button type="button" class="button small" disabled={busy} onclick={() => { open = false; reason = undefined; }}>Cancel</button>
          {#if reason}<span class="problem">{reason}</span>{/if}
        {/snippet}
      </ModelEditor></span>
    {:else if reason}<span class="problem">{reason}</span>{/if}
  </span>
{/if}

<style>
  .model-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px; margin-top: 4px; }
  .model { font-size: 13.5px; color: var(--muted); }
  .note, .changed { font-size: 12.5px; color: var(--dim); }
  .tag { font-size: 11.5px; font-weight: 600; letter-spacing: 0.02em; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--amber); color: var(--amber); }
  .problem, .full { flex-basis: 100%; min-width: 0; overflow-wrap: anywhere; }
  /* Each choice's tag and text share two columns across the list, so a wrapped line starts under its text. */
  .choices { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: baseline; gap: 3px 8px; margin-top: 2px; }
  .choice { display: contents; font-size: 12.5px; color: var(--muted); line-height: 1.5; }
  .position { justify-self: start; padding: 0 8px; border-radius: 999px; border: 1px solid var(--line-strong); font-size: 11.5px; white-space: nowrap; }
  .position.skipped { border-style: dashed; color: var(--dim); }
  .problem { font-size: 12.5px; color: var(--amber); line-height: 1.5; }
  .link { padding: 0; border: 0; background: none; font: inherit; font-size: 13px; color: var(--text); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .changed .link { font-size: 12.5px; }
  .remember { flex-basis: 100%; }
  .link:disabled { opacity: 0.4; cursor: not-allowed; }
</style>
