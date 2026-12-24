// The view's client-side routes beneath its one address (technical design, "HTTP API"): the
// progress view at `/<PRD folder name>`, and Phase detail or Full session output at
// `/<PRD folder name>/phase/<id>`, with `?executionId=` for an earlier run's session and `?line=` for the message to open it at, `&session=` naming an earlier session of the same work, the open tab as `?tab=plan` on the first (Kiln Follow Your Run UI,
// "Tabs, Addresses and Going Back"), Model defaults at `/<PRD folder name>/model-defaults`, and the
// exit page at `/<PRD folder name>/exit`, or the home screen's at `/home/exit` (Kiln Home Status and
// Navigation, "A run's own Exit Kiln", "The exit page").

import type { SectionKey } from "../../../src/engine/run-view.js";

export type Route = { screen: "progress" } | { screen: "phase"; phaseId: string; execution?: string; line?: number; session?: string } | { screen: "model-defaults" } | { screen: "exit" };

export const TABS = ["plan", "models", "settings", "review"] as const;
export type PageTab = (typeof TABS)[number];

/** The tab an address names, or none: the page then opens the one its state gives. */
export function tabOf(search: string): PageTab | undefined {
  const named = new URLSearchParams(search).get("tab");
  return TABS.find(tab => tab === named);
}

/** `/<PRD>?tab=plan`, the start or run page with that tab open. */
export function tabPath(base: string, tab: PageTab): string {
  return `${base}?tab=${tab}`;
}

/** What pressing a part of the bar or its marker brings into view, on the page it leads to. */
export type Reveal = { section: SectionKey } | { place: string };

/** The route for a path under the view's base. */
export function routeOf(path: string, base: string): Route {
  const rest = path.startsWith(base) ? path.slice(base.length) : "";
  if (/^\/model-defaults\/?$/.test(rest)) return { screen: "model-defaults" };
  if (/^\/exit\/?$/.test(rest)) return { screen: "exit" };
  const match = /^\/phase\/([^/]+)\/?$/.exec(rest);
  return match ? { screen: "phase", phaseId: decodeURIComponent(match[1]!) } : { screen: "progress" };
}

/** Model defaults, a page of its own beneath the PRD's view, so Back returns to the PRD it was opened from (Kiln Phase Model Tiers, "HTTP"). */
export function modelDefaultsPath(base: string): string {
  return `${base}/model-defaults`;
}

export function phasePath(base: string, phaseId: string): string {
  return `${base}/phase/${encodeURIComponent(phaseId)}`;
}

export class Router {
  route = $state<Route>({ screen: "progress" });
  /** The tab the address names, if any. */
  tab = $state<PageTab | undefined>(undefined);
  /** Set with a move to the start or run page, which opens and scrolls to it once it is drawn, then clears it. */
  reveal = $state<Reveal | undefined>(undefined);

  constructor(private readonly base: string) {}

  /**
   * Set by a screen that settles something before a link Kiln routes itself leaves it: answers
   * whether to go ahead. Model defaults saves a threshold being typed first and stays when that
   * save is refused (Kiln Accounts and Usage AC-VIEW-03).
   *
   *   router.beforeLeaving = async () => await settled();  // false keeps the page where it is
   */
  beforeLeaving: (() => Promise<boolean>) | undefined = undefined;

  /** Reads the address now, and follows the browser's back and forward buttons. */
  start(location: Location): () => void {
    this.read(location);
    const onPop = () => this.read(window.location);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }

  private read(at: { pathname: string; search: string }): void {
    const route = routeOf(at.pathname, this.base);
    const execution = new URLSearchParams(at.search).get("executionId");
    const line = Number(new URLSearchParams(at.search).get("line"));
    const session = new URLSearchParams(at.search).get("session");
    this.route = route.screen === "phase" ? { ...route, ...(session ? { session } : {}), ...(execution ? { execution } : {}), ...(Number.isSafeInteger(line) && line > 0 ? { line } : {}) } : route;
    this.tab = tabOf(at.search);
  }

  /**
   * Goes to a path once the screen has settled what it holds (`beforeLeaving`), or stays.
   *
   *   await router.leave(config.base)
   */
  async leave(path: string): Promise<void> {
    if (this.beforeLeaving && !(await this.beforeLeaving())) return;
    this.go(path);
  }

  /** One step in the browser's history; going where the page already is adds none. Another page opens at its top (Kiln Follow Your Run UI AC-NOW-03), and one session's page after another keeps the place, as its tabs switch between them; a move with something to bring into view scrolls to it once drawn. */
  go(path: string): void {
    const at = new URL(path, window.location.href);
    const from = this.route.screen;
    if (at.pathname + at.search !== window.location.pathname + window.location.search) history.pushState(null, "", path);
    this.read(at);
    if (this.route.screen !== from) window.scrollTo(0, 0);
  }

  /** Swaps the route without a history entry: a phase route that no longer applies becomes the progress view, which opens at its top as from `go`. */
  replace(path: string): void {
    const from = this.route.screen;
    history.replaceState(null, "", path);
    this.read(new URL(path, window.location.href));
    if (this.route.screen !== from) window.scrollTo(0, 0);
  }
}

/**
 * Whether the page drops `?tab=`: a snapshot moved the PRD between its start page and its run page,
 * as at Start or when a review arrives, so the new page opens its own tab. No other snapshot moves it.
 */
export function dropsTab(before: "start" | "run" | undefined, now: "start" | "run" | undefined): boolean {
  return before !== undefined && now !== undefined && before !== now;
}

/** A click on a link Kiln routes itself: plain left clicks only, so a new tab still opens. */
export function routedClick(event: MouseEvent, router: Router | undefined, path: string): void {
  if (!router || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  void router.leave(path);
}
