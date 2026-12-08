import { areAnimationsEnabled } from "../theme.js";
import { TASK_DETAILS_LAYOUT_PENDING_ATTR, TASK_DETAILS_REVEALING_ATTR, TASK_DETAILS_REVEAL_MS } from "./task-notes-constants.js";

function revealDetails(details) {
  if (!details.isConnected) {return;}
  details.removeAttribute(TASK_DETAILS_LAYOUT_PENDING_ATTR);
  details.inert = false;
  if (typeof details.animate !== "function" || !areAnimationsEnabled() ||
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {return;}

  const height = details.getBoundingClientRect().height;
  const { marginTop, paddingTop, paddingBottom, borderTopWidth, borderBottomWidth } =
    details.ownerDocument.defaultView.getComputedStyle(details);
  details.setAttribute(TASK_DETAILS_REVEALING_ATTR, "");
  const animation = details.animate([
    { height: "0px", marginTop: "0px", paddingTop: "0px", paddingBottom: "0px", borderTopWidth: "0px", borderBottomWidth: "0px" },
    { height: `${height}px`, marginTop, paddingTop, paddingBottom, borderTopWidth, borderBottomWidth }
  ], { duration: TASK_DETAILS_REVEAL_MS, easing: "ease-out" });
  const cleanup = () => details.removeAttribute(TASK_DETAILS_REVEALING_ATTR);
  void animation.finished.then(cleanup, cleanup);
}

export function revealTaskDetailsWhenReady(details, whenLayoutReady, enabled) {
  if (!enabled || !whenLayoutReady) {return;}
  details.setAttribute(TASK_DETAILS_LAYOUT_PENDING_ATTR, "");
  details.inert = true;
  const reveal = () => revealDetails(details);
  void whenLayoutReady().then(reveal, reveal);
}
