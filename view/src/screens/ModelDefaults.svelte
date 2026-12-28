<script lang="ts">
  // Model defaults (Kiln Follow Your Run UI AC-MODELS-06; Kiln Accounts and Usage AC-VIEW-02 to 04,
  // AC-DEFAULTS-01): the models every PRD without choices of its own uses, in the Models tab's table,
  // each change saved as it is made; every account in full with its place among the choices; and
  // Restore Kiln's defaults. The page says in one line whether the PRD it was opened from follows
  // them, and after each change that it was saved (AC-VIEW-08). Its way back leads to that PRD's
  // Models tab. A file that can't be read gives way to its reason and the one write it allows.
  import type { SettingsChange } from "../../../src/models/settings-change.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import AccountsCard from "../components/AccountsCard.svelte";
  import Icon from "../components/Icon.svelte";
  import ModelsTable from "../components/ModelsTable.svelte";
  import { modelDefaults, saveModelDefaults, type ModelDefaultsAnswer } from "../lib/api.js";
  import { choiceRoles } from "../lib/accounts.js";
  import { modelDefaultsSaves } from "../lib/model-defaults-saves.js";
  import { modelCatalogKey } from "../lib/models.js";
  import { tabPath } from "../lib/router.svelte.js";
  import { defaultsLine } from "../lib/tab-line.js";
  import { viewContext } from "../lib/view-context.js";

  let { snapshot, connected, now }: { snapshot: Snapshot; connected: boolean; now: number } = $props();
  const { config, router } = viewContext();

  let shown = $state.raw<Extract<ModelDefaultsAnswer, { ok: true }> | undefined>(undefined);
  let unreadable = $state<{ reason: string; canRestore: boolean } | undefined>(undefined);
  let problem = $state<string | undefined>(undefined);
  let notice = $state<string | undefined>(undefined);
  /** The last change was saved: said until the next one (Kiln Accounts and Usage AC-VIEW-08). */
  let justSaved = $state(false);
  let confirming = $state(false);
  let restoring = $state(false);
  let mounted = true;
  $effect(() => () => { mounted = false; });

  function read(answer: ModelDefaultsAnswer) {
    if (!mounted) return;
    if (answer.ok) { shown = answer; unreadable = undefined; problem = undefined; }
    else if (answer.unreadable) { shown = undefined; justSaved = false; unreadable = { reason: answer.reason, canRestore: answer.canRestore }; problem = undefined; }
    else problem = answer.reason;
  }
  const reread = async () => read(await modelDefaults(config, "every_prd"));
  // On opening, and whenever a models file is written, from this page, a terminal or another Kiln, or a provider's models change.
  const changed = $derived(snapshot.settings.models.revision);
  const catalog = $derived(modelCatalogKey(snapshot.agents));
  $effect(() => {
    void changed; void catalog;
    let current = true;
    void modelDefaults(config, "every_prd").then(answer => { if (current) read(answer); });
    return () => { current = false; };
  });

  async function save(change: SettingsChange) {
    notice = undefined; justSaved = false;
    const answer = await saveModelDefaults(config, "every_prd", change);
    if (answer.ok || answer.unreadable) read(answer);
    if (answer.ok) { notice = answer.notice; justSaved = true; }
    return answer.ok ? { ok: true as const } : { ok: false as const, reason: answer.reason };
  }
  async function restore() {
    confirming = false; restoring = true;
    const answer = await modelDefaultsSaves.queue(() => save({ restore: true }));
    restoring = false;
    if (!answer.ok) problem = answer.reason;
  }

  const own = $derived(snapshot.settings.models.source === "prd");
  const prd = $derived(snapshot.feature.name);
  const line = $derived(defaultsLine(prd, { own, justSaved }));
  const table = $derived(shown?.table);
  // A provider is marked against its percentage only while one is used (Kiln Accounts and Usage AC-VIEW-05).
  const thresholds = $derived(table?.mode === "recommended" && table.use === "threshold" ? Object.fromEntries(table.marks.map(mark => [mark.agentId, mark.percent])) : undefined);
</script>

<main class="screen">
  <div class="titles"><p class="eyebrow">Kiln settings</p><h1>Model defaults</h1></div>
  {#if table}<AccountsCard {snapshot} {connected} {now} defaults={{ thresholds, roles: choiceRoles(table), disabled: restoring, onrefreshed: reread }} />{/if}
  <section class="card" aria-label="Model defaults" data-model-defaults>
    <fieldset disabled={!connected || restoring}>
      <div class="scope">
        <span class="line" role="status" data-scope-line>{#if line.done}<span class="done"><Icon name="check" size={14} strokeWidth={2} /></span>{/if}<span class="words">{line.text}</span></span>
        <button type="button" class="linkbtn" aria-expanded={confirming} disabled={!shown && !unreadable?.canRestore} onclick={() => (confirming = !confirming)}>Restore Kiln’s defaults</button>
      </div>
      {#if confirming}
        <div class="confirm" role="alertdialog" aria-label="Restore Kiln’s defaults?" data-restore-confirm>
          <strong>Restore Kiln’s defaults?</strong>
          <span>Every row, how models are picked, when a fallback is used and each provider’s percentage go back to Kiln’s choices, for every PRD that follows your defaults. A PRD with choices of its own keeps them.</span>
          <span class="actions"><button type="button" class="button small" onclick={restore}>Restore Kiln’s defaults</button><button type="button" class="button small" onclick={() => (confirming = false)}>Cancel</button></span>
        </div>
      {/if}
      {#if notice}<p class="notice" role="status">{notice}</p>{/if}
      {#if problem}<p class="message" role="alert">{problem}</p>{/if}
      {#if unreadable}<p class="message" role="alert" data-unreadable>{unreadable.reason}</p>
      {:else if shown}<ModelsTable table={shown.table} agents={shown.view.agents} starts={shown.starts} {snapshot} {save} />
      {:else if !problem}<p class="notice">Reading Model defaults…</p>{/if}
    </fieldset>
  </section>
  <button type="button" class="button foot-back" onclick={() => router?.leave(tabPath(config.base, "models"))}><Icon name="back" size={16} strokeWidth={2} />Back to {prd}</button>
</main>

<style>
  .screen { max-width: 1240px; margin: 0 auto; padding: 12px clamp(16px, 4vw, 32px) 96px; box-sizing: border-box; display: flex; flex-direction: column; gap: 20px; }
  .titles { display: flex; flex-direction: column; gap: 6px; }
  h1 { margin: 0; font-family: var(--serif); font-weight: 400; font-size: 46px; line-height: 1.08; color: var(--text); }
  .card { padding: 4px 24px 20px; }
  fieldset { display: flex; flex-direction: column; gap: 14px; margin: 0; padding: 0; border: 0; min-width: 0; }
  .scope { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 20px; min-height: 44px; border-bottom: 1px solid var(--line); font-size: 14px; color: var(--muted); }
  .line { display: flex; align-items: center; gap: 8px; flex: 1 1 320px; min-width: 0; padding: 8px 0; line-height: 1.45; }
  .words { min-width: 0; overflow-wrap: anywhere; }
  .done { display: inline-flex; flex: none; color: var(--green); }
  .linkbtn { min-height: 40px; padding: 0; border: 0; background: none; color: var(--muted); font-size: 13.5px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .linkbtn:hover:not(:disabled) { color: var(--text); }
  .linkbtn:disabled { opacity: 0.4; cursor: not-allowed; }
  .confirm { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border: 1px solid var(--amber-border); border-radius: 12px; font-size: 13.5px; line-height: 1.5; color: var(--muted); }
  .confirm strong { font-weight: 600; color: var(--text); }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; padding-top: 2px; }
  .notice { margin: 0; font-size: 13.5px; color: var(--muted); }
  .message { margin: 0; font-size: 13.5px; line-height: 1.55; color: var(--amber); overflow-wrap: anywhere; }
  .foot-back { align-self: flex-start; max-width: 100%; box-sizing: border-box; padding-block: 6px; white-space: normal; text-align: left; overflow-wrap: anywhere; }
  .foot-back :global(svg) { flex: none; }
  @media (max-width: 640px) { .card { padding: 2px 14px 16px; } h1 { font-size: 38px; } }
</style>
