// Antigravity CLI's model families, usage groups, limits and how its account pays (Kiln Antigravity
// CLI technical design, "Choosing a Model", "Account, Limits and Billing"), from the output of the
// `agy` commands Kiln runs. No file access, so the page's bundle can carry it as the server does;
// `antigravity.ts` runs the commands.

import type { ModelEntry } from "../account/model-list.js";

import { ANTIGRAVITY_MINIMUM } from "./tooling-minimums.js";
export { ANTIGRAVITY_MINIMUM };
/** What a person does about an Antigravity CLI that isn't signed in: the Accounts entry's one line puts "Not signed in." before it, as it does for every agent. */
export const ANTIGRAVITY_SIGN_IN_REMEDY = "Run agy login in a terminal, then press Refresh in the Accounts card.";
/** AC-READY-01's sentence, in the entry, the picker and a refused command. */
export const ANTIGRAVITY_NOT_SIGNED_IN = `Not signed in. ${ANTIGRAVITY_SIGN_IN_REMEDY}`;
/** Every `agy` Kiln starts carries this, so cmux's wrapper installs nothing in the person's Antigravity setup (AC-RUN-04). */
export const ANTIGRAVITY_ENV = { CMUX_ANTIGRAVITY_HOOKS_DISABLED: "1" } as const;
/** AC-CHOOSE-03's reason. */
export const ORCHESTRATOR_REFUSED = "Gemini Pro Orchestrator isn't offered: it chooses between models itself, and Kiln runs the one model a person picked.";
/** Where the settings Antigravity reads skills from live, as the skill check's fix names them. */
export const ANTIGRAVITY_SKILL_FOLDERS = ".agents/skills in the repository, ~/.agents/skills or ~/.gemini/config/skills";

/** The two pairs of limits (PRD "Business Context"). */
export type AntigravityGroup = "gemini" | "claude_gpt";
/** Where the picker lists a model: under its group, under Limits unknown, or, for an account charged separately, under no heading. */
export type AntigravityPlace = AntigravityGroup | "unknown" | null;
export const GROUP_HEADINGS: Record<AntigravityGroup | "unknown", string> = { gemini: "Gemini limits", claude_gpt: "Claude and GPT limits", unknown: "Limits unknown" };

/** How the account pays (technical design, "How the account pays"). */
export type AccountKind = "personal" | "api_key" | "cloud_project" | "unidentified";

/** One line of `agy models`: the ID with its effort and the display name with it. */
export interface AgyModel { id: string; name: string }

/**
 * The models `agy models` lists, one per line as `<id>\t<display name>`. Lines without a tab, such
 * as "Fetching available models...", are left out.
 *
 *   parseModelList("gemini-4-neon-high\tGemini 4 Neon (High)\n")  // [{ id: "gemini-4-neon-high", name: "Gemini 4 Neon (High)" }]
 */
export function parseModelList(stdout: string): AgyModel[] {
  return stdout.split(/\r?\n/).flatMap(line => {
    const [id, name, ...rest] = line.split("\t");
    return id?.trim() && name?.trim() && rest.length === 0 ? [{ id: id.trim(), name: name.trim() }] : [];
  });
}

/** Efforts in the order a picker offers them. */
const EFFORT_ORDER = ["minimal", "low", "medium", "high", "xhigh", "max"];

interface Variant { base: string; baseName: string; effort?: string }

/** A model's base ID and name, without the effort: `gemini-4-neon-high`, "Gemini 4 Neon (High)" → `gemini-4-neon`, "Gemini 4 Neon", high. */
function variantOf(model: AgyModel): Variant {
  const named = /^(.*\S)\s*\(([^)]+)\)$/.exec(model.name);
  const effort = named?.[2]!.toLowerCase().replace(/\s+/g, "");
  if (named && effort && model.id.toLowerCase().endsWith(`-${effort}`)) return { base: model.id.slice(0, -(effort.length + 1)), baseName: named[1]!, effort };
  return { base: model.id, baseName: model.name };
}

/**
 * A base model's family and version: `gemini-4-neon` → gemini-neon, [4]; `claude-opus-5-5` →
 * claude-opus, [5, 5]. An ID outside these patterns is its own family.
 */
export function familyOf(base: string): { family: string; version: number[]; patterned: boolean } {
  const vendorFirst = /^([a-z]+)-(\d+(?:[.-]\d+)*)-([a-z]+)$/.exec(base);
  if (vendorFirst) return { family: `${vendorFirst[1]}-${vendorFirst[3]}`, version: vendorFirst[2]!.split(/[.-]/).map(Number), patterned: true };
  const nameFirst = /^([a-z]+)-([a-z]+)-(\d+(?:[.-]\d+)*)$/.exec(base);
  if (nameFirst) return { family: `${nameFirst[1]}-${nameFirst[2]}`, version: nameFirst[3]!.split(/[.-]/).map(Number), patterned: true };
  return { family: base, version: [], patterned: false };
}

/**
 * A family's name as a person reads it: "Gemini Neon", "Claude Opus".
 *
 *   antigravityFamilyName("gemini-neon")  // "Gemini Neon"
 */
export function antigravityFamilyName(family: string): string {
  return family.split("-").map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

/** Whether an ID is a form of Gemini Pro Orchestrator, which no picker, command or saved choice holds (AC-CHOOSE-03). */
export function isOrchestrator(value: string): boolean {
  return /^gemini-pro-orchestrator/.test(value.toLowerCase());
}

/** One usage group of `agy usage --json`: its name, the display names it lists, and its limits. */
export interface UsageGroup { name: string; group?: AntigravityGroup; models: string[]; buckets: { id: string; window?: string; remaining_fraction?: unknown; reset_time?: string }[] }

/**
 * The usage report's groups, each with the model names its description lists and which pair of
 * limits it is: "Gemini Models" or "Claude and GPT models".
 */
export function parseUsage(stdout: string): UsageGroup[] | undefined {
  let parsed: unknown;
  try { parsed = JSON.parse(stdout); } catch { return undefined; }
  const data = (parsed as { command?: { name?: string; data?: { groups?: unknown } } })?.command;
  if (data?.name !== "usage" || !Array.isArray(data.data?.groups)) return undefined;
  return (data.data.groups as Record<string, unknown>[]).map(raw => {
    const name = typeof raw.name === "string" ? raw.name : "";
    const description = typeof raw.description === "string" ? raw.description : "";
    const listed = /:\s*(.*)$/s.exec(description)?.[1] ?? "";
    const lower = name.toLowerCase();
    const group: AntigravityGroup | undefined = lower === "gemini models" ? "gemini" : lower === "claude and gpt models" ? "claude_gpt" : undefined;
    const buckets = Array.isArray(raw.buckets) ? (raw.buckets as UsageGroup["buckets"]).filter(bucket => bucket && typeof bucket.id === "string") : [];
    return { name, ...(group ? { group } : {}), models: listed.split(",").map(one => one.trim()).filter(Boolean), buckets };
  });
}

/**
 * The picker's families from `agy models` (AC-CHOOSE-02, AC-CHOOSE-03): custom models (an ID equal
 * to its name) and every form of Gemini Pro Orchestrator left out, each family once at its newest
 * version with that version's efforts, placed under the usage group whose description lists its
 * display name, Limits unknown otherwise, and under no heading for an account charged separately
 * (`groups` null). Within a place, families keep Antigravity's order.
 *
 *   antigravityModels(parseModelList(listed), parseUsage(usage))
 *   // [{ value: "gemini-neon", resolvedModel: "gemini-4-neon", displayName: "Gemini 4 Neon", supportedEffortLevels: ["low", "medium", "high", "xhigh"], antigravity: { group: "gemini", … } }, …]
 */
export function antigravityModels(models: AgyModel[], groups: UsageGroup[] | undefined | null): ModelEntry[] {
  const families = new Map<string, { version: number[]; base: string; baseName: string; efforts: string[]; patterned: boolean; order: number }>();
  for (const model of models) {
    if (model.id === model.name || isOrchestrator(model.id)) continue;
    const variant = variantOf(model);
    const { family, version, patterned } = familyOf(variant.base);
    const held = families.get(family);
    const newer = !held || compare(version, held.version) > 0;
    if (newer) families.set(family, { version, base: variant.base, baseName: variant.baseName, efforts: variant.effort ? [variant.effort] : [], patterned, order: held?.order ?? families.size });
    else if (held.base === variant.base && variant.effort && !held.efforts.includes(variant.effort)) held.efforts.push(variant.effort);
  }
  const placeOf = (baseName: string): AntigravityPlace => {
    if (groups === null) return null;
    // `agy models` and `agy usage` don't always give a model the same name: on agy 1.5.32 the list has
    // read "Gemini Neon" while the usage report read "Gemini 4 Neon". When no name matches exactly, a
    // name with no version matches one that has a version; two different versions never match.
    const known = groups?.filter(group => group.group) ?? [];
    const found = known.find(group => group.models.some(name => name.toLowerCase() === baseName.toLowerCase()))
      ?? known.find(group => group.models.some(name => sameUnversioned(name, baseName)));
    return found?.group ?? "unknown";
  };
  const entries = [...families].sort((a, b) => a[1].order - b[1].order).map(([family, one]): ModelEntry => {
    const efforts = [...one.efforts].sort((a, b) => rank(a) - rank(b));
    return {
      value: family, resolvedModel: one.base, displayName: one.baseName, description: "",
      supportsEffort: efforts.length > 0, supportedEffortLevels: efforts, supportsAutoMode: false,
      antigravity: { group: placeOf(one.baseName), familyName: one.patterned ? antigravityFamilyName(family) : one.baseName },
    };
  });
  const order: AntigravityPlace[] = ["gemini", "claude_gpt", null, "unknown"];
  return entries.sort((a, b) => order.indexOf(a.antigravity!.group) - order.indexOf(b.antigravity!.group));
}

/**
 * Whether two model names are the same model when one of them leaves its version out:
 * "Gemini Neon" and "Gemini 4 Neon" are; "Gemini 5 Neon" and "Gemini 4 Neon" aren't.
 */
function sameUnversioned(a: string, b: string): boolean {
  const words = (name: string) => name.toLowerCase().split(/\s+/).filter(Boolean);
  const isVersion = (word: string) => /^\d+(?:\.\d+)*$/.test(word);
  const [x, y] = [words(a), words(b)];
  if (x.some(isVersion) && y.some(isVersion)) return false;
  return x.filter(word => !isVersion(word)).join(" ") === y.filter(word => !isVersion(word)).join(" ");
}

const rank = (effort: string) => { const at = EFFORT_ORDER.indexOf(effort); return at < 0 ? EFFORT_ORDER.length : at; };
function compare(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const n = (a[i] ?? 0) - (b[i] ?? 0); if (n) return n; }
  return 0;
}

/**
 * Where a new Antigravity choice starts (AC-CHOOSE-04, START-001): Gemini Neon at high, else
 * Gemini Hydrogen at high, else the first model listed, at high when it offers that and its first
 * listed effort otherwise.
 *
 *   antigravityStart(entries)  // { family: "gemini-neon", effort: "high" }
 */
export function antigravityStart(entries: Pick<ModelEntry, "value" | "supportedEffortLevels">[]): { family: string; effort?: string } | undefined {
  const pick = entries.find(one => one.value === "gemini-neon") ?? entries.find(one => one.value === "gemini-hydrogen") ?? entries[0];
  if (!pick) return undefined;
  const effort = pick.supportedEffortLevels.includes("high") ? "high" : pick.supportedEffortLevels[0];
  return { family: pick.value, ...(effort ? { effort } : {}) };
}

/** The card's name for each reported limit (technical design, "Limits"). */
export const ANTIGRAVITY_LIMITS = [
  { id: "gemini-5h", label: "5-hour · Gemini", group: "gemini" as const, kind: "antigravity_gemini_5h" },
  { id: "gemini-weekly", label: "Weekly · Gemini", group: "gemini" as const, kind: "antigravity_gemini_weekly" },
  { id: "3p-5h", label: "5-hour · Claude and GPT", group: "claude_gpt" as const, kind: "antigravity_claude_gpt_5h" },
  { id: "3p-weekly", label: "Weekly · Claude and GPT", group: "claude_gpt" as const, kind: "antigravity_claude_gpt_weekly" },
];

/** A limit as the account reading holds it. `percent` absent: listed without a usable fraction. */
export interface AntigravityLimit { id: string; kind: string; label: string; group: AntigravityGroup; percent?: number; resetsAt?: string; models: string[] }

/**
 * Percent used from Antigravity's remaining fraction, to four decimal places so 0.05 remaining
 * reads exactly 95 (technical design, "Limits").
 *
 *   percentUsed(0.05)    // 95
 *   percentUsed(0.0042)  // 99.58
 */
export function percentUsed(remaining: number): number {
  return Math.round(100 * (1 - remaining) * 10_000) / 10_000;
}

/**
 * The limits the report lists, each with the models its group covers: their base models and
 * families from the same reading's model list. A limit the report doesn't list isn't part of the
 * reading; the card adds it as Not reported.
 */
export function antigravityLimits(groups: UsageGroup[], entries: ModelEntry[]): AntigravityLimit[] {
  const limits: AntigravityLimit[] = [];
  for (const known of ANTIGRAVITY_LIMITS) {
    const group = groups.find(one => one.group === known.group);
    const bucket = group?.buckets.find(one => one.id === known.id);
    if (!group || !bucket) continue;
    const covered = entries.filter(entry => entry.antigravity?.group === known.group).flatMap(entry => [entry.value, entry.resolvedModel]);
    const fraction = typeof bucket.remaining_fraction === "number" && bucket.remaining_fraction >= 0 && bucket.remaining_fraction <= 1 ? bucket.remaining_fraction : undefined;
    const reset = typeof bucket.reset_time === "string" && !Number.isNaN(Date.parse(bucket.reset_time)) ? bucket.reset_time : undefined;
    limits.push({ id: known.id, kind: known.kind, label: known.label, group: known.group, models: covered, ...(fraction === undefined ? {} : { percent: percentUsed(fraction) }), ...(reset ? { resetsAt: reset } : {}) });
  }
  return limits;
}

/**
 * The whole percent Kiln shows for an Antigravity figure: the whole percent below it, so 99.6
 * shows 99 and 100 shows only when nothing remains.
 */
export function shownPercent(percent: number): number {
  return Math.floor(percent + 1e-9);
}

/** What `/config` gives (technical design, "One reading", step 3). */
export interface AgyConfig { modelProvider?: string; project?: string; location?: string; aiCredits: "on" | "off" | "unknown"; toolPermission?: string }

/** `/config`'s JSON reply, or undefined when it isn't the config command's (a command `agy` doesn't know runs as a prompt). */
export function parseConfig(stdout: string): AgyConfig | undefined {
  const reply = commandReply(stdout, "config");
  const config = (reply?.data as { config?: Record<string, unknown> } | undefined)?.config;
  if (!config || typeof config !== "object") return undefined;
  const gcp = config.gcp && typeof config.gcp === "object" ? config.gcp as Record<string, unknown> : undefined;
  const credits = config.useG1Credits;
  return {
    ...(typeof config.modelProvider === "string" && config.modelProvider ? { modelProvider: config.modelProvider } : {}),
    ...(typeof gcp?.project === "string" && gcp.project ? { project: gcp.project } : {}),
    ...(typeof gcp?.location === "string" && gcp.location ? { location: gcp.location } : {}),
    aiCredits: credits === true ? "on" : credits === false ? "off" : "unknown",
    ...(typeof config.toolPermission === "string" ? { toolPermission: config.toolPermission } : {}),
  };
}

/**
 * A `-p` reply that names the command Kiln ran and used no turns. Anything else is a prompt the
 * program ran, and its result is never read (technical design, "One reading").
 */
export function commandReply(stdout: string, name: string): { name: string; data: unknown } | undefined {
  let parsed: { num_turns?: unknown; command?: { name?: unknown; data?: unknown } };
  try { parsed = JSON.parse(stdout.trim().split(/\r?\n/).at(-1) ?? ""); } catch { return undefined; }
  if (parsed?.num_turns !== 0 || parsed.command?.name !== name) return undefined;
  return { name, data: parsed.command.data };
}

/** The signed-in email and how it signed in, from the `/config` read's log (`applyAuthResult: email=…, authMethod=…`). */
export function parseSignIn(log: string): { email?: string; authMethod?: string } {
  const lines = [...log.matchAll(/applyAuthResult:\s*email=([^,\s]*),\s*authMethod=([^,\s]*)/g)];
  const last = lines.at(-1);
  if (!last) return {};
  return { ...(last[1] ? { email: last[1] } : {}), ...(last[2] ? { authMethod: last[2] } : {}) };
}

/**
 * Why this computer can't run Antigravity's terminal sandbox, from the `/config` read's log, without the
 * fix `agy` adds in brackets; undefined when the log doesn't say so (technical design, "Without the terminal sandbox").
 *
 *   parseSandboxProblem("W1227 … Terminal sandbox unavailable: AppArmor restricts unprivileged user namespaces (kernel… = 1; fix: …)")
 *   // "AppArmor restricts unprivileged user namespaces"
 */
export function parseSandboxProblem(log: string): string | undefined {
  return /Terminal sandbox unavailable:[ \t]*([^\r\n(]*[^\r\n(\s])/.exec(log)?.[1];
}

/**
 * How the account signed in, as far as the rules for how it pays tell sign-ins apart: with a Gemini
 * API key, through Google Cloud, or with a Google account.
 *
 *   signInOf("consumer", config)        // "google"
 *   signInOf("agent-platform", config)  // "cloud"
 */
export function signInOf(authMethod: string | undefined, config: AgyConfig | undefined): "api_key" | "cloud" | "google" | "other" {
  const method = (authMethod ?? "").toLowerCase();
  if (/api[-_]?key/.test(method) || config?.modelProvider === "gemini-api-key") return "api_key";
  if (/cloud|vertex|gcp|agent-platform|adc/.test(method)) return "cloud";
  return method === "consumer" || method === "oauth-personal" || method === "google" ? "google" : "other";
}

/**
 * How the account pays (technical design, "How the account pays"); the first matching row applies.
 * `tierRead` says the plan read answered, so a missing `tier` means the account has none. A Cloud
 * sign-in is a Cloud project only then: one with a license tier is Gemini Enterprise, and one whose
 * read failed could be, so neither is used (AC-BILL-01).
 *
 *   accountKindOf({ authMethod: "consumer", email: "a@gmail.com", tier: "g1-pro-tier", tierRead: true, metered: true, config })  // "personal"
 *   accountKindOf({ authMethod: "api-key", metered: false, config })                                                            // "api_key"
 *   accountKindOf({ authMethod: "agent-platform", tierRead: true, metered: false, config: { project: "acme-builds", … } })       // "cloud_project"
 *   accountKindOf({ authMethod: "agent-platform", tier: "standard-tier", tierRead: true, metered: false, config: { project: "acme-builds", … } })  // "unidentified"
 */
export function accountKindOf(facts: { authMethod?: string | undefined; email?: string | undefined; tier?: string | undefined; tierRead?: boolean | undefined; metered: boolean; config?: AgyConfig | undefined; env?: NodeJS.ProcessEnv }): AccountKind {
  const env = facts.env ?? {};
  if (env.GOOGLE_GEMINI_BASE_URL) return "unidentified";
  const signIn = signInOf(facts.authMethod, facts.config);
  if (signIn === "api_key") return "api_key";
  if (env.AGY_ADC_AUTH && !facts.config?.project) return "unidentified";
  if (signIn === "cloud" && facts.config?.project && facts.tierRead && !facts.tier) return "cloud_project";
  const google = signIn === "google";
  if (google && facts.metered && facts.tier?.startsWith("g1-")) return "personal";
  if (google && facts.metered && facts.tier === "free-tier" && /@(gmail|googlemail)\.com$/i.test(facts.email ?? "")) return "personal";
  return "unidentified";
}


/** The too-old check's sentence. */
export const tooOldProblem = (version: string) => `Antigravity CLI ${version} is older than Kiln supports. Install Antigravity CLI ${ANTIGRAVITY_MINIMUM} or later.`;

/** The skills Antigravity loads, from `/skills`'s JSON reply, by name with each one's path; undefined when the reply isn't the command's. */
export function parseSkills(stdout: string): { name: string; path: string }[] | undefined {
  const reply = commandReply(stdout, "skills");
  const skills = (reply?.data as { skills?: unknown } | undefined)?.skills;
  if (!Array.isArray(skills)) return undefined;
  return skills.flatMap(one => one && typeof one.name === "string" && typeof one.path === "string" ? [{ name: one.name as string, path: one.path as string }] : []);
}

/** The check that fails while `/config` can't be read: Kiln hasn't seen the Tool Permission setting, so it can't say a session would work with nobody there (AC-READY-02). */
export const SETTINGS_UNREAD = "Kiln couldn't read Antigravity CLI's settings, so it can't check that its Tool Permission lets a session work with nobody there. Press Refresh in the Accounts card.";

/** The check that strict Tool Permission fails (technical design, "Not ready"). */
export const STRICT_TOOL_PERMISSION = "Antigravity CLI's Tool Permission is strict, so it would ask before every action with nobody there to answer. Choose another Tool Permission in Antigravity's /config, then press Refresh in the Accounts card.";

/** A required skill Antigravity doesn't load. */
export const missingSkillProblem = (name: string, folder: string) => `Antigravity CLI can't find the Enso Method ${name} skill in ${folder}. Install it in ${ANTIGRAVITY_SKILL_FOLDERS}, then press Refresh in the Accounts card.`;
