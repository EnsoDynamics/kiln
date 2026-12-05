// The Folder missing setup panel rendered to HTML: Documents found's fields, with its model line
// in place of Agent, Model and Effort (missing worktree recovery AC-SETUP-01; Kiln Phase Model
// Tiers AC-KEEP-01).

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { SetupPanel } from "../../../src/engine/folder-setup.js";
import type { AgentView, Snapshot } from "../../../src/engine/snapshot.js";
import { billingHeading } from "../../../src/billing/cards.js";
import type { BillingSummary } from "../../../src/billing/inspection.js";
import { folderMissingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import FolderSetupPanel from "./FolderSetupPanel.svelte";

const config = { token: "t", base: "/invoice-evidence-collection" };
const html = (snapshot: Snapshot) => render(FolderSetupPanel, { props: { snapshot, config, connected: true } }).body.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const withPanel = (change: Partial<SetupPanel>, snapshot = folderMissingSnapshot("merged")): Snapshot => {
  snapshot.folderMissing!.panel = { ...(snapshot.folderMissing!.panel as SetupPanel), ...change };
  return snapshot;
};
/** The sample's one agent, Claude Code. */
const claude = (snapshot: Snapshot): AgentView => snapshot.agents[0]!;

describe("the setup panel's model line (AC-SETUP-01; Kiln Phase Model Tiers AC-KEEP-01)", () => {
  it("says models are chosen for each phase, with no Agent, Model or Effort to set", () => {
    const page = html(withPanel({}));
    expect(text(page)).toContain("Models Recommended model for each phase");
    expect(page).not.toMatch(/id="fm-agent"|id="fm-model"|aria-pressed=/);
    expect(text(page)).not.toMatch(/Agent fixed for this PRD|Effort/);
  });

  it("shows the model list's error under the model line", () => {
    const snapshot = withPanel({});
    claude(snapshot).modelListError = "Claude Code couldn’t list its models.";
    // The panel shows the Models block's choice in force, without its controls or Change (Kiln Model Modes AC-PRD-01): nothing changes until the run is set up again.
    expect(text(html(snapshot))).toContain("Models Recommended model for each phase Wait for the limit. No fallback is switched on. Model defaults Audits Claude Code · Opus 5.5 · high The delivery audit and the test audit. Not a tier: they check the whole PRD. alex@acme-shop.dev");
    expect(text(html(snapshot))).toContain("Claude Code couldn’t list its models.");
  });

  it("marks a limit at or above the fallback's threshold on the usage line, only with the fallback on (Kiln Phase Model Tiers AC-AGENTS-03)", () => {
    const snapshot = withPanel({});
    const account = claude(snapshot).account!;
    claude(snapshot).account = { ...account, limits: account.limits.map((limit, index) => index === 0 ? { ...limit, overThreshold: true as const } : limit) };
    snapshot.settings.models.fallback = { use: "threshold", enabled: true, thresholds: { claude_code: 10, codex: 10, cursor: 10 } };
    expect(text(html(snapshot))).toMatch(/Used: 5-hour \d+% \(above your 10% threshold\)/);
    snapshot.settings.models.fallback = { use: "never", enabled: false, thresholds: { claude_code: 10, codex: 10, cursor: 10 } };
    expect(text(html(snapshot))).not.toContain("above your");
  });

  it("marks Claude Code's account in use when two agents are shown (Kiln Phase Model Tiers AC-AGENTS-03)", () => {
    const snapshot = withPanel({});
    const own = claude(snapshot);
    snapshot.agents = [{ ...own, inUse: true }, { ...own, agentId: "codex", agent: "Codex", inUse: undefined, account: undefined }] as AgentView[];
    expect(text(html(snapshot))).toContain("Claude Code · in use now");
    // With Codex in use, Claude Code's name is plain.
    snapshot.agents = [{ ...own, inUse: undefined }, { ...own, agentId: "codex", agent: "Codex", inUse: true, account: undefined }] as AgentView[];
    expect(text(html(snapshot))).not.toContain("in use now");
  });

  it("shows the account's error, or its usage error, under the model line", () => {
    const failed = withPanel({});
    claude(failed).account = { ...claude(failed).account!, error: "Claude Code isn’t signed in." };
    const failedWords = text(html(failed));
    expect(failedWords).toContain("Claude Code isn’t signed in.");
    // The error replaces the account and usage lines, as on Documents found.
    expect(failedWords).not.toContain(claude(failed).account!.email!);
    const usage = withPanel({});
    claude(usage).account = { ...claude(usage).account!, limitsError: "Usage couldn’t be read." };
    expect(text(html(usage))).toContain("Usage couldn’t be read.");
  });
});

describe("the rest of Documents found's fields (Phase 5 of missing worktree recovery: AC-SETUP-01)", () => {
  it("shows keep-awake's error under its switch, and the readiness errors after the model line", () => {
    const snapshot = withPanel({});
    snapshot.settings.keepAwakeError = "Kiln couldn’t keep this computer awake.";
    claude(snapshot).readinessErrors = ["Codex needs a newer CLI."];
    const words = text(html(snapshot));
    expect(words).toMatch(/Kiln picks up where it left off afterwards\. Kiln couldn’t keep this computer awake\. Resume after a usage limit/);
    expect(words).toMatch(/Recommended model for each phase[^]*Codex needs a newer CLI\. Refresh agent information/);
    expect(text(html(withPanel({})))).not.toMatch(/Kiln couldn’t keep/);
  });

  it("holds Refresh agent information while agent information or billing is still loading", () => {
    const refresh = (snapshot: Snapshot) => /<button type="button" class="button"( disabled="")?[^>]*>Refresh agent information/.exec(html(snapshot))?.[1] !== undefined;
    expect(refresh(withPanel({}))).toBe(false);
    const metadata = withPanel({});
    claude(metadata).pending = true;
    expect(refresh(metadata)).toBe(true);
    const billing = withPanel({});
    claude(billing).billing = { executionId: "e", pending: true, canLaunch: false };
    expect(refresh(billing)).toBe(true);
  });

  it("shows the Codex account panel after Refresh agent information for a Codex run, and none for Claude Code", () => {
    const codex = withPanel({});
    codex.agents = [{ ...claude(codex), agentId: "codex", agent: "Codex", account: { ...claude(codex).account!, agentId: "codex" } }];
    const words = text(html(codex));
    expect(words).toMatch(/Refresh agent information Codex account[\s\S]*Keep this computer awake/);
    expect(text(html(withPanel({})))).not.toContain("Claude account");
  });

  it("tags a repository a session added with the phase that added it, as Documents found does", () => {
    const snapshot = folderMissingSnapshot("multi");
    const panel = snapshot.folderMissing!.panel as SetupPanel;
    panel.repositories = [panel.repositories[0]!, { ...panel.repositories[1]!, kind: "added", addedInPhase: "3" }];
    expect(text(html(snapshot))).toMatch(/harbor-portal added in phase 3/);
  });

  it("shows each repository by its label, not Kiln's name for it (find repositories anywhere AC-FOLDER-02)", () => {
    const snapshot = folderMissingSnapshot("multi");
    const panel = snapshot.folderMissing!.panel as SetupPanel;
    panel.repositories = [panel.repositories[0]!, { ...panel.repositories[1]!, name: "acme-labs+admin", label: "acme-labs/admin" }];
    const shown = text(html(snapshot));
    expect(shown).toContain("acme-labs/admin");
    expect(shown).not.toContain("acme-labs+admin");
  });
});

describe("a Start that stopped partway (Phase 9 of missing worktree recovery: AC-SAFE-01)", () => {
  it("says why it stopped, what it did and what remains", () => {
    const snapshot = withPanel({});
    snapshot.folderMissing!.startProgress = { error: "Start stopped before it finished.", done: ["Create feature/x-2 and its folder"], remaining: ["Read the plan in the new folder", "Start the fresh execution"] };
    expect(text(html(snapshot))).toContain("Start stopped: Start stopped before it finished. Done: Create feature/x-2 and its folder. Still to do: Read the plan in the new folder; Start the fresh execution. Press Start again to do only what remains.");
  });
});

const panelOf = (snapshot: Snapshot) => snapshot.folderMissing!.panel as SetupPanel;
/** Whether the control whose opening tag `pattern` matches is disabled. */
const disabledTag = (page: string, pattern: RegExp) => { const tag = pattern.exec(page)?.[0]; if (!tag) throw new Error(`No control matches ${pattern}`); return /\sdisabled(=""|\s|>)/.test(tag); };
const WORKTREE = /<input[^>]*id="fm-worktree"[^>]*>/, BRANCH = /<input[^>]*id="fm-branch"[^>]*>/, BASE = /<select[^>]*id="fm-base"[^>]*>/, WORKSPACE = /<input[^>]*id="fm-workspace"[^>]*>/;

describe("the panel's sections and first-Start words (AC-SETUP-01)", () => {
  it("is titled Set the run up again, with its four parts in order", () => {
    const words = text(html(withPanel({})));
    expect(words).toMatch(/^Set the run up again/);
    const at = ["Start from", "What will run", "How Kiln will deliver it", "Before you start", "Starting lets Kiln"].map((label) => words.indexOf(label));
    expect(at.every((position) => position >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("lays out How Kiln will deliver it in Documents found's order, for one repository", () => {
    const words = text(html(withPanel({})));
    const order = ["Worktree", "Feature branch", "Branch from, and PR into", "Sessions can add a repository they find they need.", "Models", "Recommended model for each phase", "Refresh agent information", "Keep this computer awake while a session works or Kiln waits", "Resume after a usage limit", "Pushes", "Ends at"];
    const deliver = words.slice(words.indexOf("How Kiln will deliver it"), words.indexOf("Before you start"));
    const at = order.map((label) => deliver.indexOf(label));
    expect(at.every((position) => position >= 0), JSON.stringify(at)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("says what sessions may do in a repository they add, for one repository and for several", () => {
    const line = "Sessions can add a repository they find they need. There Kiln may commit and push to the feature branch, started from develop or its default branch, and open one pull request into that base.";
    expect(text(html(withPanel({})))).toContain(line);
    expect(text(html(folderMissingSnapshot("multi")))).toContain(line);
  });

  it("shows the agent's account and usage lines, and no agent fixed for the PRD", () => {
    const words = text(html(withPanel({})));
    expect(words).toContain("alex@acme-shop.dev · Max plan");
    expect(words).toContain("Used: 5-hour 82% · weekly 41% · Fable 6%");
    expect(words).not.toContain("Agent fixed for this PRD.");
  });

  it("shows each repository's base in the Repositories list, and lets a base start change it", () => {
    const snapshot = folderMissingSnapshot("multi");
    const panel = panelOf(snapshot);
    panel.selected = "base"; panel.fixed = ["agentId"];
    panel.repositories = [{ ...panel.repositories[0]!, baseBranch: "develop" }, { ...panel.repositories[1]!, baseBranch: "main" }];
    const page = html(snapshot);
    const selects = [...page.matchAll(/<select class="mono[^"]*"[^>]*>([\s\S]*?)<\/select>/g)].map((match) => [/<option value="([^"]+)" selected/.exec(match[1]!)?.[1], /\sdisabled/.test(match[0].split(">")[0]!)]);
    expect(selects).toEqual([["develop", false], ["main", false]]);
    expect(text(page)).toContain("Repositories Branch from, and PR into");
  });

  it("shows a fixed repository base as PR into, not to be changed, on an existing-branch start", () => {
    const page = html(folderMissingSnapshot("multi"));
    const selects = [...page.matchAll(/<select class="mono[^"]*"[^>]*>/g)].map((match) => match[0]);
    expect(selects).toHaveLength(2);
    expect(selects.every((tag) => /\sdisabled/.test(tag))).toBe(true);
    expect(text(page)).toContain("Repositories PR into");
    expect(disabledTag(page, WORKSPACE)).toBe(true);
  });

  it("disables nothing on a base start, and calls the base Branch from, and PR into", () => {
    const page = html(withPanel({}));
    expect(disabledTag(page, WORKTREE)).toBe(false);
    expect(disabledTag(page, BRANCH)).toBe(false);
    expect(disabledTag(page, BASE)).toBe(false);
    expect(text(page)).toContain("Branch from, and PR into");
  });

  it("disables the branch and base on an existing-branch start, keeps the folder editable, and says PR into", () => {
    const page = html(folderMissingSnapshot("unmerged"));
    expect(disabledTag(page, BRANCH)).toBe(true);
    expect(disabledTag(page, BASE)).toBe(true);
    expect(disabledTag(page, WORKTREE)).toBe(false);
    const words = text(page);
    expect(words).toContain("PR into");
    expect(words).not.toContain("Branch from, and PR into");
  });

  it("gives the folder and the branch one more line saying whether each is new or the run's saved one", () => {
    const base = text(html(withPanel({})));
    expect(base).toContain("New: a folder named for the new branch.");
    expect(base).toContain("New, so this run’s earlier branch and pull request stay separate.");
    const branch = text(html(folderMissingSnapshot("unmerged")));
    expect(branch).toContain("The run’s saved path.");
    expect(branch).toContain("The run’s existing branch. Kiln creates no new branch.");
  });

  it("shows the switches in Documents found's words with their saved state", () => {
    const off = withPanel({ fields: { ...(folderMissingSnapshot("merged").folderMissing!.panel as SetupPanel).fields, keepAwake: false, resumeAfterUsageLimit: true } });
    const page = html(off);
    const box = (label: string) => new RegExp(`<input type="checkbox"([^>]*)>\\s*<span>${label}`).exec(page)?.[1];
    expect(box("Keep this computer awake")).not.toMatch(/checked/);
    expect(box("Resume after a usage limit")).toMatch(/checked/);
    const words = text(page);
    expect(words).toContain("Stops idle sleep only. Closing a laptop’s lid can still put it to sleep; Kiln picks up where it left off afterwards.");
    expect(words).toContain("Switch off to finish the phase yourself; Needs you then shows how.");
  });

  it("says Pushes and Ends at, for one repository, several and a run with early merges", () => {
    const words = (snapshot: Snapshot) => text(html(snapshot)).match(/Pushes After every phase Ends at (.*?)(?= Before you start| Billing| Early|$)/)?.[1];
    expect(words(withPanel({}))).toBe("One PR, ready for review. Kiln won’t merge.");
    expect(words(folderMissingSnapshot("multi"))).toBe("One PR in each repository that changed, ready for review. Kiln won’t merge.");
    const early = withPanel({});
    early.settings.developmentDeployments = { enabled: true, targets: [] };
    expect(words(early)).toBe("Confirmed development deliveries and any remaining review PRs");
  });

});

describe("the panel's early-merges and billing panels (AC-SETUP-01)", () => {
  const earlyMerges = (snapshot: Snapshot, enabled: boolean) => {
    snapshot.settings.developmentDeployments = { enabled, targets: [] };
    snapshot.developmentDelivery = { executionId: "e", authorization: { revision: 1, enabled, grants: enabled ? [{ target: { repository: "acme/harbor-ledger", baseBranch: "develop" }, confirmedAt: "2026-10-24T13:00:00Z", source: "start" }] : [] }, checkpoints: [], repositoryResults: [] } as unknown as Snapshot["developmentDelivery"];
    return snapshot;
  };

  it("shows the early-merges panel with what the run saved, only when the run has early merges on", () => {
    const on = text(html(earlyMerges(withPanel({}), true)));
    expect(on).toContain("Early merges allowed");
    expect(on).toContain("acme/harbor-ledger · develop");
    expect(text(html(earlyMerges(withPanel({}), false)))).not.toContain("Early merges allowed");
  });

  it("shows the billing panel with the billing the run saved", () => {
    const snapshot = withPanel({});
    snapshot.feature.state = "folder_missing" as Snapshot["feature"]["state"];
    const launch: BillingSummary = { agentId: "claude_code", route: "subscription", sources: [], email: "alex@acme-shop.dev", observedAt: "2026-10-24T13:12:00Z", diagnostics: [], approved: false };
    claude(snapshot).billing = { executionId: "e", pending: false, lastLaunch: launch, next: { ...launch, readingId: "r", canApprove: false, canClear: false }, canLaunch: true };
    snapshot.billingCards = [{ id: "claude_code:", agentId: "claude_code", agent: "Claude Code", ...billingHeading(launch), billed: "subscription", lastLaunch: launch, reading: launch, pending: false }];
    const words = text(html(snapshot));
    expect(words).toContain("Billing used to launch this session");
    expect(words).toContain("Billing follows your Claude account settings.");
  });
});

describe("Start while a session runs (AC-SAFE-01)", () => {
  const startButton = (page: string) => /<button type="button" class="primary[^"]*"[^>]*>Set up &amp; start[^<]*<\/button>/.exec(page)?.[0];
  const busyLine = "A session is still running. Start becomes available when it ends, or when you stop Kiln in the terminal.";

  it("holds Start and says why while the engine reports a session running", () => {
    const page = html(withPanel({ busy: busyLine }));
    expect(startButton(page)).toMatch(/\sdisabled/);
    expect(text(page)).toContain(busyLine);
    expect(text(page)).not.toContain("Earlier phases, sessions and delivery links stay in this run’s history.");
  });

  it("offers Start, with its history line, when nothing is running", () => {
    const page = html(withPanel({}));
    expect(startButton(page)).not.toMatch(/\sdisabled/);
    expect(text(page)).toContain("Earlier phases, sessions and delivery links stay in this run’s history.");
  });
});
