<script lang="ts">
  // The one way back, at the top left of every page of a PRD (Kiln Follow Your Run UI AC-BACK-01):
  // to All work, to the run from a session, and to the PRD's Models tab from Model defaults. It goes
  // to a fixed place, so it also works on a page opened from a link.
  import { routedClick, type Router } from "../lib/router.svelte.js";
  import Icon from "./Icon.svelte";

  // `router` when the place is beneath the page's own address; another address is a plain link.
  let { href, label, router }: { href: string; label: string; router?: Router | undefined } = $props();
</script>

<nav class="back-row" aria-label="Back"><a class="button back" {href} data-back data-all-work={router ? undefined : ""} onclick={(event) => routedClick(event, router, href)}><Icon name="back" size={16} strokeWidth={2} />{label}</a></nav>

<style>
  .back-row { max-width: 1240px; margin: 0 auto; padding: 12px clamp(16px, 4vw, 32px) 0; box-sizing: border-box; }
  .back { max-width: 100%; box-sizing: border-box; padding-block: 6px; white-space: normal; overflow-wrap: anywhere; }
  .back :global(svg) { flex: none; }
</style>
