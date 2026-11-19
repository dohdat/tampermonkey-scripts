export function resolveCalendarModalRef(current, id) {
  if (current && current.isConnected !== false) {return current;}
  return document.getElementById(id);
}

export function setCalendarModalText(ref, fallbackId, value) {
  const node = resolveCalendarModalRef(ref, fallbackId);
  if (node) {
    node.textContent = value;
  }
}

export function setCalendarModalValue(ref, fallbackId, value) {
  const node = resolveCalendarModalRef(ref, fallbackId);
  if (node) {
    node.value = value;
  }
}

export function setCalendarModalChecked(ref, fallbackId, checked) {
  const node = resolveCalendarModalRef(ref, fallbackId);
  if (node) {
    node.checked = checked;
  }
}

export function setCalendarModalEyebrow(ref, text) {
  const node = resolveCalendarModalRef(ref, "calendar-event-modal-eyebrow");
  if (node) {
    const shouldShow = Boolean(text);
    node.textContent = text || "";
    node.classList.toggle("hidden", !shouldShow);
    node.hidden = !shouldShow;
    if (node.style) {
      node.style.display = shouldShow ? "" : "none";
    }
  }
}

export function setCalendarModalToolbarVisibility(ref, visible) {
  const node = resolveCalendarModalRef(ref, "calendar-event-modal-toolbar");
  if (!node) {return;}
  node.classList.toggle("hidden", !visible);
  node.hidden = !visible;
  if (node.style) {
    node.style.display = visible ? "" : "none";
  }
}

export function setCalendarActionInputVisibility(inputRef, fallbackId, visible) {
  const input = resolveCalendarModalRef(inputRef, fallbackId);
  if (!input) {return;}
  input.classList.toggle("hidden", !visible);
  input.setAttribute("aria-hidden", visible ? "false" : "true");
  input.disabled = !visible;
  input.hidden = !visible;
  if (input.style) {
    input.style.display = visible ? "" : "none";
  }
}
