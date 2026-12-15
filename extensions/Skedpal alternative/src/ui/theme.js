import { DARK_CALENDAR_PRIORITY_FILLS, TASK_PRIORITY_COLOR_HEX } from "../core/constants.js";

export const themeColors = {
  slate100: "#f5f5f5",
  slate400: "#a1a1aa",
  slate500: "#52525b",
  slate800: "#27272a",
  slate950: "#18181b",

  lime100: "#d9f99d",
  lime400: "#a3e635",
  lime500: "#84cc17",
  lime600: "#65a30e",
  lime400Glow: "rgba(163, 230, 53, 0.17)",

  green200: "#86efad",
  green500: "#22c55f",
  green600: "#16a34b",
  green800: "#166534",

  emerald100: "#bbf7d1",
  emerald900: "#0a2416",

  teal400: "#2dd4c0",
  teal600: "#0d9489",

  sky400: "#38bdf9",
  sky600: "#0284c8",

  blue400: "#60a5fb",
  blue500: "#3b82f7",
  blue600: "#2563ec",

  indigo400: "#818cf9",
  indigo600: "#4f46e6",

  amber400: "#fbbf25",
  amber600: "#d97707",
  amber900: "#451a04",

  yellow400: "#facc16",
  yellow600: "#ca8a05",

  orange400: "#fb923d",
  orange500: "#e41e40",
  orange600: "#ea580d",

  red400: "#f87172",
  red600: "#dc2627",

  cyan400: "#22d3ef",
  cyan600: "#0891b3",

  purple500: "#a855f8",
  violet400: "#a78bfb",
  violet600: "#7c3aee",

  fuchsia400: "#e879fa",
  fuchsia600: "#c026d4",

  pink400: "#f472b7",
  pink600: "#db2778",

  rose400: "#fb7186",
  rose600: "#e11d49",

  googleCalendarDarkSurface: "#202124",
  googleCalendarDarkText: "#e3e3e3",
  black: "#000000",
  white: "#ffffff"
};


export const themeVars = {
  "--color-black-rgb": "0, 0, 0",
  "--color-white-rgb": "255, 255, 255",
  "--calendar-google-dark-surface": themeColors.googleCalendarDarkSurface,
  "--calendar-google-dark-text": themeColors.googleCalendarDarkText,
  "--color-slate-980": themeColors.slate950,
  "--color-slate-980-rgb": "24, 24, 27",
  "--color-slate-950": themeColors.slate950,
  "--color-slate-900": themeColors.slate800,
  "--color-slate-850": themeColors.slate800,
  "--color-slate-800": themeColors.slate800,
  "--color-slate-700": themeColors.slate500,
  "--color-slate-600": themeColors.slate500,
  "--color-slate-500": themeColors.slate500,
  "--color-slate-500-alt": "#64748b",
  "--color-slate-400": themeColors.slate400,
  "--color-slate-300": themeColors.slate100,
  "--color-slate-200": themeColors.slate100,
  "--color-slate-100": themeColors.slate100,
  "--color-slate-800-rgb": "39, 39, 42",
  "--color-slate-700-rgb": "82, 82, 91",
  "--color-slate-600-rgb": "82, 82, 91",
  "--color-slate-500-rgb": "82, 82, 91",
  "--color-slate-400-rgb": "161, 161, 170",
  "--color-lime-400": themeColors.lime400,
  "--color-lime-300": themeColors.lime100,
  "--color-lime-200": themeColors.lime100,
  "--color-lime-100": themeColors.lime100,
  "--color-lime-400-rgb": "163, 230, 53",
  "--color-lime-500": themeColors.lime500,
  "--color-lime-500-rgb": "132, 204, 22",
  "--color-green-500": themeColors.green500,
  "--color-green-400": themeColors.green500,
  "--color-green-300": themeColors.green200,
  "--color-green-200": themeColors.green200,
  "--color-green-800": themeColors.green800,
  "--color-green-500-rgb": "34, 197, 94",
  "--color-green-400-rgb": "34, 197, 94",
  "--color-green-300-rgb": "134, 239, 172",
  "--color-emerald-900": themeColors.emerald900,
  "--color-emerald-800": themeColors.emerald900,
  "--color-emerald-100": themeColors.emerald100,
  "--color-emerald-200": themeColors.emerald100,
  "--color-teal-400": themeColors.teal400,
  "--color-teal-600": themeColors.teal600,
  "--color-sky-400": themeColors.sky400,
  "--color-sky-200": themeColors.sky400,
  "--color-sky-400-rgb": "56, 189, 248",
  "--color-blue-400": themeColors.blue400,
  "--color-blue-300": themeColors.blue400,
  "--color-blue-500": themeColors.blue500,
  "--color-blue-600": themeColors.blue600,
  "--color-blue-500-rgb": "59, 130, 246",
  "--color-amber-400": themeColors.amber400,
  "--color-amber-300": themeColors.amber400,
  "--color-amber-600": themeColors.amber600,
  "--color-amber-900": themeColors.amber900,
  "--color-yellow-400": themeColors.yellow400,
  "--color-warning-stripe-dark": themeColors.slate950,
  "--color-amber-400-rgb": "251, 191, 36",
  "--color-amber-300-rgb": "251, 191, 36",
  "--color-orange-500": themeColors.orange500,
  "--color-orange-400": themeColors.orange400,
  "--color-orange-300": themeColors.orange400,
  "--color-orange-600": themeColors.orange600,
  "--color-orange-500-rgb": "228, 30, 63",
  "--color-orange-400-rgb": "251, 146, 60",
  "--color-orange-300-rgb": "251, 146, 60",
  "--color-priority-1": TASK_PRIORITY_COLOR_HEX[1],
  "--color-priority-2": TASK_PRIORITY_COLOR_HEX[2],
  "--color-priority-3": TASK_PRIORITY_COLOR_HEX[3],
  "--color-priority-4": TASK_PRIORITY_COLOR_HEX[4],
  "--color-priority-5": TASK_PRIORITY_COLOR_HEX[5],
  "--color-priority-1-rgb": "34, 197, 94",
  "--color-priority-2-rgb": "163, 230, 53",
  "--color-priority-3-rgb": "56, 189, 248",
  "--color-priority-4-rgb": "251, 191, 36",
  "--color-priority-5-rgb": "228, 30, 63",
  "--color-red-400": themeColors.red400,
  "--color-red-400-rgb": "248, 113, 113",
  "--color-red-600": themeColors.red600,
  "--color-red-600-rgb": "220, 38, 39",
  "--color-cyan-400": themeColors.cyan400,
  "--color-cyan-400-rgb": "34, 211, 238",
  "--color-purple-500": themeColors.purple500,
  "--color-fuchsia-400": themeColors.fuchsia400,
  "--color-fuchsia-600": themeColors.fuchsia600,
  "--color-violet-400": themeColors.violet400,
  "--color-violet-600": themeColors.violet600,
  "--color-pink-600": themeColors.pink600,
  "--space-0-15": "0.15rem",
  "--space-0-1": "0.1rem",
  "--space-0-2": "0.2rem",
  "--space-0-25": "0.25rem",
  "--space-0-3": "0.3rem",
  "--space-0-35": "0.35rem",
  "--space-0-4": "0.4rem",
  "--space-0-45": "0.45rem",
  "--space-0-5": "0.5rem",
  "--space-0-55": "0.55rem",
  "--space-0-6": "0.6rem",
  "--space-0-65": "0.65rem",
  "--space-0-7": "0.7rem",
  "--space-0-75": "0.75rem",
  "--space-0-8": "0.8rem",
  "--space-0-85": "0.85rem",
  "--space-0-9": "0.9rem",
  "--space-0-95": "0.95rem",
  "--space-1": "1rem",
  "--space-1-25": "1.25rem",
  "--space-1-5": "1.5rem",
  "--space-1-6": "1.6rem",
  "--space-2": "2rem",
  "--space-2-25": "2.25rem",
  "--space-2-4": "2.4rem",
  "--space-2-5": "2.5rem",
  "--space-3": "3rem",
  "--space-4": "4rem",
  "--space-5": "5rem",
  "--space-6": "6rem",
  "--space-7": "7rem",
  "--space-8": "8rem",
  "--space-9": "9rem",
  "--space-15": "15rem",
  "--space-25": "25rem",
  "--space-34": "34rem",
  "--space-35": "35rem",
  "--space-45": "45rem",
  "--space-55": "55rem",
  "--space-65": "65rem",
  "--space-75": "75rem",
  "--space-85": "85rem",
  "--space-95": "95rem",
  "--size-1px": "1px",
  "--size-2px": "2px",
  "--size-3px": "3px",
  "--size-4px": "4px",
  "--size-6px": "6px",
  "--size-8px": "8px",
  "--size-10px": "10px",
  "--size-12px": "12px",
  "--size-14px": "14px",
  "--size-15px": "15px",
  "--size-16px": "16px",
  "--size-18px": "18px",
  "--size-20px": "20px",
  "--size-24px": "24px",
  "--size-25px": "25px",
  "--size-26px": "26px",
  "--size-28px": "28px",
  "--size-30px": "30px",
  "--size-32px": "32px",
  "--size-35px": "35px",
  "--size-38px": "38px",
  "--size-60px": "60px",
  "--size-70px": "70px",
  "--size-90px": "90px",
  "--size-110px": "110px",
  "--size-180px": "180px",
  "--size-210px": "210px",
  "--size-240px": "240px",
  "--size-260px": "260px",
  "--size-360px": "360px",
  "--size-420px": "420px",
  "--size-520px": "520px",
  "--size-620px": "620px",
  "--size-640px": "640px",
  "--size-780px": "780px",
  "--size-900px": "900px",
  "--size-1440px": "1440px",
  "--size-9999px": "9999px",
  "--radius-ui-xs": "2px",
  "--radius-ui-block": "4px",
  "--radius-ui-sm": "6px",
  "--radius-ui-md": "8px",
  "--radius-ui-lg": "12px",
  "--radius-ui-xl": "16px",
  "--radius-ui-pill": "9999px",
  "--font-body": [
    "ui-sans-serif", "-apple-system", "BlinkMacSystemFont", '"Segoe UI Variable Display"',
    '"Segoe UI"', "Helvetica", '"Apple Color Emoji"', '"Noto Sans Arabic"',
    '"Noto Sans Hebrew"', "Arial", "sans-serif", '"Segoe UI Emoji"', '"Segoe UI Symbol"'
  ].join(", "),
  "--font-size-xxs": "0.7rem",
  "--font-size-tw-xs": "0.75rem",
  "--font-size-tw-sm": "0.875rem",
  "--font-size-tw-base": "1rem",
  "--font-size-tw-2xl": "1.5rem",
  "--font-size-tw-3xl": "1.875rem",
  "--font-size-tw-10px": "10px",
  "--font-size-tw-11px": "11px",
  "--font-size-xs": "0.75rem",
  "--font-size-sm": "0.8rem",
  "--font-size-sm-plus": "0.85rem",
  "--font-size-base": "0.9rem",
  "--font-size-base-plus": "0.95rem",
  "--font-size-lg": "1.25rem",
  "--font-weight-medium": "500",
  "--font-weight-semibold": "600",
  "--font-weight-bold": "700",
  "--font-weight-extrabold": "800",
  "--letter-spacing-wide": "0.08em",
  "--letter-spacing-normal": "0.05em",
  "--letter-spacing-tight": "0.01em",
  "--line-height-tight": "1.1",
  "--line-height-snug": "1.2",
  "--line-height-base": "1.4",
  "--line-height-title": "1.35",
  "--shadow-modal": "0 25px 60px rgba(var(--color-black-rgb), .45),0 0 0 1px rgba(var(--color-slate-400-rgb), .08)",
  "--shadow-card": "0 10px 20px rgba(var(--color-black-rgb), .12)",
  "--shadow-card-lg": "0 15px 30px rgba(var(--color-lime-400-rgb), .25)",
  "--shadow-card-hover": "0 10px 20px rgba(var(--color-black-rgb), .25)",
  "--shadow-input": "0 6px 20px rgba(var(--color-black-rgb), .18)",
  "--shadow-timemap-pill": "0 8px 24px rgba(var(--color-black-rgb), .2)",
  "--shadow-banner": "0 15px 30px rgba(var(--color-black-rgb), .35),0 0 0 1px rgba(var(--color-slate-400-rgb), .12)",
  "--shadow-banner-undo": "0 10px 20px rgba(var(--color-black-rgb), .24)",
  "--shadow-sidebar": "12px 0 35px rgba(var(--color-black-rgb), .25)",
  "--shadow-sidebar-active": "inset 0 1px 0 rgba(var(--color-white-rgb), .02),0 16px 30px rgba(var(--color-black-rgb), .4)",
  "--shadow-complete-outline": "0 0 0 1px rgba(var(--color-green-400-rgb), .18)",
  "--shadow-task-complete": "0 10px 24px rgba(var(--color-black-rgb), .28),0 0 0 1px rgba(var(--color-green-300-rgb), .35)",
  "--shadow-float": "0 6px 12px rgba(var(--color-slate-800-rgb), .45)",
  "--shadow-float-lg": "0 16px 24px rgba(var(--color-slate-800-rgb), .6)",
  "--shadow-tooltip": "0 18px 30px rgba(var(--color-black-rgb), .38),0 0 0 1px rgba(var(--color-slate-400-rgb), .08)",
  "--motion-fast": ".08s",
  "--motion-disclosure": ".06s",
  "--motion-base": ".1s",
  "--motion-ui": ".12s",
  "--motion-medium": ".14s",
  "--motion-slow": ".18s",
  "--motion-modal-open": ".15s",
  "--motion-modal-close": ".15s",
  "--blur-modal": "8px",
  "--blur-calendar": "6px",
  "--z-modal": "40",
  "--z-toolbar": "5",
  "--z-drag": "6",
  "--z-banner": "50",
  "--z-tooltip": "1200"
};

export const DEFAULT_THEME_ID = "dark-graphite";

function rgbFromHex(value) {
  const normalized = String(value || "").replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(normalized)) {return "";}
  return normalized.match(/[0-9a-f]{2}/gi).map((channel) => Number.parseInt(channel, 16)).join(", ");
}

function buildThemePalette({ mode, page, panel, border, muted, text, accent, accentSoft }) {
  const pageRgb = rgbFromHex(page);
  const panelRgb = rgbFromHex(panel);
  const borderRgb = rgbFromHex(border);
  const mutedRgb = rgbFromHex(muted);
  const accentRgb = rgbFromHex(accent);
  return {
    "--color-black-rgb": mode === "light" ? "15, 23, 42" : "0, 0, 0",
    "--color-slate-980": page,
    "--color-slate-980-rgb": pageRgb,
    "--color-slate-950": page,
    "--color-slate-900": panel,
    "--color-slate-850": panel,
    "--color-slate-800": panel,
    "--color-slate-700": border,
    "--color-slate-600": border,
    "--color-slate-500": muted,
    "--color-slate-500-alt": muted,
    "--color-slate-400": muted,
    "--color-slate-300": text,
    "--color-slate-200": text,
    "--color-slate-100": text,
    "--color-slate-800-rgb": panelRgb,
    "--color-slate-700-rgb": borderRgb,
    "--color-slate-600-rgb": borderRgb,
    "--color-slate-500-rgb": mutedRgb,
    "--color-slate-400-rgb": mutedRgb,
    "--color-lime-400": accent,
    "--color-lime-300": accentSoft,
    "--color-lime-200": accentSoft,
    "--color-lime-100": accentSoft,
    "--color-lime-400-rgb": accentRgb,
    "--color-lime-500": mode === "light" ? accentSoft : accent,
    "--color-lime-500-rgb": mode === "light" ? rgbFromHex(accentSoft) : accentRgb
  };
}

function createTheme(id, label, mode, palette) {
  return Object.freeze({ id, label, mode, vars: Object.freeze(palette) });
}

const lightTheme = (id, label, accent, accentSoft, page = "#f8fafc", panel = "#ffffff") =>
  createTheme(id, label, "light", buildThemePalette({
    mode: "light", page, panel, border: "#cbd5e1", muted: "#475569", text: "#0f172a", accent, accentSoft
  }));

const darkTheme = (id, label, accent, accentSoft, page, panel) =>
  createTheme(id, label, "dark", buildThemePalette({
    mode: "dark", page, panel, border: "#52525b", muted: "#a1a1aa", text: "#f5f5f5", accent, accentSoft
  }));

export const THEME_OPTIONS = Object.freeze([
  lightTheme("light-daylight", "Daylight", "#84cc16", "#4d7c0f"),
  lightTheme("light-sky", "Sky", "#0284c7", "#0369a1", "#f0f9ff", "#ffffff"),
  lightTheme("light-lilac", "Lilac", "#7c3aed", "#6d28d9", "#faf5ff", "#ffffff"),
  lightTheme("light-blush", "Blush", "#db2777", "#be185d", "#fff1f2", "#ffffff"),
  lightTheme("light-mint", "Mint", "#059669", "#047857", "#ecfdf5", "#ffffff"),
  lightTheme("light-sand", "Sand", "#b45309", "#92400e", "#fffbeb", "#ffffff"),
  createTheme(DEFAULT_THEME_ID, "Graphite", "dark", {}),
  darkTheme("dark-midnight", "Midnight", "#38bdf8", "#bae6fd", "#0f172a", "#172554"),
  darkTheme("dark-violet", "Violet", "#a78bfa", "#ddd6fe", "#1e1b4b", "#2e1065"),
  darkTheme("dark-forest", "Forest", "#4ade80", "#bbf7d0", "#061b11", "#052e16"),
  darkTheme("dark-ocean", "Ocean", "#22d3ee", "#a5f3fc", "#0c1c28", "#083344"),
  darkTheme("dark-ember", "Ember", "#fb923c", "#fed7aa", "#24160e", "#431407")
]);

export function getThemeOption(themeId) {
  return THEME_OPTIONS.find((option) => option.id === themeId)
    || THEME_OPTIONS.find((option) => option.id === DEFAULT_THEME_ID);
}

export function normalizePriorityColors(colors = {}) {
  return Object.fromEntries(Object.entries(TASK_PRIORITY_COLOR_HEX).map(([priority, fallback]) => {
    const value = String(colors?.[priority] || "").trim();
    const color = /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
    return [priority, color];
  }));
}

function buildPriorityThemeVars(colors) {
  return Object.fromEntries(Object.entries(colors || {}).flatMap(([priority, value]) => {
    const color = String(value || "").trim();
    if (!TASK_PRIORITY_COLOR_HEX[priority] || !/^#[0-9a-f]{6}$/i.test(color)) {return [];}
    return [[`--color-priority-${priority}`, color.toLowerCase()], [`--color-priority-${priority}-rgb`, rgbFromHex(color)]];
  }));
}

function buildCalendarPriorityFillVars(colors, mode) {
  if (mode !== "dark") {return {};}
  return Object.fromEntries(Object.entries(normalizePriorityColors(colors)).flatMap(([priority, color]) => {
    const fill = DARK_CALENDAR_PRIORITY_FILLS[color];
    return fill ? [[`--calendar-priority-${priority}-fill`, fill]] : [];
  }));
}

export function areAnimationsEnabled(
  target = typeof document !== "undefined" ? document.documentElement : null
) {
  return target?.dataset?.animationsEnabled !== "false";
}

export function applyAnimationsSetting(
  target = typeof document !== "undefined" ? document.documentElement : null,
  animationsEnabled = true
) {
  if (!target?.dataset) {return;}
  target.dataset.animationsEnabled = animationsEnabled === false ? "false" : "true";
}

export function applyTheme(
  target = typeof document !== "undefined" ? document.documentElement : null,
  themeId = DEFAULT_THEME_ID,
  priorityColors = {}
) {
  if (!target || !target.ownerDocument) {return;}
  const doc = target.ownerDocument;
  const theme = getThemeOption(themeId);
  let style = doc.getElementById("skedpal-theme");
  if (!style) {
    style = doc.createElement("style");
    style.id = "skedpal-theme";
    doc.head?.appendChild(style);
  }
  const vars = Object.entries({
    ...themeVars,
    ...theme.vars,
    ...buildPriorityThemeVars(priorityColors),
    ...buildCalendarPriorityFillVars(priorityColors, theme.mode)
  })
    .map(([key, value]) => `${key}:${value};`)
    .join("");
  target.dataset.themeId = theme.id;
  target.dataset.themeMode = theme.mode;
  style.textContent = `:root{${vars}color-scheme:${theme.mode};}`;
}
