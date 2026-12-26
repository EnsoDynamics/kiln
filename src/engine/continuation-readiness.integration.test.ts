import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";


import { createCometContinuation, COMET_DIRECTORY, cometPhase } from "../test-support/comet-continuation-fixture.js";
import { createGithubOrigin, createRepository, git } from "../test-support/git-repositories.js";
import type { Harness } from "../test-support/engine-harness.js";
import { recordedPullRequest } from "../test-support/recorded-pull-requests.js";
import { formatDecisionLine } from "../underway-output.js";
import { terminalColors } from "../terminal-output.js";
import { readContinuationProposal } from "./continuation-readiness.js";
let h: Harness;
afterEach(async () => { await h?.cleanup(); });
it("binds a stable integrated offer, and changes identity when a base or the branch it is for moves, but not when another setting does", async () => {
  const f = await createCometContinuation(); h = f.h; f.integrate();
  const first = await h.engine.checkCompletedPlan();
  expect(first.status).toBe("available"); expect(first.result?.proposal).toMatchObject({ readiness: "ready", firstEligiblePhase: "9", added: Array.from({ length: 7 }, (_, i) => expect.objectContaining({ id: String(i + 9) })) });
  const proposal = first.result!.proposal!;
  expect(readContinuationProposal(h.stateDirectory, proposal.id)).toEqual(proposal);
  expect((await h.engine.checkCompletedPlan()).result?.proposal?.id).toBe(proposal.id);
  writeFileSync(join(h.repository, "base-movement.txt"), "current base moved\n");
  git(h.sandbox, h.repository, "add", "base-movement.txt"); git(h.sandbox, h.repository, "commit", "-qm", "test: move delivery base"); f.publish();
  const beforeSettings = (await h.engine.checkCompletedPlan()).result!.proposal!;
  expect(beforeSettings.id).not.toBe(proposal.id);
  // Every other setting can change while the offer is open (Kiln Follow Your Run UI AC-SETTINGS-01).
  h.engine.record.settings.keepAwake = !h.engine.record.settings.keepAwake; h.engine.record.settings.phasesRun = { max: 3 };
  expect((await h.engine.checkCompletedPlan()).result!.proposal!.id).toBe(beforeSettings.id);
  h.engine.record.settings.workspaceFolder = `${h.engine.record.settings.workspaceFolder}-moved`;
  const stale = await h.engine.continuationCommand("accept", { proposalId: beforeSettings.id, commandId: "stale-settings", executionId: h.engine.record.executionId, statusToken: h.engine.controlView().token });
  expect(stale).toMatchObject({ ok: false, status: 409, code: "proposal_changed" });
  expect(h.engine.record.completedPlanCheck!.result!.proposal!.id).not.toBe(beforeSettings.id);
  expect(h.engine.record.continuation).toBeUndefined();
  expect(h.claudeCalls()).toEqual([]);
});
it("keeps unavailable preparation blocked with exact recovery and no provider work", async () => {
  const f = await createCometContinuation(); h = f.h;
  f.write("phase-9-catalog.md", cometPhase(9) + `\n## Phase dependencies\n8.\n\n## Phase-specific notes\nFirst step: merge Phase 8. Merge the local branch \`missing\` at \`${f.externalRevision}\` into this phase's branch before building.\n\nVerify before building: run \`npm test\`.\n`);
  git(h.sandbox, h.repository, "add", COMET_DIRECTORY); git(h.sandbox, h.repository, "commit", "-qm", "test: preparation source"); f.publish();
  const check = await h.engine.checkCompletedPlan(); expect(check.status).toBe("blocked");
  expect(check.result?.proposal?.problems.join(" ")).toContain("restore source missing"); expect(check.result?.added).toHaveLength(7); expect(h.claudeCalls()).toEqual([]);
});

it.skipIf(process.platform !== "darwin")("offers seven phases with local preparation under Continue and requires the existing target grant for develop", async () => {
  const f = await createCometContinuation(); h = f.h;
  git(h.sandbox, h.repository, "checkout", "-q", "wt/catalog-accessibility");
  writeFileSync(join(h.repository, "package.json"), JSON.stringify({ scripts: { test: "node --version" } }));
  git(h.sandbox, h.repository, "add", "package.json"); git(h.sandbox, h.repository, "commit", "-qm", "test: catalog validation script");
  const revision = git(h.sandbox, h.repository, "rev-parse", "HEAD").trim();
  git(h.sandbox, h.repository, "checkout", "-q", "develop");
  const writePreparation = (destination: string, command = "npm test") => {
    f.write("phase-9-catalog.md", cometPhase(9) + `\n## Phase dependencies\n8.\n\n## Phase-specific notes\nFirst step: merge Phase 8. Merge the local branch \`wt/catalog-accessibility\` at \`${revision}\` into ${destination} before building.\n\nVerify before building: run \`${command}\`.\n`);
    git(h.sandbox, h.repository, "add", COMET_DIRECTORY); git(h.sandbox, h.repository, "commit", "-qm", "test: prepare catalog prerequisite"); f.publish();
  };
  writePreparation("this phase's branch");
  const ready = await h.engine.checkCompletedPlan();
  expect(ready.result?.proposal?.problems).toEqual([]);
  expect(ready.status).toBe("available");
  expect(ready.result?.proposal).toMatchObject({ readiness: "ready", firstEligiblePhase: "9", preparation: [{ authorization: "phase_preparation", sourceRevision: revision }], prerequisites: expect.arrayContaining([{ phaseId: "8", status: "preparation_available", evidence: expect.any(Array) }]) });
  expect(ready.result?.added).toHaveLength(7);
  const terminal = formatDecisionLine({ kind: "complete" }, h.engine, terminalColors({}, {}));
  expect(terminal).toContain("7 phases were added to this PRD after Kiln finished it: 9, 10, 11, 12, 13, 14, 15"); expect(terminal).toContain("Run kiln continue-with-phases to build them."); expect(terminal).not.toContain("Continue isn't available yet");
  expect(ready.result?.leaves?.find(row => row.id === "8")?.classification).toBe("externally_unverified");
  const { startLocalServer } = await import("../server/local-server.js");
  const { launchChrome } = await import("../test-support/headless-chrome.js");
  const server = await startLocalServer({ engine: h.engine, port: 0, folderName: "library-catalog", featureName: "Comet Library", token: h.engine.record.token });
  const chrome = await launchChrome();
  try {
    for (const width of [1200, 390]) {
      const page = await chrome.open(server.address, { width, height: 1000 });
      try {
        await page.waitFor("document.body.innerText.includes('Readiness: Ready') && document.body.innerText.includes('Continue authorizes this preparation.')");
        await page.waitFor("[...document.querySelectorAll('button')].some(b => b.textContent.includes('Check for new phases') && !b.disabled) && !document.body.innerText.includes('Showing earlier results.')");
        const text = await page.evaluate<string>("document.body.innerText");
        expect(text).toContain("First phase to run: Phase 9");
        expect(text).toContain("7 phases were added to this PRD after Kiln finished it");
        // The offer stands under the pull request, above the rest of what was delivered (Kiln Follow Your Run UI AC-KEEP-01).
        expect(text.indexOf("Earlier catalog delivery")).toBeLessThan(text.indexOf("Readiness: Ready"));
        expect(text.indexOf("Readiness: Ready")).toBeLessThan(text.indexOf("Closing audits"));
        expect(await page.evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe(true);
        writeFileSync(`/tmp/kiln-comet-readiness-${width}.png`, await page.screenshot());
      } finally { await page.close(); }
    }
  } finally { await chrome.close(); await server.close(); }
  writePreparation("this phase's branch", "./nonexistent-check");
  const missing = await h.engine.checkCompletedPlan();
  expect(missing.status).toBe("blocked"); expect(missing.result?.problems.join(" ")).toContain("missing, unsafe or not executable");
  expect(missing.result?.proposal?.prerequisites.find(row => row.phaseId === "8")?.status).toBe("blocked");
  writePreparation("branch `develop`");
  const blocked = await h.engine.checkCompletedPlan();
  expect(blocked.status).toBe("blocked"); expect(blocked.result?.problems.join(" ")).toContain("early-merge target grant");
  expect(h.claudeCalls()).toEqual([]);
});

it("does not mistake an earlier unmerged completion receipt for integrated prerequisite work", async () => {
  const f = await createCometContinuation(); h = f.h; f.integrate();
  git(h.sandbox, h.repository, "checkout", "-qb", "prior-unmerged");
  writeFileSync(join(h.repository, "unmerged.txt"), "earlier phase work\n");
  git(h.sandbox, h.repository, "add", "unmerged.txt"); git(h.sandbox, h.repository, "commit", "-qm", "test: earlier unmerged work");
  const revision = git(h.sandbox, h.repository, "rev-parse", "HEAD").trim();
  git(h.sandbox, h.repository, "checkout", "-q", "develop");
  const { readBaseline, retainBaseline } = await import("./plan-reconciliation.js");
  const { id: _id, ...baseline } = readBaseline(h.stateDirectory, h.engine.record.planReconciliation!.baselineId!);
  void _id;
  baseline.completions["1"]!.revision = revision;
  h.engine.record.planReconciliation!.baselineId = retainBaseline(h.stateDirectory, baseline).id;
  // The delivery's confirmed merge would prove every phase its branch held, so it was closed without merging.
  h.setPullRequestViews({ "fictional/comet-library#12": recordedPullRequest("closed", { number: 12, base: "develop", url: "https://github.com/fictional/comet-library/pull/12" }) });
  const check = await h.engine.checkCompletedPlan({ press: true });
  expect(check.status).toBe("blocked"); expect(check.result?.problems.join(" ")).toContain("Pull request #12 in comet-library was closed without merging, so its work is not in develop.");
  expect(check.result?.proposal?.prerequisites.find(row => row.phaseId === "1")?.status).toBe("blocked");
  for (let id = 9; id <= 15; id++) git(h.sandbox, h.repository, "rm", `${COMET_DIRECTORY}/phase-${id}-catalog.md`);
  git(h.sandbox, h.repository, "commit", "-qm", "test: unchanged historical completion"); f.publish();
  expect((await h.engine.checkCompletedPlan()).status).toBe("unchanged");
});

// A continuation and a repository named by an address path that Kiln would ask about (find repositories anywhere AC-ASK-07).
const naming = (phase: string, addressPath: string) => { const [title, ...rest] = phase.split("\n"); return [title, "", `**Repositories:** ${addressPath}`, ...rest].join("\n"); };
const commitPlan = (f: Awaited<ReturnType<typeof createCometContinuation>>, message: string) => { git(f.h.sandbox, f.h.repository, "add", COMET_DIRECTORY); git(f.h.sandbox, f.h.repository, "commit", "-qm", message); f.publish(); };
it("leaves out of a continuation a later phase's address path that Kiln would ask about, for the stop before that phase to ask (find repositories anywhere AC-ASK-07)", async () => {
  const f = await createCometContinuation(); h = f.h; f.integrate();
  // The sandbox is the home folder, and nothing in it is a checkout of acme-labs/ledger.
  h.env.HOME = h.sandbox.root;
  f.write("phase-10-catalog.md", naming(cometPhase(10), "acme-labs/ledger") + "\n## Phase dependencies\n9.\n");
  commitPlan(f, "test: phase 10 names the ledger");
  const check = await h.engine.checkCompletedPlan();
  expect(check.result?.proposal?.problems).toEqual([]);
  expect(check.status).toBe("available");
  expect(check.result?.proposal?.repositories.map(repo => repo.name)).toEqual(["comet-library"]);
  // The questions that let Kiln merge still name it, without a branch (Kiln Follow Your Run UI AC-SETTINGS-04).
  expect(h.engine.mergeBranches().map(one => [one.label, one.target?.baseBranch])).toContainEqual(["ledger", undefined]);
});

it("names in the questions that let Kiln merge a repository only the new phases use whose base branch can't be told (Kiln Follow Your Run UI AC-SETTINGS-04)", async () => {
  const f = await createCometContinuation(); h = f.h; f.integrate();
  const origin = createGithubOrigin(h.sandbox, "fictional", "lending-api"); const repository = createRepository(h.sandbox, "lending-api", origin.url);
  h.env.GIT_SSH_COMMAND = h.sandbox.env.GIT_SSH_COMMAND;
  // Its default branch isn't there, nor any branch Kiln would take for one.
  git(h.sandbox, repository, "push", "-q", "origin", "develop:refs/heads/topic");
  f.write("phase-10-catalog.md", naming(cometPhase(10), "lending-api") + "\n## Phase dependencies\n9.\n");
  commitPlan(f, "test: phase 10 names the lending API");
  const check = await h.engine.checkCompletedPlan();
  expect(check.result?.proposal?.problems.join(" ")).toContain("Establish a configured delivery base for lending-api");
  expect(h.engine.mergeBranches().map(one => [one.label, one.target?.baseBranch])).toEqual([["comet-library", "develop"], ["lending-api", undefined]]);
});
it("keeps a continuation blocked on an address path Kiln would ask about when the first phase's preparation reads it (find repositories anywhere AC-ASK-07)", async () => {
  const f = await createCometContinuation(); h = f.h;
  h.env.HOME = h.sandbox.root;
  f.write("phase-9-catalog.md", naming(cometPhase(9), "acme-labs/ledger") + `\n## Phase dependencies\n8.\n\n## Phase-specific notes\nFirst step: merge Phase 8. In repository \`acme-labs/ledger\`, merge branch \`wt/catalog-accessibility\` at \`${f.externalRevision}\` into this phase's branch before building.\n`);
  commitPlan(f, "test: phase 9's preparation reads the ledger");
  const check = await h.engine.checkCompletedPlan();
  expect(check.status).toBe("blocked");
  expect(check.result?.proposal?.problems).toContain("Kiln couldn’t find a checkout of acme-labs/ledger. Check again once a checkout of it is where the search reaches.");
  expect(h.claudeCalls()).toEqual([]);
});
it("keeps a continuation blocked on an address path Kiln would ask about that a phase completed outside Kiln names (find repositories anywhere AC-ASK-07)", async () => {
  const f = await createCometContinuation(); h = f.h;
  h.env.HOME = h.sandbox.root;
  f.write("phase-8-catalog.md", naming(cometPhase(8, true), "acme-labs/ledger"));
  commitPlan(f, "test: phase 8, completed outside Kiln, names the ledger");
  // Phase 8's own branch holds another copy of it, so it is offered too; this is the offer from the base.
  h.engine.record.continuationStartFrom = { newFromBase: true };
  const check = await h.engine.checkCompletedPlan();
  expect(check.status).toBe("blocked");
  expect(check.result?.proposal?.problems).toContain("Phase 8: Kiln couldn’t find a checkout of acme-labs/ledger. Check again once a checkout of it is where the search reaches.");
  expect(h.claudeCalls()).toEqual([]);
});
