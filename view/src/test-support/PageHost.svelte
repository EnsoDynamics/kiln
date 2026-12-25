<script lang="ts">
  // Gives one page the context App gives it, for `renderPage`.
  import type { Component } from "svelte";
  import { setViewContext, type ViewContext } from "../lib/view-context.js";

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each page has props of its own
  let { component: Page, context, page }: { component: Component<any>; context: ViewContext; page: Record<string, unknown> } = $props();
  // svelte-ignore state_referenced_locally
  setViewContext(context);
</script>

<Page {...page} />
