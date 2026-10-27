const SECTION_NAV_BUTTON_ACTIVE_CLASS =
  "inline-flex w-full items-center gap-2 rounded-xl border border-lime-400/60 bg-lime-400/10 px-3 py-2 text-left text-sm font-semibold text-lime-200";
const SECTION_NAV_BUTTON_INACTIVE_CLASS =
  "inline-flex w-full items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 text-left text-sm font-semibold text-slate-300 hover:border-lime-400/60 hover:bg-slate-800 hover:text-slate-100";

function addSectionNavButtonContents(button, { iconSvg, iconTestId, labelTestId }) {
  const doc = button?.ownerDocument || globalThis.document;
  if (
    !iconSvg ||
    !iconTestId ||
    !labelTestId ||
    !doc?.createElement ||
    typeof button?.replaceChildren !== "function"
  ) {
    return;
  }
  if (button.querySelector?.(`[data-test-skedpal="${iconTestId}"]`)) {return;}

  const label = doc.createElement("span");
  label.setAttribute("data-test-skedpal", labelTestId);
  label.textContent = button.textContent.trim();

  const icon = doc.createElement("span");
  icon.className = "inline-flex shrink-0";
  icon.setAttribute("aria-hidden", "true");
  icon.setAttribute("data-test-skedpal", iconTestId);
  icon.innerHTML = iconSvg;
  button.replaceChildren(icon, label);
}

export function syncSectionNavButton(button, options = {}) {
  if (!button) {return;}
  button.setAttribute("aria-pressed", options.isActive ? "true" : "false");
  button.className = options.isActive
    ? SECTION_NAV_BUTTON_ACTIVE_CLASS
    : SECTION_NAV_BUTTON_INACTIVE_CLASS;
  addSectionNavButtonContents(button, options);
}
