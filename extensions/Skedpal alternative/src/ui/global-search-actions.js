import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";

function findTemplateById(templateId = "") {
  return (state.taskTemplatesCache || []).find((template) => template.id === templateId) || null;
}

function createGlobalSearchControls(overrides = {}) {
  return {
    goHome: async () => {
      const { goHome } = await import("./navigation.js");
      return goHome();
    },
    navigateToZoomFilter: async (filter) => {
      const { navigateToZoomFilter } = await import("./navigation.js");
      return navigateToZoomFilter(filter);
    },
    switchView: async (viewId) => {
      const { switchView } = await import("./navigation.js");
      return switchView(viewId);
    },
    openTaskEditById: async (taskId, options) => {
      const { openTaskEditById } = await import("./tasks/task-form-ui.js");
      return openTaskEditById(taskId, options);
    },
    openTemplateEditor: async (template) => {
      const { openTemplateEditor } = await import("./tasks/task-form-ui.js");
      return openTemplateEditor(template);
    },
    openNewTaskWithDefaults: async () => {
      const { openNewTaskWithDefaults } = await import("./tasks/task-form-ui.js");
      return openNewTaskWithDefaults();
    },
    handleReschedule: async () => {
      const { handleReschedule } = await import("./tasks/tasks-actions.js");
      return handleReschedule();
    },
    resetTimeMapForm: async () => {
      const { resetTimeMapForm } = await import("./time-maps.js");
      return resetTimeMapForm();
    },
    openTimeMapForm: async () => {
      const { openTimeMapForm } = await import("./time-maps.js");
      return openTimeMapForm();
    },
    openTimeMapEditById: async (timeMapId) => {
      const { openTimeMapEditById } = await import("./time-maps.js");
      return openTimeMapEditById(timeMapId);
    },
    setActiveSettingsSection: async (sectionId) => {
      const { setActiveSettingsSection } = await import("./settings-section-nav.js");
      return setActiveSettingsSection(sectionId);
    },
    syncSettingsSectionNav: async (settingsView) => {
      const { syncSettingsSectionNav } = await import("./settings-section-nav.js");
      return syncSettingsSectionNav(settingsView);
    },
    setActiveReportSection: async (sectionId) => {
      const { setActiveReportSection } = await import("./report.js");
      return setActiveReportSection(sectionId);
    },
    findTemplateById,
    ...overrides
  };
}

async function openSettingsSection(sectionId, controls) {
  await controls.setActiveSettingsSection(sectionId);
  await controls.switchView("settings");
  await controls.syncSettingsSectionNav(domRefs.settingsView);
}

async function openReportSection(sectionId, controls) {
  await controls.setActiveReportSection(sectionId);
  await controls.switchView("report");
}

const GLOBAL_SEARCH_COMMAND_HANDLERS = Object.freeze({
  "new-task": async (_payload, controls) => {
    await controls.openNewTaskWithDefaults();
  },
  reschedule: async (_payload, controls) => {
    await controls.handleReschedule();
  },
  "new-template": async (_payload, controls) => {
    await openSettingsSection("templates", controls);
    await controls.openTemplateEditor(null);
  },
  "new-timemap": async (_payload, controls) => {
    await openSettingsSection("timemaps", controls);
    await controls.resetTimeMapForm();
    await controls.openTimeMapForm();
  }
});

async function handleCommandEntry(payload, controls) {
  const handler = GLOBAL_SEARCH_COMMAND_HANDLERS[payload.commandId];
  if (!handler) {return false;}
  await handler(payload, controls);
  return true;
}

async function handleViewEntry(payload, controls) {
  if (payload.viewId === "tasks") {
    await controls.goHome();
    return true;
  }
  if (!payload.viewId) {return false;}
  await controls.switchView(payload.viewId);
  return true;
}

async function handleSectionEntry(payload, controls) {
  await controls.navigateToZoomFilter({
    type: "section",
    sectionId: payload.sectionId || ""
  });
  return true;
}

async function handleSubsectionEntry(payload, controls) {
  await controls.navigateToZoomFilter({
    type: "subsection",
    sectionId: payload.sectionId || "",
    subsectionId: payload.subsectionId || ""
  });
  return true;
}

async function handleTaskEntry(payload, controls) {
  if (payload.completed) {return false;}
  await controls.navigateToZoomFilter({
    type: "task",
    taskId: payload.taskId || "",
    sectionId: payload.sectionId || "",
    subsectionId: payload.subsectionId || ""
  });
  return true;
}

async function handleTemplateEntry(payload, controls) {
  await openSettingsSection("templates", controls);
  await controls.openTemplateEditor(controls.findTemplateById(payload.templateId || ""));
  return true;
}

async function handleTimeMapEntry(payload, controls) {
  await openSettingsSection("timemaps", controls);
  await controls.openTimeMapEditById(payload.timeMapId || "");
  return true;
}

const GLOBAL_SEARCH_ENTRY_HANDLERS = Object.freeze({
  command: (payload, controls) => handleCommandEntry(payload, controls),
  view: (payload, controls) => handleViewEntry(payload, controls),
  "settings-section": async (payload, controls) => {
    await openSettingsSection(payload.sectionId || "", controls);
    return true;
  },
  "report-section": async (payload, controls) => {
    await openReportSection(payload.sectionId || "", controls);
    return true;
  },
  section: (payload, controls) => handleSectionEntry(payload, controls),
  subsection: (payload, controls) => handleSubsectionEntry(payload, controls),
  task: (payload, controls) => handleTaskEntry(payload, controls),
  template: (payload, controls) => handleTemplateEntry(payload, controls),
  timemap: (payload, controls) => handleTimeMapEntry(payload, controls)
});

export async function activateGlobalSearchEntry(entry, overrides = {}) {
  if (!entry) {return false;}
  const controls = createGlobalSearchControls(overrides);
  const handler = GLOBAL_SEARCH_ENTRY_HANDLERS[entry.kind];
  if (!handler) {return false;}
  return handler(entry.payload || {}, controls);
}
