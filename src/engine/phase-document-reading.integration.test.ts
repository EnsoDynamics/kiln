// Where a phase's document is read for its Summary, over real git and the real local server (Kiln
// Follow Your Run UI AC-PLAN-05): before Start, and with phases in parallel. A PRD that is only on a
// branch and one phase at a time are in started-by-hand.integration.test.ts, a reset in
// kiln-run-reset.integration.test.ts, and a finished run whose worktree is gone in
// completed-plan-discovery.integration.test.ts.

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startLocalServer } from "../server/local-server.js";
import { waitFor, type Harness } from "../test-support/engine-harness.js";
import { parallelHarness, parallelSession } from "../test-support/parallel-run.js";

let harness: Harness | undefined;
afterEach(async () => { await harness?.cleanup(); harness = undefined; });
const FILE = "phase-1-part.md";

/** Puts `text` in phase 1's Summary in the PRD's folder under `folder`. */
function summarize(h: Harness, folder: string, text: string): void {
  const file = join(folder, ...h.engine.paths.prdDirectoryFromRoot.split("/"), FILE);
  writeFileSync(file, readFileSync(file, "utf8").replace(/^# (.*)\n(\n## Summary\n.*\n)?/, `# $1\n\n## Summary\n${text}\n`));
}

describe("a phase's document (AC-PLAN-05)", () => {
  it("is the checkout's before Start, then the phase's own folder's, then the plan's commit's", async () => {
    const hold = join(process.env.TMPDIR ?? "/tmp", `kiln-phase-document-${process.pid}`);
    const { h, prd, own } = await parallelHarness(["None"], [], { phaseSessions: { 1: [parallelSession("src/one.txt", { waits: hold })] } });
    harness = h;
    const { engine } = h;
    const server = await startLocalServer({ engine, port: 0, folderName: "customer-returns", featureName: "Returns", token: engine.record.token });
    const ask = async (id: string, token = engine.record.token) => { const response = await fetch(new URL(`/api/phases/${id}/document`, server.address), { headers: { "X-Kiln-Token": token } }); return { status: response.status, body: await response.json() as Record<string, string> }; };
    try {
      // No Summary in the document: the document is still there to read.
      const bare = await ask("1");
      expect(bare).toMatchObject({ status: 200, body: { file: FILE, title: "Part 1" } });
      expect(bare.body).not.toHaveProperty("summary");
      expect(bare.body.markdown).toContain("AC-RET-01");
      expect(await ask("9")).toEqual({ status: 404, body: { ok: false, reason: "Kiln can’t find a document for this phase that it can read." } });
      expect((await ask("1", "wrong")).status).toBe(403);

      summarize(h, h.repository, "From the checkout.");
      expect((await ask("1")).body.summary).toBe("From the checkout.");
      // The checkout is left as it was committed, for Start.
      const committed = bare.body.markdown!;
      writeFileSync(join(h.repository, ...engine.paths.prdDirectoryFromRoot.split("/"), FILE), committed);

      await engine.start({ refinementConfirmed: true });
      await waitFor(() => engine.latestSession("1") !== undefined);
      expect((await ask("1")).body.markdown).toBe(committed);
      summarize(h, prd, "From the PRD's worktree, not committed.");
      summarize(h, own("1"), "From the phase's own folder.");
      expect((await ask("1")).body.summary).toBe("From the phase's own folder.");
      rmSync(own("1"), { recursive: true, force: true });
      expect((await ask("1")).body.markdown).toBe(committed);
    } finally { writeFileSync(hold, ""); await server.close(); rmSync(hold, { force: true }); rmSync(`${hold}.here`, { force: true }); }
  });
});
