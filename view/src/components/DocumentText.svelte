<script lang="ts">
  // A document of the PRD, or a part of one, drawn from its Markdown (Kiln Follow Your Run UI AC-PLAN-05).
  import { documentHtml } from "../lib/markdown.js";

  let { markdown }: { markdown: string } = $props();
</script>

<div class="drawn">{@html documentHtml(markdown)}</div>

<style>
  .drawn { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
  .drawn :global(:is(p, ul, ol, pre, blockquote, table)) { margin: 0; }
  .drawn :global(* + :is(p, ul, ol, pre, blockquote, table)) { margin-top: 10px; }
  .drawn :global(:is(h1, h2, h3, h4)) { margin: 22px 0 6px; font-size: 16px; line-height: 1.35; font-weight: 600; color: var(--text); }
  .drawn :global(h1) { margin-top: 0; font-size: 22px; }
  .drawn :global(:is(ul, ol)) { padding-left: 1.4em; }
  .drawn :global(li + li) { margin-top: 6px; }
  .drawn :global(strong) { color: var(--text); font-weight: 600; }
  .drawn :global(pre) { white-space: pre-wrap; }
  .drawn :global(:is(code, pre)) { font: 0.88em/1.6 var(--mono); }
  .drawn :global(a) { color: inherit; text-underline-offset: 3px; }
  .drawn :global(table) { width: 100%; border-collapse: collapse; font-size: 14px; }
  .drawn :global(:is(th, td)) { padding: 8px 10px; border: 1px solid var(--line); text-align: left; vertical-align: top; }
</style>
