import { domRefs, SETTINGS_SECTION_TEMPLATES } from "./constants.js";
import { state } from "./state/page-state.js";

export function createTaskTemplatePanelSync(render, cleanup) {
  let renderedTemplates = null;

  return function syncTaskTemplatePanel() {
    const { appShell, taskTemplateList, taskTemplateListWrap } = domRefs;
    if (!taskTemplateList) {return;}
    const isVisible = appShell?.dataset.activeView === "settings" &&
      state.settingsActiveSection === SETTINGS_SECTION_TEMPLATES &&
      !taskTemplateListWrap?.classList.contains("hidden");
    if (isVisible) {
      if (renderedTemplates !== state.taskTemplatesCache) {
        render();
        renderedTemplates = state.taskTemplatesCache;
      }
    } else if (renderedTemplates !== null) {
      cleanup();
      taskTemplateList.innerHTML = "";
      renderedTemplates = null;
    }
  };
}
