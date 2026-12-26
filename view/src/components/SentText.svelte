<script lang="ts">
  // What the person sent, with all its text in the page (Kiln Follow Your Run UI AC-SAME-03; technical
  // design, "Layout and Phone Width"): a pasted review reply can run to hundreds of lines, so a long one
  // scrolls in its own box and what stands under it stays near. The box ends halfway through a line,
  // which shows there is more where the system hides its scrollbars.
  let { text, mono = false }: { text: string; mono?: boolean } = $props();
  let box: HTMLDivElement | undefined = $state();
  let height = $state(0);
  let width = $state(0);
  // A stop for the Tab key only while there is something to scroll.
  let scrolls = $state(false);
  $effect(() => { void [text, height, width]; scrolls = !!box && box.scrollHeight > box.clientHeight + 1; });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="sent-text" class:mono class:scrolls data-sent-text bind:this={box} bind:clientHeight={height} bind:clientWidth={width} role={scrolls ? "group" : undefined} aria-label={scrolls ? "What you sent" : undefined} tabindex={scrolls ? 0 : undefined}>{text}</div>

<style>
  .sent-text { max-height: 10.5lh; overflow-y: auto; scrollbar-color: var(--line-stronger) transparent; font-size: 14.5px; line-height: 1.5; color: var(--text); white-space: pre-wrap; overflow-wrap: anywhere; }
  /* Where the last line is cut, an edge and some room set it apart from what stands under it. A framed text has its frame. */
  .sent-text.scrolls:not(.mono) { border-bottom: 1px solid var(--line-strong); margin-bottom: 5px; }
  .sent-text.mono { font: 12.5px/1.6 var(--mono); }
  .sent-text:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; border-radius: 4px; }
</style>
