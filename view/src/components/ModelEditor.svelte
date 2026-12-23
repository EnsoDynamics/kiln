<script lang="ts">
  // The one editor for a model choice (Kiln Follow Your Run UI AC-MODELS-02, AC-MODELS-03,
  // AC-PLAN-02): a cell of the models table, the one model, and Change on a row of the plan. The
  // provider, then a model it offers, then an effort that model takes, each a button. A provider
  // shows how much of its limit is used, and one another position of the row holds says which and
  // can't be picked. Every pick is heard at once by `onpick`; the editor holds no draft and has no
  // Save. A provider starts where `startOf` says; one whose model is still to be picked, as
  // Cursor's, is heard with an empty value. An agent whose list can't be read says why.
  //
  //   <ModelEditor title="Audits, fallback 1" {agents} agentId="codex" value="astra" effort="high"
  //     usage={{ entries, models, modelOf, taken: { claude_code: "First choice" } }} startOf={(id) => starts.audits[id]} onpick={save} />
  import type { Snippet } from "svelte";
  import { GROUP_HEADINGS } from "../../../src/agents/antigravity-models.js";
  import { parseCursorSpec } from "../../../src/models/cursor-choice.js";
  import { pickerHeadline, type PickerUsage } from "../lib/accounts.js";
  import { effortWord, startingEffort, type EditorAgent, type EditorOption, type PickedModel } from "../lib/models.js";
  import { viewContext } from "../lib/view-context.js";
  import Segments from "./Segments.svelte";

  let { title, agents, agentId, value, name, effort, usage, startOf, disabled = false, again = false, reason, onpick, children }: {
    title: string; agents: EditorAgent[]; agentId: string; value: string; /** What the chosen model reads as, shown when its provider doesn't offer it now. */ name?: string | undefined; effort: string | undefined; usage: PickerUsage;
    startOf: (agentId: string) => { value: string; effort?: string | undefined } | undefined;
    disabled?: boolean; /** Pressing the model or effort already shown is a pick too, where that sets something else back to it. */ again?: boolean; /** Why the last pick wasn't saved, or the shown choice can't run. */ reason?: string | undefined;
    onpick: (choice: PickedModel) => void; /** What closes or resets it, under the effort. */ children?: Snippet;
  } = $props();

  const { config } = viewContext();
  let search = $state("");
  let more = $state<EditorOption[]>([]);
  let reading = $state(false);
  let readError = $state("");
  const normalized = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  function matches(item: EditorOption, query: string) {
    const choice = parseCursorSpec(item.value);
    const tokens = choice ? [choice.model, ...Object.entries(choice.parameters).flatMap(([key, val]) => val === false ? [] : val === true ? [key] : [String(val)])].join(" ") : "";
    return normalized(item.name).includes(query) || normalized(item.value).includes(query) || Boolean(tokens && query.split(" ").every(word => normalized(tokens).split(" ").includes(word)));
  }
  const agent = $derived(agents.find(one => one.agentId === agentId));
  const searches = $derived(agentId === "cursor" && !!agent && !agent.problem);
  const options = $derived(searches ? [...new Map([...agent!.options, ...more].map(item => [item.value, item])).values()] : agent?.options ?? []);
  const option = $derived(options.find(one => one.value === value));
  const listed = $derived(searches && search ? options.filter(item => matches(item, normalized(search))) : options);
  // A name being searched for may have presets Cursor hasn't listed yet: they are read by its model.
  const searched = $derived.by(() => {
    const query = normalized(search);
    if (!searches || !query) return "";
    return [...new Set(agent!.options.flatMap(item => {
      const choice = parseCursorSpec(item.value);
      const id = choice && normalized(choice.model);
      const name = normalized(item.name.split(" · ")[0] ?? "");
      return choice && id && (matches(item, query) || query.includes(id) || name && query.includes(name)) ? [choice.model] : [];
    }))].join(",");
  });
  $effect(() => {
    // Give a narrow search priority over a broader one the person is still typing.
    const targets = searched ? searched.split(",") : [];
    const abort = new AbortController();
    more = []; readError = ""; reading = targets.length > 0;
    const timer = setTimeout(async () => {
      try {
        for (const id of targets) {
          const response = await fetch(`/api/cursor-presets?model=${encodeURIComponent(id)}`, { headers: { "X-Kiln-Token": config.token }, signal: abort.signal });
          const answer = await response.json();
          if (!response.ok) throw new Error(answer.reason);
          if (abort.signal.aborted) return;
          more.push(...answer.entries);
        }
      } catch (error) { if (!abort.signal.aborted) readError = (error as Error).message; }
      finally { if (!abort.signal.aborted) reading = false; }
    }, 400);
    return () => { clearTimeout(timer); abort.abort(); };
  });
  // Antigravity CLI's models stand under the pair of limits each draws on, in the list's order; an account charged separately has no headings (Kiln Antigravity CLI AC-CHOOSE-02).
  const sections = $derived.by(() => {
    const all: { heading: string; options: EditorOption[] }[] = [];
    for (const one of listed) {
      const heading = agentId === "antigravity" && one.group ? GROUP_HEADINGS[one.group] : "";
      const last = all.at(-1);
      if (last?.heading === heading) last.options.push(one); else all.push({ heading, options: [one] });
    }
    return all;
  });

  /** A provider's lines: for the one chosen the fullest limit its model draws on, for another its account's, then the position it holds. */
  function notes(id: string) {
    const entry = usage.entries.find(one => one.agentId === id);
    const model = id === agentId && value ? usage.modelOf(id, value) : undefined;
    const shown = model === undefined ? pickerHeadline(entry) : pickerHeadline(entry, model, usage.models[id]);
    const taken = usage.taken?.[id];
    return [{ text: shown.text, ...(shown.near ? { near: true } : {}) }, ...(taken ? [{ text: `Already ${taken}` }] : [])];
  }
  const providers = $derived(agents.map(one => ({ value: one.agentId as string, name: one.agent, notes: notes(one.agentId), disabled: usage.taken?.[one.agentId] !== undefined })));

  function pickProvider(id: string) {
    search = "";
    const next = agents.find(one => one.agentId === id);
    const start = startOf(id);
    // An account that doesn't offer Kiln's choice for this work starts on the first model it does.
    const first = start ? next?.options.find(one => one.value === start.value) : id === "cursor" ? undefined : next?.options[0];
    const chosen = first && startingEffort(first, start?.effort ?? effort);
    onpick({ agentId: id, value: first?.value ?? "", ...(chosen ? { effort: chosen } : {}) });
  }
  function pickModel(next: string) {
    const chosen = startingEffort(options.find(one => one.value === next), effort);
    onpick({ agentId, value: next, ...(chosen ? { effort: chosen } : {}) });
  }
</script>

{#snippet unlisted()}<span class="held" data-held>{name}</span>{/snippet}

<div class="editor" role="group" aria-label={title} data-model-editor>
  <div class="line"><span>Provider</span><Segments label="Provider" options={providers} value={agentId} {disabled} onpick={pickProvider} /></div>
  {#if !agent || agent.problem}
    {#if value && name}<div class="line"><span>Model</span>{@render unlisted()}</div>{/if}
    {#if agent?.problem}<p class="problem" role="status">{agent.problem}</p>{/if}
  {:else}
    <div class="line">
      <span>Model</span>
      <div class="models">
        {#if value && name && !option}{@render unlisted()}{/if}
        {#if searches}<input type="search" aria-label="Search Cursor’s models" placeholder="Search Cursor’s models" bind:value={search} {disabled} />{/if}
        {#each sections as section, index (index)}
          {#if section.heading}<span class="heading">{section.heading}</span>{/if}
          <div class:long={searches}><Segments label={section.heading ? `Model, ${section.heading}` : "Model"} options={section.options.map(one => ({ value: one.value, name: one.name }))} {value} {disabled} {again} onpick={pickModel} /></div>
        {/each}
        {#if reading}<span class="heading" role="status">Reading named presets…</span>
        {:else if searches && search && !listed.length}<span class="heading" role="status">No model of Cursor’s matches.</span>{/if}
        {#if readError}<span class="problem">{readError}</span>{/if}
      </div>
    </div>
    {#if option?.efforts.length}
      <div class="line"><span>Effort</span><Segments label="Effort" options={option.efforts.map(one => ({ value: one, name: effortWord(one).charAt(0).toUpperCase() + effortWord(one).slice(1) }))} value={effort} {disabled} {again} onpick={(next) => onpick({ agentId, value, effort: next })} /></div>
    {/if}
  {/if}
  {#if reason && reason !== agent?.problem}<p class="problem" role="alert">{reason}</p>{/if}
  {#if children}<div class="actions">{@render children()}</div>{/if}
</div>

<style>
  .editor { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 14px 16px; border-radius: 12px; background: #24221d; border: 1px solid var(--line-stronger); box-sizing: border-box; }
  .line { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 4px 12px; align-items: center; justify-items: start; font-size: 13px; color: #a39c8e; }
  .models { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-width: 0; max-width: 100%; }
  .models > div { max-width: 100%; }
  .long { max-height: 208px; overflow-y: auto; }
  .held { font-size: 14px; color: var(--text); overflow-wrap: anywhere; }
  .heading { font-size: 12px; color: #a39c8e; }
  input { width: min(320px, 100%); height: 36px; box-sizing: border-box; padding: 0 12px; border-radius: 10px; border: 1px solid var(--line-stronger); background: var(--bg); color: var(--text); font-size: 13.5px; }
  .problem { margin: 0; font-size: 12.5px; line-height: 1.5; color: var(--amber); overflow-wrap: anywhere; }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 18px; }
  @media (max-width: 640px) { .line { grid-template-columns: minmax(0, 1fr); } }
</style>
