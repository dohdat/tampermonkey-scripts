import { domRefs, SUBSECTION_ACTION_COUNT, TASK_VIEWPORT_ROW_BUFFER_PX } from "../constants.js";

let rows = new WeakMap();
let observer;
let root;

function mountActions(row) {
  row.actions.replaceChildren(...row.buildActions());
  // Keep visited headers ready for reverse scrolling and keyboard navigation.
  rows.delete(row.title);
  observer.unobserve(row.title);
}

function handleEntries(entries) {
  for (const { target, isIntersecting } of entries) {
    const row = rows.get(target);
    if (row && isIntersecting) {mountActions(row);}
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

export function registerSubsectionActionViewport(title, actions, buildActions) {
  if (!domRefs.taskList?.addEventListener || typeof IntersectionObserver !== "function") {
    buildActions().forEach((button) => actions.appendChild(button));
    return;
  }
  if (!observer) {
    root = domRefs.taskList;
    observer = new IntersectionObserver(handleEntries, { rootMargin: `${TASK_VIEWPORT_ROW_BUFFER_PX}px 0px` });
    root.addEventListener("focusin", handleFocusIn);
  }
  // Keep the same flex slots so narrow headers wrap consistently as the buttons mount.
  const placeholders = Array.from({ length: SUBSECTION_ACTION_COUNT }, () => {
    const slot = title.ownerDocument.createElement("span");
    slot.setAttribute("data-test-skedpal", "subsection-action-placeholder");
    return slot;
  });
  actions.replaceChildren(...placeholders);
  rows.set(title, { title, actions, buildActions });
  observer.observe(title);
}

export function destroySubsectionActionViewport() {
  observer?.disconnect();
  root?.removeEventListener("focusin", handleFocusIn);
  observer = null;
  root = null;
  rows = new WeakMap();
}
