// Every screen that shows or mentions the keep-awake setting leaves it out on a recognized cloud server, and
// only there (PRD AC-KEEP-06). The settings around it stay.
process.env.TZ = "America/New_York";

import { render } from "svelte/server";
import { expect, it } from "vitest";
import type { Snapshot } from "../../../src/engine/snapshot.js";
import { documentsFoundRepositoriesSnapshot, documentsFoundSnapshot, folderMissingSnapshot, pausedSnapshot, runningSnapshot, USAGE_LIMIT_NOW, waitingSnapshot } from "../../../src/test-support/sample-snapshots.js";
import FolderSetupPanel from "../components/FolderSetupPanel.svelte";
import DocumentsFound from "./DocumentsFound.svelte";
import Paused from "./Paused.svelte";
import Requirements from "./Requirements.svelte";
import Running from "./Running.svelte";
import Waiting from "./Waiting.svelte";

const text = (markup: string) => markup.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const config = { token: "t", base: "/customer-returns" };
const now = USAGE_LIMIT_NOW;

const requirementsSnapshot = (): Snapshot => ({
  ...runningSnapshot(),
  phases: [],
  requirements: {
    origin: { kind: "brief", path: "source-material/count-boxes", title: "Count boxes", files: ["source-material/count-boxes/count-boxes-brief.md"], commit: "a".repeat(40), committedAt: "2026-11-27T13:00:00Z" },
    plan: { status: "read", agent: "Claude Code", methodUpdatedAt: "2026-11-19T15:00:00Z", readAt: "2026-11-27T13:01:00Z", canReadAgain: true },
    rows: [],
    feedback: [],
  },
});

/** Documents found on a branch already checked out in a worktree, whose help differs. */
const adoptedSnapshot = (snapshot: Snapshot, repository: string): Snapshot => {
  snapshot.documents!.start = {
    from: "existing", bringUpToDate: true, previewId: "q".repeat(64),
    branches: [{ name: "feature/customer-returns", available: true }],
    planSource: { kind: "branch", branch: "feature/customer-returns", sha: "a".repeat(40) },
    repositories: [{ name: repository, hasBranch: true, worktree: { path: "~/work/customer-returns", adopted: true, uncommittedFiles: 0 } }],
    closedCount: 0,
  };
  return snapshot;
};
const documentsFoundPage = (snapshot: Snapshot) => render(DocumentsFound, { props: { snapshot, config, connected: true, now } }).body;
const folderMissingPage = (snapshot: Snapshot) => render(FolderSetupPanel, { props: { snapshot, config, connected: true } }).body;

const screens: [string, () => Snapshot, (snapshot: Snapshot) => string][] = [
  ["Documents found", documentsFoundSnapshot, documentsFoundPage],
  ["Documents found with an adopted worktree", () => adoptedSnapshot(documentsFoundSnapshot(), "acme-shop"), documentsFoundPage],
  ["Documents found across repositories", documentsFoundRepositoriesSnapshot, documentsFoundPage],
  ["Documents found across repositories with an adopted worktree", () => adoptedSnapshot(documentsFoundRepositoriesSnapshot(), "product"), documentsFoundPage],
  ["a requirements run before Start", requirementsSnapshot, (snapshot) => render(Requirements, { props: { snapshot, config, connected: true } }).body],
  ["Folder missing", () => folderMissingSnapshot("merged"), folderMissingPage],
  ["Folder missing across repositories", () => folderMissingSnapshot("multi"), folderMissingPage],
  ["Running", runningSnapshot, (snapshot) => render(Running, { props: { snapshot, connected: true, now, lastSeenAt: now } }).body],
  ["Paused", pausedSnapshot, (snapshot) => render(Paused, { props: { snapshot, connected: true, now, lastSeenAt: now } }).body],
  ["Waiting for usage", waitingSnapshot, (snapshot) => render(Waiting, { props: { snapshot, now } }).body],
];

it.each(screens)("%s offers keep-awake, except on a recognized cloud server", (_name, sample, page) => {
  const KEEP_AWAKE = /awake|to sleep/i;
  expect(text(page(sample()))).toMatch(KEEP_AWAKE);

  const onCloudServer = sample();
  onCloudServer.settings.keepAwakeNotNeeded = true;
  const words = text(page(onCloudServer));
  expect(words).not.toMatch(KEEP_AWAKE);
  // The neighboring setting stays: before Start, a requirements run has only the branch beside it.
  expect(words).toContain(onCloudServer.requirements ? "Feature branch" : "Resume after a usage limit");
});
