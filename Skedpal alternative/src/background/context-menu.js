import {
  CREATE_TASK_MENU_ID,
  CREATE_TASK_QUICK_MENU_ID,
  CREATE_TASK_MENU_TITLE,
  CREATE_TASK_QUICK_MENU_TITLE,
  CREATE_TASK_OVERLAY_SCRIPT,
  ONLINE_NOTEPAD_URL,
  OPEN_NOTEPAD_MENU_ID,
  OPEN_NOTEPAD_MENU_TITLE,
  SPLIT_VIEW_ID_NONE
} from "../constants.js";
import { getNotepadAutoOpenPageUrl } from "../core/notepad-auto-open.js";
import { getSettings } from "../data/db.js";
import { quickCreateTask } from "./quick-create-task.js";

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
  if (info.linkText) {return info.linkText;}
  if (pageTitle) {return pageTitle;}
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
      id: CREATE_TASK_QUICK_MENU_ID,
      title: CREATE_TASK_QUICK_MENU_TITLE,
      contexts: ["page", "selection", "link"]
    });
    chrome.contextMenus.create({
      id: CREATE_TASK_MENU_ID,
      title: CREATE_TASK_MENU_TITLE,
      contexts: ["page", "selection", "link"]
    });
    chrome.contextMenus.create({
      id: OPEN_NOTEPAD_MENU_ID,
      title: OPEN_NOTEPAD_MENU_TITLE,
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

function normalizeLinkText(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

export function findLinkTextInPage(linkUrl) {
  if (!linkUrl || typeof document === "undefined") {return "";}
  const normalizeText = (text) => String(text || "").replace(/\s+/g, " ").trim();
  const links = Array.from(document.querySelectorAll?.("a[href]") || []);
  const match = links.find((link) => {
    const href = link.href || link.getAttribute?.("href") || "";
    if (href === linkUrl) {return true;}
    try {
      return new URL(href, document.baseURI).href === linkUrl;
    } catch {
      return false;
    }
  });
  if (!match) {return "";}
  return (
    normalizeText(match.innerText) ||
    normalizeText(match.textContent) ||
    normalizeText(match.getAttribute?.("aria-label")) ||
    normalizeText(match.getAttribute?.("title"))
  );
}

async function resolveLinkTextFromPage(tabId, linkUrl) {
  if (typeof tabId !== "number" || !linkUrl || !chrome.scripting?.executeScript) {return "";}
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: findLinkTextInPage,
      args: [linkUrl]
    });
    return normalizeLinkText(result?.result);
  } catch {
    return "";
  }
}

async function resolveCreateTaskInfo(info, tabId) {
  if (!info?.linkUrl || info.linkText) {return info || {};}
  const linkText = await resolveLinkTextFromPage(tabId, info.linkUrl);
  return linkText ? { ...info, linkText } : info;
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

function isCreateTaskMenuItem(menuItemId) {
  return menuItemId === CREATE_TASK_MENU_ID || menuItemId === CREATE_TASK_QUICK_MENU_ID;
}

function canOpenSplitView(tab) {
  return typeof tab?.id === "number" && (tab.splitViewId ?? SPLIT_VIEW_ID_NONE) === SPLIT_VIEW_ID_NONE;
}

function createNotepadTab(createProperties) {
  if (!chrome.tabs?.create) {return Promise.resolve();}
  return Promise.resolve(chrome.tabs.create(createProperties));
}

export async function openNotepadInSplitView(tab, notepadUrl = ONLINE_NOTEPAD_URL) {
  if (canOpenSplitView(tab)) {
    const splitProperties = {
      url: notepadUrl,
      splitWithTabId: tab.id
    };
    if (typeof tab.windowId === "number") {
      splitProperties.windowId = tab.windowId;
    }
    try {
      await createNotepadTab(splitProperties);
      return;
    } catch (error) {
      console.warn("Failed to open Online Notepad in split view; opening a regular tab instead.", error);
    }
  }
  await createNotepadTab({ url: notepadUrl });
}

export async function getConfiguredNotepadPageUrl(getSettingsFn = getSettings) {
  try {
    return getNotepadAutoOpenPageUrl(await getSettingsFn());
  } catch (error) {
    console.warn("Failed to load the configured Notepad page URL.", error);
    return ONLINE_NOTEPAD_URL;
  }
}

function showQuickCreateNotification(task) {
  if (!chrome.notifications?.create) {return;}
  chrome.notifications.create({
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon48.png"),
    title: "Task created",
    message: task?.title || "Quick task saved."
  });
}

export async function handleContextMenuClick(info, tab, options = {}) {
  if (info.menuItemId === OPEN_NOTEPAD_MENU_ID) {
    await openNotepadInSplitView(tab, await getConfiguredNotepadPageUrl(options.getSettingsFn));
    return;
  }
  if (!isCreateTaskMenuItem(info.menuItemId)) {return;}
  const baseUrl = chrome.runtime.getURL("pages/index.html");
  const tabId = tab?.id ?? info?.tabId;
  const createTaskInfo = await resolveCreateTaskInfo(info, tabId);
  const pageTitle = createTaskInfo.selectionText || createTaskInfo.linkText
    ? ""
    : await resolvePageTitle(createTaskInfo, tab);
  if (info.menuItemId === CREATE_TASK_QUICK_MENU_ID) {
    const title = resolveCreateTaskTitle(createTaskInfo, pageTitle);
    const link = resolveCreateTaskLink(createTaskInfo);
    try {
      const quickCreateTaskFn = options.quickCreateTaskFn || quickCreateTask;
      const task = await quickCreateTaskFn({ title, link });
      showQuickCreateNotification(task);
    } catch (error) {
      console.warn("Failed to quick create task.", error);
    }
    return;
  }
  const createTaskUrl = buildCreateTaskUrl(createTaskInfo, baseUrl, pageTitle);
  const opened = await openCreateTaskOverlay(tabId, createTaskUrl);
  if (!opened) {
    chrome.tabs.create({ url: createTaskUrl });
  }
}
