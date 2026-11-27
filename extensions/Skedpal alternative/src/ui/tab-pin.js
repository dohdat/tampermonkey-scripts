const PIN_TAB_PARAM = "pinTab";

export function shouldPinCurrentTabFromUrl(url = globalThis.location?.href) {
  if (!url) {return false;}

  try {
    return new URL(url).searchParams.get(PIN_TAB_PARAM) === "1";
  } catch {
    return false;
  }
}

export function clearPinCurrentTabParam(win = globalThis.window) {
  if (!win?.location?.href || !win?.history?.replaceState) {return false;}

  const url = new URL(win.location.href);
  if (!url.searchParams.has(PIN_TAB_PARAM)) {return false;}

  url.searchParams.delete(PIN_TAB_PARAM);
  win.history.replaceState({}, "", url.toString());
  return true;
}

export function pinCurrentExtensionTab(chromeApi = globalThis.chrome) {
  if (
    !chromeApi?.tabs ||
    typeof chromeApi.tabs.getCurrent !== "function" ||
    typeof chromeApi.tabs.update !== "function"
  ) {
    return false;
  }

  chromeApi.tabs.getCurrent((tab) => {
    if (chromeApi.runtime?.lastError || !tab?.id) {return;}
    chromeApi.tabs.update(tab.id, { pinned: true }, () => {
      void chromeApi.runtime?.lastError;
    });
  });
  return true;
}

export function pinCurrentExtensionTabFromUrl(win = globalThis.window, chromeApi = globalThis.chrome) {
  if (!shouldPinCurrentTabFromUrl(win?.location?.href)) {return false;}

  const pinRequested = pinCurrentExtensionTab(chromeApi);
  clearPinCurrentTabParam(win);
  return pinRequested;
}
