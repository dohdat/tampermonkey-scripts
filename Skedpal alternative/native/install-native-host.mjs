import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_CODEX_NODE_PATH,
  ensureWindowlessLauncher
} from "./native-host-launcher.mjs";

const HOST_NAME = "com.skedpal_scheduler.codex_chat";
const MANIFEST_FILE = `${HOST_NAME}.json`;
const REGISTRY_KEYS = [
  `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}`,
  `HKCU\\Software\\Chromium\\NativeMessagingHosts\\${HOST_NAME}`
];

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const defaultRuntimeRoot = path.join(repoRoot, "out");
const hostPath = path.join(scriptDir, "skedpal-codex-host.cmd");
const hostScriptPath = path.join(scriptDir, "skedpal-codex-host.mjs");
const installDir = path.join(os.homedir(), "AppData", "Local", "SkedPalScheduler");
const manifestPath = path.join(installDir, MANIFEST_FILE);

function normalizePath(value) {
  return value ? path.resolve(value).replace(/[\\\/]+$/, "").toLowerCase() : "";
}

function hasDisableReasons(value) {
  if (!value) {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  if (typeof value === "object") {
    return Object.keys(value).length > 0;
  }
  return true;
}

function getCandidateProfilePaths() {
  const profileNames = getProfileNames();
  if (process.env.CHROME_USER_DATA_DIR) {
    return profileNames.map((profileName) => path.join(process.env.CHROME_USER_DATA_DIR, profileName));
  }
  return profileNames.flatMap((profileName) => [
    path.join(os.homedir(), "AppData", "Local", "Google", "Chrome", "User Data", profileName),
    path.join(os.homedir(), "AppData", "Local", "codex-chrome-profile", profileName)
  ]);
}

function getExtraExtensionIds() {
  return [process.env.SKEDPAL_EXTENSION_ID || "", ...(process.env.SKEDPAL_EXTRA_EXTENSION_IDS || "").split(",")]
    .map((id) => id.trim())
    .filter(Boolean);
}

function uniqueValues(values) {
  return [...new Set((values || []).filter(Boolean))];
}

function getProfileNames() {
  return (process.env.CHROME_PROFILE_NAME || "Default")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
}

function readJsonFile(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function findLoadedExtensionIdsInProfile(profilePath, expectedPaths) {
  const matches = [];
  for (const fileName of ["Preferences", "Secure Preferences"]) {
    const preferences = readJsonFile(path.join(profilePath, fileName));
    const settings = preferences?.extensions?.settings || {};
    for (const [extensionId, extensionSettings] of Object.entries(settings)) {
      if (isExpectedExtension(extensionSettings, expectedPaths)) {
        matches.push(extensionId);
      }
    }
  }
  return matches;
}

function isExpectedExtension(extensionSettings, expectedPaths) {
  if (hasDisableReasons(extensionSettings.disable_reasons) || extensionSettings.state === 0) {
    return false;
  }
  const extensionPath = normalizePath(extensionSettings.path);
  if (extensionPath && expectedPaths.has(extensionPath)) {
    return true;
  }
  return extensionSettings.manifest?.name === "Personal SkedPal Scheduler";
}

function findLoadedExtensionIds() {
  const ids = [...getExtraExtensionIds()];
  const expectedPaths = new Set(
    [repoRoot, defaultRuntimeRoot]
      .filter(fs.existsSync)
      .map(normalizePath)
  );
  for (const profilePath of getCandidateProfilePaths()) {
    ids.push(...findLoadedExtensionIdsInProfile(profilePath, expectedPaths));
  }
  return uniqueValues(ids);
}

function registerManifest(registryKey) {
  const result = spawnSync("reg", ["add", registryKey, "/ve", "/t", "REG_SZ", "/d", manifestPath, "/f"], {
    stdio: "inherit"
  });
  if (result.status !== 0) {
    throw new Error(`Could not register native messaging host at ${registryKey}.`);
  }
}

const extensionIds = findLoadedExtensionIds();
if (!extensionIds.length) {
  throw new Error(`Could not find a loaded SkedPal extension for ${repoRoot} or ${defaultRuntimeRoot}. Load the unpacked extension first, pass SKEDPAL_EXTENSION_ID, or set CHROME_USER_DATA_DIR.`);
}

const allowedOrigins = extensionIds
  .map((id) => `chrome-extension://${id}/`);
const launcher = ensureWindowlessLauncher({
  installDir,
  scriptDir,
  fallbackHostPath: hostPath,
  hostScriptPath,
  nodePath: process.env.CODEX_NODE_PATH || DEFAULT_CODEX_NODE_PATH
});
const manifest = {
  name: HOST_NAME,
  description: "SkedPal Codex chat native messaging host",
  path: launcher.hostPath,
  type: "stdio",
  allowed_origins: [...new Set(allowedOrigins)]
};

fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
REGISTRY_KEYS.forEach(registerManifest);

console.log(`Registered ${HOST_NAME}`);
console.log(`Allowed extension ids: ${extensionIds.join(", ")}`);
console.log(`Native host manifest: ${manifestPath}`);
console.log(`Native host path: ${manifest.path}`);
if (launcher.usingFallback) {
  console.log("Native host is using the visible .cmd fallback.");
} else {
  console.log("Native host is using the windowless launcher.");
}
