import {
  handleGlobalSearchSavedFilterDragEnd,
  handleGlobalSearchSavedFilterDragOver,
  handleGlobalSearchSavedFilterDragStart,
  handleGlobalSearchSavedFilterDrop
} from "./global-search-saved-filters.js";

export function registerGlobalSearchSavedFilterDragListeners(filters, controller, getActions) {
  if (!filters) {return () => {};}

  function handleFiltersDragStart(event) {
    handleGlobalSearchSavedFilterDragStart(event, controller);
  }

  function handleFiltersDragOver(event) {
    handleGlobalSearchSavedFilterDragOver(event, controller);
  }

  function handleFiltersDrop(event) {
    handleGlobalSearchSavedFilterDrop(event, controller, getActions());
  }

  function handleFiltersDragEnd(event) {
    handleGlobalSearchSavedFilterDragEnd(event, controller);
  }

  filters.addEventListener("dragstart", handleFiltersDragStart);
  filters.addEventListener("dragover", handleFiltersDragOver);
  filters.addEventListener("drop", handleFiltersDrop);
  filters.addEventListener("dragend", handleFiltersDragEnd);

  return function cleanupGlobalSearchSavedFilterDragListeners() {
    filters.removeEventListener("dragstart", handleFiltersDragStart);
    filters.removeEventListener("dragover", handleFiltersDragOver);
    filters.removeEventListener("drop", handleFiltersDrop);
    filters.removeEventListener("dragend", handleFiltersDragEnd);
  };
}
