import {
  openSubsectionModal,
  handleToggleSectionFavorite,
  handleToggleSubsectionFavorite,
  handleReleaseSubsectionInheritedHold,
  handleSetSubsectionHold,
  handleRenameSection,
  handleRemoveSection,
  handleRemoveSubsection
} from "../sections.js";
import { promptForSubsectionHoldUntil } from "./subsection-hold-date-picker.js";

async function handleSectionActions(action) {
  if (action.favoriteSectionId !== undefined) {
    await handleToggleSectionFavorite(action.favoriteSectionId);
    return true;
  }
  if (action.editSectionId !== undefined) {
    await handleRenameSection(action.editSectionId);
    return true;
  }
  if (action.removeSectionId !== undefined) {
    await handleRemoveSection(action.removeSectionId);
    return true;
  }
  return false;
}

async function handleSubsectionActions(action) {
  if (action.favoriteSubsectionId !== undefined) {
    await handleToggleSubsectionFavorite(action.parentSectionId, action.favoriteSubsectionId);
    return true;
  }
  if (action.holdSubsectionId !== undefined) {
    if (action.holdActive === "true") {
      if (action.holdInherited === "true") {
        await handleReleaseSubsectionInheritedHold(action.parentSectionId, action.holdSubsectionId);
        return true;
      }
      await handleSetSubsectionHold(action.parentSectionId, action.holdSubsectionId, "");
      return true;
    }
    const holdUntil = await promptForSubsectionHoldUntil(action.holdUntil || "");
    if (holdUntil) {
      await handleSetSubsectionHold(action.parentSectionId, action.holdSubsectionId, holdUntil);
    }
    return true;
  }
  if (action.editSubsectionId !== undefined) {
    openSubsectionModal(action.parentSectionId || "", "", action.editSubsectionId);
    return true;
  }
  if (action.removeSubsectionId !== undefined) {
    await handleRemoveSubsection(action.parentSectionId, action.removeSubsectionId);
    return true;
  }
  return false;
}

export async function handleSectionSubsectionActions(action) {
  if (await handleSectionActions(action)) {return true;}
  if (await handleSubsectionActions(action)) {return true;}
  return false;
}
