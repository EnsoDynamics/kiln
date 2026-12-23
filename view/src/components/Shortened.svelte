<script lang="ts">
  // A text cut to fit that opens in place when pressed (Kiln Follow Your Run UI AC-SAME-03; technical
  // design, "Layout and Phone Width"): a terminal command, a line about what an agent is running or
  // did, and a long last message. It is a control only while something is cut, and it isn't a form
  // control, so it still opens on a page that has lost Kiln.
  import { onMount, tick, type Snippet } from "svelte";

  // `lines`: how many show. `whole`: opens somewhere else in place of here, as a message cut by Kiln does.
  let { text, lines = 1, mono = false, children, whole }: { text: string; lines?: number; mono?: boolean; children?: Snippet; whole?: () => void } = $props();
  let open = $state(false);
  let cut = $state(false);
  let box: HTMLSpanElement | undefined = $state();
  const presses = $derived(cut || open || !!whole);

  const measure = () => { if (box && !open) cut = box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1; };
  onMount(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(box!);
    return () => observer.disconnect();
  });
  $effect(() => { void text; void tick().then(measure); });
  function press() {
    // Words being selected are read, not pressed.
    if (!presses || window.getSelection()?.toString()) return;
    if (whole) whole(); else open = !open;
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions -->
<span class="short" class:mono class:one={lines === 1} class:open class:presses style:--lines={lines} bind:this={box} data-shortened={presses ? open ? "open" : "cut" : undefined}
  role={presses ? "button" : undefined} tabindex={presses ? 0 : undefined} aria-expanded={presses && !whole ? open : undefined}
  onclick={press} onkeydown={(event) => { if (presses && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); press(); } }}>{#if children}{@render children()}{:else}{text}{/if}</span>

<style>
  .short { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines); line-clamp: var(--lines); overflow: hidden; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .short.one { display: block; white-space: nowrap; text-overflow: ellipsis; }
  .short.open { display: block; overflow: visible; white-space: pre-wrap; }
  .presses { cursor: pointer; border-radius: 4px; }
  .presses:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; }
</style>
