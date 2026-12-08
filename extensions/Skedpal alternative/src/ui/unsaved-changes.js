const guards = new WeakMap();

function createGuard(win) {
  const drafts = new Map();
  let observer;

  function cleanup() {
    drafts.clear();
    observer?.disconnect();
    observer = undefined;
    win.removeEventListener("beforeunload", handleBeforeUnload);
  }

  function stop(editor) {
    if (drafts.delete(editor) && !drafts.size) {cleanup();}
  }

  function removeDetachedEditors() {
    for (const editor of drafts.keys()) {
      if (editor.isConnected === false) {stop(editor);}
    }
  }

  function handleBeforeUnload(event) {
    for (const [editor, hasChanges] of drafts) {
      if (editor.isConnected === false || editor.hidden || editor.classList?.contains("hidden")) {
        continue;
      }
      if (hasChanges()) {
        event.preventDefault();
        return;
      }
    }
  }

  return {
    watch(editor, hasChanges) {
      if (!drafts.size) {
        win.addEventListener("beforeunload", handleBeforeUnload);
        if (win.document?.body && win.MutationObserver) {
          observer = new win.MutationObserver(removeDetachedEditors);
          observer.observe(win.document.body, { childList: true, subtree: true });
        }
      }
      drafts.set(editor, hasChanges);
    },
    stop,
    cleanup
  };
}

export function watchEditorDraft(editor, readDraft, hasPendingChanges) {
  const win = globalThis.window;
  if (!editor || !win?.addEventListener || !win.removeEventListener) {return;}
  let guard = guards.get(win);
  if (!guard) {
    guard = createGuard(win);
    guards.set(win, guard);
  }
  const initial = JSON.stringify(readDraft());
  guard.watch(editor, () => hasPendingChanges?.() || JSON.stringify(readDraft()) !== initial);
}

export function stopWatchingEditorDraft(editor) {
  guards.get(globalThis.window)?.stop(editor);
}

export function cleanupUnsavedChanges() {
  guards.get(globalThis.window)?.cleanup();
}
