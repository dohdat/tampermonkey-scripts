import { TWO } from "../constants.js";
import { getTaskLinkItems, isTaskOpenAllLinksEnabled, normalizeTaskLinkHref } from "./task-links.js";

const taskLinkGroups = new WeakMap();
const GROUP_SELECTOR = "[data-task-link-group]";
const GROUP_LINK_LABEL = "Open all task links";

export function getTaskLinkTabUrls(items) {
  const urls = new Set();
  for (const item of items) {
    const url = URL.parse(normalizeTaskLinkHref(item.url));
    if (url && url.protocol !== "javascript:") {urls.add(url.href);}
  }
  return Array.from(urls);
}

export function getEnabledTaskLinkGroup(task) {
  if (!isTaskOpenAllLinksEnabled(task?.openAllLinks)) {return [];}
  const urls = getTaskLinkTabUrls(getTaskLinkItems(task));
  return urls.length >= TWO ? urls : [];
}

export function markTaskLinkGroup(node, urls) {
  if (urls.length < TWO) {return;}
  node.setAttribute("data-task-link-group", "true");
  taskLinkGroups.set(node, urls);
  const anchors = node.tagName === "A" ? [node] : node.querySelectorAll?.("a") || [];
  for (const anchor of anchors) {
    anchor.setAttribute("aria-label", GROUP_LINK_LABEL);
    anchor.setAttribute("data-skedpal-tooltip", GROUP_LINK_LABEL);
  }
}

function handleTaskLinkGroupClick(event) {
  if (event.defaultPrevented) {return;}
  const anchor = event.target?.closest?.("a");
  const group = anchor?.closest?.(GROUP_SELECTOR);
  const urls = taskLinkGroups.get(group);
  const tabs = globalThis.chrome?.tabs;
  if (!urls || !tabs?.create) {return;}
  event.preventDefault();
  event.stopPropagation();
  void Promise.allSettled(urls.map(async (url) => tabs.create({ url, active: false }))).then((results) => {
    for (const result of results) {
      if (result.status === "rejected") {
        console.warn("Failed to open a task link.", result.reason);
      }
    }
  });
}

export function setupTaskLinkOpening(root = document) {
  root.addEventListener("click", handleTaskLinkGroupClick, true);
  return () => root.removeEventListener("click", handleTaskLinkGroupClick, true);
}
