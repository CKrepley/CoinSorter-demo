#!/usr/bin/env node
// Waits for the phone to show up over adb's wireless (mDNS) auto-discovery,
// re-applies the two `adb reverse` port forwards (not persisted across adb
// sessions — see CHANGELOG.md), then launches `expo run:android`.
//
// Requires: phone's Developer options > Wireless debugging toggled on and
// already paired at least once (`adb pair`). No IP/port needs typing —
// modern adb auto-discovers paired devices on the same Wi-Fi via mDNS.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { platform } from "node:os";
import { join } from "node:path";

function resolveAdb() {
  const exe = platform() === "win32" ? "adb.exe" : "adb";
  const sdkRoot = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  const candidates = [];
  if (sdkRoot) candidates.push(join(sdkRoot, "platform-tools", exe));
  if (platform() === "win32" && process.env.LOCALAPPDATA) {
    candidates.push(
      join(process.env.LOCALAPPDATA, "Android", "Sdk", "platform-tools", exe),
    );
  }
  if (process.env.HOME) {
    candidates.push(join(process.env.HOME, "Android", "Sdk", "platform-tools", exe));
    candidates.push(
      join(process.env.HOME, "Library", "Android", "sdk", "platform-tools", exe),
    );
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return exe; // fall back to PATH
}

function listAuthorizedDevices(adb) {
  const result = spawnSync(adb, ["devices"], { encoding: "utf8" });
  return result.stdout
    .split("\n")
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line.endsWith("\tdevice"));
}

async function waitForDevice(adb, timeoutMs = 30_000, intervalMs = 1_500) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const devices = listAuthorizedDevices(adb);
    if (devices.length > 0) return devices;
    if (Date.now() > deadline) return [];
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

const adb = resolveAdb();
console.log("Looking for the phone over wireless debugging...");

const devices = await waitForDevice(adb);
if (devices.length === 0) {
  console.error(
    "No adb device found. On the phone: Settings > Developer options > " +
      "Wireless debugging, toggle it on (must already be paired once via " +
      "`adb pair`), and make sure it's on the same Wi-Fi as this machine.",
  );
  process.exit(1);
}
console.log(`Connected: ${devices[0].split("\t")[0]}`);

for (const port of [8081, 3000]) {
  execFileSync(adb, ["reverse", `tcp:${port}`, `tcp:${port}`], { stdio: "inherit" });
}

// Node >= 20.12 refuses to spawn .cmd files without a shell (EINVAL).
const run = spawn(platform() === "win32" ? "npx.cmd" : "npx", ["expo", "run:android"], {
  stdio: "inherit",
  shell: platform() === "win32",
});
run.on("exit", (code) => process.exit(code ?? 0));
