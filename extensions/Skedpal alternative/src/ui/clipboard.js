export async function writeTextToClipboard(text) {
  if (typeof navigator?.clipboard?.writeText === "function") {
    await navigator.clipboard.writeText(text);
    return;
  }
  if (
    typeof document?.createElement !== "function" ||
    !document.body ||
    typeof document.execCommand !== "function"
  ) {
    throw new Error("Clipboard API unavailable.");
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);
  textarea.focus?.();
  textarea.select?.();
  const didCopy = document.execCommand("copy");
  textarea.remove?.();
  if (!didCopy) {
    throw new Error("Clipboard copy failed.");
  }
}
