importScripts("core/constants.js", "core/tab-window-core.js");

const tabSeparationCommand = "separate-skedpal-tabs";

async function moveTabsToWindow(tabIds, windowId) {
  for (const tabId of tabIds) {
    await chrome.tabs.move(tabId, { windowId, index: -1 });
  }
}

async function separateSkedPalTabs() {
  const normalWindows = await chrome.windows.getAll({ windowTypes: ["normal"] });
  const normalWindowIds = new Set(normalWindows.map((window) => window.id));
  const tabs = await chrome.tabs.query({});
  const normalTabs = tabs.filter((tab) => normalWindowIds.has(tab.windowId));
  const plan = globalThis.YouTubeLeanTabWindowCore.buildTabSeparationPlan(normalTabs);

  if (!plan) {
    console.warn("YouTube Lean: no SkedPal and non-SkedPal tabs were available to separate.");
    return;
  }

  const skedPalTab = normalTabs.find((tab) => tab.id === plan.skedPalTabIds[0]);
  const otherTab = normalTabs.find((tab) => (
    plan.otherTabIds.includes(tab.id) && tab.windowId !== skedPalTab.windowId
  ));
  const otherTargetTabId = otherTab?.id ?? plan.otherTabIds[0];
  const otherWindowId = otherTab
    ? otherTab.windowId
    : (await chrome.windows.create({ tabId: otherTargetTabId, focused: false })).id;

  await moveTabsToWindow(plan.skedPalTabIds.slice(1), skedPalTab.windowId);
  await moveTabsToWindow(
    plan.otherTabIds.filter((tabId) => tabId !== otherTargetTabId),
    otherWindowId
  );
}

function onCommand(command) {
  if (command !== tabSeparationCommand) return;

  return separateSkedPalTabs().catch(onTabSeparationError);
}

function onTabSeparationError(error) {
  console.error("YouTube Lean: could not separate SkedPal tabs.", error);
}

function registerCommandListener() {
  chrome.commands.onCommand.addListener(onCommand);

  return () => {
    chrome.commands.onCommand.removeListener(onCommand);
  };
}

registerCommandListener();
