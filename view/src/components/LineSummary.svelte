<script lang="ts">
  // What a home line's work is (Kiln Home Status and Navigation AC-TRACK-05): its PRD's Summary
  // paragraph, cut to two lines. More shows only when the cut hides text, which only the browser can
  // measure at the width it draws; Less cuts it back. Whether it is open is this page's own state.
  let { text }: { text: string } = $props();
  let open = $state(false);
  let cut = $state(false);
  let paragraph: HTMLParagraphElement | undefined = $state();

  $effect(() => {
    const element = paragraph;
    void text; // A new summary is measured again, since a change of words alone fires no resize.
    if (!element || open) return;
    const measure = () => { cut = element.scrollHeight > element.clientHeight + 1; };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  });
</script>

<p class="summary" class:clamped={!open} bind:this={paragraph} data-summary>{text}</p>
{#if open || cut}<button type="button" class="more" aria-expanded={open} onclick={() => (open = !open)}>{open ? "Less" : "More"}</button>{/if}

<style>
  .summary { margin: 0; font-size: 13px; line-height: 1.45; color: var(--muted); overflow-wrap: anywhere; }
  .clamped { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .more { align-self: flex-start; margin-top: -2px; padding: 0; border: 0; background: none; font: inherit; font-size: 12.5px; color: var(--red); cursor: pointer; }
  .more:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
</style>
