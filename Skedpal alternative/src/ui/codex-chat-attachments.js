function isImageFile(file) {
  return Boolean(file?.type?.startsWith?.("image/"));
}

function getClipboardFileList(clipboardData) {
  return Array.from(clipboardData?.files || []);
}

function getClipboardItemFiles(clipboardData) {
  return Array.from(clipboardData?.items || [])
    .filter((item) => item?.type?.startsWith?.("image/"))
    .map((item) => item.getAsFile?.())
    .filter(Boolean);
}

export function getCodexChatClipboardImageFiles(event) {
  const clipboardData = event?.clipboardData;
  const files = getClipboardFileList(clipboardData).filter(isImageFile);
  if (files.length) {return files;}
  return getClipboardItemFiles(clipboardData).filter(isImageFile);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (typeof FileReader === "undefined") {
      reject(new Error("Clipboard image reading is not available."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Could not read clipboard image."));
    reader.readAsDataURL(file);
  });
}

export async function readCodexChatImageAttachments(event) {
  const files = getCodexChatClipboardImageFiles(event);
  const attachments = [];
  for (const file of files) {
    attachments.push({
      dataUrl: await readFileAsDataUrl(file),
      name: file.name || "clipboard-image.png",
      type: file.type || "image/png"
    });
  }
  return attachments;
}

export function formatCodexChatAttachmentSummary(attachments = []) {
  const normalized = Array.isArray(attachments) ? attachments : [];
  if (!normalized.length) {return "";}
  return normalized.map((attachment) => `[Image: ${attachment.name || "clipboard-image.png"}]`).join("\n");
}

export function renderCodexChatAttachmentPreviews(container, attachments = [], setTestId) {
  if (!container) {return;}
  container.textContent = "";
  container.classList.toggle("hidden", !attachments.length);
  attachments.forEach((attachment, index) => {
    const chip = setTestId(document.createElement("div"), "codex-chatbot-attachment");
    chip.className = "codex-chatbot__attachment";
    const image = setTestId(document.createElement("img"), "codex-chatbot-attachment-image");
    image.className = "codex-chatbot__attachment-image";
    image.src = attachment.dataUrl;
    image.alt = attachment.name || "Pasted image";
    const label = setTestId(document.createElement("span"), "codex-chatbot-attachment-label");
    label.className = "codex-chatbot__attachment-label";
    label.textContent = attachment.name || "Pasted image";
    const remove = setTestId(document.createElement("button"), "codex-chatbot-attachment-remove");
    remove.className = "codex-chatbot__attachment-remove";
    remove.type = "button";
    remove.textContent = "x";
    remove.setAttribute("aria-label", `Remove ${attachment.name || "pasted image"}`);
    remove.setAttribute("data-codex-attachment-index", String(index));
    chip.appendChild(image);
    chip.appendChild(label);
    chip.appendChild(remove);
    container.appendChild(chip);
  });
}
