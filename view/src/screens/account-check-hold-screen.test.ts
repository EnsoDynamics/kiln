// A launch held because Kiln couldn't check the Claude Code account: plain words, no
// approval to give, and what to try (Kiln Cursor CLI and Ordered
// Fallbacks AC-ROUTE-05). The recheck itself is proved in merge-waits-and-recovery.integration.test.ts.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { needsYouMessageSnapshot, RUNNING_NOW } from "../../../src/test-support/sample-snapshots.js";
import NeedsYou from "./NeedsYou.svelte";

const REASON = "Kiln couldn't check the Claude Code account: reading its settings failed.";
function held(accountCheckFailed = false): { markup: string; words: string } {
  const base = needsYouMessageSnapshot();
  const snapshot: Snapshot = { ...base, needsYou: { ...base.needsYou!, kind: "billing", resumeOffered: false, checks: [{ name: "Billing approval", passed: false, reason: true, facts: [REASON] }], ...(accountCheckFailed ? { accountCheckFailed } : {}) } };
  const markup = render(NeedsYou, { props: { snapshot, now: RUNNING_NOW } }).body.replace(/<!--[\s\S]*?-->/g, "");
  return { markup, words: markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") };
}

describe("a launch held at the account check", () => {
  it("says a failed check is usually a busy computer and that Kiln carries on by itself, asking for no approval", () => {
    const { markup, words } = held(true);
    expect(words).toContain("Kiln couldn’t check your Claude Code account.");
    expect(words).toContain("Kiln keeps checking and carries on by itself once it gets an answer.");
    expect(words).toContain("Account check");
    expect(words).toContain(REASON);
    expect(words).toContain("Check again");
    for (const gone of ["held for review", "Billing approval", "Review billing", "do not resume AI work"]) expect(words).not.toContain(gone);
    // What to try is there, closed until asked for.
    expect(markup).toMatch(/data-account-help[\s\S]*<details(?![^>]*\bopen\b)[^>]*>/);
    for (const step of ["claude --version", "claude auth status", "claude auth login", "Restart Kiln"]) expect(words).toContain(step);
  });

  it("keeps the billing review for a hold that does need a decision", () => {
    const { words } = held();
    expect(words).toContain("The next AI launch is held for review.");
    expect(words).toContain("Billing approval");
    expect(words).not.toContain("Still stuck?");
  });
});
