import {
  HALF,
  HTML_NAMESPACE,
  ONE,
  TASK_HOVER_SUPPRESSED_SELECTOR,
  UI_TOOLTIP_ARROW_PADDING_PX,
  UI_TOOLTIP_DEFAULT_VIEWPORT_HEIGHT_PX,
  UI_TOOLTIP_DEFAULT_VIEWPORT_WIDTH_PX,
  UI_TOOLTIP_EDGE_PADDING_PX,
  UI_TOOLTIP_FALLBACK_BASE_HEIGHT_PX,
  UI_TOOLTIP_FALLBACK_CHAR_WIDTH_PX,
  UI_TOOLTIP_FALLBACK_LINE_CHAR_COUNT,
  UI_TOOLTIP_FALLBACK_LINE_HEIGHT_PX,
  UI_TOOLTIP_LEGACY_TITLE_ATTR,
  UI_TOOLTIP_MAX_WIDTH_PX,
  UI_TOOLTIP_MIN_WIDTH_PX,
  UI_TOOLTIP_OFFSET_PX,
  UI_TOOLTIP_POINTER_DELAY_MS,
  UI_TOOLTIP_POINTER_EXIT_GRACE_MS,
  ZERO
} from "./constants.js";

const TOOLTIP_ID = "skedpal-ui-tooltip";
const TOOLTIP_VISIBLE_CLASS = "ui-tooltip--visible";

const tooltipState = {
  cleanup: null,
  root: null,
  label: null,
  arrow: null,
  activeAnchor: null,
  activeMode: "",
  activeText: "",
  pendingAnchor: null,
  pendingPointerTimer: null,
  pendingPointerHideTimer: null,
  suppressNextFocusTooltip: false,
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
  if (anchor?.isConnected === false) {hideTooltip();}
  else if (activeTitleChanged) {showTooltip(anchor, tooltipState.activeMode);}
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
  if (hasIgnoredTooltipAncestor(element)) {return null;}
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

function ensureTooltip() {
  const doc = typeof document !== "undefined" ? document : null;
  if (!doc?.body || typeof doc.createElement !== "function") {
    return null;
  }
  if (tooltipState.root?.ownerDocument === doc) {
    return tooltipState.root;
  }
  const tooltip = doc.createElement("div");
  tooltip.id = TOOLTIP_ID;
  tooltip.setAttribute("class", "ui-tooltip");
  tooltip.setAttribute("role", "tooltip");
  tooltip.setAttribute("aria-hidden", "true");
  tooltip.setAttribute("data-test-skedpal", "ui-tooltip");

  const label = doc.createElement("div");
  label.setAttribute("class", "ui-tooltip__label");
  label.setAttribute("data-test-skedpal", "ui-tooltip-label");

  const arrow = doc.createElement("div");
  arrow.setAttribute("class", "ui-tooltip__arrow");
  arrow.setAttribute("aria-hidden", "true");
  arrow.setAttribute("data-test-skedpal", "ui-tooltip-arrow");

  tooltip.appendChild(label);
  tooltip.appendChild(arrow);
  doc.body.appendChild(tooltip);

  tooltipState.root = tooltip;
  tooltipState.label = label;
  tooltipState.arrow = arrow;
  return tooltip;
}

function getTooltipHeight(root, text) {
  const measured = Number(root?.offsetHeight) || Number(root?.clientHeight) || ZERO;
  if (measured > ZERO) {
    return measured;
  }
  const lineCount = Math.max(
    ONE,
    Math.ceil(String(text || "").length / UI_TOOLTIP_FALLBACK_LINE_CHAR_COUNT)
  );
  return UI_TOOLTIP_FALLBACK_BASE_HEIGHT_PX + lineCount * UI_TOOLTIP_FALLBACK_LINE_HEIGHT_PX;
}

function getTooltipWidth(root, text) {
  const measured = Number(root?.offsetWidth) || Number(root?.clientWidth) || ZERO;
  if (measured > ZERO) {
    return measured;
  }
  const estimated = Math.max(
    UI_TOOLTIP_MIN_WIDTH_PX,
    String(text || "").length * UI_TOOLTIP_FALLBACK_CHAR_WIDTH_PX
  );
  return Math.min(estimated, UI_TOOLTIP_MAX_WIDTH_PX);
}

function clamp(value, min, max) {
  if (max < min) {return min;}
  return Math.min(Math.max(value, min), max);
}

function getViewportWidth() {
  return Number(window?.innerWidth) || UI_TOOLTIP_DEFAULT_VIEWPORT_WIDTH_PX;
}

function getViewportHeight() {
  return Number(window?.innerHeight) || UI_TOOLTIP_DEFAULT_VIEWPORT_HEIGHT_PX;
}

function positionTooltip(anchor) {
  const tooltip = tooltipState.root;
  const label = tooltipState.label;
  if (!tooltip || !label || !anchor || typeof anchor.getBoundingClientRect !== "function") {
    return;
  }
  const rect = anchor.getBoundingClientRect();
  const tooltipWidth = getTooltipWidth(tooltip, label.textContent);
  const tooltipHeight = getTooltipHeight(tooltip, label.textContent);
  const viewportWidth = getViewportWidth();
  const viewportHeight = getViewportHeight();
  const centeredLeft = rect.left + rect.width * HALF - tooltipWidth * HALF;
  const left = clamp(
    centeredLeft,
    UI_TOOLTIP_EDGE_PADDING_PX,
    viewportWidth - tooltipWidth - UI_TOOLTIP_EDGE_PADDING_PX
  );
  const topPlacement = rect.top - tooltipHeight - UI_TOOLTIP_OFFSET_PX;
  const bottomPlacement = rect.bottom + UI_TOOLTIP_OFFSET_PX;
  const placeAbove =
    topPlacement >= UI_TOOLTIP_EDGE_PADDING_PX ||
    bottomPlacement + tooltipHeight > viewportHeight - UI_TOOLTIP_EDGE_PADDING_PX;
  const top = placeAbove
    ? clamp(
      topPlacement,
      UI_TOOLTIP_EDGE_PADDING_PX,
      viewportHeight - tooltipHeight - UI_TOOLTIP_EDGE_PADDING_PX
    )
    : clamp(
      bottomPlacement,
      UI_TOOLTIP_EDGE_PADDING_PX,
      viewportHeight - tooltipHeight - UI_TOOLTIP_EDGE_PADDING_PX
    );
  const arrowLeft = clamp(
    rect.left + rect.width * HALF - left,
    UI_TOOLTIP_ARROW_PADDING_PX,
    Math.max(UI_TOOLTIP_ARROW_PADDING_PX, tooltipWidth - UI_TOOLTIP_ARROW_PADDING_PX)
  );

  tooltip.dataset.placement = placeAbove ? "top" : "bottom";
  tooltip.style.left = `${Math.round(left)}px`;
  tooltip.style.top = `${Math.round(top)}px`;
  tooltip.style.setProperty("--skedpal-tooltip-arrow-left", `${Math.round(arrowLeft)}px`);
}

function placeTooltipInLayer(tooltip, anchor) {
  if (typeof tooltip.showPopover !== "function") {return;}
  // Document z-index cannot put a tooltip above the browser's top layer.
  const layer = anchor.closest(":popover-open, dialog:modal");
  const parent = layer || tooltip.ownerDocument.body;
  if (tooltip.parentElement !== parent) {
    parent.appendChild(tooltip);
  }
  if (layer) {
    tooltip.setAttribute("popover", "manual");
    if (!tooltip.matches(":popover-open")) {tooltip.showPopover();}
  } else {
    tooltip.removeAttribute("popover");
  }
}

function showTooltip(anchor, mode) {
  const text = readTooltipPayload(anchor);
  const tooltip = ensureTooltip();
  if (!text || !tooltip || !tooltipState.label || anchor.isConnected === false) {
    hideTooltip();
    return;
  }
  tooltipState.activeAnchor = anchor;
  tooltipState.activeMode = mode;
  tooltipState.activeText = text;
  tooltipState.label.textContent = text;
  tooltip.setAttribute("aria-hidden", "false");
  placeTooltipInLayer(tooltip, anchor);
  positionTooltip(anchor);
  tooltip.classList.add(TOOLTIP_VISIBLE_CLASS);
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
  tooltipState.activeText = "";
}

function hideTooltip() {
  clearPendingPointerTooltip();
  clearPendingPointerHide();
  const tooltip = tooltipState.root;
  if (tooltip) {
    tooltip.classList.remove(TOOLTIP_VISIBLE_CLASS);
    tooltip.setAttribute("aria-hidden", "true");
    if (tooltip.getAttribute("popover") && tooltip.matches(":popover-open")) {
      tooltip.hidePopover();
    }
  }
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

function handleDocumentMouseOver(event) {
  handlePointerTooltipTarget(event);
}

function handleDocumentMouseMove(event) {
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
    positionTooltip(target);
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
  const nextTarget = findPointerTooltipTarget(event?.relatedTarget || null);
  if (
    shouldHideAnchorOnMouseOut(tooltipState.pendingAnchor, event) &&
    !nextTarget
  ) {
    clearPendingPointerTooltip();
  }
  if (tooltipState.activeMode !== "pointer" || !tooltipState.activeAnchor) {return;}
  if (
    shouldHideAnchorOnMouseOut(tooltipState.activeAnchor, event) &&
    !nextTarget
  ) {
    schedulePointerHide(tooltipState.activeAnchor);
  }
}

function handleDocumentFocusIn(event) {
  const target = findTooltipTarget(event?.target || null);
  if (!target) {
    tooltipState.suppressNextFocusTooltip = false;
    return;
  }
  clearPendingPointerTooltip();
  if (tooltipState.suppressNextFocusTooltip) {
    tooltipState.suppressNextFocusTooltip = false;
    return;
  }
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
  tooltipState.suppressNextFocusTooltip = true;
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

function handleWindowBlur() {
  const anchor = tooltipState.activeAnchor || tooltipState.pendingAnchor;
  if (anchor) {dismissTooltipUntilInteraction(anchor);}
}

function handleDocumentKeydown(event) {
  tooltipState.suppressNextFocusTooltip = false;
  if (event?.key === "Tab") {tooltipState.dismissedAnchor = null;}
  if (event?.key === "Escape") {
    hideTooltip();
  }
}

function handleViewportChange() {
  const anchor = tooltipState.activeAnchor;
  if (!anchor) {return;}
  if (!isAnchorInDocument(anchor)) {
    hideTooltip();
    return;
  }
  positionTooltip(anchor);
}

export function cleanupTooltipController() {
  const cleanup = tooltipState.cleanup;
  if (typeof cleanup === "function") {
    cleanup();
    return;
  }
  tooltipState.dismissedAnchor = null;
  hideTooltip();
}

export function initTooltipController() {
  cleanupTooltipController();
  const tooltip = ensureTooltip();
  if (!tooltip || !document?.addEventListener || !window?.addEventListener) {
    return () => {};
  }
  const stopObservingNativeTitles = observeNativeTitles(document.body);

  document.addEventListener("mouseover", handleDocumentMouseOver);
  document.addEventListener("mousemove", handleDocumentMouseMove);
  document.addEventListener("mouseout", handleDocumentMouseOut);
  document.addEventListener("focusin", handleDocumentFocusIn);
  document.addEventListener("focusout", handleDocumentFocusOut);
  document.addEventListener("pointerdown", handleDocumentPointerDown);
  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", handleDocumentKeydown);
  window.addEventListener("blur", handleWindowBlur);
  window.addEventListener("resize", handleViewportChange);
  window.addEventListener("scroll", handleViewportChange, true);

  const cleanup = () => {
    stopObservingNativeTitles();
    document.removeEventListener("mouseover", handleDocumentMouseOver);
    document.removeEventListener("mousemove", handleDocumentMouseMove);
    document.removeEventListener("mouseout", handleDocumentMouseOut);
    document.removeEventListener("focusin", handleDocumentFocusIn);
    document.removeEventListener("focusout", handleDocumentFocusOut);
    document.removeEventListener("pointerdown", handleDocumentPointerDown);
    document.removeEventListener("click", handleDocumentClick);
    document.removeEventListener("keydown", handleDocumentKeydown);
    window.removeEventListener("blur", handleWindowBlur);
    window.removeEventListener("resize", handleViewportChange);
    window.removeEventListener("scroll", handleViewportChange, true);
    hideTooltip();
    tooltipState.dismissedAnchor = null;
    tooltipState.root?.remove?.();
    tooltipState.root = null;
    tooltipState.label = null;
    tooltipState.arrow = null;
    tooltipState.cleanup = null;
  };

  tooltipState.cleanup = cleanup;
  return cleanup;
}
