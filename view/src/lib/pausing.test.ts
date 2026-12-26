// What a press of a pause leaves on the page (Kiln Follow Your Run UI AC-PAUSE-03): Resume them all
// goes on with the phases it can, and names each one it left paused with its reason.
import { afterEach, expect, it, vi } from "vitest";
import { pausedWork } from "../../../src/test-support/work-in-progress.js";
import { Pausing } from "./pausing.svelte.js";

afterEach(() => { vi.unstubAllGlobals(); });
const answers = (receipt: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, receipt }), { status: 202 })));

it("names each phase Resume them all left paused, by the id its card shows, and says nothing once all went on", async () => {
  const { snapshot } = pausedWork();
  // A phase its session split goes by its first part's id on the page, and by its own key to Kiln.
  Object.assign(snapshot.inProgress!.find(one => one.phaseId === "4")!, { phaseId: "4a", key: "4" });
  const pausing = new Pausing({ token: "token", base: "/customer-returns" }, () => snapshot);
  answers({ resume_all: { phases: ["3", "4"], released: ["3"], refused: [{ phase: "4", code: "no_conversation", reason: "Its conversation is gone." }] } });
  await pausing.resumeAll();
  expect(pausing.reason).toBe("Phase 4a: Its conversation is gone.");
  answers({ resume_all: { phases: ["4"], released: ["4"], refused: [] } });
  await pausing.resumeAll();
  expect(pausing.reason).toBeUndefined();
});
