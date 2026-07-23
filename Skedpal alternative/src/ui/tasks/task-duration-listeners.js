import { setupMinutesFieldControls } from "../duration-stepper.js";
import { parseMinutesInputValue, setMinutesInputValue } from "../duration-utils.js";
import { linkIconSvg } from "../constants.js";

const SYNC_ENABLED_VALUE = "true";
const SYNC_DISABLED_VALUE = "false";
const SYNC_CONNECTED_LABEL = "Disconnect duration and minimum block length";
const SYNC_DISCONNECTED_LABEL = "Connect duration and minimum block length";
const SYNC_CONNECTED_TOOLTIP = "Linked";
const SYNC_DISCONNECTED_TOOLTIP = "Unlinked";
const disconnectedLinkIconSvg = `<svg aria-hidden="true" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8.2 12.2 7 13.4a3 3 0 0 1-4.2-4.2l1.4-1.4"></path><path d="M11.8 7.8 13 6.6a3 3 0 0 1 4.2 4.2l-1.4 1.4"></path><path d="M8.6 11.4 11.4 8.6"></path><path d="M4 4l12 12"></path></svg>`;

function syncTaskMinBlockBound(durationInput, minBlockInput) {
  const durationMin = parseMinutesInputValue(durationInput?.value);
  const minBlockMin = parseMinutesInputValue(minBlockInput?.value);
  if (!Number.isFinite(durationMin) || !Number.isFinite(minBlockMin)) {return;}
  if (minBlockMin <= durationMin) {return;}
  setMinutesInputValue(minBlockInput, durationMin);
}

function syncTaskDurationPair(durationInput, minBlockInput, sourceInput) {
  const sourceMinutes = parseMinutesInputValue(sourceInput?.value);
  if (!Number.isFinite(sourceMinutes) || sourceMinutes <= 0) {return;}
  const targetInput = sourceInput === minBlockInput ? durationInput : minBlockInput;
  setMinutesInputValue(targetInput, sourceMinutes);
}

function isSyncEnabled(syncButton) {
  return syncButton?.getAttribute?.("aria-pressed") === SYNC_ENABLED_VALUE;
}

export function setTaskDurationSyncButtonState(syncButton, isPressed) {
  if (!syncButton) {return;}
  const icon = syncButton?.querySelector?.("[data-test-skedpal='task-duration-sync-icon']");
  const nextLabel = isPressed ? SYNC_CONNECTED_LABEL : SYNC_DISCONNECTED_LABEL;
  const nextTooltip = isPressed ? SYNC_CONNECTED_TOOLTIP : SYNC_DISCONNECTED_TOOLTIP;
  syncButton.setAttribute("aria-pressed", isPressed ? SYNC_ENABLED_VALUE : SYNC_DISABLED_VALUE);
  syncButton.setAttribute("aria-label", nextLabel);
  syncButton.setAttribute("data-skedpal-tooltip", nextTooltip);
  if (syncButton.dataset) {
    syncButton.dataset.syncState = isPressed ? "connected" : "disconnected";
  }
  if (icon) {
    icon.innerHTML = isPressed ? linkIconSvg : disconnectedLinkIconSvg;
  }
}

export function setupTaskDurationControls({
  durationInput,
  durationIncreaseBtn,
  durationDecreaseBtn,
  minBlockInput,
  minBlockIncreaseBtn,
  minBlockDecreaseBtn,
  syncButton,
  enforceMinBlockBound = true,
  allowBlank = false,
  onSyncToggle
} = {}) {
  const cleanupFns = [];

  function syncDurationValues(sourceInput) {
    if (isSyncEnabled(syncButton)) {
      syncTaskDurationPair(durationInput, minBlockInput, sourceInput || durationInput);
      return;
    }
    if (!enforceMinBlockBound) {return;}
    syncTaskMinBlockBound(durationInput, minBlockInput);
  }

  function handleSyncButtonClick(event) {
    event?.preventDefault?.();
    const nextSyncEnabled = !isSyncEnabled(syncButton);
    setTaskDurationSyncButtonState(syncButton, nextSyncEnabled);
    onSyncToggle?.(nextSyncEnabled);
    syncDurationValues(durationInput);
  }

  setTaskDurationSyncButtonState(syncButton, isSyncEnabled(syncButton));
  if (syncButton) {
    syncButton.addEventListener("click", handleSyncButtonClick);
    cleanupFns.push(() => syncButton.removeEventListener("click", handleSyncButtonClick));
  }

  cleanupFns.push(
    setupMinutesFieldControls({
      input: durationInput,
      increaseBtn: durationIncreaseBtn,
      decreaseBtn: durationDecreaseBtn,
      allowBlank,
      onChange: syncDurationValues
    })
  );
  cleanupFns.push(
    setupMinutesFieldControls({
      input: minBlockInput,
      increaseBtn: minBlockIncreaseBtn,
      decreaseBtn: minBlockDecreaseBtn,
      allowBlank,
      onChange: syncDurationValues
    })
  );
  return () => {
    cleanupFns.forEach((cleanup) => cleanup());
  };
}
