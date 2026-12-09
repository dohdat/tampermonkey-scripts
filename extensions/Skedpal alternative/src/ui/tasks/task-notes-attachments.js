import {
  TASK_ATTACHMENT_PDF_TYPE,
  TASK_NOTES_ATTACHMENT_BLOCK_TYPE,
  TASK_NOTES_ATTACHMENT_GENERIC_TYPE,
  TASK_NOTES_ATTACHMENT_ID_PREFIX
} from "../../core/constants.js";
import { getTaskAttachmentFileType, isImageAttachment, isVideoAttachment } from "../../data/task-attachment-files.js";
import { getTaskNotesAttachment, saveTaskNotesAttachments } from "../../data/db.js";
import { downloadIconSvg, ENTER_KEY, paperclipIconSvg, SPACE_KEY } from "../constants.js";
import { buildIconButton } from "../icon-button.js";
import { openTaskNotesImageViewer } from "./task-image-viewer.js";
import { triggerTaskImageDownload } from "./task-image-viewer-helpers.js";
import { buildTaskNotesImagePreview, loadTaskNotesAttachmentPreview } from "./task-notes-image-preview.js";
import { setupTaskNotesImageResize } from "./task-notes-image-resize.js";
import {
  TASK_NOTES_ATTACHMENT_BLOCK_CLASS, TASK_NOTES_ATTACHMENT_FALLBACK_NAME, TASK_NOTES_BLOCK_WITH_ID_SELECTOR
} from "./task-notes-constants.js";
import { normalizeTaskNotesAttachment } from "./task-notes-editorjs-data.js";

export function getTaskNotesAttachmentFiles(transfer) {
  const files = Array.from(transfer?.files ?? []);
  if (files.length) {return files;}
  return Array.from(transfer?.items ?? []).filter(({ kind }) => kind === "file")
    .map((item) => item.getAsFile?.()).filter(Boolean);
}

function buildTaskNotesAttachmentRecord(file) {
  const type = isImageAttachment(file) || file.type.startsWith("audio/")
    ? file.type
    : getTaskAttachmentFileType(file) || file.type || TASK_NOTES_ATTACHMENT_GENERIC_TYPE;
  const id = `${TASK_NOTES_ATTACHMENT_ID_PREFIX}${crypto.randomUUID()}`;
  const blob = file.slice(0, file.size, type);
  const name = file.name || TASK_NOTES_ATTACHMENT_FALLBACK_NAME;
  // A notes block or task copy can refer to the same stored file.
  return { id, name, type: blob.type, blob };
}

function prepareTaskNotesAttachments(files) {
  const records = files.map(buildTaskNotesAttachmentRecord);
  let previous = Promise.resolve();
  const previews = records.map((record) => {
    previous = previous.then(() => buildTaskNotesImagePreview(record));
    return previous;
  });
  const write = Promise.all(previews).then((results) =>
    saveTaskNotesAttachments([...records, ...results.filter(Boolean)]));
  return { records, previews, write };
}

export async function saveTaskNotesAttachmentFiles(files) {
  const { records, write } = prepareTaskNotesAttachments(files);
  await write;
  return records.map(normalizeTaskNotesAttachment);
}

function createAttachmentElement(document, tag, part) {
  const element = document.createElement(tag);
  element.setAttribute("data-test-skedpal", `${TASK_NOTES_ATTACHMENT_BLOCK_CLASS}-${part}`);
  return element;
}

function createMediaPreview(document, file, url) {
  if (isVideoAttachment(file.type) || file.type.startsWith("audio/")) {
    const tag = isVideoAttachment(file.type) ? "video" : "audio";
    const player = createAttachmentElement(document, tag, tag);
    player.src = url;
    player.controls = true;
    player.preload = "metadata";
    player.setAttribute("aria-label", file.name);
    return player;
  }
  if (file.type === TASK_ATTACHMENT_PDF_TYPE) {
    const frame = createAttachmentElement(document, "iframe", "pdf");
    frame.src = url;
    frame.title = file.name;
    return frame;
  }
  return null;
}

function setupNotesImageActions(image, download, name, withOriginal) {
  image.tabIndex = 0;
  image.setAttribute("role", "button");
  image.setAttribute("aria-label", `Open ${name} in image viewer`);
  image.title = "Double-click to open image viewer";

  function handleOpenImage(event) {
    event.preventDefault();
    event.stopPropagation();
    return event.repeat ? undefined : withOriginal((attachment) => openTaskNotesImageViewer(attachment, image));
  }

  function handleDownloadImage(event) {
    event.preventDefault();
    event.stopPropagation();
    return withOriginal(triggerTaskImageDownload);
  }

  function handleImageKeydown(event) {
    if (event.key === ENTER_KEY || event.key === SPACE_KEY) {handleOpenImage(event);}
  }

  image.addEventListener("dblclick", handleOpenImage);
  image.addEventListener("keydown", handleImageKeydown);
  download.addEventListener("click", handleDownloadImage);
  return () => {
    image.removeEventListener("dblclick", handleOpenImage);
    image.removeEventListener("keydown", handleImageKeydown);
    download.removeEventListener("click", handleDownloadImage);
  };
}

function showImageAttachment(element, name, url) {
  const document = element.ownerDocument;
  const frame = createAttachmentElement(document, "div", "image-preview");
  frame.className = "task-notes-attachment__image-preview";
  const image = createAttachmentElement(document, "img", "image");
  image.draggable = false;
  image.decoding = "async";
  image.src = url;
  image.alt = name;
  const download = buildIconButton({
    button: createAttachmentElement(document, "button", "download"),
    label: `Download ${name}`,
    className: "task-notes-attachment__image-download",
    iconSvg: downloadIconSvg.replace("<svg ", '<svg data-test-skedpal="task-notes-attachment-image-download-svg" '),
    iconTestId: "task-notes-attachment-download-icon",
    labelTestId: "task-notes-attachment-download-label"
  });
  frame.append(image, download);
  element.replaceChildren(frame);
  return { image, download };
}

function showAttachment(element, data, blob, url) {
  const document = element.ownerDocument;
  const download = createAttachmentElement(document, "a", "download");
  download.href = url;
  download.download = data.name;
  const downloadLabel = `Download ${data.name}`;
  const preview = createMediaPreview(document, { name: data.name, type: blob.type }, url);
  const icon = createAttachmentElement(document, "span", "download-icon");
  const label = createAttachmentElement(document, "span", "filename");
  icon.innerHTML = paperclipIconSvg.replace("<svg ", '<svg data-test-skedpal="task-notes-attachment-icon" ');
  label.textContent = data.name;
  download.setAttribute("aria-label", downloadLabel);
  download.append(icon, label);
  element.replaceChildren(...(preview ? [preview, download] : [download]));
}

export class TaskNotesAttachmentTool {
  static isReadOnlySupported = true;

  constructor({ data, config, readOnly }) {
    this.data = normalizeTaskNotesAttachment(data);
    this.findRecord = config.getAttachment;
    this.findPreview = config.getPreview ?? this.findRecord;
    this.pendingWrite = config.getPendingWrite(this.data?.id);
    this.trackPreviewLoad = config.trackPreviewLoad;
    this.onResize = readOnly ? null : (width) => {
      config.onBeforeResize?.();
      this.data = { ...this.data, width };
      config.onBlockMutation?.();
    };
  }

  render() {
    const element = createAttachmentElement(document, "div", "block");
    element.className = TASK_NOTES_ATTACHMENT_BLOCK_CLASS;
    element.contentEditable = "false";
    element.textContent = this.data?.name ?? TASK_NOTES_ATTACHMENT_FALLBACK_NAME;
    this.element = element;
    if (this.data) {
      const load = this.loadPreview(element);
      this.trackPreviewLoad?.(load);
    }
    return element;
  }

  async loadPreview(element) {
    try {
      const record = await this.findPreview(this.data.id);
      if (this.element !== element) {return;}
      if (!(record?.blob instanceof Blob)) {
        element.textContent = `${this.data.name} · File unavailable`;
        return;
      }
      this.url = URL.createObjectURL(record.blob);
      if (isImageAttachment(record.blob)) {
        await this.renderImagePreview(element, record);
      } else {
        showAttachment(element, this.data, record.blob, this.url);
      }
      if (this.pendingWrite && !await this.pendingWrite && this.element === element) {
        this.destroy();
        element.textContent = `${this.data.name} · Could not save file`;
      }
    } catch (error) {
      if (this.element === element) {element.textContent = `${this.data.name} · Could not open file`;}
      console.warn("Failed to load a Notes attachment.", error);
    }
  }

  async renderImagePreview(element, record) {
    const { image, download } = showImageAttachment(element, this.data.name, this.url);
    this.cleanupImageActions = setupNotesImageActions(image, download, this.data.name, (action) => this.withOriginal(element, action));
    if (record.originalWidth && record.originalHeight) {
      // Establish the final size from the thumbnail record while the browser decodes its pixels.
      image.width = record.originalWidth;
      image.height = record.originalHeight;
    }
    // Reveal the Notes layout only once the preview can paint in its final position.
    await image.decode?.().catch(() => {});
    if (this.element === element) {
      this.cleanupImageResize = setupTaskNotesImageResize(image, this.data.width, this.onResize, record);
    }
  }

  async withOriginal(element, action) {
    try {
      const record = await this.findRecord(this.data.id);
      if (this.element === element && record?.blob instanceof Blob) {action({ ...this.data, blob: record.blob });}
    } catch (error) {
      console.warn("Failed to open the original Notes image.", error);
    }
  }

  async save() {
    const data = this.data;
    if (this.pendingWrite && !await this.pendingWrite) {return {};}
    return data ?? {};
  }

  validate(data) {return Boolean(normalizeTaskNotesAttachment(data));}

  removed() {this.destroy();}

  destroy() {
    this.element = null;
    this.cleanupImageActions?.();
    this.cleanupImageActions = null;
    this.cleanupImageResize?.();
    this.cleanupImageResize = null;
    if (this.url) {URL.revokeObjectURL(this.url); this.url = null;}
  }
}

export function createTaskNotesAttachmentSession() {
  const pending = new Map();
  const previewLoads = new Set();
  let initialPreviewCount = 0, initialPreviewsPending = 0, initialPreviewsReady = null, finishInitialPreviews;

  function prepareInitialPreviews(blocks) {
    initialPreviewCount = blocks.filter((block) => block.type === TASK_NOTES_ATTACHMENT_BLOCK_TYPE).length;
    initialPreviewsPending = initialPreviewCount;
    if (initialPreviewCount) {
      initialPreviewsReady = new Promise((resolve) => {finishInitialPreviews = resolve;});
    }
  }

  function trackPreviewLoad(load) {
    const initial = initialPreviewCount > 0;
    if (initial) {initialPreviewCount -= 1;}
    previewLoads.add(load);
    function finish() {
      previewLoads.delete(load);
      if (!initial) {return;}
      initialPreviewsPending -= 1;
      if (!initialPreviewsPending) {finishInitialPreviews();}
    }
    void load.then(finish, finish);
  }

  function storeFiles(files) {
    const { records, previews, write } = prepareTaskNotesAttachments(files);
    const saved = write.then(() => true, (error) => {
      console.warn("Failed to save Notes attachments.", error);
      return false;
    });
    records.forEach((record, index) => pending.set(record.id, { record, saved, preview: previews[index] }));
    void saved.then(() => records.forEach(({ id }) => pending.delete(id)));
    return records.map(normalizeTaskNotesAttachment);
  }

  return {
    storeFiles,
    getAttachment: (id) => pending.get(id)?.record ?? getTaskNotesAttachment(id),
    async getPreview(id) {
      const entry = pending.get(id);
      return entry ? await entry.preview ?? entry.record : loadTaskNotesAttachmentPreview(id);
    },
    getPendingWrite: (id) => pending.get(id)?.saved,
    prepareInitialPreviews,
    getInitialPreviewsReady: () => initialPreviewsReady,
    trackPreviewLoad,
    waitForPreviews: () => Promise.allSettled(previewLoads)
  };
}

function insertAttachmentBlocks(blocks, files, anchorIndex) {
  const anchor = anchorIndex >= 0 ? blocks.getBlockByIndex(anchorIndex) : null;
  const replace = Boolean(anchor?.isEmpty && anchor.name !== TASK_NOTES_ATTACHMENT_BLOCK_TYPE);
  let index = replace ? anchorIndex : anchorIndex + 1;
  files.forEach((file, offset) => {
    blocks.insert(TASK_NOTES_ATTACHMENT_BLOCK_TYPE, file, undefined, index, false, replace && offset === 0);
    index += 1;
  });
  let next = index < blocks.getBlocksCount() ? blocks.getBlockByIndex(index) : null;
  if (!next || next.name === TASK_NOTES_ATTACHMENT_BLOCK_TYPE) {
    next = blocks.insert("paragraph", {}, undefined, index, false);
  }
  return next;
}

export function insertTaskNotesAttachments(editor, files, targetBlockId) {
  const { blocks, caret } = editor;
  const currentIndex = targetBlockId ? blocks.getBlockIndex(targetBlockId) : blocks.getCurrentBlockIndex();
  const anchorIndex = currentIndex >= 0 ? currentIndex : blocks.getBlocksCount() - 1;
  const next = insertAttachmentBlocks(blocks, files, anchorIndex);
  caret.setToBlock(next, "start");
}

export async function appendMountedNotesAttachmentBlocks(files, {
  holder, initialization, getEditor, getPendingMutation, getQueuedSave, isDestroyed, canInsert, beforeInsert, onInsert
}) {
  await initialization;
  await getEditor()?.isReady;
  await getPendingMutation();
  await getQueuedSave();
  if (isDestroyed()) {return false;}
  if (!canInsert()) {throw new Error("Notes editor is unavailable");}
  beforeInsert();
  const { blocks } = getEditor();
  insertAttachmentBlocks(blocks, files, blocks.getBlocksCount() - 1);
  onInsert();
  await getQueuedSave();
  if (holder.dataset.editorState === "error") {throw new Error("Could not save Notes");}
  return true;
}

export function setupTaskNotesAttachmentInput(holder, input) {
  const { getEditor, session, canInsert, beforeInsert, onInsert } = input;
  function handleFiles(event) {
    if (event.defaultPrevented || !canInsert()) {return;}
    const target = event.target?.closest?.(TASK_NOTES_BLOCK_WITH_ID_SELECTOR);
    if (!target && !event.dataTransfer && event.target !== holder) {return;}
    const files = getTaskNotesAttachmentFiles(event.clipboardData ?? event.dataTransfer);
    if (!files.length) {return;}
    event.preventDefault();
    event.stopImmediatePropagation();
    beforeInsert();
    insertTaskNotesAttachments(getEditor(), session.storeFiles(files), target?.dataset.id);
    onInsert();
  }

  function handleFileDragOver(event) {
    if (!canInsert() || !event.dataTransfer?.types.includes("Files")) {return;}
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
  }

  holder.addEventListener("paste", handleFiles, true);
  holder.addEventListener("drop", handleFiles, true);
  holder.addEventListener("dragover", handleFileDragOver, true);
  function cleanup() {
    holder.removeEventListener("paste", handleFiles, true);
    holder.removeEventListener("drop", handleFiles, true);
    holder.removeEventListener("dragover", handleFileDragOver, true);
  }
  return Object.assign(cleanup, {
    appendAttachmentBlocks: (files) => appendMountedNotesAttachmentBlocks(files, { ...input, holder })
  });
}
