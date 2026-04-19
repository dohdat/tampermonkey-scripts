import { copyIconSvg, noteIconSvg } from "../constants.js";

const TASK_NOTES_COPY_FEEDBACK_MS = 1200;

export function buildReminderDetailItem({ task, buildDetailItemElement, formatDateTime, reminderIconSvg }) {
  const reminders = Array.isArray(task.reminders) ? task.reminders : [];
  const activeReminders = reminders.filter((entry) => !entry.dismissedAt);
  if (!activeReminders.length) {return null;}
  const nextReminder = [...activeReminders].sort((a, b) => {
    const aTime = new Date(a.remindAt).getTime();
    const bTime = new Date(b.remindAt).getTime();
    if (!Number.isFinite(aTime) || !Number.isFinite(bTime)) {return 0;}
    return aTime - bTime;
  })[0];
  const nextLabel = nextReminder?.remindAt
    ? formatDateTime(nextReminder.remindAt)
    : "Unknown time";
  const { item, valueEl } = buildDetailItemElement({
    key: "reminders",
    label: "Reminders",
    iconSvg: reminderIconSvg,
    valueTestId: "task-reminders"
  });
  const countLabel = `${activeReminders.length} reminder${activeReminders.length === 1 ? "" : "s"}`;
  valueEl.textContent = "";
  valueEl.classList.add("task-reminder-value");
  const label = document.createElement("span");
  label.textContent = `${countLabel} - next ${nextLabel}`;
  label.setAttribute("data-test-skedpal", "task-reminders-label");
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "task-reminder-clear-btn";
  clearBtn.dataset.clearReminders = task.id;
  clearBtn.textContent = "x";
  clearBtn.setAttribute("aria-label", "Clear reminders");
  clearBtn.setAttribute("data-test-skedpal", "task-reminder-clear");
  valueEl.appendChild(label);
  valueEl.appendChild(clearBtn);
  return item;
}

function normalizeTaskNotes(task) {
  if (typeof task?.notes !== "string") {return "";}
  return task.notes.replace(/\r\n/g, "\n").trim();
}

async function writeTextToClipboard(text) {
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

export function buildTaskNotesDetails(task, { disableInteractions = false } = {}) {
  const notes = normalizeTaskNotes(task);
  if (!notes) {
    return {
      item: null,
      cleanup: () => {}
    };
  }

  const wrap = document.createElement("div");
  wrap.className = "rounded-xl border border-slate-800/70 bg-slate-950/40 p-3 space-y-2";
  wrap.setAttribute("data-test-skedpal", "task-notes-details");

  const header = document.createElement("div");
  header.className = "flex items-start justify-between gap-2";
  header.setAttribute("data-test-skedpal", "task-notes-header");

  const label = document.createElement("div");
  label.className =
    "inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400";
  label.setAttribute("data-test-skedpal", "task-notes-label");
  label.innerHTML = `${noteIconSvg}<span>Notes</span>`;

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className =
    "inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-700 bg-slate-900/70 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:border-lime-400 hover:text-lime-200";
  copyBtn.setAttribute("aria-label", "Copy notes");
  copyBtn.setAttribute("data-skedpal-tooltip", "Copy notes");
  copyBtn.setAttribute("data-test-skedpal", "task-notes-copy");
  copyBtn.innerHTML = `${copyIconSvg}<span data-test-skedpal="task-notes-copy-label">Copy</span>`;

  const body = document.createElement("div");
  body.className = "whitespace-pre-wrap break-words text-sm leading-5 text-slate-200";
  body.setAttribute("data-test-skedpal", "task-notes");
  body.textContent = notes;

  header.appendChild(label);
  header.appendChild(copyBtn);
  wrap.appendChild(header);
  wrap.appendChild(body);

  let copyResetTimer = null;

  function resetCopyLabel() {
    const labelNode = copyBtn.children?.[1] || null;
    if (labelNode) {
      labelNode.textContent = "Copy";
    }
  }

  async function handleCopyClick(event) {
    event.preventDefault();
    try {
      await writeTextToClipboard(notes);
      const labelNode = copyBtn.children?.[1] || null;
      if (labelNode) {
        labelNode.textContent = "Copied";
      }
      if (copyResetTimer) {
        clearTimeout(copyResetTimer);
      }
      copyResetTimer = setTimeout(() => {
        copyResetTimer = null;
        resetCopyLabel();
      }, TASK_NOTES_COPY_FEEDBACK_MS);
    } catch (error) {
      console.warn("Failed to copy task notes.", error);
      resetCopyLabel();
    }
  }

  if (!disableInteractions) {
    copyBtn.addEventListener("click", handleCopyClick);
  }

  return {
    item: wrap,
    cleanup: () => {
      if (copyResetTimer) {
        clearTimeout(copyResetTimer);
        copyResetTimer = null;
      }
      if (!disableInteractions) {
        copyBtn.removeEventListener("click", handleCopyClick);
      }
    }
  };
}
