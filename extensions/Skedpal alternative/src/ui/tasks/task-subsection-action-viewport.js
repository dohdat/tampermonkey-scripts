import { domRefs, SUBSECTION_ACTION_COUNT, TASK_VIEWPORT_ROW_BUFFER_PX } from "../constants.js";

let rows = new WeakMap();
let observer;
let root;

function mountActions(row) {
  if (row.mounted) {return;}
  row.actions.replaceChildren(...row.buildActions());
  row.mounted = true;
}

function releaseActions(row) {
  if (!row.mounted) {return;}
  row.actions.replaceChildren(...row.placeholders);
  row.mounted = false;
}

function handleEntries(entries) {
  for (const { target, isIntersecting } of entries) {
    const row = rows.get(target);
    if (!row) {continue;}
    row.inViewport = isIntersecting;
    if (isIntersecting) {
      mountActions(row);
    } else if (!target.contains(target.ownerDocument.activeElement)) {
      releaseActions(row);
    }
  }
}

function findFocusedRow(event) {
  const title = event.target.closest?.('[data-test-skedpal="subsection-title"]');
  return title && rows.get(title);
}

function handleFocusIn(event) {
  const row = findFocusedRow(event);
  if (row) {mountActions(row);}
}

function handleFocusOut(event) {
  const row = findFocusedRow(event);
  if (row && !row.inViewport && !row.title.contains(event.relatedTarget)) {releaseActions(row);}
}

export function registerSubsectionActionViewport(title, actions, buildActions) {
  if (!domRefs.taskList?.addEventListener || typeof IntersectionObserver !== "function") {
    buildActions().forEach((button) => actions.appendChild(button));
    return;
  }
  if (!observer) {
    root = domRefs.taskList;
    observer = new IntersectionObserver(handleEntries, { rootMargin: `${TASK_VIEWPORT_ROW_BUFFER_PX}px 0px` });
    root.addEventListener("focusin", handleFocusIn);
    root.addEventListener("focusout", handleFocusOut);
  }
  // Keep the same flex slots so narrow headers wrap consistently as the buttons mount.
  const placeholders = Array.from({ length: SUBSECTION_ACTION_COUNT }, () => {
    const slot = title.ownerDocument.createElement("span");
    slot.setAttribute("data-test-skedpal", "subsection-action-placeholder");
    return slot;
  });
  actions.replaceChildren(...placeholders);
  rows.set(title, { title, actions, placeholders, buildActions, mounted: false, inViewport: false });
  observer.observe(title);
}

export function destroySubsectionActionViewport() {
  observer?.disconnect();
  root?.removeEventListener("focusin", handleFocusIn);
  root?.removeEventListener("focusout", handleFocusOut);
  observer = null;
  root = null;
  rows = new WeakMap();
}
