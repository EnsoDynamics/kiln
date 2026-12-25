// Early merges on the page (Kiln Development Deployments AC-PERMIT-02 to 04, AC-DISPLAY-01 to 03;
// Kiln Follow Your Run UI AC-SETTINGS-01, AC-SETTINGS-04, AC-KEEP-01): the row on the Settings tab
// and the record beneath it, the request a stop makes, and what each merge came to.
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { documentsFoundSnapshot } from "../../../src/test-support/sample-snapshots.js";
import { sampleSettingsRows } from "../../../src/test-support/sample-tabs.js";
import EarlyMergeTarget from "../components/EarlyMergeTarget.svelte";

const TWO = [{ label: "pricing", target: { repository: "github.com/acme/pricing", baseBranch: "develop" }, covered: false, setUp: true }, { label: "web", target: { repository: "github.com/acme/web", baseBranch: "main" }, covered: false, setUp: true }];
describe("Allow early merges on the Settings tab (AC-SETTINGS-01, AC-DEFAULTS-04)", () => {
  const row = (rows?: Snapshot["settingsRows"]) => {
    const snapshot = documentsFoundSnapshot();
    if (rows) snapshot.settingsRows = rows;
    return settingRow(renderPage({ snapshot, config: { token: "fixture-token", base: "/customer-returns" }, connected: true, now: Date.now() }).body, "early_merges");
  };
  it("is off on a new PRD, names the base branch and says every new PRD starts with it off, with nothing to remember or reuse", () => {
    expect(row()).toMatch(/role="switch" aria-label="Allow early merges" aria-checked="false"/);
    expect(words(row())).toContain("Merge into develop during the build, when a phase needs a deployment to check its work. Off on every new PRD");
    expect(words(row())).not.toMatch(/Remember these|Use these saved|Choices are saved locally/);
  });
  it("names the base branch in each repository, and a repository that isn't covered yet, once on", () => {
    const on = row(sampleSettingsRows({}, { earlyMerges: true }, { mergeBranches: [{ ...TWO[0]!, covered: true }, TWO[1]!] }));
    expect(on).toMatch(/role="switch" aria-label="Allow early merges" aria-checked="true"/);
    expect(words(on)).toContain("Merge into develop in pricing and main in web during the build");
    expect(words(on)).toContain("main in web isn’t covered. Allow early merges there too");
  });
});

it("disables a grant action when its screen is disconnected", () => {
  const html = render(EarlyMergeTarget, { props: { name: "pricing", repository: "github.com/acme/pricing", branch: "develop", disabled: true, onauthorize: () => {} } }).body;
  expect(html.match(/<button\b[^>]*>/)?.[0]).toMatch(/\bdisabled(?:[\s=>])/);
});

it("says what an earlier permission was limited to where a stop asks for the whole branch, and nothing where there was none", () => {
  const html = (legacyEnvironment?: string) => words(render(EarlyMergeTarget, { props: { name: "pricing", repository: "github.com/acme/pricing", branch: "develop", disabled: false, onauthorize: () => {}, ...(legacyEnvironment ? { legacyEnvironment } : {}) } }).body);
  expect(html("dev-a, dev-b")).toContain("Existing permission is limited to dev-a, dev-b.");
  expect(html()).not.toContain("Existing permission");
});

// AC-DISPLAY-01/02/03: exercise the actual screen boundary, not just snapshot helpers.
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { checkpointAgainst, type DeliveryCheckpoint } from "../../../src/state/development-delivery.js";
import { completeRepositoriesSnapshot, completeSnapshot, needsYouMessageSnapshot, runningRepositoriesSnapshot, runningSnapshot, waitingSnapshot, RUNNING_NOW } from "../../../src/test-support/sample-snapshots.js";
import { cardsOf, headerOf, settingRow, tabOf, workCard } from "../test-support/page-parts.js";
import { renderPage, renderSession } from "../test-support/render-page.js";

const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const sourceSha = "123456789abc" + "1".repeat(28);
const resultSha = "abcdef123456" + "2".repeat(28);
const target = { repository: "github.com/acme/returns-api", baseBranch: "develop", environment: "returns-api-dev" };
const observedAt = "2026-10-17T15:40:00Z";
const mergeUrl = "https://github.com/acme/returns-api/pull/41";
function enabled(snapshot: Snapshot): Snapshot {
  const source = { path: "README.md", revision: sourceSha };
  const checkpoint: DeliveryCheckpoint = {
    id: "api-checkpoint", executionId: "display-execution", phaseId: "2b", target,
    featureBranch: "feature/customer-returns", headSha: sourceSha, baseSha: "0".repeat(40),
    criteria: ["AC-RET-01"], dependsOn: [], workflowSource: source, requiredChecks: [], requireReview: false, createdAt: observedAt,
    requirements: [
      { id: "deploy", purpose: "deployment", source, match: { kind: "github_deployment" } },
      { id: "verify", purpose: "verification", source, match: { kind: "github_workflow", path: ".github/workflows/deploy.yml", jobs: ["verify"], deploymentJob: "deploy", attempt: 1 } },
    ],
    operations: [{ id: "deploy-intent", kind: "deploy", state: "prepared", preparedAt: observedAt, references: [] }],
    merge: { number: 41, url: mergeUrl, sourceHead: sourceSha, mergedHead: sourceSha, resultSha, method: "squash", mergedAt: observedAt },
    evidence: [
      { requirementId: "deploy", reference: { requirementId: "deploy", kind: "github_deployment", id: "11" }, revision: resultSha, environment: target.environment, observedAt, occurredAt: observedAt, status: "success", rawDigest: "a".repeat(64), rawPath: "/private/display/deploy.json" },
      { requirementId: "verify", reference: { requirementId: "verify", kind: "github_workflow", id: "21" }, revision: resultSha, environment: target.environment, observedAt, occurredAt: observedAt, status: "unresolved", rawDigest: "b".repeat(64), rawPath: "/private/display/verify.json" },
    ],
    unresolvedReason: "Artifact verification failed: expected the deployed revision.",
  };
  snapshot.developmentDelivery = {
    executionId: "display-execution", phaseId: "2b", revision: 3,
    authorization: { revision: 1, enabled: true, grants: [{ target, confirmedAt: observedAt, source: "start" }] },
    assessments: [], checkpoints: [checkpoint], splits: [], repositoryResults: [], checkedAt: observedAt,
  };
  snapshot.settings.earlyMerges = { on: true, pending: false };
  snapshot.settingsRows = sampleSettingsRows({ runStarted: true }, { earlyMerges: true }, { mergeBranches: snapshot.settingsRows.mergeBranches.map(branch => ({ ...branch, covered: true })) });
  return snapshot;
}
const runningPage = (snapshot: Snapshot) => renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: undefined }).body;
const completePage = (snapshot: Snapshot) => renderPage({ snapshot, connected: true, now: RUNNING_NOW, lastSeenAt: undefined }).body;

it.each([false, true])("keeps what was allowed and merged under Allow early merges for multi-repository=%s, and nothing there where none was", multi => {
  const at = (snapshot: Snapshot) => settingRow(runningPage(snapshot), "early_merges");
  const snapshot = enabled(multi ? runningRepositoriesSnapshot() : runningSnapshot());
  const html = words(at(snapshot));
  expect(at(snapshot)).toMatch(/role="switch" aria-label="Allow early merges" aria-checked="true"/);
  expect(html).toContain("Early merges allowed");
  expect(html).toContain("github.com/acme/returns-api · develop · Existing scope: returns-api-dev");
  expect(html).toContain("Required checks and reviews still apply; the repository’s existing CI/CD may run before the PRD finishes");
  // Switched off once something is recorded, the delivery record stays, with no branch approved (AC-PERMIT-04).
  const off = enabled(multi ? runningRepositoriesSnapshot() : runningSnapshot());
  off.developmentDelivery!.authorization.grants = [];
  const offWords = words(at(off));
  expect(offWords).toContain("Early merges off");
  expect(offWords).not.toContain("Early merges allowed");
  expect(offWords).not.toContain("the repository’s existing CI/CD may run before the PRD finishes");
  const never = words(at(multi ? runningRepositoriesSnapshot() : runningSnapshot()));
  expect(never).not.toMatch(/Early merges allowed|Early merges off/);
});

it.each(["Merging", "Deploying", "Verifying", "Implementing"])("renders observed %s activity independently of historical Push and Follow-up", label => {
  const snapshot = enabled(runningSnapshot());
  snapshot.current!.deliveryActivity = label === "Implementing" ? { label } : { label, repository: target.repository, environment: target.environment };
  snapshot.current!.followUp = true;
  snapshot.current!.steps = snapshot.current!.steps.map(step => ({ ...step, state: "finished" }));
  const html = runningPage(snapshot);
  // On the card of that work (Kiln Follow Your Run UI AC-KEEP-01).
  const activity = workCard(html).match(/<p class="quiet[^>]*data-delivery-activity[^>]*>([\s\S]*?)<\/p>/)?.[1];
  expect(activity && words(activity)).toBe(label === "Implementing" ? label : `${label} · github.com/acme/returns-api · returns-api-dev`);
  const text = words(html);
  expect(text).toContain("Follow-up");
  expect(text).toContain("Push");
  expect(text).toContain("Store credit");
});

it.each(["needs you", "waiting"])("retains distinct pending, merged and verification outcomes in %s", screen => {
  const snapshot = enabled(screen === "needs you" ? needsYouMessageSnapshot() : waitingSnapshot());
  const html = renderPage({ snapshot, now: RUNNING_NOW }).body;
  const text = words(html);
  expect(text).toContain("github.com/acme/returns-api · develop · returns-api-dev : 1 needs attention · latest #41 #41: Artifact verification failed: expected the deployed revision. Merge details (1)");
  expect(html).toMatch(/<details class="merge-details[^"]*"><summary[^>]*>[\s\S]*?Merge details \(1\)<\/summary>[\s\S]*Merge confirmed/);
  expect(html).toContain(`href="${mergeUrl}"`);
  expect(text).toContain("Source 123456789abc · Result abcdef123456");
  expect(text).toContain("deploy: planned / awaiting evidence");
  expect(text).not.toContain("deploy: observed");
  expect(text).toContain("deployment: success · returns-api-dev · abcdef123456");
  expect(text).toContain("verification: unresolved · returns-api-dev · abcdef123456");
  expect(text).toContain("Artifact verification failed: expected the deployed revision.");
  expect(text).toContain(screen === "waiting" ? "Waiting for usage" : "Needs you");
});

it("leaves the run's early merges off a session's own page (Kiln Follow Your Run UI AC-KEEP-01)", () => {
  const text = words(renderSession({ snapshot: enabled(runningSnapshot()), phaseId: "2b", now: RUNNING_NOW }).body);
  expect(text).toContain("Session ID");
  expect(text).not.toContain("Merge details");
});

describe("the early-merges summary line", () => {
  const summary = (snapshot: Snapshot) => words(renderPage({ snapshot, now: RUNNING_NOW }).body).match(/returns-api-dev : [^]*?(?=Merge details)/)?.[0];
  /** A copy of the fixture checkpoint with its own id, source and merge number; merged and passing unless changed. */
  const another = (snapshot: Snapshot, id: string, number: number | undefined): DeliveryCheckpoint => {
    const base = structuredClone(snapshot.developmentDelivery!.checkpoints[0]!);
    const copy: DeliveryCheckpoint = { ...base, id, headSha: id.padEnd(40, "0"), evidence: base.evidence.map(fact => ({ ...fact, status: "success" as const })), operations: [] };
    delete copy.unresolvedReason;
    if (number === undefined) delete copy.merge; else copy.merge = { ...base.merge!, number, url: `https://github.com/acme/returns-api/pull/${number}`, resultSha: String(number).padEnd(40, "f") };
    return copy;
  };

  it("counts merges by outcome, leaves out a replaced merge, and links the latest", () => {
    const snapshot = enabled(needsYouMessageSnapshot());
    const delivery = snapshot.developmentDelivery!;
    const replaced = { ...another(snapshot, "replaced", undefined), unresolvedReason: "Pull request closed without merging.", supersededBy: "second" };
    const waiting = another(snapshot, "waiting", undefined);
    delivery.checkpoints = [another(snapshot, "first", 50), replaced, another(snapshot, "second", 51), waiting];
    expect(summary(snapshot)).toBe("returns-api-dev : 2 merged · 1 waiting to merge · latest #51 ");
  });

  it("counts an unmerged checkpoint whose merge and checks were all waived as waived, not as needing attention", () => {
    const snapshot = enabled(needsYouMessageSnapshot());
    const skipped = { ...another(snapshot, "skipped", undefined), evidence: [], unresolvedReason: "Workflow 42 finished unsuccessfully." };
    snapshot.developmentDelivery!.checkpoints = [skipped];
    const at = "2026-10-17T15:50:00Z";
    snapshot.waivers = ["requiredMerge", "deploy", "verify"].map(requirementId => ({ at, items: [{ kind: "development_requirement", subject: `skipped/${requirementId}`, against: checkpointAgainst(skipped) }] })) as unknown as Snapshot["waivers"];
    expect(summary(snapshot)).toBe("returns-api-dev : 1 waived ");
  });
});

function delivered(snapshot: Snapshot): Snapshot {
  enabled(snapshot);
  const checkpoint = snapshot.developmentDelivery!.checkpoints[0]!;
  delete checkpoint.unresolvedReason;
  checkpoint.operations = [];
  checkpoint.evidence = checkpoint.evidence.map(fact => ({ ...fact, status: "success" }));
  snapshot.developmentDelivery!.repositoryResults = [{ repository: "returns-api", state: "delivered", deliveredCheckpointIds: [checkpoint.id], reasons: [] }];
  return snapshot;
}

it("renders all-delivered completion without an invented final session or review PR, retaining identity and work history", () => {
  const snapshot = delivered(completeSnapshot());
  snapshot.phases = snapshot.phases.filter(phase => phase.id !== "pr");
  snapshot.pullRequests = [];
  const html = completePage(snapshot); const text = words(html);
  expect(text).toContain("Development delivered");
  expect(text).toContain("returns-api: delivered");
  expect(html).toContain(`href="${mergeUrl}"`);
  expect(text).toContain("Merge confirmed");
  expect(text).not.toContain("Ready for review");
  expect(words(cardsOf(html) + tabOf(html, "plan"))).not.toMatch(/Final pull request|Finalize delivery/);
  expect(text).toContain("Claude Code");
  expect(text).toContain("Store credit");
  expect(text).toContain(snapshot.settings.worktreePath);
  expect(text).toContain("Kiln keeps it until you remove it");
});

it("shows each repository's result by its label, not Kiln's name for it (find repositories anywhere AC-FOLDER-02)", () => {
  const snapshot = delivered(completeRepositoriesSnapshot());
  snapshot.developmentDelivery!.repositoryResults = [
    { repository: "admin", label: "acme/admin", state: "delivered", deliveredCheckpointIds: [], reasons: [] },
    { repository: "acme-labs+admin", label: "acme-labs/admin", state: "unresolved", deliveredCheckpointIds: [], reasons: ["acme-labs/admin: uncommitted work remains."] },
  ];
  const text = words(completePage(snapshot));
  expect(text).toContain("acme/admin: delivered");
  expect(text).toContain("acme-labs/admin: unresolved");
  expect(text).not.toContain("acme-labs+admin");
});

it("renders mixed repositories with separate historical merges and current review links and one row for the final pull requests", () => {
  const snapshot = delivered(completeRepositoriesSnapshot());
  const api = snapshot.pullRequests!.find(pr => pr.repository === "returns-api")!;
  const web = snapshot.pullRequests!.find(pr => pr.repository === "storefront")!;
  snapshot.pullRequests = [api, web];
  snapshot.phases.find(phase => phase.id === "pr")!.title = "Finalize delivery";
  snapshot.developmentDelivery!.repositoryResults = [
    { repository: "returns-api", state: "mixed", deliveredCheckpointIds: ["api-checkpoint"], reviewPullRequest: api, reasons: [] },
    { repository: "storefront", state: "review", deliveredCheckpointIds: [], reviewPullRequest: web, reasons: [] },
  ];
  const html = completePage(snapshot); const text = words(html);
  // What is left to do is the two merges; the results below say what was delivered already.
  expect(headerOf(html)).toBe("Needs you Waiting for you Merge #57 and #218");
  expect(text).toContain("returns-api: mixed");
  expect(text).toContain("storefront: review");
  expect(text).toContain("Merge confirmed");
  // Once the pull requests are open the early merges' details stand with them, once, and no longer on the Settings tab (Kiln Follow Your Run UI AC-KEEP-01).
  expect(html.match(/<details class="merge-details/g)).toHaveLength(1);
  expect(settingRow(html, "early_merges")).not.toContain("merge-details");
  expect(text).toContain("Review #57");
  expect(text).toContain("Review #218");
  for (const url of [mergeUrl, api.url, web.url]) expect(html).toContain(`href="${url}"`);
  // The pull requests follow what the card says of the merge, and the early merges follow them.
  for (const number of [57, 218]) { expect(html).toContain(`data-pull-request="${number}"`); expect(html.indexOf(`data-pull-request="${number}"`)).toBeLessThan(html.indexOf('<details class="merge-details')); }
  expect(text).toContain("Final pull requests #57 into develop in returns-api, then #218 into develop in storefront");
  expect(text).toContain("Claude Code");
  expect(text).toContain("Store credit");
  expect(text).toContain("customer-returns");
  expect(text).toContain("Kiln keeps the folder and its worktrees until you remove them");
});

it("names each repository by its label in the Needs you stop's Allow merging into list (find repositories anywhere AC-FOLDER-02)", () => {
  const snapshot = enabled(needsYouMessageSnapshot());
  const row = snapshot.repositories[0]!;
  snapshot.repositories = [
    { ...row, name: "admin", label: "acme/admin", github: "github.com/acme/admin", baseBranch: "develop" },
    { ...row, name: "acme-labs+admin", label: "acme-labs/admin", github: "github.com/acme-labs/admin", baseBranch: "develop" },
  ];
  // Offered on the card of the work that asks, and only for what it asks (Kiln Follow Your Run UI AC-KEEP-01).
  expect(words(renderPage({ snapshot, now: RUNNING_NOW }).body)).not.toContain("Allow merging into");
  snapshot.needsYou!.earlyMergeRequest = ["admin"];
  expect(words(renderPage({ snapshot, now: RUNNING_NOW }).body)).not.toContain("acme-labs/admin / develop");
  snapshot.needsYou!.earlyMergeRequest = ["admin", "acme-labs+admin"];
  const text = words(renderPage({ snapshot, now: RUNNING_NOW }).body);
  const section = text.slice(text.indexOf("Allow merging into a selected branch"));
  expect(section).toContain("acme/admin");
  expect(section).toContain("acme-labs/admin");
  expect(text).not.toContain("acme-labs+admin");
});
