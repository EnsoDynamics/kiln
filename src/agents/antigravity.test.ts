// The `agy` commands behind a reading, run against a stand-in `agy` (Kiln Antigravity CLI
// technical design, "One reading"; AC-LIMIT-01, AC-READY-01, AC-READY-02, AC-BILL-03, AC-RUN-04).
// The stand-in answers with the recorded shapes of `agy` 1.5.32's output and logs each run.

import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANTIGRAVITY_NOT_SIGNED_IN, missingSkillProblem, readAntigravity, readPlan, readSkills, SETTINGS_UNREAD, STRICT_TOOL_PERMISSION, tooOldProblem } from "./antigravity.js";
import { METHOD_SKILLS } from "./codex-metadata.js";
import { AgentInfo } from "./metadata.js";

const folders: string[] = [];
const infos: AgentInfo[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  for (const info of infos.splice(0)) info.close();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const command = (name: string, data: unknown) => JSON.stringify({ num_turns: 0, command: { name, data } });
const CONFIG = command("config", { config: { useG1Credits: false, toolPermission: "request-review" } });
const SKILLS = command("skills", { skills: [...METHOD_SKILLS, "using-the-enso-method"].map(name => ({ name, path: `/skills/${name}/SKILL.md` })) });
/** `agy usage --json` as Google AI Ultra reported it on 2026-12-17, with some of each limit used. */
const USAGE = JSON.stringify({ num_turns: 0, command: { name: "usage", data: { groups: [
  { name: "Gemini Models", description: "Models within this group: Gemini 4 Neon, Gemini 4 Carbon", buckets: [
    { id: "gemini-weekly", window: "weekly", remaining_fraction: 0.62, reset_time: "2026-12-24T16:29:29Z" }, { id: "gemini-5h", window: "5h", remaining_fraction: 0.294, reset_time: "2026-12-17T21:29:29Z" }] },
  { name: "Claude and GPT models", description: "Models within this group: Claude Opus 5.5", buckets: [
    { id: "3p-weekly", window: "weekly", remaining_fraction: 0.88 }, { id: "3p-5h", window: "5h", remaining_fraction: 1 }] },
] } } });
const MODELS = "Fetching available models...\ngemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-neon-medium\tGemini 4 Neon (Medium)\nclaude-opus-5-5-high\tClaude Opus 5.5 (High)\n";

interface StandIn {
  version?: string; models?: string; signedOut?: boolean; config?: string; usage?: string; skills?: string;
  /** The `/config` log's sign-in line, or none. */
  signIn?: { email: string; authMethod: string };
  /** A plan read keeps writing into its --gemini-dir from its start until 400 ms after it is told to stop, as agy 1.5.32 was seen to do. */
  writesWhileClosing?: boolean;
  /** The plan `session/new` gives; `null` opens the session with no tier; without either, `acp` exits at once. */
  tier?: { name: string; id?: string } | null | undefined;
  /** `session/new` is refused with this error code. */
  refusesSession?: number;
}

/** A stand-in `agy` that answers as `facts` say and logs each run's arguments and hooks setting. */
function standIn(facts: StandIn = {}): { executable: string; runs: () => { args: string[]; hooks?: string }[]; set: (change: StandIn) => void } {
  const folder = mkdtempSync(join(tmpdir(), "agy-stand-in-"));
  folders.push(folder);
  const executable = join(folder, "agy");
  const set = (change: StandIn) => writeFileSync(join(folder, "facts.json"), JSON.stringify({ version: "1.5.32", models: MODELS, config: CONFIG, usage: USAGE, skills: SKILLS, ...facts, ...change }));
  set({});
  writeFileSync(executable, `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path");
const folder = ${JSON.stringify(folder)};
const facts = JSON.parse(fs.readFileSync(path.join(folder, "facts.json"), "utf8"));
const args = process.argv.slice(2);
fs.appendFileSync(path.join(folder, "runs.jsonl"), JSON.stringify({ args, hooks: process.env.CMUX_ANTIGRAVITY_HOOKS_DISABLED }) + "\\n");
const say = text => process.stdout.write(text + "\\n");
if (args[0] === "--version") say(facts.version);
else if (args[0] === "models") { if (facts.signedOut) { process.stderr.write("Please sign in to use Antigravity CLI.\\n"); process.exit(1); } process.stdout.write(facts.models); }
else if (args[0] === "usage") say(facts.usage);
else if (args[0] === "-p" && args[1] === "/config") {
  const log = args[args.indexOf("--log-file") + 1];
  if (facts.signIn) fs.writeFileSync(log, "I applyAuthResult: email=" + facts.signIn.email + ", authMethod=" + facts.signIn.authMethod + "\\n");
  say(facts.config);
}
else if (args[0] === "-p" && args[1] === "/skills") say(facts.skills);
else if (args[0] === "acp") {
  if (facts.tier === undefined && !facts.refusesSession) process.exit(3);
  if (facts.writesWhileClosing) {
    const dir = args[args.indexOf("--gemini-dir") + 1];
    let n = 0;
    setInterval(() => { for (let i = 0; i < 50; i++) { try { fs.mkdirSync(path.join(dir, "cache", String(n % 20)), { recursive: true }); fs.writeFileSync(path.join(dir, "cache", String(n % 20), "f-" + n++), "x"); } catch {} } }, 1);
    const closing = () => setTimeout(() => process.exit(0), 400);
    process.stdin.on("end", closing); process.on("SIGTERM", closing);
  }
  require("node:readline").createInterface({ input: process.stdin }).on("line", line => {
    const message = JSON.parse(line);
    if (message.method === "session/new" && facts.refusesSession) { say(JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: facts.refusesSession, message: "refused" } })); return; }
    const result = message.method === "session/new" ? { sessionId: "s1", ...(facts.tier ? { _meta: { antigravity: { tier: facts.tier } } } : {}) } : {};
    say(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
  });
}
`);
  chmodSync(executable, 0o755);
  return {
    executable, set,
    runs: () => existsSync(join(folder, "runs.jsonl")) ? readFileSync(join(folder, "runs.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line) as { args: string[]; hooks?: string }) : [],
  };
}

const signal = () => new AbortController().signal;
const promptedCalls = (agy: ReturnType<typeof standIn>) => agy.runs().filter(run => run.args[0] === "-p").map(run => run.args[1]);
// A second Kiln reading can legitimately have an active folder in the OS temp
// directory. Check every file left in this reading's private temporary directory.
function readingTempDirectory(): string {
  const root = mkdtempSync(join(tmpdir(), "agy-reading-"));
  folders.push(root);
  vi.stubEnv(process.platform === "win32" ? "TEMP" : "TMPDIR", root);
  expect(tmpdir()).toBe(root);
  return root;
}

it("names none of Antigravity's sign-in credential files or keychain entries anywhere in Kiln's program, so it can't open them (AC-RUN-04)", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const sources = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(one => one.isFile() && /\.(ts|mjs|js)$/.test(one.name) && !/\.test\.ts$/.test(one.name) && !join(one.parentPath, one.name).includes(`${join("src", "test-support")}`))
    .map(one => join(one.parentPath, one.name));
  expect(sources.length).toBeGreaterThan(100);
  const naming = sources.filter(file => /oauth_creds|google_accounts\.json|find-generic-password|keytar|antigravity-cli[/\\]credentials/i.test(readFileSync(file, "utf8")));
  expect(naming).toEqual([]);
});

describe("one reading", () => {
  it("reads a Google AI plan's four limits, its plan from a private ACP session, and leaves no folder behind (AC-LIMIT-01, AC-BILL-03, AC-RUN-04)", async () => {
    const agy = standIn({ signIn: { email: "sam@example.com", authMethod: "consumer" }, tier: { name: "Google AI Ultra", id: "g1-ultra-lite-tier" } });
    const directory = readingTempDirectory();
    const reading = await readAntigravity(agy.executable, tmpdir(), process.env, signal());
    expect(reading).toMatchObject({ installed: true, version: "1.5.32", email: "sam@example.com", authMethod: "consumer", plan: "Google AI Ultra", tier: "g1-ultra-lite-tier", accountKind: "personal", config: { aiCredits: "off" } });
    expect(reading.limits?.map(limit => [limit.label, limit.percent, limit.resetsAt])).toEqual([
      ["5-hour · Gemini", 70.6, "2026-12-17T21:29:29Z"], ["Weekly · Gemini", 38, "2026-12-24T16:29:29Z"], ["5-hour · Claude and GPT", 0, undefined], ["Weekly · Claude and GPT", 12, undefined],
    ]);
    // The ACP session runs in a private folder, never the person's own Antigravity folder, and the reading deletes it.
    const acp = agy.runs().find(run => run.args[0] === "acp")!;
    expect(acp.args[1]).toBe("--gemini-dir");
    expect(acp.args[2]!.startsWith(join(tmpdir(), "kiln-agy-plan-"))).toBe(true);
    expect(readdirSync(directory)).toEqual([]);
  });

  it("doesn't identify a Google sign-in whose usage report has no metered limit, as a Workspace seat's shared pool reports (AC-BILL-01, ACCT-001)", async () => {
    const workspace = JSON.stringify({ num_turns: 0, command: { name: "usage", data: { groups: [
      { name: "Gemini Models", description: "Models within this group: Gemini 4 Neon", buckets: [] }, { name: "Claude and GPT models", description: "Models within this group: Claude Opus 5.5", buckets: [] }] } } });
    const agy = standIn({ signIn: { email: "sam@acme-shop.dev", authMethod: "consumer" }, tier: { name: "Google AI Pro", id: "g1-pro-tier" }, usage: workspace });
    expect(await readAntigravity(agy.executable, tmpdir(), process.env, signal())).toMatchObject({ email: "sam@acme-shop.dev", tier: "g1-pro-tier", accountKind: "unidentified" });
    // The same account with its metered limits is personal: only the limits differ.
    agy.set({ usage: USAGE });
    expect(await readAntigravity(agy.executable, tmpdir(), process.env, signal())).toMatchObject({ accountKind: "personal" });
  });

  it("is not signed in when `agy models` asks for a sign-in, and runs nothing after it (AC-READY-01)", async () => {
    const agy = standIn({ signedOut: true });
    expect(await readAntigravity(agy.executable, tmpdir(), process.env, signal())).toMatchObject({ installed: true, signedOut: true, problem: ANTIGRAVITY_NOT_SIGNED_IN });
    expect(agy.runs().map(run => run.args[0])).toEqual(["--version", "models"]);
  });

  describe("a Google Cloud sign-in with a Cloud project set (AC-BILL-01)", () => {
    const cloud = { signIn: { email: "sam@acme-shop.dev", authMethod: "agent-platform" }, config: command("config", { config: { gcp: { project: "acme-shop-ai", location: "us-central1" }, toolPermission: "request-review" } }) };
    const read = async (facts: StandIn) => { const agy = standIn({ ...cloud, ...facts }); return { reading: await readAntigravity(agy.executable, tmpdir(), process.env, signal()), agy }; };

    it("is a Cloud project once its plan read answers with no license tier, and lists its models with no limits", async () => {
      const { reading, agy } = await read({ tier: null });
      expect(reading).toMatchObject({ accountKind: "cloud_project", tierRead: true, config: { project: "acme-shop-ai", location: "us-central1" } });
      expect(reading.tier).toBeUndefined();
      expect(reading.limits).toBeUndefined();
      expect(reading.models?.every(model => model.antigravity?.group === null)).toBe(true);
      // The license tier comes from the same private ACP session a Google sign-in's plan does.
      expect(agy.runs().filter(run => run.args[0] === "acp").map(run => run.args[1])).toEqual(["--gemini-dir"]);
    });

    it("isn't one when the read gives a license tier, as Gemini Enterprise has: the account is not identified", async () => {
      const { reading } = await read({ tier: { name: "Gemini Enterprise", id: "standard-tier" } });
      expect(reading).toMatchObject({ accountKind: "unidentified", tier: "standard-tier", plan: "Gemini Enterprise", tierRead: true });
    });

    it.each([["exits before answering", {}], ["refuses the session", { refusesSession: -32603 }], ["names a tier with no id", { tier: { name: "Gemini Enterprise" } }]] as [string, StandIn][])("isn't one when the plan read %s, since Kiln can't tell it has no license", async (_name, facts) => {
      const { reading } = await read(facts);
      expect(reading.accountKind).toBe("unidentified");
      expect(reading.tierRead).toBeUndefined();
    });
  });

  it("is too old below Antigravity CLI 1.5.32, and runs nothing after the version (AC-READY-02)", async () => {
    const agy = standIn({ version: "1.4.0" });
    expect(await readAntigravity(agy.executable, tmpdir(), process.env, signal())).toMatchObject({ tooOld: true, problem: tooOldProblem("1.4.0") });
    expect(agy.runs()).toHaveLength(1);
  });
});

describe("an `agy -p` command that comes back as something other than that command", () => {
  it("isn't run again until the installed version changes, and what it gives reads as unknown", async () => {
    const agy = standIn({ config: JSON.stringify({ num_turns: 1, result: "I can help with your config." }) });
    expect((await readAntigravity(agy.executable, tmpdir(), process.env, signal())).config).toBeUndefined();
    expect((await readAntigravity(agy.executable, tmpdir(), process.env, signal())).config).toBeUndefined();
    expect(promptedCalls(agy)).toEqual(["/config"]);
    agy.set({ version: "1.5.33" });
    await readAntigravity(agy.executable, tmpdir(), process.env, signal());
    expect(promptedCalls(agy)).toEqual(["/config", "/config"]);
  });

  it("is run on every reading while it comes back as the command", async () => {
    const agy = standIn();
    const reading = await readAntigravity(agy.executable, tmpdir(), process.env, signal());
    await readAntigravity(agy.executable, tmpdir(), process.env, signal());
    expect(reading.config).toEqual({ aiCredits: "off", toolPermission: "request-review" });
    expect(promptedCalls(agy)).toEqual(["/config", "/config"]);
  });

  it("holds for /skills the same way", async () => {
    const agy = standIn({ skills: JSON.stringify({ num_turns: 1, result: "Here are some skills" }) });
    expect(await readSkills(agy.executable, "1.5.32", tmpdir(), process.env, signal())).toBeUndefined();
    expect(await readSkills(agy.executable, "1.5.32", tmpdir(), process.env, signal())).toBeUndefined();
    expect(promptedCalls(agy)).toEqual(["/skills"]);
  });
});

describe("Antigravity CLI's readiness (AC-READY-02, AC-RUN-04)", () => {
  async function blockers(facts: StandIn): Promise<{ blockers: string[]; hooks: (string | undefined)[]; cwd: string }> {
    const agy = standIn(facts);
    const cwd = mkdtempSync(join(tmpdir(), "agy-work-"));
    folders.push(cwd);
    const info = new AgentInfo({ agentId: "antigravity", executable: { claude: "claude", antigravity: agy.executable }, cwd, claudeCwd: cwd, env: process.env });
    infos.push(info);
    await info.refresh();
    return { blockers: info.state.blockers, hooks: [...new Set(agy.runs().map(run => run.hooks))], cwd };
  }

  it("is ready with every method skill loaded, and every `agy` it runs carries the setting that keeps cmux's wrapper out", async () => {
    expect(await blockers({})).toMatchObject({ blockers: [], hooks: ["1"] });
  });

  it("explains how to fix strict tool permissions", async () => {
    expect((await blockers({ config: command("config", { config: { toolPermission: "strict" } }) })).blockers).toEqual([STRICT_TOOL_PERMISSION]);
  });

  it("names the missing skill and the folder where it is needed", async () => {
    const one = METHOD_SKILLS[0]!;
    const missing = await blockers({ skills: command("skills", { skills: METHOD_SKILLS.slice(1).map(name => ({ name, path: `/skills/${name}/SKILL.md` })) }) });
    expect(missing.blockers).toEqual([missingSkillProblem(one, missing.cwd)]);
  });

  it("explains how to retry an unreadable skills list", async () => {
    expect((await blockers({ skills: "{}" })).blockers).toEqual([expect.stringMatching(/^Kiln couldn't read the skills Antigravity CLI loads in .*Press Refresh in the Accounts card\.$/)]);
  });

  it("names the required upgrade for an old CLI", async () => {
    expect((await blockers({ version: "1.4.0" })).blockers).toEqual([tooOldProblem("1.4.0")]);
  });

  it("gives the sign-in command when signed out", async () => {
    expect((await blockers({ signedOut: true })).blockers).toEqual([ANTIGRAVITY_NOT_SIGNED_IN]);
    // The sentence the requirements give (AC-READY-01, AC-READY-02), not only the code's own constant.
    expect(ANTIGRAVITY_NOT_SIGNED_IN).toBe("Not signed in. Run agy login in a terminal, then press Refresh in the Accounts card.");
  });

  it("isn't ready while `/config` can't be read, even on an account that still reads as personal: Tool Permission is unchecked", async () => {
    const personal = { signIn: { email: "sam@gmail.com", authMethod: "consumer" }, tier: { name: "Google AI Pro", id: "g1-pro-tier" } };
    const agy = standIn({ ...personal, config: "not the command's reply" });
    const info = new AgentInfo({ agentId: "antigravity", executable: { claude: "claude", antigravity: agy.executable }, cwd: tmpdir(), claudeCwd: tmpdir(), env: process.env });
    infos.push(info);
    await info.refresh();
    expect(info.state.account).toMatchObject({ accountKind: "personal", plan: "Google AI Pro" });
    expect(info.state.blockers).toEqual([SETTINGS_UNREAD]);
    expect(SETTINGS_UNREAD).toMatch(/Press Refresh in the Accounts card\.$/);
  });
});

it("keeps an identified account's plan when a later plan read fails, for the same email and sign-in method only (technical design, \"How the account pays\")", async () => {
  const sam = { email: "sam@gmail.com", authMethod: "consumer" };
  const agy = standIn({ signIn: sam, tier: { name: "Google AI Pro", id: "g1-pro-tier" } });
  const info = new AgentInfo({ agentId: "antigravity", executable: { claude: "claude", antigravity: agy.executable }, cwd: tmpdir(), claudeCwd: tmpdir(), env: process.env });
  infos.push(info);
  await info.refresh();
  expect(info.state.account).toMatchObject({ accountKind: "personal", plan: "Google AI Pro", email: "sam@gmail.com" });
  // The billing check shares this reading, with the tier the account doesn't keep.
  expect(await info.readAntigravityAccount()).toMatchObject({ tier: "g1-pro-tier", accountKind: "personal" });
  agy.set({ tier: undefined });
  await info.refresh();
  expect(info.state.account).toMatchObject({ accountKind: "personal", plan: "Google AI Pro", email: "sam@gmail.com" });
  agy.set({ tier: undefined, signIn: { ...sam, email: "alex@gmail.com" } });
  await info.refresh();
  expect(info.state.account).toMatchObject({ accountKind: "unidentified", email: "alex@gmail.com" });
  expect(info.state.account?.plan).toBeUndefined();
});

it("reads the plan, and leaves no folder behind, when `agy acp` writes into its folder while it shuts down (AC-LIMIT-01, AC-BILL-01)", async () => {
  const agy = standIn({ writesWhileClosing: true, signIn: { email: "sam@example.com", authMethod: "consumer" }, tier: { name: "Google AI Ultra", id: "g1-ultra-lite-tier" } });
  const directory = readingTempDirectory();
  const reading = await readAntigravity(agy.executable, tmpdir(), process.env, signal());
  expect(reading).toMatchObject({ plan: "Google AI Ultra", accountKind: "personal" });
  expect(readdirSync(directory)).toEqual([]);
});

it("reads no plan, and doesn't fail, when `agy acp` exits before it is asked anything", async () => {
  const agy = standIn();
  expect(await readPlan(agy.executable, tmpdir(), process.env, signal())).toBeUndefined();
});
