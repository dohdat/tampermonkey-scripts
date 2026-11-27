import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const DEFAULT_CODEX_NODE_PATH = "C:\\nvm4w\\nodejs\\node.exe";
export const LAUNCHER_EXE_FILE = "skedpal-codex-host-launcher.exe";
export const LAUNCHER_CONFIG_FILE = "skedpal-codex-host-launcher.conf";
export const LAUNCHER_SOURCE_FILE = "skedpal-codex-host-launcher.cs";

export function buildLauncherConfig(nodePath, hostScriptPath) {
  return [
    `node=${nodePath || DEFAULT_CODEX_NODE_PATH}`,
    `script=${hostScriptPath}`,
    ""
  ].join("\n");
}

export function getCscCandidates(env = process.env) {
  const windowsDir = env.WINDIR || "C:\\Windows";
  return [
    env.CSC_PATH || "",
    path.join(windowsDir, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe"),
    path.join(windowsDir, "Microsoft.NET", "Framework", "v4.0.30319", "csc.exe")
  ].filter(Boolean);
}

export function findCscPath(options = {}) {
  const fsModule = options.fsModule || fs;
  const candidates = options.candidates || getCscCandidates(options.env);
  return candidates.find((candidate) => fsModule.existsSync(candidate)) || "";
}

export function shouldCompileLauncher(sourcePath, launcherPath, fsModule = fs) {
  if (!fsModule.existsSync(launcherPath)) {
    return true;
  }
  const sourceStat = fsModule.statSync(sourcePath);
  const launcherStat = fsModule.statSync(launcherPath);
  return sourceStat.mtimeMs > launcherStat.mtimeMs;
}

export function buildCompileArgs(sourcePath, launcherPath) {
  return [
    "/nologo",
    "/target:winexe",
    `/out:${launcherPath}`,
    sourcePath
  ];
}

export function ensureWindowlessLauncher(options) {
  const fsModule = options.fsModule || fs;
  const spawnSyncFn = options.spawnSyncFn || spawnSync;
  const consoleObj = options.consoleObj || console;
  const installDir = options.installDir;
  const scriptDir = options.scriptDir;
  const fallbackHostPath = options.fallbackHostPath;
  const nodePath = options.nodePath || DEFAULT_CODEX_NODE_PATH;
  const hostScriptPath = options.hostScriptPath;
  const launcherPath = path.join(installDir, LAUNCHER_EXE_FILE);
  const configPath = path.join(installDir, LAUNCHER_CONFIG_FILE);
  const sourcePath = path.join(scriptDir, LAUNCHER_SOURCE_FILE);

  fsModule.mkdirSync(installDir, { recursive: true });
  fsModule.writeFileSync(configPath, buildLauncherConfig(nodePath, hostScriptPath), "utf8");

  const cscPath = findCscPath({ env: options.env, fsModule });
  if (!cscPath) {
    consoleObj.warn("Could not find csc.exe; falling back to the .cmd native host wrapper.");
    return { hostPath: fallbackHostPath, launcherPath, configPath, usingFallback: true };
  }

  if (shouldCompileLauncher(sourcePath, launcherPath, fsModule)) {
    const result = spawnSyncFn(cscPath, buildCompileArgs(sourcePath, launcherPath), {
      stdio: "inherit"
    });
    if (result.status !== 0 || !fsModule.existsSync(launcherPath)) {
      consoleObj.warn("Could not build the windowless native host launcher; falling back to the .cmd wrapper.");
      return { hostPath: fallbackHostPath, launcherPath, configPath, usingFallback: true };
    }
  }

  return { hostPath: launcherPath, launcherPath, configPath, usingFallback: false };
}
