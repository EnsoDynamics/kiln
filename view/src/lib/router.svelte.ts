// The view's client-side routes beneath its one address (technical design, "HTTP API"): the
// progress view at `/<PRD folder name>`, and Phase detail or Full session output at
// `/<PRD folder name>/phase/<id>`, Model defaults at `/<PRD folder name>/model-defaults`, and the
// exit page at `/<PRD folder name>/exit`, or the home screen's at `/home/exit` (Kiln Home Status and
// Navigation, "A run's own Exit Kiln", "The exit page").

export type Route = { screen: "progress" } | { screen: "phase"; phaseId: string } | { screen: "model-defaults" } | { screen: "exit" };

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
    this.route = routeOf(location.pathname, this.base);
    const onPop = () => (this.route = routeOf(window.location.pathname, this.base));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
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

  go(path: string): void {
    history.pushState(null, "", path);
    this.route = routeOf(path, this.base);
  }

  /** Swaps the route without a history entry: a phase route that no longer applies becomes the progress view. */
  replace(path: string): void {
    history.replaceState(null, "", path);
    this.route = routeOf(path, this.base);
  }
}

/** A click on a link Kiln routes itself: plain left clicks only, so a new tab still opens. */
export function routedClick(event: MouseEvent, router: Router | undefined, path: string): void {
  if (!router || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  void router.leave(path);
}
