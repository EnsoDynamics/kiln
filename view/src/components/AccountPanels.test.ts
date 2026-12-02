// AC-USAGE-01 and AC-USAGE-02: the Cursor account card gives each selected model its own pool reading, with the time it
// was observed, and says usage is unknown, never 0%, when no applicable pool reading is held.
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import AccountPanels from "./AccountPanels.svelte";

const at = "2026-11-30T18:00:00.000Z";
const route = (model: string, activity: string, meter?: { label: string; percent: number }) =>
  ({ agentId: "cursor", model, activity, slot: 0, required: true, ...(meter ? { meter: { ...meter, observedAt: at } } : {}) });
const snapshot = (routes: ReturnType<typeof route>[]) => ({
  agents: [{ agentId: "cursor", agent: "Cursor CLI", installed: true, pending: false, inUse: true, neededBy: { activities: ["Phase 1"], fallbackOnly: false }, spendingRoutes: routes }],
  phases: [], activities: [], settings: { models: { mode: "recommended", fallback: { use: "threshold", threshold: 95, enabled: true } } },
}) as unknown as Snapshot;
const shown = (routes: ReturnType<typeof route>[]) => render(AccountPanels, { props: { snapshot: snapshot(routes), paused: false, now: Date.parse(at) } }).body;

describe("the Cursor account card", () => {
  it("shows a 0% reading with its pool and observation time, and an unknown reading as unknown with no time", () => {
    const body = shown([
      route("composer-2.5[fast=false]", "Phase 1", { label: "Cursor Models", percent: 0 }),
      route("claude-opus-4-8[context=300k]", "Phase 2b"),
      route("claude-opus-4-8[context=300k]", "Phase 3"),
    ]);
    const lines = [...body.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(m => m[1]!.replace(/<!--[^>]*-->/g, "").replace(/\s+/g, " ").trim());
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^composer-2\.5\[fast=false\] · Cursor Models 0% used <time datetime="2026-11-30T18:00:00\.000Z">/);
    expect(lines[1]).toBe("claude-opus-4-8[context=300k] · Applicable usage unknown");
    expect(body.match(/<time /g)).toHaveLength(1);
  });

  it("is absent when no Cursor model is selected", () => {
    expect(shown([])).not.toContain("Cursor CLI account");
  });
});
