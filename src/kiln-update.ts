// Kiln's own updates, for one `kiln` (home) or `kiln run` process (Kiln Update Notice PRD and technical design, "One
// Update State per Kiln Process"): whether npm has a newer release, asked as the process starts and every six hours; the
// terminal notice, printed once per version; what's new, from Kiln's changelog; Later; and Update Kiln, which installs the
// release with npm. Every page the process serves reads `view()`, so they all agree.
//
//   const update = new KilnUpdate({ version: "1.6.1", build: { kind: "release" }, env, where: "home", write: line => stdout.write(`${line}\n`) });
//   update.start();
//   update.view()          // { running: "1.6.1", latest: "1.7.0", canUpdate: true, stage: "idle", … } once npm answers
//   await update.update()  // { ok: true }: npm installs 1.7.0 in the background; view().stage is "installing", then "installed"

import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BuildInfo } from "./build-info.js";
import { installsDirectory } from "./installed-copy.js";
import { newerKilnVersion } from "./newer-version.js";
import { findExecutable, runHelper } from "./platform/helper-process.js";
import { INSTALL_COMMAND, RELEASE_NOTES, staysText, type StaysWhy } from "./kiln-update-text.js";

const RECHECK_MS = 6 * 60 * 60 * 1000;
const CHANGELOG = "https://raw.githubusercontent.com/EnsoDynamics/kiln/main/CHANGELOG.md";
const CHANGELOG_TIMEOUT_MS = 5_000;
const NPM_ROOT_TIMEOUT_MS = 10_000;
const INSTALL_TIMEOUT_MS = 10 * 60 * 1000;
const PLAIN = /^(\d+)\.(\d+)\.(\d+)$/;

export type UpdateStage = "idle" | "installing" | "restarting" | "installed" | "updated" | "stays" | "failed";

/** A release's highlights, as its changelog section gives them. */
export interface ReleaseHighlights { version: string; lines: string[] }

/** What every page of this Kiln shows (`GET /api/kiln-update`). */
export interface KilnUpdateView {
  running: string;
  /** npm's newer release, once known. */
  latest?: string;
  /** Each release after the running one up to `latest`, newest first; "unreadable" when the changelog couldn't be read; absent while it is read. */
  highlights?: ReleaseHighlights[] | "unreadable";
  canUpdate: boolean;
  folded: boolean;
  closed: boolean;
  windows: boolean;
  stage: UpdateStage;
  /** The version being installed, or installed. */
  target?: string;
  /** For `updated`: the version this home screen started again from, and the runs still finishing on it. */
  from?: string;
  finishing?: string[];
  stays?: { why: StaysWhy; reason?: string };
  failure?: { line: string; permission: boolean };
  /** On a run's page after its install: the home screen it follows stays on its version, and why (AC-UPD-09). */
  homeStays?: { why: StaysWhy; reason?: string; running: string };
}

/** A home screen's answer to a run's switch (`POST /api/kiln-update/switch`). */
export type SwitchAnswer = { restarting: true } | { stays: { why: StaysWhy; reason?: string; running: string } };

export interface KilnUpdateOptions {
  version: string;
  build: BuildInfo | undefined;
  env: NodeJS.ProcessEnv;
  /** Which page Update Kiln is pressed on, for the terminal's words. */
  where: "home" | "run";
  /** The terminal; absent for a run a home screen started, whose home already says it (AC-UPD-01). */
  write?: (line: string) => void;
  /** Colors the notice's first line, as the prototype draws it. */
  amber?: (text: string) => string;
  recheckMs?: number;
  /** The package folder this Kiln runs from; defaults to this file's. */
  packageRoot?: string;
  platform?: NodeJS.Platform;
  now?: () => Date;
}

/**
 * The highlights of each release after `running` up to and including `latest`, newest first, from Kiln's changelog: each
 * `## [x.y.z]` section's bullets under `### Highlights`, continuation lines joined. "unreadable" when no such section has any.
 *
 *   releaseHighlights(changelog, "1.6.1", "1.7.0")  // [{ version: "1.7.0", lines: [...] }, { version: "1.6.2", lines: [...] }]
 */
export function releaseHighlights(changelog: string, running: string, latest: string): ReleaseHighlights[] | "unreadable" {
  const found: ReleaseHighlights[] = [];
  let section: ReleaseHighlights | undefined;
  let inHighlights = false;
  for (const line of changelog.split(/\r?\n/)) {
    const heading = /^## \[(\d+\.\d+\.\d+)\]/.exec(line);
    if (heading || line.startsWith("## ")) {
      const version = heading?.[1];
      section = version && compare(version, running) > 0 && compare(version, latest) <= 0 ? { version, lines: [] } : undefined;
      if (section) found.push(section);
      inHighlights = false;
      continue;
    }
    if (line.startsWith("### ")) { inHighlights = line.trim() === "### Highlights"; continue; }
    if (!section || !inHighlights) continue;
    if (line.startsWith("- ")) section.lines.push(line.slice(2).trim());
    else if (/^\s+\S/.test(line) && section.lines.length) section.lines[section.lines.length - 1] += ` ${line.trim()}`;
  }
  // The strip shows plain text: bold, code and links keep only their words.
  for (const one of found) one.lines = one.lines.map(plainText);
  const read = found.filter(one => one.lines.length).sort((a, b) => compare(b.version, a.version));
  return read.length ? read : "unreadable";
}

/** A changelog line without its markdown: `**Update Kiln**`, `` `kiln status` `` and `[notes](url)` keep only their words. */
function plainText(line: string): string {
  return line.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");
}

/** Positive when plain `a` is the higher version; versions that aren't plain compare as equal. */
function compare(a: string, b: string): number {
  const x = PLAIN.exec(a), y = PLAIN.exec(b);
  if (!x || !y) return 0;
  for (let index = 1; index <= 3; index++) { const difference = Number(x[index]) - Number(y[index]); if (difference) return difference; }
  return 0;
}

/**
 * npm's own line for why an install failed (technical design, "Installing"): its `npm error Error: …` line, else its
 * first `npm error` line that isn't one of its labelled facts, else the output's last line.
 *
 *   npmErrorLine("npm error code EACCES\nnpm error Error: EACCES: permission denied, mkdir '/usr/local/lib/node_modules/@ensodynamics'")
 *   // "npm error EACCES: permission denied, mkdir '/usr/local/lib/node_modules/@ensodynamics'"
 */
export function npmErrorLine(output: string): string {
  const lines = output.split(/\r?\n/).map(line => line.trimEnd()).filter(Boolean);
  const error = lines.find(line => /^npm (?:error|ERR!) Error: /.test(line));
  if (error) return error.replace(/^npm (?:error|ERR!) Error: /, "npm error ");
  const first = lines.find(line => /^npm (?:error|ERR!) /.test(line) && !/^npm (?:error|ERR!) (?:code|syscall|path|errno|dest|A complete log|Log files|\s)/.test(line));
  return first ?? lines.at(-1) ?? "npm gave no reason.";
}

/** Whether npm's output says it was refused permission. */
function permissionRefused(output: string): boolean {
  return /^npm (?:error|ERR!) code (?:EACCES|EPERM)\b/m.test(output) || /\b(?:EACCES|EPERM)\b/.test(npmErrorLine(output));
}

export class KilnUpdate {
  private latest: string | undefined;
  private highlights: ReleaseHighlights[] | "unreadable" | undefined;
  private noticed = new Set<string>();
  private canUpdate = false;
  /** npm's global Kiln package, once `npm root -g` has answered. */
  private globalPackage: string | undefined;
  private settled: Promise<void> | undefined;
  private folded = false;
  private closed = false;
  private stage: UpdateStage = "idle";
  private target: string | undefined;
  private from: string | undefined;
  private finishing: string[] | undefined;
  private stays: KilnUpdateView["stays"];
  private failure: KilnUpdateView["failure"];
  private homeStays: KilnUpdateView["homeStays"];
  private timer: NodeJS.Timeout | undefined;
  private checking: Promise<void> | undefined;
  private first: Promise<void> | undefined;
  /** Called once an install has finished: the home starts again on the new version, a run tells its home (technical design). */
  onInstalled: ((version: string) => void | Promise<void>) | undefined;
  private readonly packageRoot: string;
  private readonly platform: NodeJS.Platform;
  private readonly now: () => Date;

  constructor(private readonly options: KilnUpdateOptions) {
    this.packageRoot = options.packageRoot ?? fileURLToPath(new URL("..", import.meta.url));
    this.platform = options.platform ?? process.platform;
    this.now = options.now ?? (() => new Date());
  }

  /** Asks npm now and every six hours after (AC-UPD-02); nothing waits on it. */
  start(): void {
    this.first = this.check();
    this.timer = setInterval(() => void this.check(), this.options.recheckMs ?? RECHECK_MS);
    this.timer.unref();
  }

  stop(): void { clearInterval(this.timer); }

  /** Settles once the first check has, so a page that loads as Kiln starts gets its answer rather than waiting a minute. */
  ready(): Promise<void> { return this.first ?? Promise.resolve(); }

  /** One ask of npm, and what follows a newer answer: Update Kiln's availability, the terminal notice and what's new. Resolves once those have settled. */
  check(): Promise<void> {
    this.checking ??= (async () => {
      try {
        const latest = await newerKilnVersion(this.options.version, this.options.build, { ...(this.options.env.KILN_NPM_REGISTRY ? { registry: this.options.env.KILN_NPM_REGISTRY } : {}) });
        if (!latest || (this.latest && compare(latest, this.latest) <= 0)) return;
        this.latest = latest;
        this.highlights = undefined;
        // A new version brings the strip back, unfolded, on every page (AC-UPD-02), after an earlier update's own states too.
        if (!this.busy) {
          this.stage = "idle"; this.folded = false; this.closed = false;
          this.target = undefined; this.from = undefined; this.finishing = undefined; this.stays = undefined; this.failure = undefined; this.homeStays = undefined;
        }
        this.settled ??= this.findGlobalPackage();
        const reading = this.readHighlights(latest);
        await this.settled;
        this.notice(latest);
        await reading;
      } finally { this.checking = undefined; }
    })();
    return this.checking;
  }

  view(): KilnUpdateView {
    return {
      running: this.options.version,
      ...(this.latest ? { latest: this.latest } : {}),
      ...(this.highlights ? { highlights: this.highlights } : {}),
      canUpdate: this.canUpdate, folded: this.folded, closed: this.closed, windows: this.platform === "win32",
      stage: this.stage,
      ...(this.target ? { target: this.target } : {}),
      ...(this.from ? { from: this.from } : {}),
      ...(this.finishing ? { finishing: this.finishing } : {}),
      ...(this.stays ? { stays: this.stays } : {}),
      ...(this.failure ? { failure: this.failure } : {}),
      ...(this.homeStays ? { homeStays: this.homeStays } : {}),
    };
  }

  /** Later folds the strip into the pill until this Kiln ends; the pill opens it again; close ends a finished state (AC-UPD-06). */
  later(): void { this.folded = true; }
  show(): void { this.folded = false; }
  close(): void { this.closed = true; }

  /** Whether an install or a restart is under way. */
  get busy(): boolean { return this.stage === "installing" || this.stage === "restarting"; }

  /**
   * Update Kiln (AC-UPD-07): installs the newer release with npm in the background. Refused while one is under way, when
   * nothing newer is known, or where Kiln can't update over the one running (UPD-001).
   */
  update(): { ok: true } | { ok: false; reason: string } {
    if (this.busy) return { ok: false, reason: "Kiln is already updating." };
    if (!this.latest) return { ok: false, reason: "npm has no newer Kiln." };
    if (!this.canUpdate || !this.globalPackage) return { ok: false, reason: `This Kiln wasn't installed with npm install -g, so it can't update itself. Run ${INSTALL_COMMAND} in a terminal.` };
    const target = this.latest;
    this.stage = "installing"; this.target = target; this.failure = undefined; this.stays = undefined; this.folded = false; this.closed = false;
    this.say(`Updating Kiln to ${target}, from ${this.options.where === "home" ? "the home screen" : "the run's page"}…`);
    void this.install(target, this.globalPackage);
    return { ok: true };
  }

  /** The version npm's global Kiln package holds now, when it has one. */
  installedVersion(): string | undefined {
    if (!this.globalPackage) return undefined;
    try { return (JSON.parse(readFileSync(join(this.globalPackage, "package.json"), "utf8")) as { version?: string }).version; } catch { return undefined; }
  }

  /** npm's global Kiln package, once known: where the successor home screen starts from. */
  get installedPackage(): string | undefined { return this.globalPackage; }

  /** Whether `version` is newer than the running one. */
  isNewer(version: string | undefined): version is string { return !!version && compare(version, this.options.version) > 0; }

  /** Settles Update Kiln's availability for a home asked to switch by a run, whose own check may not have found the release. */
  async ensureGlobalPackage(): Promise<string | undefined> {
    await (this.settled ??= this.findGlobalPackage());
    return this.canUpdate ? this.globalPackage : undefined;
  }

  /** The home screen is starting again on `version` (AC-UPD-08). */
  restarting(version: string): void { this.stage = "restarting"; this.target = version; this.stays = undefined; this.closed = false; this.folded = false; }

  /** The home screen stays on the running version (AC-UPD-10). */
  staysOn(version: string, why: StaysWhy, reason?: string): void {
    this.stage = "stays"; this.target = version; this.stays = { why, ...(reason ? { reason } : {}) }; this.closed = false; this.folded = false;
  }

  /** A home screen started again by Update Kiln, from `from`, with these runs still finishing on it (AC-UPD-08). */
  updated(from: string, finishing: string[]): void { this.stage = "updated"; this.from = from; this.finishing = finishing; this.target = this.options.version; }

  /** What the home screen a run follows said to its switch; undefined when it didn't answer (AC-UPD-09). */
  homeAnswered(answer: SwitchAnswer | undefined): void {
    this.homeStays = answer && "stays" in answer ? answer.stays : undefined;
    if (this.homeStays) this.say(staysText(this.homeStays.why, this.homeStays.running, this.homeStays.reason, "run"));
  }

  /** A terminal line about the update, after the local time as `HH:MM`. */
  say(line: string): void {
    const at = this.now();
    this.options.write?.(`${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}  ${line}`);
  }

  private async install(target: string, globalPackage: string): Promise<void> {
    if (this.installedVersion() !== target) {
      const npm = findExecutable("npm", this.options.env);
      const result = npm ? await runHelper(npm, ["install", "-g", `@ensodynamics/kiln@${target}`], { cwd: homedir(), env: this.options.env, timeoutMs: INSTALL_TIMEOUT_MS }) : { exitCode: null, stdout: "", stderr: "", failure: "npm isn't on the PATH" };
      const output = `${result.stdout}\n${result.stderr}`;
      if (result.exitCode !== 0) { this.failed(result.exitCode === null ? `npm error ${result.failure ?? "npm didn't finish"}` : npmErrorLine(output), permissionRefused(output)); return; }
      const installed = this.installedVersion();
      if (installed !== target) { this.failed(`npm finished, but ${globalPackage} holds Kiln ${installed ?? "nothing readable"}, not ${target}.`, false); return; }
    }
    this.stage = "installed";
    if (this.onInstalled) await this.onInstalled(target);
    else this.say(`✓ Kiln ${target} installed.`);
  }

  private failed(line: string, permission: boolean): void {
    this.stage = "failed"; this.failure = { line, permission };
    this.say(`✗ npm couldn't install it: ${line.replace(/^npm error /, "")}`);
    this.options.write?.(`       Run it yourself:  ${INSTALL_COMMAND}${permission ? `  (${this.platform === "win32" ? "from a terminal run as administrator" : "with sudo in front if it asks for permission again"})` : ""}`);
  }

  /** The terminal notice, once per version (AC-UPD-01, AC-UPD-02). */
  private notice(latest: string): void {
    if (!this.options.write || this.noticed.has(latest)) return;
    this.noticed.add(latest);
    const amber = this.options.amber ?? ((text: string) => text);
    const press = this.canUpdate ? `Or press Update Kiln ${this.options.where === "home" ? "on the home screen" : "on the run's page"}. ` : "";
    this.options.write(`${amber(`▲ Kiln ${latest} is out. You're on ${this.options.version}.`)}\n  To update, run:  ${INSTALL_COMMAND}\n  ${press}What's new: ${RELEASE_NOTES}`);
  }

  private async readHighlights(latest: string): Promise<void> {
    let highlights: ReleaseHighlights[] | "unreadable" = "unreadable";
    try {
      const response = await fetch(this.options.env.KILN_CHANGELOG_URL ?? CHANGELOG, { headers: { Accept: "text/plain" }, signal: AbortSignal.timeout(CHANGELOG_TIMEOUT_MS) });
      if (response.status === 200) highlights = releaseHighlights(await response.text(), this.options.version, latest);
    } catch { /* The panel says it couldn't read what's new (AC-UPD-05). */ }
    if (this.latest === latest) this.highlights = highlights;
  }

  /**
   * Whether this Kiln is the one `npm install -g` replaces (technical design, "Where Update Kiln Is Offered"): a release build
   * running from npm's global Kiln package, or from the private copy the launcher made of it, named with that package's hash.
   */
  private async findGlobalPackage(): Promise<void> {
    if (this.options.build?.kind !== "release") return;
    const npm = findExecutable("npm", this.options.env);
    if (!npm) return;
    const result = await runHelper(npm, ["root", "-g"], { cwd: homedir(), env: this.options.env, timeoutMs: NPM_ROOT_TIMEOUT_MS }).catch(() => undefined);
    const root = result?.exitCode === 0 ? result.stdout.trim().split(/\r?\n/).at(-1)?.trim() : undefined;
    if (!root) return;
    const folder = join(root, "@ensodynamics", "kiln");
    if (!existsSync(join(folder, "package.json"))) return;
    try {
      const real = realpathSync(folder);
      const running = realpathSync(this.packageRoot);
      const store = existsSync(installsDirectory(this.options.env)) ? realpathSync(installsDirectory(this.options.env)) : undefined;
      const hash = createHash("sha256").update(real).digest("hex").slice(0, 8);
      this.globalPackage = folder;
      this.canUpdate = running === real || (dirname(running) === store && basename(running).endsWith(`-${hash}`));
    } catch { /* Not a package Kiln can read: no Update Kiln. */ }
  }
}

