<script lang="ts">
  // Have Kiln run the audit again (Kiln Run It Again AC-PAGE-03, AC-PAGE-04, mockup states 1, 2 and
  // 4): what the new session starts from, what it will run on, an optional note and the page's one
  // solid button. A pick made with Change is this audit's alone: the page holds it, asks Kiln whether
  // it could launch, and sends it with the button. Nothing is saved until the new session begins.
  import { parseCursorSpec, cursorKey } from "../../../src/models/cursor-choice.js";
  import type { ChoiceView } from "../../../src/engine/activity-models.js";
  import type { Snapshot } from "../../../src/engine/snapshot.js";
  import type { StoppedAuditView } from "../../../src/engine/stopped-audit.js";
  import { previewAuditAgain, runAuditAgain, type AuditChoice } from "../lib/api.js";
  import { auditName, auditWorkLine, notReopened, runAgainSentence, unplacedPhases } from "../lib/audit-again.js";
  import { choiceLine, rowEditorAgents, rowPickerUsage, type PickedModel } from "../lib/models.js";
  import { viewContext } from "../lib/view-context.js";
  import BusyStatus from "./BusyStatus.svelte";
  import ModelEditor from "./ModelEditor.svelte";

  // `disabled`: something else on the page is under way, or an instruction is held. `starting` tells the page this card's press is.
  let { snapshot, audit, control, disabled, starting = $bindable(false) }: {
    snapshot: Snapshot; audit: StoppedAuditView; control: NonNullable<StoppedAuditView["runAgain"]>; disabled: boolean; starting?: boolean;
  } = $props();
  const { config } = viewContext();
  let open = $state(false);
  let draft = $state<PickedModel>({ agentId: "", value: "" });
  let pick = $state<AuditChoice | undefined>(undefined);
  let preview = $state<{ choice?: ChoiceView | undefined; available: boolean; reason?: string | undefined } | undefined>(undefined);
  let note = $state("");
  let reason = $state<string | undefined>(undefined);

  const editorAgents = $derived(rowEditorAgents(snapshot.agents));
  const usage = $derived(rowPickerUsage(snapshot));
  const startOf = (agentId: string) => { const start = snapshot.modelsTab.starts.audits?.[agentId as keyof Snapshot["modelsTab"]["starts"]["audits"]]; return start ? { value: start.model, effort: start.effort } : undefined; };
  const name = $derived(auditName(audit));
  const why = $derived(notReopened(audit));
  const shown = $derived(pick ? preview?.choice : control.runsOn);
  const available = $derived(pick ? preview?.available === true : control.available);
  const unavailable = $derived(pick ? preview?.reason : control.reason);
  const noChoice = $derived(!draft.value || draft.agentId === "antigravity" && !!editorAgents.find(agent => agent.agentId === "antigravity")?.problem);

  const draftOf = (choice: ChoiceView): PickedModel => ({ agentId: choice.agentId, value: choice.agentId === "cursor" && choice.parameters ? cursorKey({ agentId: "cursor", model: choice.model, parameters: choice.parameters }) : choice.model, ...(choice.effort ? { effort: choice.effort } : {}) });
  function change() { draft = draftOf(shown ?? control.runsOn); open = true; }
  function done() {
    const current = draftOf(control.runsOn);
    open = false; reason = undefined;
    // The choice the card already showed is no pick, so the launch keeps the audit's own choice.
    pick = draft.agentId === current.agentId && draft.value === current.value && draft.effort === current.effort ? undefined
      : draft.agentId === "cursor" ? parseCursorSpec(draft.value)! : { agentId: draft.agentId, model: draft.value, ...(draft.effort ? { effort: draft.effort } : {}) };
  }

  // Asked again when an agent, its account, billing or the card's own state changes under a held pick.
  const facts = $derived(JSON.stringify([snapshot.agents, snapshot.accounts, snapshot.billingCards, control.available, control.reason]));
  $effect(() => {
    void facts;
    const asked = pick;
    if (!asked) { preview = undefined; return; }
    let current = true;
    void previewAuditAgain(config, asked).then(answer => { if (current) preview = answer.ok ? answer : { available: false, reason: answer.reason }; });
    return () => { current = false; };
  });
  // The last pick's answer never speaks for a new one.
  $effect.pre(() => { void pick; preview = undefined; });

  async function press() {
    if (disabled || starting || !available) return;
    starting = true; reason = undefined;
    const answer = await runAuditAgain(config, { ...(note.trim() ? { note } : {}), ...(pick ? { choice: pick } : {}) });
    starting = false;
    reason = answer.ok ? undefined : answer.reason;
  }
</script>

<section class="run-again" aria-label="Have Kiln run the audit again" data-run-audit-again>
  <h3>Have Kiln run the audit again</h3>
  <p>{runAgainSentence(audit)}</p>
  <dl class="rows">
    <div><dt>The audit's work so far</dt><dd data-audit-work>{auditWorkLine(audit.work)}{#each unplacedPhases(audit.work) as problem (problem)}<span class="unplaced">{problem}</span>{/each}</dd></div>
    <div><dt>It will run on</dt><dd class="on"><span data-runs-on>{shown ? choiceLine(shown) : preview ? "This choice can't be used" : "Checking this choice…"}</span>{#if !open}<button type="button" class="link" disabled={disabled || starting} onclick={change}>Change</button>{/if}</dd></div>
  </dl>
  {#if open}
    <ModelEditor agents={editorAgents} agentId={draft.agentId} value={draft.value} effort={draft.effort} title="Model for this audit" {usage} {startOf} disabled={disabled || starting} onpick={(choice) => (draft = choice)}>
      <div class="picked">
        <button type="button" class="button small" disabled={disabled || starting || noChoice} onclick={done}>Done</button>
        <button type="button" class="button small" onclick={() => { open = false; }}>Cancel</button>
      </div>
    </ModelEditor>
  {/if}
  <label class="note-field"><span>A note for the new session (optional)</span><textarea rows="3" maxlength={4000} disabled={disabled || starting} bind:value={note}></textarea></label>
  <button type="button" class="button solid" class:busy={starting} aria-busy={starting} disabled={disabled || starting || !available} onclick={press}>{starting ? "Starting…" : `Run the ${name} again`}</button>
  {#if starting}<BusyStatus text={`Checking the audit, then starting its ${control.startsFrom === "nothing" ? "session" : "new session"}.`} />{/if}
  {#if !available && unavailable}<p class="reason" data-unavailable>{unavailable}</p>{/if}
  {#if reason}<p class="reason" role="status">{reason}</p>{/if}
  {#if why}<p class="why" data-not-reopened>{why.text}{#if why.command}<code>{why.command}</code>{/if}</p>{/if}
</section>

<style>
  .run-again { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  h3 { margin: 0; font-size: 17px; line-height: 1.35; font-weight: 600; color: var(--text); }
  p { margin: 0; color: var(--muted); font-size: 14.5px; line-height: 1.6; text-wrap: pretty; }
  .rows { margin: 0; border-top: 1px solid var(--line); }
  .rows > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; padding: 12px 0; border-bottom: 1px solid var(--line); font-size: 14px; }
  dt { color: var(--dim); }
  dd { margin: 0; color: var(--text); overflow-wrap: anywhere; min-width: 0; }
  .unplaced { display: block; margin-top: 4px; font-size: 12.5px; color: var(--amber); }
  .on { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; }
  .link { padding: 0; border: 0; background: none; font: inherit; color: var(--text); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:disabled { opacity: 0.4; cursor: not-allowed; }
  .picked { display: flex; flex-wrap: wrap; gap: 10px; }
  .note-field { display: flex; flex-direction: column; gap: 8px; font-size: 13.5px; color: var(--muted); }
  textarea { width: 100%; box-sizing: border-box; resize: vertical; font-family: var(--sans); font-size: 14.5px; line-height: 1.6; color: var(--text); background: var(--deep); border: 1px solid var(--line-stronger); border-radius: 12px; padding: 12px 14px; }
  .button { align-self: flex-start; white-space: normal; }
  .reason { font-size: 12.5px; color: var(--amber); }
  .why { font-size: 12.5px; color: var(--dim); overflow-wrap: anywhere; }
  .why code { display: block; margin-top: 8px; padding: 8px 10px; font-family: var(--mono); font-size: 12px; color: var(--text); background: var(--deep); border: 1px solid var(--line); border-radius: 8px; }
</style>
