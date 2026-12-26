import { render } from "svelte/server";
import { expect, it } from "vitest";
import { KilnUpdateState } from "../lib/kiln-update.svelte.js";
import KilnUpdateStrip from "./KilnUpdateStrip.svelte";

it("waits for the first work status before offering Update Kiln (AC-UPD-04)", () => {
  const update = new KilnUpdateState({ token: "", base: "/customer-returns" });
  update.view = { running: "1.6.1", latest: "1.7.0", canUpdate: true, folded: false, closed: false, windows: false, stage: "idle" };
  const strip = (workKnown: boolean, keeps?: string) => render(KilnUpdateStrip, { props: { where: "run", update, workKnown, keeps } }).body;

  expect(strip(false)).not.toContain("data-update-kiln");
  const working = strip(true, "Updating stops nothing. This build keeps going on 1.6.1 until it finishes.");
  expect(working).toContain("data-update-kiln");
  expect(working).toContain("Updating stops nothing.");
  const idle = strip(true);
  expect(idle).toContain("data-update-kiln");
  expect(idle).not.toContain("data-keeps");

  // A page opened mid-install can report progress immediately.
  update.view = { ...update.view, stage: "installing", target: "1.7.0" };
  expect(strip(false)).toContain("Updating Kiln to 1.7.0");
});
