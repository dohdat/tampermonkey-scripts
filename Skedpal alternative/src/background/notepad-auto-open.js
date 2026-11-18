import { getSettings } from "../data/db.js";
import {
  getNotepadAutoOpenPageUrl,
  isNotepadAutoOpenPageUrl,
  matchesNotepadAutoOpenUrl,
  NOTEPAD_AUTO_OPEN_URL_PATTERNS_SETTINGS_KEY
} from "../core/notepad-auto-open.js";
import { openNotepadInSplitView } from "./context-menu.js";

export function shouldAutoOpenNotepadForUrl(url, settings = {}) {
  const targetUrl = String(url || "").trim();
  return Boolean(
    targetUrl &&
    !isNotepadAutoOpenPageUrl(targetUrl, settings) &&
    matchesNotepadAutoOpenUrl(
      targetUrl,
      settings[NOTEPAD_AUTO_OPEN_URL_PATTERNS_SETTINGS_KEY]
    )
  );
}

export function createNotepadAutoOpenTabUpdatedHandler(options = {}) {
  const getSettingsFn = options.getSettingsFn || getSettings;
  const openNotepadFn = options.openNotepadFn || openNotepadInSplitView;
  return async (_tabId, changeInfo, tab) => {
    const url = changeInfo?.url;
    if (!url) {return false;}
    try {
      const settings = await getSettingsFn();
      if (!shouldAutoOpenNotepadForUrl(url, settings)) {return false;}
      await openNotepadFn(tab, getNotepadAutoOpenPageUrl(settings));
      return true;
    } catch (error) {
      console.warn("Failed to auto-open Online Notepad.", error);
      return false;
    }
  };
}

export function registerNotepadAutoOpenTabUpdated(options = {}) {
  const tabsApi = options.tabsApi || globalThis.chrome?.tabs;
  if (!tabsApi?.onUpdated?.addListener) {return () => {};}
  const handler = options.handler || createNotepadAutoOpenTabUpdatedHandler(options);
  tabsApi.onUpdated.addListener(handler);
  return () => {
    tabsApi.onUpdated.removeListener?.(handler);
  };
}
