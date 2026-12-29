import { useAgent, withBillingCards } from "../test-support/sample-snapshots.js";
// Real server, engine, Git, metadata process pipes and Chrome; no paid inference.
import { writeFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { installCodexMetadataFixture } from "../test-support/codex-metadata-fixture.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { documentsFoundSnapshot, runningSnapshot } from "../test-support/sample-snapshots.js";
import type { Snapshot } from "../engine/snapshot.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { startLocalServer, type LocalServer } from "./local-server.js";
import { prdTreeAtHead } from "../engine/worktree-setup.js";
import { Engine } from "../engine/engine.js";
import { readPlanAt } from "../engine/plan-reading.js";
import { codexBillingSummary } from "../billing/codex.js";
import { runPrdOn, writeSettings } from "../test-support/model-choices.js";
import { limitName } from "../engine/accounts.js";
import { buildSnapshot } from "../engine/snapshot.js";
let h: Harness; let chrome: HeadlessChrome | undefined; let server: LocalServer | undefined;
afterEach(async () => { await chrome?.close(); chrome = undefined; await server?.close(); server = undefined; await h?.cleanup(); });
// Each account is an entry in the Accounts card (Kiln Accounts and Usage AC-ACCT-01); its billing
// card's facts are in the entry's Details (AC-ACCT-05).
const panel = `document.querySelector('[data-accounts] [data-account^="codex:"]')`;
const claudePanel = `document.querySelector('[data-accounts] [data-account^="claude_code:"]')`;
/** The Codex entry's Details text, opening Details when a new entry has them closed; "" until then. */
const details = `(() => { const entry = ${panel}; if (!entry) return ""; const open = entry.querySelector('[data-details]'); if (!open) { [...entry.querySelectorAll('button')].find(b => b.textContent.trim() === 'Details')?.click(); return ""; } return open.innerText; })()`;
const separate = `document.querySelector('[data-separate-charges]')`;
// Kiln Home Status and Navigation AC-BILL-01 and AC-BILL-03: a run on subscriptions shows one card for each account and no spending list.
it("gives each signed-in subscription its own account card, with no spending card, warning or tick", async () => {
  h = await createHarness({ sessions: [], reviewSpending: false });
  const fixture = installCodexMetadataFixture(h.sandbox);
  const { paths, record } = h.engine;
  h.engine.close();
  const env = { ...h.env, KILN_CODEX_METADATA: fixture.env.KILN_CODEX_METADATA };
  writeSettings(env, { rows: { audits: { first: { agentId: "codex", family: "sol", effort: "high" }, fallback: { agentId: "claude_code", family: "opus", effort: "high" } } } });
  const plan = readPlanAt(h.repository, paths.prdDirectoryFromRoot);
  if (!plan.ok) throw new Error(plan.problem);
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env }, h.repository, paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths, record, startPlan: plan.plan, tools: { ...h.tools, codex: fixture.executable }, env, stateDirectory: h.stateDirectory });
  await h.engine.refreshAgents();
  server = await startLocalServer({ engine: h.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: record.token });
  chrome = await launchChrome();
  const page = await chrome.open(server.address, { width: 360 });
  try {
    await page.waitFor(`document.querySelector('[data-every-limit]')`);
    await page.click("[data-every-limit]");
    await page.waitFor(`${panel}?.querySelector('.aemail')?.textContent.includes('fixture@example.test') && ${claudePanel}?.querySelector('.aemail')?.textContent.includes('alex@acme-shop.dev')`);
    expect(await page.evaluate(`document.querySelectorAll('[data-accounts] [data-account]').length`)).toBe(4);
    // Cursor CLI isn't installed and the run doesn't use it: one line saying how to install it, in real Chrome (AC-ACCT-01).
    expect(await page.evaluate(`document.querySelector('[data-accounts] [data-account^="cursor:"]').innerText`)).toMatch(/Not used by this run\s+Not installed\. Install the Grok Build command \(agent\) on PATH and sign in with agent login, then press Refresh in the Accounts card\.$/);
    expect(await page.evaluate(`${panel}.innerText`)).toContain("ChatGPT pro");
    expect(await page.evaluate(`${claudePanel}.innerText`)).toContain("Max plan · Usage credits off");
    expect(await page.evaluate(`document.querySelector('[aria-label="Spending review"]')`)).toBeNull();
    expect(await page.evaluate(separate)).toBeNull();
    expect(await page.evaluate(`document.querySelectorAll('[data-accounts] input').length`)).toBe(0);
    expect(await page.evaluate<string>(`document.body.innerText`)).not.toMatch(/Spending for this execution|Recheck spending|Charged separately|Allow separate charges|Credit draw after the included allowance/);
    expect(h.engine.billing.view.canLaunch).toBe(true);
    expect(h.claudeCalls()).toEqual([]);
    expect(fixture.calls().some(c => c.method === "turn/start")).toBe(false);
  } finally { await page.close(); }
});
it("shows neutral optional credits, preserves all usage rows, rejects API/provider access, and switches agents without identity leaks", async () => {
  h = await createHarness({ sessions: [] }); const f = installCodexMetadataFixture(h.sandbox);
  const record = h.engine.record; const paths = h.engine.paths; h.engine.close();
  const prdTree = await prdTreeAtHead({ git: h.tools.git, env: h.env }, h.repository, paths.prdDirectoryFromRoot);
  h.engine = new Engine({ prdTree: prdTree!, paths, record, tools: { ...h.tools, codex: f.executable }, env: f.env, stateDirectory: h.stateDirectory });
  await runPrdOn(h.engine);
  server = await startLocalServer({ engine: h.engine, documents: documentsFoundSnapshot().documents!, port: 0, folderName: "customer-returns", featureName: "Customer returns", token: record.token });
  chrome = await launchChrome();
  for (const width of [360, 1280]) {
    const page = await chrome.open(server.address, { width });
    try {
      await page.waitFor(`${panel}?.innerText.includes('ChatGPT pro')`);
      await page.evaluate(`document.querySelector('[data-start] .refined input').click()`);
      await page.waitFor(`!document.querySelector('[data-start] .go').disabled`);
      expect(await page.evaluate(`${panel}.querySelector('.aemail').textContent`)).toBe("fixture@example.test · ChatGPT pro");
      await page.waitFor(`${details}.includes('ChatGPT usage settings')`);
      const text = await page.evaluate<string>(`${panel}.textContent`);
      expect(text).toContain("ChatGPT plan.");
      expect(text).not.toMatch(/unlimited|disabled|warning|Available workspace credits/i);
      expect(await page.evaluate(`${panel}.querySelector('input')`)).toBeNull();
      expect(buildSnapshot(h.engine).billingCards.find(card => card.agentId === "codex")?.held).toBeFalsy();
      expect(await page.evaluate(`${panel}.querySelector('[data-details] a').href`)).toBe("https://chatgpt.com/codex/settings/usage");
      expect(await page.evaluate(`document.querySelector('[data-start] .go').disabled`)).toBe(false);
      // Every usage row the reading holds is on the entry, under the card's name for it (Kiln Accounts and Usage, "Limit names").
      const windows = [...new Set(h.engine.accountReadings().find(reading => reading.agentId === "codex")!.limits.map(row => limitName("codex", row)))];
      expect(windows.length).toBeGreaterThan(0);
      for (const label of windows) expect(await page.evaluate(`!!${panel}.querySelector('[data-limit=${JSON.stringify(label)}]')`)).toBe(true);
      expect(await page.evaluate(`${panel}.querySelectorAll('[data-limit]').length`)).toBe(windows.length);
      expect(await page.evaluate(separate)).toBeNull();
      const usage = { accountId: "fixture-account", ordinaryUsageAllowed: false, rateLimitsByLimitId: { a: { credits: { balance: "50", hasCredits: true, unlimited: true, privateField: "credit-secret-canary" }, primary: { usedPercent: 12, windowDurationMins: 1440 } }, b: { credits: { hasCredits: false, unlimited: false }, secondary: { usedPercent: 45 } } } };
      f.set({ usage }); await h.engine.refreshAgents();
      await page.waitFor(`/Workspace credits \\[a\\]\\s*50 ·/.test(${details})`);
      expect(await page.evaluate<string>(details)).toMatch(/Workspace credits \[b\]\s*None reported ·/);
      expect(await page.evaluate(`${panel}.textContent`)).not.toMatch(/unlimited|auto-reload|enabled/i);
      // Credits are no meter: the entry's meters are its usage limits' alone.
      expect(await page.evaluate(`${panel}.querySelectorAll('[role=meter]').length`)).toBe(await page.evaluate(`${panel}.querySelectorAll('[data-limit][data-state=read]').length`));
      expect(await page.evaluate(`[...${panel}.querySelectorAll('[role=meter]')].every(meter => !/credit/i.test(meter.getAttribute('aria-label')))`)).toBe(true);
      expect(await page.evaluate(`${panel}.querySelectorAll('input').length`)).toBe(0);
      // A subscription's credit terms are no spending list on the page (AC-BILL-03).
      expect(await page.evaluate(separate)).toBeNull();
      expect(await page.evaluate<string>(`document.body.innerText`)).not.toContain("Credit draw after the included allowance");
      expect(h.engine.billing.forTarget({ agentId: "codex", model: "" }).canLaunch).toBe(true);
      // Wait for the page to receive the completed refresh. The subscription controls credit use.
      await page.waitFor(`!document.querySelector('[data-start] .go').disabled`);
      const safeResponse = await fetch(new URL("/api/snapshot", server.address), { headers: { "X-Kiln-Token": record.token } });
      expect(await safeResponse.text()).not.toContain("credit-secret-canary");
      expect(JSON.stringify(h.engine.record)).not.toContain("credit-secret-canary");
      expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
      writeFileSync(`/tmp/kiln-codex-billing-${width}.png`, await page.screenshot());
      f.set({ accounts: [{ account: { type: "chatgpt" } }] }); await h.engine.refreshAgents();
      // An account with no identity can't be tied to the usage reading: the attempt failed, so the
      // entry keeps the last good reading's identity, reads every limit Unknown with the failure's
      // time (Kiln Accounts and Usage AC-READ-02), and its billing card says why it can't be used.
      await page.waitFor(`!!${panel}?.querySelector('[data-unusable]') && ${panel}.textContent.includes('Usage could not be read')`);
      expect(await page.evaluate(`[...${panel}.querySelectorAll('[data-limit]')].every(row => row.dataset.state === 'unknown')`)).toBe(true);
      expect(await page.evaluate(`${panel}.querySelectorAll('[role=meter]').length`)).toBe(0);
      expect(h.engine.accountReadings().find(reading => reading.agentId === "codex")!.status).toBe("failed");
      expect(buildSnapshot(h.engine).billingCards.find(card => card.agentId === "codex")).toMatchObject({ identity: "Account identity unavailable", plan: "Plan unavailable" });
      expect(await page.evaluate(`document.querySelector('[data-start] .go').disabled`)).toBe(true);
      f.set({ apiKey: true }); await h.engine.refreshAgents();
      await page.waitFor(`${panel}?.innerText.includes('codex login')`);
      expect(await page.evaluate(`document.querySelector('[data-start] .go').disabled`)).toBe(true);
      expect(await page.evaluate(`${panel}.querySelector('input')`)).toBeNull();
      f.set({ provider: "other" }); await h.engine.refreshAgents();
      await page.waitFor(`${panel}?.innerText.includes('OpenAI provider')`);
      expect(await page.evaluate(`document.querySelector('[data-start] .go').disabled`)).toBe(true);
      f.set({ configError: true }); await h.engine.refreshAgents();
      await page.waitFor(`${panel}?.textContent.includes('Could not inspect Codex provider and hooks')`);
      expect(await page.evaluate(`document.querySelector('[data-start] .go').disabled`)).toBe(true);
      const origin = new URL(server.address).origin;
      const denied = await fetch(`${origin}/api/billing/approval`, { method: "POST", headers: { "X-Kiln-Token": record.token, origin, "Content-Type": "application/json" }, body: JSON.stringify({ approved: true }) });
      expect(denied.status).toBe(400); expect(await denied.text()).toContain("Specify the execution");
      await runPrdOn(h.engine, { agentId: "claude_code", model: "opus", effort: "medium" }); await h.engine.refreshBilling();
      await page.waitFor(`${claudePanel}`);
      expect(await page.evaluate(`document.body.innerText`)).not.toContain("ChatGPT personal credits");
      f.set({}); await runPrdOn(h.engine);
      await page.waitFor(`${panel}?.querySelector('.aemail')?.textContent.includes('fixture@example.test')`);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); }
  }
  expect(f.calls().every(c => !/^(turn|thread)\//.test(c.method))).toBe(true); expect(h.claudeCalls()).toEqual([]);
});

it("keeps launched billing separate from the next account in Details and freezes the entry on disconnect", async () => {
  const snapshot = runningSnapshot(); useAgent(snapshot, "codex");
  for (const phase of snapshot.phases) if (phase.details) Object.assign(phase.details, { agentId: "codex", agent: "Codex", model: "GPT-6.1-Sol" });
  Object.assign(snapshot.current!, { agentId: "codex", agent: "Codex", model: "GPT-6.1-Sol", effort: "high" });
  // The run's Audits choice is on Codex too (Kiln Phase Model Tiers AC-OTHER-01).
  snapshot.settings.models.audits.choice = { agentId: "codex", agent: "Codex", model: "gpt-6.1-sol", modelName: "GPT-6.1-Sol", effort: "high" };
  const at = new Date().toISOString();
  const lastLaunch = codexBillingSummary({ startedAt: at, updatedAt: at, limits: [], email: "launch@example.test", plan: "business", accountId: "launch-workspace", credits: [{ scope: "workspace", bucketId: "codex", accountId: "launch-workspace", observedAt: at, balance: "50" }] });
  const next = { ...lastLaunch }; delete next.credits;
  snapshot.agents[0]!.billing = { executionId: "fixture", pending: false, canLaunch: true, lastLaunch, next: { ...next, email: "next@example.test", accountId: "next-workspace", readingId: "", canApprove: false, canClear: false } };
  // The entry is the server's: the next account's identity and plan, its two usage rows under the card's names, and its billing card.
  const entryOf = (shown: Snapshot) => {
    withBillingCards(shown);
    shown.accounts.entries = [{ id: "codex:", agentId: "codex", agent: "Codex", tag: "in_use", shown: "in_use", identity: shown.agents[0]!.billing!.next!.email!, plan: "pro", usage: "read", readAt: at, billingLine: "ChatGPT plan.", billing: shown.billingCards[0]!,
      limits: [{ label: "Daily inference · primary", state: "read", percent: 31, near: false }, { label: "Other allowance · secondary", state: "read", percent: 12, near: false }] }];
    return shown;
  };
  entryOf(snapshot);
  chrome = await launchChrome();
  for (const width of [360, 1280]) {
    const fixture = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
    const page = await chrome.open(fixture.address, { width });
    try {
      await page.waitFor(`${details}.includes('Billing at the last launch')`);
      expect(await page.evaluate(`${panel}.querySelector('.aemail').textContent`)).toBe("next@example.test · pro");
      const shown = await page.evaluate<string>(details);
      for (const expected of ["Billing at the last launch", "ChatGPT account, Enterprise, launch@example.test, account launch-workspace", "Account ID", "next-workspace"]) expect(shown).toContain(expected);
      expect(shown).toMatch(/Workspace credits at the last launch \[codex\]\s*50 · workspace account launch-workspace/);
      // The next reading has no credits of its own: the launch's are never shown as the next account's.
      expect(shown).not.toMatch(/Workspace credits \[codex\]/);
      expect(await page.evaluate(`${panel}.querySelectorAll('input').length`)).toBe(0);
      const rendered = await page.evaluate<string>(`${panel}.textContent`);
      expect(rendered).toContain("Daily inference · primary"); expect(rendered).toContain("Other allowance · secondary");
      expect(rendered).not.toMatch(/Fable|Opus/);
      writeFileSync(`/tmp/kiln-codex-billing-running-${width}.png`, await page.screenshot());
      const creditOnly = structuredClone(snapshot);
      creditOnly.agents[0]!.billing!.next = { ...lastLaunch, credits: [{ ...lastLaunch.credits![0]!, balance: "75" }], readingId: "", canApprove: false, canClear: false };
      fixture.send("snapshot", entryOf(creditOnly));
      await page.waitFor(`/Workspace credits \\[codex\\]\\s*75 ·/.test(${details})`);
      expect(await page.evaluate(`${panel}.querySelector('.aemail').textContent`)).toBe("launch@example.test · pro");
      expect(await page.evaluate<string>(details)).toContain("ChatGPT account, Enterprise");
      // The launch's own credits stay beside the next reading's.
      expect(await page.evaluate<string>(details)).toMatch(/Workspace credits at the last launch \[codex\]\s*50 ·/);
      fixture.send("snapshot", snapshot);
      await page.waitFor(`${panel}.querySelector('.aemail').textContent.includes('next@example.test') && !${details}.includes('75')`);
      await page.evaluate(`document.fonts.ready.then(() => true)`);
      await fixture.close(); await page.waitFor(`document.body.textContent.includes('Disconnected from Kiln')`);
      // Disconnected, the entry keeps the last known account and billing, and nothing in the card can act.
      expect(await page.evaluate(`${panel}.querySelector('.aemail').textContent`)).toBe("next@example.test · pro");
      expect(await page.evaluate<string>(details)).toContain("Last known billing at the last launch");
      expect(await page.evaluate<string>(details)).toMatch(/Last known workspace credits at the last launch \[codex\]\s*50 ·/);
      writeFileSync(`/tmp/kiln-codex-billing-disconnected-${width}.png`, await page.screenshot());
      expect(await page.evaluate(`document.querySelector('[data-accounts] button[data-refresh]').disabled`)).toBe(true);
      expect(await page.evaluate(`document.querySelectorAll('[data-accounts] input').length`)).toBe(0);
      expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
    } finally { await page.close(); await fixture.close(); }
  }
});
