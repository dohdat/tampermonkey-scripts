function hasTaskImageViewerClass(node, className) {
  const classes = String(node?.className || "")
    .split(/\s+/)
    .filter(Boolean);
  return classes.includes(className);
}

function walkTaskImageViewerDom(root, callback, matches = []) {
  if (!root) {return matches;}
  if (callback(root)) {
    matches.push(root);
  }

  for (const child of root.children || []) {
    walkTaskImageViewerDom(child, callback, matches);
  }

  return matches;
}

export function findTaskImageViewerNodeByClass(root, className) {
  return walkTaskImageViewerDom(root, (node) => hasTaskImageViewerClass(node, className))[0] || null;
}

export function findTaskImageViewerNodesByClass(root, className) {
  return walkTaskImageViewerDom(root, (node) => hasTaskImageViewerClass(node, className));
}

export function findTaskImageViewerNodeByTestAttr(root, value) {
  return walkTaskImageViewerDom(
    root,
    (node) => node?.attributes?.["data-test-skedpal"] === value
  )[0] || null;
}

export function findTaskImageViewerNodesByTestAttr(root, value) {
  return walkTaskImageViewerDom(
    root,
    (node) => node?.attributes?.["data-test-skedpal"] === value
  );
}

export function createTaskImageViewerToolbarButton({ testId, label, iconSvg, className = "" }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `lg-icon task-image-viewer__custom-btn ${className}`.trim();
  button.setAttribute("data-test-skedpal", testId);
  button.setAttribute("aria-label", label);
  button.setAttribute("data-skedpal-tooltip", label);

  const icon = document.createElement("span");
  icon.className = "task-image-viewer__custom-btn-icon";
  icon.innerHTML = iconSvg;
  icon.setAttribute("data-test-skedpal", `${testId}-icon`);

  const srLabel = document.createElement("span");
  srLabel.className = "sr-only";
  srLabel.textContent = label;
  srLabel.setAttribute("data-test-skedpal", `${testId}-label`);

  button.appendChild(icon);
  button.appendChild(srLabel);

  return { button, icon, srLabel };
}
