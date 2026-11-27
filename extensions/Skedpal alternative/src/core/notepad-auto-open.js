import { ONLINE_NOTEPAD_URL } from "../constants.js";
import {
  NOTEPAD_AUTO_OPEN_PAGE_URL_SETTINGS_KEY,
  NOTEPAD_AUTO_OPEN_URL_PATTERNS_SETTINGS_KEY
} from "./constants.js";

function isHttpUrl(url) {
  try {
    const parsedUrl = new URL(url);
    return parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:";
  } catch {
    return false;
  }
}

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

export function normalizeNotepadAutoOpenPageUrl(value) {
  const pageUrl = String(value || "").trim();
  if (!pageUrl) {return ONLINE_NOTEPAD_URL;}
  try {
    return new URL(pageUrl).toString();
  } catch {
    return pageUrl;
  }
}

export function getNotepadAutoOpenPageUrlError(value) {
  const pageUrl = normalizeNotepadAutoOpenPageUrl(value);
  try {
    new URL(pageUrl);
  } catch {
    return "Enter a valid Online Notepad page URL.";
  }
  return isHttpUrl(pageUrl) ? "" : "Use an HTTP or HTTPS Notepad page URL.";
}

export function getNotepadAutoOpenPageUrl(settings = {}) {
  const pageUrl = normalizeNotepadAutoOpenPageUrl(
    settings[NOTEPAD_AUTO_OPEN_PAGE_URL_SETTINGS_KEY]
  );
  return getNotepadAutoOpenPageUrlError(pageUrl) ? ONLINE_NOTEPAD_URL : pageUrl;
}

export function isNotepadAutoOpenPageUrl(url, settings = {}) {
  const pageUrl = getNotepadAutoOpenPageUrl(settings);
  try {
    const targetUrl = new URL(url);
    const configuredUrl = new URL(pageUrl);
    return targetUrl.href === configuredUrl.href || (
      configuredUrl.origin === new URL(ONLINE_NOTEPAD_URL).origin &&
      targetUrl.origin === configuredUrl.origin
    );
  } catch {
    return false;
  }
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

export {
  NOTEPAD_AUTO_OPEN_PAGE_URL_SETTINGS_KEY,
  NOTEPAD_AUTO_OPEN_URL_PATTERNS_SETTINGS_KEY
};
