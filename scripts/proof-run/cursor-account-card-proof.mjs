// Opt-in, authenticated proof: npm run build && node scripts/proof-run/cursor-account-card-proof.mjs
// Kiln Home Status and Navigation, Phase 4 (technical design, Delivery; AC-BILL-04): the built
// `kiln run`, on a disposable two-phase PRD whose phases are set to two Cursor CLI models, shows
// Cursor CLI's account card from the real CLI's account and usage reads. The proof compares the
// card's account and plan with what `agent about` and `agent status` report when asked directly,
// checks each usage line is a percentage with the time it was read (or Unknown with a reason,
// never 0% for an unread pool), and that `kiln status --json` carries the same card.
// Nothing is started: no session launches and no model request is made. Everything (repository,
// a local bare origin, Kiln's state) is under a fresh temporary folder, removed at the end unless
// KILN_PROOF_KEEP=1. The Cursor sign-in is the person's own. The result is printed as one JSON
// line, with the account's email shortened to its first letter and its domain.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const CLI = fileURLToPath(new URL('../../dist/cli.js', import.meta.url));
const STAND_INS = fileURLToPath(new URL('../../test/stand-ins/', import.meta.url));
const FOLDER = 'docs/prds/card-proof';
// One model from each of Cursor's pools on a personal Pro account: Cursor models, which Cursor CLI reports, and Other models, which it doesn't.
const MODELS = { 1: process.env.KILN_PROOF_MODEL_ONE ?? 'composer-2.5', 2: process.env.KILN_PROOF_MODEL_TWO ?? 'claude-opus-4-8' };
const log = (what, data = {}) => console.error(JSON.stringify({ at: new Date().toISOString(), what, ...data }));
async function waitFor(check, ms, what) {
  const end = Date.now() + ms;
  for (;;) { const value = await check(); if (value) return value; if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`); await delay(500); }
}
const shortened = email => typeof email === 'string' && email.includes('@') ? `${email[0]}…@${email.split('@')[1]}` : email;

const root = realpathSync(mkdtempSync(join(tmpdir(), 'kiln-cursor-card-')));
const repository = join(root, 'proof-shop'); const github = join(root, 'github'); const bin = join(root, 'bin');
mkdirSync(repository); mkdirSync(join(github, 'acme'), { recursive: true }); mkdirSync(bin);
writeFileSync(join(root, 'empty.gitconfig'), '[gc]\n\tauto = 0\n[maintenance]\n\tauto = false\n[user]\n\tname = Kiln Card Proof\n\temail = proof@example.invalid\n');
const ssh = join(root, 'ssh-stand-in.sh');
writeFileSync(ssh, `#!/bin/sh\nfor last; do :; done\ncd '${github}' && eval "git \${last#git-}"\n`); chmodSync(ssh, 0o755);
writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(STAND_INS, 'gh-stand-in.mjs')}" "$@"\n`, { mode: 0o755 });
writeFileSync(join(root, 'gh.json'), JSON.stringify({ pulls: [] }));
const env = {
  ...process.env, GIT_CONFIG_GLOBAL: join(root, 'empty.gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_SSH_COMMAND: `sh '${ssh}'`, GIT_OPTIONAL_LOCKS: '0',
  XDG_STATE_HOME: join(root, 'state'), KILN_NO_BROWSER: '1', KILN_STANDIN_GH_STATE: join(root, 'gh.json'), PATH: [bin, process.env.PATH].join(delimiter),
};
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
git(github, 'init', '-q', '--bare', '-b', 'develop', join(github, 'acme', 'proof-shop.git'));
git(repository, 'init', '-q', '-b', 'develop');
git(repository, 'remote', 'add', 'origin', 'git@github.com:acme/proof-shop.git');
mkdirSync(join(repository, FOLDER), { recursive: true });
const docs = {
  'card-proof-prd.md': '# PRD: Card proof\n\n## Acceptance Criteria\n\n- [ ] **AC-PROOF-01 — One.** The first thing.\n- [ ] **AC-PROOF-02 — Two.** The second thing.\n',
  'technical-design.md': '# Technical Design: Card proof\n\n| Criteria | Where |\n|---|---|\n| AC-PROOF-01 to 02 | Nowhere |\n',
  'phase-1-one.md': `# Phase 1: One\n\n**Parent PRD:** ${FOLDER}/card-proof-prd.md\n\n## Acceptance criteria covered\nAC-PROOF-01\n\n## Phase dependencies\nNone.\n`,
  'phase-2-two.md': '# Phase 2: Two\n\n## Acceptance criteria covered\nAC-PROOF-02\n\n## Phase dependencies\nPhase 1.\n',
};
for (const [name, content] of Object.entries(docs)) writeFileSync(join(repository, FOLDER, name), content);
git(repository, 'add', '-A'); git(repository, 'commit', '-qm', 'test(proof): seed the disposable card proof');
git(repository, 'push', '-qu', 'origin', 'develop');

const run = spawn(process.execPath, [CLI, 'run', FOLDER], { cwd: repository, env, stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
run.stdout.setEncoding('utf8').on('data', text => (out += text)); run.stderr.setEncoding('utf8').on('data', text => (out += text));
const result = { root, models: MODELS };
// The Cursor agent as the last snapshot showed it, reported when a wait times out.
let lastCursor;
try {
  const address = await waitFor(() => /(http:\/\/(?:127\.0\.0\.1|localhost):\d+[^\s]*?)[.,]?(?:\s|$)/.exec(out)?.[1], 60_000, "the run's address");
  const origin = new URL(address).origin;
  const token = /name="kiln-token" content="([^"]+)"/.exec(await (await globalThis.fetch(address)).text())[1];
  const headers = { 'X-Kiln-Token': token, Origin: origin, 'Content-Type': 'application/json' };
  const snapshot = async () => await (await globalThis.fetch(`${origin}/api/snapshot`, { headers })).json();
  // The exact configurations the signed-in account offers for the two models, as the row editor lists them.
  const offered = await waitFor(async () => {
    const cursor = (await snapshot()).agents?.find(agent => agent.agentId === 'cursor');
    lastCursor = cursor && { installed: cursor.installed, models: cursor.models?.map(one => one.value).slice(0, 12), fields: Object.keys(cursor) };
    if (cursor && !cursor.installed) throw new Error('Grok Build is not installed on this machine.');
    const presets = Object.fromEntries(Object.entries(MODELS).map(([phase, model]) => [phase, cursor?.models?.find(one => one.model === model)]));
    return Object.values(presets).every(Boolean) && presets;
  }, 180_000, "Grok Build's model list");
  for (const [phase, preset] of Object.entries(offered)) {
    // Composer 2.5 is qualified at standard speed only, whichever preset the list offers.
    const parameters = preset.model === 'composer-2.5' ? { ...preset.parameters, fast: false } : preset.parameters ?? {};
    const response = await globalThis.fetch(`${origin}/api/model`, { method: 'POST', headers, body: JSON.stringify({ target: { phase }, choice: { agentId: 'cursor', model: preset.model, parameters } }) });
    assert.equal(response.status, 200, await response.text());
  }
  const cardOf = view => view.billingCards?.filter(card => card.agentId === 'cursor') ?? [];
  // Both models' readings taken: each carries the account Kiln read, and the card its usage.
  const view = await waitFor(async () => {
    const one = await snapshot(); const cards = cardOf(one);
    const routes = one.agents.find(agent => agent.agentId === 'cursor')?.spendingRoutes ?? [];
    const read = new Set(routes.filter(route => route.billing?.next?.spending).map(route => route.model));
    return cards.length === 1 && !cards[0].pending && !cards[0].checking && cards[0].usage?.length && read.size === 2 && one;
  }, 240_000, "Grok Build's account card with both models read");
  const [card] = cardOf(view);
  result.configurations = [...new Set(view.agents.find(agent => agent.agentId === 'cursor').spendingRoutes.map(route => route.model))];
  log('card', { title: card.title, billed: card.billed, usage: card.usage });

  // What the real CLI says when asked directly, as Kiln asks it.
  const direct = (...args) => JSON.parse(execFileSync('agent', [...args, '--format', 'json'], { cwd: repository, env, encoding: 'utf8', timeout: 20_000 }));
  const about = direct('about'); const status = direct('status');
  const email = about.userEmail || status.userInfo?.email;
  assert.equal(card.title, 'Grok Build account');
  assert.equal(card.identity, email, 'the card names the signed-in account');
  assert.equal(card.plan, about.subscriptionTier, "the card names the account's plan");
  // Until Kiln's session driver is qualified on Cursor CLI 2.x (Grok Build), its billing check refuses a launch there,
  // before any usage read, with the hold's sentence.
  const held = !/^\d{4}\.\d{1,2}\.\d{1,2}(?:-|$)/.test(about.cliVersion);
  result.held = held;
  if (held) assert.equal(card.unusable?.reason, "Kiln can't run Grok Build sessions on version 2.x yet. Its usage and models still show; choose another agent to run this work.");
  else { assert.equal(card.line, 'Billing follows your Grok Build account settings.'); assert.equal(card.billed, 'subscription'); assert.equal(card.unusable, undefined); }
  assert.equal(card.separate, undefined, 'a subscription shows no separate-charges warning');
  assert.equal(card.lastLaunch, undefined, 'nothing has launched');
  const readAfter = Date.now() - 15 * 60_000;
  for (const meter of card.usage) {
    if (meter.percent === null) { assert.ok(meter.unread, 'an unread pool says why'); assert.equal(meter.readAt, undefined); continue; }
    assert.ok(Number.isFinite(meter.percent) && meter.percent >= 0, `${meter.label} is a percentage`);
    assert.ok(Date.parse(meter.readAt) > readAfter && Date.parse(meter.readAt) <= Date.now(), `${meter.label} carries the time it was read`);
  }
  // A read pool shows Cursor models with its figure and Other models unknown, never 0%, for the Opus phase; with no
  // payer Kiln can confirm, as under the hold, the card has one unknown line.
  const pools = card.usage.map(meter => meter.label).sort();
  if (card.usage.some(meter => meter.percent !== null)) assert.deepEqual(pools, ['Grok Build models', 'Other models']);
  else assert.deepEqual(card.usage, [{ label: 'Usage', percent: null, unread: "Kiln couldn't read the usage that applies to the selected model." }]);
  if (!held) {
    // The real usage report was read: the reviewed charge carries what it says of on-demand charges.
    const charge = view.agents.find(agent => agent.agentId === 'cursor').spendingRoutes[0].billing.next.spending.charges[0];
    result.onDemand = { status: charge.required, exposure: charge.exposure };
  }
  // Each phase's row carries its one choice, used.
  const rows = (view.activities ?? view.phases).filter(row => ['1', '2'].includes(row.id));
  for (const row of rows) assert.deepEqual(row.model.choices.map(choice => [choice.slot, choice.choice.agentId, choice.standing]), [[0, 'cursor', 'used']]);
  // Under the hold, billing holds the first phase and points at the card; otherwise nothing is held.
  if (held) assert.equal(view.settings.models.spendingHold, "Billing holds Phase 1. Read why Kiln can't use the account in the Grok Build account card.");
  else assert.equal(view.settings.models.spendingHold, undefined);
  // `kiln status` carries the same card.
  const statusAnswer = JSON.parse(execFileSync(process.execPath, [CLI, 'status', FOLDER, '--json'], { cwd: repository, env, encoding: 'utf8', timeout: 60_000 }));
  const statusCard = statusAnswer.billing_cards?.find(one => one.agentId === 'cursor');
  assert.deepEqual({ title: statusCard?.title, identity: statusCard?.identity, plan: statusCard?.plan, billed: statusCard?.billed, pools: statusCard?.usage?.map(meter => meter.label).sort() },
    { title: card.title, identity: card.identity, plan: card.plan, billed: card.billed, pools });
  assert.equal(view.feature.state, 'not_started', 'nothing was started');
  Object.assign(result, {
    cliVersion: about.cliVersion, card: { title: card.title, identity: shortened(card.identity), plan: card.plan, billed: card.billed, line: card.line, usage: card.usage },
    matchesAbout: { email: card.identity === email, plan: card.plan === about.subscriptionTier }, statusCarriesCard: true, featureState: view.feature.state, passed: true,
  });
} catch (error) {
  result.passed = false; result.error = String(error?.stack ?? error); result.lastCursor = lastCursor; result.runOutput = out.slice(-3000);
} finally {
  if (run.exitCode === null && run.signalCode === null) { run.kill('SIGINT'); await Promise.race([new Promise(resolve => run.once('exit', resolve)), delay(15_000)]); if (run.exitCode === null && run.signalCode === null) run.kill('SIGKILL'); }
  console.log(JSON.stringify(result));
  if (process.env.KILN_PROOF_KEEP !== '1') rmSync(root, { recursive: true, force: true });
  process.exit(result.passed ? 0 : 1);
}
