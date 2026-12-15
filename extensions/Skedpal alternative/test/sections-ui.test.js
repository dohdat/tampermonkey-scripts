import "fake-indexeddb/auto";
import assert from "assert";
import { afterEach, beforeEach, describe, it } from "mocha";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this._innerHTML = "";
    this.style = {};
    this.value = "";
    this.disabled = false;
    this.checked = false;
    this.validationMessage = "";
    this.reportValidityCalled = false;
    this._handlers = {};
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((n) => this._classSet.add(n)),
      remove: (...names) => names.forEach((n) => this._classSet.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (this._classSet.has(name)) {this._classSet.delete(name);}
          else {this._classSet.add(name);}
          return;
        }
        if (force) {this._classSet.add(name);}
        else {this._classSet.delete(name);}
      },
      contains: (name) => this._classSet.has(name)
    };
    this.setAttribute("data-test-skedpal", `test-${this.tagName.toLowerCase()}`);
  }

  get innerHTML() {
    return this._innerHTML;
  }

  set innerHTML(value) {
    this._innerHTML = String(value);
    this.children = [];
  }

  appendChild(child) {
    child.remove?.();
    child.parentNode = this;
    this.children.push(child);
    if (this.tagName === "SELECT" && child?.selected) {
      this.value = child.value || "";
    }
    return child;
  }

  remove() {
    if (!this.parentNode) {return;}
    this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
    this.parentNode = null;
  }

  before(node) {
    node.remove();
    const parent = this.parentNode;
    parent.children.splice(parent.children.indexOf(this), 0, node);
    node.parentNode = parent;
  }

  replaceWith(node) {
    this.before(node);
    this.remove();
  }

  addEventListener(type, handler) {
    this._handlers[type] = handler;
  }

  removeEventListener(type, handler) {
    if (this._handlers[type] === handler) {
      delete this._handlers[type];
    }
  }

  dispatchEvent() {
    return true;
  }

  querySelectorAll(selector) {
    if (selector !== "input[type='checkbox']:checked" && selector !== "input[type='checkbox']") {return [];}
    const matches = [];
    const walk = (node) => {
      if (!node) {return;}
      const isCheckbox = node.tagName === "INPUT" && node.type === "checkbox";
      if (isCheckbox && (selector !== "input[type='checkbox']:checked" || node.checked)) {
        matches.push(node);
      }
      (node.children || []).forEach(walk);
    };
    walk(this);
    return matches;
  }

  querySelector(selector) {
    const testId = selector.match(/^\[data-test-skedpal="([^"]+)"\]$/)?.[1];
    return testId ? findByTestAttr(this, testId) : null;
  }

  closest(selector) {
    const testId = selector.match(/^\[data-test-skedpal="([^"]+)"\]$/)?.[1];
    if (testId && this.dataset.testSkedpal === testId) {return this;}
    return this.parentNode?.closest?.(selector) || null;
  }

  setCustomValidity(message) {
    this.validationMessage = String(message || "");
  }

  reportValidity() {
    this.reportValidityCalled = true;
    return !this.validationMessage;
  }

  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = value;
    }
  }

  getAttribute(name) {
    return this.attributes[name];
  }

  focus() {
    this._focused = true;
  }

  select() {
    this._selected = true;
  }
}

function findByTestAttr(root, value) {
  if (!root) {return null;}
  if (root.attributes?.["data-test-skedpal"] === value) {return root;}
  for (const child of root.children || []) {
    const found = findByTestAttr(child, value);
    if (found) {return found;}
  }
  return null;
}

function setupTaskPropertyLayout() {
  const wrap = elementMap.get("task-form-wrap");
  const add = (testId, parent = wrap) => {
    const node = new FakeElement();
    node.setAttribute("data-test-skedpal", testId);
    node.ownerDocument = { createComment: () => new FakeElement() };
    return parent.appendChild(node);
  };
  const properties = add("task-form-properties");
  const group = add("task-form-organization", properties);
  properties.querySelectorAll = () => [group];
  group.dataset.taskPropertyFields = "task-template-field task-zone-field task-schedule-group-wrap task-calendar-pattern-field";
  const templateField = add("task-template-field");
  templateField.appendChild(elementMap.get("task-template-select"));
  const zone = add("task-zone-field");
  const batch = add("task-schedule-group-wrap");
  const pattern = add("task-calendar-pattern-field");
  pattern.appendChild(elementMap.get("task-calendar-pattern"));
  const related = add("task-form-related");
  const links = add("task-modal-section-notes");
  [
    "task-created-helper", "task-modal-section-title", "task-title-header", "task-title-field",
    "task-duration-sync-slot", "task-min-block-field", "task-form-attachments",
    "task-form-attach-image", "task-form-attachments-header"
  ].forEach((testId) => add(testId));
  domRefs.taskFormWrap = wrap;
  return { wrap, properties, group, zone, batch, pattern, related, links, templateField };
}

function findByDataset(root, key, value) {
  if (!root) {return null;}
  if (root.dataset?.[key] === value) {return root;}
  for (const child of root.children || []) {
    const found = findByDataset(child, key, value);
    if (found) {return found;}
  }
  return null;
}

function createScheduledTask(partial = {}, date = new Date()) {
  return {
    completed: false,
    scheduleStatus: "scheduled",
    scheduledStart: date.toISOString(),
    ...partial
  };
}

const elementIds = [
  "section-list",
  "section-new-name",
  "section-modal",
  "section-modal-title",
  "section-add",
  "section-form-toggle",
  "task-form-wrap",
  "task-section",
  "task-subsection",
  "task-title-helper",
  "task-title-conversion-preview",
  "task-modal-eyebrow",
  "task-modal-title",
  "task-modal-subtitle",
  "task-created-helper",
  "task-modal-submit",
  "task-section-field",
  "task-subsection-field",
  "sidebar-favorites",
  "subsection-form-wrap",
  "subsection-form",
  "subsection-modal-title",
  "subsection-section-id",
  "subsection-parent-id",
  "subsection-name",
  "subsection-task-title",
  "subsection-task-link",
  "subsection-task-template",
  "subsection-task-zone",
  "subsection-task-duration",
  "subsection-task-duration-sync",
  "subsection-task-min-block",
  "subsection-task-priority",
  "subsection-task-deadline-mode",
  "subsection-task-deadline",
  "subsection-task-deadline-wrap",
  "subsection-task-deadline-days",
  "subsection-task-deadline-days-wrap",
  "subsection-task-deadline-days-clear",
  "subsection-task-start-from",
  "subsection-task-reminder-days",
  "subsection-task-repeat",
  "subsection-task-schedule-group-id",
  "subsection-task-schedule-group-name",
  "subsection-task-schedule-group-trigger",
  "subsection-task-schedule-group-summary",
  "subsection-task-schedule-group-search",
  "subsection-task-schedule-group-search-clear",
  "subsection-task-schedule-group-panel",
  "subsection-task-schedule-group-options",
  "subsection-task-schedule-group-empty",
  "subsection-task-schedule-group-clear",
  "subsection-task-schedule-group-wrap",
  "subsection-task-guests",
  "subsection-task-guests-entry",
  "subsection-task-guests-menu",
  "subsection-task-guests-chip-list",
  "subsection-task-subtask-schedule",
  "subsection-task-scheduling-disabled",
  "subsection-show-empty-favorite",
  "subsection-timemap-options",
  "subsection-timemap-overrides",
  "task-id",
  "task-parent-id",
  "task-title",
  "task-link",
  "task-notes-editor",
  "task-notes",
  "task-duration",
  "task-duration-sync",
  "task-min-block",
  "task-priority",
  "task-deadline",
  "task-deadline-clear",
  "task-start-from",
  "task-start-from-clear",
  "task-timemap-options",
  "task-timemap-overrides",
  "task-schedule-group-id",
  "task-schedule-group-name",
  "task-schedule-group-trigger",
  "task-schedule-group-summary",
  "task-schedule-group-search",
  "task-schedule-group-search-clear",
  "task-schedule-group-panel",
  "task-schedule-group-options",
  "task-schedule-group-empty",
  "task-schedule-group-clear",
  "task-subtask-schedule-wrap",
  "task-subtask-schedule",
  "task-template-select",
  "task-zone",
  "task-guests",
  "task-guests-entry",
  "task-guests-menu",
  "task-guests-chip-list",
  "task-streak-enabled",
  "notification-banner",
  "notification-message",
  "notification-undo",
  "notification-close"
];

const elementMap = new Map(elementIds.map((id) => [id, new FakeElement("div")]));
elementMap.set("task-section", new FakeElement("select"));
elementMap.set("task-subsection", new FakeElement("select"));
elementMap.set("subsection-task-template", new FakeElement("select"));
elementMap.set("subsection-task-zone", new FakeElement("select"));
elementMap.set("subsection-task-deadline-mode", new FakeElement("input"));
elementMap.set("subsection-task-deadline-days", new FakeElement("input"));
elementMap.set("subsection-task-schedule-group-id", new FakeElement("input"));
elementMap.set("subsection-task-schedule-group-name", new FakeElement("input"));
elementMap.set("subsection-task-schedule-group-trigger", new FakeElement("button"));
elementMap.set("subsection-task-schedule-group-search", new FakeElement("input"));
elementMap.set("subsection-task-schedule-group-search-clear", new FakeElement("button"));
elementMap.set("subsection-task-schedule-group-clear", new FakeElement("button"));
elementMap.set("subsection-task-guests", new FakeElement("input"));
elementMap.set("subsection-task-guests-entry", new FakeElement("input"));
elementMap.set("subsection-task-scheduling-disabled", new FakeElement("input"));
elementMap.set("subsection-show-empty-favorite", new FakeElement("input"));
elementMap.set("task-priority", new FakeElement("select"));
elementMap.set("task-schedule-group-id", new FakeElement("input"));
elementMap.set("task-schedule-group-name", new FakeElement("input"));
elementMap.set("task-schedule-group-trigger", new FakeElement("button"));
elementMap.set("task-schedule-group-search", new FakeElement("input"));
elementMap.set("task-schedule-group-search-clear", new FakeElement("button"));
elementMap.set("task-schedule-group-clear", new FakeElement("button"));
elementMap.set("task-subtask-schedule", new FakeElement("select"));
elementMap.set("task-template-select", new FakeElement("select"));
elementMap.set("task-zone", new FakeElement("select"));
elementMap.set("task-guests", new FakeElement("input"));
elementMap.set("task-guests-entry", new FakeElement("input"));

function resetElements() {
  for (const el of elementMap.values()) {
    el.children = [];
    el.dataset = {};
    el.attributes = {};
    el.className = "";
    el.textContent = "";
    el.innerHTML = "";
    el.style = {};
    el.value = "";
    el.disabled = false;
    el.checked = false;
    el.validationMessage = "";
    el.reportValidityCalled = false;
    el._classSet = new Set();
    el._focused = false;
    el._selected = false;
    el._handlers = {};
    el.setAttribute("data-test-skedpal", `test-${el.tagName.toLowerCase()}`);
  }
}

function installDomStubs() {
  global.document = {
    createElement: (tag) => new FakeElement(tag),
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: (id) => elementMap.get(id) || null,
    addEventListener: () => {},
    removeEventListener: () => {},
    body: new FakeElement("body")
  };
  global.window = {
    location: { href: "https://example.com/?view=tasks" },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
    scrollTo: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {}
  };
  global.history = {
    replaceState: () => {},
    pushState: () => {}
  };
  global.requestAnimationFrame = (cb) => cb();
  global.confirm = () => true;
  global.alert = () => {};
  global.prompt = () => "";
}

installDomStubs();

const { state } = await import("../src/ui/state/page-state.js");
const { CALENDAR_EVENT_MODAL_NAVIGATION_EVENT, MODAL_ACTIVE_ATTR, MODAL_FADE_OUT_ANIMATION, domRefs } = await import("../src/ui/constants.js");
const { repeatStore } = await import("../src/ui/repeat.js");
const { deleteTaskTemplate, getAllTaskTemplates, getAllTasks, getSettings, saveSettings, saveTask } = await import("../src/data/db.js");
const originalTaskFormDomRefs = {
  taskFormWrap: domRefs.taskFormWrap,
  taskToggle: domRefs.taskToggle,
  taskTitleInput: domRefs.taskTitleInput,
  taskLinkInput: domRefs.taskLinkInput,
  taskDurationInput: domRefs.taskDurationInput,
  taskDurationSyncBtn: domRefs.taskDurationSyncBtn,
  taskDeadlineInput: domRefs.taskDeadlineInput,
  taskStartFromInput: domRefs.taskStartFromInput,
  taskPriorityInput: domRefs.taskPriorityInput,
  taskMinBlockInput: domRefs.taskMinBlockInput,
  taskParentIdInput: domRefs.taskParentIdInput,
  taskNotesEditor: domRefs.taskNotesEditor,
  taskNotesInput: domRefs.taskNotesInput,
  taskTimeMapOptions: domRefs.taskTimeMapOptions,
  taskScheduleGroupIdInput: domRefs.taskScheduleGroupIdInput,
  taskScheduleGroupNameInput: domRefs.taskScheduleGroupNameInput,
  taskScheduleGroupTrigger: domRefs.taskScheduleGroupTrigger,
  taskScheduleGroupSummary: domRefs.taskScheduleGroupSummary,
  taskScheduleGroupSearchInput: domRefs.taskScheduleGroupSearchInput,
  taskScheduleGroupSearchClearBtn: domRefs.taskScheduleGroupSearchClearBtn,
  taskScheduleGroupPanel: domRefs.taskScheduleGroupPanel,
  taskScheduleGroupOptions: domRefs.taskScheduleGroupOptions,
  taskScheduleGroupEmptyState: domRefs.taskScheduleGroupEmptyState,
  taskScheduleGroupClearBtn: domRefs.taskScheduleGroupClearBtn,
  taskSubtaskScheduleWrap: domRefs.taskSubtaskScheduleWrap,
  taskSubtaskScheduleSelect: domRefs.taskSubtaskScheduleSelect,
  taskTemplateSelect: domRefs.taskTemplateSelect,
  taskZoneSelect: domRefs.taskZoneSelect,
  taskGuestsInput: domRefs.taskGuestsInput,
  taskGuestsEntry: domRefs.taskGuestsEntry,
  taskGuestsMenu: domRefs.taskGuestsMenu,
  taskGuestsChips: domRefs.taskGuestsChips,
  taskLinkClearBtn: domRefs.taskLinkClearBtn,
  taskTitleHelper: domRefs.taskTitleHelper,
  taskTitleConversionPreview: domRefs.taskTitleConversionPreview,
  taskSectionField: domRefs.taskSectionField,
  taskSubsectionField: domRefs.taskSubsectionField,
  taskModalEyebrow: domRefs.taskModalEyebrow,
  taskModalTitle: domRefs.taskModalTitle,
  taskModalSubtitle: domRefs.taskModalSubtitle,
  taskModalSubmit: domRefs.taskModalSubmit,
  taskStreakEnabledInput: domRefs.taskStreakEnabledInput
};

function wireDomRefs() {
  domRefs.taskFormWrap = null;
  domRefs.taskToggle = null;
  domRefs.sectionList = elementMap.get("section-list");
  domRefs.sectionInput = elementMap.get("section-new-name");
  domRefs.sectionModal = elementMap.get("section-modal");
  domRefs.sectionAddBtn = elementMap.get("section-add");
  domRefs.sectionFormToggle = elementMap.get("section-form-toggle");
  domRefs.taskSectionSelect = elementMap.get("task-section");
  domRefs.taskSubsectionSelect = elementMap.get("task-subsection");
  domRefs.sidebarFavorites = elementMap.get("sidebar-favorites");
  domRefs.subsectionFormWrap = elementMap.get("subsection-form-wrap");
  domRefs.subsectionForm = elementMap.get("subsection-form");
  domRefs.subsectionSectionIdInput = elementMap.get("subsection-section-id");
  domRefs.subsectionParentIdInput = elementMap.get("subsection-parent-id");
  domRefs.subsectionNameInput = elementMap.get("subsection-name");
  domRefs.subsectionTaskTitleInput = elementMap.get("subsection-task-title");
  domRefs.subsectionTaskLinkInput = elementMap.get("subsection-task-link");
  domRefs.subsectionTaskTemplateSelect = elementMap.get("subsection-task-template");
  domRefs.subsectionTaskZoneSelect = elementMap.get("subsection-task-zone");
  domRefs.subsectionTaskDurationInput = elementMap.get("subsection-task-duration");
  domRefs.subsectionTaskDurationSyncBtn = elementMap.get("subsection-task-duration-sync");
  domRefs.subsectionTaskMinBlockInput = elementMap.get("subsection-task-min-block");
  domRefs.subsectionTaskPriorityInput = elementMap.get("subsection-task-priority");
  domRefs.subsectionTaskDeadlineModeInput = elementMap.get("subsection-task-deadline-mode");
  domRefs.subsectionTaskDeadlineInput = elementMap.get("subsection-task-deadline");
  domRefs.subsectionTaskDeadlineWrap = elementMap.get("subsection-task-deadline-wrap");
  domRefs.subsectionTaskDeadlineDaysInput = elementMap.get("subsection-task-deadline-days");
  domRefs.subsectionTaskDeadlineDaysWrap = elementMap.get("subsection-task-deadline-days-wrap");
  domRefs.subsectionTaskDeadlineDaysClearBtn = elementMap.get("subsection-task-deadline-days-clear");
  domRefs.subsectionTaskStartFromInput = elementMap.get("subsection-task-start-from");
  domRefs.subsectionTaskReminderDaysInput = elementMap.get("subsection-task-reminder-days");
  domRefs.subsectionTaskRepeatSelect = elementMap.get("subsection-task-repeat");
  domRefs.subsectionTaskScheduleGroupIdInput = elementMap.get("subsection-task-schedule-group-id");
  domRefs.subsectionTaskScheduleGroupNameInput = elementMap.get("subsection-task-schedule-group-name");
  domRefs.subsectionTaskScheduleGroupTrigger = elementMap.get("subsection-task-schedule-group-trigger");
  domRefs.subsectionTaskScheduleGroupSummary = elementMap.get("subsection-task-schedule-group-summary");
  domRefs.subsectionTaskScheduleGroupSearchInput = elementMap.get("subsection-task-schedule-group-search");
  domRefs.subsectionTaskScheduleGroupSearchClearBtn = elementMap.get("subsection-task-schedule-group-search-clear");
  domRefs.subsectionTaskScheduleGroupPanel = elementMap.get("subsection-task-schedule-group-panel");
  domRefs.subsectionTaskScheduleGroupOptions = elementMap.get("subsection-task-schedule-group-options");
  domRefs.subsectionTaskScheduleGroupEmptyState = elementMap.get("subsection-task-schedule-group-empty");
  domRefs.subsectionTaskScheduleGroupClearBtn = elementMap.get("subsection-task-schedule-group-clear");
  domRefs.subsectionTaskScheduleGroupWrap = elementMap.get("subsection-task-schedule-group-wrap");
  domRefs.subsectionTaskGuestsInput = elementMap.get("subsection-task-guests");
  domRefs.subsectionTaskGuestsEntry = elementMap.get("subsection-task-guests-entry");
  domRefs.subsectionTaskGuestsMenu = elementMap.get("subsection-task-guests-menu");
  domRefs.subsectionTaskGuestsChips = elementMap.get("subsection-task-guests-chip-list");
  domRefs.subsectionTaskSubtaskScheduleSelect = elementMap.get("subsection-task-subtask-schedule");
  domRefs.subsectionTaskSchedulingDisabledInput = elementMap.get("subsection-task-scheduling-disabled");
  domRefs.subsectionShowEmptyFavoriteInput = elementMap.get("subsection-show-empty-favorite");
  domRefs.subsectionTimeMapOptions = elementMap.get("subsection-timemap-options");
  domRefs.taskTitleInput = elementMap.get("task-title");
  domRefs.taskLinkInput = elementMap.get("task-link");
  domRefs.taskDurationInput = elementMap.get("task-duration");
  domRefs.taskDurationSyncBtn = elementMap.get("task-duration-sync");
  domRefs.taskDeadlineInput = elementMap.get("task-deadline");
  domRefs.taskDeadlineClearBtn = elementMap.get("task-deadline-clear");
  domRefs.taskStartFromInput = elementMap.get("task-start-from");
  domRefs.taskStartFromClearBtn = elementMap.get("task-start-from-clear");
  domRefs.taskPriorityInput = elementMap.get("task-priority");
  domRefs.taskMinBlockInput = elementMap.get("task-min-block");
  domRefs.taskParentIdInput = elementMap.get("task-parent-id");
  domRefs.taskNotesEditor = elementMap.get("task-notes-editor");
  domRefs.taskNotesInput = elementMap.get("task-notes");
  domRefs.taskTimeMapOptions = elementMap.get("task-timemap-options");
  domRefs.taskScheduleGroupIdInput = elementMap.get("task-schedule-group-id");
  domRefs.taskScheduleGroupNameInput = elementMap.get("task-schedule-group-name");
  domRefs.taskScheduleGroupTrigger = elementMap.get("task-schedule-group-trigger");
  domRefs.taskScheduleGroupSummary = elementMap.get("task-schedule-group-summary");
  domRefs.taskScheduleGroupSearchInput = elementMap.get("task-schedule-group-search");
  domRefs.taskScheduleGroupSearchClearBtn = elementMap.get("task-schedule-group-search-clear");
  domRefs.taskScheduleGroupPanel = elementMap.get("task-schedule-group-panel");
  domRefs.taskScheduleGroupOptions = elementMap.get("task-schedule-group-options");
  domRefs.taskScheduleGroupEmptyState = elementMap.get("task-schedule-group-empty");
  domRefs.taskScheduleGroupClearBtn = elementMap.get("task-schedule-group-clear");
  domRefs.taskSubtaskScheduleWrap = elementMap.get("task-subtask-schedule-wrap");
  domRefs.taskSubtaskScheduleSelect = elementMap.get("task-subtask-schedule");
  domRefs.taskTemplateSelect = elementMap.get("task-template-select");
  domRefs.taskZoneSelect = elementMap.get("task-zone");
  domRefs.taskGuestsInput = elementMap.get("task-guests");
  domRefs.taskGuestsEntry = elementMap.get("task-guests-entry");
  domRefs.taskGuestsMenu = elementMap.get("task-guests-menu");
  domRefs.taskGuestsChips = elementMap.get("task-guests-chip-list");
  domRefs.taskLinkClearBtn = null;
  domRefs.taskTitleHelper = elementMap.get("task-title-helper");
  domRefs.taskTitleConversionPreview = elementMap.get("task-title-conversion-preview");
  domRefs.taskSectionField = elementMap.get("task-section-field");
  domRefs.taskSubsectionField = elementMap.get("task-subsection-field");
  domRefs.taskModalEyebrow = elementMap.get("task-modal-eyebrow");
  domRefs.taskModalTitle = elementMap.get("task-modal-title");
  domRefs.taskModalSubtitle = elementMap.get("task-modal-subtitle");
  domRefs.taskCreatedHelper = elementMap.get("task-created-helper");
  domRefs.taskModalSubmit = elementMap.get("task-modal-submit");
  domRefs.taskStreakEnabledInput = elementMap.get("task-streak-enabled");
  domRefs.subsectionModalCloseBtns = [new FakeElement("button")];
}

wireDomRefs();
const sectionsModule = await import("../src/ui/sections.js");
const { handleSectionListClick } = await import("../src/ui/section-inputs.js");
const favoritesModule = await import("../src/ui/sections-favorites.js");
const { buildPinnedStreaks } = await import("../src/ui/sidebar-pinned-streaks.js");
const sectionsDataModule = await import("../src/ui/sections-data.js");
const { formatTemplateDate, hasRequiredTimeMapSelection } = await import("../src/ui/sections-helpers.js");
const { handleSectionSubsectionActions } = await import("../src/ui/tasks/task-list-section-actions.js");
const { promptForSubsectionHoldUntil } = await import("../src/ui/tasks/subsection-hold-date-picker.js");
const { setupTaskDurationControls } = await import("../src/ui/tasks/task-duration-listeners.js");
const { handleTaskSubmit } = await import("../src/ui/tasks/tasks-actions.js");
const { closeTaskForm } = await import("../src/ui/ui.js");
const { SUBSECTION_HOLD_UNTIL_RELEASE } = await import("../src/constants.js");
const {
  handleTaskTitleInputBackspace,
  handleTaskTitleConversionPreviewClick,
  openNewTaskWithDefaults,
  openTaskEdit,
  openTaskEditById,
  openTemplateEditor,
  openTemplateSubtaskEditor,
  resetTaskForm,
  startSubtaskFromTask,
  startTaskInSection,
  syncTaskDurationHelper,
  syncTaskFormWithSelectedSubsection,
  syncTaskMinBlockHelper,
  updateTaskTitleConversionPreview,
  updateTaskTitleHelper
} = await import("../src/ui/tasks/task-form-ui.js");

describe("sections ui", () => {
  const originalLoadTasks = globalThis.__skedpalTestLoadTasks;

  beforeEach(() => {
    installDomStubs();
    resetElements();
    for (const id of ["subsection-task-calendar-pattern", "task-calendar-pattern"]) {
      const patternSelect = new FakeElement("select");
      patternSelect.id = id;
      patternSelect.ownerDocument = document;
      patternSelect.options = patternSelect.children;
      patternSelect.appendChild(new FakeElement("option"));
      elementMap.set(id, patternSelect);
    }
    wireDomRefs();
    globalThis.__skedpalTestLoadTasks = async () => {};
    state.settingsCache = {
      ...state.settingsCache,
      sections: [],
      subsections: {}
    };
    state.tasksCache = [];
    state.tasksTimeMapsCache = [];
    state.taskTemplatesCache = [];
    state.taskTitleNeedsSubsectionPrefix = false;
  });

  afterEach(() => {
    if (originalLoadTasks === undefined) {
      delete globalThis.__skedpalTestLoadTasks;
    } else {
      globalThis.__skedpalTestLoadTasks = originalLoadTasks;
    }
    Object.assign(domRefs, originalTaskFormDomRefs);
  });

  it("resolves default and custom section names", () => {
    state.settingsCache.sections = [{ id: "custom", name: "Custom" }];
    assert.strictEqual(sectionsDataModule.getSectionName("section-work-default"), "Work");
    assert.strictEqual(sectionsDataModule.getSectionName("section-personal-default"), "Personal");
    assert.strictEqual(sectionsDataModule.getSectionName("custom"), "Custom");
    assert.strictEqual(sectionsDataModule.getSectionName("missing"), "");
  });

  it("renders rename and delete actions for every section when there are two", () => {
    state.settingsCache.sections = [
      { id: "section-work-default", name: "Work" },
      { id: "s1", name: "Projects" }
    ];

    sectionsModule.renderSections();
    const sectionList = elementMap.get("section-list");
    assert.strictEqual(sectionList.children.length, 2);
    const defaultRemove = findByTestAttr(sectionList.children[0], "section-remove-btn");
    const customRemove = findByTestAttr(sectionList.children[1], "section-remove-btn");
    assert.strictEqual(sectionList.children[0].tagName, "LI");
    assert.strictEqual(sectionList.children[1].className, "settings-list-row settings-section-row");
    assert.strictEqual(defaultRemove.disabled, false);
    assert.strictEqual(findByTestAttr(sectionList.children[0], "section-rename-btn").dataset.editSection, "section-work-default");
    assert.strictEqual(customRemove.dataset.removeSection, state.settingsCache.sections[1].id);
    const swatch = findByTestAttr(sectionList.children[1], "settings-section-swatch");
    assert.strictEqual(swatch.attributes["aria-hidden"], "true");
    assert.match(swatch.style.backgroundColor, /^hsl\(/);
    assert.strictEqual(customRemove.attributes["data-skedpal-tooltip"], "Delete section");
    assert.ok(customRemove.children[0].innerHTML.includes("<svg"));
  });

  it("opens the rename dialog from a Settings row and preserves the section id and subsections", async () => {
    state.settingsCache.sections = [
      { id: "section-work-default", name: "Work", favorite: true },
      { id: "s2", name: "Personal" }
    ];
    state.settingsCache.subsections = { "section-work-default": [{ id: "sub-1", name: "Projects" }] };
    sectionsModule.renderSections();
    const list = elementMap.get("section-list");
    const renameButton = findByTestAttr(list.children[0], "section-rename-btn");
    const input = elementMap.get("section-new-name");
    const modal = elementMap.get("section-modal");

    await handleSectionListClick({ target: { closest: () => renameButton } });
    assert.strictEqual(elementMap.get("section-modal-title").textContent, "Rename section");
    assert.strictEqual(elementMap.get("section-add").textContent, "Save");
    assert.strictEqual(input.value, "Work");

    input.value = "personal";
    await sectionsModule.handleAddSection();
    assert.strictEqual(input.validationMessage, "A section with this name already exists.");
    assert.strictEqual(modal.classList.contains("hidden"), false);

    input.value = "  Studio  ";
    await sectionsModule.handleAddSection();
    const settings = await getSettings();
    assert.deepStrictEqual(settings.sections[0], { id: "section-work-default", name: "Studio", favorite: true });
    assert.deepStrictEqual(settings.subsections["section-work-default"], [{ id: "sub-1", name: "Projects" }]);
    assert.strictEqual(findByTestAttr(list.children[0], "settings-section-name").textContent, "Studio");
    assert.strictEqual(modal.classList.contains("hidden"), true);
  });

  it("opens the Add section modal and restores focus when dismissed", () => {
    const modal = elementMap.get("section-modal");
    const toggle = elementMap.get("section-form-toggle");
    const input = elementMap.get("section-new-name");
    modal.classList.add("hidden");
    input.value = "New section";

    sectionsModule.openSectionForm();
    assert.strictEqual(modal.classList.contains("hidden"), false);
    assert.strictEqual(modal.attributes["aria-hidden"], "false");
    assert.strictEqual(input._focused, true);

    input.value = "Section draft";
    sectionsModule.closeSectionForm();
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.strictEqual(modal.attributes["aria-hidden"], "true");
    assert.strictEqual(toggle._focused, true);
    assert.strictEqual(input.value, "Section draft");

    sectionsModule.openSectionForm();
    assert.strictEqual(input.value, "");
    sectionsModule.closeSectionForm();
  });

  it("renders section and subsection select options", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work" },
      { id: "s2", name: "Personal" }
    ];
    state.settingsCache.subsections = {
      s2: [
        { id: "sub1", name: "Morning", parentId: "" },
        { id: "sub2", name: "Deep", parentId: "sub1" }
      ]
    };

    sectionsModule.renderTaskSectionOptions("s2");
    const sectionSelect = elementMap.get("task-section");
    const subsectionSelect = elementMap.get("task-subsection");
    assert.strictEqual(sectionSelect.children.length, 2);
    assert.strictEqual(sectionSelect.children[0].textContent, "Work");
    assert.strictEqual(sectionSelect.children[1].textContent, "Personal");
    assert.strictEqual(sectionSelect.value, "s2");
    assert.strictEqual(subsectionSelect.children.length, 2);
    assert.strictEqual(subsectionSelect.children[0].textContent, "Morning");
    assert.strictEqual(subsectionSelect.children[1].textContent, "-- Deep");
    assert.strictEqual(subsectionSelect.children[0].disabled, true);
    assert.strictEqual(subsectionSelect.children[1].disabled, false);

    sectionsModule.renderTaskSubsectionOptions("sub2");
    assert.strictEqual(subsectionSelect.value, "sub2");
  });

  it("can preserve subsection selection while rerendering sections", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work" },
      { id: "s2", name: "Personal" }
    ];
    state.settingsCache.subsections = {
      s2: [
        { id: "sub1", name: "Morning", parentId: "" },
        { id: "sub2", name: "Deep", parentId: "sub1" }
      ]
    };

    sectionsModule.renderTaskSectionOptions("s2", { selectedSubsection: "sub2" });

    const sectionSelect = elementMap.get("task-section");
    const subsectionSelect = elementMap.get("task-subsection");
    assert.strictEqual(sectionSelect.value, "s2");
    assert.strictEqual(subsectionSelect.value, "sub2");
  });

  it("defaults task section selection to Work when available", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work" },
      { id: "s2", name: "Personal" }
    ];

    sectionsModule.renderTaskSectionOptions();

    const sectionSelect = elementMap.get("task-section");
    assert.strictEqual(sectionSelect.value, "s1");
  });

  it("renders empty favorites placeholder and favorite rows", () => {
    favoritesModule.renderFavoriteShortcuts();
    const sidebar = elementMap.get("sidebar-favorites");
    const empty = findByTestAttr(sidebar, "sidebar-fav-empty");
    assert.ok(empty);

    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 2 },
      { id: "s2", name: "Personal", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Deep", favorite: true, favoriteOrder: 3 }]
    };
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1", subsection: "sub1" }),
      createScheduledTask({ id: "t2", section: "s2" })
    ];

    favoritesModule.renderFavoriteShortcuts();
    assert.strictEqual(sidebar.children.length, 2);
    const group = findByTestAttr(sidebar, "sidebar-fav-group");
    const row = findByTestAttr(group, "sidebar-fav-row");
    assert.ok(row);
    assert.ok(findByTestAttr(row, "sidebar-fav-button"));
  });

  it("renders compact streak pins independently of favorite shortcuts", () => {
    const tracked = { repeat: { type: "custom", unit: "day" }, streakEnabled: true };
    const streakTask = { ...tracked, id: "streak", title: "Read", streakPinned: true, favorite: true, section: "s1", subsection: "sub1" };
    state.tasksCache = [
      streakTask,
      { ...tracked, id: "favorite-only", favorite: true },
      { ...streakTask, id: "one-off", repeat: { type: "none" } },
      { ...streakTask, id: "completed", completed: true },
      { ...streakTask, id: "deleted", deleted: true },
      { ...streakTask, id: "disabled", streakEnabled: false }
    ];

    favoritesModule.renderFavoriteShortcuts();
    const sidebar = elementMap.get("sidebar-favorites");
    const pinned = findByTestAttr(sidebar, "sidebar-pinned-streaks");
    assert.strictEqual(sidebar.children[0], pinned);
    assert.strictEqual(pinned.children.length, 1);
    assert.strictEqual(pinned.children[0].children.length, 1);
    const button = findByTestAttr(pinned, "sidebar-pinned-streak-button");
    assert.deepStrictEqual(button.dataset, {
      testSkedpal: "sidebar-pinned-streak-button",
      favButton: "true",
      sidebarStreakTask: "streak",
      favKey: "task:streak",
      favJump: "true",
      favType: "task",
      sectionId: "s1",
      taskId: "streak",
      subsectionId: "sub1",
      skedpalTooltip: button.getAttribute("data-skedpal-tooltip")
    });
    assert.deepStrictEqual(button.children.map((child) => child.dataset.testSkedpal), [
      "sidebar-pinned-streak-title", "sidebar-pinned-streak-badge"
    ]);
    assert.strictEqual(findByTestAttr(pinned, "sidebar-pinned-streak-count").textContent, "0");
    favoritesModule.syncFavoriteShortcutActiveState({ type: "task", taskId: "streak" });
    assert.strictEqual(button.getAttribute("aria-current"), "page");
    const favoriteGroups = sidebar.children.slice(1);
    assert.ok(favoriteGroups.some((group) => findByDataset(group, "favKey", "task:favorite-only")));
    assert.ok(favoriteGroups.every((group) => !findByDataset(group, "favKey", "task:streak")));

    state.tasksCache[0] = { ...streakTask, streakPinned: false };
    favoritesModule.renderFavoriteShortcuts();
    assert.strictEqual(findByTestAttr(sidebar, "sidebar-pinned-streaks"), null);
    assert.ok(findByDataset(sidebar, "favKey", "task:streak"));
  });

  it("keeps a completed repeat pinned and advances the count and next repeat", () => {
    const task = {
      id: "streak",
      streakEnabled: true,
      streakPinned: true,
      repeat: { type: "custom", unit: "day", interval: 1 },
      repeatAnchor: new Date(2026, 11, 8).toISOString(),
      completedOccurrences: ["2026-12-08", "2026-12-09"]
    };
    const now = new Date(2026, 11, 10, 12);
    const before = buildPinnedStreaks([task], now);
    assert.strictEqual(findByTestAttr(before, "sidebar-pinned-streak-count").textContent, "2");
    assert.strictEqual(findByTestAttr(before, "sidebar-pinned-streak-button").dataset.skedpalTooltip, "Due today · Next flame at 3");

    const completed = { ...task, completedOccurrences: [...task.completedOccurrences, "2026-12-10"] };
    const after = buildPinnedStreaks([completed], now);
    assert.strictEqual(findByTestAttr(after, "sidebar-pinned-streak-count").textContent, "3");
    assert.strictEqual(findByTestAttr(after, "sidebar-pinned-streak-button").dataset.skedpalTooltip, "Next repeat tomorrow · Next flame at 10");
  });

  it("changes pinned flame levels at each milestone and resets them with the streak", () => {
    const now = new Date(2026, 11, 10, 12);
    const history = Array.from({ length: 1001 }, (_, offset) => new Date(2026, 11, 10 - offset, 12).toISOString());
    const task = {
      id: "streak",
      streakEnabled: true,
      streakPinned: true,
      repeat: { type: "custom", unit: "day", interval: 1, dayMode: "completion" },
      completedOccurrences: history
    };
    const cases = [
      [0, 0], [2, 0], [3, 3], [9, 3], [10, 10], [29, 10], [30, 30], [99, 30],
      [100, 100], [199, 100], [200, 200], [399, 200], [400, 400], [599, 400],
      [600, 600], [799, 600], [800, 800], [999, 800], [1000, 1000], [1001, 1000]
    ];
    cases.forEach(([count, milestone]) => {
      const pinned = buildPinnedStreaks([{ ...task, completedOccurrences: history.slice(0, count) }], now);
      const flame = findByTestAttr(pinned, "sidebar-pinned-streak-icon");
      assert.strictEqual(flame.dataset.streakMilestone, String(milestone));
      assert.match(flame.innerHTML, /width="20" height="20" fill="currentColor"/);
      assert.match(flame.innerHTML, /class="streak-badge-flame-core"/);
      assert.strictEqual(findByTestAttr(pinned, "sidebar-pinned-streak-count").textContent, String(count));
    });
    const beforeHighest = buildPinnedStreaks([{ ...task, completedOccurrences: history.slice(0, 999) }], now);
    assert.match(findByTestAttr(beforeHighest, "sidebar-pinned-streak-button").dataset.skedpalTooltip, /Next flame at 1000$/);
    const active = buildPinnedStreaks([task], now);
    assert.match(findByTestAttr(active, "sidebar-pinned-streak-button").dataset.skedpalTooltip, /Highest flame level$/);
    const missedRepeat = buildPinnedStreaks([task], new Date(2026, 11, 12, 12));
    assert.strictEqual(findByTestAttr(missedRepeat, "sidebar-pinned-streak-icon").dataset.streakMilestone, "0");
  });

  it("renders favorite tasks in the sidebar", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: false }
    ];
    state.settingsCache.subsections = { s1: [] };
    state.tasksCache = [
      createScheduledTask({
        id: "task-favorite",
        title: "Favorite task",
        section: "s1",
        favorite: true,
        favoriteOrder: 1
      })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const row = findByDataset(sidebar, "favKey", "task:task-favorite");
    const button = findByTestAttr(row, "sidebar-fav-button");
    assert.ok(row);
    assert.strictEqual(button.dataset.favType, "task");
    assert.strictEqual(button.dataset.taskId, "task-favorite");
    assert.strictEqual(button.dataset.sectionId, "s1");
  });

  it("nests favorite tasks under their favorite subsection", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Personal", favorite: false }
    ];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Fixing/Cleaning", favorite: true, favoriteOrder: 1 }]
    };
    state.tasksCache = [
      createScheduledTask({
        id: "task-favorite",
        title: "Move the massage to storage",
        section: "s1",
        subsection: "sub1",
        favorite: true,
        favoriteOrder: 2
      })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const taskRow = findByDataset(sidebar, "favKey", "task:task-favorite");
    assert.ok(taskRow);
    assert.strictEqual(taskRow.parentNode.dataset.favSubList, "sub1");
  });

  it("keeps favorites visible when tasks are only scheduled in the future", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = { s1: [] };
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1" }, tomorrow)
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    assert.ok(findByDataset(sidebar, "favKey", "section:s1"));
  });

  it("hides favorites when all tasks start in the future", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Long Term Tasks", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = { s1: [] };
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    state.tasksCache = [
      {
        id: "t1",
        section: "s1",
        completed: false,
        scheduleStatus: "unscheduled",
        startFrom: tomorrow.toISOString()
      }
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const empty = findByTestAttr(sidebar, "sidebar-fav-empty");
    assert.ok(empty);
    assert.strictEqual(empty.textContent, "No favorites available right now");
    assert.strictEqual(findByDataset(sidebar, "favKey", "section:s1"), null);
  });

  it("keeps a favorite section visible when another subsection has a non-future task", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Future", favorite: true, favoriteOrder: 1 },
        { id: "sub2", name: "Current", favorite: true, favoriteOrder: 2 }
      ]
    };
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1", subsection: "sub1" }, tomorrow),
      createScheduledTask({ id: "t2", section: "s1", subsection: "sub2" })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    assert.ok(findByDataset(sidebar, "favKey", "section:s1"));
    assert.ok(findByDataset(sidebar, "favKey", "subsection:s1:sub2"));
    assert.ok(findByDataset(sidebar, "favKey", "subsection:s1:sub1"));
  });

  it("keeps favorites visible when only a child task is non-future", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Story/Bug fixes", favorite: true, favoriteOrder: 1 }]
    };
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    state.tasksCache = [
      {
        id: "parent",
        section: "s1",
        subsection: "sub1",
        completed: false,
        scheduleStatus: "unscheduled",
        startFrom: tomorrow.toISOString()
      },
      createScheduledTask({
        id: "child",
        section: "s1",
        subsection: "sub1",
        subtaskParentId: "parent"
      })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    assert.ok(findByDataset(sidebar, "favKey", "section:s1"));
    assert.ok(findByDataset(sidebar, "favKey", "subsection:s1:sub1"));
  });

  it("keeps favorites visible for unscheduled tasks", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = { s1: [] };
    state.tasksCache = [
      { id: "t1", section: "s1", completed: false, scheduleStatus: "unscheduled" }
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    assert.ok(findByDataset(sidebar, "favKey", "section:s1"));
  });

  it("keeps favorites visible when schedule metadata is malformed", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = { s1: [] };
    state.tasksCache = [
      {
        id: "t1",
        section: "s1",
        completed: false,
        scheduleStatus: "scheduled",
        scheduledInstances: [{}, { start: "bad-date" }],
        scheduledStart: ""
      }
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    assert.ok(findByDataset(sidebar, "favKey", "section:s1"));
  });

  it("keeps favorites visible when a scheduled instance is today", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = { s1: [] };
    state.tasksCache = [
      {
        id: "t1",
        section: "s1",
        completed: false,
        scheduleStatus: "scheduled",
        scheduledInstances: [{ start: new Date().toISOString() }],
        scheduledStart: null
      }
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    assert.ok(findByDataset(sidebar, "favKey", "section:s1"));
  });

  it("renders favorite subsections when they are not future-gated by startFrom", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Deep", favorite: true, favoriteOrder: 1 },
        { id: "sub2", name: "Empty", favorite: true, favoriteOrder: 2 }
      ]
    };
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1", subsection: "sub1" }),
      {
        id: "t2",
        section: "s1",
        subsection: "sub2",
        completed: false,
        scheduleStatus: "unscheduled",
        startFrom: tomorrow.toISOString()
      }
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    assert.ok(findByDataset(sidebar, "favKey", "subsection:s1:sub1"));
    assert.strictEqual(findByDataset(sidebar, "favKey", "subsection:s1:sub2"), null);
  });

  it("counts only parent tasks in favorite badges", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = { s1: [] };
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1" }),
      createScheduledTask({ id: "t2", section: "s1", subtaskParentId: "t1" })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const row = findByTestAttr(sidebar, "sidebar-fav-row");
    const button = findByTestAttr(row, "sidebar-fav-button");
    assert.ok(button.innerHTML.includes(">1<"));
  });

  it("renders collapsible favorite subsections", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Parent", favorite: true, favoriteOrder: 1, parentId: "" },
        { id: "sub2", name: "Child", favorite: true, favoriteOrder: 2, parentId: "sub1" }
      ]
    };
    state.settingsCache.favoriteSubsectionExpanded = { sub1: false };
    state.tasksCache = [createScheduledTask({ id: "t1", section: "s1", subsection: "sub2" })];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const subList = findByTestAttr(sidebar, "sidebar-fav-sub-list");
    const row = findByDataset(sidebar, "favKey", "subsection:s1:sub1");
    const button = findByTestAttr(row, "sidebar-fav-button");
    const childRow = findByDataset(sidebar, "favKey", "subsection:s1:sub2");
    const childButton = findByTestAttr(childRow, "sidebar-fav-button");

    assert.ok(subList);
    assert.strictEqual(subList.classList.contains("hidden"), true);
    assert.strictEqual(button.classList.contains("is-collapsed"), true);
    assert.ok(!childButton.innerHTML.includes("margin-left"));
  });

  it("adds zoom metadata to favorite group headers", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = { s1: [] };
    state.tasksCache = [createScheduledTask({ id: "t1", section: "s1" })];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const header = findByTestAttr(sidebar, "sidebar-fav-group-toggle");
    assert.ok(header);
    assert.strictEqual(header.dataset.favJump, "true");
    assert.strictEqual(header.dataset.favType, "section");
    assert.strictEqual(header.dataset.sectionId, "s1");
  });

  it("auto-expands the most used favorites group", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 },
      { id: "s2", name: "Personal", favorite: true, favoriteOrder: 2 }
    ];
    state.settingsCache.subsections = {
      s1: [],
      s2: []
    };
    state.settingsCache.favoriteGroupExpanded = {};
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s2" }),
      createScheduledTask({ id: "t2", section: "s2" }),
      createScheduledTask({ id: "t3", section: "s1" })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const groupS2 = findByDataset(sidebar, "favGroup", "s2");
    const groupS1 = findByDataset(sidebar, "favGroup", "s1");
    const listS2 = findByDataset(groupS2, "favGroupList", "s2");
    const listS1 = findByDataset(groupS1, "favGroupList", "s1");

    assert.strictEqual(listS2.classList.contains("hidden"), false);
    assert.strictEqual(listS1.classList.contains("hidden"), true);
  });

  it("returns early for invalid section actions", async () => {
    const sectionInput = elementMap.get("section-new-name");
    sectionInput.value = "";
    await sectionsModule.handleAddSection();
    assert.strictEqual(state.settingsCache.sections.length, 0);

    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    sectionInput.value = "Work";
    await sectionsModule.handleAddSection();
    assert.strictEqual(sectionInput.value, "Work");
    assert.strictEqual(sectionInput.reportValidityCalled, true);

    global.confirm = () => false;
    await sectionsModule.handleRemoveSection("s1");
    assert.strictEqual(state.settingsCache.sections.length, 1);
  });

  it("blocks invalid subsection submissions", async () => {
    let alertMessage = "";
    global.alert = (msg) => {
      alertMessage = msg;
    };
    const startInput = elementMap.get("subsection-task-start-from");
    const deadlineInput = elementMap.get("subsection-task-deadline");
    startInput.value = "2026-01-10";
    deadlineInput.value = "2026-01-01";

    await sectionsModule.handleAddSubsection("s1", "Sub");
    assert.strictEqual(alertMessage, "Start from cannot be after deadline.");

    alertMessage = "";
    elementMap.get("subsection-section-id").value = "s1";
    elementMap.get("subsection-name").value = "Sub";
    await sectionsModule.handleSubsectionFormSubmit();
    assert.strictEqual(alertMessage, "Start from cannot be after deadline.");
  });

  it("returns early for rename and remove guards", async () => {
    await sectionsModule.handleRemoveSection("section-work-default");
    assert.strictEqual(state.settingsCache.sections.length, 0);

    await sectionsModule.handleRemoveSection("missing");
    assert.strictEqual(state.settingsCache.sections.length, 0);

    await sectionsModule.handleRenameSection("missing");
    await sectionsModule.handleRenameSubsection("", "");

    state.settingsCache.sections = [
      { id: "s1", name: "Work" },
      { id: "s2", name: "Personal" }
    ];
    global.prompt = () => null;
    await sectionsModule.handleRenameSection("s1");

    global.prompt = () => "Work";
    await sectionsModule.handleRenameSection("s1");

    global.prompt = () => "Personal";
    await sectionsModule.handleRenameSection("s1");
  });

  it("returns early when renaming subsections with invalid input", async () => {
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Deep" },
        { id: "sub2", name: "Focus" }
      ]
    };

    await sectionsModule.handleRenameSubsection("s1", "missing");

    global.prompt = () => null;
    await sectionsModule.handleRenameSubsection("s1", "sub1");

    global.prompt = () => "Deep";
    await sectionsModule.handleRenameSubsection("s1", "sub1");

    global.prompt = () => "Focus";
    await sectionsModule.handleRenameSubsection("s1", "sub1");
  });

  it("opens and closes subsection modal state", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub1",
          name: "Deep",
          schedulingDisabled: true,
          showWhenEmptyInFavorites: true,
          template: { title: "T1" }
        }
      ]
    };
    const previousRaf = global.requestAnimationFrame;
    global.requestAnimationFrame = (cb) => cb();
    sectionsModule.openSubsectionModal("s1", "", "sub1");
    assert.strictEqual(domRefs.subsectionFormWrap.classList.contains("hidden"), false);
    assert.strictEqual(sectionsModule.getEditingSubsectionId(), "sub1");
    assert.strictEqual(sectionsModule.getEditingSectionId(), "s1");
    assert.strictEqual(elementMap.get("subsection-modal-title").textContent, "Edit subsection");
    assert.strictEqual(domRefs.subsectionNameInput._focused, true);
    assert.strictEqual(domRefs.subsectionNameInput._selected, true);
    assert.strictEqual(domRefs.subsectionTaskSchedulingDisabledInput.checked, true);
    assert.strictEqual(domRefs.subsectionShowEmptyFavoriteInput.checked, true);

    repeatStore.subsectionRepeatSelection = { type: "custom" };
    sectionsModule.closeSubsectionModal();
    assert.strictEqual(domRefs.subsectionFormWrap.classList.contains("hidden"), true);
    assert.strictEqual(repeatStore.subsectionRepeatSelection.type, "none");
    global.requestAnimationFrame = previousRaf;
  });

  it("selects the default TimeMap when adding a subsection from a section", () => {
    state.settingsCache = {
      ...state.settingsCache,
      defaultTimeMapId: "tm-work",
      sections: [{ id: "s1", name: "Work" }],
      subsections: { s1: [] }
    };
    state.tasksTimeMapsCache = [{ id: "tm-work", name: "Work" }];

    sectionsModule.openSubsectionModal("s1");

    const checkbox = findByTestAttr(domRefs.subsectionTimeMapOptions, "timemap-option-checkbox");
    assert.strictEqual(checkbox?.value, "tm-work");
    assert.strictEqual(checkbox?.checked, true);
  });

  it("blocks subsection modal save when no regular TimeMap is selected", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      defaultTimeMapId: "tm-work",
      sections: [{ id: "s1", name: "Work" }],
      subsections: { s1: [] }
    };
    state.tasksTimeMapsCache = [{ id: "tm-work", name: "Work" }];

    sectionsModule.openSubsectionModal("s1");
    elementMap.get("subsection-name").value = "Planning";
    const checkbox = findByTestAttr(domRefs.subsectionTimeMapOptions, "timemap-option-checkbox");
    checkbox.checked = false;

    await sectionsModule.handleSubsectionFormSubmit();

    assert.strictEqual(checkbox.validationMessage, "Select at least one TimeMap.");
    assert.strictEqual(checkbox.reportValidityCalled, true);
    assert.strictEqual(state.settingsCache.subsections.s1.length, 0);
    assert.strictEqual(domRefs.subsectionFormWrap.classList.contains("hidden"), false);
  });

  it("blocks subsection modal save when guest emails are invalid", async () => {
    let alertMessage = "";
    global.alert = (message) => {
      alertMessage = message;
    };
    state.settingsCache = {
      ...state.settingsCache,
      defaultTimeMapId: "tm-work",
      sections: [{ id: "s1", name: "Work" }],
      subsections: { s1: [] }
    };
    state.tasksTimeMapsCache = [{ id: "tm-work", name: "Work" }];

    sectionsModule.openSubsectionModal("s1");
    elementMap.get("subsection-name").value = "Planning";
    domRefs.subsectionTaskGuestsInput.value = "not-an-email";

    await sectionsModule.handleSubsectionFormSubmit();

    assert.strictEqual(alertMessage, "Enter a valid guest email.");
    assert.strictEqual(domRefs.subsectionTaskGuestsEntry._focused, true);
    assert.strictEqual(state.settingsCache.subsections.s1.length, 0);
    assert.strictEqual(domRefs.subsectionFormWrap.classList.contains("hidden"), false);
  });

  it("requires a regular TimeMap selection for subsection templates", () => {
    assert.strictEqual(hasRequiredTimeMapSelection(["tm-work"]), true);
    assert.strictEqual(hasRequiredTimeMapSelection(["external-calendar:cal-1"]), false);
    assert.strictEqual(hasRequiredTimeMapSelection([]), false);
    assert.strictEqual(hasRequiredTimeMapSelection(null), false);
  });

  it("formats template date fields without dropping selected times", () => {
    assert.strictEqual(formatTemplateDate(""), "");
    assert.strictEqual(formatTemplateDate("2026-01-10"), "2026-01-10");
    assert.strictEqual(formatTemplateDate("2026-01-10T00:00:00.000Z"), "2026-01-10");
    assert.strictEqual(formatTemplateDate("2026-01-10T15:30:00.000Z"), "2026-01-10 7:30 AM");
    assert.strictEqual(formatTemplateDate("not-a-date"), "not-a-date");
  });

  it("inherits parent subsection template when adding a child", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.zones = [{ id: "zone-focus", name: "Focus" }];
    state.taskTemplatesCache = [{ id: "tpl-1", title: "Bugfix Template" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "parent",
          name: "Parent",
          template: {
            title: "Template task",
            link: "https://example.com",
            taskTemplateId: "tpl-1",
            durationMin: 45,
            minBlockMin: 60,
            priority: 1,
            deadline: "2026-01-05T00:00:00.000Z",
            startFrom: "2026-01-01T00:00:00.000Z",
            reminderDays: [3],
            guestEmails: ["Parent@example.com"],
            scheduleGroupId: "group-parent",
            scheduleGroupName: "Parents errands",
            scheduleGroupMode: "same-day",
            repeat: { type: "none" },
            timeMapIds: ["tm-1"],
            zoneId: "zone-focus",
            subtaskScheduleMode: "sequential"
          }
        }
      ]
    };
    state.tasksTimeMapsCache = [{ id: "tm-1", name: "Focus" }];

    sectionsModule.openSubsectionModal("s1", "parent");

    assert.strictEqual(elementMap.get("subsection-modal-title").textContent, "Add subsection");
    assert.strictEqual(domRefs.subsectionTaskTitleInput.value, "Template task");
    assert.strictEqual(domRefs.subsectionTaskLinkInput.value, "https://example.com");
    assert.strictEqual(domRefs.subsectionTaskTemplateSelect.value, "tpl-1");
    assert.strictEqual(domRefs.subsectionTaskZoneSelect.value, "zone-focus");
    assert.strictEqual(domRefs.subsectionTaskDurationInput.value, "45m");
    assert.strictEqual(domRefs.subsectionTaskMinBlockInput.value, "1h");
    assert.strictEqual(domRefs.subsectionTaskDurationSyncBtn.getAttribute("aria-pressed"), "false");
    assert.strictEqual(domRefs.subsectionTaskDurationSyncBtn.dataset.syncState, "disconnected");
    assert.strictEqual(domRefs.subsectionTaskPriorityInput.value, "1");
    assert.strictEqual(domRefs.subsectionTaskDeadlineInput.value, "2026-01-05");
    assert.strictEqual(domRefs.subsectionTaskStartFromInput.value, "2026-01-01");
    assert.strictEqual(domRefs.subsectionTaskReminderDaysInput.value, "3 days");
    assert.strictEqual(domRefs.subsectionTaskGuestsInput.value, "parent@example.com");
    assert.strictEqual(domRefs.subsectionTaskScheduleGroupIdInput.value, "group-parent");
    assert.strictEqual(domRefs.subsectionTaskScheduleGroupNameInput.value, "Parents errands");
    assert.strictEqual(domRefs.subsectionTaskSubtaskScheduleSelect.value, "sequential");
    assert.strictEqual(domRefs.subsectionShowEmptyFavoriteInput.checked, true);
  });

  it("skips focusing when modal closes before animation frame completes", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = { s1: [{ id: "sub1", name: "Deep" }] };
    const previousRaf = global.requestAnimationFrame;
    const rafQueue = [];
    global.requestAnimationFrame = (cb) => {
      rafQueue.push(cb);
    };

    sectionsModule.openSubsectionModal("s1", "", "sub1");
    assert.strictEqual(domRefs.subsectionNameInput._focused, false);
    assert.strictEqual(rafQueue.length, 1);

    rafQueue.shift()();
    sectionsModule.closeSubsectionModal();
    assert.strictEqual(rafQueue.length, 1);
    rafQueue.shift()();
    assert.strictEqual(domRefs.subsectionNameInput._focused, false);

    global.requestAnimationFrame = previousRaf;
  });

  it("keeps renamed default section names", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [
        { id: "section-work-default", name: "My Work" },
        { id: "section-personal-default", name: "My Personal" }
      ],
      subsections: {
        "section-work-default": [],
        "section-personal-default": []
      }
    };

    const sections = await sectionsModule.ensureDefaultSectionsPresent();
    const nameById = new Map(sections.map((s) => [s.id, s.name]));
    assert.strictEqual(nameById.get("section-work-default"), "My Work");
    assert.strictEqual(nameById.get("section-personal-default"), "My Personal");
  });

  it("repairs a remaining default section without recreating the deleted one", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: [{ id: "section-work-default", name: "" }],
      subsections: {}
    };

    const sections = await sectionsModule.ensureDefaultSectionsPresent();
    const byId = new Map(sections.map((s) => [s.id, s]));
    assert.strictEqual(byId.get("section-work-default").name, "Work");
    assert.strictEqual(byId.size, 1);
    assert.ok(Array.isArray(state.settingsCache.subsections["section-work-default"]));
    assert.strictEqual(state.settingsCache.subsections["section-personal-default"], undefined);
  });

  it("selects the default section option when no match exists", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work" },
      { id: "s2", name: "Personal" }
    ];

    sectionsModule.renderTaskSectionOptions("missing");
    const sectionSelect = elementMap.get("task-section");
    assert.strictEqual(sectionSelect.value, "s1");
    assert.strictEqual(sectionSelect.children[0].selected, true);
  });

  it("selects task section by name when a matching id is not provided", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work" },
      { id: "s2", name: "Personal" }
    ];

    sectionsModule.renderTaskSectionOptions("Personal");

    const sectionSelect = elementMap.get("task-section");
    assert.strictEqual(sectionSelect.value, "s2");
  });

  it("renders no subsections when no section is selected", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = { s1: [{ id: "sub1", name: "Deep" }] };
    elementMap.get("task-section").value = "";

    sectionsModule.renderTaskSubsectionOptions();

    const subsectionSelect = elementMap.get("task-subsection");
    assert.strictEqual(subsectionSelect.children.length, 0);
    assert.strictEqual(subsectionSelect.value, "");
  });

  it("selects task subsections by name when available", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = { s1: [{ id: "sub1", name: "Deep" }] };
    elementMap.get("task-section").value = "s1";

    sectionsModule.renderTaskSubsectionOptions("Deep");

    const subsectionSelect = elementMap.get("task-subsection");
    assert.strictEqual(subsectionSelect.value, "sub1");
  });

  it("returns early when subsection modal refs are missing", () => {
    const originalWrap = domRefs.subsectionFormWrap;
    const originalNameInput = domRefs.subsectionNameInput;
    domRefs.subsectionFormWrap = null;
    domRefs.subsectionNameInput = null;

    assert.doesNotThrow(() => sectionsModule.openSubsectionModal("s1"));

    domRefs.subsectionFormWrap = originalWrap;
    domRefs.subsectionNameInput = originalNameInput;
  });

  it("rejects blank subsection renames", async () => {
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Deep" }]
    };
    global.prompt = () => "   ";

    await sectionsModule.handleRenameSubsection("s1", "sub1");

    const list = state.settingsCache.subsections.s1;
    assert.strictEqual(list[0].name, "Deep");
  });

  it("adds a new section and refreshes tasks", async () => {
    let loadCalls = 0;
    globalThis.__skedpalTestLoadTasks = async () => {
      loadCalls += 1;
    };
    const sectionInput = elementMap.get("section-new-name");
    const modal = elementMap.get("section-modal");
    let prevented = false;
    sectionInput.value = "Focus";

    const submitEvent = { preventDefault() { prevented = true; } };
    await Promise.all([
      sectionsModule.handleAddSection(submitEvent),
      sectionsModule.handleAddSection(submitEvent)
    ]);

    assert.strictEqual(prevented, true);
    assert.strictEqual(state.settingsCache.sections.length, 1);
    assert.strictEqual(sectionInput.value, "Focus");
    assert.strictEqual(modal.classList.contains("hidden"), true);
    assert.strictEqual(domRefs.sectionAddBtn.disabled, false);
    assert.strictEqual(loadCalls, 1);
  });

  it("deletes a default section, keeps tasks, and remembers the surviving section after reload", async () => {
    const remaining = { id: "section-personal-default", name: "Personal" };
    state.settingsCache.sections = [{ id: "section-work-default", name: "Work" }, remaining];
    state.settingsCache.subsections = { "section-work-default": [{ id: "sub1", name: "Projects" }], [remaining.id]: [] };
    await saveSettings(state.settingsCache);
    await saveTask({ id: "task-1", section: "section-work-default", subsection: "sub1" });

    global.confirm = () => false;
    await sectionsModule.handleRemoveSection("section-work-default");
    assert.strictEqual((await getSettings()).sections.length, 2);

    global.confirm = () => true;
    await sectionsModule.handleRemoveSection("section-work-default");

    state.settingsCache = await getSettings();
    assert.deepStrictEqual(await sectionsModule.ensureDefaultSectionsPresent(), [remaining]);
    assert.strictEqual(state.settingsCache.subsections["section-work-default"], undefined);
    const tasks = await getAllTasks();
    const updated = tasks.find((task) => task.id === "task-1");
    assert.strictEqual(updated.section, remaining.id);
    assert.strictEqual(updated.subsection, "");
  });

  it("renames sections and subsections with valid input", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Deep", parentId: "" }]
    };
    global.prompt = () => "Projects";

    await sectionsModule.handleRenameSection("s1");

    assert.strictEqual(state.settingsCache.sections[0].name, "Projects");

    global.prompt = () => "Focus";
    await sectionsModule.handleRenameSubsection("s1", "sub1");

    assert.strictEqual(state.settingsCache.subsections.s1[0].name, "Focus");
  });

  it("saves edits when submitting an existing subsection form", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.zones = [{ id: "zone-admin", name: "Admin" }];
    state.taskTemplatesCache = [{ id: "tpl-1", title: "Default Template" }];
    state.tasksTimeMapsCache = [{ id: "tm-work", name: "Work", rules: [] }];
    state.settingsCache.subsections = {
      s1: [{
        id: "sub1",
        name: "Deep",
        parentId: "",
        template: {
          calendarPattern: "church",
          timeMapIds: ["tm-work"],
          timeMapOverrides: {
            "tm-work": { rules: [{ day: 1, startTime: "09:00", endTime: "11:00" }] }
          }
        }
      }]
    };
    sectionsModule.openSubsectionModal("s1", "", "sub1");
    const calendarPatternSelect = elementMap.get("subsection-task-calendar-pattern");
    assert.strictEqual(calendarPatternSelect.value, "church");
    assert.strictEqual(calendarPatternSelect.options.find(({ value }) => value === "church").textContent, "Church");
    calendarPatternSelect.value = "warning";
    assert.strictEqual(
      elementMap.get("subsection-timemap-overrides").value,
      "{\"tm-work\":{\"rules\":[{\"day\":1,\"startTime\":\"09:00\",\"endTime\":\"11:00\"}]}}"
    );

    domRefs.subsectionNameInput.value = "Deep Work";
    domRefs.subsectionTaskTemplateSelect.value = "tpl-1";
    domRefs.subsectionTaskZoneSelect.value = "zone-admin";
    domRefs.subsectionTaskDeadlineModeInput.checked = true;
    sectionsModule.handleSubsectionDeadlineModeChange();
    domRefs.subsectionTaskDeadlineDaysInput.value = "14";
    domRefs.subsectionTaskReminderDaysInput.value = "4";
    domRefs.subsectionTaskGuestsInput.value = "Guest@example.com, guest@example.com; Owner@example.com";
    domRefs.subsectionTaskScheduleGroupIdInput.value = "group-1";
    domRefs.subsectionTaskScheduleGroupNameInput.value = "Parents errands";
    domRefs.subsectionTaskSchedulingDisabledInput.checked = true;
    domRefs.subsectionShowEmptyFavoriteInput.checked = true;
    elementMap.get("subsection-timemap-overrides").value =
      "{\"tm-work\":{\"rules\":[{\"day\":2,\"startTime\":\"10:00\",\"endTime\":\"12:00\"}]}}";

    await sectionsModule.handleSubsectionFormSubmit();

    assert.strictEqual(state.settingsCache.subsections.s1[0].name, "Deep Work");
    assert.strictEqual(state.settingsCache.subsections.s1[0].schedulingDisabled, true);
    assert.strictEqual(state.settingsCache.subsections.s1[0].showWhenEmptyInFavorites, true);
    assert.strictEqual(state.settingsCache.subsections.s1[0].template.taskTemplateId, "tpl-1");
    assert.strictEqual(state.settingsCache.subsections.s1[0].template.zoneId, "zone-admin");
    assert.strictEqual(state.settingsCache.subsections.s1[0].template.calendarPattern, "warning");
    assert.strictEqual(state.settingsCache.subsections.s1[0].template.deadlineMode, "days");
    assert.strictEqual(state.settingsCache.subsections.s1[0].template.deadlineDays, 14);
    assert.strictEqual(state.settingsCache.subsections.s1[0].template.deadline, "");
    assert.deepStrictEqual(state.settingsCache.subsections.s1[0].template.reminderDays, [4]);
    assert.deepStrictEqual(state.settingsCache.subsections.s1[0].template.guestEmails, ["guest@example.com", "owner@example.com"]);
    assert.strictEqual(state.settingsCache.subsections.s1[0].template.scheduleGroupId, "group-1");
    assert.strictEqual(state.settingsCache.subsections.s1[0].template.scheduleGroupName, "Parents errands");
    assert.strictEqual(state.settingsCache.subsections.s1[0].template.scheduleGroupMode, "same-day");
    assert.deepStrictEqual(state.settingsCache.subsections.s1[0].template.timeMapOverrides, {
      "tm-work": { rules: [{ day: 2, startTime: "10:00", endTime: "12:00" }] }
    });
  });

  it("opens legacy reference links one per line and saves added patterns in the same format", async () => {
    const links = [
      "https://reviews.example.com/*/merge_requests/*",
      "https://example.com/team",
      "https://example.com/issues",
      "https://example.com/docs",
      "https://example.com/alerts"
    ];
    const extraLink = "https://example.com/releases/*";
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.tasksTimeMapsCache = [{ id: "tm-work", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [{
        id: "sub1",
        name: "Review",
        template: { timeMapIds: ["tm-work"], link: links.join(", ") }
      }]
    };

    sectionsModule.openSubsectionModal("s1", "", "sub1");
    assert.strictEqual(domRefs.subsectionTaskLinkInput.value, links.join("\n"));
    domRefs.subsectionTaskLinkInput.value += `\n\n  ${extraLink}  `;
    await sectionsModule.handleSubsectionFormSubmit();

    assert.strictEqual(sectionsModule.getSubsectionTemplate("s1", "sub1").link, [...links, extraLink].join(", "));
    assert.deepStrictEqual(
      sectionsModule.findSubsectionMatchByReferenceLink("https://example.com/releases/v1"),
      { sectionId: "s1", subsectionId: "sub1" }
    );
  });

  it("creates a stable task batch id when saving a new subsection batch name", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.tasksTimeMapsCache = [{ id: "tm-work", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Deep", parentId: "", template: { timeMapIds: ["tm-work"] } }]
    };
    sectionsModule.openSubsectionModal("s1", "", "sub1");

    domRefs.subsectionTaskScheduleGroupIdInput.value = "";
    domRefs.subsectionTaskScheduleGroupNameInput.value = "New batch";

    await sectionsModule.handleSubsectionFormSubmit();

    const template = state.settingsCache.subsections.s1[0].template;
    assert.ok(template.scheduleGroupId.startsWith("schedule-group-"));
    assert.strictEqual(template.scheduleGroupName, "New batch");
    assert.strictEqual(template.scheduleGroupMode, "same-day");
  });

  it("formats subsection duration and min block values in the modal", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub1",
          name: "Deep",
          parentId: "",
          template: {
            durationMin: 90,
            minBlockMin: 45
          }
        }
      ]
    };

    sectionsModule.openSubsectionModal("s1", "", "sub1");

    assert.strictEqual(elementMap.get("subsection-task-duration").value, "1h 30m");
    assert.strictEqual(elementMap.get("subsection-task-min-block").value, "45m");
    assert.ok(elementMap.get("subsection-task-duration")._handlers.blur);
    assert.ok(elementMap.get("subsection-task-duration")._handlers.change);
    assert.ok(elementMap.get("subsection-task-min-block")._handlers.blur);
    assert.ok(elementMap.get("subsection-task-min-block")._handlers.change);

    sectionsModule.closeSubsectionModal();

    assert.strictEqual(elementMap.get("subsection-task-duration")._handlers.blur, undefined);
    assert.strictEqual(elementMap.get("subsection-task-duration")._handlers.change, undefined);
    assert.strictEqual(elementMap.get("subsection-task-min-block")._handlers.blur, undefined);
    assert.strictEqual(elementMap.get("subsection-task-min-block")._handlers.change, undefined);
  });

  it("adds a new subsection when the form is not editing", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      defaultTimeMapId: "tm-work",
      sections: [{ id: "s1", name: "Work" }],
      subsections: { s1: [] }
    };
    state.tasksTimeMapsCache = [{ id: "tm-work", name: "Work" }];
    sectionsModule.openSubsectionModal("s1");
    domRefs.subsectionNameInput.value = "Inbox";

    await sectionsModule.handleSubsectionFormSubmit();

    assert.strictEqual(state.settingsCache.subsections.s1.length, 1);
    assert.strictEqual(state.settingsCache.subsections.s1[0].name, "Inbox");
    assert.deepStrictEqual(state.settingsCache.subsections.s1[0].template.timeMapIds, ["tm-work"]);
  });

  it("blocks saving a new subsection when the name already exists", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      defaultTimeMapId: "tm-work",
      sections: [{ id: "s1", name: "Work" }],
      subsections: {
        s1: [{ id: "sub1", name: "Inbox", parentId: "" }]
      }
    };
    state.tasksTimeMapsCache = [{ id: "tm-work", name: "Work" }];
    sectionsModule.openSubsectionModal("s1");
    domRefs.subsectionNameInput.value = " inbox ";

    await sectionsModule.handleSubsectionFormSubmit();

    assert.strictEqual(state.settingsCache.subsections.s1.length, 1);
    assert.strictEqual(domRefs.subsectionFormWrap.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.subsectionNameInput.validationMessage, "A subsection with this name already exists.");
    assert.strictEqual(domRefs.subsectionNameInput.reportValidityCalled, true);
    assert.strictEqual(elementMap.get("notification-message").textContent, "A subsection with this name already exists.");

    sectionsModule.closeSubsectionModal();

    assert.strictEqual(domRefs.subsectionNameInput.validationMessage, "");
  });

  it("blocks saving an edited subsection when the name already exists", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      defaultTimeMapId: "tm-work",
      sections: [{ id: "s1", name: "Work" }],
      subsections: {
        s1: [
          { id: "sub1", name: "Inbox", parentId: "", template: { timeMapIds: ["tm-work"] } },
          { id: "sub2", name: "Deep", parentId: "", template: { timeMapIds: ["tm-work"] } }
        ]
      }
    };
    state.tasksTimeMapsCache = [{ id: "tm-work", name: "Work" }];
    sectionsModule.openSubsectionModal("s1", "", "sub2");
    domRefs.subsectionNameInput.value = "Inbox";

    await sectionsModule.handleSubsectionFormSubmit();

    assert.strictEqual(state.settingsCache.subsections.s1[1].name, "Deep");
    assert.strictEqual(domRefs.subsectionFormWrap.classList.contains("hidden"), false);
    assert.strictEqual(domRefs.subsectionNameInput.validationMessage, "A subsection with this name already exists.");
    assert.strictEqual(domRefs.subsectionNameInput.reportValidityCalled, true);
  });

  it("removes a subsection with an undo notification that restores moved tasks and child subsections", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [
        { id: "parent", name: "Parent", parentId: "" },
        { id: "child", name: "Child", parentId: "parent" },
        { id: "grandchild", name: "Grandchild", parentId: "child" }
      ]
    };
    await saveTask({ id: "task-2", section: "s1", subsection: "child" });

    await sectionsModule.handleRemoveSubsection("s1", "child");

    assert.strictEqual(state.settingsCache.subsections.s1.length, 2);
    assert.strictEqual(
      state.settingsCache.subsections.s1.find((subsection) => subsection.id === "grandchild").parentId,
      "parent"
    );
    let tasks = await getAllTasks();
    const updated = tasks.find((task) => task.id === "task-2");
    assert.strictEqual(updated.subsection, "parent");
    assert.strictEqual(elementMap.get("notification-message").textContent, 'Deleted subsection "Child".');
    assert.strictEqual(elementMap.get("notification-undo").classList.contains("hidden"), false);
    assert.strictEqual(typeof state.notificationUndoHandler, "function");

    await state.notificationUndoHandler();

    assert.strictEqual(state.settingsCache.subsections.s1.length, 3);
    assert.strictEqual(state.settingsCache.subsections.s1[1].id, "child");
    assert.strictEqual(
      state.settingsCache.subsections.s1.find((subsection) => subsection.id === "grandchild").parentId,
      "child"
    );
    tasks = await getAllTasks();
    assert.strictEqual(tasks.find((task) => task.id === "task-2").subsection, "child");
  });

  it("toggles section and subsection favorites", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work", favorite: false }];
    state.settingsCache.subsections = { s1: [{ id: "sub1", name: "Deep", favorite: false }] };

    await sectionsModule.handleToggleSectionFavorite("s1");

    assert.strictEqual(state.settingsCache.sections[0].favorite, true);
    assert.strictEqual(state.settingsCache.sections[0].favoriteOrder, 1);

    await sectionsModule.handleToggleSubsectionFavorite("s1", "sub1");

    assert.strictEqual(state.settingsCache.subsections.s1[0].favorite, true);
    assert.strictEqual(state.settingsCache.subsections.s1[0].favoriteOrder, 2);
  });

  it("sets and clears subsection scheduling holds", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work", favorite: false }];
    state.settingsCache.subsections = { s1: [{ id: "sub1", name: "Deep", favorite: false, schedulingPausedUntil: "2026-04-09" }] };

    await sectionsModule.handleSetSubsectionHold("s1", "sub1", "2026-04-10");

    assert.strictEqual(state.settingsCache.subsections.s1[0].schedulingHoldUntil, "2026-04-10");
    assert.strictEqual(state.settingsCache.subsections.s1[0].schedulingPausedUntil, undefined);

    await sectionsModule.handleSetSubsectionHold("s1", "sub1", "");

    assert.strictEqual(state.settingsCache.subsections.s1[0].schedulingHoldUntil, undefined);
  });

  it("sets indefinite subsection scheduling holds", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work", favorite: false }];
    state.settingsCache.subsections = { s1: [{ id: "sub1", name: "Deep", favorite: false }] };

    await sectionsModule.handleSetSubsectionHold("s1", "sub1", SUBSECTION_HOLD_UNTIL_RELEASE);

    assert.strictEqual(
      state.settingsCache.subsections.s1[0].schedulingHoldUntil,
      SUBSECTION_HOLD_UNTIL_RELEASE
    );
  });

  it("clears subsection scheduling holds from the active hold button", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work", favorite: false }];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Deep", favorite: false, schedulingHoldUntil: "2026-04-10" }]
    };

    const handled = await handleSectionSubsectionActions({
      parentSectionId: "s1",
      holdSubsectionId: "sub1",
      holdActive: "true",
      holdUntil: "2026-04-10"
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(state.settingsCache.subsections.s1[0].schedulingHoldUntil, undefined);
  });

  it("releases the parent hold when all child subsections release inherited holds", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work", favorite: false }];
    state.settingsCache.subsections = {
      s1: [
        { id: "parent", name: "Parent", favorite: false, schedulingHoldUntil: "2026-04-10" },
        { id: "child", name: "Child", parentId: "parent", favorite: false }
      ]
    };

    const handled = await handleSectionSubsectionActions({
      parentSectionId: "s1",
      holdSubsectionId: "child",
      holdSourceSubsectionId: "parent",
      holdActive: "true",
      holdInherited: "true",
      holdUntil: "2026-04-10"
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(state.settingsCache.subsections.s1[0].schedulingHoldUntil, undefined);
    assert.strictEqual(state.settingsCache.subsections.s1[1].schedulingHoldInheritanceReleased, undefined);
  });

  it("keeps the parent hold while any child subsection remains inherited", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work", favorite: false }];
    state.settingsCache.subsections = {
      s1: [
        { id: "parent", name: "Parent", favorite: false, schedulingHoldUntil: "2026-04-10" },
        { id: "child-a", name: "Child A", parentId: "parent", favorite: false },
        { id: "child-b", name: "Child B", parentId: "parent", favorite: false }
      ]
    };

    const handled = await handleSectionSubsectionActions({
      parentSectionId: "s1",
      holdSubsectionId: "child-a",
      holdSourceSubsectionId: "parent",
      holdActive: "true",
      holdInherited: "true",
      holdUntil: "2026-04-10"
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(state.settingsCache.subsections.s1[0].schedulingHoldUntil, "2026-04-10");
    assert.strictEqual(state.settingsCache.subsections.s1[1].schedulingHoldInheritanceReleased, true);
    assert.strictEqual(state.settingsCache.subsections.s1[2].schedulingHoldInheritanceReleased, undefined);
  });

  it("does not release a parent when an inherited hold release has no held parent", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work", favorite: false }];
    state.settingsCache.subsections = {
      s1: [
        { id: "parent", name: "Parent", favorite: false },
        { id: "child", name: "Child", parentId: "parent", favorite: false }
      ]
    };

    await sectionsModule.handleReleaseSubsectionInheritedHold("s1", "missing");
    await sectionsModule.handleReleaseSubsectionInheritedHold("s1", "child");

    assert.strictEqual(state.settingsCache.subsections.s1[0].schedulingHoldUntil, undefined);
    assert.strictEqual(state.settingsCache.subsections.s1[1].schedulingHoldInheritanceReleased, true);
  });

  it("clears stale child hold releases when putting a parent subsection on hold again", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work", favorite: false }];
    state.settingsCache.subsections = {
      s1: [
        { id: "parent", name: "Parent", favorite: false },
        {
          id: "child",
          name: "Child",
          parentId: "parent",
          favorite: false,
          schedulingHoldInheritanceReleased: true
        },
        {
          id: "grandchild",
          name: "Grandchild",
          parentId: "child",
          favorite: false,
          schedulingHoldInheritanceReleased: true
        }
      ]
    };

    await sectionsModule.handleSetSubsectionHold("s1", "parent", SUBSECTION_HOLD_UNTIL_RELEASE);

    assert.strictEqual(
      state.settingsCache.subsections.s1[0].schedulingHoldUntil,
      SUBSECTION_HOLD_UNTIL_RELEASE
    );
    assert.strictEqual(state.settingsCache.subsections.s1[1].schedulingHoldInheritanceReleased, undefined);
    assert.strictEqual(state.settingsCache.subsections.s1[2].schedulingHoldInheritanceReleased, undefined);
  });

  it("routes section and subsection favorites from task list actions", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work", favorite: false }];
    state.settingsCache.subsections = { s1: [{ id: "sub1", name: "Deep", favorite: false }] };

    assert.strictEqual(await handleSectionSubsectionActions({ favoriteSectionId: "s1" }), true);
    assert.strictEqual(await handleSectionSubsectionActions({
      parentSectionId: "s1",
      favoriteSubsectionId: "sub1"
    }), true);
    assert.strictEqual(await handleSectionSubsectionActions({}), false);
    assert.strictEqual(state.settingsCache.sections[0].favorite, true);
    assert.strictEqual(state.settingsCache.subsections.s1[0].favorite, true);
  });

  it("cleans up subsection hold picker input when no date picker modal exists", async () => {
    const result = await promptForSubsectionHoldUntil("2026-04-10");

    assert.strictEqual(result, null);
    assert.strictEqual(document.body.children.length, 0);
  });

  it("defaults a new subsection hold to until release", async () => {
    const originalCreateElement = document.createElement;
    let holdInput = null;
    document.createElement = (tag) => {
      const element = originalCreateElement(tag);
      if (tag === "input") {holdInput = element;}
      return element;
    };

    try {
      assert.strictEqual(await promptForSubsectionHoldUntil(), null);
      assert.strictEqual(holdInput?.value, SUBSECTION_HOLD_UNTIL_RELEASE);
    } finally {
      document.createElement = originalCreateElement;
    }
  });

  it("returns null from subsection hold picker without a document body", async () => {
    const originalDocument = global.document;
    delete global.document;

    try {
      assert.strictEqual(await promptForSubsectionHoldUntil("2026-04-10"), null);
    } finally {
      global.document = originalDocument;
    }
  });

  it("ignores invalid subsection scheduling hold requests", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work", favorite: false }];
    state.settingsCache.subsections = { s1: [{ id: "sub1", name: "Deep", favorite: false }] };

    await sectionsModule.handleSetSubsectionHold("", "sub1", "2026-04-10");
    await sectionsModule.handleSetSubsectionHold("s1", "", "2026-04-10");
    await sectionsModule.handleSetSubsectionHold("s1", "missing", "2026-04-10");
    await sectionsModule.handleSetSubsectionHold("s1", "sub1", "bad-date");
    await sectionsModule.handleSetSubsectionHold("s1", "sub1", 20260410);

    assert.strictEqual(state.settingsCache.subsections.s1[0].schedulingHoldUntil, undefined);
  });

  it("updates favorite order and toggles favorites expansion states", async () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 },
      { id: "s2", name: "Personal", favorite: true, favoriteOrder: 2 }
    ];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Deep", favorite: true, favoriteOrder: 3 }]
    };
    state.settingsCache.favoriteGroupExpanded = {};
    state.settingsCache.favoriteSubsectionExpanded = {};
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1", subsection: "sub1" }),
      createScheduledTask({ id: "t2", section: "s2" })
    ];

    await favoritesModule.updateFavoriteOrder(["section:s2", "section:s1", "subsection:s1:sub1"]);

    assert.strictEqual(state.settingsCache.sections[0].favoriteOrder, 2);
    assert.strictEqual(state.settingsCache.sections[1].favoriteOrder, 1);
    assert.strictEqual(state.settingsCache.subsections.s1[0].favoriteOrder, 3);
    assert.ok(elementMap.get("sidebar-favorites").children.length > 0);

    await favoritesModule.toggleFavoriteGroup("s1");
    await favoritesModule.toggleFavoriteSubsection("sub1");

    assert.strictEqual(state.settingsCache.favoriteGroupExpanded.s1, true);
    assert.strictEqual(state.settingsCache.favoriteSubsectionExpanded.sub1, true);
  });

  it("updates favorites disclosure state in place when expanding", async () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Deep", favorite: true, favoriteOrder: 2 },
        { id: "sub2", name: "Nested", parentId: "sub1", favorite: true, favoriteOrder: 3 }
      ]
    };
    state.settingsCache.favoriteGroupExpanded = { s1: false };
    state.settingsCache.favoriteSubsectionExpanded = { sub1: false };
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1", subsection: "sub1" }),
      createScheduledTask({ id: "t2", section: "s1", subsection: "sub2" })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const groupToggle = findByTestAttr(sidebar, "sidebar-fav-group-toggle");
    const groupList = findByDataset(sidebar, "favGroupList", "s1");
    const subsectionToggle = findByDataset(sidebar, "subsectionId", "sub1");
    const subsectionList = findByDataset(sidebar, "favSubList", "sub1");

    assert.strictEqual(groupToggle.attributes["aria-expanded"], "false");
    assert.strictEqual(groupList.dataset.collapsed, "true");
    assert.strictEqual(groupList.classList.contains("hidden"), true);
    assert.strictEqual(subsectionToggle.attributes["aria-expanded"], "false");
    assert.strictEqual(subsectionList.dataset.collapsed, "true");
    assert.strictEqual(subsectionList.classList.contains("hidden"), true);

    await favoritesModule.toggleFavoriteGroup("s1");
    await favoritesModule.toggleFavoriteSubsection("sub1");

    assert.strictEqual(groupToggle.attributes["aria-expanded"], "true");
    assert.strictEqual(groupToggle.classList.contains("is-collapsed"), false);
    assert.strictEqual(groupList.dataset.collapsed, "false");
    assert.strictEqual(groupList.classList.contains("hidden"), false);
    assert.strictEqual(subsectionToggle.attributes["aria-expanded"], "true");
    assert.strictEqual(subsectionToggle.classList.contains("is-collapsed"), false);
    assert.strictEqual(subsectionList.dataset.collapsed, "false");
    assert.strictEqual(subsectionList.classList.contains("hidden"), false);
  });

  it("renders larger favorite disclosure icons", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Deep", favorite: true, favoriteOrder: 2 },
        { id: "sub2", name: "Nested", parentId: "sub1", favorite: true, favoriteOrder: 3 }
      ]
    };
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1", subsection: "sub1" }),
      createScheduledTask({ id: "t2", section: "s1", subsection: "sub2" })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const groupToggle = findByTestAttr(sidebar, "sidebar-fav-group-toggle");
    const subsectionToggle = findByDataset(sidebar, "subsectionId", "sub1");

    assert.ok(groupToggle.innerHTML.includes('width="18"'));
    assert.ok(groupToggle.innerHTML.includes('height="18"'));
    assert.ok(subsectionToggle.innerHTML.includes('width="16"'));
    assert.ok(subsectionToggle.innerHTML.includes('height="16"'));
  });

  it("reverses favorite disclosure from the rendered height and opacity", async () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Deep", favorite: true, favoriteOrder: 2 },
        { id: "sub2", name: "Nested", parentId: "sub1", favorite: true, favoriteOrder: 3 }
      ]
    };
    state.settingsCache.favoriteGroupExpanded = { s1: true };
    state.settingsCache.favoriteSubsectionExpanded = { sub1: false };
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1", subsection: "sub1" }),
      createScheduledTask({ id: "t2", section: "s1", subsection: "sub2" })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const groupToggle = findByTestAttr(sidebar, "sidebar-fav-group-toggle");
    const groupList = findByDataset(sidebar, "favGroupList", "s1");
    const subsectionToggle = findByDataset(sidebar, "subsectionId", "sub1");
    const subsectionList = findByDataset(sidebar, "favSubList", "sub1");
    const animations = [];
    function animate(keyframes, options) {
      const { promise, resolve } = Promise.withResolvers();
      const animation = {
        keyframes,
        options,
        finished: promise,
        finish: resolve,
        cancel() { this.cancelled = true; }
      };
      animations.push(animation);
      return animation;
    }
    groupList.animate = animate;
    subsectionList.animate = animate;
    const firstHeight = 120;
    let groupHeight = firstHeight;
    let groupOpacity = "1";
    groupList.getBoundingClientRect = () => ({ height: groupHeight });
    subsectionList.getBoundingClientRect = () => ({ height: subsectionList.hidden ? 0 : 80 });
    const originalGetComputedStyle = global.getComputedStyle;
    global.getComputedStyle = () => ({ opacity: groupOpacity });

    try {
      await favoritesModule.toggleFavoriteGroup("s1");

      assert.strictEqual(groupToggle.attributes["aria-expanded"], "false");
      assert.strictEqual(groupList.dataset.collapsed, "true");
      assert.strictEqual(groupList.hidden, false);
      assert.deepStrictEqual(animations[0].keyframes, [
        { maxHeight: "120px", opacity: 1 }, { maxHeight: "0px", opacity: 0 }
      ]);
      assert.strictEqual(animations[0].options.duration, 180);

      groupHeight = 40;
      groupOpacity = "0.33";
      const cancelGroupCollapse = animations[0].cancel.bind(animations[0]);
      animations[0].cancel = () => {
        groupHeight = firstHeight;
        cancelGroupCollapse();
      };
      await favoritesModule.toggleFavoriteGroup("s1");
      assert.ok(animations[0].cancelled);
      assert.deepStrictEqual(animations[1].keyframes, [
        { maxHeight: "40px", opacity: 0.33 }, { maxHeight: "120px", opacity: 1 }
      ]);
      animations[0].finish();
      animations[1].finish();
      await animations[1].finished;
      assert.strictEqual(groupToggle.attributes["aria-expanded"], "true");
      assert.strictEqual(groupList.hidden, false);
      assert.ok(animations[1].cancelled);

      await favoritesModule.toggleFavoriteSubsection("sub1");

      assert.strictEqual(subsectionToggle.attributes["aria-expanded"], "true");
      assert.deepStrictEqual(animations[2].keyframes, [
        { maxHeight: "0px", opacity: 0 }, { maxHeight: "80px", opacity: 1 }
      ]);
      favoritesModule.renderFavoriteShortcuts();
      assert.ok(animations[2].cancelled);
    } finally {
      global.getComputedStyle = originalGetComputedStyle;
    }
  });

  it("toggles favorite disclosure immediately when animations are disabled in settings", async () => {
    const originalDocument = global.document;
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Deep", favorite: true, favoriteOrder: 2 },
        { id: "sub2", name: "Nested", parentId: "sub1", favorite: true, favoriteOrder: 3 }
      ]
    };
    state.settingsCache.favoriteGroupExpanded = { s1: true };
    state.settingsCache.favoriteSubsectionExpanded = { sub1: false };
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1", subsection: "sub1" }),
      createScheduledTask({ id: "t2", section: "s1", subsection: "sub2" })
    ];

    global.document = {
      ...originalDocument,
      documentElement: {
        dataset: { animationsEnabled: "false" }
      }
    };

    try {
      favoritesModule.renderFavoriteShortcuts();

      const sidebar = elementMap.get("sidebar-favorites");
      const groupToggle = findByTestAttr(sidebar, "sidebar-fav-group-toggle");
      const groupList = findByDataset(sidebar, "favGroupList", "s1");
      const subsectionToggle = findByDataset(sidebar, "subsectionId", "sub1");
      const subsectionList = findByDataset(sidebar, "favSubList", "sub1");
      groupList.animate = subsectionList.animate = () => assert.fail("Unexpected animation");

      await favoritesModule.toggleFavoriteGroup("s1");
      await favoritesModule.toggleFavoriteSubsection("sub1");

      assert.strictEqual(groupToggle.attributes["aria-expanded"], "false");
      assert.strictEqual(groupList.dataset.collapsed, "true");
      assert.strictEqual(groupList.classList.contains("hidden"), true);
      assert.strictEqual(subsectionToggle.attributes["aria-expanded"], "true");
      assert.strictEqual(subsectionList.dataset.collapsed, "false");
      assert.strictEqual(subsectionList.classList.contains("hidden"), false);
    } finally {
      global.document = originalDocument;
    }
  });

  it("toggles favorite disclosure immediately when the system requests reduced motion", async () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = { s1: [] };
    state.settingsCache.favoriteGroupExpanded = { s1: false };
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1" })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const groupToggle = findByTestAttr(sidebar, "sidebar-fav-group-toggle");
    const groupList = findByDataset(sidebar, "favGroupList", "s1");

    const originalMatchMedia = global.matchMedia;
    global.matchMedia = (query) => ({ matches: query === "(prefers-reduced-motion: reduce)" });
    groupList.animate = () => assert.fail("Unexpected animation");

    try {
      await favoritesModule.toggleFavoriteGroup("s1");

      assert.strictEqual(groupToggle.attributes["aria-expanded"], "true");
      assert.strictEqual(groupList.classList.contains("hidden"), false);
    } finally {
      global.matchMedia = originalMatchMedia;
    }
  });

  it("initializes favorite expansion state maps when missing", async () => {
    state.settingsCache.favoriteGroupExpanded = null;
    state.settingsCache.favoriteSubsectionExpanded = null;

    await favoritesModule.toggleFavoriteGroup("s1");
    await favoritesModule.toggleFavoriteSubsection("sub1");

    assert.strictEqual(state.settingsCache.favoriteGroupExpanded.s1, true);
    assert.strictEqual(state.settingsCache.favoriteSubsectionExpanded.sub1, true);
  });

  it("ignores favorite expansion toggles without ids", async () => {
    state.settingsCache.favoriteGroupExpanded = { s1: true };
    state.settingsCache.favoriteSubsectionExpanded = { sub1: true };

    await favoritesModule.toggleFavoriteGroup("");
    await favoritesModule.toggleFavoriteSubsection("");

    assert.deepStrictEqual(state.settingsCache.favoriteGroupExpanded, { s1: true });
    assert.deepStrictEqual(state.settingsCache.favoriteSubsectionExpanded, { sub1: true });
  });

  it("returns subsection templates when available", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Deep", template: { title: "Focus" } }]
    };

    const template = sectionsModule.getSubsectionTemplate("s1", "sub1");

    assert.strictEqual(template.title, "Focus");
    assert.strictEqual(sectionsModule.getSubsectionTemplate("s1", "missing"), null);
  });

  it("matches the most specific leaf subsection by reference link", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work" },
      { id: "s2", name: "Personal" }
    ];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub-parent",
          name: "GitHub",
          template: { link: "https://github.com/openai" }
        },
        {
          id: "sub-prs",
          name: "PRs",
          parentId: "sub-parent",
          template: { link: "github.com/openai/openai/pull" }
        },
        {
          id: "sub-repo",
          name: "Repo",
          template: { link: "https://github.com/openai/openai" }
        }
      ],
      s2: [
        {
          id: "sub-other",
          name: "Docs",
          template: { link: "https://example.com/docs" }
        }
      ]
    };

    const match = sectionsModule.findSubsectionMatchByReferenceLink(
      "https://github.com/openai/openai/pull/123/files"
    );

    assert.deepStrictEqual(match, {
      sectionId: "s1",
      subsectionId: "sub-prs"
    });
    assert.strictEqual(
      sectionsModule.findSubsectionMatchByReferenceLink("https://example.com/elsewhere"),
      null
    );
  });

  it("matches any comma-separated subsection reference link", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [{
        id: "sub-observability",
        name: "Observability",
        template: {
          link: "https://observability.example.com/dashboards, https://observability.example.com/alerts"
        }
      }, {
        id: "sub-no-reference",
        name: "No reference",
        template: {}
      }]
    };

    assert.deepStrictEqual(
      sectionsModule.findSubsectionMatchByReferenceLink(
        "https://observability.example.com/alerts/123"
      ),
      {
        sectionId: "s1",
        subsectionId: "sub-observability"
      }
    );
  });

  it("ignores partial reference-link matches and supports plain-text fallbacks", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub-a",
          name: "Pulls",
          template: { link: "https://example.com/pr" }
        },
        {
          id: "sub-b",
          name: "Plain text",
          template: { link: "repo queue" }
        },
        {
          id: "sub-c",
          name: "Search",
          template: { link: "https://example.com/search?q=abc" }
        }
      ]
    };

    assert.strictEqual(sectionsModule.findSubsectionMatchByReferenceLink(""), null);
    assert.strictEqual(
      sectionsModule.findSubsectionMatchByReferenceLink("https://example.com/product/123"),
      null
    );
    assert.deepStrictEqual(
      sectionsModule.findSubsectionMatchByReferenceLink("repo queue/123"),
      {
        sectionId: "s1",
        subsectionId: "sub-b"
      }
    );
    assert.deepStrictEqual(
      sectionsModule.findSubsectionMatchByReferenceLink(
        "https://example.com/search?q=abc&tab=open"
      ),
      {
        sectionId: "s1",
        subsectionId: "sub-c"
      }
    );
    assert.deepStrictEqual(
      sectionsModule.findSubsectionMatchByReferenceLink("https://example.com/search?q=abc"),
      {
        sectionId: "s1",
        subsectionId: "sub-c"
      }
    );
  });

  it("matches Slack workspace links against app.slack.com subsection references", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub-slack",
          name: "Slack messages",
          template: { link: "https://app.slack.com/" }
        }
      ]
    };

    assert.deepStrictEqual(
      sectionsModule.findSubsectionMatchByReferenceLink(
        "https://splunk.slack.com/archives/C071YKSMQ4X/p1776104663042989"
      ),
      {
        sectionId: "s1",
        subsectionId: "sub-slack"
      }
    );
  });

  it("matches wildcard reference links and prefers them over generic prefixes", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub-bugs",
          name: "Story/Bug fixes",
          template: { link: "https://splunk.atlassian.net/browse/" }
        },
        {
          id: "sub-customer-waiting",
          name: "Waiting",
          template: { link: "https://splunk.atlassian.net/browse/*?salesforceCase=*" }
        }
      ]
    };

    assert.deepStrictEqual(
      sectionsModule.findSubsectionMatchByReferenceLink(
        "https://splunk.atlassian.net/browse/ITSI-45056?salesforceCase=4049584"
      ),
      {
        sectionId: "s1",
        subsectionId: "sub-customer-waiting"
      }
    );
    assert.deepStrictEqual(
      sectionsModule.findSubsectionMatchByReferenceLink(
        "https://splunk.atlassian.net/browse/ITSI-44961"
      ),
      {
        sectionId: "s1",
        subsectionId: "sub-bugs"
      }
    );
  });

  it("syncs new task form values from the selected subsection template", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.zones = [{ id: "zone-focus", name: "Focus" }];
    state.taskTemplatesCache = [{ id: "tpl-1", title: "Planning Template" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub1",
          name: "Deep",
          template: {
            title: "Template task",
            link: "https://example.com",
            taskTemplateId: "tpl-1",
            durationMin: 45,
            minBlockMin: 30,
            priority: 2,
            deadline: "2026-01-10T00:00:00.000Z",
            startFrom: "2026-01-05T00:00:00.000Z",
            guestEmails: ["Guest@example.com", "guest@example.com"],
            scheduleGroupId: "group-1",
            scheduleGroupName: "Parents errands",
            scheduleGroupMode: "same-day",
            repeat: { type: "none" },
            timeMapIds: ["tm-focus"],
            timeMapOverrides: {
              "tm-focus": { rules: [{ day: 1, startTime: "09:00", endTime: "11:00" }] }
            },
            zoneId: "zone-focus",
            subtaskScheduleMode: "sequential"
          }
        }
      ]
    };
    state.taskFormMode = null;
    state.tasksTimeMapsCache = [{ id: "tm-focus", name: "Focus", rules: [] }];

    elementMap.get("task-id").value = "";
    elementMap.get("task-title").value = "Original title";
    elementMap.get("task-link").value = "https://old.example.com";
    elementMap.get("task-section").value = "s1";
    elementMap.get("task-subsection").value = "sub1";

    const applied = syncTaskFormWithSelectedSubsection();

    assert.strictEqual(applied, true);
    assert.strictEqual(elementMap.get("task-title").value, "Original title");
    assert.strictEqual(elementMap.get("task-link").value, "https://old.example.com");
    assert.strictEqual(elementMap.get("task-duration").value, "45m");
    assert.strictEqual(elementMap.get("task-min-block").value, "30m");
    assert.strictEqual(elementMap.get("task-priority").value, "2");
    assert.strictEqual(elementMap.get("task-deadline").value, "2026-01-10");
    assert.strictEqual(elementMap.get("task-start-from").value, "2026-01-05");
    assert.strictEqual(elementMap.get("task-guests").value, "guest@example.com");
    assert.strictEqual(elementMap.get("task-schedule-group-id").value, "group-1");
    assert.strictEqual(elementMap.get("task-schedule-group-name").value, "Parents errands");
    assert.strictEqual(elementMap.get("task-subtask-schedule").value, "sequential");
    assert.strictEqual(elementMap.get("task-template-select").value, "tpl-1");
    assert.strictEqual(elementMap.get("task-zone").value, "zone-focus");
    assert.deepStrictEqual(JSON.parse(elementMap.get("task-timemap-overrides").value), {
      "tm-focus": { rules: [{ day: 1, startTime: "09:00", endTime: "11:00" }] }
    });
  });

  it("does not copy subsection reference links into new task links", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub1",
          name: "Deep",
          template: {
            title: "Template task",
            link: "https://example.com/reference",
            durationMin: 45
          }
        }
      ]
    };
    state.taskFormMode = null;
    state.tasksTimeMapsCache = [];

    elementMap.get("task-id").value = "";
    elementMap.get("task-title").value = "Original title";
    elementMap.get("task-link").value = "";
    elementMap.get("task-section").value = "s1";
    elementMap.get("task-subsection").value = "sub1";

    const applied = syncTaskFormWithSelectedSubsection();

    assert.strictEqual(applied, true);
    assert.strictEqual(elementMap.get("task-link").value, "");
    assert.strictEqual(elementMap.get("task-duration").value, "45m");
  });

  it("does not sync subsection template values while editing an existing task", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub1",
          name: "Deep",
          template: { title: "Template task", durationMin: 45 }
        }
      ]
    };
    state.taskFormMode = null;

    elementMap.get("task-id").value = "task-1";
    elementMap.get("task-title").value = "Keep title";
    elementMap.get("task-duration").value = "90";
    elementMap.get("task-section").value = "s1";
    elementMap.get("task-subsection").value = "sub1";

    const applied = syncTaskFormWithSelectedSubsection();

    assert.strictEqual(applied, false);
    assert.strictEqual(elementMap.get("task-title").value, "Keep title");
    assert.strictEqual(elementMap.get("task-duration").value, "90");
  });

  it("does not apply the subsection default task template to new subtasks", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.taskTemplatesCache = [{ id: "tpl-1", title: "Planning Template" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub1",
          name: "Deep",
          template: {
            title: "Template task",
            taskTemplateId: "tpl-1",
            durationMin: 45
          }
        }
      ]
    };
    state.taskFormMode = null;
    state.tasksTimeMapsCache = [];

    elementMap.get("task-id").value = "";
    elementMap.get("task-parent-id").value = "parent-1";
    elementMap.get("task-title").value = "";
    elementMap.get("task-section").value = "s1";
    elementMap.get("task-subsection").value = "sub1";

    const applied = syncTaskFormWithSelectedSubsection();

    assert.strictEqual(applied, true);
    assert.strictEqual(elementMap.get("task-duration").value, "45m");
    assert.strictEqual(elementMap.get("task-template-select").value, "");
  });

  it("merges the subsection default title into right-click create-task titles", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub1",
          name: "Deep",
          template: {
            title: "Focus",
            link: "https://example.com/pr",
            durationMin: 45
          }
        }
      ]
    };
    state.taskFormMode = null;
    state.tasksTimeMapsCache = [];

    openNewTaskWithDefaults({
      title: "Review PR comments",
      link: "https://example.com/pr/123",
      propertyLayout: true
    });

    assert.strictEqual(elementMap.get("task-section").value, "s1");
    assert.strictEqual(elementMap.get("task-subsection").value, "sub1");
    assert.strictEqual(elementMap.get("task-title").value, "Focus Review PR comments");
    assert.strictEqual(elementMap.get("task-link").value, "https://example.com/pr/123");
    assert.strictEqual(elementMap.get("task-duration").value, "45m");
    assert.strictEqual(state.taskTitleNeedsSubsectionPrefix, false);
  });

  it("prefills Jira priority and dates in the right-click create form after subsection defaults", () => {
    const issueUrl = "https://splunk.atlassian.net/browse/ALAC-872";
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [{
        id: "jira",
        name: "Jira",
        template: { link: issueUrl, priority: 2, deadline: "2026-11-30", startFrom: "2026-11-01" }
      }]
    };
    state.tasksTimeMapsCache = [];

    openNewTaskWithDefaults({
      title: "Jira issue",
      link: `${issueUrl}?priority=P2&dueDate=2026-11-20&startDate=2026-11-04`,
      propertyLayout: true
    });

    assert.strictEqual(elementMap.get("task-subsection").value, "jira");
    assert.strictEqual(elementMap.get("task-priority").value, "4");
    assert.strictEqual(elementMap.get("task-deadline").value, "2026-11-20");
    assert.strictEqual(elementMap.get("task-start-from").value, "2026-11-04");

    openNewTaskWithDefaults({ title: "Jira issue", link: issueUrl, propertyLayout: true });

    assert.strictEqual(elementMap.get("task-priority").value, "2");
    assert.strictEqual(elementMap.get("task-deadline").value, "2026-11-30");
    assert.strictEqual(elementMap.get("task-start-from").value, "2026-11-01");
  });

  it("reopens dates saved at local midnight on the original calendar day", () => {
    openTaskEdit({
      id: "jira-task",
      title: "Jira issue",
      deadline: new Date(2026, 10, 20).toISOString(),
      startFrom: new Date(2026, 10, 4).toISOString(),
      repeat: { type: "none" }
    }, { switchView: false });

    assert.strictEqual(elementMap.get("task-deadline").value, "2026-11-20");
    assert.strictEqual(elementMap.get("task-start-from").value, "2026-11-04");
  });

  it("updates title helper text and allows excluding conversion highlights", () => {
    const titleInput = elementMap.get("task-title");
    const helper = elementMap.get("task-title-helper");
    const preview = elementMap.get("task-title-conversion-preview");
    titleInput.value = "a".repeat(250);

    updateTaskTitleHelper();

    assert.strictEqual(helper.textContent, "250/250");
    assert.strictEqual(helper.classList.contains("text-orange-300"), true);

    titleInput.value = "Review docs tomorrow";
    updateTaskTitleConversionPreview();

    assert.ok(preview.innerHTML.includes("data-title-literal=\"tomorrow\""));
    assert.ok(preview.innerHTML.includes("Review docs"));
    assert.strictEqual(titleInput.classList.contains("task-title-parser-input--highlighted"), true);
    assert.strictEqual(preview.classList.contains("opacity-0"), false);

    let prevented = false;
    let stopped = false;
    const chip = { dataset: { titleLiteral: "tomorrow" } };
    handleTaskTitleConversionPreviewClick({
      target: {
        closest: (selector) => (selector === "[data-title-literal]" ? chip : null)
      },
      preventDefault: () => {
        prevented = true;
      },
      stopPropagation: () => {
        stopped = true;
      }
    });

    assert.ok(titleInput.dataset.titleLiterals.includes("tomorrow"));
    assert.strictEqual(preview.classList.contains("opacity-0"), true);
    assert.strictEqual(titleInput.classList.contains("task-title-parser-input--highlighted"), false);
    assert.strictEqual(prevented, true);
    assert.strictEqual(stopped, true);

    prevented = false;
    stopped = false;
    handleTaskTitleConversionPreviewClick({
      target: {
        closest: () => chip
      },
      preventDefault: () => {
        prevented = true;
      },
      stopPropagation: () => {
        stopped = true;
      }
    });

    assert.strictEqual(prevented, false);
    assert.strictEqual(stopped, false);

    titleInput.value = "Plain title";
    updateTaskTitleConversionPreview();
    assert.strictEqual(preview.textContent, "");
    assert.strictEqual(preview.classList.contains("opacity-0"), true);
    assert.strictEqual(titleInput.classList.contains("task-title-parser-input--highlighted"), false);
  });

  it("keeps task edit title text while removing trailing parsed token on Backspace", () => {
    const titleInput = elementMap.get("task-title");
    const preview = elementMap.get("task-title-conversion-preview");
    titleInput.value = "Test task weekly";
    titleInput.selectionStart = titleInput.value.length;
    titleInput.selectionEnd = titleInput.value.length;

    updateTaskTitleConversionPreview();
    assert.strictEqual(preview.classList.contains("opacity-0"), false);

    let prevented = false;
    const handled = handleTaskTitleInputBackspace({
      key: "Backspace",
      target: titleInput,
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, true);
    assert.strictEqual(prevented, true);
    assert.strictEqual(titleInput.value, "Test task weekly");
    assert.ok(titleInput.dataset.titleLiterals.includes("weekly"));
    assert.strictEqual(preview.classList.contains("opacity-0"), true);
  });

  it("keeps normal Backspace behavior in task edit when the caret is not at the end", () => {
    const titleInput = elementMap.get("task-title");
    titleInput.value = "Test task weekly";
    titleInput.selectionStart = 4;
    titleInput.selectionEnd = 4;
    let prevented = false;

    const handled = handleTaskTitleInputBackspace({
      key: "Backspace",
      target: titleInput,
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
    assert.strictEqual(titleInput.value, "Test task weekly");
  });

  it("keeps normal Backspace behavior in task edit when no trailing token exists", () => {
    const titleInput = elementMap.get("task-title");
    titleInput.value = "Plain title";
    titleInput.selectionStart = titleInput.value.length;
    titleInput.selectionEnd = titleInput.value.length;
    let prevented = false;

    const handled = handleTaskTitleInputBackspace({
      key: "Backspace",
      target: titleInput,
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
    assert.strictEqual(titleInput.value, "Plain title");
  });

  it("ignores non-Backspace keys in task edit title token removal", () => {
    const titleInput = elementMap.get("task-title");
    titleInput.value = "Test task weekly";
    titleInput.selectionStart = titleInput.value.length;
    titleInput.selectionEnd = titleInput.value.length;
    let prevented = false;

    const handled = handleTaskTitleInputBackspace({
      key: "Delete",
      target: titleInput,
      preventDefault: () => {
        prevented = true;
      }
    });

    assert.strictEqual(handled, false);
    assert.strictEqual(prevented, false);
    assert.strictEqual(titleInput.value, "Test task weekly");
  });

  it("formats duration helpers and fully resets the task form", () => {
    const formWrap = elementMap.get("task-form-wrap");
    const titleInput = elementMap.get("task-title");
    const notesInput = elementMap.get("task-notes");
    const durationInput = elementMap.get("task-duration");
    const minBlockInput = elementMap.get("task-min-block");
    const priorityInput = elementMap.get("task-priority");
    const deadlineInput = elementMap.get("task-deadline");
    const startFromInput = elementMap.get("task-start-from");
    const taskTemplateSelect = elementMap.get("task-template-select");
    const taskSubtaskScheduleWrap = elementMap.get("task-subtask-schedule-wrap");
    const taskSubtaskScheduleSelect = elementMap.get("task-subtask-schedule");
    const streakEnabledInput = elementMap.get("task-streak-enabled");
    state.tasksTimeMapsCache = [{ id: "tm-1", name: "Morning", color: "#22c55e" }];

    domRefs.taskFormWrap = formWrap;
    formWrap.classList.remove("hidden");
    document.body.classList.add("modal-open");
    elementMap.get("task-id").value = "task-1";
    elementMap.get("task-parent-id").value = "parent-1";
    titleInput.value = "Existing title";
    elementMap.get("task-link").value = "https://example.com";
    notesInput.value = "<p>Existing notes</p>";
    durationInput.value = "1:30";
    minBlockInput.value = "45";
    priorityInput.value = "5";
    deadlineInput.value = "2026-01-10";
    startFromInput.value = "2026-01-05";
    taskTemplateSelect.value = "tpl-1";
    taskSubtaskScheduleWrap.classList.remove("hidden");
    taskSubtaskScheduleSelect.value = "sequential";
    streakEnabledInput.checked = true;

    syncTaskDurationHelper();
    syncTaskMinBlockHelper();
    closeTaskForm();
    resetTaskForm();

    assert.strictEqual(durationInput.value, "30m");
    assert.strictEqual(minBlockInput.value, "15m");
    assert.strictEqual(elementMap.get("task-id").value, "");
    assert.strictEqual(elementMap.get("task-parent-id").value, "");
    assert.strictEqual(titleInput.value, "");
    assert.strictEqual(elementMap.get("task-link").value, "");
    assert.strictEqual(notesInput.value, "");
    assert.strictEqual(priorityInput.value, "3");
    assert.strictEqual(deadlineInput.value, "");
    assert.strictEqual(startFromInput.value, "");
    assert.strictEqual(elementMap.get("task-deadline-clear").classList.contains("hidden"), true);
    assert.strictEqual(elementMap.get("task-start-from-clear").classList.contains("hidden"), true);
    assert.strictEqual(taskTemplateSelect.value, "");
    assert.strictEqual(streakEnabledInput.checked, false);
    assert.strictEqual(taskSubtaskScheduleWrap.classList.contains("hidden"), true);
    assert.strictEqual(taskSubtaskScheduleSelect.value, "parallel");
    assert.ok(elementMap.get("task-timemap-options").children.length > 0);
    assert.strictEqual(formWrap.classList.contains("hidden"), true);
    assert.strictEqual(document.body.classList.contains("modal-open"), false);
    assert.strictEqual(repeatStore.repeatTarget, "task");
  });

  it("saves and closes without resetting the displayed task values", async () => {
    const formWrap = elementMap.get("task-form-wrap");
    const taskId = elementMap.get("task-id");
    const titleInput = elementMap.get("task-title");
    const durationInput = elementMap.get("task-duration");
    const minBlockInput = elementMap.get("task-min-block");
    const syncButton = domRefs.taskDurationSyncBtn;
    const fade = Promise.withResolvers();
    const fadeStarted = Promise.withResolvers();
    const saved = [];
    domRefs.taskFormWrap = formWrap;
    formWrap.classList.remove("hidden");
    taskId.value = "task-1";
    titleInput.value = "Saved task";
    durationInput.value = "1h";
    minBlockInput.value = "1h";
    syncButton.setAttribute("aria-pressed", "true");
    formWrap.hasAttribute = (attribute) => attribute === MODAL_ACTIVE_ATTR;
    formWrap.getAnimations = () => {
      fadeStarted.resolve();
      return [{ animationName: MODAL_FADE_OUT_ANIMATION, finished: fade.promise }];
    };

    try {
      const save = handleTaskSubmit({ preventDefault() {} }, {
        validateTaskFormFn: () => "",
        getTaskFormContextFn: () => ({ existingTask: { id: taskId.value } }),
        buildTaskPayloadFn: (values) => values,
        saveTaskFn: (values) => saved.push(values),
        applySelectedTemplateSubtasksFn() {},
        applyTaskAiSuggestionsFn() {},
        clearScheduleIssueNotificationsFn() {},
        loadTasksFn() {},
        requestCreateTaskOverlayCloseFn() {}
      });
      await Promise.race([fadeStarted.promise, save]);
      assert.strictEqual(formWrap.classList.contains("hidden"), true);
      assert.strictEqual(syncButton.getAttribute("aria-pressed"), "true");
      assert.strictEqual(titleInput.value, "Saved task");

      fade.resolve();
      await save;
      assert.strictEqual(saved.length, 1);
      assert.strictEqual(saved[0].syncMinBlockToDuration, true);
      assert.strictEqual(taskId.value, "task-1");
      assert.strictEqual(titleInput.value, "Saved task");
      assert.strictEqual(durationInput.value, "1h");
      assert.strictEqual(minBlockInput.value, "1h");
      assert.strictEqual(syncButton.getAttribute("aria-pressed"), "true");
    } finally {
      fade.resolve();
      delete formWrap.hasAttribute;
      delete formWrap.getAnimations;
    }
  });

  it("falls back to synthetic priority listeners when Event is unavailable", () => {
    const originalEvent = global.Event;
    let changed = 0;
    elementMap.get("task-priority")._listeners = {
      change: () => {
        changed += 1;
      }
    };

    try {
      global.Event = undefined;
      resetTaskForm();
    } finally {
      global.Event = originalEvent;
    }

    assert.strictEqual(changed, 1);
  });

  it("starts tasks and subtasks with inherited scheduling defaults", () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.taskTemplatesCache = [{ id: "tpl-1", title: "Planning Template" }];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub1",
          name: "Deep",
          template: {
            title: "Template task",
            taskTemplateId: "tpl-1",
            durationMin: 45,
            minBlockMin: 30,
            priority: 2,
            subtaskScheduleMode: "sequential"
          }
        }
      ]
    };
    state.tasksTimeMapsCache = [{ id: "tm-1", name: "Morning", color: "#22c55e" }];

    startTaskInSection("s1", "sub1");

    assert.strictEqual(elementMap.get("task-title").value, "Template task");
    assert.strictEqual(elementMap.get("task-duration").value, "45m");
    assert.strictEqual(elementMap.get("task-min-block").value, "30m");
    assert.strictEqual(elementMap.get("task-priority").value, "2");
    assert.strictEqual(elementMap.get("task-template-select").value, "tpl-1");
    assert.strictEqual(elementMap.get("task-subtask-schedule").value, "sequential");

    const { wrap, properties, group, zone, related, links } = setupTaskPropertyLayout();
    startSubtaskFromTask({
      id: "parent-1",
      section: "s1",
      subsection: "sub1",
      durationMin: 90,
      minBlockMin: 30,
      priority: 4,
      deadline: "2026-02-10T00:00:00.000Z",
      startFrom: "2026-02-05T00:00:00.000Z",
      repeat: { type: "none" },
      streakEnabled: true,
      timeMapIds: ["tm-1"],
      subtaskScheduleMode: "sequential-single"
    }, { switchView: false });

    assert.strictEqual(elementMap.get("task-modal-title").textContent, "Add subtask");
    assert.strictEqual(wrap.dataset.taskPropertyLayout, "true");
    assert.strictEqual(properties.hidden, false);
    assert.strictEqual(zone.parentNode, group);
    assert.strictEqual(links.parentNode, related);
    assert.strictEqual(elementMap.get("task-id").value, "");
    assert.strictEqual(elementMap.get("task-parent-id").value, "parent-1");
    assert.strictEqual(elementMap.get("task-title").value, "");
    assert.strictEqual(elementMap.get("task-duration").value, "1h 30m");
    assert.strictEqual(elementMap.get("task-min-block").value, "30m");
    assert.strictEqual(elementMap.get("task-priority").value, "4");
    assert.strictEqual(elementMap.get("task-deadline").value, "2026-02-10");
    assert.strictEqual(elementMap.get("task-start-from").value, "2026-02-05");
    assert.strictEqual(elementMap.get("task-section").value, "s1");
    assert.strictEqual(elementMap.get("task-subsection").value, "sub1");
    assert.strictEqual(elementMap.get("task-subtask-schedule").value, "sequential-single");

    startSubtaskFromTask({
      id: "parent-2",
      section: "s1",
      subsection: "sub1",
      durationMin: 30,
      subtaskScheduleMode: "parallel"
    });

    state.tasksTimeMapsCache = null;
    startSubtaskFromTask({ id: "parent-3", durationMin: 30 }, { switchView: false });
    assert.strictEqual(elementMap.get("task-section").value, "");
    assert.strictEqual(elementMap.get("task-subsection").value, "");
    closeTaskForm();
    startTaskInSection("s1", "sub1");
    assert.strictEqual(wrap.dataset.taskPropertyLayout, undefined);
    assert.strictEqual(elementMap.get("task-modal-title").textContent, "Add task");
    assert.strictEqual(elementMap.get("task-parent-id").value, "");
    assert.strictEqual(elementMap.get("task-template-select").value, "tpl-1");
  });

  it("opens task edit directly and by task id", async () => {
    const originalSetTimeout = global.setTimeout;
    state.tasksTimeMapsCache = [{ id: "tm-1", name: "Morning", color: "#22c55e" }];
    const task = {
      id: "task-1",
      title: "Write spec",
      link: "https://example.com/spec",
      notes: "Review acceptance criteria",
      section: "s1",
      subsection: "sub1",
      durationMin: 60,
      minBlockMin: 20,
      priority: 5,
      deadline: "2026-03-10T00:00:00.000Z",
      startFrom: "2026-03-05T00:00:00.000Z",
      createdAt: "2026-03-01T09:30:00.000Z",
      repeat: { type: "none" },
      streakEnabled: true,
      timeMapIds: ["tm-1"],
      subtaskScheduleMode: "sequential"
    };
    state.tasksCache = [task, { id: "child-1", subtaskParentId: "task-1" }];
    domRefs.taskFormWrap = elementMap.get("task-form-wrap");
    elementMap.get("task-deadline-clear").classList.add("hidden");
    elementMap.get("task-start-from-clear").classList.add("hidden");

    try {
      openTaskEdit(null, { switchView: false });
      assert.strictEqual(elementMap.get("task-id").value, "");

      openTaskEdit(task, { switchView: false, focusNotes: true });

      assert.strictEqual(elementMap.get("task-id").value, "task-1");
      assert.strictEqual(elementMap.get("task-modal-title").textContent, "Edit task");
      assert.strictEqual(elementMap.get("task-title").value, "Write spec");
      assert.strictEqual(elementMap.get("task-link").value, "https://example.com/spec");
      assert.ok(elementMap.get("task-notes").value.includes("Review acceptance criteria"));
      assert.strictEqual(elementMap.get("task-duration").value, "1h");
      assert.strictEqual(elementMap.get("task-min-block").value, "20m");
      assert.strictEqual(elementMap.get("task-priority").value, "5");
      assert.strictEqual(elementMap.get("task-deadline").value, "2026-03-10");
      assert.strictEqual(elementMap.get("task-start-from").value, "2026-03-05");
      assert.match(elementMap.get("task-created-helper").textContent, /^Created /);
      assert.strictEqual(elementMap.get("task-created-helper").classList.contains("hidden"), false);
      assert.strictEqual(elementMap.get("task-deadline-clear").classList.contains("hidden"), false);
      assert.strictEqual(elementMap.get("task-start-from-clear").classList.contains("hidden"), false);
      assert.strictEqual(elementMap.get("task-subtask-schedule-wrap").classList.contains("hidden"), false);
      assert.strictEqual(elementMap.get("task-subtask-schedule").value, "sequential");

      elementMap.get("task-duration")._focused = false;
      elementMap.get("task-duration")._selected = false;
      openTaskEditById("task-1", { switchView: false, focusTarget: "duration" });
      await new Promise((resolve) => originalSetTimeout(resolve, 70));
      assert.strictEqual(elementMap.get("task-duration")._focused, true);
      assert.strictEqual(elementMap.get("task-duration")._selected, true);

      elementMap.get("task-min-block")._focused = false;
      elementMap.get("task-min-block")._selected = false;
      openTaskEditById("task-1", { switchView: false, focusTarget: "minBlock" });
      await new Promise((resolve) => originalSetTimeout(resolve, 70));
      assert.strictEqual(elementMap.get("task-min-block")._focused, true);
      assert.strictEqual(elementMap.get("task-min-block")._selected, true);

      elementMap.get("task-id").value = "";
      openTaskEditById("missing", { switchView: false });
      assert.strictEqual(elementMap.get("task-id").value, "");

      openTaskEditById("task-1", { switchView: false });
      assert.strictEqual(elementMap.get("task-id").value, "task-1");

      openTaskEditById("task-1");

      state.tasksCache = [{ id: "task-2", title: "Minimal edit task", durationMin: 30 }];
      openTaskEditById("task-2", { switchView: false });
      assert.strictEqual(elementMap.get("task-link").value, "");
      assert.strictEqual(elementMap.get("task-notes").value, "");
      assert.strictEqual(elementMap.get("task-min-block").value, "15m");
      assert.strictEqual(elementMap.get("task-priority").value, "3");
      assert.strictEqual(elementMap.get("task-deadline").value, "");
      assert.strictEqual(elementMap.get("task-start-from").value, "");
      assert.strictEqual(elementMap.get("task-created-helper").textContent, "");
      assert.strictEqual(elementMap.get("task-created-helper").classList.contains("hidden"), true);
      assert.strictEqual(elementMap.get("task-deadline-clear").classList.contains("hidden"), true);
      assert.strictEqual(elementMap.get("task-start-from-clear").classList.contains("hidden"), true);
    } finally {
      global.setTimeout = originalSetTimeout;
    }
  });

  it("opens a task from Tasks without triggering calendar navigation", () => {
    const originalAppShell = domRefs.appShell;
    const originalDispatch = window.dispatchEvent;
    const appShell = new FakeElement("main");
    appShell.dataset.activeView = "tasks";
    domRefs.appShell = appShell;
    const form = elementMap.get("task-form-wrap");
    form.classList.add("hidden");
    domRefs.taskFormWrap = form;
    state.tasksCache = [{ id: "task-1", title: "Write spec", durationMin: 30 }];
    const dispatchedEvents = [];
    window.dispatchEvent = (event) => { dispatchedEvents.push(event.type); };

    try {
      openTaskEditById("task-1", { focusImmediately: true });

      assert.strictEqual(form.classList.contains("hidden"), false);
      assert.strictEqual(elementMap.get("task-id").value, "task-1");
      assert.ok(!dispatchedEvents.includes(CALENDAR_EVENT_MODAL_NAVIGATION_EVENT));

      appShell.dataset.activeView = "today";
      openTaskEditById("task-1", { focusImmediately: true });

      assert.strictEqual(appShell.dataset.activeView, "tasks");
      assert.ok(dispatchedEvents.includes(CALENDAR_EVENT_MODAL_NAVIGATION_EVENT));
    } finally {
      domRefs.appShell = originalAppShell;
      window.dispatchEvent = originalDispatch;
    }
  });

  it("opens template editors with template-specific modal copy", () => {
    state.tasksTimeMapsCache = [{ id: "tm-1", name: "Morning", color: "#22c55e" }];

    openTemplateEditor({
      id: "tpl-1",
      title: "Plan sprint",
      notes: "Capture milestones",
      durationMin: 60,
      minBlockMin: 30,
      priority: 4,
      streakEnabled: true,
      subtaskScheduleMode: "sequential",
      timeMapIds: ["tm-1"]
    });

    assert.strictEqual(state.taskFormMode?.type, "template-parent");
    assert.strictEqual(state.taskFormMode?.templateId, "tpl-1");
    assert.strictEqual(elementMap.get("task-id").value, "tpl-1");
    assert.strictEqual(elementMap.get("task-title").value, "Plan sprint");
    assert.ok(elementMap.get("task-notes").value.includes("Capture milestones"));
    assert.strictEqual(elementMap.get("task-duration").value, "1h");
    assert.strictEqual(elementMap.get("task-min-block").value, "30m");
    assert.strictEqual(elementMap.get("task-priority").value, "4");
    assert.strictEqual(elementMap.get("task-section-field").classList.contains("hidden"), true);
    assert.strictEqual(elementMap.get("task-subsection-field").classList.contains("hidden"), true);
    assert.strictEqual(elementMap.get("task-section").disabled, true);
    assert.strictEqual(elementMap.get("task-subsection").disabled, true);
    assert.strictEqual(elementMap.get("task-modal-eyebrow").textContent, "Task templates");
    assert.strictEqual(elementMap.get("task-modal-title").textContent, "Task template");
    assert.strictEqual(elementMap.get("task-modal-subtitle").textContent, "Define a reusable task template.");
    assert.strictEqual(elementMap.get("task-modal-submit").textContent, "Save template");
    assert.strictEqual(elementMap.get("task-subtask-schedule-wrap").classList.contains("hidden"), false);
    assert.strictEqual(elementMap.get("task-subtask-schedule").value, "sequential");

    openTemplateEditor();

    assert.notStrictEqual(elementMap.get("task-id").value, "");
    assert.strictEqual(elementMap.get("task-title").value, "");
    assert.strictEqual(elementMap.get("task-subtask-schedule").value, "parallel");
  });

  it("opens template subtasks for existing and new template children", () => {
    state.tasksTimeMapsCache = [
      { id: "tm-1", name: "Morning", color: "#22c55e" },
      { id: "tm-2", name: "Evening", color: "#f97316" }
    ];
    const template = {
      id: "tpl-1",
      timeMapIds: ["tm-1"]
    };

    openTemplateSubtaskEditor(template, {
      id: "sub-1",
      subtaskParentId: "existing-parent",
      title: "Existing subtask",
      timeMapIds: ["tm-2"]
    });

    assert.strictEqual(state.taskFormMode?.type, "template-subtask");
    assert.strictEqual(state.taskFormMode?.subtaskId, "sub-1");
    assert.strictEqual(state.taskFormMode?.subtaskParentId, "existing-parent");
    assert.strictEqual(elementMap.get("task-id").value, "sub-1");
    assert.strictEqual(elementMap.get("task-title").value, "Existing subtask");
    assert.strictEqual(elementMap.get("task-modal-title").textContent, "Template subtask");
    assert.strictEqual(elementMap.get("task-modal-submit").textContent, "Save subtask");
    assert.strictEqual(elementMap.get("task-subtask-schedule-wrap").classList.contains("hidden"), true);

    openTemplateSubtaskEditor({ id: "tpl-2", timeMapIds: ["tm-1"] }, null, "parent-subtask-1");

    assert.strictEqual(state.taskFormMode?.templateId, "tpl-2");
    assert.strictEqual(state.taskFormMode?.subtaskId, "");
    assert.strictEqual(state.taskFormMode?.subtaskParentId, "parent-subtask-1");
    assert.notStrictEqual(elementMap.get("task-id").value, "");

    openTemplateSubtaskEditor({ id: "tpl-3" }, null);

    assert.strictEqual(state.taskFormMode?.templateId, "tpl-3");
    assert.strictEqual(state.taskFormMode?.subtaskParentId, null);

    const previousTemplateMode = state.taskFormMode;
    openTemplateSubtaskEditor(null);
    assert.deepStrictEqual(state.taskFormMode, previousTemplateMode);

    state.tasksTimeMapsCache = null;
    openTemplateEditor();
    openTemplateSubtaskEditor({ id: "tpl-4" }, { title: "No maps child" });
    assert.strictEqual(elementMap.get("task-title").value, "No maps child");
  });

  it("restores duration sync, task batch, and calendar pattern after saving templates and their subtasks", async () => {
    state.tasksTimeMapsCache = [{ id: "tm-1", name: "Morning" }];
    const sharedValues = { durationMin: 30, minBlockMin: 30, timeMapIds: ["tm-1"] };
    let template = {
      ...sharedValues,
      id: "template-duration-sync",
      title: "Template",
      subtasks: [{ ...sharedValues, id: "child-duration-sync", title: "Child" }]
    };
    const syncButton = domRefs.taskDurationSyncBtn;
    const cleanup = setupTaskDurationControls({
      syncButton,
      durationInput: domRefs.taskDurationInput,
      minBlockInput: domRefs.taskMinBlockInput
    });

    try {
      for (const openEditor of [openTemplateEditor, (record) => openTemplateSubtaskEditor(record, record.subtasks[0])]) {
        state.taskTemplatesCache = [template];
        openEditor(template);
        assert.strictEqual(syncButton.getAttribute("aria-pressed"), "true");
        syncButton._handlers.click({ preventDefault() {} });
        assert.strictEqual(syncButton.getAttribute("aria-pressed"), "false");
        elementMap.get("task-schedule-group-id").value = "batch-1";
        elementMap.get("task-schedule-group-name").value = "Errands";
        elementMap.get("task-calendar-pattern").value = "shopping";

        await handleTaskSubmit({ preventDefault() {} });
        template = (await getAllTaskTemplates()).find((record) => record.id === "template-duration-sync");
        assert.ok(template);
        openEditor(template);

        assert.strictEqual(syncButton.getAttribute("aria-pressed"), "false");
        assert.strictEqual(domRefs.taskDurationInput.value, "30m");
        assert.strictEqual(domRefs.taskMinBlockInput.value, "30m");
        assert.strictEqual(domRefs.taskScheduleGroupIdInput.value, "batch-1");
        assert.strictEqual(domRefs.taskScheduleGroupSummary.textContent, "Errands");
        assert.strictEqual(elementMap.get("task-calendar-pattern").value, "shopping");
      }
    } finally {
      cleanup();
      closeTaskForm();
      await deleteTaskTemplate("template-duration-sync");
    }
  });

  it("uses the task property layout for new and existing templates and their subtasks", () => {
    const { wrap, properties, group, zone, batch, pattern, related, links, templateField } = setupTaskPropertyLayout();
    const template = { id: "tpl-1" };

    for (const openEditor of [
      () => openTemplateEditor(null),
      () => openTemplateEditor(template),
      () => openTemplateSubtaskEditor(template, null),
      () => openTemplateSubtaskEditor(template, { id: "sub-1" })
    ]) {
      openEditor();
      assert.strictEqual(wrap.dataset.taskPropertyLayout, "true");
      assert.strictEqual(properties.hidden, false);
      assert.strictEqual(zone.parentNode, group);
      assert.strictEqual(batch.parentNode, group);
      assert.ok(!batch.classList.contains("hidden"));
      assert.strictEqual(pattern.parentNode, group);
      assert.ok(!pattern.classList.contains("hidden"));
      assert.strictEqual(links.parentNode, related);
      assert.ok(templateField.classList.contains("hidden"));

      closeTaskForm();
      assert.strictEqual(wrap.dataset.taskPropertyLayout, undefined);
      assert.strictEqual(zone.parentNode, wrap);
      startTaskInSection();
      assert.ok(!templateField.classList.contains("hidden"));
    }
  });

  it("returns false when subsection sync has no selected section or subsection", () => {
    elementMap.get("task-id").value = "";
    elementMap.get("task-section").value = "";
    elementMap.get("task-subsection").value = "";

    const applied = syncTaskFormWithSelectedSubsection();

    assert.strictEqual(applied, false);
  });

  it("sorts favorite groups and subsections by label when orders match", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Beta", favorite: true, favoriteOrder: 1 },
      { id: "s2", name: "Alpha", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [
        { id: "sub-b", name: "Beta Sub", favorite: true, favoriteOrder: 1 },
        { id: "sub-a", name: "Alpha Sub", favorite: true, favoriteOrder: 1 }
      ],
      s2: []
    };
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1", subsection: "sub-b" }),
      createScheduledTask({ id: "t2", section: "s1", subsection: "sub-a" }),
      createScheduledTask({ id: "t3", section: "s2" })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    assert.strictEqual(sidebar.children[0].dataset.favGroup, "s2");
    assert.strictEqual(sidebar.children[1].dataset.favGroup, "s1");

    const list = findByDataset(sidebar.children[1], "favGroupList", "s1");
    const subsectionRows = (list.children || []).filter((child) =>
      child.dataset?.favKey?.startsWith("subsection:")
    );
    assert.strictEqual(subsectionRows[0].dataset.favKey, "subsection:s1:sub-a");
    assert.strictEqual(subsectionRows[1].dataset.favKey, "subsection:s1:sub-b");
  });

  it("handles section and subsection early exits", async () => {
    state.settingsCache.sections = [];
    sectionsModule.renderTaskSectionOptions();
    const sectionSelect = elementMap.get("task-section");
    assert.strictEqual(sectionSelect.children.length, 0);

    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Dup" }]
    };
    await sectionsModule.handleAddSubsection("s1", "Dup");
    assert.strictEqual(state.settingsCache.subsections.s1.length, 1);

    await sectionsModule.handleRemoveSubsection("s1", "missing");
    assert.strictEqual(state.settingsCache.subsections.s1.length, 1);

    await sectionsModule.handleToggleSubsectionFavorite("", "");
    assert.strictEqual(state.settingsCache.subsections.s1.length, 1);

    const originalWrap = domRefs.subsectionFormWrap;
    domRefs.subsectionFormWrap = null;
    sectionsModule.closeSubsectionModal();
    domRefs.subsectionFormWrap = originalWrap;
  });

  it("returns early when subsection edits cannot be resolved", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Deep", parentId: "" }]
    };
    sectionsModule.openSubsectionModal("s1", "", "sub1");

    state.settingsCache.subsections.s1 = [];
    await sectionsModule.handleSubsectionFormSubmit();

    assert.strictEqual(state.settingsCache.subsections.s1.length, 0);
  });

  it("skips subsection submit when required fields are missing", async () => {
    domRefs.subsectionSectionIdInput.value = "";
    domRefs.subsectionNameInput.value = "";

    await sectionsModule.handleSubsectionFormSubmit();

    assert.strictEqual(state.settingsCache.subsections?.s1?.length || 0, 0);
  });

  it("returns early when the favorites sidebar is missing", () => {
    const originalSidebar = domRefs.sidebarFavorites;
    domRefs.sidebarFavorites = null;

    assert.doesNotThrow(() => favoritesModule.renderFavoriteShortcuts());

    domRefs.sidebarFavorites = originalSidebar;
  });

  it("honors saved favorite group expansion states", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Alpha", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = { s1: [] };
    state.settingsCache.favoriteGroupExpanded = { s1: false };
    state.tasksCache = [createScheduledTask({ id: "t1", section: "s1" })];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const list = findByDataset(sidebar, "favGroupList", "s1");
    assert.strictEqual(list.classList.contains("hidden"), true);
  });

  it("renders subsection favorites with counts and untitled labels", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Parent", favorite: true, favoriteOrder: 1 },
        { id: "sub2", name: "Child", favorite: true, favoriteOrder: 2, parentId: "sub1" }
      ]
    };
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1", subsection: "sub1" }),
      createScheduledTask({ id: "t2", section: "s1", subsection: "sub2" })
    ];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const header = sidebar.children[0].children[0];
    assert.ok(header.innerHTML.includes("No section"));
    const row = findByDataset(sidebar, "favKey", "subsection:s1:sub1");
    const button = findByTestAttr(row, "sidebar-fav-button");
    assert.ok(button.innerHTML.includes(">2<"));
  });

  it("moves the active favorite highlight between old and new buttons", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 },
      { id: "s2", name: "Personal", favorite: true, favoriteOrder: 2 }
    ];
    state.settingsCache.subsections = { s1: [], s2: [] };
    state.tasksCache = [
      createScheduledTask({ id: "t1", section: "s1" }),
      createScheduledTask({ id: "t2", section: "s2" })
    ];

    favoritesModule.renderFavoriteShortcuts();
    const sidebar = elementMap.get("sidebar-favorites");
    const firstButton = findByTestAttr(findByDataset(sidebar, "favKey", "section:s1"), "sidebar-fav-button");
    const secondButton = findByTestAttr(findByDataset(sidebar, "favKey", "section:s2"), "sidebar-fav-button");

    favoritesModule.syncFavoriteShortcutActiveState({ type: "section", sectionId: "s1" });
    const firstHeader = findByTestAttr(findByDataset(sidebar, "favGroup", "s1"), "sidebar-fav-group-toggle");
    assert.strictEqual(firstHeader.classList.contains("is-active"), true);
    assert.strictEqual(firstHeader.attributes["aria-current"], "page");
    assert.strictEqual(firstButton.classList.contains("is-active"), true);
    assert.strictEqual(firstButton.attributes["aria-current"], "page");

    favoritesModule.syncFavoriteShortcutActiveState({ type: "section", sectionId: "s2" });
    const secondHeader = findByTestAttr(findByDataset(sidebar, "favGroup", "s2"), "sidebar-fav-group-toggle");
    assert.strictEqual(firstHeader.classList.contains("is-active"), false);
    assert.strictEqual(firstHeader.attributes["aria-current"], "false");
    assert.strictEqual(firstButton.classList.contains("is-active"), false);
    assert.strictEqual(firstButton.attributes["aria-current"], "false");
    assert.strictEqual(secondHeader.classList.contains("is-active"), true);
    assert.strictEqual(secondHeader.attributes["aria-current"], "page");
    assert.strictEqual(secondButton.classList.contains("is-active"), true);
    assert.strictEqual(secondButton.attributes["aria-current"], "page");
  });

  it("prepares favorite navigation only after keyboard focus and cancels on blur", async () => {
    const { setupFavoritePrewarm } = await import("../src/ui/favorite-prewarm.js");
    const sidebar = new FakeElement("ul");
    let focusVisible = false;
    const favorite = {
      dataset: { favType: "section", sectionId: "s1" },
      closest: (selector) => selector === "[data-fav-jump]" ? favorite : null,
      matches: (selector) => selector === ":focus-visible" && focusVisible
    };
    function dispatch(type, relatedTarget = null) {
      sidebar._handlers[type]?.({ target: favorite, relatedTarget });
    }

    const originalSetTimeout = global.setTimeout;
    const originalClearTimeout = global.clearTimeout;
    const canceledTimers = [];
    let scheduled = 0;
    global.setTimeout = () => ++scheduled;
    global.clearTimeout = (id) => canceledTimers.push(id);
    const cleanup = setupFavoritePrewarm(sidebar);
    try {
      dispatch("pointerover");
      assert.strictEqual(scheduled, 0);
      dispatch("focusin");
      assert.strictEqual(scheduled, 0);

      focusVisible = true;
      dispatch("focusin");
      assert.strictEqual(scheduled, 1);
      dispatch("pointerout");
      dispatch("focusout", favorite);
      assert.deepStrictEqual(canceledTimers, []);
      dispatch("focusout");
      assert.deepStrictEqual(canceledTimers, [1]);

      dispatch("focusin");
      cleanup();
      dispatch("focusin");
      assert.deepStrictEqual(canceledTimers, [1, 2]);
      assert.strictEqual(scheduled, 2);
    } finally {
      cleanup();
      global.setTimeout = originalSetTimeout;
      global.clearTimeout = originalClearTimeout;
    }
  });

  it("treats missing task caches as no favorites scheduled today", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: true, favoriteOrder: 1 }
    ];
    state.settingsCache.subsections = { s1: [] };
    state.tasksCache = null;

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const empty = findByTestAttr(sidebar, "sidebar-fav-empty");
    assert.ok(empty);
    assert.strictEqual(empty.textContent, "No favorites available right now");
  });

  it("shows the scheduled-today empty state for subsection-only favorites", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: false, favoriteOrder: null }
    ];
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Later", favorite: true, favoriteOrder: 1 }]
    };
    state.tasksCache = [];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const empty = findByTestAttr(sidebar, "sidebar-fav-empty");
    assert.ok(empty);
    assert.strictEqual(empty.textContent, "No favorites available right now");
  });

  it("keeps configured favorite subsections visible when empty", () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work", favorite: false, favoriteOrder: null }
    ];
    state.settingsCache.subsections = {
      s1: [
        {
          id: "sub1",
          name: "Story/Bug fixes",
          favorite: true,
          favoriteOrder: 1,
          showWhenEmptyInFavorites: true
        }
      ]
    };
    state.tasksCache = [];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    assert.ok(findByDataset(sidebar, "favKey", "subsection:s1:sub1"));
  });

  it("falls back cleanly when favorite config collections are missing", () => {
    state.settingsCache.sections = null;
    state.settingsCache.subsections = null;
    state.tasksCache = [];

    favoritesModule.renderFavoriteShortcuts();

    const sidebar = elementMap.get("sidebar-favorites");
    const empty = findByTestAttr(sidebar, "sidebar-fav-empty");
    assert.ok(empty);
    assert.strictEqual(empty.textContent, "No favorites yet");
  });

  it("fills defaults when sections and subsections are missing", async () => {
    state.settingsCache = {
      ...state.settingsCache,
      sections: null,
      subsections: null
    };
    const sections = await sectionsModule.ensureDefaultSectionsPresent();
    assert.ok(sections.find((section) => section.id === "section-work-default"));
    assert.ok(sections.find((section) => section.id === "section-personal-default"));
  });

  it("renders default section names when missing", () => {
    state.settingsCache.sections = [
      { id: "section-work-default", name: "" }
    ];
    sectionsModule.renderSections();
    const sectionList = elementMap.get("section-list");
    const label = findByTestAttr(sectionList.children[0], "settings-section-name");
    assert.strictEqual(label.textContent, "Work");
  });

  it("adds a new subsection via the direct handler", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = { s1: [] };
    await sectionsModule.handleAddSubsection("s1", "Child");
    assert.strictEqual(state.settingsCache.subsections.s1.length, 1);
    assert.strictEqual(state.settingsCache.subsections.s1[0].name, "Child");
    assert.strictEqual(state.settingsCache.subsections.s1[0].showWhenEmptyInFavorites, true);
  });

  it("disables deletion of the final section and explains why", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = { s1: [] };
    let asked = false;
    global.confirm = () => { asked = true; return true; };
    sectionsModule.renderSections();
    const removeButton = findByTestAttr(elementMap.get("section-list"), "section-remove-btn");
    assert.strictEqual(removeButton.disabled, true);
    assert.strictEqual(removeButton.attributes["data-skedpal-tooltip"], "Keep at least one section.");
    await sectionsModule.handleRemoveSection("s1");
    assert.strictEqual(state.settingsCache.sections.length, 1);
    assert.strictEqual(asked, false);
  });

  it("renames sections when prompts return new values", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    global.prompt = () => "New Name";
    await sectionsModule.handleRenameSection("s1");
    assert.strictEqual(state.settingsCache.sections[0].name, "New Name");
  });

  it("renames subsections when prompts return new values", async () => {
    state.settingsCache.subsections = {
      s1: [{ id: "sub1", name: "Deep", parentId: "" }]
    };
    global.prompt = () => "Renamed";
    await sectionsModule.handleRenameSubsection("s1", "sub1");
    assert.strictEqual(state.settingsCache.subsections.s1[0].name, "Renamed");
  });

  it("adds subsections arrays for new sections", async () => {
    const sectionInput = elementMap.get("section-new-name");
    sectionInput.value = "Focus";
    await sectionsModule.handleAddSection();
    const created = state.settingsCache.sections.find((section) => section.name === "Focus");
    assert.ok(created);
    assert.ok(Array.isArray(state.settingsCache.subsections[created.id]));
  });

  it("skips adding duplicate section names", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    const sectionInput = elementMap.get("section-new-name");
    sectionInput.value = "work";
    await sectionsModule.handleAddSection();
    assert.strictEqual(state.settingsCache.sections.length, 1);
    assert.strictEqual(sectionInput.value, "work");
    assert.strictEqual(sectionInput.validationMessage, "A section with this name already exists.");
  });

  it("skips adding duplicate subsections", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = { s1: [{ id: "sub1", name: "Inbox", parentId: "" }] };
    await sectionsModule.handleAddSubsection("s1", "Inbox");
    assert.strictEqual(state.settingsCache.subsections.s1.length, 1);
  });

  it("skips renaming sections to duplicates", async () => {
    state.settingsCache.sections = [
      { id: "s1", name: "Work" },
      { id: "s2", name: "Personal" }
    ];
    global.prompt = () => "Personal";
    await sectionsModule.handleRenameSection("s1");
    assert.strictEqual(state.settingsCache.sections[0].name, "Work");
  });

  it("skips renaming subsections when names collide", async () => {
    state.settingsCache.subsections = {
      s1: [
        { id: "sub1", name: "Alpha", parentId: "" },
        { id: "sub2", name: "Beta", parentId: "" }
      ]
    };
    global.prompt = () => "Beta";
    await sectionsModule.handleRenameSubsection("s1", "sub1");
    assert.strictEqual(state.settingsCache.subsections.s1[0].name, "Alpha");
  });

  it("skips removing subsections when not confirmed", async () => {
    state.settingsCache.sections = [{ id: "s1", name: "Work" }];
    state.settingsCache.subsections = { s1: [{ id: "sub1", name: "Deep", parentId: "" }] };
    global.confirm = () => false;
    await sectionsModule.handleRemoveSubsection("s1", "sub1");
    assert.strictEqual(state.settingsCache.subsections.s1.length, 1);
  });
});
