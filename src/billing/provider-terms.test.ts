import { describe, expect, it } from "vitest";
import { emptyInventory } from "./contract.js";
import { classify, type Inspection } from "./inspection.js";
import { CLAUDE_READING_FAILED, providerTerms } from "./provider-terms.js";

const auth = { authMethod: "claude.ai", apiProvider: "firstParty", email: "subscription@example.test", orgId: "org", plan: "Max plan" };
/** A Claude Code inspection whose settings inventory carries `diagnostic` (a failed or partial reading), or none. */
function inspection(diagnostic: string | undefined, env: Record<string, string> = {}): Inspection {
  const inventory = diagnostic ? emptyInventory(diagnostic) : { ...emptyInventory(""), complete: true, diagnostics: [] };
  const read = classify({ cwd: "/repo", env, read: { version: "2.1.311", projected: env, inventory }, auth, at: "2026-12-17T16:00:00Z" });
  return { ...read, canContinueSubscription: read.summary.route !== "metered" };
}

describe("providerTerms on a Claude Code reading that failed (Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-04, AC-ROUTE-05)", () => {
  it.each(["inspection_timeout", "inspection_read_failed", "inspection_spawn_failed"])("says Kiln couldn't check the account on %s, never that the plan doesn't qualify, for a new launch", diagnostic => {
    expect(providerTerms(inspection(diagnostic))).toMatchObject({ unavailable: CLAUDE_READING_FAILED, unavailableAbout: "reading", charges: [] });
    expect(CLAUDE_READING_FAILED).not.toMatch(/subscription|plan|seat/i);
  });

  it("continues a saved subscription conversation on its sign-in", () => {
    const terms = providerTerms(inspection("inspection_timeout"), true);
    expect(terms.unavailable).toBeUndefined();
    expect(terms).toMatchObject({ subscription: true, charges: [{ route: "Claude subscription", payer: "subscription@example.test", plan: "Max plan" }] });
  });

  it("keeps detected separate billing unavailable, failed reading or not", () => {
    const metered = inspection("inspection_timeout", { ANTHROPIC_API_KEY: "canary" });
    expect(metered.summary.route).toBe("metered");
    expect(providerTerms(metered).unavailable).toMatch(/API or cloud credential/);
    expect(providerTerms(metered, true).unavailable).toMatch(/API or cloud credential/);
  });

  it.each(["managed_policy_partial", "inventory_claude_version_unrecognised", "inventory_malformed"])("keeps a reading that completed with %s as it was: checking again wouldn't change it", diagnostic => {
    expect(providerTerms(inspection(diagnostic)).unavailable).toMatch(/personal Claude subscription/);
    expect(providerTerms(inspection(diagnostic)).unavailableAbout).toBeUndefined();
  });
});
