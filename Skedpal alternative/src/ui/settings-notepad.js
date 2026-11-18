import {
  getNotepadAutoOpenPageUrlError,
  getNotepadAutoOpenUrlPatternError,
  normalizeNotepadAutoOpenPageUrl,
  normalizeNotepadAutoOpenUrlPatterns,
  NOTEPAD_AUTO_OPEN_PAGE_URL_SETTINGS_KEY,
  NOTEPAD_AUTO_OPEN_URL_PATTERNS_SETTINGS_KEY
} from "../core/notepad-auto-open.js";
import { domRefs } from "./constants.js";
import { state } from "./state/page-state.js";

export function updateNotepadAutoOpenPatternsInputValue(
  input = domRefs.notepadAutoOpenPatternsInput,
  settings = state.settingsCache
) {
  if (!input) {return;}
  input.value = normalizeNotepadAutoOpenUrlPatterns(
    settings?.[NOTEPAD_AUTO_OPEN_URL_PATTERNS_SETTINGS_KEY]
  ).join("\n");
}

export function updateNotepadAutoOpenPageUrlInputValue(
  input = domRefs.notepadAutoOpenPageUrlInput,
  settings = state.settingsCache
) {
  if (!input) {return;}
  input.value = normalizeNotepadAutoOpenPageUrl(
    settings?.[NOTEPAD_AUTO_OPEN_PAGE_URL_SETTINGS_KEY]
  );
}

export function initNotepadAutoOpenSetting(
  persistSettingsSafely,
  input = domRefs.notepadAutoOpenPatternsInput,
  pageUrlInput = domRefs.notepadAutoOpenPageUrlInput
) {
  if (!input && !pageUrlInput) {return () => {};}
  updateNotepadAutoOpenPatternsInputValue(input);
  updateNotepadAutoOpenPageUrlInputValue(pageUrlInput);
  function handleChange() {
    const patterns = normalizeNotepadAutoOpenUrlPatterns(input.value);
    const error = getNotepadAutoOpenUrlPatternError(patterns);
    input.setCustomValidity?.(error);
    if (error) {
      input.reportValidity?.();
      return;
    }
    input.value = patterns.join("\n");
    persistSettingsSafely(
      { [NOTEPAD_AUTO_OPEN_URL_PATTERNS_SETTINGS_KEY]: patterns },
      "Failed to save Notepad auto-open patterns."
    );
  }
  function handlePageUrlChange() {
    const pageUrl = normalizeNotepadAutoOpenPageUrl(pageUrlInput.value);
    const error = getNotepadAutoOpenPageUrlError(pageUrl);
    pageUrlInput.setCustomValidity?.(error);
    if (error) {
      pageUrlInput.reportValidity?.();
      return;
    }
    pageUrlInput.value = pageUrl;
    persistSettingsSafely(
      { [NOTEPAD_AUTO_OPEN_PAGE_URL_SETTINGS_KEY]: pageUrl },
      "Failed to save the Notepad page URL."
    );
  }
  input?.addEventListener("change", handleChange);
  pageUrlInput?.addEventListener("change", handlePageUrlChange);
  return () => {
    input?.removeEventListener("change", handleChange);
    pageUrlInput?.removeEventListener("change", handlePageUrlChange);
  };
}
