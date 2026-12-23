<script lang="ts" module>
  export interface Segment<Value> { value: Value; name: string; /** Lines under the name, as a provider's usage. */ notes?: { text: string; near?: boolean }[]; disabled?: boolean }
</script>

<script lang="ts" generics="Value extends string | number | boolean">
  // A choice of a few, each its own button in one frame (Kiln Follow Your Run UI AC-SETTINGS-01,
  // AC-MODELS-01, AC-MODELS-02): how models are picked, a provider, a model, an effort, or whether
  // Kiln waits at a stop. The one in force is pressed.
  //
  //   <Segments label="Use a fallback" options={[{ value: "never", name: "Never" }, …]} value="never" onpick={setUse} />
  import type { Snippet } from "svelte";

  let { label, options, value, disabled = false, again = false, onpick, lead }: { label: string; options: readonly Segment<Value>[]; value: Value | undefined; disabled?: boolean; /** Pressing the one in force is a pick too. */ again?: boolean; onpick: (value: Value) => void; lead?: Snippet } = $props();
</script>

<div class="segments" role="group" aria-label={label}>
  {@render lead?.()}
  {#each options as one (one.value)}
    <button type="button" class:on={one.value === value} aria-pressed={one.value === value} data-value={String(one.value)} disabled={disabled || one.disabled} onclick={() => { if (again || one.value !== value) onpick(one.value); }}>
      {one.name}{#each one.notes ?? [] as note (note.text)}<small class:near={note.near}>{note.text}</small>{/each}
    </button>
  {/each}
</div>

<style>
  .segments { display: inline-flex; flex-wrap: wrap; max-width: 100%; box-sizing: border-box; padding: 3px; gap: 2px; border-radius: 13px; border: 1px solid var(--line-stronger); background: var(--bg); }
  button { display: flex; flex-direction: column; align-items: center; justify-content: center; flex: 1 1 auto; min-height: 36px; min-width: 0; padding: 4px 14px; border: 0; border-radius: 10px; background: none; color: var(--muted); font-size: 14px; font-weight: 500; line-height: 1.3; cursor: pointer; overflow-wrap: anywhere; }
  button:hover:not(:disabled) { color: var(--text); }
  button.on { background: var(--text); color: var(--bg); font-weight: 600; }
  button.on:hover:not(:disabled) { color: var(--bg); }
  button:disabled { cursor: default; opacity: 0.6; }
  small { font-size: 11.5px; font-weight: 400; color: var(--dim); }
  small.near { color: var(--amber); }
  .on small { color: #4c483f; }
  .on small.near { color: #7a4c06; }
  @media (max-width: 640px) { button { padding: 4px 9px; font-size: 13.5px; } }
  @media (max-width: 360px) { button { padding: 4px 6px; font-size: 12.5px; } }
</style>
