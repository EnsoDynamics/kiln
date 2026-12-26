import { expect, it } from "vitest";
import { prdTitle, sourceTitle } from "./source-title.js";

it.each([
  ["# Order Changes: Business Intent\n\nWhy.", "Order Changes"],
  ["# Order Changes — Business Intent", "Order Changes"],
  ["# Brief: Shift counter", "Shift counter"],
  ["# Requirements intake: Wholesale price lists", "Wholesale price lists"],
  ["# Order Changes: Requirements Intake", "Order Changes"],
  ["# Order Changes — Requirements Intake", "Order Changes"],
  ["# Order Changes: brief", "Order Changes"],
  ["# Order Changes - by phone: Business Intent", "Order Changes - by phone"],
  ["# Brief history of returns", "Brief history of returns"],
  ["# Brief:", undefined],
  ["# Brief: Reports: weekly and monthly", "Reports: weekly and monthly"],
  ["# Business Intent", "Business Intent"],
  ["# Capturing business intent", "Capturing business intent"],
  ["No heading", undefined],
])("names the work in %j", (markdown, name) => { expect(sourceTitle(markdown)).toBe(name); });

it.each([["# PRD: Order Changes\n", "Order Changes"], ["# Order Changes", "Order Changes"], ["# PRD:", undefined], ["No heading", undefined]])("titles the PRD %j", (markdown, title) => {
  expect(prdTitle(markdown)).toBe(title);
});
