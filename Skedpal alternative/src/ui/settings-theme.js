import { getThemeOption, applyTheme, normalizePriorityColors, themeVars } from "./theme.js";
import { PRIORITY_COLOR_PRESETS, PRIORITY_COLOR_PRESET_ROW_LENGTHS, TASK_PRIORITY_COLOR_HEX } from "../core/constants.js";
import { THEME_BOOTSTRAP_STORAGE_KEY } from "../core/constants.js";
import { SIX } from "../constants.js";
import { state } from "./state/page-state.js";

function getThemeButtons(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-theme-option]")] : [];
}

function getThemeModeButtons(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-theme-mode-option]")] : [];
}

function getThemeModeGroups(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-theme-mode-group]")] : [];
}

function getPriorityColorInputs(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-priority-color]")] : [];
}

function getPriorityColorHexInputs(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-priority-color-hex]")] : [];
}

function getPriorityColorPresetContainers(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-priority-color-preset-container]")] : [];
}

function getPriorityColorPresetButtons(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-priority-color-preset]")] : [];
}

function getPriorityColorOpenButtons(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-priority-color-open]")] : [];
}

function getPriorityColorModal(root) {
  return root?.querySelector ? root.querySelector("[data-priority-color-modal]") : null;
}

function getPriorityColorResetButtons(root) {
  return root?.querySelectorAll ? [...root.querySelectorAll("[data-priority-colors-reset]")] : [];
}

export function syncPriorityColorSettingUi(priorityColors, root = globalThis.document) {
  const colors = normalizePriorityColors(priorityColors);
  [...getPriorityColorInputs(root), ...getPriorityColorHexInputs(root)].forEach((input) => {
    input.value = colors[input.dataset.priorityColor] || TASK_PRIORITY_COLOR_HEX[input.dataset.priorityColor];
  });
  getPriorityColorOpenButtons(root).forEach((button) => {
    button.style.setProperty("--priority-color", colors[button.dataset.priorityColorOpen] || TASK_PRIORITY_COLOR_HEX[button.dataset.priorityColorOpen]);
  });
  return colors;
}

function renderPriorityColorPresets(root) {
  const documentRoot = root?.createElement ? root : root?.ownerDocument;
  if (!documentRoot?.createElement) {return;}
  getPriorityColorPresetContainers(root).forEach((container) => {
    const priority = container.dataset.priorityColorPresetContainer;
    let presetIndex = 0;
    const rows = PRIORITY_COLOR_PRESET_ROW_LENGTHS.map((rowLength, rowIndex) => {
      const row = documentRoot.createElement("div");
      row.className = "settings-theme-priority-preset-row";
      row.dataset.testSkedpal = `priority-color-preset-row-${rowIndex}`;
      PRIORITY_COLOR_PRESETS.slice(presetIndex, presetIndex += rowLength).forEach((preset) => {
        const button = documentRoot.createElement("button");
        button.type = "button";
        button.className = "settings-theme-priority-preset";
        button.dataset.priorityColorPreset = priority;
        button.dataset.priorityColorValue = preset.value;
        button.dataset.testSkedpal = `priority-color-preset-${priority}-${preset.id}`;
        button.style.setProperty("--priority-preset-color", preset.value);
        button.setAttribute("aria-label", `Set priority ${priority} to ${preset.label}`);
        button.title = preset.label;
        row.appendChild(button);
      });
      return row;
    });
    container.replaceChildren(...rows);
  });
}

function savePriorityColor(priority, value, persistSettingsSafely, root) {
  const colors = syncPriorityColorSettingUi({ ...state.settingsCache?.priorityColors, [priority]: value }, root);
  state.settingsCache = { ...state.settingsCache, priorityColors: colors };
  applyThemePreference(state.settingsCache.themeId, root, colors);
  persistSettingsSafely({ priorityColors: colors }, "Failed to save priority colors.");
}

function syncPriorityColorModalInputs(modal, value) {
  [...getPriorityColorInputs(modal), ...getPriorityColorHexInputs(modal)].forEach((input) => {
    input.value = value;
  });
}

function setPendingPriorityColor(value, root) {
  const modal = getPriorityColorModal(root);
  if (!modal || !/^#[0-9a-f]{6}$/i.test(value)) {return false;}
  modal.dataset.priorityColorPending = value.toLowerCase();
  syncPriorityColorModalInputs(modal, modal.dataset.priorityColorPending);
  return true;
}

function setPriorityColorModalState(priority, root) {
  const modal = getPriorityColorModal(root);
  if (!modal || !TASK_PRIORITY_COLOR_HEX[priority]) {return;}
  modal.dataset.priorityColor = priority;
  const title = modal.querySelector?.("[data-test-skedpal=\"priority-color-modal-title\"]");
  if (title) {title.textContent = `Priority ${SIX - Number(priority)}`;}
  [...getPriorityColorInputs(modal), ...getPriorityColorHexInputs(modal)].forEach((input) => {
    input.dataset.priorityColor = priority;
  });
  const presetContainer = getPriorityColorPresetContainers(modal)[0];
  if (presetContainer) {presetContainer.dataset.priorityColorPresetContainer = priority;}
  renderPriorityColorPresets(modal);
  syncPriorityColorSettingUi(state.settingsCache?.priorityColors, root);
  setPendingPriorityColor(normalizePriorityColors(state.settingsCache?.priorityColors)[priority], root);
  modal.classList.remove("hidden");
  modal.setAttribute("aria-hidden", "false");
}

function savePendingPriorityColor(persistSettingsSafely, root) {
  const modal = getPriorityColorModal(root);
  const priority = modal?.dataset.priorityColor;
  const value = modal?.dataset.priorityColorPending;
  if (!TASK_PRIORITY_COLOR_HEX[priority] || !/^#[0-9a-f]{6}$/i.test(value)) {return;}
  savePriorityColor(priority, value, persistSettingsSafely, root);
}

function handlePriorityColorModalAction(event, persistSettingsSafely, root) {
  const modalAction = event.target?.closest?.("[data-priority-color-modal-action]");
  if (modalAction?.dataset?.priorityColorModalAction !== undefined) {
    if (modalAction.dataset.priorityColorModalAction === "save") {
      savePendingPriorityColor(persistSettingsSafely, root);
    }
    hidePriorityColorModal(root);
    return true;
  }
  const closeButton = event.target?.closest?.("[data-priority-color-modal-close]");
  if (closeButton?.dataset?.priorityColorModalClose === undefined) {return false;}
  hidePriorityColorModal(root);
  return true;
}

function hidePriorityColorModal(root) {
  const modal = getPriorityColorModal(root);
  if (!modal) {return;}
  modal.classList.add("hidden");
  modal.setAttribute("aria-hidden", "true");
}

export function syncThemeSettingUi(themeId, root = globalThis.document) {
  const selectedTheme = getThemeOption(themeId);
  getThemeButtons(root).forEach((button) => {
    const isSelected = button.dataset.themeOption === selectedTheme.id;
    button.setAttribute("aria-pressed", isSelected ? "true" : "false");
  });
  syncThemeModeUi(selectedTheme.mode, root);
  return selectedTheme;
}

function syncThemeModeUi(mode, root = globalThis.document) {
  getThemeModeButtons(root).forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.themeModeOption === mode ? "true" : "false");
  });
  getThemeModeGroups(root).forEach((group) => {
    group.classList.toggle("hidden", group.dataset.themeModeGroup !== mode);
  });
}

export function applyThemePreference(themeId, root = globalThis.document, priorityColors = state.settingsCache?.priorityColors) {
  const theme = getThemeOption(themeId);
  applyTheme(root?.documentElement || null, theme.id, priorityColors);
  try {
    root?.defaultView?.localStorage?.setItem?.(THEME_BOOTSTRAP_STORAGE_KEY, theme.id);
  } catch {
    // Theme persistence in IndexedDB remains authoritative when storage is unavailable.
  }
  return theme;
}

export function initThemeSettings(persistSettingsSafely, root = globalThis.document) {
  getThemeButtons(root).forEach((button) => {
    const { vars } = getThemeOption(button.dataset.themeOption);
    button.style.setProperty("--theme-preview-page", vars["--color-slate-980"] ?? themeVars["--color-slate-980"]);
    button.style.setProperty("--theme-preview-panel", vars["--color-slate-800"] ?? themeVars["--color-slate-800"]);
    button.style.setProperty("--theme-preview-accent", vars["--color-lime-400"] ?? themeVars["--color-lime-400"]);
  });
  renderPriorityColorPresets(root);
  const selectedTheme = syncThemeSettingUi(state.settingsCache?.themeId, root);
  const priorityColors = syncPriorityColorSettingUi(state.settingsCache?.priorityColors, root);
  applyThemePreference(selectedTheme.id, root, priorityColors);
  if (!root?.addEventListener) {return () => {};}

  function handlePriorityColorClick(event) {
    const resetButton = event.target?.closest?.("[data-priority-colors-reset]");
    if (resetButton && getPriorityColorResetButtons(root).includes(resetButton)) {
      const priorityColors = {};
      syncPriorityColorSettingUi(priorityColors, root);
      state.settingsCache = { ...state.settingsCache, priorityColors };
      applyThemePreference(state.settingsCache.themeId, root, priorityColors);
      persistSettingsSafely({ priorityColors }, "Failed to reset priority colors.");
      return true;
    }
    if (handlePriorityColorModalAction(event, persistSettingsSafely, root)) {return true;}
    const preset = event.target?.closest?.("[data-priority-color-preset]");
    if (preset && getPriorityColorPresetButtons(root).includes(preset)) {
      if (!setPendingPriorityColor(preset.dataset.priorityColorValue, root)) {
        savePriorityColor(preset.dataset.priorityColorPreset, preset.dataset.priorityColorValue, persistSettingsSafely, root);
      }
      return true;
    }
    const priorityButton = event.target?.closest?.("[data-priority-color-open]");
    if (priorityButton && getPriorityColorOpenButtons(root).includes(priorityButton)) {
      setPriorityColorModalState(priorityButton.dataset.priorityColorOpen, root);
      return true;
    }
    return false;
  }

  function handleThemeOptionClick(event) {
    if (handlePriorityColorClick(event)) {return;}
    const modeButton = event.target?.closest?.("[data-theme-mode-option]");
    if (modeButton && getThemeModeButtons(root).includes(modeButton)) {
      syncThemeModeUi(modeButton.dataset.themeModeOption, root);
      return;
    }
    const button = event.target?.closest?.("[data-theme-option]");
    if (!button || !getThemeButtons(root).includes(button)) {return;}
    const theme = syncThemeSettingUi(button.dataset.themeOption, root);
    applyThemePreference(theme.id, root, state.settingsCache?.priorityColors);
    persistSettingsSafely(
      { themeId: theme.id },
      "Failed to save theme preference."
    );
  }

  function handlePriorityColorInput(event) {
    const input = event.target?.closest?.("[data-priority-color],[data-priority-color-hex]");
    if (!input || ![...getPriorityColorInputs(root), ...getPriorityColorHexInputs(root)].includes(input)) {return;}
    if (!/^#[0-9a-f]{6}$/i.test(input.value)) {return;}
    if (!setPendingPriorityColor(input.value, root)) {
      savePriorityColor(input.dataset.priorityColor, input.value, persistSettingsSafely, root);
    }
  }

  function handlePriorityColorKeydown(event) {
    if (event.key === "Escape" && !getPriorityColorModal(root)?.classList.contains("hidden")) {
      hidePriorityColorModal(root);
    }
  }

  root.addEventListener("click", handleThemeOptionClick);
  root.addEventListener("input", handlePriorityColorInput);
  root.addEventListener("keydown", handlePriorityColorKeydown);
  return () => {
    root.removeEventListener("click", handleThemeOptionClick);
    root.removeEventListener("input", handlePriorityColorInput);
    root.removeEventListener("keydown", handlePriorityColorKeydown);
  };
}
