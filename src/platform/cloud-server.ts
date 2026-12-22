// Whether Kiln runs on a cloud server, which never sleeps when idle, so keep-awake has nothing to
// do there (PRD AC-KEEP-06; technical design, "Keep-awake", Cloud servers). It answers yes only
// when it is certain; everything else gets keep-awake as before.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** What each provider's machines say about themselves, in files any user can read. */
const PROVIDER_MARKERS = [
  { file: "sys_vendor", value: "Amazon EC2" },
  { file: "product_name", value: "Google Compute Engine" },
  // Azure's own tag. "Microsoft Corporation" would also match a Surface or Hyper-V on a PC.
  { file: "chassis_asset_tag", value: "7783-7084-3265-9085-8269-3286-77" },
];

/** Where a desktop environment lists the sessions a person can sign in to. */
const DESKTOP_SESSION_FOLDERS = ["usr/share/xsessions", "usr/share/wayland-sessions"];

/**
 * True on an Amazon EC2, Azure or Google Compute Engine machine with no desktop environment. A
 * cloud-hosted desktop can suspend itself, so it doesn't count.
 *
 *   isCloudServer("linux", process.env)  // true over SSH on an EC2 instance
 *   isCloudServer("darwin", process.env) // false
 */
export function isCloudServer(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, root = "/"): boolean {
  if (platform !== "linux" || env.XDG_CURRENT_DESKTOP) return false;
  return PROVIDER_MARKERS.some(({ file, value }) => hardwareValue(join(root, "sys/class/dmi/id", file)) === value)
    && DESKTOP_SESSION_FOLDERS.every((folder) => isAbsentOrEmpty(join(root, folder)));
}

function hardwareValue(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    // Not every machine has the file: nothing names a provider, so this isn't a recognized one.
    return undefined;
  }
}

function isAbsentOrEmpty(folder: string): boolean {
  try {
    return readdirSync(folder).length === 0;
  } catch (error) {
    // Only a folder that isn't there proves no desktop; one that can't be read might hold one.
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}
