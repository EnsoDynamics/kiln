// The set-aside file (Kiln Home Status and Navigation AC-ASIDE-03; technical design "Set Aside"): one file in the
// state root, keyed by main checkout and start path, changed under a lock, and refused when a newer
// Kiln wrote it.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { changeSetAside, isSetAside, readSetAside, setAsidePath } from "./set-aside.js";

let root = "";
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = ""; });
const fresh = () => (root = mkdtempSync(join(tmpdir(), "kiln-set-aside-")));

it("adds and removes lines by main checkout and start path, and a missing file sets nothing aside (AC-ASIDE-03)", async () => {
  fresh();
  expect(readSetAside(root)).toEqual({ ok: true, file: { schemaVersion: 1, repositories: {} } });
  const one = { checkout: "/work/shop", path: "docs/prds/returns" };
  const other = { checkout: "/work/shop", path: "source-material/labels" };
  await changeSetAside(root, { add: [one, other] }, () => new Date("2026-12-03T15:00:00Z"));
  // Adding again changes nothing, its time included.
  await changeSetAside(root, { add: [one] }, () => new Date("2026-12-04T15:00:00Z"));
  const written = JSON.parse(readFileSync(setAsidePath(root), "utf8"));
  expect(written).toEqual({ schemaVersion: 1, repositories: { "/work/shop": { "docs/prds/returns": { at: "2026-12-03T15:00:00.000Z" }, "source-material/labels": { at: "2026-12-03T15:00:00.000Z" } } } });
  await changeSetAside(root, { remove: [one, { checkout: "/work/other", path: "x" }] });
  const read = readSetAside(root);
  expect(read.ok && isSetAside(read.file, one.checkout, one.path)).toBe(false);
  expect(read.ok && isSetAside(read.file, other.checkout, other.path)).toBe(true);
  // The last line of a checkout removed drops the checkout too.
  await changeSetAside(root, { remove: [other] });
  expect(JSON.parse(readFileSync(setAsidePath(root), "utf8"))).toEqual({ schemaVersion: 1, repositories: {} });
});

it("serializes concurrent changes from several home screens under its lock (AC-ASIDE-03)", async () => {
  fresh();
  await Promise.all(Array.from({ length: 8 }, (_, at) => changeSetAside(root, { add: [{ checkout: "/work/shop", path: `docs/prds/p${at}` }] })));
  const read = readSetAside(root);
  expect(read.ok && Object.keys(read.file.repositories["/work/shop"]!).length).toBe(8);
});

it("refuses a file a newer Kiln wrote, or one it can't read, and writes nothing to it (AC-ASIDE-03; technical design, Set Aside)", async () => {
  fresh();
  const newer = JSON.stringify({ schemaVersion: 2, repositories: { "/work/shop": { "docs/prds/a": { at: "x" } } }, more: true });
  writeFileSync(setAsidePath(root), newer);
  expect(readSetAside(root)).toEqual({ ok: false, problem: `${setAsidePath(root)} was written by a newer Kiln. Update Kiln to set work aside or put it back.` });
  expect(await changeSetAside(root, { add: [{ checkout: "/work/shop", path: "docs/prds/b" }] })).toMatchObject({ ok: false });
  expect(readFileSync(setAsidePath(root), "utf8")).toBe(newer);
  writeFileSync(setAsidePath(root), "{ not json");
  expect(readSetAside(root)).toMatchObject({ ok: false, problem: expect.stringContaining("Kiln couldn't read") });
});
