import { clockIconSvg, moreHorizontalIconSvg } from "./constants.js";
import { buildIconButton } from "./icon-button.js";

export function mountCalendarEventMoreButton(modal) {
  const slot = modal?.querySelector?.('[data-test-skedpal="calendar-event-modal-more-control"]');
  if (!slot) {return () => {};}
  const button = buildIconButton({
    label: "More actions",
    iconSvg: moreHorizontalIconSvg,
    className: "calendar-event-modal__icon-btn",
    testId: "calendar-event-modal-more",
    iconTestId: "calendar-event-modal-more-icon",
    labelTestId: "calendar-event-modal-more-label"
  });
  button.setAttribute("popovertarget", "calendar-event-modal-menu");
  slot.appendChild(button);
  return () => button.remove();
}

export function closeCalendarEventActionMenu() {
  const menu = document.getElementById("calendar-event-modal-menu");
  if (!menu?.matches?.(":popover-open")) {return false;}
  menu.hidePopover();
  return true;
}

function makeTimingPart(part, text = "") {
  const span = document.createElement("span");
  span.className = "calendar-event-modal__timing-" + part;
  span.setAttribute("data-test-skedpal", "calendar-event-modal-timing-" + part);
  span.textContent = text;
  return span;
}

export function renderCalendarEventTiming(container, timing) {
  if (!container) {return;}
  container.textContent = "";
  container.hidden = !timing;
  if (!timing) {return;}
  const icon = makeTimingPart("icon");
  icon.innerHTML = clockIconSvg;
  icon.setAttribute("aria-hidden", "true");
  const line = makeTimingPart("line");
  line.appendChild(makeTimingPart("range", timing.range));
  if (timing.duration) {line.appendChild(makeTimingPart("duration", timing.duration));}
  container.appendChild(icon);
  container.appendChild(line);
  if (timing.date) {container.appendChild(makeTimingPart("date", timing.date));}
}

export function resolveCalendarModalRef(current, id) {
  if (current && current.isConnected !== false) {return current;}
  return document.getElementById(id);
}

export function setCalendarModalText(ref, fallbackId, value) {
  const node = resolveCalendarModalRef(ref, fallbackId);
  if (node) {
    node.textContent = value;
  }
}

export function setCalendarModalValue(ref, fallbackId, value) {
  const node = resolveCalendarModalRef(ref, fallbackId);
  if (node) {
    node.value = value;
  }
}

export function setCalendarModalChecked(ref, fallbackId, checked) {
  const node = resolveCalendarModalRef(ref, fallbackId);
  if (node) {
    node.checked = checked;
  }
}

export function setCalendarModalToolbarVisibility(ref, visible) {
  const node = resolveCalendarModalRef(ref, "calendar-event-modal-toolbar");
  if (!node) {return;}
  node.classList.toggle("hidden", !visible);
  node.hidden = !visible;
  if (node.style) {
    node.style.display = visible ? "" : "none";
  }
}

export function setCalendarActionInputVisibility(inputRef, fallbackId, visible) {
  const input = resolveCalendarModalRef(inputRef, fallbackId);
  if (!input) {return;}
  input.classList.toggle("hidden", !visible);
  input.setAttribute("aria-hidden", visible ? "false" : "true");
  input.disabled = !visible;
  input.hidden = !visible;
  if (input.style) {
    input.style.display = visible ? "" : "none";
  }
}
