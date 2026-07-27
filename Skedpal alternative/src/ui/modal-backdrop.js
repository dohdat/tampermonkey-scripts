export function isModalBackdropClick(event, modal) {
  return Boolean(modal && event?.target === modal);
}

export function initModalBackdropClose(modal, onClose) {
  if (!modal || typeof modal.addEventListener !== "function" || typeof onClose !== "function") {
    return () => {};
  }

  function handleModalBackdropClick(event) {
    if (!isModalBackdropClick(event, modal)) {return;}
    onClose(event);
  }

  modal.addEventListener("click", handleModalBackdropClick);
  return () => {
    modal.removeEventListener("click", handleModalBackdropClick);
  };
}
