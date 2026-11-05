export function findExtensionWindow(windows, extensionPageUrl) {
  return windows.find((windowInfo) =>
    windowInfo.tabs?.some((tab) => tab.url === extensionPageUrl)
  ) || null;
}
