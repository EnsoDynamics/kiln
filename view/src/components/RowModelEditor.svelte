<script lang="ts">
  // Change on a plan row (Kiln Follow Your Run UI AC-PLAN-02, AC-KEEP-01): the Models tab's editor
  // beneath the row. Each pick is saved as it is made, for this PRD's row alone. A requirements
  // stage also has the tick that saves the shown choice for its skill on every PRD, ticked while
  // that saved choice is what it runs on; unticking forgets it and keeps the choice on this PRD.
  // A choice that isn't the Models tab's can be given up here. While the row shows its fallback,
  // the editor is on the first choice, which is what a pick changes.
  import { untrack } from "svelte";
  import type { ModelView } from "../../../src/engine/activity-models.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { cursorKey, parseCursorSpec } from "../../../src/models/cursor-choice.js";
  import { changeModel, forgetSkillChoice, type CommandAnswer } from "../lib/api.js";
  import { rowEditorAgents, rowPickerUsage, startingPick, type ModelTarget, type PickedModel } from "../lib/models.js";
  import { instructionLock, viewContext } from "../lib/view-context.js";
  import ModelEditor from "./ModelEditor.svelte";

  let { model, target, name, snapshot, connected, rememberSkill, onclose }: {
    model: ModelView; target: ModelTarget | { stage: string }; /** The row's title. */ name: string; snapshot: Snapshot; connected: boolean;
    /** A requirements stage's skill, for Use this for {skill} on every PRD (Kiln Requirements Stages AC-MODEL-03). */
    rememberSkill?: string | undefined;
    onclose: () => void;
  } = $props();
  const { config } = viewContext();
  const lock = instructionLock();
  const agents = $derived(rowEditorAgents(snapshot.agents));
  const usage = $derived(rowPickerUsage(snapshot));
  const own = $derived(model.fallback?.forEverything && model.fallback.first ? model.fallback.first : model.choice);
  const current = $derived<PickedModel>({
    agentId: own?.agentId ?? "claude_code",
    value: own?.agentId === "cursor" && own.parameters ? cursorKey({ agentId: "cursor", model: own.model, parameters: own.parameters }) : own?.model ?? "",
    ...(own?.effort ? { effort: own.effort } : {}),
  });
  /** What was just picked or ticked, shown until the snapshot that carries it. */
  let held = $state.raw<{ choice: PickedModel; ticked: boolean; answered?: true } | undefined>(undefined);
  let busy = $state(false);
  let reason = $state<string | undefined>(undefined);
  // Only a new snapshot clears it: a second pick made before that one arrives builds on the first.
  $effect.pre(() => { void model; untrack(() => { if (held?.answered) held = undefined; }); });
  const shown = $derived(held?.choice ?? current);
  const ticked = $derived(held ? held.ticked : model.from === "saved");
  /** An agent with nothing to offer, as Antigravity CLI when it isn't signed in, can't be saved, even as the choice the row has (Kiln Antigravity CLI AC-READY-01). */
  const savable = $derived(shown.value !== "" && !agents.find(one => one.agentId === shown.agentId)?.problem);
  const off = $derived(!connected || lock.on || !model.change?.available);
  const startOf = (agentId: string) => { const start = model.row && snapshot.modelsTab.starts[model.row][agentId as keyof Snapshot["modelsTab"]["starts"]["audits"]]; return start ? { value: start.model, effort: start.effort } : undefined; };
  const asChoice = (pick: PickedModel) => pick.agentId === "cursor" ? parseCursorSpec(pick.value)! : { agentId: pick.agentId, model: pick.value, ...(pick.effort ? { effort: pick.effort } : {}) };

  async function save(next: { choice: PickedModel; ticked: boolean }, requests: (() => Promise<CommandAnswer>)[]) {
    held = next; reason = undefined; busy = true;
    let answer: CommandAnswer | undefined;
    for (const request of requests) { answer = await request(); if (!answer.ok) break; }
    busy = false;
    // A later pick is still on its way, and shows until it is answered.
    if (held !== next) return;
    if (answer && !answer.ok) { held = undefined; reason = answer.reason; } else held = { ...next, answered: true };
  }
  function pick(choice: PickedModel) {
    // A provider whose model is still to be picked isn't saved yet.
    if (!choice.value) { held = { choice, ticked: false }; reason = undefined; return; }
    void save({ choice, ticked: false }, [() => changeModel(config, target, asChoice(choice))]);
  }
  // A provider picked before its models were known, or before the person signed in, starts once they are (Kiln Follow Your Run UI AC-MODELS-03).
  $effect(() => {
    if (!held || held.choice.value !== "" || off) return;
    const start = startingPick(agents, held.choice.agentId, startOf(held.choice.agentId));
    if (start) untrack(() => pick(start));
  });
  function tick() {
    const choice = shown;
    void save({ choice, ticked: !ticked }, ticked
      // The choice stays this PRD's own before the saved one is forgotten, so the row never runs on another between the two.
      ? [() => changeModel(config, target, asChoice(choice)), () => forgetSkillChoice(config, rememberSkill!)]
      : [() => changeModel(config, target, asChoice(choice), true)]);
  }
  async function giveUp() {
    reason = undefined; busy = true;
    const answer = await changeModel(config, target, "default");
    busy = false; held = undefined;
    if (answer.ok) onclose(); else reason = answer.reason;
  }
</script>

<ModelEditor title={`Model for ${name}`} {agents} agentId={shown.agentId} value={shown.value} name={shown === current ? own?.modelName ?? own?.model : shown.value} effort={shown.effort} {usage} {startOf} disabled={off} {reason} onpick={pick}>
  {#if rememberSkill}<label class="tick"><input type="checkbox" checked={ticked} disabled={off || busy || !savable} onchange={(event) => { event.currentTarget.checked = ticked; tick(); }} /><span>Use this for <span class="mono">{rememberSkill}</span> on every PRD</span></label>{/if}
  <span class="buttons">
    <button type="button" class="button small solid" onclick={onclose}>Done</button>
    {#if model.useDefault}<button type="button" class="link" disabled={off || busy} onclick={giveUp}>Use the model from the Models tab</button>{/if}
  </span>
</ModelEditor>

<style>
  .tick { flex-basis: 100%; display: inline-flex; align-items: center; gap: 8px; min-height: 36px; font-size: 13px; color: var(--muted); cursor: pointer; }
  .tick input { margin: 0; accent-color: var(--red); }
  .tick .mono { font-size: 12.5px; overflow-wrap: anywhere; }
  .buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; }
  .link { min-height: 32px; padding: 0; border: 0; background: none; color: var(--muted); font-size: 13px; text-align: left; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:hover { color: var(--text); }
  .link:disabled { opacity: 0.4; cursor: not-allowed; }
</style>
