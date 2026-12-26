<script lang="ts">
  // The models for every kind of work (Kiln Follow Your Run UI AC-MODELS-01 to 05): by kind of work
  // in three groups, each with a first choice and up to two fallbacks, or one for everything; then
  // when to use a fallback and the percentage each provider counts as near its limit at. The Models
  // tab, Model defaults and the Folder missing page draw this one table. A cell opens its editor
  // beneath its row, and each pick is saved as it is made, in order; a Cursor choice once its model
  // is picked. A row that is over keeps its place and can't be changed, also under One for
  // everything. The table follows its own width, not the window's.
  import { onDestroy } from "svelte";
  import { editorFamily, editorKey } from "../../../src/models/cursor-choice.js";
  import type { ModelsRowView, ModelsTableView } from "../../../src/engine/models-tab.js";
  import type { DefaultsSideView, ModelDefaultsView, RowStarts } from "../../../src/models/model-defaults-edit.js";
  import type { FallbackUse, ModelMode } from "../../../src/models/model-defaults.js";
  import { MODEL_GROUPS, POSITION_NAMES, ROW_HELP, ROW_NAMES, type DefaultsRow } from "../../../src/models/model-rows.js";
  import { PLAN_ENTRIES } from "../../../src/models/plan-entries.js";
  import type { SettingsChange } from "../../../src/models/settings-change.js";
  import { validThreshold } from "../../../src/models/thresholds.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { AgentId } from "../../../src/state/agent-ids.js";
  import { thresholdLine, type PickerUsage } from "../lib/accounts.js";
  import { effortWord, familyEditorAgents, preflightHelp, startingPick, type PickedModel } from "../lib/models.js";
  import { modelDefaultsSaves } from "../lib/model-defaults-saves.js";
  import { viewContext } from "../lib/view-context.js";
  import Icon from "./Icon.svelte";
  import ModelEditor from "./ModelEditor.svelte";
  import Segments from "./Segments.svelte";

  type Saved = { ok: true } | { ok: false; reason: string };
  let { table, agents, starts, snapshot, save, planned = false }: {
    table: ModelsTableView; agents: ModelDefaultsView["agents"]; starts: RowStarts; snapshot: Snapshot;
    /** Saves one change; called one at a time, in the order the changes were made. */
    save: (change: SettingsChange) => Promise<Saved>;
    /** One PRD's own table, which alone says anything about that PRD (AC-MODELS-06): saving a first choice also gives up the one made on the plan for that row, so pressing the one shown is saved too (AC-PLAN-02). */
    planned?: boolean;
  } = $props();
  const { router, connection } = viewContext();

  type At = 0 | 1 | 2;
  const PLACES: readonly At[] = [0, 1, 2];
  const FIELDS = ["first", "fallback", "fallback2"] as const;
  const MODES: { value: ModelMode; name: string }[] = [{ value: "recommended", name: "By kind of work" }, { value: "one_model", name: "One for everything" }];
  const USES: { value: FallbackUse; name: string }[] = [{ value: "never", name: "Never" }, { value: "threshold", name: "Near a usage limit" }, { value: "everything", name: "Always" }];

  let editing = $state<{ row: DefaultsRow; at: At } | undefined>(undefined);
  /** Picks being saved, and a provider whose model is still to be picked: shown in place of what was last read. */
  let picked = $state<Record<string, PickedModel>>({});
  let setting = $state<{ mode?: ModelMode; use?: FallbackUse }>({});
  let refused = $state<{ key: string; reason: string } | undefined>(undefined);
  let typed = $state<Partial<Record<AgentId, string>>>({});
  let invalid = $state<Partial<Record<AgentId, true>>>({});
  const waiting = new Set<Promise<boolean>>();
  let mounted = true;

  const options = $derived(familyEditorAgents(agents));
  const usage = $derived<PickerUsage>({
    entries: snapshot.accounts.entries,
    models: Object.fromEntries(snapshot.agents.map(agent => [agent.agentId, agent.models ?? []])),
    modelOf: (agentId, value) => agents.find(agent => agent.agentId === agentId)?.families.find(family => family.family === value)?.model,
  });
  const keyOf = (row: DefaultsRow, at: At) => `${row}.${at}`;
  const agentName = (agentId: string) => agents.find(agent => agent.agentId === agentId)?.agent ?? snapshot.agents.find(agent => agent.agentId === agentId)?.agent ?? agentId;
  const held = (row: ModelsRowView, at: At): DefaultsSideView | undefined => at === 0 ? row.first : row.fallbacks[at - 1];

  interface Shown extends PickedModel { agent: string; text: string; problem?: string | undefined }
  const asPicked = (side: DefaultsSideView): Shown => ({ agentId: side.agentId, value: side.family, ...(side.effort ? { effort: side.effort } : {}), agent: side.agent, text: side.modelName ?? side.familyName, problem: side.problem });
  function shownPick(pick: PickedModel): Shown {
    return { ...pick, agent: agentName(pick.agentId), text: pick.value === "" ? "Pick a model" : options.find(agent => agent.agentId === pick.agentId)?.options.find(one => one.value === pick.value)?.name ?? pick.value };
  }
  function shownIn(row: DefaultsRow, at: At): Shown | undefined {
    const pick = picked[keyOf(row, at)];
    const side = held(table.rows[row], at);
    return pick ? shownPick(pick) : side && asPicked(side);
  }
  const one = $derived<Shown>(picked.one ? shownPick(picked.one) : asPicked(table.oneModel));
  const mode = $derived(setting.mode ?? (picked.one ? "one_model" : table.mode));
  const use = $derived(setting.use ?? table.use);
  const groups = $derived(MODEL_GROUPS.map(group => ({ ...group, rows: group.rows.filter(row => mode === "recommended" || !table.rows[row].canChange) })).filter(group => group.rows.length));
  const takenBeside = (row: DefaultsRow, at: At): Record<string, string> => Object.fromEntries(PLACES.flatMap(other => { const choice = other === at ? undefined : shownIn(row, other); return choice ? [[choice.agentId, POSITION_NAMES[other]]] : []; }));
  /**
   * The places a row draws: Fallback 2 once Fallback 1 has a model, and an empty place also on a row
   * that is over, where it can't be pressed (AC-SAME-01). Work that ran on the one model had none.
   */
  function places(row: DefaultsRow): At[] {
    const view = table.rows[row];
    const onOne = mode === "one_model" && !view.fallbacks.length && same(asPicked(view.first), asPicked(table.oneModel));
    return PLACES.filter(at => at === 0 || !!shownIn(row, at) || !onOne && (at === 1 || !!shownIn(row, 1)?.value));
  }
  const help = (row: DefaultsRow) => table.rows[row].reason ?? (planned && row === "preflight" ? preflightHelp(snapshot) : ROW_HELP[row]);

  /** A pick on its way: once answered, whether its place holds a choice, this one or one picked just before it. */
  interface Sending { saved?: boolean }
  const sending = new Map<string, Sending>();
  /** Saves behind any change still on its way, so two picks in a row are never written out of order. `after`: the pick this change undoes, with nothing to undo when it was refused. */
  async function send(key: string, change: SettingsChange, sent?: Sending, after?: Sending, before?: Sending): Promise<boolean> {
    refused = undefined;
    const run = modelDefaultsSaves.queue(async () => {
      if (after?.saved === false) return { ok: true as const };
      const answer = await save(change);
      if (sent) sent.saved = answer.ok || before?.saved === true;
      return answer;
    }).then(answer => {
      if (!answer.ok && mounted) refused = { key, reason: answer.reason };
      return answer.ok;
    });
    waiting.add(run);
    void run.finally(() => waiting.delete(run));
    return run;
  }

  async function pick(row: DefaultsRow, at: At, choice: PickedModel) {
    const key = keyOf(row, at);
    refused = undefined;
    picked[key] = choice;
    if (!choice.value) return;
    const sent: Sending = {}; const before = sending.get(key);
    sending.set(key, sent);
    await send(key, { rows: { [row]: { [FIELDS[at]]: editorFamily(choice.agentId, choice.value, choice.effort) } } }, sent, undefined, before);
    if (sending.get(key) === sent) sending.delete(key);
    if (picked[key] === choice || same(picked[key], choice)) delete picked[key];
  }
  const same = (a: PickedModel | undefined, b: PickedModel) => a?.agentId === b.agentId && a.value === b.value && a.effort === b.effort;
  const startOf = (row: DefaultsRow) => (agentId: string) => { const start = starts[row][agentId as AgentId]; return start && { value: start.family, effort: start.effort }; };

  function open(row: DefaultsRow, at: At) {
    if (editing?.row === row && editing.at === at) { close(); return; }
    close();
    if (!shownIn(row, at)) {
      const used = PLACES.flatMap(place => shownIn(row, place)?.agentId ?? []);
      const free = options.find(agent => !used.includes(agent.agentId));
      if (!free) { refused = { key: row, reason: "Install another CLI to add a fallback." }; return; }
      void pick(row, at, startingPick(options, free.agentId, startOf(row)(free.agentId)) ?? { agentId: free.agentId, value: "" });
    }
    editing = { row, at };
  }
  /** Closes the editor; a provider picked without its model was never saved, so its choice shows as it was. */
  function close() {
    if (editing) { const key = keyOf(editing.row, editing.at); if (picked[key]?.value === "") delete picked[key]; }
    editing = undefined; refused = undefined;
  }
  function remove(row: DefaultsRow, at: At) {
    // A fallback picked a moment ago may still be on its way: its removal goes behind it (AC-MODELS-02).
    const saved = !!held(table.rows[row], at); const sent = sending.get(keyOf(row, at));
    delete picked[keyOf(row, at)];
    editing = undefined;
    if (saved || sent) void send(row, { rows: { [row]: { removeFallback: at as 1 | 2 } } }, undefined, saved ? undefined : sent);
  }

  async function setMode(next: ModelMode) {
    close();
    if (next === "recommended") { delete picked.one; if (table.mode === "recommended") return; }
    // A one model on a provider whose model isn't picked yet is saved with the mode, once it is.
    else if (!editorKey(editorFamily(table.oneModel.agentId, table.oneModel.family, table.oneModel.effort))) { picked.one = { agentId: table.oneModel.agentId, value: "" }; return; }
    setting = { ...setting, mode: next };
    await send("mode", { mode: next });
    delete setting.mode;
  }
  async function pickOne(choice: PickedModel) {
    refused = undefined;
    picked.one = choice;
    if (!choice.value) return;
    await send("one", { ...(table.mode === "one_model" ? {} : { mode: "one_model" as const }), oneModel: editorFamily(choice.agentId, choice.value, choice.effort) });
    if (same(picked.one, choice)) delete picked.one;
  }
  async function setUse(next: FallbackUse) {
    setting = { ...setting, use: next };
    await send("use", { fallback: { use: next } });
    delete setting.use;
  }
  // A provider picked before its models were known, or before the person signed in, starts once they are, as a new pick does (AC-MODELS-03; Kiln Antigravity CLI AC-READY-01).
  $effect(() => {
    for (const [key, choice] of Object.entries(picked)) {
      if (choice.value !== "") continue;
      const [row, at] = key === "one" ? ["audits" as DefaultsRow, undefined] : [key.split(".")[0] as DefaultsRow, Number(key.split(".")[1]) as At];
      const next = startingPick(options, choice.agentId, startOf(row)(choice.agentId));
      if (!next) continue;
      if (at === undefined) void pickOne(next); else void pick(row, at, next);
    }
  });

  // A percentage is saved when its field is left or Enter is pressed; one that isn't valid says so and isn't saved (Kiln Accounts and Usage AC-THRESH-05).
  const valid = (text: string) => /^\s*\d+\s*$/.test(text) && validThreshold(Number(text));
  /** Percentages on their way: a field sent with Enter and then left is not sent twice. */
  const leaving: Partial<Record<AgentId, string>> = {};
  const percentOf = (agentId: AgentId) => table.marks.find(mark => mark.agentId === agentId)?.percent;
  function leave(agentId: AgentId): void {
    const text = typed[agentId];
    if (text === undefined) return;
    if (!valid(text)) { invalid[agentId] = true; return; }
    if (leaving[agentId] === text) return;
    if (Number(text) === percentOf(agentId)) { drop(agentId); return; }
    leaving[agentId] = text;
    void send(`mark.${agentId}`, { fallback: { thresholds: { [agentId]: Number(text) } } }).then(() => { if (leaving[agentId] === text) delete leaving[agentId]; if (typed[agentId] === text) drop(agentId); });
  }
  function drop(agentId: AgentId): void { delete typed[agentId]; delete invalid[agentId]; }
  // The browser also takes the field's focus as the page closes, when a lost connection disables it, and when an exit removes it. Nobody has left the field then, so nothing is saved.
  let closing = false;
  const ended = () => closing || connection?.ended === true || connection?.connected === false;
  /** Saves a percentage being typed before a link Kiln routes leaves the page, and stays when a save is refused (Kiln Accounts and Usage AC-VIEW-03). */
  async function settle(): Promise<boolean> {
    for (const agentId of Object.keys(typed) as AgentId[]) if (valid(typed[agentId]!)) leave(agentId); else drop(agentId);
    return (await Promise.all([...waiting])).every(Boolean);
  }
  // svelte-ignore state_referenced_locally
  if (router) router.beforeLeaving = settle;
  onDestroy(() => {
    if (router?.beforeLeaving === settle) router.beforeLeaving = undefined;
    // Leaving by the browser's Back or Forward can't be held: a valid percentage is sent without waiting, and the queue outlives the page.
    if (!ended()) for (const agentId of Object.keys(typed) as AgentId[]) if (valid(typed[agentId]!)) leave(agentId);
    mounted = false;
  });
  const dimmed = (at: At) => mode === "recommended" && (use === "never" && at > 0 || use === "everything" && at === 0);
</script>

<svelte:window onpagehide={() => { closing = true; }} onpageshow={() => { closing = false; }} />

{#snippet message(key: string)}{#if refused?.key === key}<p class="problem" role="alert">{refused.reason}</p>{/if}{/snippet}

<div class="models">
  <div class="uses"><Segments label="How models are picked" options={MODES} value={mode} disabled={!table.canChange} onpick={setMode} /></div>
  {@render message("mode")}
  {#if mode === "one_model"}
    <div class="one" data-one-model>
      <ModelEditor title="One model for everything" agents={options} agentId={one.agentId} value={one.value} name={one.text} effort={one.effort} {usage} startOf={startOf("audits")} disabled={!table.canChange} reason={refused?.key === "one" ? refused.reason : one.problem} onpick={pickOne} />
      <p class="note">{#if !groups.length}Every stage, phase and check runs on it.{:else if table.canChange}Everything still to run uses it.{/if}{" "}{!planned ? "At a usage limit each PRD does what its Settings tab says." : snapshot.settings.resumeAfterUsageLimit ? "At a usage limit Kiln waits for the reset, then carries on." : "At a usage limit Kiln stops and shows you how to finish by hand."}</p>
    </div>
  {/if}
  {#if groups.length}
    <div class="row head" aria-hidden="true"><span></span>{#each PLACES as at (at)}<span class="column">{POSITION_NAMES[at]}{#if at === 0 && mode === "recommended" && use === "everything"}{" "}<span class="tag">Skipped for now</span>{/if}</span>{/each}</div>
    {#each groups as group (group.name)}
      <section class="group" aria-label={group.name} data-group={group.name}>
        <h3>{group.name}{#if group.help}<span class="group-help">{group.help}</span>{/if}</h3>
        {#each group.rows as row (row)}
          {@const view = table.rows[row]}
          <div class="wrap" data-row={row}>
            <div class="row">
              <span class="name">{ROW_NAMES[row]}<span class="help" data-row-state={view.canChange ? undefined : view.reason}>{help(row)}</span></span>
              {#each places(row) as at (at)}
                {@const choice = shownIn(row, at)}
                {@const on = editing?.row === row && editing.at === at}
                <button type="button" class="cell" class:on class:add={!choice} class:dim={dimmed(at)} aria-label={`${view.canChange ? "Change " : ""}${ROW_NAMES[row]}, ${POSITION_NAMES[at].toLowerCase()}${choice ? `: ${[choice.agent, choice.text, choice.effort && effortWord(choice.effort)].filter(Boolean).join(" ")}` : view.canChange ? ": add a fallback" : ": none"}`} aria-expanded={view.canChange ? on : undefined} data-at={at} disabled={!view.canChange} onclick={() => open(row, at)}>
                  <small class="place">{POSITION_NAMES[at]}</small>
                  <span class="choice">{#if choice}<small>{choice.agent}</small><span class="model"><span>{choice.text}</span>{#if choice.effort}{"\u00a0"}<span class="effort">{effortWord(choice.effort)}</span>{/if}</span>{:else}<span class="model">Add a fallback</span>{/if}
                    {#if view.canChange}<span class="caret" class:up={on}><Icon name="chevron" size={11} strokeWidth={2} /></span>{/if}</span>
                </button>
              {/each}
            </div>
            {#each PLACES as at (at)}{@const problem = editing?.row === row && editing.at === at ? undefined : view.canChange ? shownIn(row, at)?.problem : undefined}{#if problem}<p class="problem" data-problem={at}>{problem}</p>{/if}{/each}
            {@render message(row)}
            {#if editing?.row === row}
              {@const at = editing.at}
              {@const choice = shownIn(row, at)}
              {#if choice}
                <ModelEditor title={`${ROW_NAMES[row]}, ${POSITION_NAMES[at].toLowerCase()}`} agents={options} agentId={choice.agentId} value={choice.value} name={choice.text} effort={choice.effort} usage={{ ...usage, taken: takenBeside(row, at) }} startOf={startOf(row)} again={planned && at === 0 && row in PLAN_ENTRIES} reason={refused?.key === keyOf(row, at) ? refused.reason : choice.problem} onpick={(next) => pick(row, at, next)}>
                  <button type="button" class="button small solid" onclick={close}>Done</button>
                  {#if at > 0}<button type="button" class="link" onclick={() => remove(row, at)}>Remove this fallback</button>{/if}
                </ModelEditor>
              {:else}{@render message(keyOf(row, at))}{/if}
            {/if}
          </div>
        {/each}
      </section>
    {/each}
  {/if}
  {#if mode === "recommended"}
    <div class="uses"><span>Use a fallback</span><Segments label="Use a fallback" options={USES} value={use} disabled={!table.canChange} onpick={setUse} /></div>
    {@render message("use")}
    {#if use === "threshold"}
      <div class="marks" data-marks>
        {#each table.marks as mark (mark.agentId)}
          {@const text = typed[mark.agentId] ?? String(mark.percent)}
          <div class="mark" data-mark={mark.agentId}>
            <label>{agentName(mark.agentId)} at<input type="number" min="1" max="100" step="1" inputmode="numeric" value={text} disabled={!table.canChange} oninput={(event) => { typed[mark.agentId] = event.currentTarget.value; delete invalid[mark.agentId]; }} onblur={() => { if (!ended()) leave(mark.agentId); }} onkeydown={(event) => { if (event.key === "Enter") { event.preventDefault(); leave(mark.agentId); } }} />%</label>
            {#if invalid[mark.agentId]}<span class="problem" data-invalid>A whole-number percent from 1 to 100.</span>{:else}<span class="help">{thresholdLine(snapshot.accounts.entries.find(entry => entry.agentId === mark.agentId), valid(text) ? Number(text) : mark.percent)}</span>{/if}
          </div>
          {@render message(`mark.${mark.agentId}`)}
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .models { container: models / inline-size; display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .uses { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; font-size: 14.5px; font-weight: 500; color: var(--text); }
  .one { display: flex; flex-direction: column; gap: 10px; }
  .note { margin: 0; font-size: 13.5px; line-height: 1.5; color: #a39c8e; }
  .problem { margin: 0; font-size: 12.5px; line-height: 1.5; color: var(--amber); overflow-wrap: anywhere; }
  .row { display: grid; grid-template-columns: minmax(0, 176px) repeat(3, minmax(0, 1fr)); gap: 8px; align-items: stretch; }
  .head { padding: 0 13px; margin-bottom: -8px; font-size: 12.5px; color: var(--dim); }
  .group { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px 12px; border: 1px solid rgba(237, 232, 221, 0.14); border-radius: 14px; }
  h3 { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; font-size: 15px; font-weight: 600; color: var(--text); }
  .group-help { font-size: 13px; font-weight: 400; color: #a39c8e; }
  .wrap { display: flex; flex-direction: column; gap: 8px; }
  .name { display: flex; flex-direction: column; justify-content: center; min-width: 0; font-size: 14px; font-weight: 500; line-height: 1.35; color: var(--text); }
  .help { font-size: 12.5px; font-weight: 400; line-height: 1.4; color: var(--dim); }
  .cell { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; min-width: 0; min-height: 40px; box-sizing: border-box; padding: 3px 9px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--bg); color: var(--text); font-size: 13.5px; text-align: left; cursor: pointer; }
  .cell:hover:not(:disabled) { border-color: rgba(237, 232, 221, 0.6); }
  .cell.on { border-color: var(--text); box-shadow: inset 0 0 0 1px var(--text); }
  .cell.add { border-style: dashed; background: none; color: var(--dim); }
  .cell.dim, .cell:disabled { opacity: 0.5; }
  .cell:disabled { cursor: default; }
  .cell small { font-size: 11.5px; color: #a39c8e; }
  .choice { position: relative; display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; line-height: 1.35; }
  /* The effort stays beside its model at every width: a name too long for the line wraps, and takes the effort along with its last word. */
  .model { min-width: 0; overflow-wrap: anywhere; }
  .effort { margin-left: 2px; white-space: nowrap; font-size: 12.5px; color: #a39c8e; }
  .place { display: none; }
  /* On the provider's line, so the model and its effort have the choice's full width. */
  .caret { position: absolute; top: 2px; right: 0; display: flex; color: var(--dim); transform: rotate(90deg); }
  .add .caret { top: 3.5px; }
  .caret.up { transform: rotate(-90deg); }
  .link { min-height: 32px; padding: 0; border: 0; background: none; color: var(--muted); font-size: 13px; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:hover { color: var(--text); }
  .marks { display: flex; flex-wrap: wrap; gap: 10px 28px; }
  .mark { display: flex; flex-direction: column; gap: 2px; }
  .mark label { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; color: var(--muted); }
  .mark input { width: 62px; height: 36px; box-sizing: border-box; padding: 0 8px; border: 1px solid var(--line-stronger); border-radius: 10px; background: var(--bg); color: var(--text); font-size: 14px; }
  .mark input:disabled { opacity: 0.5; }
  @container models (max-width: 791px) {
    /* The name of the work moves above its choices before any name has to wrap. */
    .row { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .row > .name { grid-column: 1 / -1; flex-direction: row; flex-wrap: wrap; justify-content: flex-start; align-items: baseline; gap: 0 10px; }
    .head > span:first-child { display: none; }
    .wrap + .wrap { padding-top: 6px; }
  }
  @container models (max-width: 611px) {
    /* Narrower still, each choice takes a line of its own and names its place. */
    .head { display: none; }
    .row { grid-template-columns: minmax(0, 1fr); gap: 6px; }
    .cell { min-height: 44px; }
    .cell .place { display: block; flex: 0 0 72px; font-size: 12.5px; }
  }
</style>
