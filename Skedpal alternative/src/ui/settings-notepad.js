import {
  getNotepadAutoOpenUrlPatternError,
  normalizeNotepadAutoOpenUrlPatterns,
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

export function initNotepadAutoOpenSetting(
  persistSettingsSafely,
  input = domRefs.notepadAutoOpenPatternsInput
) {
  if (!input) {return () => {};}
  updateNotepadAutoOpenPatternsInputValue(input);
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
  input.addEventListener("change", handleChange);
  return () => {
    input.removeEventListener("change", handleChange);
  };
}
