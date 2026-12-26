<script lang="ts">
  // One notice at the top of the page, a single line where it can be. The tone says what kind it is:
  //   alert   — needs the person; amber, stays until fixed, no dismiss
  //   working — Kiln is doing something; clears itself
  //   limited — something is unavailable; clears itself
  //   done    — something happened; dismissable, gone once it is old news
  //   info    — something happened that the person should know; dismissable
  // Usage:
  //   <PageNotice tone="done" title="Phase 9 added to the plan" meta="Mon 9:14 PM" onDismiss={hide}>1 phase left to build</PageNotice>
  //   <PageNotice tone="limited" title="Agent compatibility" stacked>{#each lines as line}<p>{line}</p>{/each}</PageNotice>
  // The content follows the title on the same line, after a dot; `stacked` puts it in lines beneath.
  import type { Snippet } from "svelte";
  import Icon, { type IconName } from "./Icon.svelte";

  type Tone = "alert" | "working" | "limited" | "done" | "info";
  let { tone, title, meta, label, stacked = false, onDismiss, children }: { tone: Tone; title?: string; meta?: string; label?: string; stacked?: boolean; onDismiss?: () => void; children?: Snippet } = $props();
  const icon: Record<Tone, IconName> = { alert: "warning", working: "spinner", limited: "info", done: "check", info: "info" };
</script>

<div class="command-notice {tone}" class:dismissable={!!onDismiss} role={tone === "alert" ? "alert" : "status"} aria-label={label}>
  <span class="mark"><Icon name={icon[tone]} size={15} spin={tone === "working"} /></span>
  <div class="body">{#if title}<strong>{title}</strong>{/if}{#if title && children && !stacked}<span aria-hidden="true">{" · "}</span>{/if}{@render children?.()}</div>
  {#if meta}<span class="meta">{meta}</span>{/if}
  {#if onDismiss}<button type="button" class="dismiss" aria-label="Dismiss: {title ?? "notice"}" title="Dismiss" onclick={onDismiss}><Icon name="cross" size={13} /></button>{/if}
</div>

<style>
  .command-notice { display: flex; align-items: flex-start; gap: 10px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); color: var(--muted); font-size: 13.5px; line-height: 1.45; overflow-wrap: anywhere; }
  .command-notice.dismissable { align-items: center; padding: 4px 4px 4px 14px; }
  .command-notice.alert { border-color: var(--amber-border); background: rgba(230, 180, 80, 0.07); }
  .mark { flex: none; display: inline-flex; margin-top: 2px; color: var(--muted); }
  .dismissable .mark { margin-top: 0; }
  .alert .mark { color: var(--amber); }
  .working .mark { color: var(--red); }
  .done .mark { color: var(--green); }
  .body { flex: 1 1 auto; min-width: 0; }
  .body :global(p) { margin: 4px 0 0; }
  strong { color: var(--text); font-weight: 600; }
  .meta { flex: none; font-size: 12.5px; color: var(--dim); white-space: nowrap; }
  .dismiss { flex: none; width: 30px; height: 30px; display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 8px; background: transparent; color: var(--dim); cursor: pointer; }
  @media (max-width: 640px) { .dismiss { width: 36px; height: 36px; } }
  /* On a phone what goes with it stands under it. */
  @media (max-width: 560px) { .command-notice { flex-wrap: wrap; } .body { flex-basis: calc(100% - 80px); } .meta { order: 1; flex: 1 1 100%; box-sizing: border-box; padding: 0 0 6px 25px; white-space: normal; } }
  .dismiss:hover { color: var(--text); background: var(--line); }
</style>
