import { useAgent } from "../test-support/sample-snapshots.js";
import type { AccountEntry } from "../engine/accounts-view.js";
// Real browser rendering of Phase 6's presentation gaps (AC-VIEW-01/04, AC-USAGE-03).
// Snapshot fixtures inject missing metadata; provider/protocol behavior is proved elsewhere.
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Snapshot } from "../engine/snapshot.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { completeRepositoriesSnapshot, completeSnapshot, documentsFoundSnapshot, runningSnapshot, pausedSnapshot, needsYouUsageLimitSnapshot, USAGE_LIMIT_NOW, waitingSnapshot } from "../test-support/sample-snapshots.js";

let chrome: HeadlessChrome;
beforeAll(async () => { chrome = await launchChrome(); });
afterAll(async () => { await chrome?.close(); });
const codex = (snapshot: Snapshot): Snapshot => {
  return useAgent(snapshot, "codex");
};
/** The Accounts card's one entry, for a Codex account with what its reading held. */
const codexEntry = (change: Partial<AccountEntry> & Pick<AccountEntry, "tag">): AccountEntry => ({ id: `codex:${change.identity ?? ""}`, agentId: "codex", agent: "Codex", shown: "in_use", usage: "unknown", limits: [], ...change });

it("Complete keeps the provider the PRD ran on in its Accounts card, in single and multiple repositories, including when disconnected", async () => {
  const NAMED = `[...document.querySelectorAll("[data-accounts] [data-account] .aname")].map(e => e.textContent.trim()).join()`;
  for (const width of [360, 1280]) {
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: codex(completeSnapshot()) });
    const page = await chrome.open(server.address, { width, clock: USAGE_LIMIT_NOW });
    try {
      for (const make of [completeSnapshot, completeRepositoriesSnapshot]) {
        const claude = make();
        const ranOnCodex = codex(make());
        ranOnCodex.accounts.entries = [codexEntry({ tag: "in_use", identity: "display@example.test" })];
        for (const [snapshot, agent] of [[claude, "Claude Code"], [ranOnCodex, "Codex"]] as const) {
          server.send("snapshot", snapshot);
          await page.waitFor(`document.querySelector(".pr") && ${NAMED} === ${JSON.stringify(agent)}`);
          expect(await page.evaluate(`(() => { const card = document.querySelector("[data-accounts]"); return card.scrollWidth <= card.clientWidth && card.getBoundingClientRect().right <= innerWidth; })()`)).toBe(true);
        }
      }
      expect(page.problems).toEqual([]);
      // A stopped server retains the completed PRD's recorded provider.
      await server.close();
      await page.waitFor(`document.body.textContent.includes('Disconnected from Kiln')`);
      expect(await page.evaluate(NAMED)).toBe("Codex");
    } finally { await page.close(); await server.close(); }
  }
});

// Documents found shows the account in the Accounts card, which writes only the fields the reading
// holds (Kiln Accounts and Usage AC-ACCT-02); both recovery screens' "Signed in now" still labels
// each missing Codex field.
it("Documents found's Accounts card shows only the Codex fields read, and both recovery screens label each missing one", async () => {
  const identities = [
    { email: "display@example.test", expected: "display@example.test · Plan unavailable", card: "display@example.test" },
    { plan: "pro", expected: "Account identity unavailable · pro", card: "pro" },
    { expected: "Account identity unavailable · Plan unavailable", card: "" },
    { email: "display@example.test", plan: "pro", expected: "display@example.test · pro", card: "display@example.test · pro" },
  ];
  for (const width of [360, 1280]) {
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: codex(documentsFoundSnapshot()) });
    const page = await chrome.open(server.address, { width, clock: USAGE_LIMIT_NOW, timeZone: "America/New_York" });
    try {
      await page.waitFor(`document.querySelector('[data-accounts]')`);
      for (const make of [documentsFoundSnapshot, waitingSnapshot, needsYouUsageLimitSnapshot]) {
        for (const { email, plan, expected, card } of identities) {
          const snapshot = codex(make());
          const account = { ...(email ? { email } : {}), ...(plan ? { plan } : {}), at: new Date(USAGE_LIMIT_NOW).toISOString() };
          if (snapshot.feature.state === "not_started") {
            snapshot.accounts.entries = [codexEntry({ tag: "first_choice", ...(email ? { identity: email } : {}), ...(plan ? { plan } : {}) })];
            server.send("snapshot", snapshot);
            const entry = `document.querySelector('[data-accounts] [data-account="codex:${email ?? ""}"]')`;
            await page.waitFor(`${entry}?.querySelector('.aname')?.textContent === 'Codex' && (${entry}.querySelector('.aemail')?.textContent.trim() ?? '') === ${JSON.stringify(card)}`);
            expect(await page.evaluate(`document.querySelectorAll('[data-accounts] [data-account]').length`)).toBe(1);
            expect(await page.evaluate(`${entry}.textContent`)).not.toMatch(/unavailable/);
          } else {
            const recovery = snapshot.waiting ?? snapshot.needsYou!;
            recovery.agent = "Codex"; recovery.agentId = "codex";
            recovery.limit = { ...recovery.limit!, agentId: "codex", account };
            server.send("snapshot", snapshot);
            await page.waitFor(`document.querySelector('.account .who')?.textContent.trim() === ${JSON.stringify(expected)}`);
          }
          expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
        }
      }
      expect(page.problems).toEqual([]);
    } finally { await page.close(); await server.close(); }
  }
});

// AC-AGENT-02, AC-VIEW-01/02/04: actual built screens, including live/saved source labels.
it("keeps Codex session facts, next choices and account guidance distinct across running, paused and disconnected screens", async () => {
  const running = codex(runningSnapshot());
  // The PRD-wide next Model and effort row and "Agent fixed for this PRD" are gone: each row shows its own model (Kiln Phase Model Tiers AC-KEEP-01).
  running.accounts.entries = [codexEntry({ tag: "in_use", identity: "codex-screen@example.test", plan: "pro" })];
  const codexCard = `document.querySelector('[data-accounts] [data-account="codex:codex-screen@example.test"]')`;
  Object.assign(running.current!, { agentId: "codex", agent: "Codex", model: "GPT-6.1-Sol", effort: "high", sessionId: "codex-local-screen", providerSessionId: "codex-native-screen", requested: { model: "gpt-6.1-sol", effort: "high" }, effective: { model: "gpt-6.1-sol", effort: "high" }, observed: [{ turnId: "screen-turn", model: "gpt-6.1-sol", effort: "high", cwd: "/assigned" }], latestLine: { line: 4, at: "2026-10-17T15:46:00Z", source: "codex", text: "Codex screen final" } });
  const output = [
    { line: 1, at: "2026-10-17T15:45:00Z", source: "claude" as const, text: "Historical Claude output" },
    { line: 2, at: "2026-10-17T15:45:20Z", source: "stderr" as const, text: "Provider error detail" },
    { line: 3, at: "2026-10-17T15:45:40Z", source: "out" as const, text: "Expected command output; exit 0" },
    { line: 4, at: "2026-10-17T15:46:00Z", source: "codex" as const, text: "Codex screen final" },
  ];
  for (const width of [360, 1280]) {
    const server = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot: running, output });
    const page = await chrome.open(server.address, { width, clock: USAGE_LIMIT_NOW, timeZone: "America/New_York" });
    try {
      await page.waitFor(`document.querySelector('[data-work-card] [data-strip]')?.textContent.includes('Codex')`);
      expect(await page.evaluate(`[...document.querySelectorAll('[data-work-card] [data-strip] dd')].slice(0, 3).map(e => e.textContent)`)).toEqual(["Codex", "GPT-6.1-Sol", "High"]);
      await page.waitFor(`${codexCard}?.dataset.tag === 'in_use'`);
      expect(await page.evaluate(`${codexCard}.querySelector('.aname').textContent`)).toBe("Codex");
      expect(await page.evaluate(`${codexCard}.querySelector('.tag').textContent`)).toBe("In use now");
      expect(await page.evaluate(`document.querySelectorAll('[data-accounts] [data-account]').length`)).toBe(1);
      const detail = await chrome.open(server.address + "/phase/2b", { width, clock: USAGE_LIMIT_NOW, timeZone: "America/New_York" });
      try {
        // What the session said and did, in order, an error of no action by its source, and what ran folded until asked for (Kiln Follow Your Run UI AC-SESSION-01).
        await detail.waitFor(`document.querySelectorAll('[data-output-entry]').length === 4`);
        expect(await detail.evaluate(`Array.from(document.querySelectorAll('[data-output-entry]'),e=>e.dataset.entryKind)`)).toEqual(["say", "note", "action", "say"]);
        await detail.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent==='With command output').click()`);
        await detail.waitFor(`!!document.querySelector('[data-action-output]')`);
        const text = await detail.evaluate<string>(`document.body.textContent`);
        for (const expected of ["codex-local-screen", "codex-native-screen", "GPT-6.1-Sol", "Requested: gpt-6.1-sol · high effort", "Effective configuration: gpt-6.1-sol · high effort", "Observed turn screen-turn: gpt-6.1-sol · high effort", "10:58 AM", "Provider error detail", "Expected command output; exit 0"]) expect(text).toContain(expected);
        server.send("output", { sessionId: "codex-local-screen", lines: [{ line: 5, at: "2026-10-17T15:47:00Z", source: "codex", text: "Live Codex result" }] });
        await detail.waitFor(`document.body.textContent.includes('Live Codex result')`);
        expect(await detail.evaluate(`[...document.querySelectorAll('[data-output-entry]')].at(-1).querySelector("p").textContent.trim()`)).toBe("Live Codex result");
        expect(detail.problems).toEqual([]);
      } finally { await detail.close(); }
      const paused = codex(pausedSnapshot()); paused.accounts.entries = [codexEntry({ tag: "first_choice", subject: "2b", identity: "codex-screen@example.test", plan: "pro", switchAccount: true })];
      server.send("snapshot", paused);
      const held = await chrome.open(server.address, { width, clock: USAGE_LIMIT_NOW });
      try {
        await held.waitFor(`${codexCard}?.querySelector('[data-switch-account]')`);
        await held.click("[data-switch-account]");
        await held.waitFor(`${codexCard}.querySelector('[data-command]')`);
        expect(await held.evaluate(`${codexCard}.querySelector('[data-command]').dataset.command`)).toBe("codex login");
        expect(await held.evaluate(`${codexCard}.querySelector('.aname').textContent`)).toBe("Codex");
        expect(await held.evaluate(`document.querySelectorAll('[data-accounts] [data-account]').length`)).toBe(1);
        expect(await held.evaluate(`document.querySelector('[data-accounts]').textContent`)).not.toContain("claude auth login");
        expect(await held.evaluate(`document.body.textContent`)).toContain("Nothing is running.");
        // Finish the page's asset loads before deliberately taking its server down.
        await held.evaluate(`document.fonts.ready.then(() => true)`);
        expect(held.problems).toEqual([]);
        // Ending this fixture's SSE stream deliberately produces a browser network error.
        await server.close(); await held.waitFor(`document.body.textContent.includes('Disconnected from Kiln')`);
        expect(await held.evaluate(`document.querySelector('[data-resume-run]').disabled`)).toBe(true);
        expect(held.problems.filter(problem => !problem.includes("ERR_INCOMPLETE_CHUNKED_ENCODING") || !problem.includes("/api/events"))).toEqual([]);
      } finally { await held.close(); }
    } finally { await page.close(); await server.close(); }
  }
});
