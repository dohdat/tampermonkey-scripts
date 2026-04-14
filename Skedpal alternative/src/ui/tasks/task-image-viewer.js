import { getTaskImagesByTaskId } from "../../data/db.js";
import {
  ESC_KEY,
  ONE,
  TASK_IMAGE_DOWNLOAD_LABEL,
  TASK_IMAGE_DELETE_LABEL,
  TASK_IMAGE_DELETING_LABEL,
  caretLeftIconSvg,
  caretRightIconSvg,
  closeIconSvg,
  downloadIconSvg,
  removeIconSvg
} from "../constants.js";
import { state } from "../state/page-state.js";
import { removeTaskImageAttachment, sortTaskImages } from "./task-images.js";

const viewerState = {
  cleanupFns: [],
  keydownCleanup: null,
  refs: null,
  taskId: "",
  taskTitle: "",
  taskImages: [],
  activeIndex: 0,
  isDeleting: false
};

function createViewerIconButton({ testId, label, iconSvg, className = "" }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className =
    `inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-100 hover:border-lime-400 ${className}`.trim();
  button.setAttribute("data-test-skedpal", testId);
  button.setAttribute("aria-label", label);
  button.title = label;

  const icon = document.createElement("span");
  icon.className = "pointer-events-none";
  icon.innerHTML = iconSvg || "";
  icon.setAttribute("data-test-skedpal", `${testId}-icon`);

  const srLabel = document.createElement("span");
  srLabel.className = "sr-only";
  srLabel.textContent = label;
  srLabel.setAttribute("data-test-skedpal", `${testId}-label`);

  button.appendChild(icon);
  button.appendChild(srLabel);

  return { button, srLabel };
}

function buildTaskImageViewerHeader() {
  const header = document.createElement("div");
  header.className = "flex items-start justify-between gap-3";
  header.setAttribute("data-test-skedpal", "task-image-viewer-header");

  const titleWrap = document.createElement("div");
  titleWrap.className = "min-w-0";
  titleWrap.setAttribute("data-test-skedpal", "task-image-viewer-title-wrap");

  const title = document.createElement("div");
  title.className = "truncate text-sm font-semibold text-slate-100";
  title.setAttribute("data-test-skedpal", "task-image-viewer-title");

  const subtitle = document.createElement("div");
  subtitle.className = "mt-1 text-xs text-slate-400";
  subtitle.setAttribute("data-test-skedpal", "task-image-viewer-subtitle");

  const { button: closeBtn } = createViewerIconButton({
    testId: "task-image-viewer-close",
    label: "Close attachment viewer",
    iconSvg: closeIconSvg
  });
  const { button: downloadBtn, srLabel: downloadLabel } = createViewerIconButton({
    testId: "task-image-viewer-download",
    label: TASK_IMAGE_DOWNLOAD_LABEL,
    iconSvg: downloadIconSvg
  });
  const { button: deleteBtn, srLabel: deleteLabel } = createViewerIconButton({
    testId: "task-image-viewer-delete",
    label: TASK_IMAGE_DELETE_LABEL,
    iconSvg: removeIconSvg,
    className: "border-orange-500/70 text-orange-300"
  });
  deleteBtn.style.borderColor = "rgba(var(--color-orange-500-rgb), .65)";
  deleteBtn.style.color = "var(--color-orange-300)";

  const actionWrap = document.createElement("div");
  actionWrap.className = "flex items-center gap-2";
  actionWrap.setAttribute("data-test-skedpal", "task-image-viewer-actions");

  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);
  header.appendChild(titleWrap);
  actionWrap.appendChild(downloadBtn);
  actionWrap.appendChild(deleteBtn);
  actionWrap.appendChild(closeBtn);
  header.appendChild(actionWrap);

  return { header, title, subtitle, downloadBtn, downloadLabel, deleteBtn, deleteLabel, closeBtn };
}

function buildTaskImageViewerDom() {
  const overlay = document.createElement("div");
  overlay.className =
    "task-image-viewer fixed inset-0 z-50 hidden items-center justify-center bg-slate-950/80 p-4";
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("data-test-skedpal", "task-image-viewer");

  const panel = document.createElement("div");
  panel.className =
    "flex max-h-full w-full max-w-5xl flex-col gap-4 overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 p-4 shadow-2xl";
  panel.setAttribute("data-test-skedpal", "task-image-viewer-panel");
  const {
    header,
    title,
    subtitle,
    downloadBtn,
    downloadLabel,
    deleteBtn,
    deleteLabel,
    closeBtn
  } = buildTaskImageViewerHeader();

  const body = document.createElement("div");
  body.className = "flex min-h-0 items-center justify-center gap-3";
  body.setAttribute("data-test-skedpal", "task-image-viewer-body");

  const { button: prevBtn } = createViewerIconButton({
    testId: "task-image-viewer-prev",
    label: "Previous attachment",
    iconSvg: caretLeftIconSvg,
    className: "h-10 w-10 shrink-0"
  });
  const { button: nextBtn } = createViewerIconButton({
    testId: "task-image-viewer-next",
    label: "Next attachment",
    iconSvg: caretRightIconSvg,
    className: "h-10 w-10 shrink-0"
  });

  const imageWrap = document.createElement("div");
  imageWrap.className =
    "flex min-h-[16rem] flex-1 items-center justify-center overflow-auto rounded-2xl border border-slate-800 bg-slate-900/60 p-3";
  imageWrap.setAttribute("data-test-skedpal", "task-image-viewer-image-wrap");

  const image = document.createElement("img");
  image.className = "max-h-[75vh] max-w-full rounded-2xl object-contain";
  image.setAttribute("data-test-skedpal", "task-image-viewer-image");

  imageWrap.appendChild(image);
  body.appendChild(prevBtn);
  body.appendChild(imageWrap);
  body.appendChild(nextBtn);

  panel.appendChild(header);
  panel.appendChild(body);
  overlay.appendChild(panel);
  document.body?.appendChild(overlay);

  return {
    overlay,
    panel,
    title,
    subtitle,
    downloadBtn,
    downloadLabel,
    deleteBtn,
    deleteLabel,
    closeBtn,
    prevBtn,
    nextBtn,
    image
  };
}

function ensureTaskImageViewerDom() {
  if (viewerState.refs) {return viewerState.refs;}
  viewerState.refs = buildTaskImageViewerDom();
  viewerState.cleanupFns = [];

  viewerState.refs.overlay.addEventListener("click", handleTaskImageViewerOverlayClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.overlay?.removeEventListener("click", handleTaskImageViewerOverlayClick)
  );

  viewerState.refs.closeBtn.addEventListener("click", handleTaskImageViewerCloseClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.closeBtn?.removeEventListener("click", handleTaskImageViewerCloseClick)
  );

  viewerState.refs.downloadBtn.addEventListener("click", handleTaskImageViewerDownloadClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.downloadBtn?.removeEventListener("click", handleTaskImageViewerDownloadClick)
  );

  viewerState.refs.deleteBtn.addEventListener("click", handleTaskImageViewerDeleteClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.deleteBtn?.removeEventListener("click", handleTaskImageViewerDeleteClick)
  );

  viewerState.refs.prevBtn.addEventListener("click", handleTaskImageViewerPrevClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.prevBtn?.removeEventListener("click", handleTaskImageViewerPrevClick)
  );

  viewerState.refs.nextBtn.addEventListener("click", handleTaskImageViewerNextClick);
  viewerState.cleanupFns.push(() =>
    viewerState.refs?.nextBtn?.removeEventListener("click", handleTaskImageViewerNextClick)
  );

  return viewerState.refs;
}

function getActiveTaskImage() {
  return viewerState.taskImages[viewerState.activeIndex] || null;
}

function syncTaskImageViewerButtons() {
  const refs = viewerState.refs;
  if (!refs) {return;}
  const current = getActiveTaskImage();
  const hasMultiple = viewerState.taskImages.length > 1;
  const hasCurrent = Boolean(current);
  const disableNav = !hasMultiple || viewerState.isDeleting;
  const disableDelete = !hasCurrent || viewerState.isDeleting;
  const disableDownload = !current?.dataUrl || viewerState.isDeleting;
  refs.prevBtn.disabled = disableNav;
  refs.nextBtn.disabled = disableNav;
  refs.downloadBtn.disabled = disableDownload;
  refs.deleteBtn.disabled = disableDelete;
  refs.prevBtn.classList.toggle("opacity-50", disableNav);
  refs.nextBtn.classList.toggle("opacity-50", disableNav);
  refs.downloadBtn.classList.toggle("opacity-50", disableDownload);
  refs.deleteBtn.classList.toggle("opacity-50", disableDelete);
  refs.downloadBtn.title = TASK_IMAGE_DOWNLOAD_LABEL;
  refs.downloadBtn.setAttribute("aria-label", TASK_IMAGE_DOWNLOAD_LABEL);
  if (refs.downloadLabel) {
    refs.downloadLabel.textContent = TASK_IMAGE_DOWNLOAD_LABEL;
  }
  refs.deleteBtn.title = viewerState.isDeleting
    ? TASK_IMAGE_DELETING_LABEL
    : TASK_IMAGE_DELETE_LABEL;
  refs.deleteBtn.setAttribute(
    "aria-label",
    viewerState.isDeleting ? TASK_IMAGE_DELETING_LABEL : TASK_IMAGE_DELETE_LABEL
  );
  if (refs.deleteLabel) {
    refs.deleteLabel.textContent = viewerState.isDeleting
      ? TASK_IMAGE_DELETING_LABEL
      : TASK_IMAGE_DELETE_LABEL;
  }
}

function renderTaskImageViewer() {
  const refs = viewerState.refs;
  if (!refs) {return;}
  const current = getActiveTaskImage();
  refs.title.textContent = viewerState.taskTitle || "Task attachment";
  refs.subtitle.textContent =
    current && viewerState.taskImages.length
      ? `${viewerState.activeIndex + 1} of ${viewerState.taskImages.length} • ${current.name || "Attachment"}`
      : "No attachments";
  refs.image.src = current?.dataUrl || "";
  refs.image.alt =
    current && viewerState.taskTitle
      ? `${viewerState.taskTitle} attachment ${viewerState.activeIndex + 1}`
      : "Task attachment";
  syncTaskImageViewerButtons();
}

function stepTaskImageViewer(direction) {
  const total = viewerState.taskImages.length;
  if (total <= 1) {return;}
  const nextIndex = (viewerState.activeIndex + direction + total) % total;
  viewerState.activeIndex = nextIndex;
  renderTaskImageViewer();
}

function attachTaskImageViewerKeydown() {
  if (viewerState.keydownCleanup) {return;}
  window.addEventListener("keydown", handleTaskImageViewerKeydown);
  viewerState.keydownCleanup = () => {
    window.removeEventListener("keydown", handleTaskImageViewerKeydown);
    viewerState.keydownCleanup = null;
  };
}

function detachTaskImageViewerKeydown() {
  if (typeof viewerState.keydownCleanup === "function") {
    viewerState.keydownCleanup();
  }
}

export function closeTaskImageViewer() {
  const refs = viewerState.refs;
  if (!refs) {return;}
  refs.overlay.classList.add("hidden");
  refs.overlay.classList.remove("flex");
  refs.overlay.setAttribute("aria-hidden", "true");
  refs.image.src = "";
  viewerState.taskId = "";
  viewerState.taskTitle = "";
  viewerState.taskImages = [];
  viewerState.activeIndex = 0;
  viewerState.isDeleting = false;
  document.body?.classList?.remove("modal-open");
  detachTaskImageViewerKeydown();
}

function handleTaskImageViewerOverlayClick(event) {
  if (event.target !== viewerState.refs?.overlay) {return;}
  closeTaskImageViewer();
}

function handleTaskImageViewerCloseClick() {
  closeTaskImageViewer();
}

function handleTaskImageViewerPrevClick() {
  stepTaskImageViewer(-ONE);
}

function handleTaskImageViewerNextClick() {
  stepTaskImageViewer(1);
}

function sanitizeTaskImageDownloadName(name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) {return "task-attachment";}
  return trimmed.replace(/[\\/:*?"<>|]+/g, "-");
}

function buildTaskImageDownloadName(taskImage) {
  return sanitizeTaskImageDownloadName(taskImage?.name || "task-attachment");
}

function triggerTaskImageDownload(taskImage) {
  if (!taskImage?.dataUrl) {return false;}
  const link = document.createElement("a");
  link.href = taskImage.dataUrl;
  link.download = buildTaskImageDownloadName(taskImage);
  link.setAttribute("data-test-skedpal", "task-image-viewer-download-link");
  document.body?.appendChild(link);
  if (typeof link.click === "function") {
    link.click();
  }
  link.remove?.();
  return true;
}

function handleTaskImageViewerDownloadClick() {
  triggerTaskImageDownload(getActiveTaskImage());
}

function buildViewerFallbackTask() {
  return {
    id: viewerState.taskId,
    title: viewerState.taskTitle,
    imageIds: viewerState.taskImages.map((taskImage) => taskImage?.id).filter(Boolean)
  };
}

function dispatchTaskImageViewerTaskUpdate() {
  if (typeof window?.dispatchEvent !== "function") {return;}
  window.dispatchEvent(new Event("skedpal:tasks-updated"));
}

async function handleTaskImageViewerDeleteClick() {
  const current = getActiveTaskImage();
  if (!current?.id || viewerState.isDeleting) {return;}
  viewerState.isDeleting = true;
  renderTaskImageViewer();
  try {
    const task =
      state.tasksCache.find((entry) => entry?.id === viewerState.taskId) || buildViewerFallbackTask();
    const result = await removeTaskImageAttachment(task, current.id);
    viewerState.taskTitle = result?.updatedTask?.title || viewerState.taskTitle;
    viewerState.taskImages = viewerState.taskImages.filter((taskImage) => taskImage?.id !== current.id);
    if (!viewerState.taskImages.length) {
      closeTaskImageViewer();
      dispatchTaskImageViewerTaskUpdate();
      return;
    }
    viewerState.activeIndex = Math.min(viewerState.activeIndex, viewerState.taskImages.length - 1);
    dispatchTaskImageViewerTaskUpdate();
  } catch (error) {
    console.error("Failed to delete task attachment.", error);
  } finally {
    viewerState.isDeleting = false;
    if (viewerState.refs && !viewerState.refs.overlay.classList.contains("hidden")) {
      renderTaskImageViewer();
    }
  }
}

function handleTaskImageViewerKeydown(event) {
  if (viewerState.refs?.overlay?.classList?.contains("hidden")) {return;}
  if (event.key === ESC_KEY) {
    event.preventDefault();
    closeTaskImageViewer();
    return;
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    stepTaskImageViewer(-ONE);
    return;
  }
  if (event.key === "ArrowRight") {
    event.preventDefault();
    stepTaskImageViewer(1);
  }
}

export async function openTaskImageViewer(taskId) {
  if (!taskId) {return false;}
  const task = state.tasksCache.find((entry) => entry?.id === taskId);
  if (!task) {return false;}
  const refs = ensureTaskImageViewerDom();
  const taskImages = sortTaskImages(task, await getTaskImagesByTaskId(taskId));
  if (!taskImages.length) {return false;}
  viewerState.taskId = taskId;
  viewerState.taskTitle = task.title || "Task attachment";
  viewerState.taskImages = taskImages;
  viewerState.activeIndex = 0;
  viewerState.isDeleting = false;
  renderTaskImageViewer();
  refs.overlay.classList.remove("hidden");
  refs.overlay.classList.add("flex");
  refs.overlay.setAttribute("aria-hidden", "false");
  document.body?.classList?.add("modal-open");
  attachTaskImageViewerKeydown();
  return true;
}

export function cleanupTaskImageViewer() {
  closeTaskImageViewer();
  viewerState.cleanupFns.forEach((cleanup) => cleanup());
  viewerState.cleanupFns = [];
  viewerState.refs?.overlay?.remove?.();
  viewerState.refs = null;
  viewerState.taskId = "";
  viewerState.taskTitle = "";
  viewerState.taskImages = [];
  viewerState.activeIndex = 0;
  viewerState.isDeleting = false;
}
