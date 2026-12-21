/**
 * `kiln account`'s lines for the Accounts card (Kiln Accounts and Usage AC-CLI-01): every account
 * `data.accounts` reports, as the card shows it, in its order. Times are UTC.
 *
 *   accountsText([{ agent_name: "Codex", tag: "fallback", slot: 1, identity: "sam@acme.example", plan: "Pro plan", limits: [{ label: "5-hour", state: "read", percent: 12, resets_at: "2026-12-05T17:00:00Z" }], threshold: 95, billing: "ChatGPT plan.", read_at: "2026-12-05T15:00:00Z" }])
 *   // "Accounts\nCodex · Fallback 1 · sam@acme.example · Pro plan\n  5-hour 12%, resets 2026-12-05T17:00:00Z\n  Falls back at 95%\n  ChatGPT plan.\n  Read 2026-12-05T15:00:00Z"
 */
export function accountsText(accounts: readonly Record<string, unknown>[] | undefined): string | undefined {
  if (!accounts) return undefined;
  if (!accounts.length) return "Accounts\nNo account is signed in.";
  const lines = ["Accounts"];
  for (const entry of accounts) {
    const tag = tagWords(entry.tag as string, entry.slot as number | null, entry.phases as number | undefined);
    lines.push([entry.agent_name, tag, entry.identity, entry.plan].filter(part => typeof part === "string" && part !== "").join(" · "));
    if (typeof entry.problem === "string") lines.push(`  ${entry.problem}`);
    const noAccount = entry.no_account as { reason: string; remedy: string } | null | undefined;
    if (noAccount) lines.push(`  ${noAccount.reason === "not_installed" ? "Not installed" : "Not signed in"}. ${noAccount.remedy}`);
    const limits = (entry.limits as Record<string, unknown>[] | undefined) ?? [];
    for (const limit of limits) lines.push(`  ${limitWords(limit)}`);
    if (!limits.length && entry.usage === "separate") lines.push("  No usage limits: charged separately from a subscription.");
    if (!limits.length && entry.usage === "unknown") lines.push("  Usage unknown");
    if (typeof entry.usage_problem === "string") lines.push(`  ${entry.usage_problem}`);
    // With In parallel chosen the rule at the number chosen (Kiln Parallel Phases AC-THRESH-02).
    if (typeof entry.falls_back === "string") lines.push(`  ${entry.falls_back}`);
    else if (typeof entry.threshold === "number") lines.push(`  Falls back at ${entry.threshold}%`);
    if (typeof entry.billing === "string") lines.push(`  ${entry.billing}`);
    const failed = entry.failed as { at: string; last_good_at: string | null } | null | undefined;
    if (failed) lines.push(`  Usage could not be read at ${failed.at}. ${failed.last_good_at ? `The last reading was at ${failed.last_good_at}.` : "Kiln has no earlier reading."}`);
    else if (typeof entry.read_at === "string") lines.push(`  Read ${entry.read_at}`);
    if (entry.reading === true) lines.push("  Reading usage");
  }
  return lines.join("\n");
}

function tagWords(tag: string, slot: number | null, phases?: number): string {
  if (tag === "in_use") return phases !== undefined && phases > 1 ? `In use by ${phases} phases` : "In use now";
  if (tag === "first_choice") return "First choice";
  if (tag === "fallback") return `Fallback ${slot ?? 1}`;
  if (tag === "used_later") return "Used later";
  return "Not used by this run";
}

function limitWords(limit: Record<string, unknown>): string {
  if (limit.state === "unknown") return `${limit.label} Unknown`;
  if (limit.state === "not_reported") return `${limit.label} Not reported`;
  const reset = typeof limit.resets_at === "string" ? `, resets ${limit.resets_at}` : typeof limit.resets_on === "string" ? `, resets ${limit.resets_on}` : "";
  return `${limit.label} ${limit.percent}%${limit.past_threshold === true ? " (past its threshold)" : ""}${reset}`;
}
