const restoreLayouts = new WeakMap();

function moveElement(node, destination) {
  const anchor = node.ownerDocument.createComment("Task form field position");
  node.before(anchor);
  destination.appendChild(node);
  return () => anchor.replaceWith(node);
}

function getPropertyLayout(root) {
  const find = (testId) => root.querySelector?.(`[data-test-skedpal="${testId}"]`);
  const properties = find("task-form-properties");
  const related = find("task-form-related");
  const groups = properties?.querySelectorAll("[data-task-property-fields]");
  if (!groups?.length || !related) {return null;}

  const moves = [
    ...Array.from(groups).flatMap((group) =>
      group.dataset.taskPropertyFields.trim().split(/\s+/).map((field) => [find(field), group])
    ),
    [find("task-created-helper"), find("task-modal-section-title")],
    [find("task-title-header"), find("task-title-field")],
    [find("task-duration-sync-slot"), find("task-min-block-field")],
    [find("task-modal-section-notes"), related],
    [find("task-form-attachments"), related],
    [find("task-form-attach-image"), find("task-form-attachments-header")]
  ];
  return { properties, related, moves };
}

export function setTaskFormPropertyLayout(root, enabled) {
  const restore = restoreLayouts.get(root);
  if (!enabled) {
    restore?.();
    return;
  }
  if (restore) {return;}
  const layout = getPropertyLayout(root);
  if (!layout || layout.moves.some(([field, destination]) => !field || !destination)) {return;}
  const { properties, related, moves } = layout;

  const restoreFields = moves.map(([field, destination]) => moveElement(field, destination));
  properties.hidden = false;
  related.hidden = false;
  root.dataset.taskPropertyLayout = "true";
  restoreLayouts.set(root, () => {
    restoreFields.reverse().forEach((restoreField) => restoreField());
    properties.hidden = true;
    related.hidden = true;
    delete root.dataset.taskPropertyLayout;
    restoreLayouts.delete(root);
  });
}
