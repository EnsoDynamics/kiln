// No words a person reads name the Verify and Verify and advance buttons, which Kiln Follow Your Run UI
// removed (AC-KEEP-01). What stays: the documented "Verify before building" instruction in a phase
// document, the line that lists its checks, and two sentences that use the verb.

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const STAYS = [/Verify before (building|implementation)/, /Verify the pinned preparation in/, /Verify the AWS inference payer/];

it("names no Verify button in Kiln's words", () => {
  const files = ["src", "view/src"].flatMap(folder => readdirSync(`${root}/${folder}`, { recursive: true, encoding: "utf8" }).map(file => `${folder}/${file}`))
    .filter(file => /\.(ts|svelte)$/.test(file) && !file.endsWith(".test.ts"));
  expect(files.length).toBeGreaterThan(100);
  const named = files.flatMap(file => readFileSync(`${root}/${file}`, "utf8").split("\n").flatMap((line, at) => {
    const words = line.replace(/^\s*(\/\/|\/?\*|<!--).*/, "").replace(/\s\/\/ .*/, "");
    return /\bVerify\b/.test(words) && !STAYS.some(one => one.test(words)) ? [`${file}:${at + 1}`] : [];
  }));
  expect(named).toEqual([]);
});
