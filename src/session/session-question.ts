// The question a session stopped to ask the person (Kiln Follow Your Run UI AC-STOP-01, technical
// design "A Session's Question"): a block fenced as `kiln-question` in its final message, or what it
// asked through its agent's own question tool. Kiln never takes any other text for a question.

const FENCE = /^ {0,3}(?:(`{3,})(?!.*`)|(~{3,}))(.*)$/;

/**
 * Every finished block fenced as a question, with where it stands. A block inside another fence is
 * an example, not a question; code inside a question's own fence, opened with its language, is part of it.
 */
function blocksIn(message: string): { text: string; start: number; end: number }[] {
  const blocks: { text: string; start: number; end: number }[] = [];
  let open: { mark: string; question: boolean; start: number; body: number; code?: string } | undefined, at = 0;
  for (const line of message.split("\n")) {
    const [, ticks, tildes, rest] = FENCE.exec(line.trimEnd()) ?? [], mark = ticks ?? tildes, info = rest?.trim();
    const closes = (fence: string) => mark !== undefined && !info && mark[0] === fence[0] && mark.length >= fence.length;
    if (!open) { if (mark !== undefined) open = { mark, question: info === "kiln-question", start: at, body: at + line.length + 1 }; }
    else if (open.code !== undefined) { if (closes(open.code)) delete open.code; }
    else if (closes(open.mark)) {
      if (open.question) blocks.push({ text: message.slice(open.body, at), start: open.start, end: at + line.length });
      open = undefined;
    } else if (open.question && mark !== undefined && info) open.code = mark;
    at += line.length + 1;
  }
  return blocks;
}

/**
 * The question a final message holds in its one block; undefined without one, with several, or
 * with an empty one.
 *
 *   questionBlock("All checks pass.\n\n```kiln-question\nKeep the old route?\n```")  // "Keep the old route?"
 */
export function questionBlock(message: string): string | undefined {
  const blocks = blocksIn(message);
  return blocks.length === 1 ? blocks[0]!.text.trim() || undefined : undefined;
}

/**
 * A message as the card gives it beside its question: without the block, and nothing when only
 * the question is left.
 *
 *   messageBeside("Two files disagree.\n\n```kiln-question\nWhich wins?\n```", "Which wins?")  // "Two files disagree."
 *   messageBeside("Which wins?", "Which wins?")                                                // undefined
 */
export function messageBeside(message: string, question: string): string | undefined {
  const rest = blocksIn(message).reduceRight((text, { start, end }) => text.slice(0, start) + text.slice(end), message).replace(/\n{3,}/g, "\n\n").trim();
  return !rest || flat(rest) === flat(question) ? undefined : rest;
}

const flat = (text: string) => text.replace(/\s+/g, " ").trim();

const text = (value: unknown): string | undefined => typeof value === "string" && value.trim() ? value.trim() : undefined;
const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function optionText(option: unknown): string | undefined {
  if (!object(option)) return text(option);
  const label = text(option.label) ?? text(option.text) ?? text(option.value);
  const description = text(option.description);
  return label && description ? `${label}: ${description}` : label ?? description;
}

/**
 * What an agent's own question tool asked: every question of the request in order, each with its
 * options numbered. Undefined when it holds no question text Kiln can read.
 *
 *   toolQuestion({ questions: [{ question: "Which database?", options: [{ label: "Postgres" }, { label: "SQLite" }] }] })
 *   // "Which database?\n1. Postgres\n2. SQLite"
 */
export function toolQuestion(request: unknown): string | undefined {
  if (!object(request)) return undefined;
  const one = Array.isArray(request.questions) ? request.questions : [request];
  const asked = one.flatMap(entry => {
    const question = object(entry) ? text(entry.question) ?? text(entry.prompt) ?? text(entry.title) : text(entry);
    if (!question) return [];
    const options = object(entry) && Array.isArray(entry.options) ? entry.options.flatMap(option => optionText(option) ?? []) : [];
    return [[question, ...options.map((option, index) => `${index + 1}. ${option}`)].join("\n")];
  });
  return asked.length ? asked.join("\n\n") : undefined;
}

/** What Antigravity CLI's run says when its question holds no text Kiln can read: Kiln's words, not the agent's. */
export const UNREAD_QUESTION = "Antigravity CLI asked a question.";

/** The question a run ended on: its final message's block, else what it asked through its agent's question tool. */
export function runQuestion(run: { result?: { text?: string }; question?: string }): string | undefined {
  return questionBlock(run.result?.text ?? "") ?? run.question;
}
