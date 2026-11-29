import { inUse, useAgent } from "../test-support/sample-snapshots.js";
// Real server, engine, Git, metadata process pipes and Chrome; no paid inference.
import { writeFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { createHarness, type Harness } from "../test-support/engine-harness.js";
import { installCodexMetadataFixture } from "../test-support/codex-metadata-fixture.js";
import { launchChrome, type HeadlessChrome } from "../test-support/headless-chrome.js";
import { documentsFoundSnapshot, runningSnapshot } from "../test-support/sample-snapshots.js";
import { serveViewFixture } from "../test-support/view-fixture-server.js";
import { startLocalServer, type LocalServer } from "./local-server.js";
import { prdTreeAtHead } from "../engine/worktree-setup.js";
import { Engine } from "../engine/engine.js";
import { readPlanAt } from "../engine/plan-reading.js";
import { codexBillingSummary } from "../billing/codex.js";
import { runPrdOn, writeSettings } from "../test-support/model-choices.js";
let h: Harness; let chrome: HeadlessChrome | undefined; let server: LocalServer | undefined;
afterEach(async () => { await chrome?.close(); chrome = undefined; await server?.close(); server = undefined; await h?.cleanup(); });
const review = `document.querySelector('[aria-label="Spending review"]')`;
const panel = `document.querySelector('[aria-label="Codex billing"]')`;
it("groups reachable choices by payer and records the warning independently of advance paid permission", async () => {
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
  const groups = `Array.from(${review}.querySelectorAll('h3')).map(h => h.textContent.trim())`;
  const labels = `Array.from(${review}.querySelectorAll('label'))`;
  const warning = "I understand this run can spend credits or incur charges if my account settings allow it. Kiln cannot stop those charges.";
  const paid = `${labels}.find(l => l.textContent.trim().startsWith('Allow alex@acme-shop.dev')).querySelector('input')`;
  try {
    await page.waitFor(`${review} && ${groups}.includes('fixture@example.test') && ${groups}.includes('alex@acme-shop.dev')`);
    expect(await page.evaluate(groups)).toHaveLength(2);
    expect(await page.evaluate(`${labels}.filter(l => l.textContent.trim() === ${JSON.stringify(warning)}).length`)).toBe(2);
    expect(await page.evaluate(`${review}.querySelectorAll('input:checked').length`)).toBe(0);
    const text = await page.evaluate<string>(`${review}.innerText`);
    expect(text).toContain("Phase 1"); expect(text).toContain("the delivery audit");
    expect(await page.evaluate(`${review}.querySelector('details a[href="https://claude.ai/settings/usage"]') !== null`)).toBe(true);
    await page.waitFor(`!${paid}.disabled`);
    await page.evaluate(`${paid}.click()`);
    await page.waitFor(`${paid}.checked && !${paid}.disabled`);
    expect(await page.evaluate(`${review}.querySelectorAll('input:checked').length`)).toBe(1);
    expect(h.engine.billing.view.canLaunch).toBe(false);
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
      await page.waitFor(`${panel}?.innerText.includes('ChatGPT account')`);
      await page.evaluate(`document.querySelector('#refined').click()`);
      if (width === 1280) {
        // The preceding credit balance was known payable. Losing that field cannot restore the warning-only route.
        await page.waitFor(`${review}.querySelector("input:not(:checked):not(:disabled)") && document.querySelector("button.start").disabled`);
        await page.evaluate(`${review}.querySelector("input").click()`);
      }
      await page.waitFor(`!document.querySelector('button.start').disabled`);
      expect(await page.evaluate(`${panel}.querySelector('.billing-title').nextElementSibling.textContent`)).toBe("fixture@example.test");
      const text = await page.evaluate<string>(`${panel}.textContent`);
      expect(text).toContain("Billing follows your ChatGPT account settings."); expect(text).toContain("Plan: pro");
      expect(text).not.toMatch(/unlimited|disabled|warning|Available workspace credits/);
      expect(await page.evaluate(`${panel}.querySelector('input')`)).toBeNull();
      expect(await page.evaluate(`${panel}.classList.contains('held')`)).toBe(false);
      expect(await page.evaluate(`${panel}.querySelector('a').href`)).toBe("https://chatgpt.com/codex/settings/usage");
      expect(await page.evaluate(`document.querySelector('button.start').disabled`)).toBe(false);
      const windows = h.engine.readers.codex.state.account!.limits.map(row => row.label);
      for (const label of windows) expect(await page.evaluate(`document.body.innerText`)).toContain(label);
      if (width === 1280) {
        await page.evaluate(`${review}.querySelector("input:checked").click()`);
        await page.waitFor(`document.querySelector("button.start").disabled`);
      }
      const usage = { accountId: "fixture-account", ordinaryUsageAllowed: false, rateLimitsByLimitId: { a: { credits: { balance: "50", hasCredits: true, unlimited: true, privateField: "credit-secret-canary" }, primary: { usedPercent: 12, windowDurationMins: 1440 } }, b: { credits: { hasCredits: false, unlimited: false }, secondary: { usedPercent: 45 } } } };
      f.set({ usage }); await h.engine.refreshAgents();
      await page.waitFor(`${panel}.innerText.includes('credits [a]: 50')`);
      expect(await page.evaluate(`${panel}.textContent`)).toContain("credits [b]: None reported");
      expect(await page.evaluate(`${panel}.textContent`)).not.toMatch(/unlimited|auto-reload|enabled/);
      expect(await page.evaluate(`${panel}.querySelectorAll('[role=meter],input').length`)).toBe(0);
      await page.waitFor(`${review}.innerText.includes("Credit draw after the included allowance")`);
      expect(await page.evaluate(`${review}.querySelector('input').checked`)).toBe(false);
      expect(await page.evaluate(`document.querySelector('button.start').disabled`)).toBe(true);
      const safeResponse = await fetch(new URL("/api/snapshot", server.address), { headers: { "X-Kiln-Token": record.token } });
      expect(await safeResponse.text()).not.toContain("credit-secret-canary");
      expect(JSON.stringify(h.engine.record)).not.toContain("credit-secret-canary");
      expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
      writeFileSync(`/tmp/kiln-codex-billing-${width}.png`, await page.screenshot());
      f.set({ accounts: [{ account: { type: "chatgpt" } }] }); await h.engine.refreshAgents();
      await page.waitFor(`${panel}.textContent.includes('Account identity unavailable') && ${panel}.textContent.includes('Plan unavailable')`);
      expect(await page.evaluate(`document.querySelector('button.start').disabled`)).toBe(true);
      f.set({ apiKey: true }); await h.engine.refreshAgents();
      await page.waitFor(`${panel}.innerText.includes('codex login')`);
      expect(await page.evaluate(`document.querySelector('button.start').disabled`)).toBe(true);
      expect(await page.evaluate(`${panel}.querySelector('input')`)).toBeNull();
      f.set({ provider: "other" }); await h.engine.refreshAgents();
      await page.waitFor(`${panel}.innerText.includes('OpenAI provider')`);
      expect(await page.evaluate(`document.querySelector('button.start').disabled`)).toBe(true);
      f.set({ configError: true }); await h.engine.refreshAgents();
      await page.waitFor(`${panel}.textContent.includes('Could not inspect Codex provider and hooks')`);
      expect(await page.evaluate(`document.querySelector('button.start').disabled`)).toBe(true);
      const origin = new URL(server.address).origin;
      const denied = await fetch(`${origin}/api/billing/approval`, { method: "POST", headers: { "X-Kiln-Token": record.token, origin, "Content-Type": "application/json" }, body: JSON.stringify({ approved: true }) });
      expect(denied.status).toBe(400); expect(await denied.text()).toContain("Specify the execution");
      await runPrdOn(h.engine, { agentId: "claude_code", model: "opus", effort: "medium" }); await h.engine.refreshBilling();
      await page.waitFor(`document.querySelector('[aria-label="Claude billing"]')`);
      await page.waitFor(`${review}.innerText.includes("Claude Code")`);
      expect(await page.evaluate(`${review}.innerText`)).not.toContain("ChatGPT personal credits");
      f.set({}); await runPrdOn(h.engine);
      await page.waitFor(`${panel}?.innerText.includes('fixture@example.test')`);
      expect(page.problems).toEqual([]);
    } finally { await page.close(); }
  }
  expect(f.calls().every(c => !/^(turn|thread)\//.test(c.method))).toBe(true); expect(h.claudeCalls()).toEqual([]);
});

it("keeps launched identity/credits separate from the next account and freezes them on disconnect", async () => {
  const snapshot = runningSnapshot(); useAgent(snapshot, "codex");
  for (const phase of snapshot.phases) if (phase.details) Object.assign(phase.details, { agentId: "codex", agent: "Codex", model: "GPT-6.1-Sol" });
  Object.assign(snapshot.current!, { agentId: "codex", agent: "Codex", model: "GPT-6.1-Sol", effort: "high" });
  // The run's Audits choice is on Codex too, as its settings' Audits line shows (Kiln Phase Model Tiers AC-OTHER-01).
  snapshot.settings.models.audits.choice = { agentId: "codex", agent: "Codex", model: "gpt-6.1-sol", modelName: "GPT-6.1-Sol", effort: "high" };
  const at = new Date().toISOString();
  inUse(snapshot).account = { agentId: "codex", startedAt: at, updatedAt: at, email: "next@example.test", accountId: "next-workspace", plan: "pro", limits: [
    { id: "codex:primary", kind: "codex:primary", label: "Daily inference · primary", shortLabel: "Daily inference · primary", durationMinutes: 1440, percent: 31, nearLimit: false },
    { id: "other:secondary", kind: "other:secondary", label: "Other allowance · secondary", shortLabel: "Other allowance · secondary", percent: 12, nearLimit: false },
  ] };
  const lastLaunch = codexBillingSummary({ startedAt: at, updatedAt: at, limits: [], email: "launch@example.test", plan: "business", accountId: "launch-workspace", credits: [{ scope: "workspace", bucketId: "codex", accountId: "launch-workspace", observedAt: at, balance: "50" }] });
  const next = { ...lastLaunch }; delete next.credits;
  inUse(snapshot).billing = { executionId: "fixture", pending: false, canLaunch: true, lastLaunch, next: { ...next, email: "next@example.test", accountId: "next-workspace", readingId: "", canApprove: false, canClear: false } };
  chrome = await launchChrome();
  for (const width of [360, 1280]) {
    const fixture = await serveViewFixture({ port: 0, folder: "customer-returns", snapshot });
    const page = await chrome.open(fixture.address, { width });
    try {
      await page.waitFor(`${panel}?.innerText.includes('launch@example.test')`);
      const text = await page.evaluate<string>(`${panel}.textContent`);
      for (const expected of ["Billing used to launch this session", "launch@example.test", "credits [codex]: 50", "Billing for the next run", "next@example.test"]) expect(text).toContain(expected);
      expect(await page.evaluate(`${panel}.querySelectorAll('input').length`)).toBe(0);
      const rendered = await page.evaluate<string>(`document.body.textContent`);
      expect(rendered).toContain("Daily inference · primary"); expect(rendered).toContain("Other allowance · secondary");
      expect(rendered).not.toMatch(/Fable|Opus/);
      writeFileSync(`/tmp/kiln-codex-billing-running-${width}.png`, await page.screenshot());
      const creditOnly = structuredClone(snapshot);
      inUse(creditOnly).billing!.next = { ...lastLaunch, credits: [{ ...lastLaunch.credits![0]!, balance: "75" }], readingId: "", canApprove: false, canClear: false };
      inUse(creditOnly).account!.email = "launch@example.test"; inUse(creditOnly).account!.accountId = "launch-workspace";
      fixture.send("snapshot", creditOnly);
      await page.waitFor(`${panel}.textContent.includes('credits [codex]: 75')`);
      expect(await page.evaluate(`${panel}.textContent`)).toContain("credits [codex]: 50");
      expect(await page.evaluate(`${panel}.textContent`)).toContain("Billing for the next run");
      fixture.send("snapshot", snapshot);
      await page.waitFor(`${panel}.textContent.includes('next@example.test') && !${panel}.textContent.includes('credits [codex]: 75')`);
      await page.evaluate(`document.fonts.ready.then(() => true)`);
      await fixture.close(); await page.waitFor(`${panel}.textContent.includes('Last known billing for this session')`);
      expect(await page.evaluate(`${panel}.textContent`)).toContain("Last known workspace credits [codex]: 50");
      writeFileSync(`/tmp/kiln-codex-billing-disconnected-${width}.png`, await page.screenshot());
      expect(await page.evaluate(`${panel}.querySelectorAll('button,input').length`)).toBe(0);
      expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
    } finally { await page.close(); await fixture.close(); }
  }
});
