// The addresses of a PRD's tabs and session pages, and when a page gives up the tab its address names
// (Kiln Follow Your Run UI AC-START-02, AC-BACK-01, "Tabs, Addresses and Going Back"). Moving between
// them in a browser is proved in follow-your-run-browser.integration.test.ts.

import { expect, it, vi } from "vitest";
import { dropsTab, Router, routeOf, tabOf, tabPath } from "./router.svelte.js";

it("reads the tab an address names, and none from one it doesn't know", () => {
  expect(["?tab=plan", "?tab=models", "?tab=settings", "?tab=review", "?tab=Plan", "?tab=", ""].map(tabOf)).toEqual(["plan", "models", "settings", "review", undefined, undefined, undefined]);
  expect(tabPath("/customer-returns", "models")).toBe("/customer-returns?tab=models");
  expect(routeOf("/customer-returns/phase/req-a1", "/customer-returns")).toEqual({ screen: "phase", phaseId: "req-a1" });
});

it("reads the line to open a session page at, and the earlier session it is in (AC-SAME-03)", () => {
  vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
  try {
    const at = (search: string) => { const router = new Router("/customer-returns"); router.start({ pathname: "/customer-returns/phase/2b", search } as Location)(); return router.route; };
    expect(at("?line=612&session=5f1c")).toEqual({ screen: "phase", phaseId: "2b", line: 612, session: "5f1c" });
    expect(at("?line=612")).toEqual({ screen: "phase", phaseId: "2b", line: 612 });
  } finally { vi.unstubAllGlobals(); }
});

it("drops the tab only when the PRD moves between its start page and its run page", () => {
  expect([dropsTab("start", "run"), dropsTab("run", "start")]).toEqual([true, true]);
  expect([dropsTab("run", "run"), dropsTab(undefined, "run"), dropsTab("run", undefined)]).toEqual([false, false, false]);
});
