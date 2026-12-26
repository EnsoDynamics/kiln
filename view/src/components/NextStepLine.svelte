<script lang="ts">
  // A home line's next step (Kiln Home Next Step AC-NEXT-01 to 08): its lead, the skill the next
  // session runs where there is one, and beside it, more quietly, the step in plain words. A working
  // line says what follows; Checking and Unknown name no skill, Unknown saying why. A Needs you line's
  // lead is filled and its action larger. A line being checked shows a moving mark beside Checking next step…, standing still
  // for a person who has asked for reduced motion (Kiln Home Find Your Work AC-READING-04).
  import type { NextStep } from "../../../src/home/next-step.js";
  // `amber`: a line for a folder Kiln can't start from, whose Needs you is a label in Kiln's amber
  // rather than the filled lead of the Needs you group, and `code` a name in its words set in mono
  // (Kiln Home Unrecognized Source Folders AC-FOLDER-03).
  // `live`: the line's own next step announces each change politely; a Recently changed row draws the same words outside any
  // live region, since the line in its group already announces them (technical design, The List Page, Recently changed).
  let { step, amber = false, code, live = true, connected = true }: { step: NextStep; amber?: boolean; code?: string; live?: boolean; connected?: boolean } = $props();
  const needs = $derived(!amber && step.state === "known" && step.lead === "Needs you");
  const parts = $derived(code && step.title?.includes(code) ? step.title.split(code) : undefined);
  // A line Kiln is working leads in green, as its track's step is outlined in green (AC-PATH-04); never while disconnected (Kiln Run It Again AC-LIVE-01).
  const working = $derived(connected && (step.lead === "Running now" || step.lead === "Waiting for usage"));
  const leadText = $derived(!connected && (step.lead === "Running now" || step.lead === "Waiting for usage" || step.state === "checking") ? `Last known: ${step.lead.replace(/…$/, "")}` : step.lead);
  const skill = $derived(step.state === "known" ? step.skill : undefined);
</script>

<p class="next" data-next={step.state} data-lead={leadText} aria-live={live ? "polite" : undefined}>
  <span class="lead" class:needs class:working class:amber>{#if connected && step.state === "checking"}<span class="spin" aria-hidden="true" data-checking-mark></span>{/if}{leadText}</span>
  {#if skill}<span class="skill mono" data-skill>{skill}</span>{/if}
  {#if parts}<span class="words">{#each parts as part, index (index)}{#if index}<span class="mono code">{code}</span>{/if}{part}{/each}</span>
  {:else if step.title}<span class="words" class:plain={!skill && !amber} class:needs>{step.title}</span>{/if}
  {#if step.state === "known" && step.detail}<span class="why">{step.detail}</span>{/if}
  {#if step.state === "unknown"}<span class="why" data-why>{step.detail}</span>{/if}
  {#if step.state === "known" && step.then}<span class="why" data-then>then {#if step.then.skill}<span class="mono then">{step.then.skill}</span>{:else}{step.then.title}{/if}</span>{/if}
</p>

<style>
  .next { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
  .lead { display: inline-flex; align-items: center; gap: 8px; font-size: 11.5px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--red); border-radius: 6px; }
  .lead.working { color: var(--green); }
  .lead.amber { color: var(--amber); }
  .code { font-size: 13px; }
  .lead.needs { font-size: 12.5px; padding: 5px 10px; background: var(--red); color: var(--bg); }
  .skill { font-size: 14.5px; font-weight: 500; padding: 4px 11px; border-radius: 8px; background: var(--panel); border: 1px solid var(--line-strong); overflow-wrap: anywhere; }
  .words { font-size: 14px; color: var(--muted); overflow-wrap: anywhere; }
  .words.plain { font-size: 15px; color: var(--text); }
  .words.needs { font-size: 16px; font-weight: 600; color: var(--text); }
  .why { font-size: 13.5px; color: var(--dim); overflow-wrap: anywhere; }
  .then { font-size: 13px; color: var(--muted); }
  @keyframes spin { to { transform: rotate(360deg); } }
  .spin { box-sizing: border-box; flex: none; width: 11px; height: 11px; border-radius: 999px; border: 1.5px solid currentColor; border-right-color: transparent; animation: spin 1s linear infinite; }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
</style>
