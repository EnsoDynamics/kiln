// Where Antigravity CLI keeps a saved conversation (Kiln Antigravity CLI technical design,
// "Whether the conversation still exists"). Kiln only checks that the file is there: it never
// opens or reads it, as for Cursor CLI's saved conversation (AC-RUN-04).

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The file `agy` keeps a conversation in, under the home folder the session's environment names.
 *
 *   antigravityConversationFile(env, "5f0c2a9e-…")  // "<home>/.gemini/antigravity-cli/conversations/5f0c2a9e-….db"
 */
export function antigravityConversationFile(env: NodeJS.ProcessEnv, conversationId: string): string {
  return join(env.HOME ?? env.USERPROFILE ?? homedir(), ".gemini", "antigravity-cli", "conversations", `${conversationId}.db`);
}

/** Whether Antigravity CLI still has the conversation, so it can be reopened. */
export function antigravityConversationExists(env: NodeJS.ProcessEnv, conversationId: string): boolean {
  return existsSync(antigravityConversationFile(env, conversationId));
}
