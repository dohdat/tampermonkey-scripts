import { TASK_DETAILS_REVEAL_MS } from "../constants.js";
import { areAnimationsEnabled } from "../theme.js";
import { TASK_NOTES_ATTACHMENT_IMAGE_SELECTOR } from "./task-notes-constants.js";

function slideDetailsOpen(details) {
  const height = details.getBoundingClientRect().height;
  const { marginTop, paddingTop, paddingBottom, borderTopWidth, borderBottomWidth } =
    details.ownerDocument.defaultView.getComputedStyle(details);
  details.dataset.taskDetailsRevealing = "";
  const animation = details.animate([
    { height: "0px", marginTop: "0px", paddingTop: "0px", paddingBottom: "0px", borderTopWidth: "0px", borderBottomWidth: "0px" },
    { height: `${height}px`, marginTop, paddingTop, paddingBottom, borderTopWidth, borderBottomWidth }
  ], { duration: TASK_DETAILS_REVEAL_MS, easing: "ease-out" });
  const cleanup = () => {delete details.dataset.taskDetailsRevealing;};
  void animation.finished.then(cleanup, cleanup);
}

export function revealTaskDetailsWhenReady(details, ready, enabled) {
  if (!enabled || !ready || typeof details.animate !== "function" || !areAnimationsEnabled() ||
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {return;}
  details.dataset.taskDetailsLayoutPending = "";
  details.inert = true;
  void ready.then(() => {
    if (!details.isConnected) {return;}
    delete details.dataset.taskDetailsLayoutPending;
    details.inert = false;
    if (details.querySelector(TASK_NOTES_ATTACHMENT_IMAGE_SELECTOR)) {
      slideDetailsOpen(details);
    }
  });
}
