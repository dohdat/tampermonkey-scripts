import { NOTEPAD_AUTO_OPEN_URL_PATTERNS_SETTINGS_KEY } from "./constants.js";

export function normalizeNotepadAutoOpenUrlPatterns(value) {
  const rawPatterns = Array.isArray(value) ? value : String(value || "").split(/\r?\n/u);
  return [...new Set(rawPatterns.map((pattern) => String(pattern || "").trim()).filter(Boolean))];
}

export function getNotepadAutoOpenUrlPatternError(value) {
  const invalidPattern = normalizeNotepadAutoOpenUrlPatterns(value).find((pattern) => {
    try {
      new RegExp(pattern);
      return false;
    } catch {
      return true;
    }
  });
  return invalidPattern ? `Invalid regular expression: ${invalidPattern}` : "";
}

export function matchesNotepadAutoOpenUrl(url, patterns) {
  const targetUrl = String(url || "").trim();
  if (!targetUrl) {return false;}
  return normalizeNotepadAutoOpenUrlPatterns(patterns).some((pattern) => {
    try {
      return new RegExp(pattern).test(targetUrl);
    } catch {
      return false;
    }
  });
}

export { NOTEPAD_AUTO_OPEN_URL_PATTERNS_SETTINGS_KEY };
