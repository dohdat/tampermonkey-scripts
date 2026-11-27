import { APP_VERSION_LABEL_PREFIX } from "../constants.js";

export function formatAppVersionLabel(version) {
  const normalizedVersion = String(version || "").trim();
  return normalizedVersion ? `${APP_VERSION_LABEL_PREFIX}${normalizedVersion}` : "";
}

export function getRuntimeAppVersion(runtime = globalThis.chrome?.runtime) {
  if (!runtime || typeof runtime.getManifest !== "function") {
    return "";
  }
  return runtime.getManifest()?.version || "";
}

export function initSidebarVersion({
  node = document.querySelector("[data-test-skedpal='sidebar-version-value']"),
  runtime = globalThis.chrome?.runtime
} = {}) {
  if (!node) {return "";}
  const label = formatAppVersionLabel(getRuntimeAppVersion(runtime));
  node.textContent = label;
  return label;
}
