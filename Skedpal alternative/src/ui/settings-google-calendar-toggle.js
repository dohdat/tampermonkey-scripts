import { domRefs } from "./constants.js";
import { setDisclosureButtonState } from "./task-templates-utils.js";

export function initGoogleCalendarSectionToggle() {
  const { googleCalendarSectionToggleBtn, googleCalendarSectionContent } = domRefs;
  if (!googleCalendarSectionToggleBtn || !googleCalendarSectionContent) {return () => {};}

  function setCollapsed(collapsed) {
    googleCalendarSectionContent.classList.toggle("hidden", collapsed);
    googleCalendarSectionToggleBtn.dataset.collapsed = collapsed ? "true" : "false";
    setDisclosureButtonState(googleCalendarSectionToggleBtn, !collapsed, {
      expandedLabel: "Collapse Google Calendar",
      collapsedLabel: "Show Google Calendar settings"
    });
  }

  function handleToggleClick() {
    const collapsed = googleCalendarSectionContent.classList.contains("hidden");
    setCollapsed(!collapsed);
  }

  setCollapsed(googleCalendarSectionContent.classList.contains("hidden"));
  googleCalendarSectionToggleBtn.addEventListener("click", handleToggleClick);
  return () => {
    googleCalendarSectionToggleBtn.removeEventListener("click", handleToggleClick);
  };
}
