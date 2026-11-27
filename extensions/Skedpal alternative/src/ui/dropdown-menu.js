import { INDEX_NOT_FOUND } from "../constants.js";

export function setupAnchoredDropdown(menu) {
  if (typeof menu.showPopover !== "function" || !globalThis.CSS?.supports?.("anchor-scope", "--dropdown-anchor")) {
    return () => {};
  }
  menu.setAttribute("popover", "manual");
  return () => menu.removeAttribute("popover");
}

export function setDropdownOpen(menu, trigger, open) {
  const isPopover = menu.getAttribute?.("popover") === "manual";
  if (!open && isPopover && menu.matches(":popover-open")) {menu.hidePopover();}
  menu.classList.toggle("hidden", !open);
  trigger.setAttribute("aria-expanded", String(open));
  if (open && isPopover && !menu.matches(":popover-open")) {menu.showPopover();}
}

function nextDropdownOption(key, options, current) {
  const index = options.indexOf(current);
  if (key === "Home") {return options[0];}
  if (key === "End") {return options.at(INDEX_NOT_FOUND);}
  if (key === "ArrowDown") {return options[Math.min(index + 1, options.length - 1)];}
  if (key === "ArrowUp") {return index === INDEX_NOT_FOUND ? options.at(INDEX_NOT_FOUND) : options[Math.max(index - 1, 0)];}
  return null;
}

export function handleDropdownKeydown(event, { trigger, options, close }) {
  if (trigger?.getAttribute("aria-expanded") !== "true") {return;}
  if (event.key === "Escape") {
    event.preventDefault?.();
    event.stopPropagation?.();
    close();
    trigger.focus?.({ preventScroll: true });
    return;
  }
  const enabled = [...options].filter((option) => !option.disabled && !option.hidden);
  const next = nextDropdownOption(event.key, enabled, event.target);
  if (!next) {return;}
  event.preventDefault?.();
  next.focus?.();
}
