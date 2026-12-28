import { acceptFixtureWarning } from "./test-support/model-choices.js";
// `kiln run` with Phases run set to In parallel on a PRD across repositories (Kiln Parallel Phases
// AC-TREE-03, AC-TREE-04, AC-MERGE-01 to 03): a phase's own workspace of worktrees, a repository its
// session adds through the installed `kiln add-repository`, its work landed in each repository, and
// what the pages say while it runs and when a landing was left unfinished. Real git, every origin
// reached as github.com through an SSH stand-in, the stand-in claude and gh, and Chrome.

import { EventEmitter } from "node:events";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as auditWorkflow from "./audit/workflow.js";
import type { Snapshot } from "./engine/snapshot.js";
import { displayPath } from "./engine/worktree-setup.js";
import { runKilnCommand } from "./kiln-command.js";
import { readPrdRecord } from "./state/records.js";
import { prdStateDirectory, readJsonLines, stateRoot } from "./state/state-files.js";
import { waitFor, type ScenarioSession } from "./test-support/engine-harness.js";
import { FOLDER, PHASES, prdDirectoryFiles } from "./test-support/fixture-documents.js";
import { commitFiles, createGithubOrigin, createRepository, createSandbox, fixtureAgentPath, git, installKiln, installStandIns, type Sandbox } from "./test-support/git-repositories.js";
import { launchChrome } from "./test-support/headless-chrome.js";
import { reservePortRange } from "./test-support/os-ports.js";

const FEATURE = "feature/customer-returns";
let sandbox: Sandbox | undefined;
beforeEach(() => { vi.spyOn(auditWorkflow, "auditNext").mockResolvedValue("final_delivery"); });
afterEach(async () => { vi.restoreAllMocks(); await sandbox?.cleanup(); sandbox = undefined; });

const work = (repository: string, file: string) => [{ write: { repository, path: file, content: `${file}\n` } }, { commit: `feat: ${file}`, repository }];
/** The method's landing steps in one repository of the phase's workspace. */
const land = (repository: string) => ({ bash: `cd ${repository} && git fetch -q origin; if git rev-parse -q --verify origin/${FEATURE} >/dev/null; then git rebase -q origin/${FEATURE}; else git rebase -q ${FEATURE}; fi && git push -q origin HEAD:${FEATURE}` });
const close = [{ close: true }, { commit: "docs: close the phase", repository: "product" }];

it("gives each phase a workspace of its own, adds a repository to it, lands every repository, and says where unfinished work is", async () => {
  const box = sandbox = createSandbox();
  const productOrigin = createGithubOrigin(box, "acme", "product");
  const product = createRepository(box, "product", productOrigin.url);
  const files = prdDirectoryFiles();
  for (const name of Object.keys(PHASES)) delete files[name];
  for (const id of [1, 2]) files[`phase-${id}-part.md`] = `# Phase ${id}: Part ${id}\n\n**Repositories:** returns-api\n\n## Acceptance criteria covered\nAC-RET-01\n\n## Phase dependencies\n${id === 1 ? "None" : "1"}\n`;
  commitFiles(box, product, `docs/prds/${FOLDER}`, files);
  git(box, product, "push", "-q", "origin", "develop");
  const bare: Record<string, string> = { product: productOrigin.bare };
  for (const name of ["returns-api", "notifications"]) {
    const origin = createGithubOrigin(box, "acme", name);
    git(box, createRepository(box, name, origin.url), "push", "-q", "origin", "develop", "develop:refs/heads/release");
    bare[name] = origin.bare;
  }
  const bin = join(box.root, "bin");
  installStandIns(bin);
  installKiln(bin);
  const scenarioPath = join(box.root, "scenario.json");
  const ghStatePath = join(box.root, "gh-state.json");
  const hold = join(box.root, "hold");
  const sessions: ScenarioSession[] = [
    { actions: [
      { skill: "enso-method:implement-from-requirements" },
      { addRepository: "notifications" },
      { touch: `${hold}.here` }, { waitForFile: hold },
      ...work("notifications", "src/email.ts"), ...work("returns-api", "src/intake.ts"), ...close,
      land("notifications"), land("returns-api"), land("product"),
      { result: "Phase 1 landed." },
    ] },
    { actions: [...work("returns-api", "src/credit.ts"), ...close, land("product"), { result: "Phase 2: returns-api still has to land." }] },
    { actions: [land("returns-api"), { result: "Landed." }] },
    { actions: [{ openPullRequest: { number: 12, repository: "product" } }, { openPullRequest: { number: 57, repository: "returns-api" } }, { openPullRequest: { number: 9, repository: "notifications" } }, { result: "Opened three." }] },
  ];
  writeFileSync(scenarioPath, JSON.stringify({ sessions }));
  writeFileSync(ghStatePath, JSON.stringify({ pulls: [] }));
  const env: NodeJS.ProcessEnv = {
    ...Object.fromEntries(Object.entries(box.env).filter(([key]) => key.toUpperCase() !== "PATH")),
    PATH: fixtureAgentPath(box.env, bin), HOME: box.root, KILN_STANDIN_SCENARIO: scenarioPath, KILN_STANDIN_GH_STATE: ghStatePath,
    KILN_PORT_RANGE: await reservePortRange(), KILN_NO_BROWSER: "1",
  };
  const signals = new EventEmitter();
  let resolveAddress!: (address: string) => void;
  const serving = new Promise<string>(resolve => (resolveAddress = resolve));
  let output = "";
  const done = runKilnCommand(["run", `docs/prds/${FOLDER}/`], {
    cwd: product, env, signals, stdout: { write: (text: string) => (output += text) }, stderr: { write: (text: string) => (output += text) },
    openBrowser: async () => ({ kind: "opened" as const }), onServing: resolveAddress,
  });
  const address = await serving;
  const origin = new URL(address).origin;
  const token = /<meta name="kiln-token" content="([0-9a-f]+)">/.exec(await (await fetch(address)).text())![1]!;
  const api = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${origin}${path}`, { method, headers: { "X-Kiln-Token": token, Origin: origin, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  const snapshot = async () => (await api("GET", "/api/snapshot")).body as unknown as Snapshot;
  const record = () => readPrdRecord(prdStateDirectory(stateRoot(env), product, "product", `docs/prds/${FOLDER}`))!;
  const workspaces = join(box.root, ".worktrees");
  const own = (phase: number) => join(workspaces, `${FOLDER}-phase-${phase}`);
  const chrome = await launchChrome();
  try {
    await waitFor(async () => (await snapshot()).agents.every(agent => !agent.pending), 30_000);
    expect(await api("POST", "/api/settings", { phasesRun: { choice: "in_parallel" } })).toMatchObject({ status: 200 });
    expect(await api("POST", "/api/settings", { bases: { "returns-api": "release" } })).toMatchObject({ status: 200 });
    await acceptFixtureWarning(address, token);
    expect(await api("POST", "/api/start", { refinementConfirmed: true })).toEqual({ status: 200, body: { ok: true } });

    // Phase 1 runs in its own workspace and has added a repository to it and to the PRD's (AC-TREE-04).
    await waitFor(() => existsSync(`${hold}.here`), 40_000);
    expect(readJsonLines(`${scenarioPath}.add-repository.jsonl`)).toEqual([{
      name: "notifications", status: 0, stderr: "",
      stdout: `Added notifications at ~/.worktrees/${FOLDER}-phase-1/notifications, on wt/${FOLDER}-phase-1 from ${FEATURE}.\nRead its CLAUDE.md and AGENTS.md, if it has them, before you change it.\n`,
    }]);
    for (const name of ["product", "returns-api", "notifications"]) {
      expect(git(box, join(own(1), name), "branch", "--show-current").trim(), name).toBe(`wt/${FOLDER}-phase-1`);
      expect(git(box, join(workspaces, FOLDER, name), "branch", "--show-current").trim(), name).toBe(FEATURE);
    }
    const page = await chrome.open(address, { width: 1200, height: 1000 });
    const text = "document.body.innerText";
    await page.waitFor(`${text}.includes("Merge back")`);
    if (process.env.KILN_SHOTS) writeFileSync(join(process.env.KILN_SHOTS, "running.png"), await page.screenshot());
    writeFileSync(hold, "");

    // Phase 2 landed its Closed line and not its code, so it stops, naming the repository and its workspace (AC-MERGE-03).
    await waitFor(async () => (await snapshot()).needsYou !== undefined, 60_000);
    expect(existsSync(own(1))).toBe(false);
    const stop = (await snapshot()).needsYou!;
    expect(stop).toMatchObject({ phaseId: "2", workspace: { folder: displayPath(own(2)), branch: `wt/${FOLDER}-phase-2` } });
    const failing = stop.checks!.filter(check => !check.passed);
    expect(failing.map(check => check.name)).toEqual(["Merged back"]);
    expect(failing[0]!.facts).toEqual([expect.stringMatching(/^returns-api: [0-9a-f]{7} isn't in feature\/customer-returns on origin$/)]);
    await page.waitFor(`${text}.includes("on the branch wt/${FOLDER}-phase-2")`);
    // What marking it done would leave behind is said once that choice is offered (Kiln Follow Your Run UI AC-WAIVE-01).
    expect(await page.evaluate<string>(text)).not.toContain("done anyway");
    if (process.env.KILN_SHOTS) writeFileSync(join(process.env.KILN_SHOTS, "needs-you.png"), await page.screenshot());

    // Checked again, still not merged back: the page offers it, saying where the work stays and what goes without it (AC-WAIVE-02, AC-KEEP-01).
    expect(await api("POST", "/api/check-again", { target: stop.phaseRecovery!.target, intent: "verify" })).toMatchObject({ status: 200 });
    await page.waitFor(`${text}.includes("Mark phase 2 done anyway")`);
    expect(await page.evaluate<string>(text)).toContain("Marking it done keeps that workspace and starts the phases that wait for phase 2 with only the part of its work that is merged back.");
    const checked = (await snapshot()).needsYou!;
    expect(checked.markComplete).toMatchObject({ offered: true, sentence: [
      "Kiln passes over one check: Merged back.", "Part of phase 2’s work is merged back into the feature branch.",
      // Its Closed line landed, so only the commit that didn't is missing.
      "The rest stays in phase 2’s own folder and will be missing from the final pull request (1 commit).",
      "To finish it instead, resume phase 2.", "Kiln then runs the delivery audit.",
    ] });

    expect(await api("POST", "/api/resume", { target: checked.phaseRecovery!.target })).toMatchObject({ status: 200 });
    await waitFor(() => record().completedAt !== undefined, 60_000);
  } finally {
    await chrome.close();
    signals.emit("SIGINT");
    await done;
  }

  const calls = readJsonLines<{ cwd: string; prompt: string }>(`${scenarioPath}.calls.jsonl`);
  expect(calls.map(call => call.cwd)).toEqual([own(1), own(2), own(2), join(workspaces, FOLDER)]);
  expect(calls[0]!.prompt).toContain("Other phases of this PRD are being built beside this one, each in a workspace of its own.");
  expect(calls[0]!.prompt).toContain("Work by the method's rules for working beside another session");
  expect(calls[0]!.prompt).toContain("Stay inside this workspace and the PRD's worktrees listed below");
  expect(calls[0]!.prompt).toContain(`the PRD's worktree is \`${join(workspaces, FOLDER, "product")}\``);
  // Told the base branch chosen for each (Kiln Start the Build Repositories AC-SETUP-02).
  expect(calls[0]!.prompt).toContain(`base \`develop\` (the PRD's repository); the PRD's worktree is \`${join(workspaces, FOLDER, "product")}\``);
  expect(calls[0]!.prompt).toContain(`base \`release\`; the PRD's worktree is \`${join(workspaces, FOLDER, "returns-api")}\``);
  expect(calls[0]!.prompt).toContain(`commit to \`wt/${FOLDER}-phase-1\` and land it on \`${FEATURE}\` on origin without forcing, in each repository you change`);
  expect(calls[0]!.prompt).not.toContain("Work only in this Kiln workspace");
  expect(calls[0]!.prompt).not.toMatch(/\b(?:works?|runs?) alone\b/i);
  expect(calls[0]!.prompt).toContain(`Work in this phase's workspace, \`${own(1)}\``);
  expect(calls[0]!.prompt).toContain(join(own(1), "returns-api"));
  // The repository phase 1 added is in the PRD's workspace, so phase 2's own has it too.
  expect(calls[1]!.prompt).toContain(join(own(2), "notifications"));
  expect(calls[2]!.prompt).toContain("check the workspace first");
  expect(calls[2]!.prompt).toContain(`Other phases of this PRD are being built beside this one, so stay on \`wt/${FOLDER}-phase-2\` and land your work on \`${FEATURE}\` as the first message says. Everything in the first message still applies.`);
  expect(calls[2]!.prompt).not.toContain("Work only in this Kiln workspace");
  expect(calls[2]!.prompt).not.toContain("not parallel-session worktrees");
  expect(calls[2]!.prompt).not.toMatch(/\b(?:works?|runs?) alone\b/i);
  const tree = (name: string) => git(box, bare[name]!, "ls-tree", "-r", "--name-only", FEATURE);
  expect(tree("returns-api")).toContain("src/intake.ts");
  expect(tree("returns-api")).toContain("src/credit.ts");
  expect(tree("notifications")).toContain("src/email.ts");
  for (const phase of [1, 2]) expect(existsSync(own(phase)), `phase ${phase}'s workspace`).toBe(false);
  for (const name of ["product", "returns-api", "notifications"]) {
    expect(git(box, join(box.root, name), "branch", "--list", "wt/*").trim(), name).toBe("");
    // Nothing of a phase's own branch ever reached origin.
    expect(git(box, bare[name]!, "branch", "--list", "wt/*").trim(), name).toBe("");
  }
  expect(output).toContain("Started");
}, 180_000);
