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

  function buildTabSeparationPlan(tabs) {
    const skedPalTabIds = [];
    const otherTabIds = [];

    for (const tab of tabs) {
      if (!Number.isInteger(tab?.id)) continue;

      if (isSkedPalTab(tab)) {
        skedPalTabIds.push(tab.id);
      } else {
        otherTabIds.push(tab.id);
      }
    }

    if (!skedPalTabIds.length || !otherTabIds.length) return null;

    return { skedPalTabIds, otherTabIds };
  }

  globalThis.YouTubeLeanTabWindowCore = Object.freeze({
    isSkedPalTab,
    buildTabSeparationPlan
  });
})();
