importScripts("core/constants.js", "core/tab-window-core.js");

const focusSkedPalCommand = "focus-skedpal-tab";
const focusOtherSkedPalCommand = "focus-other-skedpal-tab";

async function moveTabsToWindow(tabIds, windowId) {
  for (const tabId of tabIds) {
    await chrome.tabs.move(tabId, { windowId, index: -1 });
  }
}

async function focusSkedPalTab(command) {
  const normalWindows = await chrome.windows.getAll({ windowTypes: ["normal"] });
  const normalWindowIds = new Set(normalWindows.map((window) => window.id));
  const tabs = await chrome.tabs.query({});
  const normalTabs = tabs.filter((tab) => normalWindowIds.has(tab.windowId));
  const plan = globalThis.YouTubeLeanTabWindowCore.buildSkedPalTabMergePlan(normalTabs);

  if (!plan) {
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

function onCommand(command) {
  if (command !== focusSkedPalCommand && command !== focusOtherSkedPalCommand) return;

  return focusSkedPalTab(command).catch(onTabFocusError);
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
