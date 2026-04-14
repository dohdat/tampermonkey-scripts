function formatTaskImageViewerTimestamp(value) {
  const date = value ? new Date(value) : null;
  if (!(date instanceof Date) || Number.isNaN(date?.getTime?.())) {return "";}
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

export function buildTaskImageViewerSubtitle(taskImage, viewerState) {
  if (!taskImage) {return "No attachments";}
  const countLabel = `${viewerState.activeIndex + 1} of ${viewerState.taskImages.length}`;
  const titleLabel = viewerState.taskTitle || "Task attachment";
  const timestampLabel = formatTaskImageViewerTimestamp(taskImage.createdAt);
  return timestampLabel
    ? `${countLabel} • ${titleLabel} • ${timestampLabel}`
    : `${countLabel} • ${titleLabel}`;
}

export function clearTaskImageViewerThumbnails(thumbs) {
  if (!thumbs?.children?.length) {return;}
  [...thumbs.children].forEach((child) => child?.remove?.());
}

function buildTaskImageViewerThumbnail(taskImage, index, activeIndex) {
  const button = document.createElement("button");
  button.type = "button";
  button.className =
    index === activeIndex
      ? "task-image-viewer__thumb task-image-viewer__thumb--active"
      : "task-image-viewer__thumb";
  button.setAttribute("data-test-skedpal", `task-image-viewer-thumb-${index}`);
  button.setAttribute("data-task-image-viewer-thumb-index", String(index));
  button.setAttribute("aria-label", `Open attachment ${index + 1}`);
  button.title = taskImage?.name || `Attachment ${index + 1}`;
  if (index === activeIndex) {
    button.setAttribute("aria-current", "true");
  }

  if (taskImage?.dataUrl) {
    const image = document.createElement("img");
    image.className = "task-image-viewer__thumb-image";
    image.src = taskImage.dataUrl;
    image.alt = taskImage?.name || `Attachment ${index + 1}`;
    image.setAttribute("data-test-skedpal", `task-image-viewer-thumb-image-${index}`);
    button.appendChild(image);
  } else {
    const placeholder = document.createElement("span");
    placeholder.className = "task-image-viewer__thumb-placeholder";
    placeholder.textContent = "No preview";
    placeholder.setAttribute("data-test-skedpal", `task-image-viewer-thumb-placeholder-${index}`);
    button.appendChild(placeholder);
  }

  return button;
}

export function renderTaskImageViewerThumbnails(refs, taskImages, activeIndex) {
  if (!refs?.thumbs) {return;}
  clearTaskImageViewerThumbnails(refs.thumbs);
  taskImages.forEach((taskImage, index) => {
    refs.thumbs.appendChild(buildTaskImageViewerThumbnail(taskImage, index, activeIndex));
  });
}
