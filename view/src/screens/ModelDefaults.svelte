<script lang="ts">
  // Model defaults (Kiln Accounts and Usage AC-VIEW-01 to AC-VIEW-08, AC-DEFAULTS-01 to 05,
  // AC-THRESH-01, AC-THRESH-05, AC-NAME-01; mockups 5 to 9, 10 H to J, 11 and 12). A panel under
  // the title switches between the settings for every PRD on this computer and this PRD's, says
  // which are in view and whether this PRD follows the defaults, and says where the last change
  // was saved. The page opens on the settings this PRD runs on. Every change is saved as it is
  // made, to what is in view, one save at a time in the order they are made: there is no draft,
  // Save bar or leave-page prompt. The Accounts card sits above the table, marked against the
  // thresholds in view, and its Refresh is the page's only one. A settings file that can't be read
  // gives way to a notice with its reason and the one write its view allows.
  import { onDestroy } from "svelte";
  import { editorFamily, editorKey } from "../../../src/models/cursor-choice.js";
  import type { DefaultsSideView, ModelDefaultsView } from "../../../src/models/model-defaults-edit.js";
  import type { DefaultsRow, FallbackUse, FamilyChoice, ModelMode } from "../../../src/models/model-defaults.js";
  import { carried, type RowChange, type SaveTarget, type SettingsChange } from "../../../src/models/settings-change.js";
  import { THRESHOLD_AGENTS, validThreshold } from "../../../src/models/thresholds.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { AgentId } from "../../../src/state/agent-ids.js";
  import AccountsCard from "../components/AccountsCard.svelte";
  import Icon from "../components/Icon.svelte";
  import ModelEditor from "../components/ModelEditor.svelte";
  import { modelDefaults, saveModelDefaults, useModelDefaults, type ModelDefaultsAnswer } from "../lib/api.js";
  import { thresholdLine, type PickerUsage } from "../lib/accounts.js";
  import { modelDefaultsSaves } from "../lib/model-defaults-saves.js";
  import { cursorCatalogKey, effortWord, familyEditorAgents, type EditorAgent } from "../lib/models.js";
  import { tabPath } from "../lib/router.svelte.js";
  import { viewContext } from "../lib/view-context.js";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const { config, router, connection } = viewContext();

  type Side = "first" | "fallback" | "fallback2";
  type Picked = { agentId: string; value: string; effort?: string };
  const SIDES: Side[] = ["first", "fallback", "fallback2"];
  const POSITION: Record<Side, string> = { first: "First choice", fallback: "Fallback 1", fallback2: "Fallback 2" };
  type RowInfo = { row: DefaultsRow; name: string; help: string };
  const GROUPS: { name: string; help: string; rows: RowInfo[] }[] = [
    { name: "Phases", help: "Each phase document recommends one of these tiers.", rows: [
      { row: "demanding", name: "Demanding", help: "Hard to get right, and costly if wrong." },
      { row: "standard", name: "Standard", help: "Most phases, and any phase with no tier." },
      { row: "mechanical", name: "Mechanical", help: "Repeats something already built, with nothing left to decide." },
    ] },
    { name: "Other work", help: "", rows: [
      { row: "audits", name: "Audits", help: "The delivery audit and the test audit." },
      { row: "preflight", name: "Preflight", help: "The check before the first phase." },
      { row: "pull_request", name: "Pull request", help: "The pull request session at the end, and the merge and push sessions after it." },
      { row: "requirements", name: "Requirements stages", help: "Requirements sessions, including stakeholder reviews." },
      { row: "refining_design", name: "Refining the design", help: "From the stage expected to make the design ready until it is ready." },
    ] },
  ];
  const ROW_NAMES = Object.fromEntries(GROUPS.flatMap(group => group.rows.map(one => [one.row, one.name]))) as Record<DefaultsRow, string>;
  const USES: { use: FallbackUse; name: string }[] = [{ use: "never", name: "Never" }, { use: "threshold", name: "When an account reaches its threshold" }, { use: "everything", name: "Always use configured fallbacks" }];
  const VIEWS: { name: SaveTarget; label: string }[] = [{ name: "every_prd", label: "Every PRD on this computer" }, { name: "this_prd", label: "This PRD only" }];

  // AC-VIEW-06: the page opens on the settings the PRD runs on; after that the switch decides.
  // svelte-ignore state_referenced_locally
  let viewName = $state<SaveTarget>(snapshot.settings.models.source === "prd" ? "this_prd" : "every_prd");
  let view = $state<ModelDefaultsView | undefined>(undefined);
  let unreadable = $state<{ reason: string; source?: "defaults" | "prd" | undefined; canRestore: boolean } | undefined>(undefined);
  let readProblem = $state<string | undefined>(undefined);
  /** Where the last change was saved, or why it was refused; until the next change or a switch of view (AC-VIEW-08). */
  let status = $state<{ text: string; saved: boolean } | undefined>(undefined);
  let notice = $state<string | undefined>(undefined);
  /** Saves in flight other than a threshold's: the page's controls are disabled while there are any. */
  let saving = $state(0);
  /** What a control shows while its save is in flight; gone with the answer, so a refused control shows the settings as last read. */
  let pending = $state<{ mode?: ModelMode; use?: FallbackUse; oneModel?: Picked }>({});
  /** The one cell editor open, with the choice it holds and a refusal shown inside it. */
  let editing = $state<{ row: DefaultsRow; side: Side; agentId: string; value: string; effort?: string | undefined; reason?: string | undefined } | undefined>(undefined);
  /** A row's reason shown outside any editor, as when no other agent can be added. */
  let rowReason = $state<{ row: DefaultsRow; text: string } | undefined>(undefined);
  /** Cursor picked as the one model with no named model, or Antigravity CLI while it offers none (not signed in): held on the page, saving nothing, until one is named. */
  let held = $state<Picked | undefined>(undefined);
  let confirming = $state(false);
  // A threshold typed since it was last saved: kept through every redraw until it is saved or dropped.
  let typed = $state<Partial<Record<AgentId, string>>>({});
  let invalid = $state<Partial<Record<AgentId, true>>>({});
  const unsent: Partial<Record<AgentId, boolean>> = {};
  const thresholdSaves = new Set<Promise<boolean>>();
  let mounted = true;

  const locked = $derived(!connected || saving > 0);
  const prd = $derived(view?.prd ?? snapshot.feature.name);
  const own = $derived(view ? !view.follows : viewName === "this_prd" ? unreadable?.source === "prd" : snapshot.settings.models.source === "prd");

  function read(answer: ModelDefaultsAnswer, asked: SaveTarget) {
    if (!mounted || asked !== viewName) return;
    if (answer.ok) { view = answer.view; unreadable = undefined; readProblem = undefined; return; }
    if (answer.unreadable) { view = undefined; unreadable = { reason: answer.reason, source: answer.source, canRestore: answer.canRestore }; readProblem = undefined; return; }
    readProblem = answer.reason;
  }
  async function reread() { const asked = viewName; read(await modelDefaults(config, asked), asked); }
  // On opening, on a switch of view, and whenever either settings file is written (from this page, a terminal or another Kiln) or Cursor's catalog changes.
  const changed = $derived(snapshot.settings.models.revision);
  const catalog = $derived(cursorCatalogKey(snapshot.agents));
  $effect(() => {
    void changed; void catalog;
    const asked = viewName;
    let current = true;
    void modelDefaults(config, asked).then(answer => { if (current) read(answer, asked); });
    return () => { current = false; };
  });

  /** The status line's words for a save's answer (AC-VIEW-07, AC-VIEW-08). */
  function savedWords(answer: Extract<ModelDefaultsAnswer, { ok: true }>): string {
    const name = answer.view.prd ?? prd;
    if (answer.saved?.followsAgain) return `Saved. This PRD (${name}) follows your defaults again`;
    if (answer.saved?.target === "this_prd" && answer.view.follows) return `Saved. This PRD (${name}) still follows your defaults`;
    return answer.saved?.target === "this_prd" ? `Saved for this PRD only (${name})` : "Saved for every PRD on this computer";
  }

  /**
   * Queues one save behind any in flight and handles its answer: the page redraws from it and the
   * status line says where it went, or why it was refused. A threshold's save disables nothing.
   */
  async function queued(request: () => Promise<ModelDefaultsAnswer>, target: SaveTarget, threshold = false): Promise<ModelDefaultsAnswer> {
    status = undefined; notice = undefined;
    if (!threshold) saving++;
    const answer = await modelDefaultsSaves.queue(request);
    if (!threshold) saving--;
    if (!mounted) return answer;
    if (answer.ok) {
      if (answer.view.view === viewName) { view = answer.view; unreadable = undefined; }
      status = { text: savedWords(answer), saved: true };
      notice = answer.notice;
    } else if (answer.unreadable && target === viewName) {
      view = undefined; unreadable = { reason: answer.reason, source: answer.source, canRestore: answer.canRestore };
    } else status = { text: answer.reason, saved: false };
    return answer;
  }
  const save = (changes: SettingsChange, threshold = false) => { const target = viewName; return queued(() => saveModelDefaults(config, target, changes), target, threshold); };

  // What the page shows: the settings as last read, with a control's pick while its save is in flight.
  const choiceOf = (side: DefaultsSideView): FamilyChoice => editorFamily(side.agentId, side.family, side.effort);
  const percents = $derived(view ? Object.fromEntries(THRESHOLD_AGENTS.map(agentId => [agentId, view!.fallback.thresholds[agentId].percent])) as Record<AgentId, number> : undefined);
  const shownMode = $derived(held ? "one_model" : pending.mode ?? view?.mode);
  const shownUse = $derived(pending.use ?? view?.fallback.use);
  const shownOne = $derived<Picked | undefined>(held ?? pending.oneModel ?? (view ? { agentId: view.oneModel.agentId, value: view.oneModel.family, ...(view.oneModel.effort ? { effort: view.oneModel.effort } : {}) } : undefined));
  // The page shows the fallback used for everything: the columns say which side each row will launch on (Kiln Model Modes AC-WHEN-03).
  const forEverything = $derived(shownMode === "recommended" && shownUse === "everything");
  // The marks in view: each agent's threshold only while the page shows the threshold setting, a held pick or a save in flight included (AC-VIEW-05, AC-NEXT-01, AC-DEFAULTS-05).
  const marks = $derived(percents && shownMode === "recommended" && shownUse === "threshold" ? percents : undefined);
  const familyAgents = $derived<EditorAgent[]>(familyEditorAgents(view?.agents ?? []));
  const installed = $derived(THRESHOLD_AGENTS.filter(agentId => view?.agents.some(agent => agent.agentId === agentId && agent.installed)));
  const entryOf = (agentId: string) => snapshot.accounts.entries.find(entry => entry.agentId === agentId);
  const agentName = (agentId: string) => view?.agents.find(agent => agent.agentId === agentId)?.agent ?? familyAgents.find(agent => agent.agentId === agentId)?.agent ?? agentId;
  // A family's newest model ID, which the counted-limits rule compares with a limit (technical design, "The Accounts card and the picker").
  const usage = (thresholds: PickerUsage["thresholds"], taken?: PickerUsage["taken"]): PickerUsage => ({
    entries: snapshot.accounts.entries,
    models: Object.fromEntries(snapshot.agents.map(agent => [agent.agentId, agent.models ?? []])),
    modelOf: (agentId, value) => view?.agents.find(agent => agent.agentId === agentId)?.families.find(family => family.family === value)?.model,
    thresholds, taken,
  });

  // ── Settling before the switch, a way back, the Kiln mark or Use my defaults here (AC-VIEW-03) ──
  const validText = (text: string) => /^\s*\d+\s*$/.test(text) && validThreshold(Number(text));
  /**
   * Drops a cell's editor and a held Cursor pick, as Cancel does, drops a threshold being typed
   * that isn't valid, and saves one that is; answers whether every threshold's save in flight was
   * taken, so a refused one keeps the page where it is.
   */
  async function settle(): Promise<boolean> {
    editing = undefined; held = undefined; rowReason = undefined;
    for (const agentId of Object.keys(typed) as AgentId[]) {
      if (!validText(typed[agentId]!)) dropThreshold(agentId);
      else if (unsent[agentId]) leaveThreshold(agentId);
    }
    return (await Promise.all([...thresholdSaves])).every(Boolean);
  }
  if (router) router.beforeLeaving = settle;
  // Leaving by the browser's Back or Forward can't be held: a valid threshold being typed is sent without waiting, and the queue outlives the screen. An exit removes the screen too, but nobody has left the field then.
  onDestroy(() => {
    if (router?.beforeLeaving === settle) router.beforeLeaving = undefined;
    for (const agentId of Object.keys(typed) as AgentId[]) {
      const text = typed[agentId]!;
      if (!unsent[agentId] || !validText(text) || connection?.ended) continue;
      unsent[agentId] = false;
      const target = viewName;
      void modelDefaultsSaves.queue(() => saveModelDefaults(config, target, { fallback: { thresholds: { [agentId]: Number(text) } } }));
    }
    mounted = false;
  });

  async function switchTo(name: SaveTarget) {
    if (name === viewName || !(await settle())) return;
    viewName = name; view = undefined; unreadable = undefined; readProblem = undefined; status = undefined; notice = undefined; confirming = false;
  }
  function goBack() { void router?.leave(tabPath(config.base, "models")); }
  async function useDefaults() {
    if (!(await settle())) return;
    await queued(() => useModelDefaults(config), "this_prd");
  }

  // ── Each change, saved as it is made (AC-VIEW-02) ──
  // Which thresholds the file holds, so a change never writes Antigravity CLI's unasked (technical design "Limits").
  const shownValues = () => ({ oneModel: choiceOf(view!.oneModel), fallback: { use: view!.fallback.use, thresholds: percents!, set: Object.fromEntries(THRESHOLD_AGENTS.map(agentId => [agentId, view!.fallback.thresholds[agentId].set])) } });
  async function setMode(mode: ModelMode) {
    if (!view) return;
    if (mode === "recommended") { held = undefined; if (view.mode === "recommended") return; }
    else if (view.mode !== "one_model") {
      const one = choiceOf(view.oneModel);
      // A Cursor one model with no named model is held on the page until one is named.
      if (one.agentId === "cursor" && !editorKey(one)) { held = { agentId: "cursor", value: "" }; return; }
    } else return;
    pending = { mode };
    await save(carried({ mode }, shownValues()));
    pending = {};
  }
  async function pickOne(choice: Picked) {
    if (!view) return;
    // Antigravity CLI with no models to offer is held too: its editor says how to sign in, and nothing is saved (Kiln Antigravity CLI AC-READY-01).
    if ((choice.agentId === "cursor" || choice.agentId === "antigravity") && !choice.value) { held = choice; return; }
    // Naming a model after a held Cursor pick, or over a Cursor one model with none named (a Cursor-only install), saves the mode and the one model together.
    const first = !!held || view.mode !== "one_model" || !editorKey(choiceOf(view.oneModel));
    held = undefined;
    const oneModel = editorFamily(choice.agentId, choice.value, choice.effort);
    pending = { oneModel: choice, ...(first ? { mode: "one_model" as const } : {}) };
    await save(first ? { mode: "one_model", oneModel } : { oneModel });
    pending = {};
  }
  /** A held Antigravity pick is saved once its editor can hold a model: the person has signed in and pressed Refresh (AC-READY-01, AC-CHOOSE-04). */
  function completeHeld(choice: Picked) {
    if (held?.agentId === "antigravity" && choice.agentId === "antigravity" && choice.value) void pickOne(choice);
  }
  async function setUse(use: FallbackUse) {
    if (!view || use === view.fallback.use) return;
    pending = { use };
    await save(carried({ fallback: { use } }, shownValues()));
    pending = {};
  }

  // A threshold is saved when its field is left or Enter is pressed, carrying only its own agent; one that isn't valid isn't saved (AC-THRESH-05).
  function typeThreshold(agentId: AgentId, text: string) { typed[agentId] = text; unsent[agentId] = true; delete invalid[agentId]; }
  function dropThreshold(agentId: AgentId): void { delete typed[agentId]; delete invalid[agentId]; unsent[agentId] = false; }
  function leaveThreshold(agentId: AgentId): void {
    const text = typed[agentId];
    if (text === undefined || !unsent[agentId]) return;
    if (!validText(text)) { invalid[agentId] = true; return; }
    unsent[agentId] = false;
    const run = save({ fallback: { thresholds: { [agentId]: Number(text) } } }, true).then(answer => {
      // Nothing typed since: the field shows the settings as last read, saved or not.
      if (!unsent[agentId]) delete typed[agentId];
      return answer.ok;
    });
    thresholdSaves.add(run);
    void run.finally(() => thresholdSaves.delete(run));
  }
  // The browser also takes the field's focus as the page closes, when a lost connection disables the field, and when an exit removes it. Nobody has left the field then, so nothing is saved (AC-VIEW-03).
  let closing = false;
  function thresholdBlurred(agentId: AgentId): void { if (connected && !closing && !connection?.ended) leaveThreshold(agentId); }
  // After a lost connection the field shows the saved threshold, never one that looks saved and isn't.
  $effect(() => { if (!connected) for (const agentId of THRESHOLD_AGENTS) if (unsent[agentId]) dropThreshold(agentId); });

  // ── The table's cells (AC-DEFAULTS-02, AC-DEFAULTS-03) ──
  function sideOf(row: DefaultsRow, side: Side): DefaultsSideView | undefined {
    const held_ = view!.rows[row];
    return side === "first" ? held_.first : held_.fallbacks[side === "fallback" ? 0 : 1];
  }
  /** The positions other agents hold in the row, as the picker names them: "First choice". */
  function takenIn(row: DefaultsRow, side: Side): Record<string, string> {
    return Object.fromEntries(SIDES.flatMap(other => { const choice = other === side ? undefined : sideOf(row, other); return choice ? [[choice.agentId, POSITION[other]]] : []; }));
  }
  function open(row: DefaultsRow, side: Side) {
    if (editing?.row === row && editing.side === side) { editing = undefined; return; }
    rowReason = undefined;
    const prior = sideOf(row, side);
    const used = SIDES.flatMap(one => sideOf(row, one)?.agentId ?? []);
    const agentId = prior?.agentId ?? familyAgents.find(agent => !used.includes(agent.agentId))?.agentId;
    if (!agentId) { editing = undefined; rowReason = { row, text: "Install another CLI to add a fallback." }; return; }
    editing = { row, side, agentId, value: prior ? prior.family : "", ...(prior?.effort ? { effort: prior.effort } : {}) };
  }
  /** Sends a cell's change. A refused cell keeps its editor open with the reason inside, except an Audits row saved whose record write failed. */
  async function sendCell(row: DefaultsRow, change: RowChange) {
    const opened_ = editing;
    const answer = await save({ rows: { [row]: change } });
    if (!mounted || editing !== opened_) return;
    if (answer.ok || answer.unreadable) { editing = undefined; return; }
    if (answer.status === 500 && row === "audits" && viewName === "this_prd") { editing = undefined; await reread(); return; }
    editing = { ...opened_!, reason: answer.reason };
  }
  function done() {
    if (!editing || !view) return;
    const { row, side, agentId } = editing;
    const picked = editorFamily(agentId, editing.value, editing.effort);
    if (!editorKey(picked)) { editing.reason = `Choose a named model for ${POSITION[side]}.`; return; }
    const previous = sideOf(row, side);
    const holder = SIDES.find(other => other !== side && sideOf(row, other)?.agentId === agentId);
    if (holder && !previous) { editing.reason = `${agentName(agentId)} is already ${POSITION[holder]} in this row. Choose another agent for ${POSITION[side]}.`; return; }
    // The agent picked holds another position: the two trade places, in one save.
    void sendCell(row, holder ? { [side]: picked, [holder]: choiceOf(previous!) } : { [side]: picked });
  }
  function remove() {
    if (!editing || editing.side === "first") return;
    void sendCell(editing.row, { removeFallback: editing.side === "fallback" ? 1 : 2 });
  }

  // ── Restore Kiln's defaults (AC-VIEW-04) and the write over a file that can't be read ──
  async function restore() {
    confirming = false; editing = undefined; held = undefined;
    await queued(() => saveModelDefaults(config, "every_prd", { restore: true }), "every_prd");
  }

  const scopeLine = $derived(viewName === "every_prd"
    ? `These are your defaults. This PRD (${prd}) ${own ? "has its own settings and keeps them" : "follows them"}.`
    : own ? `This PRD (${prd}) has its own settings. Every other PRD keeps your defaults.` : `This PRD (${prd}) follows your defaults. A change made here gives it its own settings, and every other PRD keeps your defaults.`);
  const cellText = (side: DefaultsSideView) => [side.familyName, side.effort ? effortWord(side.effort) : undefined].filter(Boolean).join(" · ");
</script>

<svelte:window onpagehide={() => { closing = true; }} onpageshow={() => { closing = false; }} />

<main class="screen">
  <div class="titles"><p class="eyebrow">Kiln settings</p><h1>Model defaults</h1></div>

  <section class="scope" class:marked={viewName === "this_prd"} aria-label="Settings shown" data-scope>
    <div class="scope-top">
      <span id="show-l" class="show-l">Show and save settings for</span>
      <div class="segs" role="radiogroup" aria-labelledby="show-l">
        {#each VIEWS as one (one.name)}
          <button type="button" class="seg" class:on={viewName === one.name} role="radio" aria-checked={viewName === one.name} data-view={one.name} disabled={locked} onclick={() => switchTo(one.name)}>{one.label}</button>
        {/each}
      </div>
      <span class="status" class:saved={status?.saved} class:refused={status && !status.saved} role="status" data-status>{#if status?.saved}<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3.2L13 4.5"></path></svg>{/if}{status?.text ?? "Changes are saved as you make them"}</span>
    </div>
    <div class="scope-line"><span data-scope-line>{scopeLine}</span>{#if viewName === "this_prd" && own && view}<button type="button" class="linkbtn" disabled={locked} onclick={useDefaults}>Use my defaults here</button>{/if}</div>
  </section>
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  {#if readProblem}<p class="message" role="alert">{readProblem}</p>{/if}

  {#if unreadable}
    <!-- The view decides which file and which write (technical design, "A file that can't be read"). -->
    <section class="card unreadable" aria-label={unreadable.source === "prd" ? "This PRD's own settings can't be read" : "Model defaults can't be read"} data-unreadable>
      <p class="message">{unreadable.reason}</p>
      {#if unreadable.canRestore && viewName === "every_prd" && unreadable.source === "defaults"}
        {@render restoreControl()}
      {:else if unreadable.canRestore && viewName === "this_prd" && unreadable.source === "prd"}
        <button type="button" class="button small" disabled={locked} onclick={useDefaults}>Use my defaults here</button>
      {:else if unreadable.canRestore && viewName === "this_prd"}
        <p class="help" data-switch-to-restore>To restore them, switch to Every PRD on this computer.</p>
      {/if}
    </section>
  {:else if view && percents}
    <AccountsCard {snapshot} {connected} {now} defaults={{ thresholds: marks, disabled: saving > 0, onrefreshed: reread }} />

    <section class="card" aria-labelledby="pick-h">
      <h2 id="pick-h">How Kiln picks a model</h2>
      <div class="modes" role="radiogroup" aria-labelledby="pick-h">
        <label class="pick"><input type="radio" name="mode" value="recommended" checked={shownMode === "recommended"} disabled={locked} onchange={() => setMode("recommended")} /><span>Model for each kind of work</span></label>
        <span class="help indent">Each phase document says how capable a model its build needs. Kiln fills in the model for that tier.</span>
        <label class="pick"><input type="radio" name="mode" value="one_model" checked={shownMode === "one_model"} disabled={locked} onchange={() => setMode("one_model")} /><span>One model for everything</span></label>
        <span class="help indent">Every requirements stage and phase, both audits, the preflight, and the pull request, merge and push sessions.</span>
      </div>

      {#if shownMode === "recommended"}
        <div class="table-scroll">
          <div class="table" role="table" aria-label="Models for each kind of work">
            <div class="head" role="row"><span role="columnheader">Work</span><span role="columnheader" data-column="first">First choice{#if forEverything}<span class="mark" data-skipped>Skipped for now</span>{/if}</span><span role="columnheader" data-column="fallback">Fallback 1{#if forEverything}<span class="mark used" data-in-use>Used for everything</span>{/if}</span><span role="columnheader">Fallback 2</span></div>
            {#each GROUPS as group (group.name)}
              <div class="group" data-group={group.name}><span>{group.name}</span>{#if group.help}<span class="help">{group.help}</span>{/if}</div>
              {#each group.rows as one (one.row)}
                <div class="row" role="row" data-row={one.row}>
                  <span class="tier" role="cell"><strong>{one.name}</strong><span class="help">{one.help}</span></span>
                  {#each SIDES as side (side)}
                    {@const choice = sideOf(one.row, side)}
                    {@const isOpen = editing?.row === one.row && editing.side === side}
                    <span class="side" role="cell" data-position={POSITION[side]} class:skipped={forEverything && side === "first"}>
                      {#if choice}<span class="side-name" aria-hidden="true">{POSITION[side]}</span>{/if}
                      {#if choice}
                        <button type="button" class="cellbtn" class:on={isOpen} aria-label={`Change ${one.name} ${POSITION[side]}`} aria-expanded={isOpen} disabled={locked} onclick={() => open(one.row, side)}><span class="ctext"><span class="cagent">{choice.agent}</span><span class="cmodel">{cellText(choice)}</span></span><svg class="caret" aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"></path></svg></button>
                        {#if choice.problem}<span class="message">{choice.problem}</span>{/if}
                      {:else if side === "fallback" || view.rows[one.row].fallbacks.length}
                        <button type="button" class="cellbtn add" class:on={isOpen} aria-expanded={isOpen} disabled={locked} onclick={() => open(one.row, side)}>+ Add {POSITION[side]}</button>
                      {/if}
                    </span>
                  {/each}
                </div>
                {#if rowReason?.row === one.row}<span class="message">{rowReason.text}</span>{/if}
                {#if editing?.row === one.row}
                  {@const cell = editing}
                  <div class="cell-editor" data-editor={`${one.row}:${cell.side}`}>
                    <ModelEditor agents={familyAgents} agentId={cell.agentId} value={cell.value} effort={cell.effort} label={`${one.name} · ${POSITION[cell.side]}`} title={`${one.name} · ${POSITION[cell.side]}`} usage={usage(marks, takenIn(one.row, cell.side))} disabled={locked} onchange={(choice) => { if (editing) editing = { ...editing, agentId: choice.agentId, value: choice.value, effort: choice.effort, reason: undefined }; }}>
                      {#snippet actions()}
                        <!-- Antigravity CLI signed out offers no models, so its choice can't be saved (AC-READY-01). -->
                        <button type="button" class="button small solid" disabled={locked || cell.agentId === "antigravity" && !!familyAgents.find(agent => agent.agentId === "antigravity")?.problem} onclick={done}>Done</button>
                        <button type="button" class="button small" disabled={saving > 0} onclick={() => (editing = undefined)}>Cancel</button>
                        {#if cell.side !== "first" && sideOf(one.row, cell.side)}<button type="button" class="linkbtn push" disabled={locked} onclick={remove}>Remove {POSITION[cell.side]}</button>{/if}
                        {#if cell.reason}<span class="message full" role="alert">{cell.reason}</span>{/if}
                      {/snippet}
                    </ModelEditor>
                  </div>
                {/if}
              {/each}
            {/each}
          </div>
        </div>

        <div class="fallback">
          <span class="group-name" id="fallback-l">Use the fallback</span>
          <div class="uses" role="radiogroup" aria-labelledby="fallback-l">
            {#each USES as one (one.use)}
              <label class="use"><input type="radio" name="fallback" value={one.use} checked={shownUse === one.use} disabled={locked} onchange={() => setUse(one.use)} /><span class="words">{one.name}</span></label>
              {#if one.use === "threshold" && shownUse === "threshold"}
                <div class="thresholds" data-thresholds>
                  {#each installed as agentId (agentId)}
                    {@const text = typed[agentId] ?? String(percents[agentId])}
                    <div class="threshold" data-threshold-agent={agentId}>
                      <label><span class="tname">{agentName(agentId)}</span><input type="number" min="1" max="100" step="1" inputmode="numeric" value={text} disabled={locked} oninput={(event) => typeThreshold(agentId, event.currentTarget.value)} onblur={() => thresholdBlurred(agentId)} onkeydown={(event) => { if (event.key === "Enter") { event.preventDefault(); leaveThreshold(agentId); } }} /><span class="unit">% of a limit</span></label>
                      {#if invalid[agentId]}<span class="tline invalid" data-invalid>A whole-number percent from 1 to 100.</span>{:else}<span class="tline">{thresholdLine(entryOf(agentId), validText(text) ? Number(text) : percents[agentId])}</span>{/if}
                    </div>
                  {/each}
                </div>
              {/if}
            {/each}
          </div>
          <p class="help">Kiln uses the newest version of each model family each time it launches a step of a run, and a step that has started keeps its version.</p>
        </div>
      {:else if shownOne}
        <div class="one-model" data-one-model>
          <ModelEditor agents={familyAgents} agentId={shownOne.agentId} value={shownOne.value} effort={shownOne.effort} label="One model for everything" framed={false} usage={usage(undefined)} disabled={locked} onchange={completeHeld} onpick={pickOne} />
          {#if shownOne.agentId === "cursor" && !shownOne.value}<p class="message" data-cursor-hold>Choose a named Cursor model to finish setup.</p>
          {:else if !held && !pending.oneModel && view.oneModel.problem}<p class="message">{view.oneModel.problem}</p>{/if}
          <p class="help">At a usage limit a run waits and picks up again.</p>
        </div>
      {/if}
    </section>
  {:else if !readProblem}
    <p class="help">Reading Model defaults…</p>
  {/if}

  <button type="button" class="button back foot-back" onclick={goBack}><Icon name="back" size={16} strokeWidth={2} />Back to {snapshot.feature.name}</button>
  {#if viewName === "every_prd" && view}
    <section class="restore" aria-label="Restore defaults">{@render restoreControl()}</section>
  {/if}
</main>

{#snippet restoreControl()}
  <button type="button" class="linkbtn" aria-expanded={confirming} disabled={locked} onclick={() => (confirming = !confirming)}>Restore Kiln's defaults</button>
  {#if confirming}
    <div class="confirm" data-restore-confirm>
      <span class="confirm-h">Restore Kiln's defaults?</span>
      <span class="confirm-body">Every row, how models are picked, the fallback setting and each agent's threshold go back to Kiln's choices, for every PRD that follows your defaults. A PRD with its own settings keeps them.</span>
      <div class="confirm-actions"><button type="button" class="button small solid" onclick={() => (confirming = false)}>Cancel</button><button type="button" class="button small" disabled={locked} onclick={restore}>Restore Kiln's defaults</button></div>
    </div>
  {/if}
{/snippet}

<style>
  .screen { max-width: 1240px; margin: 0 auto; padding: 20px clamp(16px, 4vw, 32px) 96px; box-sizing: border-box; display: flex; flex-direction: column; gap: 22px; }
  .titles { display: flex; flex-direction: column; gap: 6px; }
  h1 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: 40px; line-height: 1.05; color: var(--text); }
  h2 { margin: 0; font-size: 15px; font-weight: 600; color: var(--text); }
  .help { margin: 0; font-size: 13px; color: var(--dim); line-height: 1.55; }
  .help.indent { padding: 0 0 6px 27px; }
  .notice { margin: 0; font-size: 13.5px; color: var(--text); }
  .message { font-size: 12.5px; color: var(--amber); line-height: 1.5; margin: 0; overflow-wrap: anywhere; }
  .message.full { flex-basis: 100%; }
  /* The switch's panel stands out from the cards below, stays in view as the page scrolls, and is marked while This PRD only is in view (AC-VIEW-01). */
  .scope { position: sticky; top: 12px; z-index: 5; display: flex; flex-direction: column; gap: 12px; padding: 16px 20px; background: var(--panel); border: 1px solid rgba(237, 232, 221, 0.3); border-radius: 14px; }
  .scope.marked { border-color: var(--red); }
  .scope-top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
  .show-l { font-size: 15px; font-weight: 600; color: var(--text); }
  .segs { display: inline-flex; padding: 3px; border: 1px solid var(--line-strong); border-radius: 999px; }
  .seg { min-height: 34px; padding: 0 14px; border: 0; border-radius: 999px; background: transparent; color: var(--muted); font: inherit; font-size: 13.5px; cursor: pointer; }
  .seg.on { background: var(--text); color: var(--bg); font-weight: 600; }
  .seg:disabled { cursor: not-allowed; }
  .status { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; font-size: 13.5px; color: var(--dim); }
  .status.saved { color: var(--green); }
  .status.refused { color: var(--amber); }
  .scope-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: 14px; color: var(--muted); }
  .linkbtn { display: inline-flex; align-items: center; min-height: 32px; padding: 0; border: 0; background: transparent; color: var(--text); font: inherit; font-size: 13.5px; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .linkbtn:disabled { opacity: 0.4; cursor: not-allowed; }
  .linkbtn.push { margin-left: auto; }
  .card { border-radius: 14px; gap: 18px; }
  .modes { display: flex; flex-direction: column; gap: 2px; }
  .pick, .use { display: flex; align-items: flex-start; gap: 9px; font-size: 14.5px; color: var(--text); cursor: pointer; }
  input[type="radio"] { flex: none; width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--red); }
  .table-scroll { overflow-x: auto; }
  .table { display: flex; flex-direction: column; min-width: 700px; }
  .head, .row { display: grid; grid-template-columns: minmax(150px, 1fr) repeat(3, minmax(0, 1.25fr)); gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); }
  .head { font-size: 12.5px; color: var(--dim); }
  .head > span { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; }
  .group { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; padding: 16px 0 4px; font-size: 13.5px; font-weight: 600; color: var(--text); }
  .group .help { font-weight: 400; }
  .mark { font-size: 11.5px; color: var(--dim); }
  .mark.used { color: var(--amber); font-weight: 600; }
  .tier, .side { display: flex; flex-direction: column; gap: 4px; min-width: 0; overflow-wrap: anywhere; }
  .tier strong { font-size: 14px; color: var(--text); font-weight: 600; }
  .cellbtn { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 48px; padding: 6px 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: transparent; color: var(--text); font: inherit; text-align: left; cursor: pointer; box-sizing: border-box; }
  .cellbtn.on { border-color: var(--text); }
  .cellbtn.add { justify-content: flex-start; border-style: dashed; color: var(--muted); font-size: 13px; }
  .cellbtn:disabled { opacity: 0.5; cursor: not-allowed; }
  .ctext { display: flex; flex-direction: column; min-width: 0; }
  .cagent { font-size: 13.5px; font-weight: 600; }
  .cmodel { font-size: 12.5px; color: var(--muted); }
  .side.skipped .cellbtn { color: var(--dim); }
  .caret { flex: none; color: var(--dim); }
  .cell-editor { padding: 10px 0 14px; border-bottom: 1px solid var(--line); }
  .fallback { display: flex; flex-direction: column; gap: 4px; }
  .group-name { font-size: 13.5px; font-weight: 600; color: var(--text); }
  .uses { display: flex; flex-direction: column; gap: 6px; }
  .use .words { min-width: 0; }
  .thresholds { display: flex; flex-direction: column; gap: 8px; padding: 4px 0 10px 27px; }
  .threshold { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; }
  .threshold label { display: inline-flex; align-items: center; gap: 10px; font-size: 14px; color: var(--text); }
  .tname { flex: 0 0 104px; }
  .threshold input { height: 36px; width: 72px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-strong); background: var(--field, var(--deep)); color: var(--text); font-size: 14px; }
  .unit { color: var(--muted); }
  .tline { font-size: 12.5px; color: var(--dim); }
  .tline.invalid { color: var(--amber); }
  .one-model { display: flex; flex-direction: column; gap: 14px; padding-left: 27px; }
  .foot-back { align-self: flex-start; }
  .restore, .unreadable { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; }
  .confirm { display: flex; flex-direction: column; gap: 12px; max-width: 640px; padding: 18px 20px; background: var(--panel); border: 1px solid var(--amber-border); border-radius: 14px; }
  .confirm-h { font-size: 15px; font-weight: 600; color: var(--text); }
  .confirm-body { font-size: 14px; color: var(--muted); line-height: 1.5; }
  .confirm-actions { display: flex; flex-wrap: wrap; gap: 10px; }
  .side-name { display: none; font-size: 12.5px; color: var(--dim); }
  @media (max-width: 820px) {
    /* One column: each kind of work has its choices beneath it, each named. */
    .table { min-width: 0; }
    .head > span:first-child, .head > span:not(:has(.mark)) { display: none; }
    .head:not(:has(.mark)) { display: none; }
    .head, .row { grid-template-columns: minmax(0, 1fr); }
    .side-name { display: block; }
  }
  @media (max-width: 640px) {
    .status { margin-left: 0; }
    .segs { flex-wrap: wrap; border-radius: 18px; }
    .thresholds, .one-model { padding-left: 0; }
  }
</style>
