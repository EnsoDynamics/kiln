import { describe, expect, it } from "vitest";
import { emptyInventory } from "./contract.js";
import { classify, type Inspection } from "./inspection.js";
import { billingHeading } from "./cards.js";
import { codexBillingSummary } from "./codex.js";
import { CLAUDE_READING_FAILED, CODEX_PLAN_UNSUPPORTED, providerTerms } from "./provider-terms.js";

const auth = { authMethod: "claude.ai", apiProvider: "firstParty", email: "subscription@example.test", orgId: "org", plan: "Max plan" };
/** A Claude Code inspection whose settings inventory carries `diagnostic` (a failed or partial reading), or none. */
function inspection(diagnostic: string | undefined, env: Record<string, string> = {}): Inspection {
  const inventory = diagnostic ? emptyInventory(diagnostic) : { ...emptyInventory(""), complete: true, diagnostics: [] };
  const read = classify({ cwd: "/repo", env, read: { version: "2.1.311", projected: env, inventory }, auth, at: "2026-12-17T16:00:00Z" });
  return { ...read, canContinueSubscription: read.summary.route !== "metered" };
}

describe("providerTerms on a Claude Code reading that failed (Kiln Grok Build and Ordered Fallbacks AC-SPEND-04, AC-ROUTE-05)", () => {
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

describe("providerTerms on a Codex sign-in (Kiln Cursor CLI and Ordered Fallbacks AC-SPEND-01)", () => {
  const at = "2026-12-29T16:00:00Z";
  const signedIn = (plan: string | undefined): Inspection => ({
    summary: codexBillingSummary({ agentId: "codex", startedAt: at, updatedAt: at, limits: [], email: "member@example.test", accountId: "workspace-a", routingAccountId: "workspace-a", ...(plan ? { plan } : {}) }, Date.parse(at)),
    identity: null, launchEnv: {}, canContinueSubscription: true,
  });

  it.each([
    ["plus", "member@example.test", "ChatGPT personal credits", "Credit draw after the included allowance"],
    ["pro", "member@example.test", "ChatGPT personal credits", "Credit draw after the included allowance"],
    ["team", "ChatGPT Business workspace of member@example.test", "ChatGPT workspace credits", "Workspace credits after the seat's included allowance"],
    ["self_serve_business_prolite", "ChatGPT Business workspace of member@example.test", "ChatGPT workspace credits", "Workspace credits after the seat's included allowance"],
    ["self_serve_business_usage_based", "ChatGPT Business workspace of member@example.test", "ChatGPT workspace credits", "Workspace credits from the first request"],
  ])("runs on the %s plan as a subscription, for new work and a saved conversation, naming who pays and when", (plan, payer, route, trigger) => {
    for (const continuing of [false, true]) {
      const terms = providerTerms(signedIn(plan), continuing);
      expect(terms.unavailable).toBeUndefined();
      expect(terms).toMatchObject({ subscription: true, charges: [{ plan, payer, route, trigger }] });
    }
  });

  // Codex reports an Enterprise contract as `business`, which beside a refusal naming Business would read as a mistake.
  it.each([["pro", "pro"], ["team", "Business"], ["self_serve_business_usage_based", "Business"], ["self_serve_business_prolite", "Business Premium"], ["business", "Enterprise"], [undefined, "Plan unavailable"]])("shows the %s plan as %s", (plan, name) => {
    expect(billingHeading(signedIn(plan).summary).plan).toBe(name);
  });

  it.each(["business", "enterprise", "enterprise_cbp_usage_based", "edu", "free", "unknown", undefined])("refuses new work on the %s plan, saying which plans work", plan => {
    expect(providerTerms(signedIn(plan))).toMatchObject({ unavailable: CODEX_PLAN_UNSUPPORTED, charges: [] });
  });
});
