<script lang="ts" module>
  /** The panel's own state, kept by the home screen by line so the list's updates leave it as the person left it (AC-WHY-03). */
  export interface WhyPanelState { show: boolean; copied: boolean; failed: boolean }
</script>

<script lang="ts">
  // What Why is this here? opens under a line (Kiln Home Why Is This Here AC-WHY-02 to 05, AC-ASK-01 to 07; the mockup):
  // first why Kiln put the line in its group, the facts it read and what would move it; then a prompt to copy into a new
  // agent session, which can be read first in its own box. It asks the home screen for nothing and changes nothing.
  import { version } from "../../../package.json";
  import type { HomeItem } from "../../../src/home/scan.js";
  import { changedWords, whyFacts, whyPrompt, type LineWhy } from "../../../src/home/why.js";
  import Icon from "./Icon.svelte";

  let { item, why, group, now, panel, onClose }: { item: HomeItem; why: LineWhy; group: string; now: Date; panel: WhyPanelState; onClose: () => void } = $props();

  // The sentence, facts and prompt follow the line's latest state (AC-WHY-03).
  const facts = $derived(whyFacts(why, why.changed ? changedWords(why.changed, now) : undefined));
  const prompt = $derived(whyPrompt({ item, why, group, facts, version }));

  /** Both copy buttons copy the same prompt (AC-ASK-04); a refused copy shows it to select by hand (AC-ASK-03). */
  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error("No clipboard");
      await navigator.clipboard.writeText(prompt);
      panel.copied = true;
      panel.failed = false;
    } catch {
      panel.copied = false;
      panel.failed = true;
      panel.show = true;
    }
  }
</script>

<section class="why-panel" id={`why-${item.id}`} aria-label={`Why ${item.title} is under ${group}`} data-why-panel>
  <div class="reason">
    <div class="reason-head">
      <div class="heading">
        <span class="eyebrow">Why it's under {group}</span>
        <h4 data-because>{why.because}</h4>
      </div>
      <button type="button" class="close" aria-label="Close" onclick={onClose}><Icon name="cross" size={14} strokeWidth={1.8} /></button>
    </div>
    <ul class="facts" data-facts>{#each facts as fact (fact)}<li>{fact}</li>{/each}</ul>
    <p class="move" data-move>{why.move}</p>
  </div>
  <div class="ask">
    <div class="heading">
      <h5>Already done, or further along than this?</h5>
      <p class="help">An agent can check the documents, the git history and every branch, tell you where this work really stands, and, once you agree, fix what makes Kiln show it wrong.</p>
    </div>
    <div class="ask-row">
      <button type="button" class="button solid" data-copy-prompt onclick={copy}>{#if panel.copied}<Icon name="check" size={14} />{/if}{panel.copied ? "Copied" : "Copy a prompt for an agent"}</button>
      {#if panel.failed}<span class="said" role="alert" data-copy-failed>Kiln couldn't copy it. Select the prompt below and copy it yourself.</span>{/if}
      {#if panel.copied}<span class="said" role="status" data-paste-where>Paste it into a new Claude Code, Codex or Grok Build session in <span class="mono">{item.checkout}</span>.</span>{/if}
      <button type="button" class="link" aria-expanded={panel.show} data-show-prompt onclick={() => { panel.show = !panel.show; panel.failed = false; }}>{panel.show ? "Hide the prompt" : "Show the prompt"}</button>
    </div>
    {#if panel.show}
      <div class="prompt-box" data-prompt-box>
        <div class="prompt-head">
          <span class="label">Prompt</span>
          <button type="button" class="button small" data-copy-box onclick={copy}><Icon name={panel.copied ? "check" : "copy"} size={14} />{panel.copied ? "Copied" : "Copy"}</button>
        </div>
        <pre class="prompt" data-prompt>{prompt}</pre>
      </div>
    {/if}
  </div>
</section>

<style>
  .why-panel { border-radius: 14px; background: var(--panel); border: 1px solid var(--line-strong); display: flex; flex-direction: column; }
  .reason { padding: 22px 24px; display: flex; flex-direction: column; gap: 14px; }
  .reason-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
  .heading { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .eyebrow { font-size: 11.5px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); }
  h4 { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.35; color: var(--text); overflow-wrap: anywhere; }
  h5 { margin: 0; font-size: 16px; font-weight: 600; color: var(--text); }
  .close { flex: none; width: 44px; height: 44px; margin: -10px -10px 0 0; border: 0; background: none; color: var(--muted); display: flex; align-items: center; justify-content: center; cursor: pointer; }
  .close:hover { color: var(--text); }
  .facts { margin: 0; padding: 0 0 0 18px; list-style: disc; display: flex; flex-direction: column; gap: 4px; font-size: 14px; line-height: 1.5; color: var(--muted); overflow-wrap: anywhere; }
  .move { margin: 0; max-width: 860px; font-size: 14px; line-height: 1.5; color: var(--text); overflow-wrap: anywhere; }
  .ask { padding: 20px 24px 24px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 14px; }
  .help { margin: 0; max-width: 760px; font-size: 14px; line-height: 1.5; color: var(--muted); }
  .ask-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 18px; }
  .ask-row .button { padding: 0 22px; }
  .said { font-size: 14px; color: var(--text); overflow-wrap: anywhere; }
  .mono { font-family: var(--mono); font-size: 13px; }
  .link { min-height: 44px; padding: 0 4px; border: 0; background: none; font: inherit; font-size: 14px; color: var(--red); cursor: pointer; }
  .link:hover { color: var(--red-hover); }
  .prompt-box { border-radius: 10px; background: var(--bg); border: 1px solid var(--line-strong); display: flex; flex-direction: column; }
  .prompt-head { padding: 6px 8px 6px 18px; border-bottom: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .label { font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--dim); }
  .prompt { margin: 0; padding: 16px 18px 18px; font-family: var(--mono); font-size: 12.5px; line-height: 1.6; color: var(--muted); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
  button:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
</style>
