<script lang="ts">
  // The picker: the one editor for a model choice (Kiln Phase Model Tiers, "Command line": one
  // editor and one omitted-effort rule; Kiln Accounts and Usage AC-DEFAULTS-04, AC-DEFAULTS-05,
  // mockups 9, 10 G and 11). Each agent is an option, marked the way a selected radio button is,
  // showing its headline usage on a meter, with its threshold mark while `usage.thresholds` gives
  // one, and saying which other position of the row it already holds. Then a model or model family
  // the chosen agent offers, and an effort that choice takes. Each cell of Model defaults, its one
  // model, and Change on an activity in the plan use it. An agent whose list can't be read offers
  // no choices and says why. `onchange` hears every choice the editor holds, its own adjustments
  // included; `onpick` hears only what a person picked, for a caller that must not take the
  // editor's adjustment as a change.
  //
  //   <ModelEditor {agents} agentId="codex" value="astra" effort="high" label="Standard · Fallback 1"
  //     usage={{ entries, models, modelOf, thresholds: { claude_code: 95, codex: 95, cursor: 80 }, taken: { claude_code: "First choice" } }} onchange={…} />
  import type { Snippet } from "svelte";
  import { viewContext } from "../lib/view-context.js";
  import { parseCursorSpec } from "../../../src/models/cursor-choice.js";
  import { pickerHeadline, type PickerUsage } from "../lib/accounts.js";
  import { effortWord, startingEffort, type EditorAgent, type EditorOption } from "../lib/models.js";
  import { antigravityStart, GROUP_HEADINGS } from "../../../src/agents/antigravity-models.js";

  type Choice = { agentId: string; value: string; effort?: string };
  // `title` heads the editor and `actions` (Done, Cancel, Remove) close it, inside its frame; the one model's editor has none (`framed` false).
  let { agents, agentId, value, effort, label, disabled = false, usage, title, framed = true, actions, onchange, onpick }: {
    agents: EditorAgent[]; agentId: string; value: string | undefined; effort: string | undefined; label: string; disabled?: boolean; usage?: PickerUsage | undefined;
    title?: string | undefined; framed?: boolean; actions?: Snippet;
    onchange: (choice: Choice) => void; onpick?: (choice: Choice) => void;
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
  const agent = $derived(agents.find(one => one.agentId === agentId) ?? (agentId === "cursor" ? { agentId: "cursor", agent: "Cursor", options: [], problem: "Install Cursor CLI, then press Refresh in the Accounts card." } : agents[0]));
  const options = $derived(agent?.agentId === "cursor" ? [...new Map([...(agent.options ?? []), ...more].map(item => [item.value, item])).values()] : agent?.options ?? []);
  // Antigravity CLI shown without a pick of its own (an empty cell, or the editor landing on it because the
  // agent asked for isn't offered) starts where a new Antigravity choice does, whatever effort came with it (AC-CHOOSE-04).
  const start = $derived(agent?.agentId === "antigravity" && !options.some(one => one.value === value) ? antigravityStart(options.map(one => ({ value: one.value, supportedEffortLevels: one.efforts }))) : undefined);
  const option = $derived(options.find(one => one.value === (start?.family ?? value)) ?? (agent?.agentId === "cursor" ? undefined : agent?.options[0]));
  const filtered = $derived(options.filter(item => !search || matches(item, normalized(search))));
  const groups = $derived.by(() => {
    const query = normalized(search);
    if (agent?.agentId !== "cursor" || !query) return [];
    return [...new Set(agent.options.flatMap(item => {
      const choice = parseCursorSpec(item.value);
      const id = choice && normalized(choice.model);
      const name = normalized(item.name.split(" · ")[0] ?? "");
      return choice && id && (matches(item, query) || query.includes(id) || name && query.includes(name)) ? [choice.model] : [];
    }))];
  });
  const groupIds = $derived(groups.join(","));
  // Give a narrow search priority over a broader one the person is still typing.
  $effect(() => {
    const targets = groupIds ? groupIds.split(",") : [];
    const abort = new AbortController();
    more = []; readError = ""; reading = !!targets.length;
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
  const shownEffort = $derived(start ? start.effort : startingEffort(option, effort));
  // Antigravity CLI's models under the pair of limits each draws on, in the list's order; an account charged separately has no headings (AC-CHOOSE-02).
  const headed = $derived.by(() => {
    if (agent?.agentId !== "antigravity" || !agent.options.some(one => one.group)) return undefined;
    const sections: { heading: string; options: EditorOption[] }[] = [];
    for (const one of agent.options) {
      const heading = one.group ? GROUP_HEADINGS[one.group] : "";
      const last = sections.at(-1);
      if (last?.heading === heading) last.options.push(one); else sections.push({ heading, options: [one] });
    }
    return sections;
  });
  /** An option's headline: for the chosen agent, the highest of the limits its chosen model draws on (AC-DEFAULTS-04). */
  function headline(id: string) {
    const entry = usage?.entries.find(one => one.agentId === id);
    if (id !== agent?.agentId || !option?.value) return pickerHeadline(entry);
    const model = usage?.modelOf(id, option.value);
    return pickerHeadline(entry, model, model === undefined ? undefined : usage?.models[id]);
  }

  // Whatever the editor shows is the choice it holds, so Done saves exactly what is on screen.
  $effect(() => {
    if (agent && option && (agent.agentId !== agentId || option.value !== value || shownEffort !== effort)) onchange({ agentId: agent.agentId, value: option.value, ...(shownEffort ? { effort: shownEffort } : {}) });
  });

  /** A person's own pick on one of the editor's controls. */
  function picked(choice: Choice) { onchange(choice); onpick?.(choice); }

  function pickAgent(id: string) {
    const next = agents.find(one => one.agentId === id);
    search = "";
    if (id === "antigravity") {
      // A new Antigravity choice starts on Gemini Neon at high effort, else Gemini Hydrogen, else the first listed (AC-CHOOSE-04).
      const start = antigravityStart((next?.options ?? []).map(one => ({ value: one.value, supportedEffortLevels: one.efforts })));
      picked({ agentId: id, value: start?.family ?? "", ...(start?.effort ? { effort: start.effort } : {}) });
      return;
    }
    const first = id === "cursor" ? undefined : next?.options[0];
    picked({ agentId: id, value: first?.value ?? "", ...(first && startingEffort(first, effort) ? { effort: startingEffort(first, effort)! } : {}) });
  }
</script>

<div class="editor" class:framed role="group" aria-label={label}>
  {#if title}<span class="title">{title}</span>{/if}
  <div class="opts">
    {#each agents as one (one.agentId)}
      {@const on = one.agentId === agent?.agentId}
      {@const shown = usage ? headline(one.agentId) : undefined}
      {@const threshold = usage?.thresholds?.[one.agentId]}
      <button type="button" class="opt" class:on aria-pressed={on} data-agent={one.agentId} {disabled} onclick={() => { if (!on) pickAgent(one.agentId); }}>
        <span class="otop"><span class="oname">{one.agent}</span><span class="omark" aria-hidden="true"></span></span>
        {#if shown}
          <span class="ohead" class:near={shown.near}>{shown.text}</span>
          {#if shown.percent !== undefined}<span class="meter" aria-hidden="true"><span class="fill" class:near={shown.near} style:width="{Math.min(100, Math.max(0, shown.percent))}%"></span>{#if threshold !== undefined}<span class="tick" class:past={shown.percent >= threshold} data-threshold={threshold} style:left="calc({threshold}% - 1px)"></span>{/if}</span>{/if}
        {/if}
        {#if usage?.taken?.[one.agentId]}<span class="otaken">Already {usage.taken[one.agentId]}</span>{/if}
      </button>
    {/each}
  </div>
  {#if agent?.problem}
    {#if agent.agentId === "cursor" && value}
      <div class="line"><span class="name">Model</span><span>{value}</span></div>
    {/if}
    <span class="problem">{agent.problem}</span>
  {:else if agent}
    {#if agent.agentId === "cursor"}
      <label class="line"><span class="name">Search</span><input type="search" placeholder="Model name or exact ID" bind:value={search} {disabled} /></label>
    {/if}
    <label class="line"><span class="name">Model</span>
      <select value={option?.value ?? ""} {disabled} onchange={(event) => { const next = options.find(one => one.value === event.currentTarget.value); picked({ agentId: agent.agentId, value: event.currentTarget.value, ...(startingEffort(next, effort) ? { effort: startingEffort(next, effort)! } : {}) }); }}>
        {#if agent.agentId === "cursor"}<option value="" disabled>{value && !option ? value : "Choose a named Cursor model"}</option>{/if}
        {#if headed}
          {#each headed as section (section.heading)}
            {#if section.heading}<optgroup label={section.heading}>{#each section.options as one (one.value)}<option value={one.value}>{one.name}</option>{/each}</optgroup>
            {:else}{#each section.options as one (one.value)}<option value={one.value}>{one.name}</option>{/each}{/if}
          {/each}
        {:else}
          {#each (agent.agentId === "cursor" ? filtered : agent.options) as one (one.value)}<option value={one.value}>{one.name}</option>{/each}
        {/if}
      </select>
    </label>
    {#if agent.agentId === "cursor" && reading}<span role="status">Reading named presets…</span>{/if}
    {#if readError}<span class="problem">{readError}</span>{/if}
    {#if option && option.efforts.length}
      <label class="line"><span class="name">Effort</span>
        <select value={shownEffort} {disabled} onchange={(event) => picked({ agentId: agent.agentId, value: option.value, effort: event.currentTarget.value })}>
          {#each option.efforts as one (one)}<option value={one}>{effortWord(one).charAt(0).toUpperCase() + effortWord(one).slice(1)}</option>{/each}
        </select>
      </label>
    {/if}
  {/if}
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
</div>

<style>
  .editor { display: flex; flex-direction: column; gap: 12px; }
  .editor.framed { padding: 16px 18px; margin-top: 6px; border: 1px solid var(--line-strong); border-radius: 14px; }
  .title { font-size: 13.5px; font-weight: 600; color: var(--text); }
  .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
  .name { width: 52px; font-size: 12.5px; color: var(--dim); }
  .opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
  .opt { display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 12px 14px; border: 1px solid var(--line-strong); border-radius: 12px; background: transparent; color: var(--text); font: inherit; text-align: left; cursor: pointer; }
  .opt.on { border-color: var(--text); background: rgba(237, 232, 221, 0.06); }
  .opt:disabled { opacity: 0.5; cursor: not-allowed; }
  .otop { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .oname { font-size: 14px; font-weight: 600; }
  /* The chosen agent is marked the way a selected radio button is. */
  .omark { width: 16px; height: 16px; border-radius: 50%; border: 1.5px solid var(--line-stronger, var(--line-strong)); box-sizing: border-box; }
  .opt.on .omark { border: 5px solid var(--red); }
  .ohead { font-size: 12.5px; color: var(--muted); }
  .ohead.near { color: var(--amber); }
  .otaken { font-size: 12px; color: var(--dim); }
  .meter { position: relative; display: block; height: 6px; border-radius: 999px; background: rgba(237, 232, 221, 0.16); }
  .fill { display: block; height: 100%; border-radius: 999px; background: var(--muted); }
  .fill.near { background: var(--amber); }
  .tick { position: absolute; top: -3px; width: 2px; height: 12px; border-radius: 1px; background: var(--text); }
  select, input[type="search"] { min-width: 0; max-width: 100%; }
  select { height: 36px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--line-strong); background: var(--field, var(--deep)); color: var(--text); font-size: 13.5px; }
  .problem { font-size: 12.5px; color: var(--amber); line-height: 1.5; }
</style>
