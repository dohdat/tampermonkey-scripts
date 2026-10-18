// Modal drafts must only be dismissed through their explicit controls or keyboard shortcut.
// Keep this compatibility helper while callers are migrated from backdrop dismissal.
export function initModalBackdropClose() {
  return () => {};
}
