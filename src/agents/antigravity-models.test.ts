// Reading Antigravity CLI's own reports into the picker's models, the account's limits and how it
// pays (Kiln Antigravity CLI AC-CHOOSE-02, AC-CHOOSE-03, AC-CHOOSE-04, AC-LIMIT-01, AC-BILL-03).
// The listings are `agy` 1.5.32's own output on a Google AI Ultra account, recorded 2026-12-17.
import { describe, expect, it } from "vitest";
import { accountKindOf, antigravityLimits, antigravityModels, antigravityStart, commandReply, isOrchestrator, parseConfig, parseModelList, parseSandboxProblem, parseSignIn, parseSkills, parseUsage, percentUsed, shownPercent } from "./antigravity-models.js";

const MODELS = `Fetching available models...
gemini-4-neon-high\tGemini 4 Neon (High)
gemini-4-neon-xhigh\tGemini 4 Neon (XHigh)
gemini-4-neon-medium\tGemini 4 Neon (Medium)
gemini-4-neon-low\tGemini 4 Neon (Low)
gemini-4-carbon-medium\tGemini 4 Carbon (Medium)
gemini-4-carbon-high\tGemini 4 Carbon (High)
gemini-4-carbon-low\tGemini 4 Carbon (Low)
gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)
gemini-4-hydrogen-xhigh\tGemini 4 Hydrogen (XHigh)
gemini-4-hydrogen-medium\tGemini 4 Hydrogen (Medium)
gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)
gemini-pro-orchestrator-neon\tOrchestrator (Neon)
gemini-pro-orchestrator\tOrchestrator (Carbon)
gemini-pro-orchestrator-argon\tOrchestrator (Argon)
claude-opus-5-5-low\tClaude Opus 5.5 (Low)
claude-opus-5-5-medium\tClaude Opus 5.5 (Medium)
claude-opus-5-5-high\tClaude Opus 5.5 (High)
claude-sonnet-5-5-low\tClaude Sonnet 5.5 (Low)
claude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)
claude-sonnet-5-5-high\tClaude Sonnet 5.5 (High)
`;

/** The usage report with its fractions changed to show the arithmetic; the Claude and GPT limits carry no reset, as measured. */
const usage = (gemini5h: unknown = 0.05) => JSON.stringify({
  conversation_id: "", status: "SUCCESS", num_turns: 0,
  command: { name: "usage", data: { groups: [
    { name: "Gemini Models", description: "Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Hydrogen, Orchestrator (Neon), Orchestrator (Carbon), Orchestrator (Argon)",
      buckets: [{ id: "gemini-weekly", window: "weekly", remaining_fraction: 0.62, reset_time: "2026-12-24T16:29:29Z" }, { id: "gemini-5h", window: "5h", remaining_fraction: gemini5h, reset_time: "2026-12-17T21:29:29Z" }] },
    { name: "Claude and GPT models", description: "Models within this group: Claude Opus 5.5, Claude Sonnet 5.5",
      buckets: [{ id: "3p-weekly", window: "weekly", remaining_fraction: 0.88 }] },
  ] } },
});

describe("the picker's models (AC-CHOOSE-02, AC-CHOOSE-03)", () => {
  it("lists each family once at its newest version with its efforts, under the limits it draws on, and never Gemini Pro Orchestrator", () => {
    const models = antigravityModels(parseModelList(MODELS), parseUsage(usage()));
    expect(models.map(model => [model.value, model.resolvedModel, model.displayName, model.antigravity?.familyName, model.antigravity?.group, model.supportedEffortLevels.join(",")])).toEqual([
      ["gemini-neon", "gemini-4-neon", "Gemini 4 Neon", "Gemini Neon", "gemini", "low,medium,high,xhigh"],
      ["gemini-carbon", "gemini-4-carbon", "Gemini 4 Carbon", "Gemini Carbon", "gemini", "low,medium,high"],
      ["gemini-hydrogen", "gemini-4-hydrogen", "Gemini 4 Hydrogen", "Gemini Hydrogen", "gemini", "low,medium,high,xhigh"],
      ["claude-opus", "claude-opus-5-5", "Claude Opus 5.5", "Claude Opus", "claude_gpt", "low,medium,high"],
      ["claude-sonnet", "claude-sonnet-5-5", "Claude Sonnet 5.5", "Claude Sonnet", "claude_gpt", "low,medium,high"],
    ]);
    expect(models.some(model => isOrchestrator(model.value) || isOrchestrator(model.resolvedModel))).toBe(false);
  });

  it("runs a family on the newest version the account offers, with that version's efforts alone", () => {
    const models = antigravityModels(parseModelList("gemini-4-neon-high\tGemini 4 Neon (High)\ngemini-5-neon-low\tGemini 5 Neon (Low)\ngemini-5-neon-medium\tGemini 5 Neon (Medium)\n"), parseUsage(usage()));
    expect(models).toMatchObject([{ value: "gemini-neon", resolvedModel: "gemini-5-neon", supportedEffortLevels: ["low", "medium"], antigravity: { group: "unknown" } }]);
  });

  it("places a model whose listed name leaves out the version the usage report gives it, as agy 1.5.32 has reported", () => {
    const listed = parseModelList(MODELS.replace(/Gemini 4 /g, "Gemini "));
    expect(antigravityModels(listed, parseUsage(usage())).map(model => [model.value, model.antigravity?.group])).toEqual([
      ["gemini-neon", "gemini"], ["gemini-carbon", "gemini"], ["gemini-hydrogen", "gemini"], ["claude-opus", "claude_gpt"], ["claude-sonnet", "claude_gpt"],
    ]);
    // The scope of each limit follows the same placing, so the Gemini limits count for Gemini Neon (AC-LIMIT-02).
    expect(antigravityLimits(parseUsage(usage())!, antigravityModels(listed, parseUsage(usage()))).find(limit => limit.id === "gemini-weekly")?.models).toContain("gemini-neon");
  });

  it("lists a model no group names last, under Limits unknown, and an account charged separately with no headings", () => {
    const listed = parseModelList(`${MODELS}gpt-7-astra-high\tGPT 7 Astra (High)\n`);
    const placed = antigravityModels(listed, parseUsage(usage()));
    expect(placed.at(-1)).toMatchObject({ value: "gpt-astra", antigravity: { group: "unknown" } });
    expect(antigravityModels(listed, null).every(model => model.antigravity?.group === null)).toBe(true);
    // A usage report Kiln couldn't read places nothing in a pair of limits.
    expect(antigravityModels(listed, undefined).every(model => model.antigravity?.group === "unknown")).toBe(true);
  });

  it("leaves out a custom model, whose ID is its name", () => {
    expect(antigravityModels(parseModelList("my-model\tmy-model\n"), parseUsage(usage()))).toEqual([]);
  });
});

describe("where a new Antigravity choice starts (AC-CHOOSE-04)", () => {
  const entries = antigravityModels(parseModelList(MODELS), parseUsage(usage()));
  it("starts on Gemini Neon at high, else Gemini Hydrogen at high, else the first model listed", () => {
    expect(antigravityStart(entries)).toEqual({ family: "gemini-neon", effort: "high" });
    expect(antigravityStart(entries.filter(one => one.value !== "gemini-neon"))).toEqual({ family: "gemini-hydrogen", effort: "high" });
    expect(antigravityStart(entries.filter(one => !["gemini-neon", "gemini-hydrogen"].includes(one.value)))).toEqual({ family: "gemini-carbon", effort: "high" });
    expect(antigravityStart([{ value: "gpt-astra", supportedEffortLevels: ["low"] }])).toEqual({ family: "gpt-astra", effort: "low" });
    expect(antigravityStart([])).toBeUndefined();
  });
});

describe("the account's limits (AC-LIMIT-01)", () => {
  const entries = antigravityModels(parseModelList(MODELS), parseUsage(usage()));
  it("reads each limit's percent used from what remains, its reset when Antigravity gives one, and the models its group covers", () => {
    const limits = antigravityLimits(parseUsage(usage())!, entries);
    expect(limits.map(limit => [limit.label, limit.kind, limit.percent, limit.resetsAt])).toEqual([
      ["5-hour · Gemini", "antigravity_gemini_5h", 95, "2026-12-17T21:29:29Z"],
      ["Weekly · Gemini", "antigravity_gemini_weekly", 38, "2026-12-24T16:29:29Z"],
      ["Weekly · Claude and GPT", "antigravity_claude_gpt_weekly", 12, undefined],
    ]);
    expect(limits[0]!.models).toEqual(expect.arrayContaining(["gemini-neon", "gemini-4-neon", "gemini-hydrogen", "gemini-4-hydrogen"]));
    expect(limits[0]!.models).not.toContain("claude-opus");
    expect(limits[2]!.models).toEqual(["claude-opus", "claude-opus-5-5", "claude-sonnet", "claude-sonnet-5-5"]);
  });

  it("reads a limit listed without a usable fraction as Unknown, never as a figure", () => {
    for (const fraction of [null, "half", -1, 2]) expect(antigravityLimits(parseUsage(usage(fraction))!, entries).find(limit => limit.id === "gemini-5h")).not.toHaveProperty("percent");
  });

  it("shows a figure whole and never rounded up, so 95% is reached only at 95", () => {
    expect(percentUsed(0.05)).toBe(95);
    expect(percentUsed(0.0042)).toBe(99.58);
    expect(shownPercent(percentUsed(0.0042))).toBe(99);
    expect(shownPercent(94.99)).toBe(94);
    expect(shownPercent(percentUsed(0))).toBe(100);
  });

  it("refuses a reply that isn't the usage report", () => {
    expect(parseUsage("not json")).toBeUndefined();
    expect(parseUsage(JSON.stringify({ num_turns: 0, command: { name: "config", data: {} } }))).toBeUndefined();
  });
});

describe("how the account pays (AC-BILL-03)", () => {
  const reply = (config: object, extra: object = {}) => JSON.stringify({ status: "SUCCESS", num_turns: 0, command: { name: "config", data: { config } }, ...extra });

  it("reads AI credits as on, off, or unknown when the setting is missing, never off", () => {
    expect(parseConfig(reply({ useG1Credits: true, toolPermission: "request-review" }))).toEqual({ aiCredits: "on", toolPermission: "request-review" });
    expect(parseConfig(reply({ useG1Credits: false, gcp: null, modelProvider: "" }))).toEqual({ aiCredits: "off" });
    expect(parseConfig(reply({}))).toEqual({ aiCredits: "unknown" });
    expect(parseConfig(reply({ modelProvider: "gemini-api-key", gcp: { project: "acme-builds", location: "us-central1" } }))).toEqual({ aiCredits: "unknown", modelProvider: "gemini-api-key", project: "acme-builds", location: "us-central1" });
  });

  it("never reads a reply that ran a prompt: one that used a turn, or named another command", () => {
    expect(parseConfig(reply({ useG1Credits: true }, { num_turns: 1 }))).toBeUndefined();
    expect(commandReply(reply({}), "skills")).toBeUndefined();
    expect(commandReply("plain text", "config")).toBeUndefined();
  });

  it("reads the signed-in email and sign-in method from the read's log, the last one when there are several", () => {
    const log = "I applyAuthResult: email=, authMethod=consumer\nI applyAuthResult: email=sam@example.com, authMethod=consumer, quotaProject=\n";
    expect(parseSignIn(log)).toEqual({ email: "sam@example.com", authMethod: "consumer" });
    expect(parseSignIn("nothing here")).toEqual({});
  });

  it("reads why the terminal sandbox can't run from the read's log, without the fix agy adds, and nothing when the log doesn't say", () => {
    // Recorded from agy 1.6.4 on Ubuntu 24.04.
    const line = "W1227 15:51:08.058556       1 store.go:34] Terminal sandbox unavailable: AppArmor restricts unprivileged user namespaces (kernel.apparmor_restrict_unprivileged_userns = 1; fix: sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0 or add an AppArmor profile granting userns)";
    expect(parseSandboxProblem(`I other\n${line}\nI applyAuthResult: email=sam@example.com, authMethod=consumer\n`)).toBe("AppArmor restricts unprivileged user namespaces");
    expect(parseSandboxProblem("W1227 store.go:34] Terminal sandbox unavailable: no reason in brackets\nI next line\n")).toBe("no reason in brackets");
    expect(parseSandboxProblem("I applyAuthResult: email=sam@example.com, authMethod=consumer\n")).toBeUndefined();
  });

  it("takes the first matching row of how the account pays", () => {
    const off = { aiCredits: "off" as const };
    expect(accountKindOf({ authMethod: "consumer", email: "sam@example.com", tier: "g1-ultra-lite-tier", metered: true, config: off })).toBe("personal");
    expect(accountKindOf({ authMethod: "consumer", email: "sam@gmail.com", tier: "free-tier", metered: true, config: off })).toBe("personal");
    // A free tier on another address could be a Workspace account's starter quota.
    expect(accountKindOf({ authMethod: "consumer", email: "sam@acme.example", tier: "free-tier", metered: true, config: off })).toBe("unidentified");
    expect(accountKindOf({ authMethod: "gemini-api-key", metered: false, config: off })).toBe("api_key");
    // A Cloud sign-in with a project is a Cloud project only once the plan read answered with no license tier (AC-BILL-01).
    const cloud = { authMethod: "agent-platform", metered: false, config: { ...off, project: "acme-builds" } };
    expect(accountKindOf({ ...cloud, tierRead: true })).toBe("cloud_project");
    // A license tier there is Gemini Enterprise, and a read that failed could be: neither is used as a Cloud project.
    expect(accountKindOf({ ...cloud, tierRead: true, tier: "standard-tier" })).toBe("unidentified");
    expect(accountKindOf(cloud)).toBe("unidentified");
    // A Google sign-in with no metered limit is a Workspace seat or Workspace Pay-As-You-Go, whatever its tier or address (ACCT-001).
    expect(accountKindOf({ authMethod: "consumer", email: "sam@acme.example", tier: "g1-pro-tier", tierRead: true, metered: false, config: off })).toBe("unidentified");
    expect(accountKindOf({ authMethod: "consumer", email: "sam@gmail.com", tier: "g1-pro-tier", tierRead: true, metered: false, config: off })).toBe("unidentified");
    expect(accountKindOf({ authMethod: "consumer", email: "sam@gmail.com", tier: "free-tier", tierRead: true, metered: false, config: off })).toBe("unidentified");
    // A plan read that failed leaves a Google sign-in not identified.
    expect(accountKindOf({ authMethod: "consumer", email: "sam@example.com", metered: true, config: off })).toBe("unidentified");
    expect(accountKindOf({ authMethod: "consumer", email: "sam@example.com", tier: "g1-pro-tier", metered: true, config: off, env: { GOOGLE_GEMINI_BASE_URL: "https://proxy.example" } })).toBe("unidentified");
    expect(accountKindOf({ authMethod: "adc", metered: false, config: off, env: { AGY_ADC_AUTH: "1" } })).toBe("unidentified");
  });
});

describe("the skills Antigravity loads (AC-READY-02)", () => {
  it("reads each skill's name and path from the command's own reply", () => {
    const reply = JSON.stringify({ num_turns: 0, command: { name: "skills", data: { skills: [{ name: "implement-from-requirements", path: "/w/.agents/skills/implement-from-requirements/SKILL.md", builtin: false }, { bad: true }] } } });
    expect(parseSkills(reply)).toEqual([{ name: "implement-from-requirements", path: "/w/.agents/skills/implement-from-requirements/SKILL.md" }]);
    expect(parseSkills(JSON.stringify({ num_turns: 2, command: { name: "skills", data: { skills: [] } } }))).toBeUndefined();
  });
});
