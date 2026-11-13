importScripts("core/constants.js", "core/tab-window-core.js");

const focusSkedPalCommand = "focus-skedpal-tab";
const focusOtherSkedPalCommand = "focus-other-skedpal-tab";
const focusSkedPalWindowCommand = "focus-skedpal-window";
const focusOtherSkedPalWindowCommand = "focus-other-skedpal-window";

async function moveTabsToWindow(tabIds, windowId) {
  for (const tabId of tabIds) {
    await chrome.tabs.move(tabId, { windowId, index: -1 });
  }
}

async function getNormalTabs() {
  const normalWindows = await chrome.windows.getAll({ windowTypes: ["normal"] });
  const normalWindowIds = new Set(normalWindows.map((window) => window.id));
  const tabs = await chrome.tabs.query({});
  return tabs.filter((tab) => normalWindowIds.has(tab.windowId));
}

async function removeDuplicateSkedPalTabs(tabs) {
  const plan = globalThis.YouTubeLeanTabWindowCore.buildSkedPalTabDeduplicationPlan(tabs);
  if (!plan?.duplicateSkedPalTabIds.length) return plan;

  await chrome.tabs.remove(plan.duplicateSkedPalTabIds);
  return plan;
}

async function focusOnlySkedPalTab(command, tabs) {
  if (command !== focusSkedPalCommand && command !== focusSkedPalWindowCommand) return false;

  const plan = globalThis.YouTubeLeanTabWindowCore.buildSkedPalTabDeduplicationPlan(tabs);
  if (!plan) return false;

  const skedPalTab = tabs.find((tab) => tab.id === plan.skedPalTabId);
  await chrome.windows.update(skedPalTab.windowId, { focused: true });
  await chrome.tabs.update(skedPalTab.id, { active: true });
  return true;
}

async function focusSkedPalTab(command) {
  let normalTabs = await getNormalTabs();
  const deduplicationPlan = await removeDuplicateSkedPalTabs(normalTabs);
  if (deduplicationPlan?.duplicateSkedPalTabIds.length) normalTabs = await getNormalTabs();
  const plan = globalThis.YouTubeLeanTabWindowCore.buildSkedPalTabMergePlan(normalTabs);

  if (!plan) {
    if (await focusOnlySkedPalTab(command, normalTabs)) return;
    console.warn("YouTube Lean: no SkedPal and non-SkedPal tabs were available to focus.");
    return;
  }

  await moveTabsToWindow(plan.tabIdsToMove, plan.targetWindowId);
  await chrome.windows.update(plan.targetWindowId, { focused: true });
  await chrome.tabs.update(
    command === focusSkedPalCommand ? plan.skedPalTabId : plan.otherTabId,
    { active: true }
  );
}

async function moveTabsToSeparateWindow(tabs, windowId, skippedTabId) {
  for (const tab of tabs) {
    if (tab.id === skippedTabId || tab.windowId === windowId) continue;

    await chrome.tabs.move(tab.id, { windowId, index: -1 });
  }
}

async function focusSkedPalWindow(command) {
  let normalTabs = await getNormalTabs();
  const deduplicationPlan = await removeDuplicateSkedPalTabs(normalTabs);
  if (deduplicationPlan?.duplicateSkedPalTabIds.length) normalTabs = await getNormalTabs();
  const plan = globalThis.YouTubeLeanTabWindowCore.buildSkedPalTabSeparationPlan(normalTabs);

  if (!plan) {
    if (await focusOnlySkedPalTab(command, normalTabs)) return;
    console.warn("YouTube Lean: no SkedPal and non-SkedPal tabs were available to separate.");
    return;
  }

  let otherWindowId = plan.otherWindowId;
  let detachedOtherTabId = null;
  if (!otherWindowId) {
    const otherWindow = await chrome.windows.create({ tabId: plan.otherTabId, focused: false });
    otherWindowId = otherWindow.id;
    detachedOtherTabId = plan.otherTabId;
  }

  await moveTabsToSeparateWindow(plan.skedPalTabs, plan.skedPalWindowId);
  await moveTabsToSeparateWindow(plan.otherTabs, otherWindowId, detachedOtherTabId);

  const focusSkedPal = command === focusSkedPalWindowCommand;
  await chrome.windows.update(
    focusSkedPal ? plan.skedPalWindowId : otherWindowId,
    { focused: true }
  );
  await chrome.tabs.update(
    focusSkedPal ? plan.skedPalTabId : plan.otherTabId,
    { active: true }
  );
}

function onCommand(command) {
  if (command === focusSkedPalCommand || command === focusOtherSkedPalCommand) {
    return focusSkedPalTab(command).catch(onTabFocusError);
  }

  if (command === focusSkedPalWindowCommand || command === focusOtherSkedPalWindowCommand) {
    return focusSkedPalWindow(command).catch(onTabFocusError);
  }
}

function onTabFocusError(error) {
  console.error("YouTube Lean: could not focus the requested SkedPal tab.", error);
}

function registerCommandListener() {
  chrome.commands.onCommand.addListener(onCommand);

  return () => {
    chrome.commands.onCommand.removeListener(onCommand);
  };
}

registerCommandListener();
