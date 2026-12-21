// The update state's routes, on a run's server and the home screen's alike (Kiln Update Notice technical design, "Routes").
// The servers' own middleware checks the token and the origin first.

import type { Hono } from "hono";
import type { KilnUpdate } from "../kiln-update.js";

export function installKilnUpdateRoutes(app: Hono, update: KilnUpdate | undefined): void {
  // The first answer waits for the first check, bounded by its own timeouts, as the page usually loads while it runs.
  app.get("/api/kiln-update", async c => {
    // A Kiln that doesn't check, as in tests, has nothing to show: null, not an error the page would log.
    if (!update) return c.json(null);
    await update.ready();
    return c.json(update.view());
  });
  app.post("/api/kiln-update", async c => {
    if (!update) return c.json({ ok: false, reason: "This Kiln doesn't check for updates." }, 404);
    const body = await c.req.json().catch(() => undefined) as { action?: unknown } | undefined;
    switch (body?.action) {
      case "update": {
        const started = update.update();
        return started.ok ? c.json({ ok: true, update: update.view() }, 202) : c.json({ ok: false, reason: started.reason, update: update.view() }, 409);
      }
      case "later": update.later(); break;
      case "show": update.show(); break;
      case "close": update.close(); break;
      default: return c.json({ ok: false, code: "invalid_input", reason: "Send { action: update | later | show | close }." }, 400);
    }
    return c.json({ ok: true, update: update.view() });
  });
}
