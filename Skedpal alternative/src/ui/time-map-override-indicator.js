import { clockIconSvg } from "./constants.js";

export function buildCustomTimeMapIndicator(testId) {
  const icon = document.createElement("span");
  icon.className = "custom-timemap-indicator";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-skedpal-tooltip", "This task uses a custom TimeMap");
  icon.setAttribute("data-test-skedpal", testId);
  icon.innerHTML = clockIconSvg;
  return icon;
}
