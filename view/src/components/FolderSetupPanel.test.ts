// The Folder missing setup panel rendered to HTML: its own fields (missing worktree recovery
// AC-SETUP-01) with the Models tab's table and the Accounts card (Kiln Follow Your Run UI AC-KEEP-01).

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import type { SetupPanel } from "../../../src/engine/folder-setup.js";
import type { AgentView, Snapshot } from "../../../src/engine/snapshot.js";
import { accountsSample, folderMissingSnapshot } from "../../../src/test-support/sample-snapshots.js";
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

describe("the setup panel's models (Kiln Follow Your Run UI AC-KEEP-01)", () => {
  it("has the Models tab's own table, by kind of work, with the way to Model defaults", () => {
    const page = html(withPanel({}));
    expect(text(page)).toContain("Models These are your defaults. A change saves right away, for this PRD only. Open Model defaults By kind of work One for everything First choice Fallback 1 Fallback 2");
    expect([...page.matchAll(/data-row="([^"]+)"/g)].map(match => match[1])).toEqual(["requirements", "refining_design", "demanding", "standard", "mechanical", "preflight", "audits", "pull_request"]);
    expect(text(page)).not.toContain("Agent fixed for this PRD");
  });

  it("shows the model list's error under the table", () => {
    const snapshot = withPanel({});
    claude(snapshot).modelListError = "Claude Code couldn’t list its models.";
    expect(text(html(snapshot))).toMatch(/Use a fallback Never Near a usage limit Always [^]*Claude Code couldn’t list its models\./);
  });

  it("draws the account in the Accounts card, each limit marked at its agent's threshold only while one is in force (Kiln Accounts and Usage AC-ACCT-01, AC-NEXT-01)", () => {
    const snapshot = withPanel({});
    snapshot.accounts = accountsSample("near_limit");
    const page = html(snapshot);
    expect(text(page)).toContain("Claude Code In use now sam@acme.example · Max plan");
    expect(text(page)).toContain("Fall back to Codex at 95%");
    expect(page).toMatch(/class="tick[^"]*" data-threshold="95"/);
    snapshot.accounts = accountsSample("fallback_never");
    expect(html(snapshot)).not.toContain('class="tick');
    // The model line carries no account or usage line of its own.
    expect(text(html(withPanel({})))).not.toMatch(/Used: 5-hour|in use now|above your/);
  });

  it("says in the Accounts card why a needed agent can't be used, and when a reading failed", () => {
    const signedOut = withPanel({});
    signedOut.accounts = { reading: false, entries: [{ id: "claude_code:", agentId: "claude_code", agent: "Claude Code", tag: "in_use", shown: "in_use", usage: "none", limits: [], problem: "Claude Code isn’t signed in." }] };
    expect(text(html(signedOut))).toContain("Claude Code In use now Claude Code isn’t signed in.");
    const failed = withPanel({});
    failed.accounts = accountsSample("reading_failed");
    failed.accounts.entries = [{ ...failed.accounts.entries[2]!, tag: "in_use", shown: "in_use" }];
    expect(text(html(failed))).toMatch(/Grok Build models Unknown Usage could not be read/);
  });
});

describe("the rest of Documents found's fields (Phase 5 of missing worktree recovery: AC-SETUP-01)", () => {
  it("shows keep-awake's error under its switch, and the readiness errors after the models table", () => {
    const snapshot = withPanel({});
    snapshot.settings.keepAwakeError = "Kiln couldn’t keep this computer awake.";
    claude(snapshot).readinessErrors = ["Codex needs a newer CLI."];
    const words = text(html(snapshot));
    expect(words).toMatch(/Kiln picks up where it left off afterwards\. Kiln couldn’t keep this computer awake\. Resume after a usage limit/);
    expect(words).toMatch(/Use a fallback Never[^]*Codex needs a newer CLI\. Keep this computer awake/);
    expect(text(html(withPanel({})))).not.toMatch(/Kiln couldn’t keep/);
  });

  it("has the Accounts card's one Refresh in place of Refresh agent information, usable only while connected (Kiln Accounts and Usage AC-ACCT-06)", () => {
    const page = html(withPanel({}));
    expect(page.match(/>Refresh<\/button>/g)).toHaveLength(1);
    expect(page).toMatch(/data-refresh(?![^>]*disabled)/);
    expect(text(page)).not.toMatch(/Refresh agent information|Recheck billing|Refresh Codex information|Refresh Grok Build information|Codex account|Your Claude account/);
    const offline = render(FolderSetupPanel, { props: { snapshot: withPanel({}), config, connected: false } }).body;
    expect(offline).toMatch(/data-refresh[^>]*disabled/);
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
    const order = ["Worktree", "Feature branch", "Branch from, and PR into", "Sessions can add a repository they find they need.", "Models These are your defaults", "Use a fallback", "Keep this computer awake while a session works or Kiln waits", "Resume after a usage limit", "Pushes", "Ends at", "Accounts"];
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

  it("shows the agent's account in the Accounts card, and no agent fixed for the PRD", () => {
    const words = text(html(withPanel({})));
    expect(words).toMatch(/Claude Code In use now alex@acme-shop\.dev · Max plan · Claude subscription\. Details 5-hour [^]*?82% Weekly [^]*?41% Weekly · Fable [^]*?6%/);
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
    expect(words).toContain("Switch off to finish the phase yourself; its card then shows how.");
  });

  it("says Pushes and Ends at, for one repository, several and a run with early merges", () => {
    const words = (snapshot: Snapshot) => text(html(snapshot)).match(/Pushes After every phase Ends at (.*?)(?= Before you start| Accounts| Early|$)/)?.[1];
    expect(words(withPanel({}))).toBe("One PR, ready for review. Kiln won’t merge.");
    expect(words(folderMissingSnapshot("multi"))).toBe("One PR in each repository that changed, ready for review. Kiln won’t merge.");
    const early = withPanel({});
    early.settings.developmentDeployments = { enabled: true, targets: [] };
    // After Start, the settings' switch says what is in force, whatever was chosen at Start (Kiln Development Deployments AC-PERMIT-04).
    early.settings.earlyMerges = { ...early.settings.earlyMerges!, on: true };
    expect(words(early)).toBe("Confirmed development deliveries and any remaining review PRs");
    early.settings.earlyMerges = { ...early.settings.earlyMerges!, on: false };
    expect(words(early)).toBe("One PR, ready for review. Kiln won’t merge.");
    delete early.settings.earlyMerges;
    expect(words(early)).toBe("Confirmed development deliveries and any remaining review PRs");
  });

});

describe("the panel's early-merges panel and Accounts card (AC-SETUP-01)", () => {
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

  it("shows the Accounts card, with each account's billing line, in place of the billing panel (Kiln Accounts and Usage AC-ACCT-01)", () => {
    const snapshot = withPanel({});
    snapshot.accounts = accountsSample("near_limit");
    const words = text(html(snapshot));
    expect(words).toContain("Claude subscription. Usage credits apply past the plan allowance. Details");
    expect(words).not.toMatch(/Billing used to launch this session|Billing for the next run/);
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
