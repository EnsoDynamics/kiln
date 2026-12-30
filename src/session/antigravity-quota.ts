// Antigravity CLI's own message that a limit is used up. It arrives as ordinary agent text, and the
// turn then ends normally (Kiln Antigravity CLI technical design, "Reaching a Limit During Work").

const NOTICE = /(?:^|\n|⚠\uFE0F?)[ \t]*(?:individual|third-party|model) quota reached(?:\.[^\n]*)?$/i;
const RESET = /\bresets in ((?:\d+d)?(?:\d+h)?(?:\d+m)?(?:\d+(?:\.\d+)?s)?)/i;
const UNIT_MS: Record<string, number> = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1000 };

/**
 * The quota message a turn's text ends with, and the reset it gives as an ISO time; undefined for
 * any other text, one that only mentions a quota included.
 *
 *   quotaNotice("⚠️ Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 4h7m34s.", "2026-12-27T20:54:00Z")
 *   // { text: "⚠️ Individual quota reached. …", resetsAt: "2026-12-28T01:01:34.000Z" }
 */
export function quotaNotice(text: string | undefined, at: string): { text: string; resetsAt?: string } | undefined {
  const found = NOTICE.exec(text?.trimEnd() ?? "")?.[0].trim();
  if (!found) return undefined;
  const parts = [...(RESET.exec(found)?.[1] ?? "").matchAll(/(\d+(?:\.\d+)?)([dhms])/gi)];
  if (!parts.length) return { text: found };
  const wait = parts.reduce((sum, [, count, unit]) => sum + Number(count) * UNIT_MS[unit!.toLowerCase()]!, 0);
  return { text: found, resetsAt: new Date(Date.parse(at) + wait).toISOString() };
}

/**
 * What the agent itself said in a text, without the quota message it ends with.
 *
 *   withoutQuotaNotice("Reading the plan. ⚠️ Individual quota reached.")  // "Reading the plan."
 */
export function withoutQuotaNotice(text: string): string {
  return text.trimEnd().replace(NOTICE, "").trimEnd();
}

const OPENINGS = ["individual quota reached", "third-party quota reached", "model quota reached"];
/** Whether a text still arriving is, or could yet become, the quota message alone. */
export function mayBeQuotaNotice(text: string): boolean {
  const start = text.replace(/^(?:\s|⚠|\uFE0F)+/, "").toLowerCase();
  return OPENINGS.some(opening => opening.startsWith(start)) || !!NOTICE.exec(text.trimEnd()) && withoutQuotaNotice(text).trim() === "";
}
