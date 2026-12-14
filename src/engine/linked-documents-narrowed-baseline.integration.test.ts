// A run that began while Kiln followed links recursively holds a retained baseline with every
// document those links reached. Reading one step from the PRD's own documents (Kiln Linked
// Documents AC-LINK-06) must leave its finished phases finished. Real Git, through the engine.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, landingSession, type Harness } from "../test-support/engine-harness.js";
import { prdDirectoryFiles } from "../test-support/fixture-documents.js";
import { git } from "../test-support/git-repositories.js";
import { recoveryRequest } from "../test-support/phase-recovery-request.js";
import { planSourceFromDocuments, readBaseline, retainBaseline } from "./plan-reconciliation.js";

let h: Harness;
afterEach(async () => { await h?.cleanup(); });
const directory = "docs/prds/customer-returns";
const asking = { actions: [{ result: "Please review the refund choice." }] };

it("keeps a finished phase finished when its retained baseline holds documents Kiln no longer reads", async () => {
  const files = prdDirectoryFiles();
  files["technical-design.md"] += "\n[Background](background.md)\n";
  files["background.md"] = "# Background\n\n[More](background-more.md)\n";
  files["background-more.md"] = "# More\n\n[Last](background-last.md)\n";
  files["background-last.md"] = "# Last\n";
  h = await createHarness({ sessions: [landingSession("src/intake.txt"), asking, asking], files });
  await h.engine.start({ refinementConfirmed: true }); await h.engine.settled();
  const doneAt = h.engine.record.phases["1"]?.doneAt;
  expect(doneAt).toBeTypeOf("string");
  expect(h.engine.record.phases["2b"]?.stop?.kind).toBe("done_check");

  // The baseline the recursive read retained: the same plan and completions, with the whole chain.
  const { id: accepted, ...body } = readBaseline(h.stateDirectory, h.engine.record.planReconciliation!.baselineId!);
  const reached = { ...body.active.documents, [`${directory}/background-more.md`]: files["background-more.md"]!, [`${directory}/background-last.md`]: files["background-last.md"]! };
  const recursive = retainBaseline(h.stateDirectory, { ...body, active: planSourceFromDocuments(body.active.path, directory, reached) });
  expect(recursive.id).not.toBe(accepted);
  expect(recursive.completions).toHaveProperty("1");
  h.engine.record.planReconciliation = { ...h.engine.record.planReconciliation, baselineId: recursive.id };

  // The next handback reads fewer documents than that baseline holds.
  const file = join(h.engine.worktreePath, directory, "phase-2b-store-credit.md");
  writeFileSync(file, readFileSync(file, "utf8").replace("\n", "\n\n**Closed:** 2026-10-27\n"));
  git(h.sandbox, h.engine.worktreePath, "add", `${directory}/phase-2b-store-credit.md`);
  git(h.sandbox, h.engine.worktreePath, "commit", "-qm", "test(returns): close store credit");
  git(h.sandbox, h.engine.worktreePath, "push", "-qu", "origin", "feature/customer-returns");
  expect(await h.engine.resume(recoveryRequest(h.engine))).toMatchObject({ ok: true, outcome: "already_complete" });
  expect(await h.engine.checkAgain(recoveryRequest(h.engine, "advance"))).toMatchObject({ ok: true, outcome: "advanced" });
  await h.engine.settled();

  expect(h.engine.record.planReconciliation?.check).toMatchObject({ status: "accepted" });
  expect(h.engine.record.phases["1"]?.doneAt).toBe(doneAt);
  expect(h.engine.record.phases["3"]?.stop?.kind).toBe("done_check");
  const current = readBaseline(h.stateDirectory, h.engine.record.planReconciliation!.baselineId!);
  expect(Object.keys(current.active.documents).filter(name => name.includes("background"))).toEqual([`${directory}/background.md`]);
  expect(Object.keys(current.completions)).toEqual(expect.arrayContaining(["1", "2b"]));
});
