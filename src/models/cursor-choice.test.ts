// AC-MODEL-01: automatic routers and their aliases are never named models, whatever family they borrow.
import { describe, expect, it } from "vitest";
import { namedCursorModel } from "./cursor-choice.js";

describe("named Cursor models", () => {
  it("accepts fixed model families and refuses Auto, routers and their aliases", () => {
    for (const id of ["claude-opus-4-8", "gpt-6.2-sol", "composer-2.5", "gemini-3-pro"]) expect(namedCursorModel(id), id).toBe(true);
    for (const id of ["auto", "default", "claude-opus-4-8-router", "gpt-6-auto", "composer-2-default", "claude-sonnet-5-automatic", "gpt-6.router", "unknown-model"]) expect(namedCursorModel(id), id).toBe(false);
  });
});
