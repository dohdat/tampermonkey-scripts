import {
  HTML_NAMESPACE,
  ONE,
  TASK_HOVER_SUPPRESSED_SELECTOR,
  UI_TOOLTIP_ANIMATION_MS,
  UI_TOOLTIP_EDGE_PADDING_PX,
  UI_TOOLTIP_LEGACY_TITLE_ATTR,
  UI_TOOLTIP_MAX_WIDTH_PX,
  UI_TOOLTIP_OFFSET_PX,
  UI_TOOLTIP_POINTER_DELAY_MS,
  UI_TOOLTIP_POINTER_EXIT_GRACE_MS,
  ZERO
} from "./constants.js";
import { areAnimationsEnabled } from "./theme.js";

const tooltipIcons = new WeakMap();

const tooltipState = {
  cleanup: null,
  createTooltip: null,
  instance: null,
  instanceAnchor: null,
  activeAnchor: null,
  activeMode: "",
  pointerPosition: null,
  pendingAnchor: null,
  pendingPointerTimer: null,
  pendingPointerHideTimer: null,
  keyboardNavigation: false,
  dismissedAnchor: null
};

function normalizeTooltipText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function isElementLike(node) {
  return Boolean(node && typeof node.getAttribute === "function");
}

function migrateNativeTitle(element) {
  if (element.namespaceURI && element.namespaceURI !== HTML_NAMESPACE) {return false;}
  if (element.tagName === "IFRAME" || element.tagName === "ABBR") {return false;}
  const title = element.getAttribute("title");
  if (title === null) {return false;}
  const text = normalizeTooltipText(title);
  const previous = element.getAttribute(UI_TOOLTIP_LEGACY_TITLE_ATTR) || "";
  if (text) {element.setAttribute(UI_TOOLTIP_LEGACY_TITLE_ATTR, text);}
  else if (previous) {element.removeAttribute(UI_TOOLTIP_LEGACY_TITLE_ATTR);}
  if (title) {element.removeAttribute("title");}
  return text !== previous;
}

function migrateNativeTitlesInTree(root) {
  if (!isElementLike(root)) {return;}
  migrateNativeTitle(root);
  root.querySelectorAll?.("[title]").forEach(migrateNativeTitle);
}

function handleNativeTitleMutations(records) {
  const anchor = tooltipState.activeAnchor;
  let activeTitleChanged = false;
  for (const record of records) {
    if (record.type === "attributes") {
      const changed = migrateNativeTitle(record.target);
      activeTitleChanged ||= changed && record.target === anchor;
    } else {
      record.addedNodes.forEach(migrateNativeTitlesInTree);
    }
  }
  if (tooltipState.instanceAnchor?.isConnected === false) {
    hideTooltip();
    destroyTooltip();
  } else if (activeTitleChanged) {
    showTooltip(anchor, tooltipState.activeMode);
  }
}

function observeNativeTitles(root) {
  // Convert titles before Chrome can start its own hover timer, including on newly rendered controls.
  migrateNativeTitlesInTree(root);
  if (typeof window.MutationObserver !== "function") {return () => {};}
  const observer = new window.MutationObserver(handleNativeTitleMutations);
  observer.observe(root, { subtree: true, childList: true, attributeFilter: ["title"] });
  return () => observer.disconnect();
}

function isInteractiveTooltipElement(element) {
  if (!isElementLike(element)) {return false;}
  const tagName = String(element.tagName || "").toUpperCase();
  if (tagName === "BUTTON" || tagName === "SELECT") {
    return true;
  }
  if (tagName === "A") {
    return element.getAttribute("href") !== null;
  }
  if (tagName === "INPUT" || tagName === "TEXTAREA") {
    return false;
  }
  return normalizeTooltipText(element.getAttribute("role")).toLowerCase() === "button";
}

function hasIgnoredTooltipAncestor(element) {
  let node = element;
  while (node) {
    if (
      isElementLike(node) &&
      normalizeTooltipText(node.getAttribute("data-skedpal-tooltip-ignore")) === "true"
    ) {
      return true;
    }
    node = node.parentElement || null;
  }
  return false;
}

function getOverflowTooltipTarget(element) {
  const selector = normalizeTooltipText(
    element.getAttribute("data-skedpal-tooltip-overflow-target")
  );
  if (!selector) {return null;}
  if (selector === "self") {return element;}
  return typeof element.querySelector === "function" ? element.querySelector(selector) : null;
}

function isTooltipOverflowed(element) {
  if (!element) {return false;}
  const scrollWidth = Number(element.scrollWidth) || ZERO;
  const clientWidth = Number(element.clientWidth) || ZERO;
  const scrollHeight = Number(element.scrollHeight) || ZERO;
  const clientHeight = Number(element.clientHeight) || ZERO;
  return scrollWidth > clientWidth + ONE || scrollHeight > clientHeight + ONE;
}

function allowsTooltipPayload(element) {
  const overflowTarget = getOverflowTooltipTarget(element);
  if (!overflowTarget) {
    return !normalizeTooltipText(element.getAttribute("data-skedpal-tooltip-overflow-target"));
  }
  return isTooltipOverflowed(overflowTarget);
}

function readTooltipPayload(element) {
  if (!isElementLike(element)) {return null;}
  migrateNativeTitle(element);
  if (element.dataset?.inlineEditing === "true" || hasIgnoredTooltipAncestor(element)) {return null;}
  const explicit = normalizeTooltipText(element.getAttribute("data-skedpal-tooltip"));
  const migratedTitle = normalizeTooltipText(element.getAttribute(UI_TOOLTIP_LEGACY_TITLE_ATTR));
  const ariaLabel = normalizeTooltipText(element.getAttribute("aria-label"));
  const text = explicit || migratedTitle || (isInteractiveTooltipElement(element) ? ariaLabel : "");
  return text && allowsTooltipPayload(element) ? text : null;
}

function findTooltipTarget(startNode) {
  let node = startNode;
  while (node) {
    if (node === tooltipState.dismissedAnchor) {return null;}
    if (isElementLike(node) && readTooltipPayload(node)) {
      return node;
    }
    node = node.parentElement || null;
  }
  return null;
}

function nodeContains(parentNode, childNode) {
  let node = childNode;
  while (node) {
    if (node === parentNode) {
      return true;
    }
    node = node.parentElement || null;
  }
  return false;
}

function isAnchorInDocument(anchor) {
  if (!anchor?.ownerDocument?.body) {return false;}
  return nodeContains(anchor.ownerDocument.body, anchor);
}

function tooltipLayer(anchor) {
  return anchor.closest?.(":popover-open, dialog:modal");
}

function tooltipDuration() {
  const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  return areAnimationsEnabled() && !prefersReducedMotion ? UI_TOOLTIP_ANIMATION_MS : ZERO;
}

function destroyTooltip() {
  tooltipState.instance?.destroy();
  tooltipState.instance = null;
  tooltipState.instanceAnchor = null;
}

function createTippyTooltip(anchor, content) {
  // Tippy skips disabled references. Use their bounds to show why the control is disabled.
  const disabled = anchor.getAttribute("disabled") !== null;
  const reference = disabled ? anchor.ownerDocument.createElement("span") : anchor;
  const getReferenceClientRect = disabled ? () => anchor.getBoundingClientRect() : null;
  if (disabled) {
    reference.setAttribute("data-test-skedpal", "ui-tooltip-disabled-reference");
    getReferenceClientRect.contextElement = anchor;
  }
  return tooltipState.createTooltip(reference, {
    content,
    duration: tooltipDuration(),
    trigger: "manual",
    theme: "skedpal",
    animation: "shift-away-subtle",
    allowHTML: false,
    ignoreAttributes: true,
    touch: false,
    hideOnClick: false,
    maxWidth: UI_TOOLTIP_MAX_WIDTH_PX,
    offset: [ZERO, UI_TOOLTIP_OFFSET_PX],
    zIndex: "var(--z-tooltip)",
    getReferenceClientRect,
    appendTo: () => tooltipLayer(anchor) || anchor.ownerDocument.body,
    popperOptions: {
      strategy: "fixed",
      modifiers: [
        { name: "flip", options: { padding: UI_TOOLTIP_EDGE_PADDING_PX } },
        { name: "preventOverflow", options: { padding: UI_TOOLTIP_EDGE_PADDING_PX } }
      ]
    },
    onCreate({ popper }) {
      popper.setAttribute("data-test-skedpal", "ui-tooltip");
      popper.querySelector(".tippy-content").setAttribute("data-test-skedpal", "ui-tooltip-label");
    },
    onMount({ popper, popperInstance }) {
      if (!tooltipLayer(anchor) || !popper.showPopover) {return;}
      // Escape clipping and stack above the native dialog or popover containing the anchor.
      popper.setAttribute("popover", "manual");
      if (!popper.matches(":popover-open")) {popper.showPopover();}
      popperInstance.forceUpdate();
    },
    onHidden({ popper }) {
      popper.removeAttribute("popover");
    }
  });
}

function isTooltipDocumentActive() {
  return !document.hidden && document.hasFocus?.() !== false;
}

export function setTooltipIcon(anchor, icon) {
  icon.setAttribute("aria-hidden", "true");
  tooltipIcons.set(anchor, icon);
}

function buildTooltipContent(anchor, text) {
  const icon = tooltipIcons.get(anchor);
  if (!icon) {return text;}

  const content = anchor.ownerDocument.createElement("span");
  content.className = "inline-flex items-center gap-1 align-middle";
  content.setAttribute("data-test-skedpal", "ui-tooltip-content-with-icon");
  const label = anchor.ownerDocument.createElement("span");
  label.setAttribute("data-test-skedpal", "ui-tooltip-icon-label");
  label.textContent = text;
  content.appendChild(label);
  content.appendChild(icon);
  return content;
}

function showTooltip(anchor, mode) {
  if (!isTooltipDocumentActive() || (mode === "pointer" && !isPointerOver(anchor))) {return;}
  const text = readTooltipPayload(anchor);
  if (!text || anchor.isConnected === false) {
    hideTooltip();
    return;
  }
  const content = buildTooltipContent(anchor, text);
  if (tooltipState.instanceAnchor !== anchor) {
    destroyTooltip();
    tooltipState.instance = createTippyTooltip(anchor, content);
    tooltipState.instanceAnchor = anchor;
  } else {
    tooltipState.instance.setProps({ content, duration: tooltipDuration() });
  }
  tooltipState.activeAnchor = anchor;
  tooltipState.activeMode = mode;
  tooltipState.instance.show();
}

export function showTooltipFeedback(anchor) {
  if (tooltipState.createTooltip && anchor.isConnected) {showTooltip(anchor, "focus");}
  return () => {
    if (tooltipState.activeAnchor === anchor) {hideTooltip();}
  };
}

function clearPendingPointerTooltip() {
  if (tooltipState.pendingPointerTimer !== null) {
    clearTimeout(tooltipState.pendingPointerTimer);
  }
  tooltipState.pendingPointerTimer = null;
  tooltipState.pendingAnchor = null;
}

function clearPendingPointerHide() {
  if (tooltipState.pendingPointerHideTimer !== null) {
    clearTimeout(tooltipState.pendingPointerHideTimer);
  }
  tooltipState.pendingPointerHideTimer = null;
}

function schedulePointerTooltip(anchor) {
  clearPendingPointerTooltip();
  tooltipState.pendingAnchor = anchor;
  tooltipState.pendingPointerTimer = setTimeout(() => {
    if (tooltipState.pendingAnchor !== anchor) {return;}
    tooltipState.pendingPointerTimer = null;
    tooltipState.pendingAnchor = null;
    showTooltip(anchor, "pointer");
  }, UI_TOOLTIP_POINTER_DELAY_MS);
}

function schedulePointerHide(anchor) {
  clearPendingPointerHide();
  tooltipState.pendingPointerHideTimer = setTimeout(() => {
    tooltipState.pendingPointerHideTimer = null;
    if (tooltipState.activeMode !== "pointer" || tooltipState.activeAnchor !== anchor) {return;}
    hideTooltip();
  }, UI_TOOLTIP_POINTER_EXIT_GRACE_MS);
}

function shouldHideAnchorOnMouseOut(anchor, event) {
  if (!anchor) {return false;}
  const fromAnchor = nodeContains(anchor, event?.target || null);
  const movingWithinAnchor = nodeContains(anchor, event?.relatedTarget || null);
  return fromAnchor && !movingWithinAnchor;
}

function clearTooltipState() {
  tooltipState.activeAnchor = null;
  tooltipState.activeMode = "";
}

function hideTooltip() {
  clearPendingPointerTooltip();
  clearPendingPointerHide();
  tooltipState.instance?.hide();
  clearTooltipState();
}

export function hideActiveTooltip() {
  hideTooltip();
}

export function dismissTooltipUntilInteraction(anchor) {
  hideTooltip();
  tooltipState.dismissedAnchor = anchor;
}

export function restoreFocusWithoutTooltip(anchor) {
  if (!anchor) {return;}
  dismissTooltipUntilInteraction(anchor);
  anchor.focus({ preventScroll: true });
}

function isPointerOver(anchor) {
  const point = tooltipState.pointerPosition;
  return point && nodeContains(anchor, document.elementFromPoint(...point));
}

function handleDocumentMouseMove(event) {
  // Layout changes and tab activation can retarget the mouse without moving it.
  if ((!event.movementX && !event.movementY) || !isTooltipDocumentActive()) {return;}
  tooltipState.pointerPosition = [event.clientX, event.clientY];
  tooltipState.dismissedAnchor = null;
  handlePointerTooltipTarget(event);
}

function findPointerTooltipTarget(node) {
  return node?.closest?.(TASK_HOVER_SUPPRESSED_SELECTOR) ? null : findTooltipTarget(node);
}

function handlePointerTooltipTarget(event) {
  const target = findPointerTooltipTarget(event?.target || null);
  if (!target) {
    clearPendingPointerTooltip();
    if (tooltipState.activeMode === "pointer") {
      hideTooltip();
    }
    return;
  }
  clearPendingPointerHide();
  if (tooltipState.activeAnchor === target && tooltipState.activeMode === "pointer") {
    return;
  }
  if (tooltipState.activeMode === "pointer" && tooltipState.activeAnchor && tooltipState.activeAnchor !== target) {
    clearPendingPointerTooltip();
    showTooltip(target, "pointer");
    return;
  }
  if (tooltipState.pendingAnchor === target) {return;}
  schedulePointerTooltip(target);
}

function handleDocumentMouseOut(event) {
  if (shouldHideAnchorOnMouseOut(tooltipState.pendingAnchor, event)) {
    clearPendingPointerTooltip();
  }
  if (tooltipState.activeMode !== "pointer" || !tooltipState.activeAnchor) {return;}
  if (shouldHideAnchorOnMouseOut(tooltipState.activeAnchor, event)) {
    schedulePointerHide(tooltipState.activeAnchor);
  }
}

function handleDocumentFocusIn(event) {
  if (!tooltipState.keyboardNavigation) {return;}
  tooltipState.keyboardNavigation = false;
  const target = findTooltipTarget(event?.target || null);
  if (!target) {return;}
  clearPendingPointerTooltip();
  showTooltip(target, "focus");
}

function handleDocumentFocusOut(event) {
  if (tooltipState.activeMode !== "focus" || !tooltipState.activeAnchor) {return;}
  const fromActiveAnchor = nodeContains(tooltipState.activeAnchor, event?.target || null);
  const movingWithinAnchor = nodeContains(tooltipState.activeAnchor, event?.relatedTarget || null);
  if (fromActiveAnchor && !movingWithinAnchor) {
    hideTooltip();
  }
}

function handleDocumentPointerDown() {
  tooltipState.keyboardNavigation = false;
  hideTooltip();
}

function handleDocumentClick(event) {
  const anchor = findTooltipTarget(event?.target);
  if (anchor?.tagName === "A" && anchor.getAttribute("target")?.toLowerCase() === "_blank") {
    dismissTooltipUntilInteraction(anchor);
    return;
  }
  if (anchor?.getAttribute("data-skedpal-tooltip-on-click") === "true") {
    showTooltip(anchor, "focus");
  }
}

function resetTooltipInteraction() {
  tooltipState.keyboardNavigation = false;
  tooltipState.pointerPosition = null;
  hideTooltip();
}

function handleDocumentVisibilityChange() {
  if (document.hidden) {resetTooltipInteraction();}
}

function handleDocumentKeydown(event) {
  tooltipState.keyboardNavigation = !event?.altKey && !event?.ctrlKey && !event?.metaKey &&
    /^(?:Tab|Arrow(?:Down|Left|Right|Up)|Home|End)$/u.test(event?.key || "");
  if (tooltipState.keyboardNavigation) {tooltipState.dismissedAnchor = null;}
  if (event?.key === "Escape") {
    hideTooltip();
  }
}

function handleDocumentKeyup() {
  tooltipState.keyboardNavigation = false;
}

function handleViewportChange() {
  const anchor = tooltipState.activeAnchor;
  if (!anchor) {return;}
  if (!isAnchorInDocument(anchor) || (tooltipState.activeMode === "pointer" && !isPointerOver(anchor))) {
    hideTooltip();
  }
}

export function cleanupTooltipController() {
  const cleanup = tooltipState.cleanup;
  if (typeof cleanup === "function") {
    cleanup();
    return;
  }
  tooltipState.dismissedAnchor = null;
  resetTooltipInteraction();
}

export function initTooltipController(createTooltip = globalThis.tippy) {
  cleanupTooltipController();
  if (typeof createTooltip !== "function" || !globalThis.document?.body || !globalThis.window) {
    return () => {};
  }
  tooltipState.createTooltip = createTooltip;
  const stopObservingNativeTitles = observeNativeTitles(document.body);

  document.addEventListener("mousemove", handleDocumentMouseMove);
  document.addEventListener("mouseout", handleDocumentMouseOut);
  document.addEventListener("focusin", handleDocumentFocusIn);
  document.addEventListener("focusout", handleDocumentFocusOut);
  document.addEventListener("pointerdown", handleDocumentPointerDown);
  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", handleDocumentKeydown, true);
  document.addEventListener("keyup", handleDocumentKeyup, true);
  document.addEventListener("visibilitychange", handleDocumentVisibilityChange);
  window.addEventListener("blur", resetTooltipInteraction);
  window.addEventListener("resize", handleViewportChange);
  window.addEventListener("scroll", handleViewportChange, true);

  const cleanup = () => {
    stopObservingNativeTitles();
    document.removeEventListener("mousemove", handleDocumentMouseMove);
    document.removeEventListener("mouseout", handleDocumentMouseOut);
    document.removeEventListener("focusin", handleDocumentFocusIn);
    document.removeEventListener("focusout", handleDocumentFocusOut);
    document.removeEventListener("pointerdown", handleDocumentPointerDown);
    document.removeEventListener("click", handleDocumentClick);
    document.removeEventListener("keydown", handleDocumentKeydown, true);
    document.removeEventListener("keyup", handleDocumentKeyup, true);
    document.removeEventListener("visibilitychange", handleDocumentVisibilityChange);
    window.removeEventListener("blur", resetTooltipInteraction);
    window.removeEventListener("resize", handleViewportChange);
    window.removeEventListener("scroll", handleViewportChange, true);
    resetTooltipInteraction();
    tooltipState.dismissedAnchor = null;
    destroyTooltip();
    tooltipState.createTooltip = null;
    tooltipState.cleanup = null;
  };

  tooltipState.cleanup = cleanup;
  return cleanup;
}
