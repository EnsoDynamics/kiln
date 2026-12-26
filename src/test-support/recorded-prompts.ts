// Prompts an agent answered for real, kept beside its answer in test/fixtures.

/**
 * A stage's prompt as it was before Kiln asked sessions to put a question in a block of its own
 * (Kiln Follow Your Run UI AC-STOP-01), to match a response recorded then. Throws when the prompt
 * doesn't ask for that, since the recording would then be of the prompt itself.
 *
 *   asRecordedBeforeQuestions("Do the stage.\n\nWhen you stop because you need an answer … still ends the message.\n\nReport.")  // "Do the stage.\n\nReport."
 */
export function asRecordedBeforeQuestions(prompt: string): string {
  const asked = /\n\nWhen you stop because you need an answer from the person,[\s\S]*?which still ends the message\./;
  if (!asked.test(prompt)) throw new Error("The prompt doesn't say how to ask the person a question.");
  return prompt.replace(asked, "");
}
