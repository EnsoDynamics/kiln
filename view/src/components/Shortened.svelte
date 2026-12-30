<script lang="ts">
  // A text cut to fit that opens in place when pressed (Kiln Follow Your Run UI AC-SAME-03; technical
  // design, "Layout and Phone Width"): a terminal command, a line about what an agent is running or
  // did, and a long last message. It is a control only while something is cut, and it isn't a form
  // control, so it still opens on a page that has lost Kiln.
  import { onMount, tick, type Snippet } from "svelte";

  // `lines`: how many show. `whole`: opens somewhere else in place of here, as a message cut by Kiln does. `html`: the text with its Markdown drawn.
  let { text, html, lines = 1, mono = false, children, whole }: { text: string; html?: string | undefined; lines?: number; mono?: boolean; children?: Snippet; whole?: () => void } = $props();
  let open = $state(false);
  let cut = $state(false);
  let box: HTMLSpanElement | undefined = $state();
  const presses = $derived(cut || open || !!whole);

  // A hidden box has no width and cuts nothing. Shown again before the next frame, it has no new size to observe, so what was last measured stays.
  const measure = () => { if (box?.clientWidth && !open) cut = box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1; };
  onMount(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(box!);
    // The page's own font can land after the first measure and make the same text longer, in a box whose size stays.
    document.fonts.addEventListener("loadingdone", measure);
    void document.fonts.ready.then(measure);
    return () => { observer.disconnect(); document.fonts.removeEventListener("loadingdone", measure); };
  });
  $effect(() => { void text; void tick().then(measure); });
  function press(event: Event) {
    // Words being selected are read, not pressed, and a link in them goes where it says.
    if (!presses || window.getSelection()?.toString() || (event.target as Element).closest("a")) return;
    if (whole) whole(); else open = !open;
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions -->
<span class="short" class:mono class:one={lines === 1} class:open class:drawn={html !== undefined} class:presses style:--lines={lines} bind:this={box} data-shortened={presses ? open ? "open" : "cut" : undefined}
  role={presses ? "button" : undefined} tabindex={presses ? 0 : undefined} aria-expanded={presses && !whole ? open : undefined}
  onclick={press} onkeydown={(event) => { if (presses && event.target === box && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); press(event); } }}>{#if html !== undefined}{@html html}{:else if children}{@render children()}{:else}{text}{/if}</span>

<style>
  .short { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines); line-clamp: var(--lines); overflow: hidden; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .short.one { display: block; white-space: nowrap; text-overflow: ellipsis; }
  .short.open { display: block; overflow: visible; white-space: pre-wrap; }
  .short.drawn { white-space: normal; }
  .drawn :global(:is(p, ul, ol, pre, blockquote, h1, h2, h3, h4)) { margin: 0; font-size: inherit; line-height: inherit; }
  .drawn :global(* + :is(p, ul, ol, pre, blockquote, h1, h2, h3, h4)) { margin-top: 8px; }
  .drawn :global(:is(ul, ol)) { padding-left: 1.4em; }
  .drawn :global(pre) { white-space: pre-wrap; }
  .drawn :global(:is(code, pre)) { font: 0.88em/1.6 var(--mono); }
  .drawn :global(a) { color: inherit; text-underline-offset: 3px; }
  .presses { cursor: pointer; border-radius: 4px; }
  .presses:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
</style>
