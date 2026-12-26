// Which text counts as a session's question to the person (Kiln Follow Your Run UI AC-STOP-01;
// technical design, "A Session's Question"). That a real session's stop saves it is proved per agent
// in the engine's workflow tests.

import { describe, expect, it } from "vitest";
import { messageBeside, questionBlock, runQuestion, toolQuestion } from "./session-question.js";

const block = (text: string) => `\`\`\`kiln-question\n${text}\n\`\`\``;

describe("a question's own block", () => {
  it.each<[string, string, string | undefined]>([
    ["one block among other words", `Checks pass.\n\n${block("Card or store credit?\n1. Card\n2. Store credit")}\n\nThe rest is done.`, "Card or store credit?\n1. Card\n2. Store credit"],
    ["one block with Windows line endings", block("Keep it?").replaceAll("\n", "\r\n"), "Keep it?"],
    ["two blocks", `${block("First?")}\n\n${block("Second?")}`, undefined],
    ["an empty block", block("  "), undefined],
    ["another fence", "```text\nCard or store credit?\n```", undefined],
    ["a question in plain words", "Should I use the card?", undefined],
    ["the block only named in a sentence", "Put it in a ```kiln-question block.", undefined],
    ["a block that never ends", "```kiln-question\nKeep it?", undefined],
    ["code inside the question", block("Which shape?\n```json\n{ \"id\": 1 }\n```\n1. This one"), "Which shape?\n```json\n{ \"id\": 1 }\n```\n1. This one"],
    ["a longer fence round a question that holds one", "````kiln-question\nThis?\n```\nx\n```\n````", "This?\n```\nx\n```"],
    ["a block shown as an example inside another fence", `\`\`\`\`md\n${block("Keep it?")}\n\`\`\`\``, undefined],
  ])("with %s", (_, message, question) => expect(questionBlock(message)).toBe(question));

  it("leaves the message beside it, and nothing when the message only repeats the question", () => {
    expect(messageBeside(`Two files disagree.\n\n${block("Which wins?")}\n\nNothing is committed.`, "Which wins?")).toBe("Two files disagree.\n\nNothing is committed.");
    expect(messageBeside(block("Which wins?"), "Which wins?")).toBeUndefined();
    expect(messageBeside("Which\n wins?", "Which wins?")).toBeUndefined();
  });
});

describe("a question asked through the agent's own tool", () => {
  it("gives every question of the request in order, with its options numbered", () => {
    expect(toolQuestion({ questions: [{ question: "Which database?", options: [{ label: "Postgres", description: "as staging" }, "SQLite"] }, { prompt: "Which port?" }] })).toBe("Which database?\n1. Postgres: as staging\n2. SQLite\n\nWhich port?");
    expect(toolQuestion({ question: "Carry on?" })).toBe("Carry on?");
  });
  it.each([undefined, "text", {}, { questions: [] }, { questions: [{ id: "q1" }, { question: " " }] }])("gives none for a request with no question text: %j", request => expect(toolQuestion(request)).toBeUndefined());
  it("gives way to a well-formed block in the final message", () => {
    expect(runQuestion({ result: { text: block("From the block?") }, question: "From the tool?" })).toBe("From the block?");
    expect(runQuestion({ result: { text: `${block("One?")}\n${block("Two?")}` }, question: "From the tool?" })).toBe("From the tool?");
    expect(runQuestion({})).toBeUndefined();
  });
});
