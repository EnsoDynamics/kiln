// Ctrl+C while Kiln judges a requirements stage that has just ended (Kiln v1 AC-KEEP-02): the git
// read the judgment is running ends with the stop, its result is ignored, and Kiln stops as it
// does at any other moment instead of failing the stop. Real engine and git, with a git that holds
// the judgment's status read until Kiln ends it, and the scripted Claude stand-in.
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createHarness, waitFor, type Harness } from "../test-support/engine-harness.js";

const posix = it.skipIf(process.platform === "win32");
let h: Harness | undefined; let folder: string | undefined;
afterEach(async () => { await h?.cleanup(); h = undefined; if (folder) rmSync(folder, { recursive: true, force: true }); });

posix("stops cleanly when Ctrl+C lands while Kiln reads whether a finished stage was committed", async () => {
  folder = mkdtempSync(join(tmpdir(), "kiln-held-git-"));
  const git = join(folder, "git");
  // Once armed, the status read that judges a finished stage waits until Kiln ends it.
  writeFileSync(git, `#!/bin/sh
if [ -f "$KILN_TEST_GIT_ARMED" ]; then
  case " $* " in *" status --porcelain=v1 --untracked-files=all "*) : > "$KILN_TEST_GIT_HELD"; exec sleep 60;; esac
fi
exec git "$@"
`);
  chmodSync(git, 0o755);
  h = await createHarness({ sourceBrief: "# Count boxes\n", folder: "count-boxes", sessions: [], git });
  const armed = join(h.sandbox.root, "armed"); const held = join(h.sandbox.root, "held");
  const ready = join(h.sandbox.root, "ready"); const release = join(h.sandbox.root, "release");
  h.env.KILN_TEST_GIT_ARMED = armed; h.env.KILN_TEST_GIT_HELD = held;
  writeFileSync(h.scenarioPath, JSON.stringify({ sessions: [{ actions: [{ touch: ready }, { waitForFile: release }, { result: "Not finished." }, { exit: 0 }] }] }));
  expect(await h.engine.start()).toMatchObject({ ok: true });
  await waitFor(() => existsSync(ready), 20_000);
  writeFileSync(armed, "");
  writeFileSync(release, "");
  await waitFor(() => existsSync(held), 20_000);
  // No plan is read here, so the stage goes by the name the header gives it then (Kiln Follow Your Run UI AC-JOURNEY-04).
  await expect(h.engine.stop("sigint")).resolves.toEqual({ text: "Kiln stopped while checking the next stage.", grey: "kiln run checks it again." });
}, 120_000);
