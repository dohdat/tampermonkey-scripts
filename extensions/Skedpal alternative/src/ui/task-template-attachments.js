import { TASK_ATTACHMENT_FILE_ACCEPT } from "../core/constants.js";
import {
  TASK_FILE_ATTACH_ERROR_LABEL,
  TASK_FILE_ATTACH_LABEL,
  TASK_FILE_ATTACH_PARTIAL_LABEL,
  TASK_FILE_ATTACHING_LABEL,
  TASK_IMAGE_ATTACH_ERROR_LABEL,
  TASK_IMAGE_ATTACH_SUCCESS_LABEL,
  TASK_IMAGE_ATTACHING_LABEL,
  eyeIconSvg,
  paperclipIconSvg
} from "./constants.js";
import { buildIconButton } from "./icon-button.js";
import { showNotificationBanner } from "./notifications.js";
import { state } from "./state/page-state.js";
import { openTaskImageViewerForRecord } from "./tasks/task-image-viewer.js";
import {
  getClipboardImageFiles,
  getNavigatorClipboardImageFiles
} from "./tasks/task-images.js";
import { resolveClipboardImageFiles } from "./tasks/task-image-paste.js";
import {
  attachTemplateFiles,
  attachTemplateImages,
  removeAllTemplateImageAttachments,
  removeTemplateImageAttachment
} from "./tasks/task-template-images.js";

let templateAttachmentInput = null;
let pendingTemplateAttachmentTarget = null;
let activeTemplateAttachmentTarget = null;

const TEMPLATE_ATTACHMENT_TARGET_SELECTOR =
  "[data-template-card],[data-template-subtask-row]";

function isEditablePasteTarget(target) {
  if (!target) {return false;}
  if (target.isContentEditable) {return true;}
  const tagName = typeof target.tagName === "string" ? target.tagName.toUpperCase() : "";
  return tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT";
}

export function getTemplateImageCount(template) {
  return Array.isArray(template?.imageIds) ? template.imageIds.filter(Boolean).length : 0;
}

function findTemplateById(templateId) {
  return (Array.isArray(state.taskTemplatesCache) ? state.taskTemplatesCache : []).find(
    (template) => template?.id === templateId
  ) || null;
}

function findTemplateImageOwner(templateId, subtaskId = "") {
  const template = findTemplateById(templateId);
  if (!template) {return null;}
  if (!subtaskId) {return template;}
  return (template.subtasks || []).find((entry) => entry?.id === subtaskId) || null;
}

function getTemplateAttachmentTargetFromNode(node) {
  const targetNode = node?.closest?.(TEMPLATE_ATTACHMENT_TARGET_SELECTOR) || null;
  if (!targetNode) {return null;}
  const subtaskId =
    targetNode.dataset?.templateSubtaskRow === "true"
      ? targetNode.dataset?.subtaskId || ""
      : "";
  const templateNode = subtaskId
    ? targetNode.closest?.("[data-template-card]")
    : targetNode;
  const templateId = templateNode?.dataset?.templateId || "";
  if (!templateId) {return null;}
  return { templateId, subtaskId };
}

function dispatchTemplatesUpdated() {
  window.dispatchEvent(new CustomEvent("skedpal:templates-updated"));
}

async function attachTemplateImagesFromClipboard({
  target,
  imageFiles,
  attachTemplateImagesFn,
  dispatchTemplatesUpdatedFn,
  showNotificationBannerFn
}) {
  showNotificationBannerFn(TASK_IMAGE_ATTACHING_LABEL, { autoHideMs: 0 });
  const result = await attachTemplateImagesFn(target.templateId, target.subtaskId, imageFiles);
  if (!(result?.taskImages || []).length) {
    showNotificationBannerFn(TASK_IMAGE_ATTACH_ERROR_LABEL, { autoHideMs: 2500 });
    return true;
  }
  showNotificationBannerFn(TASK_IMAGE_ATTACH_SUCCESS_LABEL, { autoHideMs: 2000 });
  dispatchTemplatesUpdatedFn();
  return true;
}

function buildTemplateActionButton({ label, iconSvg, dataset, testId }) {
  return buildIconButton({
    label,
    iconSvg,
    className: "settings-list-action",
    dataset,
    testId,
    iconTestId: `${testId}-icon`,
    labelTestId: `${testId}-label`
  });
}

export function buildTemplateAttachmentCountButton({ templateId, subtaskId = "", count }) {
  if (!count) {return null;}
  const button = buildTemplateActionButton({
    label: `View ${count} attachment${count === 1 ? "" : "s"}`,
    iconSvg: eyeIconSvg,
    dataset: { templateViewAttachments: templateId, templateAttachmentSubtask: subtaskId },
    testId: subtaskId ? "task-template-subtask-view-attachments" : "task-template-view-attachments"
  });
  const badge = document.createElement("span");
  badge.className = "ml-0.5 text-[11px] font-semibold leading-none";
  badge.textContent = String(count);
  badge.setAttribute("data-test-skedpal", subtaskId ? "task-template-subtask-attachment-count" : "task-template-attachment-count");
  button.appendChild(badge);
  return button;
}

export function buildTemplateAttachImageButton(templateId, subtaskId = "") {
  return buildTemplateActionButton({
    label: TASK_FILE_ATTACH_LABEL,
    iconSvg: paperclipIconSvg,
    dataset: { templateAttachImage: templateId, templateAttachmentSubtask: subtaskId },
    testId: subtaskId ? "task-template-subtask-attach-image" : "task-template-attach-image"
  });
}

export function createTemplateImagePasteController({
  getClipboardImageFilesFn = getClipboardImageFiles,
  getNavigatorClipboardImageFilesFn = getNavigatorClipboardImageFiles,
  attachTemplateImagesFn = attachTemplateImages,
  showNotificationBannerFn = showNotificationBanner,
  dispatchTemplatesUpdatedFn = dispatchTemplatesUpdated,
  logError = console.error
} = {}) {
  function setActiveTargetFromNode(node) {
    activeTemplateAttachmentTarget = getTemplateAttachmentTargetFromNode(node);
    return activeTemplateAttachmentTarget;
  }

  return {
    setActiveTargetFromNode,
    clearActiveTarget() {
      activeTemplateAttachmentTarget = null;
    },
    getActiveTarget() {
      return activeTemplateAttachmentTarget;
    },
    async handlePaste(event) {
      if (isEditablePasteTarget(event?.target || null)) {return false;}
      const eventTarget = getTemplateAttachmentTargetFromNode(event?.target || null);
      const target = eventTarget || activeTemplateAttachmentTarget;
      if (!target) {return false;}
      const imageFiles = await resolveClipboardImageFiles({
        clipboardData: event?.clipboardData,
        getClipboardImageFilesFn,
        getNavigatorClipboardImageFilesFn
      });
      if (!imageFiles.length) {return false;}
      event?.preventDefault?.();
      try {
        return await attachTemplateImagesFromClipboard({
          target,
          imageFiles,
          attachTemplateImagesFn,
          dispatchTemplatesUpdatedFn,
          showNotificationBannerFn
        });
      } catch (error) {
        if (typeof logError === "function") {
          logError("Failed to attach pasted template image.", error);
        }
        showNotificationBannerFn(TASK_IMAGE_ATTACH_ERROR_LABEL, { autoHideMs: 2500 });
        return true;
      }
    }
  };
}

function handleTemplateAttachmentFileChange(event) {
  const files = Array.from(event?.target?.files || []);
  const target = pendingTemplateAttachmentTarget;
  pendingTemplateAttachmentTarget = null;
  if (templateAttachmentInput) {
    templateAttachmentInput.value = "";
  }
  if (!target || !files.length) {return;}
  showNotificationBanner(TASK_FILE_ATTACHING_LABEL, { autoHideMs: 0 });
  void attachTemplateFiles(target.templateId, target.subtaskId, files)
    .then((records) => {
      if (!records.length) {
        showNotificationBanner(TASK_FILE_ATTACH_ERROR_LABEL, { autoHideMs: 2500 });
        return;
      }
      const label = records.length === files.length ? TASK_IMAGE_ATTACH_SUCCESS_LABEL : TASK_FILE_ATTACH_PARTIAL_LABEL;
      showNotificationBanner(label, { autoHideMs: 2500 });
      dispatchTemplatesUpdated();
    })
    .catch((error) => {
      console.error("Failed to attach template files.", error);
      showNotificationBanner(TASK_FILE_ATTACH_ERROR_LABEL, { autoHideMs: 2500 });
    });
}

function ensureTemplateAttachmentInput() {
  if (templateAttachmentInput) {return templateAttachmentInput;}
  const input = document.createElement("input");
  input.type = "file";
  input.accept = TASK_ATTACHMENT_FILE_ACCEPT;
  input.multiple = true;
  input.className = "hidden";
  input.setAttribute("data-test-skedpal", "task-template-attachment-input");
  input.addEventListener("change", handleTemplateAttachmentFileChange);
  document.body?.appendChild(input);
  templateAttachmentInput = input;
  return input;
}

export function cleanupTemplateAttachmentInput() {
  activeTemplateAttachmentTarget = null;
  pendingTemplateAttachmentTarget = null;
  if (!templateAttachmentInput) {return;}
  templateAttachmentInput.removeEventListener("change", handleTemplateAttachmentFileChange);
  templateAttachmentInput.remove();
  templateAttachmentInput = null;
}

export function openTemplateAttachmentPicker(templateId, subtaskId = "") {
  if (!templateId) {return;}
  pendingTemplateAttachmentTarget = { templateId, subtaskId };
  ensureTemplateAttachmentInput().click();
}

export async function openTemplateAttachments(templateId, subtaskId = "", options = {}) {
  const owner = findTemplateImageOwner(templateId, subtaskId);
  if (!owner) {return;}
  await openTaskImageViewerForRecord(owner, {
    ...options,
    canDelete: true,
    deleteSingleAttachmentFn: (taskImageId) =>
      removeTemplateImageAttachment(templateId, subtaskId, taskImageId),
    deleteAllAttachmentsFn: () => removeAllTemplateImageAttachments(templateId, subtaskId),
    afterDeleteFn: () => {
      dispatchTemplatesUpdated();
    }
  });
}
