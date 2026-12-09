import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { runInNewContext } from "node:vm";
import { describe, it } from "mocha";
import { THEME_OPTIONS, themeVars } from "../src/ui/theme.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function readProjectFile(...segments) {
  return fs.readFileSync(path.join(projectRoot, ...segments), "utf8");
}

describe("index bootstrap", () => {
  it("inlines the app shell and modals instead of fetching partials at runtime", () => {
    const markup = readProjectFile("pages", "index.html");

    assert.ok(markup.includes('data-test-skedpal="app-shell"'));
    assert.ok(markup.includes('data-test-skedpal="task-form-wrap"'));
    assert.ok(markup.includes('src="../src/ui/page.js"'));
    assert.ok(!markup.includes('src="../src/ui/bootstrap.js"'));
    assert.ok(!markup.includes('id="app-shell-root"'));
    assert.ok(!markup.includes('id="modals-root"'));
  });

  it("includes the Google Calendar banner reminder setting in the loaded shell", () => {
    const markup = readProjectFile("pages", "index.html");

    assert.ok(markup.includes('data-test-skedpal="google-calendar-event-reminder-label"'));
    assert.ok(markup.includes('id="google-calendar-event-reminder-minutes"'));
    assert.ok(markup.includes("Default reminder"));
  });

  it("shows only the startup indicator until the initial workspace is ready", () => {
    const markup = readProjectFile("pages", "index.html");
    const pageScript = readProjectFile("src", "ui", "page.js");
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(markup.includes('data-skedpal-booting="true"'));
    assert.ok(markup.includes('data-test-skedpal="page-body"'));
    assert.ok(markup.includes('role="status" data-test-skedpal="page-loading-status"'));
    const iconPreload = '<link rel="preload" as="image" href="../icons/icon48.png" fetchpriority="high" data-test-skedpal="page-loading-icon-preload" />';
    assert.ok(markup.includes(iconPreload));
    assert.ok(markup.indexOf(iconPreload) < markup.indexOf('rel="stylesheet"'));
    assert.ok(markup.includes('<img src="../icons/icon48.png" width="48" height="48" alt="" decoding="sync" data-test-skedpal="page-loading-icon" />'));
    assert.match(css, /\[data-test-skedpal="page-loading-status"\]\{[^}]*z-index:var\(--z-modal,1\)/);
    assert.match(markup, /class="sr-only" data-test-skedpal="page-loading-label">Loading SkedPal/);
    assert.match(css, /@media \(prefers-reduced-motion:no-preference\)\{\s*:root:not\(\[data-animations-enabled="false"\]\) \[data-test-skedpal="page-loading-icon"\]\{animation:skedpalLoadingPulse/);
    assert.match(markup, /body\[data-skedpal-booting="true"\] \[data-test-skedpal="app-shell"\],\s*body\[data-skedpal-booting="true"\] \[data-test-skedpal="floating-actions"\]\{visibility:hidden;opacity:0;\}/);
    assert.ok(css.includes('html:has(>body[data-skedpal-booting="true"]){scrollbar-color:transparent transparent}'));
    assert.ok(css.includes("html{overflow-y:scroll;scrollbar-gutter:stable}"));
    assert.match(markup, /data-test-skedpal="app-shell"\s+inert/);
    assert.match(markup, /data-test-skedpal="floating-actions"\s+inert/);
    assert.ok(css.includes('body:not([data-skedpal-booting="true"]) [data-test-skedpal="page-loading-status"]{display:none}'));
    assert.ok(!css.includes('body[data-skedpal-booting="true"] [data-test-skedpal="app-shell"]'));
    assert.ok(pageScript.includes('domRefs.appShell?.removeAttribute("inert")'));
    assert.ok(pageScript.includes('domRefs.floatingActions?.removeAttribute("inert")'));
    assert.ok(pageScript.includes('document.body?.removeAttribute("data-skedpal-booting")'));
    assert.ok(pageScript.includes('document.body.dataset.skedpalBooted = "true"'));
    assert.match(pageScript, /\]\);\s*mountVisibleTaskViewportRows\(\);\s*pushNavigation\(initialZoom\);/);
    assert.ok(!pageScript.includes("waitForStableRender"));
  });

  it("selects the cached light or dark theme before the first page paint", () => {
    const markup = readProjectFile("pages", "index.html");
    const pageScript = readProjectFile("src", "ui", "page.js");
    const bootstrapScript = readProjectFile("src", "ui", "theme-bootstrap.js");

    assert.ok(markup.includes('src="../src/ui/theme-bootstrap.js"'));
    assert.ok(!markup.includes("skedpal-theme-id-v1"));
    assert.ok(bootstrapScript.includes("skedpal-theme-id-v1"));
    assert.ok(markup.indexOf('src="../src/ui/theme-bootstrap.js"') < markup.indexOf('<style id="skedpal-theme">'));
    assert.ok(markup.indexOf('src="../src/ui/theme-bootstrap.js"') < markup.indexOf('<style id="skedpal-bootstrap-style">'));
    assert.ok(pageScript.includes("applyTheme(document.documentElement, document.documentElement.dataset.themeId);"));

    for (const { id, mode } of THEME_OPTIONS) {
      const classes = new Set(["dark"]);
      const root = {
        dataset: {},
        classList: { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) }
      };
      runInNewContext(bootstrapScript, {
        document: { documentElement: root },
        localStorage: { getItem: () => id }
      });
      assert.equal(root.dataset.themeId, id);
      assert.equal(root.dataset.themeMode, mode);
      assert.equal(classes.has("dark"), mode === "dark");
    }
  });

  it("includes the current palette for every cached startup theme in the built CSS", () => {
    const css = readProjectFile("styles", "tailwind.css");
    for (const { id, vars } of THEME_OPTIONS) {
      const page = vars["--color-slate-950"] ?? themeVars["--color-slate-950"];
      const panel = vars["--color-slate-900"] ?? themeVars["--color-slate-900"];
      assert.ok(css.includes(`[data-test-skedpal="workspace-root"][data-theme-id="${id}"]{--skedpal-bootstrap-page:${page};--skedpal-bootstrap-panel:${panel}}`));
    }
  });

  it("opens right-click create-task intents in the property layout before slow calendar hydration work", () => {
    const pageScript = readProjectFile("src", "ui", "page.js");
    assert.match(pageScript, /await Promise\.all\(\[\s*loadTasks\(\{[^}]*settingsReady[^}]*\}\),\s*loadTaskTemplates\(\)/);
    assert.match(pageScript, /requestAnimationFrame\(queuePostStartupWork\)/);
    assert.match(pageScript, /if \(!isCalendarVisible\(\) \|\| parseNewTaskFromUrl\(\)/);
    assert.match(pageScript, /const calendarRefresh = calendarPrepared \? undefined : refreshStartupCalendar\(\);/);
    assert.match(pageScript, /\.finally\(\(\) => \{\s*finishPageBoot\(\);\s*handleNewTaskIntentFromUrl\(\);/);
    assert.ok(pageScript.includes("openNewTaskWithDefaults({ ...payload, propertyLayout: true });"));
    assert.ok(pageScript.includes("if (newTaskIntentHandled) {return false;}"));
  });

  it("finishes loading the visible Google Calendar before revealing the workspace", () => {
    const pageScript = readProjectFile("src", "ui", "page.js");
    assert.match(pageScript, /hydrate\(\)\s*\.then\(prepareVisibleStartupCalendar\)\s*\.then\(schedulePostStartupWork\)/);
    assert.match(pageScript, /await refreshStartupCalendar\(CALENDAR_STARTUP_REQUEST_TIMEOUT_MS\)/);
    assert.match(pageScript, /requestTimeoutMs\s*\}\);\s*if \(visible && isCalendarVisible\(\)\) \{\s*await renderCalendar\(\)/);
  });

  it("builds TimeMap cards when the Settings panel first needs them", () => {
    const pageScript = readProjectFile("src", "ui", "page.js");
    const settingsScript = readProjectFile("src", "ui", "settings.js");

    assert.ok(!pageScript.includes("renderTimeMapList"));
    assert.match(settingsScript, /activeView === "settings" &&\s*state.settingsActiveSection === SETTINGS_SECTION_TIMEMAPS &&\s*domRefs.timeMapList\?\.childElementCount === 0/);
    assert.ok(settingsScript.includes("initSettingsSectionNav(syncSettingsPanels)"));
  });

  it("leaves Calendar initialization to the selected view", () => {
    const pageScript = readProjectFile("src", "ui", "page.js");

    assert.ok(pageScript.includes("initViewFromUrl(parseViewFromUrl);"));
    assert.ok(!pageScript.includes("initCalendarView"));
  });
});
