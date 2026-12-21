// The top bar every screen carries (PRD AC-LOOK-05): the Kiln mark and the running version on the left; on the right,
// the connection status and the Enso Method mark.

import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import TopBar from "./TopBar.svelte";
import { version } from "../../../package.json";
import type { BuildInfo } from "../../../src/build-label.js";

const RELEASE = { kind: "release" } as const;
const html = (props: { connected: boolean; lastEventAt: number | undefined; now: number; latest?: string; build?: BuildInfo }) => render(TopBar, { props: { build: RELEASE, ...props } }).body.replace(/<!--[\s\S]*?-->/g, "");
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("the top bar", () => {
  it("carries the Kiln mark first, then the connection status, then the Enso Method mark", () => {
    const page = html({ connected: true, lastEventAt: 10_000, now: 12_000 });
    expect(text(page)).toBe(`kiln v${version} Connected to Kiln · updated 2s ago The Enso Method`);
    expect(version).toMatch(/^\d+\.\d+\.\d+/);
    expect(page).toMatch(/<div class="left[^"]*">[\s\S]*<\/a> <span class="version[^"]*"[^>]*>v[^<]+<\/span>[\s\S]*<div class="right/);
    expect(page).toMatch(/<div class="left[^"]*">[\s\S]*<span class="word[^"]*">kiln<\/span>[\s\S]*<div class="right/);
    expect(page).toMatch(/<a class="enso[^"]*" href="https:\/\/ensomethod\.org"><img src="[^"]*enso-method-mark[^"]*"/);
    // Green means connected (AC-LOOK-04).
    expect(page).toMatch(/<span class="dot [^"]*\bconnected\b[^"]*">/);
  });

  it("says plainly when the view isn't connected to Kiln, and when it last saw Kiln (AC-VIEW-07)", () => {
    process.env.TZ = "America/New_York";
    const lastSeen = Date.parse("2026-10-17T15:47:00Z");
    const page = html({ connected: false, lastEventAt: lastSeen, now: lastSeen + 20_000 });
    expect(text(page)).toBe(`kiln v${version} Disconnected from Kiln · last seen 11:47 AM The Enso Method`);
    // Amber marks a disconnected Kiln (AC-LOOK-04).
    expect(page).toMatch(/<span class="lost[^"]*">Disconnected from Kiln<\/span>/);
    expect(page).not.toMatch(/\bconnected"/);
  });

  it("shows no pill unless the update strip was folded away with a newer Kiln (AC-UPD-06)", () => {
    expect(html({ connected: true, lastEventAt: 10_000, now: 12_000 })).not.toContain("available");
  });

  it("shows the newer version as a pill beside the running one, which opens the strip again (AC-UPD-06)", () => {
    const page = html({ connected: true, lastEventAt: 10_000, now: 12_000, latest: "99.0.0" });
    expect(text(page)).toBe(`kiln v${version} v99.0.0 available Connected to Kiln · updated 2s ago The Enso Method`);
    expect(page).toMatch(/<span class="version[^"]*"[^>]*>v[^<]+<\/span> <button type="button" class="pill[^"]*" data-testid="newer-kiln"/);
    expect(page).not.toContain("npm install");
  });

  it("follows a development build's version with its commit and build time in the browser's time zone (AC-LOOK-05)", () => {
    process.env.TZ = "America/New_York";
    const now = Date.parse("2026-11-14T19:00:00Z");
    const dev = html({ connected: true, lastEventAt: now, now, build: { kind: "development", builtAt: "2026-11-14T17:55:00Z", commit: "c363f8f" } });
    expect(text(dev)).toBe(`kiln v${version} · dev c363f8f · built Nov 14, 12:55 PM EST Connected to Kiln · updated 0s ago The Enso Method`);
    expect(text(html({ connected: true, lastEventAt: now, now, build: { kind: "development", builtAt: "2026-11-14T17:55:00Z", commit: "c363f8f", modified: true } }))).toContain(`v${version} · dev c363f8f (modified) · built Nov 14, 12:55 PM EST`);
    // A view no build embedded, as under vite dev, counts as run from source.
    expect(text(render(TopBar, { props: { connected: true, lastEventAt: now, now } }).body.replace(/<!--[\s\S]*?-->/g, ""))).toContain(`kiln v${version} · dev Connected`);
  });
});
