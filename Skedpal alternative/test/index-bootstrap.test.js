import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, it } from "mocha";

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

  it("hides the static shell until page hydration finishes", () => {
    const markup = readProjectFile("pages", "index.html");
    const pageScript = readProjectFile("src", "ui", "page.js");
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(markup.includes('data-skedpal-booting="true"'));
    assert.ok(markup.includes('data-test-skedpal="page-body"'));
    assert.ok(markup.includes('body[data-skedpal-booting="true"] [data-test-skedpal="app-shell"]'));
    assert.ok(css.includes('body[data-skedpal-booting="true"] [data-test-skedpal="app-shell"],body[data-skedpal-booting="true"] [data-test-skedpal="floating-actions"]{visibility:hidden;opacity:0;pointer-events:none}'));
    assert.ok(pageScript.includes('document.querySelectorAll("[data-test-skedpal=\'task-card\']").length'));
    assert.ok(pageScript.includes('document.body?.removeAttribute("data-skedpal-booting")'));
    assert.ok(pageScript.includes('document.body.dataset.skedpalBooted = "true"'));
    assert.ok(pageScript.includes("TWO_THOUSAND_FIVE_HUNDRED"));
    assert.ok(pageScript.includes("window.setTimeout(completeBoot, TWO_THOUSAND_FIVE_HUNDRED)"));
  });

  it("uses the cached light theme before the first page paint", () => {
    const markup = readProjectFile("pages", "index.html");
    const pageScript = readProjectFile("src", "ui", "page.js");
    const bootstrapScript = readProjectFile("src", "ui", "theme-bootstrap.js");

    assert.ok(markup.includes('src="../src/ui/theme-bootstrap.js"'));
    assert.ok(!markup.includes("skedpal-theme-id-v1"));
    assert.ok(bootstrapScript.includes("skedpal-theme-id-v1"));
    assert.ok(bootstrapScript.includes("pagesByThemeId"));
    assert.ok(bootstrapScript.includes('root.dataset.themeMode = "light"'));
    assert.ok(bootstrapScript.includes('root.style.setProperty("--skedpal-bootstrap-page", page)'));
    assert.ok(bootstrapScript.includes("root.style.backgroundColor = page"));
    assert.ok(markup.includes("--skedpal-bootstrap-page"));
    assert.ok(markup.indexOf('src="../src/ui/theme-bootstrap.js"') < markup.indexOf('<style id="skedpal-theme">'));
    assert.ok(markup.indexOf('src="../src/ui/theme-bootstrap.js"') < markup.indexOf('<style id="skedpal-bootstrap-style">'));
    assert.ok(pageScript.includes("applyTheme(document.documentElement, document.documentElement.dataset.themeId);"));
  });

  it("opens right-click create-task intents in the property layout before slow calendar hydration work", () => {
    const pageScript = readProjectFile("src", "ui", "page.js");
    const loadTemplatesIndex = pageScript.indexOf("await loadTaskTemplates();");
    const intentIndex = pageScript.indexOf("handleNewTaskIntentFromUrl();");
    const calendarRefreshIndex = pageScript.indexOf("const refreshPromise = refreshExternalEvents");

    assert.ok(loadTemplatesIndex !== -1);
    assert.ok(intentIndex !== -1);
    assert.ok(calendarRefreshIndex !== -1);
    assert.ok(loadTemplatesIndex < intentIndex);
    assert.ok(intentIndex < calendarRefreshIndex);
    assert.ok(pageScript.includes("openNewTaskWithDefaults({ ...payload, propertyLayout: true });"));
    assert.ok(pageScript.includes("finishPageBoot();"));
    assert.ok(pageScript.includes("if (newTaskIntentHandled) {return false;}"));
  });
});
