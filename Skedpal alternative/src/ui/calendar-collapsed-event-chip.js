import { eyeOffIconSvg } from "./constants.js";
import { formatEventTimeRange } from "./calendar-event-formatting.js";

export function appendCollapsedExternalEventChip(block, title, event) {
  block.classList.add("calendar-event--collapsed");
  block.setAttribute("data-test-skedpal", "calendar-event-collapsed-chip");
  const indicator = document.createElement("span");
  indicator.className = "calendar-event-collapsed-indicator";
  indicator.innerHTML = eyeOffIconSvg;
  indicator.setAttribute("aria-hidden", "true");
  indicator.setAttribute("data-test-skedpal", "calendar-event-collapsed-indicator");
  const time = document.createElement("span");
  time.className = "calendar-event-time";
  time.textContent = formatEventTimeRange(event.start, event.end);
  time.setAttribute("data-test-skedpal", "calendar-event-collapsed-time");
  block.appendChild(indicator);
  block.appendChild(title);
  block.appendChild(time);
}
