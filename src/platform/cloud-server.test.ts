// Which machines count as cloud servers (PRD AC-KEEP-06): the provider's own hardware values and
// no desktop, over folders laid out as Linux lays them out.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isCloudServer } from "./cloud-server.js";

let root: string | undefined;
afterEach(() => root && rmSync(root, { recursive: true, force: true }));

function machine(files: Record<string, string>): string {
  root = mkdtempSync(join(tmpdir(), "kiln-cloud-server-"));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  return root;
}
const hardware = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).map(([file, value]) => [`sys/class/dmi/id/${file}`, `${value}\n`]));
const EC2 = hardware({ sys_vendor: "Amazon EC2", product_name: "r8g.4xlarge" });

/** The machine these tests run on, read without isCloudServer: an EC2 server, such as a dev box, or not. */
const VENDOR = "/sys/class/dmi/id/sys_vendor";
const onEc2Server = existsSync(VENDOR) && readFileSync(VENDOR, "utf8") === "Amazon EC2\n" && !existsSync("/usr/share/xsessions") && !existsSync("/usr/share/wayland-sessions");

describe("a recognized cloud server", () => {
  it.runIf(onEc2Server)("is the real EC2 server these tests run on", () => {
    expect(isCloudServer("linux", {})).toBe(true);
  });

  it("is one whose desktop folder is there but empty", () => {
    const ec2 = machine(EC2);
    mkdirSync(join(ec2, "usr/share/xsessions"), { recursive: true });
    expect(isCloudServer("linux", {}, ec2)).toBe(true);
  });

  it.each([
    ["Amazon EC2", EC2],
    ["Google Compute Engine", hardware({ sys_vendor: "Google", product_name: "Google Compute Engine" })],
    ["Azure", hardware({ sys_vendor: "Microsoft Corporation", product_name: "Virtual Machine", chassis_asset_tag: "7783-7084-3265-9085-8269-3286-77" })],
  ])("is %s with no desktop", (_provider, files) => {
    expect(isCloudServer("linux", {}, machine(files))).toBe(true);
  });

  it.each([
    ["a Hyper-V machine on someone's PC", hardware({ sys_vendor: "Microsoft Corporation", product_name: "Virtual Machine", chassis_asset_tag: "None" })],
    ["a Google laptop", hardware({ sys_vendor: "Google", product_name: "Eve" })],
    ["a Linux laptop", hardware({ sys_vendor: "LENOVO", product_name: "21CB" })],
    ["a machine that says nothing about its hardware", {}],
    ["an EC2 desktop with X sessions", { ...EC2, "usr/share/xsessions/xfce.desktop": "" }],
    ["an EC2 desktop with Wayland sessions", { ...EC2, "usr/share/wayland-sessions/gnome.desktop": "" }],
    // Not a folder, so it can't be listed: a desktop can't be ruled out.
    ["an EC2 machine whose desktop folder can't be read", { ...EC2, "usr/share/xsessions": "" }],
  ])("is not %s", (_machine, files) => {
    expect(isCloudServer("linux", {}, machine(files))).toBe(false);
  });

  it("is never one running a desktop session, nor macOS or Windows", () => {
    const ec2 = machine(EC2);
    expect(isCloudServer("linux", { XDG_CURRENT_DESKTOP: "KDE" }, ec2)).toBe(false);
    expect(isCloudServer("darwin", {}, ec2)).toBe(false);
    expect(isCloudServer("win32", {}, ec2)).toBe(false);
  });
});
