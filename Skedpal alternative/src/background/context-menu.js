import {
  CREATE_TASK_MENU_ID,
  CREATE_TASK_OVERLAY_SCRIPT
} from "../constants.js";

const URL_PATTERN = /https?:\/\/[^\s]+/i;

export function extractUrlFromText(text) {
  const match = String(text || "").match(URL_PATTERN);
  return match ? match[0] : "";
}

function buildTitleFromUrl(rawUrl) {
  if (!rawUrl) {return "";}
  try {
    const url = new URL(rawUrl);
    const trimmedPath = url.pathname.replace(/\/$/, "");
    const base = trimmedPath ? trimmedPath.split("/").pop() : "";
    const title = decodeURIComponent(base || url.hostname || rawUrl);
    return title || rawUrl;
  } catch {
    return rawUrl;
  }
}

function resolveCreateTaskLink(info) {
  return (
    info.linkUrl ||
    extractUrlFromText(info.selectionText) ||
    info.pageUrl ||
    ""
  );
}

function resolveCreateTaskTitle(info, pageTitle) {
  if (info.selectionText) {return info.selectionText;}
  if (pageTitle) {return pageTitle;}
  if (info.linkText) {return info.linkText;}
  return buildTitleFromUrl(info.linkUrl || info.pageUrl || "");
}

export function buildCreateTaskUrl(info = {}, baseUrl = "", pageTitle = "") {
  const url = new URL(baseUrl);
  url.searchParams.set("newTask", "1");
  const title = resolveCreateTaskTitle(info, pageTitle);
  const link = resolveCreateTaskLink(info);
  if (title) {
    url.searchParams.set("title", title);
  }
  if (link) {
    url.searchParams.set("url", link);
  }
  return url.toString();
}

export function ensureContextMenu() {
  if (!chrome.contextMenus?.create) {return;}
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CREATE_TASK_MENU_ID,
      title: "Create task",
      contexts: ["page", "selection", "link"]
    });
  });
}

function getTabTitle(tabId) {
  return new Promise((resolve) => {
    if (!chrome.tabs?.get) {
      resolve("");
      return;
    }
    chrome.tabs.get(tabId, (tab) => {
      resolve(tab?.title || "");
    });
  });
}

async function resolvePageTitle(info, tab) {
  if (tab?.title) {return tab.title;}
  const tabId = info?.tabId;
  if (typeof tabId !== "number") {return "";}
  return getTabTitle(tabId);
}

async function openCreateTaskOverlay(tabId, createTaskUrl) {
  if (!chrome.scripting?.executeScript) {return false;}
  if (typeof tabId !== "number") {return false;}
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: [CREATE_TASK_OVERLAY_SCRIPT]
    });
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: openSkedpalCreateTaskOverlayInPage,
      args: [createTaskUrl]
    });
    return Boolean(result?.result);
  } catch (error) {
    console.warn("Failed to open create task overlay.", error);
    return false;
  }
}

export function openSkedpalCreateTaskOverlayInPage(url) {
  if (typeof window.skedpalCreateTaskOverlayOpen !== "function") {return false;}
  return window.skedpalCreateTaskOverlayOpen(url);
}

export async function handleContextMenuClick(info, tab) {
  if (info.menuItemId !== CREATE_TASK_MENU_ID) {return;}
  const baseUrl = chrome.runtime.getURL("pages/index.html");
  const pageTitle = await resolvePageTitle(info, tab);
  const createTaskUrl = buildCreateTaskUrl(info, baseUrl, pageTitle);
  const tabId = tab?.id ?? info?.tabId;
  const opened = await openCreateTaskOverlay(tabId, createTaskUrl);
  if (!opened) {
    chrome.tabs.create({ url: createTaskUrl });
  }
}
