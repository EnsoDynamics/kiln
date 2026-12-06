<script lang="ts">
  // The one editor for a model choice (Kiln Phase Model Tiers, "Command line": one editor and one
  // omitted-effort rule): the agent, then a model or model family it offers, then an effort that
  // choice takes. A row's Change, the Audits line and each side of a Model defaults row use it. An
  // agent whose list can't be read offers no choices and says why. `onchange` hears every choice the
  // editor holds, its own adjustments included; `onpick` hears only what a person picked, for a
  // caller that must not take the editor's adjustment as a change.
  import { viewContext } from "../lib/view-context.js";
  import { parseCursorSpec } from "../../../src/models/cursor-choice.js";
  import { effortWord, startingEffort, type EditorAgent, type EditorOption } from "../lib/models.js";

  type Choice = { agentId: string; value: string; effort?: string };
  let { agents, agentId, value, effort, label, disabled = false, onchange, onpick }: {
    agents: EditorAgent[]; agentId: string; value: string | undefined; effort: string | undefined; label: string; disabled?: boolean;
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
  const option = $derived(options.find(one => one.value === value) ?? (agent?.agentId === "cursor" ? undefined : agent?.options[0]));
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
  const shownEffort = $derived(startingEffort(option, effort));

  // Whatever the editor shows is the choice it holds, so Done saves exactly what is on screen.
  $effect(() => {
    if (agent && option && (agent.agentId !== agentId || option.value !== value || shownEffort !== effort)) onchange({ agentId: agent.agentId, value: option.value, ...(shownEffort ? { effort: shownEffort } : {}) });
  });

  /** A person's own pick on one of the editor's controls. */
  function picked(choice: Choice) { onchange(choice); onpick?.(choice); }

  function pickAgent(id: string) {
    const next = agents.find(one => one.agentId === id);
    search = "";
    const first = id === "cursor" ? undefined : next?.options[0];
    picked({ agentId: id, value: first?.value ?? "", ...(first && startingEffort(first, effort) ? { effort: startingEffort(first, effort)! } : {}) });
  }
</script>

<div class="editor" role="group" aria-label={label}>
  <div class="line">
    <span class="name">Agent</span>
    <span class="agents">
      {#each agents as one (one.agentId)}
        <label class="agent"><input type="radio" name={`${label}-agent`} value={one.agentId} checked={one.agentId === agent?.agentId} {disabled} onchange={() => pickAgent(one.agentId)} />{one.agent}</label>
      {/each}
    </span>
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
        {#each (agent.agentId === "cursor" ? filtered : agent.options) as one (one.value)}<option value={one.value}>{one.name}</option>{/each}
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
</div>

<style>
  .editor { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; margin-top: 6px; border: 1px solid var(--line-strong); border-radius: 10px; }
  .line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
  .name { width: 52px; font-size: 12.5px; color: var(--dim); }
  .agents { display: flex; flex-wrap: wrap; gap: 4px 14px; }
  .agent { display: inline-flex; align-items: center; gap: 6px; font-size: 13.5px; color: var(--text); cursor: pointer; }
  select, input[type="search"] { min-width: 0; max-width: 100%; }
  select { height: 36px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--line-strong); background: var(--field, var(--deep)); color: var(--text); font-size: 13.5px; }
  .problem { font-size: 12.5px; color: var(--amber); line-height: 1.5; }
</style>
