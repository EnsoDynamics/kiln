<script lang="ts">
  // How many phases to build at once (Kiln Follow Your Run UI AC-SETTINGS-02, AC-SETTINGS-03,
  // AC-PARALLEL-01): three choices with the time each saves and the tokens it adds, which phases
  // would run together, and what that was worked out from. The Settings tab and the button over the
  // run's cards draw this one control and write the one setting.
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import { atOnceCards, atOnceNote, atOnceRounds, roundsLabel, type AtOnce } from "../lib/phases-at-once.js";
  import type { SettingsSaves } from "../lib/settings-saves.svelte.js";

  let { snapshot, saves, onpicked }: { snapshot: Snapshot; saves: SettingsSaves; onpicked?: () => void } = $props();
  const estimates = $derived(snapshot.estimates);
  const canChange = $derived(saves.row("phases_at_once")?.canChange === true);
  const chosen = $derived(saves.value("phases_at_once") as AtOnce);
  const rounds = $derived(atOnceRounds(estimates, chosen));
  const started = $derived(snapshot.feature.phasesDone > 0 || estimates.carryingOn.length > 0);
  const refused = $derived(saves.reason("phases_at_once"));

  function pick(value: AtOnce) {
    if (value === chosen) return;
    onpicked?.();
    void saves.save("phases_at_once", value, { phasesRun: value === 1 ? { choice: "one_at_a_time" } : { choice: "in_parallel", atMost: value } });
  }
</script>

<div class="at-once" data-at-once={chosen}>
  <div class="cards" role="group" aria-label="How many phases run at once">
    {#each atOnceCards(estimates) as card (card.value)}
      <button type="button" class:on={card.value === chosen} aria-pressed={card.value === chosen} data-value={card.value} disabled={!canChange} onclick={() => pick(card.value)}>
        <b>{card.name}</b><span class:less={card.less}>{card.time}</span><span>{card.tokens}</span>
      </button>
    {/each}
  </div>
  {#if refused}<p class="problem" role="alert">{refused}</p>{/if}
  <div class="worked">
    {#if rounds.length}
      <div class="rounds" role="img" aria-label={roundsLabel(rounds)} data-rounds>
        {#each rounds as ids, index (ids.join())}
          {#if index}<span class="rule"></span>{/if}
          <span class="round" class:together={ids.length > 1}>{#each ids as id (id)}<span class="phase mono">{id}</span>{/each}</span>
        {/each}
      </div>
    {/if}
    <p class="note">{atOnceNote(estimates, started)}</p>
  </div>
</div>

<style>
  .at-once { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2px; padding: 3px; border: 1px solid var(--line-stronger); border-radius: 14px; background: var(--bg); }
  button { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; min-width: 0; padding: 9px 14px 10px; border: 0; border-radius: 11px; background: none; color: var(--muted); font-size: 13px; line-height: 1.5; text-align: left; cursor: pointer; }
  button:hover:not(:disabled):not(.on) { background: rgba(237, 232, 221, 0.05); }
  button:disabled { cursor: default; opacity: 0.6; }
  b { padding-bottom: 2px; font-size: 14.5px; font-weight: 600; color: var(--text); }
  .less { color: var(--green); }
  .on { background: var(--text); color: #4c483f; }
  .on b { color: var(--bg); }
  .on .less { color: #2f5a2e; font-weight: 600; }
  .worked { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; min-height: 48px; padding: 2px 0 6px; }
  .note { flex: 1 1 260px; margin: 0; font-size: 13px; line-height: 1.5; color: #a39c8e; }
  .problem { margin: 0; font-size: 12.5px; line-height: 1.5; color: var(--amber); overflow-wrap: anywhere; }
  .rounds { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; min-width: 0; }
  .rule { width: 12px; height: 1px; background: rgba(237, 232, 221, 0.3); }
  .round { display: inline-flex; gap: 6px; padding: 5px; border: 1px solid transparent; border-radius: 999px; }
  .together { border-color: rgba(226, 105, 79, 0.5); background: rgba(226, 105, 79, 0.1); }
  .phase { display: inline-flex; align-items: center; justify-content: center; min-width: 34px; height: 34px; box-sizing: border-box; padding: 0 4px; border: 1px dashed var(--line-stronger); border-radius: 999px; font-size: 12px; color: var(--dim); }
  @media (max-width: 640px) { .cards { grid-template-columns: minmax(0, 1fr); } }
</style>
