export function initModalScrollbar(doc) {
  const view = doc.defaultView;
  const root = doc.documentElement;
  if (!view || !root) {return { sync() {}, cleanup() {} };}

  let scrollbar = null;
  const resizeObserver = typeof view.ResizeObserver === "function"
    ? new view.ResizeObserver(updateScrollbar)
    : null;

  function updateScrollbar() {
    if (!scrollbar) {return;}
    scrollbar.style.inlineSize = `${view.innerWidth}px`;
    root.style.setProperty("--modal-scrollbar-gutter", `${view.innerWidth - scrollbar.clientWidth}px`);
    scrollbar.style.setProperty("--modal-scroll-height", `${root.scrollHeight}px`);
    scrollbar.scrollTop = root.scrollTop;
  }

  function showScrollbar() {
    scrollbar = doc.createElement("div");
    scrollbar.setAttribute("data-test-skedpal", "modal-scrollbar");
    scrollbar.setAttribute("inert", "");
    doc.body.appendChild(scrollbar);
    view.addEventListener("resize", updateScrollbar);
    view.addEventListener("scroll", updateScrollbar, { passive: true });
    resizeObserver?.observe(doc.body);
  }

  function cleanup() {
    if (!scrollbar) {return;}
    resizeObserver?.disconnect();
    view.removeEventListener("resize", updateScrollbar);
    view.removeEventListener("scroll", updateScrollbar);
    scrollbar.remove();
    scrollbar = null;
    root.style.removeProperty("--modal-scrollbar-gutter");
  }

  function sync(activeModal) {
    // The root keeps its gutter while locked, but Chrome stops painting the native scrollbar.
    if (!activeModal || view.getComputedStyle(root).overflowY !== "hidden") {
      cleanup();
      return;
    }
    if (!scrollbar) {showScrollbar();}
    updateScrollbar();
  }

  return { sync, cleanup };
}
