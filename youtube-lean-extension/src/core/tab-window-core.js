(function () {
  "use strict";

  const constants = globalThis.YouTubeLeanConstants;

  function isSkedPalTab(tab) {
    return Boolean(
      tab
      && typeof tab.title === "string"
      && constants.skedPalTitlePattern.test(tab.title)
    );
  }

  function pickMostRecentlyAccessedTab(tabs) {
    return tabs.reduce((selectedTab, tab) => {
      if (!selectedTab) return tab;

      return Number(tab.lastAccessed) > Number(selectedTab.lastAccessed)
        ? tab
        : selectedTab;
    }, null);
  }

  function buildSkedPalTabMergePlan(tabs) {
    const skedPalTabs = [];
    const otherTabs = [];

    for (const tab of tabs) {
      if (!Number.isInteger(tab?.id) || !Number.isInteger(tab.windowId)) continue;

      if (isSkedPalTab(tab)) {
        skedPalTabs.push(tab);
      } else {
        otherTabs.push(tab);
      }
    }

    if (!skedPalTabs.length || !otherTabs.length) return null;

    const skedPalTab = pickMostRecentlyAccessedTab(skedPalTabs);
    const otherTab = pickMostRecentlyAccessedTab(otherTabs);
    const tabIdsToMove = tabs
      .filter((tab) => (
        Number.isInteger(tab?.id)
        && tab.windowId !== skedPalTab.windowId
      ))
      .map((tab) => tab.id);

    return {
      skedPalTabId: skedPalTab.id,
      otherTabId: otherTab.id,
      targetWindowId: skedPalTab.windowId,
      tabIdsToMove
    };
  }

  function buildSkedPalTabDeduplicationPlan(tabs) {
    const skedPalTabs = tabs.filter((tab) => (
      Number.isInteger(tab?.id)
      && Number.isInteger(tab.windowId)
      && isSkedPalTab(tab)
    ));
    const skedPalTab = pickMostRecentlyAccessedTab(skedPalTabs);

    if (!skedPalTab) return null;

    return {
      skedPalTabId: skedPalTab.id,
      duplicateSkedPalTabIds: skedPalTabs
        .filter((tab) => tab.id !== skedPalTab.id)
        .map((tab) => tab.id)
    };
  }

  function buildSkedPalTabSeparationPlan(tabs) {
    const skedPalTabs = [];
    const otherTabs = [];

    for (const tab of tabs) {
      if (!Number.isInteger(tab?.id) || !Number.isInteger(tab.windowId)) continue;

      if (isSkedPalTab(tab)) {
        skedPalTabs.push(tab);
      } else {
        otherTabs.push(tab);
      }
    }

    if (!skedPalTabs.length || !otherTabs.length) return null;

    const skedPalTab = pickMostRecentlyAccessedTab(skedPalTabs);
    const otherTab = pickMostRecentlyAccessedTab(otherTabs);

    return {
      skedPalTabId: skedPalTab.id,
      otherTabId: otherTab.id,
      skedPalWindowId: skedPalTab.windowId,
      otherWindowId: otherTab.windowId === skedPalTab.windowId ? null : otherTab.windowId,
      skedPalTabs,
      otherTabs
    };
  }

  globalThis.YouTubeLeanTabWindowCore = Object.freeze({
    isSkedPalTab,
    buildSkedPalTabDeduplicationPlan,
    buildSkedPalTabMergePlan,
    buildSkedPalTabSeparationPlan
  });
})();
