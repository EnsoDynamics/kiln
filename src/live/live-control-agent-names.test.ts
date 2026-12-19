// Every place that says which agents the live controls support names Antigravity CLI beside Claude
// and Cursor (Kiln Antigravity CLI AC-RUN-05, AC-CTRL-02): the engine's and control API's reasons
// and the pages' notes. A sentence naming only the two older agents fails here, wherever it is.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const root = new URL("../..", import.meta.url).pathname;
const sources = (folder: string) => readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && /\.(ts|svelte)$/.test(entry.name) && !/\.test\.ts$/.test(entry.name))
  .map(entry => join(entry.parentPath, entry.name));

it("names Antigravity CLI wherever the live controls name the agents they support", () => {
  const stale = [...sources("src"), ...sources("view/src")]
    .filter(path => /Claude (and|or) Cursor\b/.test(readFileSync(path, "utf8")))
    .map(path => relative(root, path));
  expect(stale).toEqual([]);
  // The reasons a bot reads name all three.
  const engine = readFileSync(join(root, "src/engine/engine.ts"), "utf8");
  expect(engine).toContain("No active supported Claude, Cursor or Antigravity CLI input is available.");
  expect(readFileSync(join(root, "src/control/server.ts"), "utf8")).toContain("No active supported Claude, Cursor or Antigravity CLI attempt is available. Refresh status.");
});
