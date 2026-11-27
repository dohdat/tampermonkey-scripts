import { domRefs } from "./constants.js";
import { setDisclosureButtonState } from "./task-templates-utils.js";

export function initTimeMapSectionToggle() {
  const { timeMapSectionToggleBtn, timeMapSectionContent } = domRefs;
  if (!timeMapSectionToggleBtn || !timeMapSectionContent) {return () => {};}
  const setCollapsed = (collapsed) => {
    timeMapSectionContent.classList.toggle("hidden", collapsed);
    timeMapSectionToggleBtn.dataset.collapsed = collapsed ? "true" : "false";
    setDisclosureButtonState(timeMapSectionToggleBtn, !collapsed, {
      expandedLabel: "Collapse TimeMaps",
      collapsedLabel: "Expand TimeMaps"
    });
  };
  const handleToggleClick = () => {
    const collapsed = timeMapSectionContent.classList.contains("hidden");
    setCollapsed(!collapsed);
  };
  setCollapsed(timeMapSectionContent.classList.contains("hidden"));
  timeMapSectionToggleBtn.addEventListener("click", handleToggleClick);
  return () => {
    timeMapSectionToggleBtn.removeEventListener("click", handleToggleClick);
  };
}
