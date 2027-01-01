import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, it } from "mocha";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function readProjectFile(...segments) {
  return fs.readFileSync(path.join(projectRoot, ...segments), "utf8").replace(/\r\n/g, "\n");
}

describe("app shell layout", () => {
  it("uses consistent task field labels in the page and its partials", () => {
    const index = readProjectFile("pages", "index.html");
    const partials = {
      "app-shell.html": {
        "task-bulk-edit-min-block-label": "Min block",
        "task-bulk-edit-start-from-label": "Start from",
        "task-bulk-edit-timemap-label": "Allowed TimeMaps",
        "task-bulk-edit-reminder-label": "Reminders"
      },
      "modals.html": {
        "task-min-block-label": "Min block",
        "subsection-task-min-block-label": "Min block",
        "task-subtask-schedule-label": "Subtask scheduling",
        "subsection-subtask-schedule-label": "Subtask scheduling",
        "task-priority-label": "Priority",
        "subsection-task-priority-label": "Priority"
      }
    };
    for (const [partial, labels] of Object.entries(partials)) {
      const markup = readProjectFile("pages", "partials", partial);
      for (const [testId, label] of Object.entries(labels)) {
        const expected = `data-test-skedpal="${testId}">${label}<`;
        assert.ok(markup.includes(expected), testId);
        assert.ok(index.includes(expected), testId);
      }
    }
  });

  it("uses the current anchor visibility value for anchored popovers", () => {
    for (const stylesheet of ["tailwind.input.css", "tailwind.css"]) {
      const css = readProjectFile("styles", stylesheet);
      assert.match(css, /position-visibility:\s*anchor-visible\b/);
      assert.doesNotMatch(css, /position-visibility:\s*anchors-visible\b/);
    }
  });

  it("shows the shared SkedPal mark in the sidebar", () => {
    const { icons } = JSON.parse(readProjectFile("manifest.json"));
    const markPath = icons[128];
    for (const markup of [readProjectFile("pages", "index.html"), readProjectFile("pages", "partials", "app-shell.html")]) {
      const mark = markup.match(/<img\b[^>]*data-test-skedpal="sidebar-mark"[^>]*>/)?.[0] ?? "";
      assert.ok(mark.includes(`src="../${markPath}"`));
      assert.ok(mark.includes('alt=""'));
    }
  });

  it("uses the manifest icons for the toolbar and extension page favicons", () => {
    const manifest = JSON.parse(readProjectFile("manifest.json"));
    assert.deepEqual(Object.keys(manifest.action.default_icon), ["16", "32"]);
    for (const [size, iconPath] of Object.entries(manifest.action.default_icon)) {
      assert.equal(iconPath, manifest.icons[size]);
      for (const page of ["index.html", "reload.html"]) {
        const markup = readProjectFile("pages", page);
        const favicon = markup.match(new RegExp(`<link\\b[^>]*data-test-skedpal="favicon-${size}"[^>]*>`))?.[0] ?? "";
        assert.ok(favicon.includes('rel="icon"'));
        assert.ok(favicon.includes(`sizes="${size}x${size}"`));
        assert.ok(favicon.includes(`href="../${iconPath}"`));
      }
    }
  });

  it("provides a PNG for each declared extension icon size", () => {
    const { icons } = JSON.parse(readProjectFile("manifest.json"));
    assert.deepEqual(Object.keys(icons), ["16", "32", "48", "128"]);
    for (const [size, iconPath] of Object.entries(icons)) {
      const png = fs.readFileSync(path.join(projectRoot, iconPath));
      assert.equal(png.toString("ascii", 12, 16), "IHDR");
      assert.equal(png.readUInt32BE(16), Number(size));
      assert.equal(png.readUInt32BE(20), Number(size));
    }
  });

  it("uses the shared time menu for the calendar event form", () => {
    for (const markup of [readProjectFile("pages", "index.html"), readProjectFile("pages", "partials", "modals.html")]) {
      assert.match(markup, /id="calendar-create-time"\s+class="field-input"\s+type="text"/);
      assert.match(markup, /id="calendar-create-time-menu"\s+class="priority-dropdown__menu hidden"/);
    }
  });

  it("wraps calendar guest chips and scrolls longer lists while keeping emails on one line", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.calendar-guest-picker__chips\{[^}]*flex-wrap:wrap/);
    assert.match(css, /\.calendar-guest-picker__chip-label\{[^}]*white-space:nowrap/);
    assert.match(css, /\.calendar-create-modal \.calendar-guest-picker__chips\{[^}]*max-height:[^;]+;[^}]*overflow-y:auto/);
  });

  it("reveals the task calendar jump button when the task card is hovered", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-summary-calendar,\n.task-card-shell:focus-within .task-summary-calendar,\n.task-summary-row:hover:not(:where([data-task-hover-suppressed] *)) .task-summary-calendar,\n.task-summary-row:focus-within .task-summary-calendar{opacity:1;pointer-events:auto}")
    );
  });

  it("keeps the all-day overflow trigger borderless", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".calendar-all-day-overflow-trigger{display:inline-flex;align-items:center;justify-content:center;min-height:var(--size-22px);padding:0 var(--space-0-55);border:0;border-radius:0;background:transparent;color:var(--color-slate-400);")
    );
    assert.ok(
      css.includes(".calendar-all-day-overflow-trigger:hover,.calendar-all-day-overflow[open] .calendar-all-day-overflow-trigger{background:transparent;color:var(--color-lime-200)}")
    );
  });

  it("shows per-day event counts in place of cards when the all-day row is collapsed", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".calendar-all-day-count{display:none;grid-row:1;"));
    assert.ok(css.includes('.calendar-all-day-row[data-all-day-collapsed="true"]>.calendar-all-day-count{display:block}'));
    assert.ok(css.includes('.calendar-all-day-row[data-all-day-collapsed="true"]>:is(.calendar-all-day-span,.calendar-all-day-col){display:none}'));
  });

  it("keeps the all-day strip and its controls compact", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.calendar-all-day-row\{[^}]*row-gap:var\(--size-2px\);padding-block:var\(--size-2px\)/);
    assert.match(css, /\.calendar-all-day-label\{[^}]*height:var\(--size-20px\)/);
    assert.match(css, /\.calendar-all-day-label\{[^}]*place-self:center end[^}]*white-space:nowrap/);
    assert.match(css, /\.calendar-time-zone\{[^}]*justify-content:flex-end[^}]*white-space:nowrap/);
    assert.ok(css.includes(".calendar-all-day-row>.calendar-event.calendar-all-day-span{min-height:var(--size-20px);padding-block:var(--size-1px)}"));
    assert.ok(css.includes(".calendar-all-day-span>.calendar-event-delete{top:50%;width:var(--size-16px);height:var(--size-16px);translate:0 -50%}"));
  });

  it("insets all-day cards by the timed event gutter and the interior day divider", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.calendar-all-day-span\{[^}]*margin-inline:var\(--size-8px\)/);
    assert.match(css, /\.calendar-all-day-span\[data-calendar-all-day-ends-at-grid-edge="false"\]\{margin-inline-end:calc\(var\(--size-8px\) \+ var\(--size-1px\)\)/);
  });

  it("vertically aligns collapsed calendar-chip title icons", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".calendar-event--all-day.calendar-event--collapsed .calendar-event-title{display:flex;align-items:center;min-width:0;flex:1 1 auto;padding-right:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;-webkit-line-clamp:unset}")
    );
    assert.ok(
      css.includes(".calendar-event--all-day.calendar-event--collapsed .calendar-event-title-main{display:inline-flex;align-items:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;-webkit-line-clamp:unset}")
    );
  });

  it("gives the time range and Delete separate space on collapsed calendar chips", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.calendar-event--all-day\.calendar-event--collapsed \.calendar-event-time\{[^}]*flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis/);
    assert.match(css, /\.calendar-event--collapsed>\.calendar-event-delete\{position:static;flex:0 0 var\(--size-16px\);[^}]*translate:none/);
  });

  it("switches the sidebar into overlay mode below the wide-layout breakpoint", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes("@media (max-width:95.9375rem){")
    );
    assert.match(css, /\.sidebar\{position:fixed;[^}]*overflow-y:auto;[^}]*transform:translate3d\(-100%,0,0\);visibility:hidden/u);
    assert.ok(css.includes('.app-shell[data-sidebar-expanded="true"] .sidebar{transform:translate3d(0,0,0);visibility:visible}'));
    assert.ok(
      css.includes(".sidebar-backdrop{display:block;position:fixed;inset:0;background:rgba(var(--color-slate-980-rgb), .78);z-index:calc(var(--z-modal) - 1);opacity:0;visibility:hidden;pointer-events:none;transition:opacity var(--motion-base) ease,visibility 0s linear var(--motion-base);will-change:opacity}")
    );
    assert.ok(
      css.includes('.app-shell[data-sidebar-expanded="true"] .sidebar-backdrop{opacity:1;visibility:visible;pointer-events:auto;transition-delay:0s}')
    );
    assert.ok(
      css.includes(".notification-center__item--activity{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,max-content) var(--size-26px);grid-template-areas:\"message meta actions\";")
    );
    assert.ok(
      css.includes(".notification-center__item--activity>.notification-center__item-meta{grid-area:meta;justify-self:end;white-space:nowrap}")
    );
    assert.ok(
      css.includes(".notification-center__activity-undo{display:inline-flex;align-items:center;justify-content:center;width:var(--size-26px);height:var(--size-26px);padding:0;")
    );
    assert.ok(
      css.includes(".notification-center__activity-pagination{display:flex;align-items:center;justify-content:flex-end;gap:var(--space-0-45);padding-block:var(--space-0-65)}")
    );
  });

  it("fits notification banners to their message and visible actions", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const selector = /id="notification-banner"[\s\S]*?<\/div>/;
    const shell = readProjectFile("pages", "partials", "app-shell.html").match(selector)?.[0];
    const index = readProjectFile("pages", "index.html").match(selector)?.[0];

    assert.ok(shell);
    assert.strictEqual(index, shell);
    assert.match(shell, /id="notification-zoom"\s+type="button"\s+class="notification-banner__action hidden"/);
    assert.match(shell, /id="notification-undo"\s+type="button"\s+class="notification-banner__action"/);
    assert.match(shell, /aria-label="Dismiss notification"/);
    assert.match(css, /\.notification-banner\s*\{[^}]*width:max-content;max-width:min\(var\(--size-520px\),calc\(100% - var\(--space-2\)\)\)/);
    assert.match(css, /\.notification-banner__message\s*\{[^}]*overflow-wrap:anywhere/);
    assert.match(css, /\.notification-banner :is\(\.notification-banner__action,\.modal-close-btn\):focus-visible\{/);
  });

  it("keeps app modals above the desktop sidebar layer", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const modals = readProjectFile("pages", "partials", "modals.html");
    const appShell = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(
      css.includes(".task-modal--floating{pointer-events:none}")
    );
    assert.ok(
      css.includes(".task-modal__panel--surface{border:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.82);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));box-shadow:0 28px 72px rgba(var(--color-black-rgb),.52),0 0 0 1px rgba(var(--color-slate-700-rgb),.55)}")
    );
    assert.ok(
      css.includes(".task-reminder-modal{z-index:calc(var(--z-modal) + 10);justify-content:flex-end;align-items:flex-start}")
    );
    assert.ok(
      css.includes('body:has(>[data-test-skedpal="bulk-task-hold-date-input"]) .date-picker-modal{z-index:calc(var(--z-modal) + 11)}')
    );
    assert.ok(css.includes('.calendar-create-modal>.task-modal__panel{width:100%;min-width:0;max-width:var(--space-45,720px)}'));
    assert.ok(css.includes('#calendar-create-description:not([data-notes-expanded]){margin:0}'));
    assert.ok(css.includes('#calendar-create-date[readonly]{padding-inline-end:var(--size-32px)}'));
    assert.ok(css.includes('input[data-date-picker][readonly]{caret-color:transparent;cursor:pointer}'));
    assert.ok(modals.includes('class="task-modal task-modal--floating task-reminder-modal hidden"'));
    assert.ok(modals.includes('class="task-modal__panel task-modal__panel--surface" data-test-skedpal="task-reminder-panel"'));
    assert.ok(modals.includes('class="task-modal__actions" data-test-skedpal="task-reminder-actions"'));
    assert.ok(modals.includes('class="task-modal__panel task-modal__panel--surface task-modal__panel--task calendar-event-modal__panel"'));
    assert.ok(modals.includes('class="task-modal__panel task-modal__panel--surface repeat-complete-panel" data-test-skedpal="repeat-complete-panel"'));
    assert.ok(modals.includes('class="task-modal__panel task-modal__panel--surface date-picker-panel" data-test-skedpal="date-picker-panel"'));
    assert.match(modals, /class="task-modal__panel task-modal__panel--surface\b[^"]*" data-test-skedpal="subsection-modal-panel"/);
    assert.ok(modals.includes('class="task-modal__panel task-modal__panel--surface" data-test-skedpal="repeat-modal-panel"'));
    assert.ok(
      modals.indexOf('data-test-skedpal="task-repeat-weekly-mode-all-label"') <
      modals.indexOf('data-test-skedpal="task-repeat-weekly-mode-any-label"')
    );
    const normalizedModals = modals.replace(/\r\n/g, "\n");
    assert.ok(/id="task-start-from"\n\s+type="text"\n\s+class="field-input field-input--clearable"\n\s+data-date-picker="true"\n\s+data-date-picker-hours="true"\n\s+data-date-picker-manual="true"/.test(normalizedModals));
    assert.ok(/id="task-deadline"\n\s+type="text"\n\s+class="field-input field-input--clearable"\n\s+data-date-picker="true"\n\s+data-date-picker-hours="true"\n\s+data-date-picker-manual="true"/.test(normalizedModals));
    assert.ok(normalizedModals.includes('data-test-skedpal="task-guests-field"'));
    assert.ok(normalizedModals.includes('id="task-guests-entry"'));
    assert.ok(normalizedModals.includes('placeholder="Add guest email"'));
    assert.ok(normalizedModals.includes('id="task-guests"'));
    assert.ok(
      css.includes('.task-organization-more__grid>[data-test-skedpal="task-guests-field"]{min-width:0}')
    );
    assert.ok(
      css.includes('@media (min-width:768px){.task-organization-more__grid>[data-test-skedpal="task-guests-field"]{grid-column:span 2}}')
    );
    assert.ok(
      css.includes('.task-organization-more__grid [data-test-skedpal="task-guests-picker"]{flex-wrap:nowrap}')
    );
    assert.ok(
      css.includes('.task-organization-more__grid [data-test-skedpal="task-guests-picker"]:has(.calendar-guest-picker__chip) .calendar-guest-picker__chips{flex:1 1 auto;max-width:calc(100% - (var(--space-4) * 2));min-width:0}')
    );
    assert.ok(
      css.includes('.task-organization-more__grid [data-test-skedpal="task-guests-picker"]:has(.calendar-guest-picker__chip) .calendar-guest-picker__input{flex:0 0 calc(var(--space-4) * 2);min-width:0}')
    );
    const indexMarkup = readProjectFile("pages", "index.html");
    const normalizedIndexMarkup = indexMarkup.replace(/\r\n/g, "\n");
    assert.ok(/id="task-start-from"\n\s+type="text"\n\s+class="field-input field-input--clearable"\n\s+data-date-picker="true"\n\s+data-date-picker-hours="true"\n\s+data-date-picker-manual="true"/.test(normalizedIndexMarkup));
    assert.ok(/id="task-deadline"\n\s+type="text"\n\s+class="field-input field-input--clearable"\n\s+data-date-picker="true"\n\s+data-date-picker-hours="true"\n\s+data-date-picker-manual="true"/.test(normalizedIndexMarkup));
    assert.ok(normalizedIndexMarkup.includes('data-test-skedpal="task-guests-field"'));
    assert.ok(normalizedIndexMarkup.includes('id="task-guests-entry"'));
    assert.ok(normalizedIndexMarkup.includes('placeholder="Add guest email"'));
    assert.ok(normalizedIndexMarkup.includes('id="task-guests"'));
    const deferInput = /id="calendar-event-modal-defer-date"\s+type="text"\s+class="calendar-event-modal__defer-input"\s+data-date-picker="true"\s+data-date-picker-hours="true"\s+data-date-picker-manual="true"\s+data-date-picker-default-next-day-when-today="true"\s+data-test-skedpal="calendar-event-modal-defer-date"/;
    assert.match(normalizedModals, deferInput);
    assert.match(normalizedIndexMarkup, deferInput);
    assert.ok(!normalizedModals.includes('data-test-skedpal="calendar-event-modal-pin"'));
    assert.ok(!normalizedIndexMarkup.includes('data-test-skedpal="calendar-event-modal-pin"'));
    assert.ok(normalizedModals.includes('data-test-skedpal="calendar-event-modal-collapse"'));
    assert.ok(normalizedIndexMarkup.includes('data-test-skedpal="calendar-event-modal-collapse"'));
    assert.ok(normalizedModals.includes('data-test-skedpal="calendar-event-modal-duplicate"'));
    assert.ok(normalizedIndexMarkup.includes('data-test-skedpal="calendar-event-modal-duplicate"'));
    assert.ok(appShell.includes('class="hidden task-modal__panel task-modal__panel--surface timemap-modal__panel"'));
    assert.ok(
      css.includes(".sidebar{width:var(--app-sidebar-width);background:linear-gradient(180deg,var(--color-slate-900),var(--color-slate-950));border-right:var(--size-1px) solid var(--color-slate-850);padding:var(--space-1-5) var(--space-1);display:flex;flex-direction:column;gap:var(--space-1-5);box-shadow:var(--shadow-sidebar);position:sticky;top:0;z-index:calc(var(--z-modal) - 2);height:100vh;overflow:visible;isolation:isolate;transition:transform var(--motion-slow) ease}")
    );
  });

  it("puts Defer between Edit and More actions in both calendar preview templates", () => {
    for (const markup of [readProjectFile("pages", "index.html"), readProjectFile("pages", "partials", "modals.html")]) {
      const toolbar = markup.match(/<div id="calendar-event-modal-toolbar"[^>]*>[\s\S]*?<\/div>/)?.[0];
      assert.match(toolbar, /data-calendar-event-action="edit"[\s\S]*class="calendar-event-modal__icon-btn" data-calendar-event-action="defer"[\s\S]*data-test-skedpal="calendar-event-modal-more-control"/);
      assert.strictEqual(markup.match(/data-calendar-event-action="defer"/g)?.length, 1);
    }
  });

  it("renders the same bulk duplicate dialog in both page templates", () => {
    const dialogPattern = /<div\s+id="task-bulk-duplicate-dialog"[\s\S]*?<\/form>\s*<\/div>/;
    const dialog = readProjectFile("pages", "partials", "modals.html").match(dialogPattern)?.[0];
    assert.ok(dialog);
    assert.strictEqual(readProjectFile("pages", "index.html").match(dialogPattern)?.[0], dialog);
    assert.match(dialog, /role="dialog"/);
    assert.match(dialog, /<form[^>]*data-test-skedpal="task-bulk-duplicate-form"/);
    assert.match(dialog, /value="cancel"[^>]+autofocus/);
    assert.match(dialog, /value="duplicate"/);
  });

  it("keeps bulk edit compact and opens More fields in separate panels", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.task-bulk-edit-panel,[^{]+\{[^}]*width:fit-content;max-width:100%/);
    assert.match(css, /\.task-bulk-edit-panel__fields\{[^}]*flex-wrap:wrap/);
    assert.match(css, /@container \(max-width:680px\)\{\s*\.task-bulk-edit-panel\{width:100%\}/);
    assert.match(css, /\.task-bulk-edit-more-panel\{[^}]*anchor-name:--bulk-edit-more-panel/);
    assert.match(css, /:is\(\.task-bulk-edit-popover,\.task-bulk-edit-move-panel\):popover-open\{[^}]*position:fixed;[^}]*position-anchor:--bulk-edit-more-panel;position-area:inline-end span-block-start;[^}]*position-try-fallbacks:flip-inline,block-start span-inline-start,--bulk-edit-more-overlap/);
    assert.match(css, /@position-try --bulk-edit-more-overlap\{\s*position-area:span-block-start span-inline-start;justify-self:end/);
    assert.match(css, /\.task-bulk-edit-move-panel:popover-open\{display:flex;flex-direction:column;overflow:hidden\}/);
    assert.match(css, /\.task-bulk-edit-move-panel:popover-open>\.task-bulk-edit-move-search\{position:static;flex:none\}/);
    assert.match(css, /\.task-bulk-edit-move-panel:popover-open>\[data-test-skedpal="task-bulk-edit-move-to-options"\]\{min-height:0;overflow-y:auto/);
    assert.match(css, /\.task-bulk-edit-more-panel:not\(:has\(:popover-open\)\):has\(\[aria-expanded="true"\]\)>:not\(:has\(\[aria-expanded="true"\]\)\)\{display:none\}/);
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const fields = markup.indexOf('data-test-skedpal="task-bulk-edit-fields"');
    const apply = markup.indexOf('id="task-bulk-edit-apply"');
    assert.ok(fields >= 0 && apply > fields);
    assert.match(markup, /id="task-bulk-edit-apply"[^>]*class="btn primary"/);
  });

  it("animates task zoom entry without overriding reduced motion", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes("@keyframes taskZoomViewIn{0%{opacity:.74;transform:translateY(var(--space-0-45)) scale(.994);filter:saturate(.92)}100%{opacity:1;transform:translateY(0) scale(1);filter:saturate(1)}}")
    );
    assert.ok(
      css.includes(".task-zoom-view--enter{transform-origin:top center;animation:taskZoomViewIn var(--motion-medium) cubic-bezier(.2,.9,.2,1)}")
    );
    assert.ok(css.includes(".task-zoom-view--enter,"));
  });

  it("keeps the date picker body scrollable above its footer", () => {
    const readPicker = (markup) => markup.match(/^<div\s+id="date-picker-modal"[\s\S]+?^<\/div>/m)?.[0];
    const picker = readPicker(readProjectFile("pages", "index.html"));
    assert.ok(picker);
    assert.strictEqual(picker, readPicker(readProjectFile("pages", "partials", "modals.html")));
    assert.match(picker, /data-task-property-layout="true"/);
    assert.match(picker, /aria-describedby="date-picker-summary-value"/);
    assert.match(picker, /class="task-modal__form date-picker-body"/);
    assert.match(picker, /id="date-picker-year"[^>]*inputmode="numeric"[^>]*aria-label="Calendar year"/);
    assert.match(picker, /<\/section>\s*<\/div>\s*<div class="task-modal__actions" data-test-skedpal="date-picker-footer"/);
  });

  it("frames the image viewer and fits attachments between the toolbar and footer", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.task-image-viewer-gallery \.lg-backdrop\{background:transparent;backdrop-filter:none;transition:none\}/);
    assert.match(css, /\.task-image-viewer-gallery \.lg-outer\{[^}]*inset:var\(--viewer-frame-gutter\) 0[^}]*margin-inline:auto[^}]*grid-template-rows:auto minmax\(0,1fr\) auto[^}]*background:var\(--color-slate-900\)[^}]*transition:opacity var\(--motion-ui\) ease-out/);
    assert.match(css, /\.task-image-viewer-gallery \.lg-outer\.lg-fullscreen-on\{inset:0;width:100%;border:0;border-radius:0\}/);
    assert.match(css, /\.task-image-viewer-gallery \.lg-content\{\s*grid-row:2;position:relative;inset:auto!important;min-width:0;min-height:0[^}]*overflow:hidden[^}]*background:var\(--color-slate-980\)/);
    assert.match(css, /\.lg-outer:not\(\.lg-single-item\) \.lg-inner\{\s*inset-inline:calc\(var\(--viewer-arrow-size\) \+ 2 \* var\(--viewer-arrow-inset\)\);width:auto/);
    assert.match(css, /\.lg-outer:not\(\.lg-single-item\) \.lg-inner\{\s*inset-inline:0;bottom:calc\(var\(--viewer-arrow-size\) \+ 2 \* var\(--viewer-arrow-inset\)\)/);
    assert.match(css, /\.task-image-viewer-gallery \.lg-components\{\s*grid-row:3;position:relative;inset:auto/);
    assert.match(css, /\.task-image-viewer-gallery \.lg-object\{[^}]*max-width:100%!important;max-height:100%!important/);
    assert.match(css, /\.task-image-viewer-gallery \.lg-img-wrap,[^{]+\{[^}]*align-items:center!important;justify-content:center!important/);
    assert.doesNotMatch(css, /\.task-image-viewer-gallery \.lg-zoomed \.lg-current/);
    assert.match(css, /\.task-image-viewer-gallery \.lg-toolbar\{\s*grid-row:1;position:relative[^}]*justify-content:flex-end[^}]*background:var\(--color-slate-900\)/);
    assert.match(css, /--viewer-toolbar-control-size:var\(--space-2-4\)/);
    assert.match(css, /\.lg-toolbar \.lg-icon\{\s*width:var\(--viewer-toolbar-control-size\);height:var\(--viewer-toolbar-control-size\)/);
    assert.match(css, /--viewer-toolbar-icon-size:var\(--size-18px\)/);
    assert.match(css, /\.task-image-viewer__custom-btn-icon svg\{\s*width:var\(--viewer-toolbar-icon-size\);height:var\(--viewer-toolbar-icon-size\)/);
    assert.match(css, /\.task-image-viewer-gallery \.lg-single-item :is\(\.lg-counter,\.lg-toolbar \.task-image-viewer__custom-btn--delete-all\)\{display:none\}/);
    assert.match(css, /--viewer-arrow-size:var\(--space-2-5\)/);
    assert.match(css, /--viewer-arrow-icon-size:var\(--size-24px\)/);
    assert.match(css, /:is\(\.lg-prev,\.lg-next\)\{[^}]*width:var\(--viewer-arrow-size\);height:var\(--viewer-arrow-size\)[^}]*font-size:var\(--viewer-arrow-icon-size\)/);
    assert.match(css, /\.lg-single-item :is\(\.lg-prev,\.lg-next\)\{display:none\}/);
  });

  it("hides attachment placeholders while the video player is visible", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.lg-content:has\(> \.task-image-viewer__video:not\(\[hidden\]\)\) \.lg-inner\{visibility:hidden\}/);
  });

  it("keeps notes code blocks at the compact corner radius", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes('.task-notes-rich pre{margin:.6rem 0;padding:.75rem 1rem;border:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.9);border-radius:var(--radius-ui-sm);')
    );
  });

  it("hides search in shared notes menus with ten or fewer actions", () => {
    const css = readProjectFile("styles", "tailwind.css");

    assert.ok(css.includes(
      ".task-notes-editorjs .ce-popover__container:not(:has(>.ce-popover__items>:nth-child(11 of .ce-popover-item)))>.ce-popover__search{display:none}"
    ));
  });

  it("aligns expanded task details and sizes the inline TimeMap select to its value", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const detailRule = css.match(/^\.task-details__value\s*\{([^}]*)\}/m)?.[1];
    const selectRule = css.match(/^select\.task-detail-select\.task-timemap-select\s*\{([^}]*)\}/m)?.[1];

    assert.ok(detailRule, "Missing the task detail value rule");
    assert.ok(selectRule, "Missing the inline TimeMap select rule");
    assert.match(detailRule, /(?:^|;)\s*min-width\s*:\s*0\s*(?=;|$)/);
    assert.match(detailRule, /(?:^|;)\s*max-width\s*:\s*100%\s*(?=;|$)/);
    assert.match(detailRule, /(?:^|;)\s*line-height\s*:\s*inherit\s*(?=;|$)/);

    const selectDeclarations = selectRule.replace(/\s+/g, "").split(";");
    for (const declaration of [
      "field-sizing:content",
      "max-inline-size:min(100%,var(--size-210px))",
      "overflow:hidden",
      "text-overflow:ellipsis",
      "white-space:nowrap"
    ]) {
      assert.ok(selectDeclarations.includes(declaration), `Missing TimeMap select declaration ${declaration}`);
    }
  });

  it("keeps on-hold task cards neutral inside global search results", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes('.global-search-result-task-card.task-card--on-hold [data-test-skedpal="task-card-surface"]{background-image:none}')
    );
  });

  it("styles clickable calendar modal detail values as interactive chips", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const modals = readProjectFile("pages", "partials", "modals.html");

    for (const markup of [modals, readProjectFile("pages", "index.html")]) {
      assert.match(markup, /data-test-skedpal="calendar-event-modal-toolbar">\s*<button[^>]+data-calendar-event-action="zoom"/);
      assert.strictEqual([...markup.matchAll(/data-calendar-event-action="zoom"/g)].length, 1);
      assert.match(
        markup,
        /data-test-skedpal="calendar-event-modal-close"[\s\S]*data-test-skedpal="calendar-event-modal-title-row"[\s\S]*id="calendar-event-modal-title"[\s\S]*data-test-skedpal="calendar-event-modal-body">\s*<div id="calendar-event-modal-time"/
      );
    }
    assert.match(modals, /id="calendar-event-modal-menu"[^>]+popover="auto"[\s\S]*data-calendar-event-action="duplicate"[\s\S]*data-calendar-event-action="delete"/);
    assert.match(css, /\.calendar-event-modal__task-links\{display:flex;flex-wrap:wrap;/);
    assert.ok(css.includes(".calendar-event-modal__detail-row:has(>.calendar-event-modal__task-links){grid-template-columns:var(--size-16px) max-content minmax(0,1fr)}"));
    assert.ok(css.includes(".calendar-event-modal__detail-row:has(>.calendar-event-modal__task-links)>:is(.calendar-event-modal__detail-label,.calendar-event-modal__task-links){align-self:start;font-size:var(--font-size-sm);line-height:var(--size-18px)}"));
    assert.ok(
      css.includes(".calendar-event-modal__detail-link{display:inline-flex;justify-self:start;align-items:center;gap:var(--space-0-25);width:fit-content;max-width:100%;padding:0;border:0;background:none;color:var(--color-blue-400);text-decoration:underline;text-decoration-thickness:var(--size-1px);text-underline-offset:var(--size-2px);cursor:pointer;transition:color var(--motion-base) ease,text-decoration-color var(--motion-base) ease}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__detail-link:hover{color:var(--color-blue-300);text-decoration-color:var(--color-blue-300)}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__detail-link:focus-visible{outline:none;color:var(--color-lime-300);text-decoration-color:var(--color-lime-300)}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__detail-link--zoom{display:inline-flex;justify-self:start;align-items:center;gap:var(--space-0-25);width:fit-content;padding:0;border:0;background:none;color:var(--color-blue-400);text-align:left;text-decoration:underline;text-decoration-thickness:var(--size-1px);text-underline-offset:var(--size-2px)}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__detail-value--notes-editor{position:relative;width:100%;align-self:stretch;white-space:normal}")
    );
    assert.ok(
      !css.includes(".calendar-event-modal__panel:has(.calendar-event-modal__notes-editor .ce-popover--opened)")
    );
    assert.ok(
      !css.includes(".calendar-event-modal__body:has(.calendar-event-modal__notes-editor .ce-popover--opened)")
    );
    assert.match(
      css,
      /\.calendar-event-modal__notes-editor\{[^}]*padding-top:var\(--size-4px\);padding-left:calc\(var\(--calendar-event-notes-toolbar-gutter\) \+ var\(--size-6px\)\)/
    );
    assert.match(css, /\.calendar-event-modal__notes-editor\{[^}]*--task-notes-paragraph-line-height:calc\(var\(--line-height-base\) \* 1em \+ var\(--size-2px\)\)/);
    assert.match(css, /\.calendar-event-modal__detail-value--notes-editor:not\(\[data-notes-expanded\]\)>\.calendar-event-modal__notes-editor\{max-block-size:min\(var\(--size-180px\),45dvh\);overflow:auto\}/);
    assert.ok(css.includes(".calendar-event-modal__detail-value--notes-editor:not([data-notes-expanded])>.calendar-event-modal__notes-editor>.codex-editor--narrow>.codex-editor__redactor{margin-inline:0}"));
    assert.ok(
      !css.includes('[data-test-skedpal="calendar-event-modal-extra-section"]:has(.calendar-event-modal__notes-editor.task-notes-editorjs[data-notes-empty="true"]){padding:')
    );
    assert.ok(
      !css.includes('[data-test-skedpal="calendar-event-modal-extra-section"]:has(.calendar-event-modal__notes-editor.task-notes-editorjs[data-notes-empty="true"]) .calendar-event-modal__detail-section-header')
    );
    assert.ok(
      !css.includes('[data-test-skedpal="calendar-event-modal-extra-section"]:has(.calendar-event-modal__notes-editor.task-notes-editorjs[data-notes-empty="true"]) .calendar-event-modal__detail-section-body')
    );
    assert.ok(
      !css.includes('[data-test-skedpal="calendar-event-modal-extra-section"]:has(.calendar-event-modal__notes-editor.task-notes-editorjs[data-notes-empty="true"]) .calendar-event-modal__detail-row')
    );
    assert.ok(
      css.includes('.calendar-event-modal__detail-value--notes-editor:not([data-notes-expanded])>.calendar-event-modal__notes-editor{')
    );
    assert.ok(
      css.includes('.notes-focus-panel>.task-notes-editorjs[data-notes-empty="true"]+.task-notes-section__actions{display:flex}')
    );
    assert.ok(
      css.includes(".calendar-event-modal__detail-value--notes-editor:not([data-notes-expanded])>.task-notes-section__actions{top:calc(var(--size-28px) * -1);right:var(--space-0-35)}")
    );
    assert.ok(
      !css.includes('.calendar-event-modal__panel:has([data-test-skedpal="calendar-event-modal-notes-expand"]')
    );
    assert.ok(
      !css.includes(".calendar-event-modal__notes-editor.task-notes-editorjs > .codex-editor .ce-toolbar{transform:")
    );
    assert.ok(
      css.includes(".calendar-event-modal__detail-value--notes-editor:not([data-notes-expanded]) .ce-toolbar__actions{right:auto!important;left:calc(var(--calendar-event-notes-toolbar-gutter) * -1)!important}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__detail-value--notes-editor:not([data-notes-expanded])>.calendar-event-modal__notes-editor>.codex-editor:has(.ce-popover--opened){z-index:var(--z-toolbar)}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__detail-value--notes-editor:not([data-notes-expanded]) :is(.ce-settings,.ce-toolbox)>.ce-popover>.ce-popover__container{left:0}")
    );
    assert.match(css, /\.calendar-event-modal__detail-value--notes-editor[^\n]*>\.ce-popover--opened\{[^}]*position-area:block-end span-inline-end;position-try-fallbacks:flip-block,flip-inline,flip-block flip-inline/);
    assert.ok(css.includes(".ce-popover--opened>.ce-popover__container{position:relative;inset:auto}"));
    assert.match(css, /\.calendar-event-modal__panel\{[^}]*width:min\(var\(--size-420px\),calc\(100vw - var\(--space-2\)\)\);max-width:var\(--size-420px\)/);
    assert.match(css, /\.calendar-event-modal__header\{[^}]*display:flex;flex-direction:column/);
    assert.match(css, /\.calendar-event-modal__actions,\.calendar-event-modal__toolbar\{[^}]*align-items:center/);
    assert.ok(css.includes(".calendar-event-modal__actions .calendar-event-modal__icon-btn{width:var(--size-28px);height:var(--size-28px)}"));
    assert.match(css, /\.calendar-event-modal__title-row \.task-modal__title\{[^}]*overflow-wrap:anywhere/);
    assert.match(css, /\.calendar-event-modal__timing\{[^}]*display:grid/);
    assert.match(css, /\.calendar-event-modal__body\{[^}]*overflow-y:auto/);
    assert.match(css, /\.calendar-event-modal__body\{[^}]*overflow-x:hidden/);
    assert.match(css, /\.calendar-event-modal__detail-value--notes-editor:not\(\[data-notes-expanded\]\)\{container-type:inline-size\}/);
    assert.match(css, /\.calendar-event-modal__detail-value--notes-editor:not\(\[data-notes-expanded\]\) \.ce-settings \.ce-popover\{--width:50cqi\}/);
    assert.match(css, /\.calendar-event-modal__detail-value--notes-editor:not\(\[data-notes-expanded\]\) \.ce-settings \.ce-popover--nested>\.ce-popover__container\{left:calc\(var\(--width\) - var\(--nested-popover-overlap\)\)\}/);
    assert.match(css, /\.calendar-event-modal__detail-row--external-link>\.calendar-event-modal__detail-icon\{line-height:var\(--line-height-base\);block-size:1lh/);
    assert.match(css, /\.calendar-event-modal__detail-row--multiline>\.calendar-event-modal__detail-value\{grid-column:1\/-1/);
    assert.match(css, /\.calendar-event-modal__menu\{[^}]*position-try-fallbacks:flip-block/);
    assert.match(css, /\.calendar-event-modal__detail-value\.calendar-event-modal__priority\{display:inline-flex;[^}]*min-inline-size:var\(--size-24px\);block-size:var\(--size-18px\);padding-inline:var\(--space-0-25\);border-radius:var\(--radius-ui-sm\)/);
    assert.ok(css.includes('background:color-mix(in srgb,var(--calendar-event-modal-priority-color,var(--color-orange-500)) 28%,var(--color-slate-800))'));
    assert.ok(css.includes('.calendar-event-modal__priority[data-priority="4"]{--calendar-event-modal-priority-color:var(--color-priority-4)}'));
    assert.ok(
      css.includes(".calendar-event-modal__icon-btn{display:inline-flex;align-items:center;justify-content:center;width:var(--size-26px);height:var(--size-26px);border-radius:var(--radius-ui-sm);border:0;background:transparent;color:var(--color-slate-300);transition:background-color var(--motion-base) ease,color var(--motion-base) ease}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-event-modal-complete-btn"]{position:relative;overflow:visible;border-color:transparent!important;background:transparent;color:var(--color-slate-400);box-shadow:none;opacity:.8}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-event-modal-complete-btn"]:disabled{pointer-events:auto;cursor:not-allowed;color:var(--color-slate-500);opacity:.32}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-event-modal-complete-btn"]:disabled:hover{background:transparent;color:var(--color-slate-300);opacity:.85}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-event-modal-complete-btn"]:hover .task-complete-btn__icon--hover,')
    );
  });

  it("uses a compact notification toolbar and preserves the shared task card layout", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".notification-center{position:relative;z-index:1;display:flex;flex-direction:column;min-width:0;")
    );
    assert.ok(
      css.includes("@keyframes notificationCenterIn{0%{opacity:0;transform:translateY(-4px) scale(.992)}100%{opacity:1;transform:translateY(0) scale(1)}}")
    );
    assert.ok(
      css.includes(".notification-view__shell{display:grid;gap:var(--space-0-75);width:100%;max-width:46rem;")
    );
    assert.ok(
      css.includes(".notification-center__toolbar{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;")
    );
    assert.ok(
      css.includes(".notification-center__tabs{display:flex;flex-wrap:wrap;gap:var(--space-0-25);min-width:0}")
    );
    assert.ok(
      css.includes(".notification-center__mark-read{display:inline-flex;align-items:center;justify-content:center;gap:var(--space-0-35);min-height:var(--size-30px);")
    );
    assert.ok(css.includes(".notification-center__mark-read[hidden]{display:none!important}"));
    assert.ok(
      css.includes(".notification-center__tab{min-height:var(--size-38px);padding:0 var(--space-0-65);")
    );
    assert.ok(
      css.includes('.notification-center .notification-center__select svg{display:none;width:var(--size-12px);height:var(--size-12px)}')
    );
    assert.ok(
      css.includes('.notification-center .notification-center__select[aria-checked="true"] svg{display:block}')
    );
    assert.ok(
      /\.notification-center \.notification-center__select\{[^}]*border-radius:var\(--radius-ui-xs\)/.test(css)
    );
    assert.ok(
      css.includes(".notification-center__type-icon{display:inline-flex;align-items:center;justify-content:center;flex:0 0 var(--size-26px);width:var(--size-26px);height:var(--size-26px);color:var(--color-slate-400)}")
    );
    assert.match(css, /\.notification-center__task-row\{[^}]*grid-template-columns:var\(--size-26px\) minmax\(0,1fr\) var\(--size-14px\)/);
    assert.match(css, /\.notification-center__task-meta\{[^}]*justify-content:space-between/);
    assert.match(css, /\.notification-center__task-row \.task-card-surface\{[^}]*background:transparent!important;box-shadow:none!important/);
    assert.match(css, /\.notification-center__task-row :is\([^}]*task-title-reminder-indicator[^}]*\)\{display:none\}/);
    assert.match(css, /\.notification-center__task-controls\{[^}]*flex-direction:column/);
    assert.match(css, /\.notification-center__task-controls>\.notification-center__task-zoom\{[^}]*opacity:0;pointer-events:none\}/);
    assert.match(css, /\.notification-center__task-row:hover \.notification-center__task-zoom,\.notification-center__task-controls>\.notification-center__task-zoom:focus-visible\{opacity:1;pointer-events:auto\}/);
    assert.match(css, /\.notification-center__task-row \.task-title-main>\.task-complete-btn\{flex:0 0 var\(--size-26px\)\}/);
    assert.match(css, /\.notification-center__task-row \.task-title-text:has\(>\.task-checklist-indicator\)\{[^}]*white-space:normal;overflow-wrap:anywhere/);
    assert.ok(css.includes(".notification-center__task-row .task-title-hover-actions{opacity:1;pointer-events:auto}"));
    assert.ok(css.includes(".notification-center__task-row .task-actions-wrap:empty{display:none}"));
    assert.match(css, /\.notification-center__reminder-message\{[^}]*white-space:pre-wrap;overflow-wrap:anywhere/);
  });

  it("keeps the split calendar layout within the viewport width", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const indexMarkup = readProjectFile("pages", "index.html");
    const bulkEditPopoversSource = readProjectFile("src", "ui", "tasks", "task-bulk-edit-popover-fields.js");
    const constantsSource = readProjectFile("src", "ui", "constants.js");

    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"]{display:grid;gap:var(--space-1);align-items:start;min-width:0}')
    );
    assert.ok(css.includes("html{overflow-y:scroll;scrollbar-gutter:stable}"));
    assert.ok(css.includes("html:has(>body:is(.modal-open,[data-skedpal-modal-scroll-lock])){overflow:hidden}"));
    assert.ok(css.includes("html:has(#task-form-wrap:not(.hidden)){overflow:hidden}"));
    assert.match(css, /\.task-modal__form\{[^}]*overflow-y:auto/);
    assert.doesNotMatch(css, /modal-scrollbar/);
    assert.ok(
      css.includes("html[data-skedpal-view-switching]{overflow-x:hidden;overflow-y:scroll;scrollbar-gutter:stable}")
    );
    assert.ok(css.includes("body[data-skedpal-view-switching]{overflow-x:hidden}"));
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"]:has([data-test-skedpal="app-main-content"][data-split="true"]) [data-test-skedpal="app-main"]{padding-bottom:0}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-main-content"][data-split="true"]{max-width:100%;overflow-x:auto;overflow-y:clip;padding-bottom:0}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="tasks"] [data-test-skedpal="app-header"]{max-width:100%}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="tasks"] [data-test-skedpal="app-header-main"]{max-width:72rem;margin-left:auto;margin-right:auto}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="tasks"] [data-test-skedpal="app-header"][data-split="true"] [data-test-skedpal="app-header-main"]{max-width:none}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="notifications"] [data-test-skedpal="app-header"]{max-width:100%;margin-left:0;margin-right:0}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="notifications"] [data-test-skedpal="app-header-main"]{max-width:none;margin-left:0;margin-right:0}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="calendar"] [data-test-skedpal="app-main-content"][data-calendar-view-mode="week"],')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="calendar"] [data-test-skedpal="app-main-content"][data-calendar-view-mode="month"]{max-width:100%}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"] [data-test-skedpal="tasks-view"],')
    );
    assert.ok(
      css.includes('@media (min-width:768px) and (max-width:1280px){[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}')
    );
    assert.ok(
      css.includes('@media (min-width:1281px){[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"]{grid-template-columns:minmax(0,7fr) minmax(0,3fr)}}')
    );
    assert.ok(
      css.includes('.app-shell[data-sidebar-pinned="true"] [data-test-skedpal="tasks-calendar-split"][data-split-layout="true"]{grid-template-columns:minmax(0,11fr) minmax(0,9fr)}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"] [data-test-skedpal="tasks-view"] .task-summary-row{flex-wrap:wrap;white-space:normal;row-gap:var(--space-0-2)}')
    );
    assert.ok(
      !css.includes('[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"] [data-test-skedpal="calendar-title"]{display:none}')
    );
    assert.ok(markup.includes('class="task-bulk-edit-panel hidden pointer-events-auto opacity-0 translate-y-2 scale-[0.98]"'));
    assert.ok(css.includes(".task-bulk-edit-panel.hidden{display:none}"));
    assert.ok(markup.includes('id="task-bulk-edit-close"'));
    assert.ok(indexMarkup.includes('id="task-bulk-edit-close"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="task-bulk-edit-close"'));
    assert.ok(!markup.includes('data-test-skedpal="task-bulk-edit-cancel"'));
    assert.ok(!indexMarkup.includes('data-test-skedpal="task-bulk-edit-cancel"'));
    assert.ok(css.includes(".task-bulk-edit-popover{position:absolute;left:0;bottom:calc(100% + var(--space-0-55))"));
    assert.ok(css.includes(".task-bulk-edit-duration-stepper{display:grid;grid-template-columns:36px minmax(4rem,1fr) 36px"));
    assert.ok(css.includes('.task-bulk-edit-popover-field[data-bulk-edit-popover="duration"]{order:2}'));
    assert.ok(css.includes('.task-bulk-edit-popover-field[data-bulk-edit-popover="minBlock"]{order:4}'));
    assert.ok(css.includes('[data-test-skedpal="task-floating-panels"]:has(.task-bulk-edit-panel--over-search:not(.hidden)){z-index:calc(var(--z-modal) + 8)!important}'));
    assert.ok(css.includes('[data-test-skedpal="task-floating-panels"]:has(.task-bulk-edit-panel [aria-expanded="true"]){z-index:calc(var(--z-modal) + 8)!important}'));
    assert.ok(markup.includes('data-test-skedpal="task-floating-panels"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-move-to-field"'));
    const bulkEditFieldsIndex = markup.indexOf('data-test-skedpal="task-bulk-edit-fields"');
    const bulkEditStartIndex = markup.indexOf('data-test-skedpal="task-bulk-edit-start-from-field"', bulkEditFieldsIndex);
    const bulkEditDeadlineIndex = markup.indexOf('data-test-skedpal="task-bulk-edit-deadline-field"', bulkEditFieldsIndex);
    assert.ok(bulkEditStartIndex !== -1 && bulkEditDeadlineIndex !== -1);
    assert.ok(bulkEditStartIndex < bulkEditDeadlineIndex);
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-move-to-wrap"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-move-to-panel"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-move-to-trigger"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-move-to-summary"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-move-to-search"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-move-to-input"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-move-to-options"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-move-to-empty"'));
    assert.ok(markup.includes('id="task-bulk-edit-duration-sync"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-duration-sync-slot"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-duration-sync-btn"'));
    assert.ok(indexMarkup.includes('id="task-bulk-edit-duration-sync"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="task-bulk-edit-duration-sync-slot"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="task-bulk-edit-duration-sync-btn"'));
    assert.ok(css.includes(".task-bulk-edit-duration-sync-slot{display:flex;align-items:center;justify-content:center;order:3;flex:0 0 var(--size-14px);width:var(--size-14px);height:32px;margin-left:calc(-1 * var(--space-0-15));margin-right:calc(-1 * var(--space-0-15));pointer-events:none}"));
    assert.ok(css.includes(".task-bulk-edit-duration-sync-slot .task-bulk-edit-duration-sync-btn{width:var(--size-16px);min-width:var(--size-16px);height:32px;min-height:32px;pointer-events:auto}"));
    assert.ok(css.includes(".task-bulk-edit-duration-sync-slot .task-duration-sync-btn svg{width:var(--size-14px);height:var(--size-14px)}"));
    assert.ok(css.includes(".task-bulk-edit-duration-stepper .field-stepper-btn--up::before{content:\"+\"}"));
    assert.ok(css.includes(".task-bulk-edit-duration-stepper .field-stepper-btn--down::before{content:\"-\"}"));
    const bulkEditDurationIndex = markup.indexOf('data-test-skedpal="task-bulk-edit-duration-field"', bulkEditFieldsIndex);
    const bulkEditDurationSyncIndex = markup.indexOf('data-test-skedpal="task-bulk-edit-duration-sync-slot"', bulkEditFieldsIndex);
    const bulkEditMinBlockIndex = markup.indexOf('data-test-skedpal="task-bulk-edit-min-block-field"', bulkEditFieldsIndex);
    assert.ok(bulkEditDurationIndex !== -1 && bulkEditDurationSyncIndex !== -1 && bulkEditMinBlockIndex !== -1);
    assert.ok(bulkEditDurationIndex < bulkEditDurationSyncIndex);
    assert.ok(bulkEditDurationSyncIndex < bulkEditMinBlockIndex);
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-zone-field"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-zone-input"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-task-batch-field"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-task-batch-input"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-timemap-overrides"'));
    assert.ok(constantsSource.includes("export const timeMapIconSvg"));
    assert.ok(constantsSource.includes("export const zoneIconSvg"));
    assert.ok(constantsSource.includes("export const taskBatchIconSvg"));
    assert.ok(bulkEditPopoversSource.includes('key: "timeMap",\n    label: TASK_FIELD_LABELS.allowedTimeMaps,\n    iconSvg: timeMapIconSvg,'));
    assert.ok(bulkEditPopoversSource.includes('key: "zone",\n    label: "Zone",\n    iconSvg: zoneIconSvg,'));
    assert.ok(bulkEditPopoversSource.includes('key: "taskBatch",\n    label: "Task batch",\n    iconSvg: taskBatchIconSvg,'));
    assert.ok(!bulkEditPopoversSource.includes('label: TASK_FIELD_LABELS.allowedTimeMaps,\n    iconSvg: bulletIconSvg'));
    assert.ok(!bulkEditPopoversSource.includes('label: "Zone",\n    iconSvg: bulletIconSvg'));
    assert.ok(!bulkEditPopoversSource.includes('label: "Task batch",\n    iconSvg: bulletIconSvg'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-footer"'));
    assert.ok(!markup.includes('data-test-skedpal="task-bulk-edit-date-action"'));
    for (const source of [markup, indexMarkup]) {
      assert.match(source, /data-test-skedpal="task-bulk-edit-calendar-pattern-input">\s*<option value=""[^>]*>Keep<\/option>\s*<option value="none"[^>]*>None<\/option>/);
      assert.match(source, /data-test-skedpal="task-bulk-edit-footer-actions">\s*<button\s+id="task-bulk-edit-fix-grammar"[^>]*\bhidden\b/);
    }
    assert.ok(css.includes(".task-bulk-edit-panel__footer-button[hidden]{display:none}"));
    assert.ok(css.includes(".task-bulk-edit-panel__footer-button:not(:disabled):is(:hover,:focus-visible){background:var(--dropdown-hover);color:var(--color-slate-100)}"));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-duplicate"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-hold"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-reminder"'));
    assert.ok(!markup.includes('data-test-skedpal="task-bulk-edit-schedule-group"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-complete"'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-delete"'));
    assert.ok(!markup.includes('data-test-skedpal="task-bulk-edit-more-action"'));
    assert.ok(markup.includes('data-test-skedpal="task-selection-move-to"'));
    assert.ok(markup.includes('data-test-skedpal="task-selection-duplicate"'));
    assert.ok(markup.includes('data-test-skedpal="task-selection-reminder"'));
    assert.ok(markup.includes('data-test-skedpal="task-selection-schedule-group"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="task-selection-move-to"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="task-selection-schedule-group"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="task-bulk-edit-task-batch-input"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="task-bulk-edit-hold"'));
    assert.ok(!indexMarkup.includes('data-test-skedpal="task-bulk-edit-schedule-group"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="task-bulk-edit-timemap-overrides"'));
    const priorityIndex = markup.indexOf('data-test-skedpal="task-selection-priority"');
    const moveToIndex = markup.indexOf('data-test-skedpal="task-selection-move-to"');
    const duplicateIndex = markup.indexOf('data-test-skedpal="task-selection-duplicate"');
    const reminderIndex = markup.indexOf('data-test-skedpal="task-selection-reminder"');
    const groupIndex = markup.indexOf('data-test-skedpal="task-selection-schedule-group"');
    assert.ok(priorityIndex !== -1 && moveToIndex !== -1 && duplicateIndex !== -1 && reminderIndex !== -1 && groupIndex !== -1);
    assert.ok(priorityIndex < moveToIndex);
    assert.ok(moveToIndex < duplicateIndex);
    assert.ok(duplicateIndex < reminderIndex);
    assert.ok(reminderIndex < groupIndex);
    assert.ok(indexMarkup.indexOf('data-test-skedpal="task-selection-reminder"') < indexMarkup.indexOf('data-test-skedpal="task-selection-schedule-group"'));
    assert.ok(markup.includes('data-test-skedpal="task-selection-delete"'));
    assert.ok(markup.includes('<path d="M4 6h12"></path>'));
    assert.ok(markup.includes('<path d="M8 6v9m4-9v9"></path>'));
  });

  it("uses shared priority labels in the bulk edit select", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('<option value="5">P1</option>'));
    assert.ok(markup.includes('<option value="4">P2</option>'));
    assert.ok(markup.includes('<option value="3">P3</option>'));
    assert.ok(markup.includes('<option value="2">P4</option>'));
    assert.ok(markup.includes('<option value="1">P5</option>'));
    assert.ok(!markup.includes('<option value="5">Urgent</option>'));
  });

  it("omits the unused Today navigation and view", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(!markup.includes('data-view="today"'));
    assert.ok(!markup.includes('data-test-skedpal="nav-today"'));
    assert.ok(!markup.includes('data-test-skedpal="today-view"'));
    assert.ok(!markup.includes('data-test-skedpal="today-list"'));
  });

  it("includes a sidebar search trigger and global search modal", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const indexMarkup = readProjectFile("pages", "index.html");

    assert.ok(markup.includes('id="global-search-trigger"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-trigger"'));
    for (const html of [markup, indexMarkup]) {
      assert.ok(html.includes('class="sidebar-search-trigger"'));
      assert.ok(html.includes('aria-keyshortcuts="Control+K Meta+K"'));
      assert.ok(html.includes('<kbd class="global-search-trigger-shortcut" data-test-skedpal="global-search-trigger-shortcut" aria-hidden="true">Ctrl+K</kbd>'));
    }
    assert.ok(!markup.includes('data-test-skedpal="global-search-modal-shortcut"'));
    assert.ok(markup.includes('id="global-search-modal"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-modal"'));
    assert.ok(markup.includes('id="global-search-input"'));
    assert.ok(markup.includes('id="global-search-clear"'));
    assert.ok(markup.includes('class="global-search-clear modal-close-btn modal-close-btn--sm hidden"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-clear"'));
    assert.ok(markup.includes('class="modal-close-icon modal-close-icon--sm"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-clear-icon"'));
    assert.ok(markup.includes('id="global-search-match-count"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-match-count"'));
    assert.ok(markup.includes('id="global-search-selected-count"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-selected-count"'));
    assert.ok(markup.includes('id="global-search-select-all"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-select-all"'));
    assert.ok(indexMarkup.includes('id="global-search-select-all"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="global-search-select-all"'));
    assert.ok(markup.includes('id="global-search-bulk-edit"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-bulk-edit"'));
    assert.ok(markup.includes('id="global-search-filter-toggle"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-filter-toggle"'));
    assert.ok(markup.includes('id="global-search-filters"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-filters"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-main"'));
    assert.ok(markup.includes('data-test-skedpal="global-search-results"'));
    assert.ok(markup.includes('class="global-search-panel w-full max-w-6xl overflow-hidden"'));
    assert.ok(!markup.includes('class="global-search-panel w-full max-w-6xl overflow-hidden backdrop-blur"'));
    assert.ok(markup.includes('class="global-search-input-wrap min-w-0 flex-1"'));
    assert.ok(markup.includes('class="global-search-input w-full border-0 bg-transparent px-0 py-0 text-base focus:outline-none"'));
    for (const html of [markup, indexMarkup]) {
      const header = html.indexOf('data-test-skedpal="global-search-header"');
      const filters = html.indexOf('data-test-skedpal="global-search-filters"');
      const results = html.indexOf('data-test-skedpal="global-search-results"');
      const footer = html.indexOf('data-test-skedpal="global-search-footer"');
      const count = html.indexOf('data-test-skedpal="global-search-match-count"');
      assert.ok(header >= 0 && header < filters && filters < results && results < footer && footer < count);
      assert.ok(html.includes('data-test-skedpal="global-search-dismiss" aria-label="Close search"'));
      assert.ok(html.includes("&uarr; &darr;</kbd> Navigate"));
    }
    const searchIndex = markup.indexOf('data-test-skedpal="global-search-trigger"');
    const favoritesIndex = markup.indexOf('data-test-skedpal="sidebar-favorites"');
    const calendarIndex = markup.indexOf('data-test-skedpal="nav-calendar"');
    assert.ok(searchIndex !== -1 && favoritesIndex !== -1 && calendarIndex !== -1);
    assert.ok(searchIndex < favoritesIndex);
    assert.ok(favoritesIndex < calendarIndex);
  });

  it("shares the workspace gradient with startup and keeps the floating reschedule button red", () => {
    const shellMarkup = readProjectFile("pages", "partials", "app-shell.html");
    const indexMarkup = readProjectFile("pages", "index.html");
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(indexMarkup.includes('data-test-skedpal="workspace-root"'));
    assert.match(css, /html\[data-test-skedpal="workspace-root"\]\{[^}]*background-image:\s*radial-gradient\([^}]*background-attachment:fixed;/);
    assert.ok(!shellMarkup.includes("bg-[radial-gradient"));
    assert.ok(indexMarkup.includes('data-test-skedpal="reschedule-btn"'));
    assert.ok(indexMarkup.indexOf('data-test-skedpal="view-calendar-btn"') < indexMarkup.indexOf('data-test-skedpal="reschedule-btn"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="view-calendar-icon"'));
    assert.ok(indexMarkup.includes('rect x="2.75" y="3" width="14.5" height="14" rx="3.5"'));
    assert.ok(indexMarkup.includes("m13.2 7.2-3.1 2.8 3.1 2.8"));
    assert.ok(!indexMarkup.includes("M7 5h8"));
    assert.ok(indexMarkup.includes('data-skedpal-tooltip="Hide split calendar"'));
    assert.ok(!indexMarkup.includes('title="Toggle calendar split view"'));
    assert.match(indexMarkup, /<button\s+class="nav-btn inline-flex h-9 w-9 shrink-0 items-center justify-center"\s+data-action="toggle-calendar-split"/);
    const headerIcon = ':is(.notification-toggle,[data-test-skedpal="view-calendar-btn"])';
    assert.ok(css.includes(`${headerIcon}{padding:0;border:0;border-radius:var(--radius-ui-sm);background:transparent;color:var(--color-slate-400);`));
    assert.ok(css.includes(`${headerIcon}:is(:hover,[aria-pressed="true"]){background:rgba(var(--color-slate-400-rgb),.1);color:var(--color-slate-100)}`));
    assert.ok(css.includes(`${headerIcon}:focus-visible{color:var(--color-slate-100);outline:`));
    assert.ok(css.includes(".btn.reschedule{background:var(--color-red-600);color:rgb(var(--color-white-rgb))}"));
    assert.ok(css.includes(".btn.reschedule:hover:not(:disabled){background:var(--color-red-400)}"));
  });

  it("uses a compact sidebar search trigger style", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.sidebar-search-trigger\{[^}]*min-height:var\(--size-35px\);[^}]*box-shadow:inset 0 0 0 var\(--size-1px\)/);
    assert.match(css, /\.sidebar-search-trigger:focus-visible\{outline:var\(--size-2px\) solid/);
    assert.match(css, /\.global-search-trigger-shortcut\{[^}]*flex-shrink:0;[^}]*min-height:var\(--size-18px\)/);
    assert.ok(!css.includes(".global-search-shortcut"));
    assert.ok(
      css.includes("#global-search-modal{overflow:hidden;overscroll-behavior:contain}")
    );
    assert.ok(
      css.includes(".global-search-panel{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;")
    );
    assert.ok(css.includes("box-shadow:var(--shadow-modal);overscroll-behavior:contain;transition:width"));
    assert.ok(
      css.includes(".global-search-panel:has(.global-search-filters:not(.hidden)){grid-template-columns:minmax(34rem,37rem) minmax(0,1fr);width:min(94vw,98rem)}")
    );
    assert.ok(
      css.includes('@media (min-width:96rem){[data-test-skedpal="app-shell"][data-active-view="calendar"][data-global-search-open="true"]>[data-test-skedpal="sidebar"]{position:fixed;left:0;top:0;height:100vh;transform:none}[data-test-skedpal="app-shell"][data-active-view="calendar"][data-global-search-open="true"]>[data-test-skedpal="app-main"]{flex:0 1 calc(100% - var(--app-sidebar-width));width:calc(100% - var(--app-sidebar-width));margin-left:var(--app-sidebar-width)}}')
    );
    assert.ok(
      css.includes(".global-search-filter-content--with-saved{grid-template-columns:minmax(8rem,10rem) minmax(0,1fr);align-items:start}")
    );
    assert.ok(!css.includes("globalSearchSavedFiltersIn"));
    assert.ok(
      css.includes(".global-search-saved-filter-row{position:relative;display:grid;grid-template-columns:minmax(0,1fr);align-items:center;min-height:var(--size-26px)}")
    );
    assert.ok(
      css.includes(".global-search-saved-filter-actions{display:flex;align-items:center;gap:var(--space-0-5);margin-inline-start:auto}")
    );
    assert.ok(css.includes(".global-search-saved-filters-title{display:flex;align-items:center;min-height:var(--size-35px)}"));
    assert.ok(
      css.includes(".global-search-saved-filters{display:grid;gap:var(--space-0-45);align-content:start;min-width:0;padding:0 var(--space-0-75) 0 0;border-right:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.72)}")
    );
    assert.ok(css.includes(".global-search-saved-filter-actions .btn{min-height:var(--size-35px)}"));
    assert.ok(css.includes('.global-search-saved-filter-row[draggable="true"]{cursor:grab}'));
    assert.ok(css.includes('.global-search-saved-filter-row--dragging{opacity:.58}'));
    assert.ok(
      css.includes('.global-search-saved-filter-row--drop-before::before,.global-search-saved-filter-row--drop-after::after{content:"";position:absolute;left:0;right:0;height:var(--size-2px);border-radius:var(--radius-ui-pill);background:var(--color-lime-300);box-shadow:0 0 var(--size-8px) rgba(var(--color-lime-300-rgb),.45);pointer-events:none}')
    );
    assert.ok(
      css.includes(".global-search-main{grid-column:2;grid-row:2;display:grid;grid-template-rows:minmax(0,1fr);min-width:0;min-height:0}")
    );
    assert.ok(
      css.includes(".global-search-header{grid-row:1;min-height:var(--size-60px);border-bottom:var(--size-1px) solid rgba(var(--color-slate-400-rgb),.15)}")
    );
    assert.ok(css.includes(".global-search-input-wrap{position:relative}"));
    assert.ok(css.includes(".global-search-input{padding-right:var(--space-2)!important;color:var(--color-slate-100)}"));
    assert.ok(css.includes(".global-search-clear{position:absolute;right:0;top:50%;margin-left:0;color:var(--color-slate-500);transform:translateY(-50%)}"));
    assert.ok(css.includes(".global-search-clear:hover,.global-search-clear:focus-visible{color:var(--color-slate-100);outline:none}"));
    assert.ok(css.includes(".global-search-clear.hidden{display:none}"));
    assert.ok(
      css.includes(".global-search-footer .global-search-match-count{margin-inline-start:auto}")
    );
    assert.ok(
      css.includes(".global-search-filter-toggle,.global-search-dismiss{display:inline-flex;align-items:center;justify-content:center;")
    );
    assert.ok(
      css.includes(".global-search-filters{grid-column:1;grid-row:2;display:flex;flex-direction:column;gap:var(--space-0-75);min-width:0;min-height:0;overflow-y:auto;overscroll-behavior:contain;")
    );
    assert.ok(
      css.includes(".global-search-filters.hidden+.global-search-main{grid-column:1/-1}")
    );
    assert.ok(
      css.includes(".global-search-filter-date-range{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-0-35);min-width:0}")
    );
    assert.ok(
      css.includes(".global-search-filter-popover{left:0;right:auto;z-index:calc(var(--z-modal) + 5);box-sizing:border-box;width:max-content;min-width:100%;max-width:min(20rem,calc(100vw - var(--space-2)));")
    );
    assert.match(css, /#global-search-filters \.global-search-filter-group--deadline \.global-search-filter-popover\s*\{[^}]*max-height:none;overflow:visible/);
    assert.ok(
      css.includes(".global-search-filter-controls>.global-search-filter-group:nth-child(3n) .global-search-filter-popover{left:auto;right:0}")
    );
    assert.ok(!css.includes("global-search-filter-duration-rail"));
    assert.ok(!css.includes("global-search-filter-duration-range"));
    assert.ok(css.includes(".global-search-filter-options{display:flex;flex-direction:column;gap:var(--size-2px);min-width:0}"));
    assert.match(css, /\.global-search-filter-option-text\{[^}]*font-weight:normal/);
    assert.ok(css.includes(".global-search-active-filter-chip__group{color:var(--color-slate-400)}"));
    assert.ok(css.includes(":where(#settings,#global-search-filters) :is(select.field-input:not(.sr-only),.task-custom-select__trigger)"));
    assert.match(css, /#global-search-filters \.global-search-filter-category-toggle:is\(:focus-within,\[aria-expanded="true"\]\)\s*\{\s*outline:[^;]*var\(--color-lime-400-rgb\)/);
    assert.doesNotMatch(css, /\.global-search-filter-option--selected/);
    assert.ok(
      css.includes(".global-search-results{min-height:0;overflow:hidden auto;")
    );
    assert.ok(
      css.includes(".global-search-result-priority-dot{display:block;width:var(--size-6px);height:var(--size-6px);flex:0 0 var(--size-6px);")
    );
    assert.ok(
      css.includes("background:var(--color-slate-500);box-shadow:0 0 0 var(--size-1px) rgba(var(--color-slate-950-rgb),.55);opacity:0;")
    );
    assert.ok(
      css.includes(".global-search-result:hover .global-search-result-priority-dot,.global-search-result:focus-visible .global-search-result-priority-dot{opacity:.92;")
    );
    assert.doesNotMatch(css, /\.global-search-result:hover(?:,|\{)/);
    assert.match(css, /button\.global-search-result:not\(:disabled,\.global-search-result--disabled\):hover\{background:rgba\(var\(--color-slate-400-rgb\),\.16\);[^}]*cursor:pointer/);
    const actionStyle = css.match(/\.global-search-select-all,\.global-search-bulk-edit\{([^}]+)\}/)?.[1] || "";
    assert.match(actionStyle, /min-height:var\(--size-28px\)/);
    assert.match(actionStyle, /background:transparent/);
    assert.doesNotMatch(actionStyle, /box-shadow|--color-lime/);
    const activeTaskRule = css.match(/\.global-search-result-task-card:not\([^\n]+>\.global-search-result--active\{([^}]+)\}/)?.[1] || "";
    assert.match(activeTaskRule, /background-color:color-mix\(in srgb,var\(--task-card-accent-color/);
    assert.doesNotMatch(activeTaskRule, /(?:border|box-shadow|outline)/);
    assert.ok(css.includes(".global-search-result--task{cursor:default}"));
    assert.ok(css.includes(".global-search-result-wrap{min-width:0;max-width:100%}"));
    assert.ok(
      css.includes(".global-search-result-task-card.task-card-shell{box-sizing:border-box;width:100%;max-width:100%;min-width:0;padding-left:calc(var(--size-26px) + var(--space-0-35));overflow:visible;outline:none}")
    );
    assert.ok(
      css.includes('.global-search-result-task-card [data-test-skedpal="task-card-surface"]{box-sizing:border-box;width:100%;max-width:100%;min-width:0;border:0;cursor:default;outline:none}')
    );
    assert.ok(
      css.includes(".global-search-result-task-card.task-card-shell:not(.task-card-shell--has-collapse) .task-drag-handle{left:0}")
    );
    assert.ok(
      css.includes(".global-search-task-select-btn.global-search-task-select-btn--selected{color:var(--color-lime-300);opacity:1}")
    );
    assert.ok(
      css.includes(".global-search-task-select-btn.global-search-task-select-btn--selected .task-complete-btn__icon--default{opacity:1;transform:scale(1)}")
    );
    assert.ok(
      css.includes(".global-search-task-select-btn.global-search-task-select-btn--selected .task-complete-btn__icon--hover{opacity:0;transform:scale(.72)}")
    );
    assert.ok(!css.includes(".global-search-result-task-card .task-drag-handle,"));
    assert.ok(!css.includes(".global-search-result-task-card .global-search-result--active .title-actions{opacity:1;pointer-events:auto}"));
  });

  it("truncates long sidebar favorite titles", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".sidebar-fav-group-list,.sidebar-fav-sub-list{display:grid;box-sizing:border-box;min-width:0;max-width:100%;margin:0;list-style:none;overflow:hidden}")
    );
    assert.ok(
      css.includes(".sidebar-fav-text{display:flex;flex:1 1 0;min-width:0;width:100%;flex-direction:column;align-items:flex-start;gap:var(--space-0-1);overflow:hidden}")
    );
    assert.ok(
      css.includes(".sidebar-fav-label{display:block;min-width:0;width:100%;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:var(--line-height-base)}")
    );
  });

  it("uses flat favorite rows with a shared trailing column for task counts", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".sidebar-fav-group{display:grid;min-width:0}"));
    assert.match(css, /\.sidebar-link,\.sidebar-fav-group-header,\.sidebar-fav-item\{[^}]*background:transparent;font-size:var\(--font-size-tw-sm\)/);
    assert.doesNotMatch(css, /\.sidebar-fav-group-header\{[^}]*font-size:/);
    assert.match(css, /\.sidebar-fav-group-header,\.sidebar-fav-item\{min-height:var\(--size-28px\)\}/);
    assert.match(css, /\.sidebar-fav-item\{display:grid;grid-template-columns:var\(--size-16px\) minmax\(0,1fr\) max-content var\(--size-20px\);/);
    assert.match(css, /\.sidebar-fav-count\{[^}]*text-align:right;[^}]*font-variant-numeric:tabular-nums/);
    assert.ok(
      css.includes(":is(.sidebar-link,.sidebar-fav-item,.sidebar-fav-group-header).is-active{background:color-mix(in srgb,var(--color-slate-100) 12%,transparent);color:var(--color-slate-100)}")
    );
    assert.match(css, /:is\(\.sidebar-link,\.sidebar-fav-item,\.sidebar-fav-group-header\):focus-visible\{outline:var\(--size-2px\) solid/);
  });

  it("uses a compact sidebar destination group with shared light-theme states", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    assert.match(markup, /class="sidebar-destinations" data-test-skedpal="sidebar-destinations"/);
    assert.match(markup, /class="hidden sidebar-destination-badge" data-test-skedpal="nav-report-badge"/);
    assert.match(css, /\.sidebar-link\{display:flex;[^}]*min-height:var\(--size-28px\)/);
    assert.ok(
      css.includes(':root[data-theme-mode="light"] :is(.sidebar-link,.sidebar-fav-item,.sidebar-fav-group-header):not(.is-active):hover{background:rgba(var(--color-lime-400-rgb),.08);box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.22)}')
    );
    assert.ok(
      css.includes(':root[data-theme-mode="light"] :is(.sidebar-link,.sidebar-fav-item,.sidebar-fav-group-header).is-active{background:rgba(var(--color-lime-400-rgb),.14);box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.34)}')
    );
  });

  it("leaves space between the priority hex input and its shared modal footer", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes('.priority-color-modal__panel:has(> .task-modal__header) .task-modal__actions{margin-top:var(--space-0-75)}')
    );
  });

  it("styles the sidebar favorite context menu", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.favorite-context-menu\{[^}]*width:max-content;/);
    const row = css.match(/:is\(\.task-action-menu-item,\.favorite-context-menu__item\)\{([^}]*)\}/)?.[1] || "";
    assert.match(row, /min-height:var\(--size-28px\)/);
    assert.match(row, /color:var\(--color-slate-200\)/);
    assert.match(row, /font-weight:400/);
    assert.ok(css.includes(".favorite-context-menu__item:hover{background:var(--dropdown-hover)}"));
  });

  it("styles task action menu rows on hover and open submenu state", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.task-actions-menu,\.task-actions-submenu\{[^}]*background:var\(--color-slate-900\)/);
    assert.ok(css.includes(".task-action-menu-shortcut{margin-inline-start:auto;flex-shrink:0}"));
    assert.ok(
      css.includes(".task-action-menu-item:hover,.task-action-menu-item:focus-visible,.task-action-menu-item.task-actions-submenu-toggle-open{border-color:transparent!important;background:rgba(var(--color-slate-400-rgb),.13)!important;outline:none}")
    );
    assert.ok(css.includes(':root[data-theme-mode="light"] [data-task-menu-move-search-text][aria-pressed="true"]{border-color:rgba(var(--color-lime-400-rgb),.64)!important;background-color:rgba(var(--color-lime-400-rgb),.14)!important;color:var(--color-slate-100)!important}'));
    assert.ok(css.includes(':root[data-theme-mode="light"] [data-task-menu-move-search-text][aria-pressed="true"] [data-test-skedpal$="-check"]{color:var(--color-slate-100)!important}'));
    assert.ok(
      css.includes(".task-action-menu-item:focus-visible{box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-sky-400-rgb),.45)}")
    );
    assert.ok(
      css.includes(":is(.task-action-menu-item,.favorite-context-menu__item)>svg{width:var(--size-16px);height:var(--size-16px);flex:0 0 var(--size-16px);opacity:.78}")
    );
  });

  it("registers right-click removal for sidebar favorites", () => {
    const listeners = readProjectFile("src", "ui", "page-listeners.js");
    const sidebarListeners = readProjectFile("src", "ui", "favorite-sidebar-listeners.js");
    const contextMenu = readProjectFile("src", "ui", "favorite-context-menu.js");

    assert.ok(listeners.includes("registerFavoritesHandlers(sidebarFavorites)"));
    assert.ok(sidebarListeners.includes("setupFavoriteContextMenu(sidebarFavorites, { removeFavorite: removeFavoriteFromContextTarget })"));
    assert.ok(contextMenu.includes('sidebarFavorites.addEventListener("contextmenu", handleContextMenu);'));
    assert.ok(contextMenu.includes('sidebarFavorites.removeEventListener("contextmenu", handleContextMenu);'));
    assert.ok(contextMenu.includes('removeBtn.setAttribute("data-test-skedpal", "favorite-context-menu-remove");'));
    assert.ok(contextMenu.includes("Remove from favorites"));
  });

  it("keeps the task templates settings area compact", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('id="settings-task-templates" class="hidden settings-list-panel"'));
    assert.ok(
      markup.includes(
        'class="workspace-panel-heading settings-list-heading" data-test-skedpal="task-templates-grid"'
      )
    );
    assert.ok(markup.includes('data-test-skedpal="task-template-new-label"'));
    assert.ok(markup.includes('class="settings-list-add"\n                    data-test-skedpal="task-template-new"'));
    assert.ok(markup.includes('data-test-skedpal="task-template-toggle"'));
    assert.ok(markup.includes('data-skedpal-tooltip="Show templates"'));
    assert.ok(!markup.includes('title="Show templates"'));
    assert.ok(markup.includes('data-test-skedpal="task-template-new-label">Add template</span>'));
    assert.ok(
      markup.includes('class="settings-panel-description" data-test-skedpal="task-templates-subtitle"')
    );
    assert.ok(markup.includes('id="task-template-list-wrap" data-test-skedpal="task-template-list-wrap"'));
    assert.ok(markup.includes('id="task-template-list" class="task-template-list"'));
  });

  it("groups Settings destinations and shares section navigation with Organization", () => {
    const indexMarkup = readProjectFile("pages", "index.html");
    const markup = readProjectFile("pages", "partials", "app-shell.html").replace(/\r\n/g, "\n");
    const styles = readProjectFile("styles", "tailwind.input.css");
    const constantsSource = readProjectFile("src", "ui", "constants.js");
    const navSource = readProjectFile("src", "ui", "settings-section-nav.js");
    const reportLayoutSource = readProjectFile("src", "ui", "report-section-layout.js");
    const sectionNavButtonSource = readProjectFile("src", "ui", "section-nav-button.js");

    assert.ok(markup.includes('data-test-skedpal="settings-section-layout"'));
    assert.match(indexMarkup, /href="\.\.\/styles\/tailwind\.css\?v=[\w-]+"/);
    assert.ok(markup.includes('data-test-skedpal="settings-section-sidebar"'));
    assert.ok(markup.includes('data-test-skedpal="settings-section-nav"'));
    for (const html of [indexMarkup, markup]) {
      for (const group of ["Preferences", "Planning", "Workspace"]) {
        assert.ok(html.includes('role="group" aria-label="' + group + '"'));
      }
      for (const section of ["sections", "reschedule", "calendar", "backup"]) {
        assert.ok(html.includes('data-settings-section="' + section + '"'));
        assert.ok(html.includes('data-settings-panel="' + section + '"'));
      }
    }
    assert.ok(markup.includes('class="workspace-section-button hidden" data-test-skedpal="settings-section-button" data-settings-section="skills" aria-pressed="false" hidden'));
    assert.ok(sectionNavButtonSource.includes('className = "workspace-section-button"'));
    assert.ok(styles.includes(".workspace-section-layout{grid-template-columns:184px minmax(0,1fr)"));
    assert.ok(styles.includes('.workspace-section-button[aria-pressed="true"]{background:'));
    assert.ok(styles.includes(".workspace-section-button:focus-visible{outline:"));
    assert.ok(markup.includes('data-settings-section="templates"'));
    assert.ok(markup.includes('data-settings-section="skills"'));
    assert.ok(markup.includes('data-settings-section="timemaps"'));
    assert.ok(markup.includes('data-settings-section="zones"'));
    assert.ok(markup.includes('data-settings-section="task-batches"'));
    assert.ok(markup.includes('data-settings-section="general"'));
    assert.ok(markup.includes('data-settings-section="theme"'));
    assert.ok(constantsSource.includes("export const SETTINGS_SECTION_ICON_BY_ID"));
    assert.ok(constantsSource.includes("export const REPORT_SECTION_ICON_BY_ID"));
    assert.ok(navSource.includes('syncSectionNavButton(button'));
    assert.ok(reportLayoutSource.includes("syncSectionNavButton(button"));
    assert.ok(markup.includes('data-settings-panel="templates"'));
    assert.ok(markup.includes('data-settings-panel="skills"'));
    assert.ok(markup.includes('data-settings-panel="timemaps"'));
    assert.ok(markup.includes('data-settings-panel="zones"'));
    assert.ok(markup.includes('data-settings-panel="task-batches"'));
    assert.ok(markup.includes('data-settings-panel="general"'));
    assert.ok(markup.includes('data-settings-panel="theme"'));
    assert.ok(markup.includes('data-test-skedpal="settings-theme-panel"'));
    assert.strictEqual((markup.match(/data-theme-option="light-/g) || []).length, 6);
    assert.strictEqual((markup.match(/data-theme-option="dark-/g) || []).length, 6);
    assert.ok(markup.includes('data-test-skedpal="settings-theme-mode-tabs"'));
    assert.ok(markup.includes('data-theme-mode-option="light"'));
    assert.ok(markup.includes('data-theme-mode-option="dark"'));
    assert.ok(markup.includes('data-test-skedpal="settings-codex-features"'));
    assert.ok(markup.includes('data-test-skedpal="codex-chat-enabled-checkbox"'));
    assert.ok(markup.includes('aria-label="Enable Codex Chat and Skills"'));
    assert.ok(markup.includes('data-test-skedpal="fix-grammar-enabled-checkbox"'));
    assert.ok(markup.includes('aria-label="Enable Fix grammar"'));
    assert.ok(!markup.includes('data-test-skedpal="chat-skills-enabled-checkbox"'));
    const generalIndex = markup.indexOf('data-settings-section="general"');
    const themeIndex = markup.indexOf('data-settings-section="theme"');
    const themePanelIndex = markup.indexOf('data-settings-panel="theme"');
    const templatesIndex = markup.indexOf('data-settings-section="templates"');
    const timeMapsPanelIndex = markup.indexOf('data-settings-panel="timemaps"');
    const timemapsIndex = markup.indexOf('data-settings-section="timemaps"');
    const zonesIndex = markup.indexOf('data-settings-section="zones"');
    const taskBatchesIndex = markup.indexOf('data-settings-section="task-batches"');
    const skillsIndex = markup.indexOf('data-settings-section="skills"');
    assert.ok(generalIndex < templatesIndex);
    assert.ok(generalIndex < themeIndex);
    assert.ok(themeIndex < templatesIndex);
    assert.ok(themePanelIndex < timeMapsPanelIndex);
    assert.ok(timemapsIndex < zonesIndex);
    assert.ok(zonesIndex < taskBatchesIndex);
    assert.ok(taskBatchesIndex < skillsIndex);
    assert.ok(markup.includes('data-test-skedpal="settings-chat-skills"'));
    assert.ok(markup.includes('data-test-skedpal="chat-skill-add"'));
    assert.ok(markup.includes('data-test-skedpal="chat-skill-modal"'));
    assert.ok(markup.includes('data-test-skedpal="chat-skill-form"'));
    assert.ok(markup.includes('class="task-modal__panel task-modal__panel--surface chat-skill-form'));
    assert.ok(markup.includes('data-test-skedpal="chat-skill-cancel-icon"'));
    assert.ok(!markup.includes('chat-skill-close-btn'));
    assert.ok(markup.includes('data-test-skedpal="chat-skill-trigger"'));
    assert.ok(markup.includes('class="field-input chat-skill-instructions-input resize-y text-sm leading-snug"'));
    assert.ok(styles.includes(".chat-skill-form{width:min(62rem,calc(100vw - var(--space-2)));max-height:calc(100vh - var(--space-1))}"));
    assert.ok(styles.includes(".chat-skill-instructions-input{height:clamp(24rem,calc(100vh - 14rem),34rem);min-height:clamp(20rem,calc(100vh - 16rem),28rem)}"));
    assert.ok(markup.includes('class="hidden settings-list-panel" aria-labelledby="settings-sections-title" data-test-skedpal="settings-sections" data-settings-panel="sections"'));
    assert.ok(markup.includes('class="workspace-panel-heading settings-list-heading" data-test-skedpal="settings-sections-header"'));
    assert.ok(markup.includes('<ul id="section-list" class="settings-list" data-test-skedpal="section-list">'));
    assert.ok(markup.includes('class="settings-list-add" data-test-skedpal="section-form-toggle" aria-haspopup="dialog" aria-controls="section-modal"'));
    assert.ok(markup.includes('data-test-skedpal="task-background-title">Task colors</h3>'));
    assert.ok(markup.includes('data-test-skedpal="codex-features-title">Codex tools</h3>'));
    assert.ok(markup.includes('data-test-skedpal="settings-reschedule-panel"'));
    assert.ok(markup.includes('data-test-skedpal="settings-general-intro"'));
    assert.ok(markup.includes('data-test-skedpal="settings-general-intro-title">General</h2>'));
    assert.ok(styles.includes('[data-test-skedpal="floating-actions"]:is([data-view="settings"],[data-view="report"]) [data-test-skedpal="reschedule-btn"]{display:none}'));
    assert.ok(styles.includes('[data-test-skedpal="settings-theme-panel"]:not(.hidden){display:grid}'));
    assert.ok(markup.includes('data-test-skedpal="settings-theme-priority-group"'));
    assert.ok(markup.includes('data-priority-color="5"'));
    assert.ok(markup.includes('data-priority-color-open="5"'));
    assert.ok(markup.includes('data-test-skedpal="priority-color-modal"'));
    assert.ok(markup.includes('data-test-skedpal="priority-color-modal-cancel"'));
    assert.ok(markup.includes('data-test-skedpal="priority-color-modal-save"'));
    assert.ok(markup.includes('class="task-modal__actions" data-test-skedpal="priority-color-modal-actions"'));
    assert.ok(markup.includes('class="btn muted" data-priority-color-modal-action="cancel"'));
    assert.ok(markup.includes('class="btn primary" data-priority-color-modal-action="save"'));
    assert.ok(markup.includes('data-priority-color-hex'));
    assert.ok(markup.includes('data-test-skedpal="priority-colors-reset"'));
    assert.ok(styles.includes('.settings-theme-priority-grid{display:flex;flex-wrap:wrap;'));
    assert.match(styles, /\.settings-theme-mode-tabs\s*\{\s*display:inline-flex/);
    assert.ok(styles.includes('.settings-theme-option[aria-pressed="true"]::after{visibility:visible}'));
    assert.ok(styles.includes('[data-test-skedpal="settings-theme-panel"] .settings-theme-group.hidden{display:none!important}'));
    assert.ok(styles.includes(':where(:root[data-theme-mode="light"]) .calendar-event--external{background-color:color-mix(in srgb,var(--color-slate-800) 78%,var(--color-amber-400));color:var(--calendar-event-foreground,var(--color-amber-900))}'));
    assert.ok(styles.includes('.task-action-menu-item[data-priority-value="4"][aria-pressed="true"]{color:var(--color-priority-4)!important}'));
    assert.doesNotMatch(styles, /:root\[data-theme-mode="light"\] \.calendar-event-delete\b/);
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-title-link"]:hover,:root[data-theme-mode="light"] [data-test-skedpal="task-title-link"]:focus-visible{color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] .task-actions-submenu .task-action-menu-item[aria-pressed="true"]{border-color:rgba(var(--color-lime-400-rgb),.64)!important;background-color:rgba(var(--color-lime-400-rgb),.14)!important;color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-add-button"]{color:var(--color-slate-500)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-add-button"]:hover,:root[data-theme-mode="light"] [data-test-skedpal="task-add-button"]:focus-visible{border-color:rgba(var(--color-lime-400-rgb),.64)!important;background-color:rgba(var(--color-lime-400-rgb),.13)!important;color:var(--color-lime-200)!important;outline:none}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-add-button"] [data-test-skedpal="task-add-icon"]{color:inherit!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="timemap-skip-holidays-badge"]{border-color:rgba(var(--color-sky-400-rgb),.72)!important;background-color:rgba(var(--color-sky-400-rgb),.18)!important;color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes('.bg-slate-950\\/50{background-color:rgba(var(--color-slate-980-rgb),.5)}'));
    assert.ok(styles.includes('.hover\\:text-slate-100:hover{color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes('.bg-slate-950\\/60{background-color:rgba(var(--color-slate-980-rgb),.6)}'));
    assert.match(styles, /\.settings-section-row\{grid-template-columns:auto minmax\(0,1fr\) auto auto\}/);
    assert.match(styles, /@media \(hover:hover\)\{\s*:is\(#section-list,[^)]+\)>\.settings-list-row:not\(:hover,:focus-within\)>\.settings-list-action,[^}]+\{opacity:0;pointer-events:none\}/);
    assert.match(styles, /\.section-modal__panel\{width:min\(var\(--size-360px\),100%\)/);
  });

  it("labels the organizational report workspace consistently", () => {
    const indexMarkup = readProjectFile("pages", "index.html");
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    [indexMarkup, markup].forEach((source) => {
      assert.ok(source.includes('data-test-skedpal="nav-report">Organization</span>'));
      assert.ok(source.includes('data-test-skedpal="report-title">Organization</h1>'));
      assert.ok(source.includes("Review how your tasks are assigned and scheduled."));
    });
  });

  it("uses a consistent heading hierarchy across Settings destinations", () => {
    const pages = [readProjectFile("pages", "index.html"), readProjectFile("pages", "partials", "app-shell.html")];
    const titles = [
      "settings-general-intro-title", "settings-appearance-title", "reschedule-title",
      "google-calendar-title", "nav-sections", "task-templates-title", "timemaps-title",
      "task-zones-title", "task-batches-title", "chat-skills-title", "backup-title"
    ];
    for (const markup of pages) {
      for (const title of titles) {
        const heading = markup.match(new RegExp(`<h2\\b[^>]*data-test-skedpal="${title}"[^>]*>`))?.[0];
        assert.ok(heading?.includes('class="settings-panel-title"'), title);
      }
      assert.ok(markup.includes('<h3 class="settings-theme-panel__title" data-test-skedpal="settings-theme-title">Workspace theme</h3>'));
      assert.ok(markup.includes('data-test-skedpal="task-templates-title">Templates</h2>'));
      assert.ok(!markup.includes('data-test-skedpal="task-templates-eyebrow"'));
    }

    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(css.includes('.settings-panel-title{color:var(--color-slate-100);font-size:var(--font-size-lg)'));
    assert.ok(css.includes('.settings-theme-group__title{font-size:var(--font-size-tw-base)'));
    assert.ok(css.includes('.settings-switch__label{font-size:var(--font-size-tw-sm);font-weight:var(--font-weight-medium)'));
    assert.ok(css.includes('.settings-general-field-help{font-size:var(--font-size-sm);line-height:1.45'));
  });

  it("uses compact checkbox controls and holiday fallback options", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const styles = readProjectFile("styles", "tailwind.input.css");

    assert.ok(markup.includes('id="timemap-set-default"'));
    assert.ok(markup.includes('id="timemap-skip-holidays"'));
    assert.ok(markup.includes('type="checkbox"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-compact-options"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-set-default-label"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-skip-holidays-wrap"'));
    assert.ok(markup.includes('id="timemap-skip-holidays-label"'));
    assert.ok(markup.includes('data-timemap-holiday-fallback-trigger="true"'));
    assert.ok(markup.includes('id="timemap-holiday-fallback-field"'));
    assert.ok(markup.includes('class="field hidden timemap-editor-fallback-field"'));
    assert.ok(markup.includes('data-timemap-holiday-fallback-popover="true"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-holiday-fallback-field"'));
    assert.ok(markup.includes('aria-hidden="true"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-holiday-fallback-header"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-holiday-fallback-close"'));
    assert.ok(markup.includes('class="dialog-close-btn timemap-editor-fallback-close"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-holiday-fallback-close-icon"'));
    assert.match(markup, /data-test-skedpal="timemap-holiday-fallback-close"\s+aria-label="Close holiday fallback options"/);
    assert.ok(!markup.includes('title="Close holiday fallback options"'));
    assert.ok(markup.indexOf('data-test-skedpal="timemap-holiday-fallback-field"') > markup.indexOf('data-test-skedpal="timemap-skip-holidays-label"'));
    assert.ok(markup.indexOf('data-test-skedpal="timemap-holiday-fallback-field"') < markup.indexOf('data-test-skedpal="timemap-day-row"'));
    assert.ok(styles.includes(".field.hidden{display:none!important}"));
    assert.ok(styles.includes('.timemap-editor-fallback-option-row{display:flex;min-width:0;min-height:var(--size-35px);align-items:center;gap:var(--space-0-55);border:0;border-radius:var(--radius-ui-sm);padding:0 var(--space-0-65);background:rgba(var(--color-slate-800-rgb),.78);box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-slate-500-rgb),.28);'));
    assert.ok(styles.includes('.timemap-editor-fallback-empty{padding:var(--space-0-75);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-800-rgb),.58);'));
    assert.ok(styles.includes('[data-test-skedpal="timemap-set-default-label"],[data-test-skedpal="timemap-skip-holidays-label"],[data-test-skedpal="timemap-set-default"],[data-test-skedpal="timemap-skip-holidays"],[data-test-skedpal="timemap-holiday-fallback-option"],[data-test-skedpal="timemap-holiday-fallback-option-checkbox"]{cursor:pointer}'));
    assert.match(markup, /class="timemap-editor-switch-row"\s+data-test-skedpal="timemap-set-default-label"/);
    assert.ok(markup.includes("Set as default"));
    assert.ok(markup.includes("Skip holidays"));

    const cancelIndex = markup.indexOf('data-test-skedpal="timemap-cancel"');
    const defaultIndex = markup.indexOf('data-test-skedpal="timemap-set-default"');
    const rowsIndex = markup.indexOf('data-test-skedpal="timemap-day-rows-wrap"');
    const resetIndex = markup.indexOf('data-test-skedpal="timemap-reset"');
    const saveIndex = markup.indexOf('data-test-skedpal="timemap-save"');

    assert.ok(cancelIndex !== -1 && defaultIndex !== -1 && rowsIndex !== -1 && resetIndex !== -1 && saveIndex !== -1);
    assert.ok(defaultIndex < rowsIndex);
    assert.ok(rowsIndex < resetIndex);
    assert.ok(resetIndex < cancelIndex);
    assert.ok(cancelIndex < saveIndex);
  });

  it("defaults templates and timemaps open in settings panels", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const styles = readProjectFile("styles", "tailwind.input.css");

    assert.ok(markup.includes('id="task-template-list-wrap" data-test-skedpal="task-template-list-wrap"'));
    assert.ok(markup.includes('class="workspace-panel-heading settings-list-heading" data-test-skedpal="timemaps-grid"'));
    assert.ok(markup.includes('<ul id="timemap-list" class="settings-list timemap-settings-list" data-test-skedpal="timemap-list">'));
    assert.match(styles, /\.timemap-row\{[^}]*align-items:start/);
    assert.match(styles, /\.timemap-row>\.settings-list-action\{margin-block-start:calc\(\(var\(--timemap-heading-line-height\) - var\(--size-28px\)\) \/ 2\)/);
    assert.ok(markup.includes('data-test-skedpal="timemap-toggle-label"'));
    assert.ok(markup.includes('data-skedpal-tooltip="Add TimeMap"'));
    assert.ok(markup.includes('aria-label="Add TimeMap"'));
    assert.ok(!markup.includes('title="Add TimeMap"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-section-toggle"'));
    assert.ok(markup.includes('data-skedpal-tooltip="Show TimeMaps"'));
    assert.ok(!markup.includes('title="Show TimeMaps"'));
    assert.ok(markup.includes("Add TimeMap"));
    assert.ok(
      markup.includes(
        'id="timemap-section-content" data-test-skedpal="timemap-section-content"'
      )
    );
  });

  it("aligns the TimeMap timeline header to the track grid", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const styles = readProjectFile("styles", "tailwind.input.css");

    assert.ok(markup.includes("timemap-modal__panel"));
    assert.ok(markup.includes('data-test-skedpal="timemap-timeline-header"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-timeline-header-day-spacer"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-timeline-header-body"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-timeline-header-drag-spacer"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-timeline-header-track"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-timeline-header-remove-spacer"'));
    assert.ok(styles.includes(".timemap-timeline-header__body{display:grid;grid-template-columns:var(--timemap-row-control-column) minmax(0,1fr);column-gap:var(--timemap-row-control-gap);align-items:start;min-width:0;padding-right:calc(var(--timemap-row-actions-column) + var(--timemap-row-control-gap))}"));
    assert.ok(styles.includes(".timemap-timeline-header__remove-spacer{display:none}"));
    assert.ok(styles.includes(".timemap-timeline-actions{position:absolute;left:calc(100% + var(--timemap-row-control-gap));top:50%;display:flex;width:var(--timemap-row-actions-column);align-items:center;justify-content:flex-end;gap:var(--space-0-25);transform:translateY(-50%)}"));
    assert.ok(styles.includes(".timemap-day-inline-action:hover,.timemap-day-inline-action:focus-visible{background:rgba(var(--color-orange-400-rgb),.1);color:var(--color-orange-300)}"));
    assert.ok(!styles.includes(".timemap-day-inline-action:hover,.timemap-day-inline-action:focus-visible{background:rgba(var(--color-orange-400-rgb),.1);color:var(--color-orange-300);transform:translateY(-1px)}"));
  });

  it("includes toggle controls for the schedule settings row", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('data-test-skedpal="auto-sort-new-tasks-control"'));
    assert.ok(markup.includes('data-test-skedpal="auto-sort-new-tasks-track"'));
    assert.ok(markup.includes('id="auto-reschedule-enabled"'));
    assert.ok(markup.includes('data-test-skedpal="auto-reschedule-enabled-track"'));
    assert.ok(markup.includes('id="auto-reschedule-hours"'));
    assert.ok(markup.includes('data-test-skedpal="auto-reschedule-hours-input"'));
    assert.ok(markup.includes('id="auto-reschedule-last-run"'));
    assert.ok(markup.includes('data-test-skedpal="auto-reschedule-last-run-value"'));
    assert.ok(markup.includes('id="stale-one-off-task-days"'));
    assert.ok(markup.includes('data-test-skedpal="stale-one-off-task-days-input"'));
    assert.ok(markup.includes("Auto-sort new tasks"));
    assert.ok(markup.includes("Feedback & Notifications"));
    assert.ok(markup.includes('data-test-skedpal="reschedule-title">Scheduling<'));
    assert.ok(markup.includes("Planning window"));
    assert.ok(markup.includes("Task batch window"));
    assert.ok(markup.includes("One-off task alerts"));
    assert.ok(markup.includes("Tasks beyond this window are left unscheduled"));
    assert.ok(markup.includes("Tasks in a batch can be scheduled together within this many days"));
    assert.ok(markup.includes("Run scheduling at regular intervals"));
    assert.ok(markup.includes("Time between automatic runs"));
    assert.ok(markup.includes('data-test-skedpal="auto-reschedule-last-run-inline"'));
    assert.ok(markup.includes("Last run:"));
    assert.ok(markup.includes("Flag old, unscheduled one-time tasks"));
    assert.ok(markup.includes("Task status"));
    assert.ok(!markup.includes('data-test-skedpal="auto-reschedule-tooltip"'));

    const autoSortIndex = markup.indexOf('data-test-skedpal="auto-sort-new-tasks-label"');
    const staleOneOffIndex = markup.indexOf('data-test-skedpal="stale-one-off-task-days-label"');
    const horizonIndex = markup.indexOf('data-test-skedpal="horizon-copy"');
    const scheduleGroupWindowIndex = markup.indexOf('data-test-skedpal="schedule-group-window-copy"');
    const automationToggleIndex = markup.indexOf('data-test-skedpal="auto-reschedule-enabled-label"');
    const automationIndex = markup.indexOf('data-test-skedpal="auto-reschedule-label"');
    const lastRunIndex = markup.indexOf('data-test-skedpal="auto-reschedule-last-run-inline"');
    const automationInputIndex = markup.indexOf('data-test-skedpal="auto-reschedule-input-row"');
    assert.ok(
      autoSortIndex !== -1 &&
      staleOneOffIndex !== -1 &&
      horizonIndex !== -1 &&
      scheduleGroupWindowIndex !== -1 &&
      automationToggleIndex !== -1 &&
      automationIndex !== -1 &&
      lastRunIndex !== -1 &&
      automationInputIndex !== -1
    );
    assert.ok(autoSortIndex < staleOneOffIndex);
    assert.ok(staleOneOffIndex < horizonIndex);
    assert.ok(horizonIndex < scheduleGroupWindowIndex);
    assert.ok(scheduleGroupWindowIndex < automationToggleIndex);
    assert.ok(automationToggleIndex < automationIndex);
    assert.ok(automationIndex < lastRunIndex);
    assert.ok(lastRunIndex < automationInputIndex);
  });

  it("includes a calendar toolbar slot for the sidebar toggle on narrow layouts", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('data-test-skedpal="calendar-sidebar-toggle-slot"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-toolbar-nav-group"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-toolbar-title-wrap"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-toolbar-actions"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-reschedule-slot"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-grid-wrap"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-reschedule-veil"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-view-month"'));
    assert.match(markup, /<button id="calendar-range-picker"[^>]*popovertarget="calendar-range-menu"[^>]*aria-label="Calendar range"/);
    assert.match(markup, /<div id="calendar-view-settings-panel"[^>]*aria-label="View settings"/);
    assert.deepStrictEqual(
      [...markup.matchAll(/data-calendar-view-setting="([^"]+)"/g)].map(([, key]) => key),
      ["showWeekends", "showDeletedEvents", "showWeekNumbers"]
    );
    const toolbarIndex = markup.indexOf('data-test-skedpal="calendar-toolbar"');
    const navGroupIndex = markup.indexOf('data-test-skedpal="calendar-toolbar-nav-group"');
    const sidebarSlotIndex = markup.indexOf('data-test-skedpal="calendar-sidebar-toggle-slot"');
    const todayIndex = markup.indexOf('data-test-skedpal="calendar-today"');
    const titleWrapIndex = markup.indexOf('data-test-skedpal="calendar-toolbar-title-wrap"');
    const viewOnlyIndex = markup.indexOf('data-test-skedpal="calendar-view-day-only"');
    const monthIndex = markup.indexOf('data-test-skedpal="calendar-view-month"');
    const rescheduleSlotIndex = markup.indexOf('data-test-skedpal="calendar-reschedule-slot"');
    assert.ok(
      toolbarIndex !== -1 &&
      navGroupIndex !== -1 &&
      sidebarSlotIndex !== -1 &&
      todayIndex !== -1 &&
      titleWrapIndex !== -1 &&
      viewOnlyIndex !== -1 &&
      monthIndex !== -1 &&
      rescheduleSlotIndex !== -1
    );
    assert.ok(toolbarIndex < sidebarSlotIndex);
    assert.ok(toolbarIndex < navGroupIndex);
    assert.ok(navGroupIndex < titleWrapIndex);
    assert.ok(sidebarSlotIndex < todayIndex);
    assert.ok(viewOnlyIndex < monthIndex);
    assert.ok(viewOnlyIndex < rescheduleSlotIndex);
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(css.includes('.calendar-split-holiday-toggle{display:none}'));
    assert.ok(css.includes('[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"] .calendar-toolbar-title-wrap{flex:0 1 auto}'));
    assert.ok(css.includes('[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"] .calendar-split-holiday-toggle{display:inline-flex'));
    assert.ok(css.includes('.calendar-day-header__holiday-btn,.calendar-split-holiday-toggle{width:var(--size-24px);height:var(--size-24px)'));
    assert.ok(css.includes('.calendar-toolbar-title-wrap:hover .calendar-split-holiday-toggle'));
    assert.ok(css.includes('.calendar-toolbar-title-wrap:focus-within .calendar-split-holiday-toggle{opacity:1;pointer-events:auto}'));
    assert.ok(css.includes('.calendar-toolbar-actions [data-test-skedpal="calendar-view-day-only"],.calendar-toolbar-actions [data-test-skedpal="reschedule-btn"]{border-radius:var(--radius-ui-sm)}'));
    assert.match(css, /\.calendar-range-picker\.field-input\{[^}]*min-height:var\(--size-35px\)/);
    assert.match(css, /\.calendar-range-menu\[popover\]\{[^}]*user-select:none/);
    assert.match(css, /select:not\(\.sr-only,\[multiple\],\[size\]\)\s*\{\s*align-items:center;/);
    assert.match(css, /select::picker-icon\s*\{\s*content:"";[^}]*mask:var\(--dropdown-chevron\)/);
    assert.match(css, /select:open::picker-icon\{rotate:180deg\}/);
  });

  it("shares reschedule blur across the Tasks workspace and keeps it grid-local in Calendar", () => {
    for (const page of ["index.html", "partials/app-shell.html"]) {
      const markup = readProjectFile("pages", page);
      assert.match(markup, /<\/main>\s*<\/div>\s*<div\b[^>]*data-test-skedpal="calendar-reschedule-loading"[^>]*>\s*<span\b[^>]*data-test-skedpal="calendar-reschedule-loading-message"/);
      assert.match(markup, /data-test-skedpal="calendar-grid-wrap">\s*<div\b[^>]*data-test-skedpal="calendar-grid"[^>]*><\/div>\s*<div\b[^>]*data-test-skedpal="calendar-reschedule-veil"/);
    }

    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.calendar-reschedule-loading\{position:fixed;inset:0;z-index:var\(--z-tooltip\);/);
    assert.match(css, /\.calendar-reschedule-loading\[data-loading="true"\]\{pointer-events:auto;touch-action:none\}/);
    assert.match(css, /\.app-shell:not\(\[data-active-view="tasks"\],\[data-active-view="calendar"\]\)>\.calendar-reschedule-loading\{display:none\}/);
    assert.match(css, /\.calendar-reschedule-veil\{position:absolute;inset:0;z-index:var\(--z-banner\);/);
    assert.match(css, /\.calendar-reschedule-veil,\.app-shell\[data-active-view="tasks"\]>\.calendar-reschedule-loading\[data-loading="true"\]\{[^}]*backdrop-filter:blur\(var\(--size-2px\)\)/);
    assert.match(css, /\.app-shell\[data-active-view="tasks"\] \.calendar-reschedule-veil\{display:none\}/);
  });

  it("keeps the date row compact alongside the holiday control", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const dateHeaderRules = [...css.matchAll(/\.calendar-day-header\s*\{([^}]+)\}/g)];

    assert.ok(dateHeaderRules.length > 0);
    for (const [, declarations] of dateHeaderRules) {
      assert.match(declarations, /padding-inline:/);
      assert.doesNotMatch(declarations, /(?:^|;)\s*padding(?:-block|-top|-bottom)?:/);
    }
  });

  it("joins the rounded sticky header to the calendar frame without doubling the right border", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.calendar-sticky-header\s*\{[^}]*--calendar-header-radius:calc\(var\(--radius-ui-sm\) - var\(--size-1px\)\)[^}]*border-start-start-radius:[^}]*border-start-end-radius:/);
    assert.match(css, /\.calendar-sticky-header \.calendar-grid-header\{[^}]*border-radius:inherit/);
    assert.match(css, /\.calendar-time-zone\s*\{[^}]*border-start-start-radius:inherit/);
    assert.ok(css.includes(".calendar-grid-header>.calendar-day-header:last-child{border-start-end-radius:inherit;border-inline-end-width:0}"));
    assert.ok(css.includes(".calendar-days>.calendar-day-col:last-child{border-inline-end-width:0}"));
  });

  it("applies scroll performance rules to the calendar grid", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"]{overscroll-behavior:contain;backface-visibility:hidden;transform:translateZ(0)}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"] [data-test-skedpal="calendar-grid"]{contain:layout paint style}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"]{will-change:scroll-position}')
    );
    assert.ok(
      css.includes(".calendar-grid-body,.calendar-days{contain:layout paint style}")
    );
    assert.ok(css.includes(".calendar-event{contain:layout paint style}"));
    assert.ok(css.includes(".calendar-event:is(.calendar-event--dragging,.calendar-event--resizing){backface-visibility:hidden;transform:translateZ(0)}"));
    assert.ok(
      css.includes(".calendar-schedule-group-rail{position:absolute;width:var(--size-14px);pointer-events:auto;z-index:8;isolation:isolate;cursor:help}")
    );
    assert.ok(
      css.includes(".calendar-schedule-group-rail__icon{position:absolute;right:0;z-index:1;display:inline-flex;align-items:center;justify-content:center;gap:var(--space-0-1);width:var(--size-18px);height:var(--size-14px);padding:0 var(--space-0-1);border-radius:var(--radius-ui-pill);background:rgba(var(--color-slate-950-rgb),.82);color:var(--color-slate-200);box-shadow:0 0 0 var(--size-1px) rgba(var(--color-slate-950-rgb),.82),0 0 0 var(--size-2px) rgba(var(--color-lime-300-rgb),.65),0 var(--size-1px) var(--size-4px) rgba(var(--color-black-rgb),.42);transform:translateY(-50%);opacity:.82;pointer-events:auto;transition:opacity var(--motion-base) ease,background-color var(--motion-base) ease,box-shadow var(--motion-base) ease}")
    );
    assert.ok(
      css.includes(".calendar-schedule-group-rail:hover .calendar-schedule-group-rail__icon{opacity:.98}")
    );
    assert.ok(
      css.includes(".calendar-schedule-group-rail__number{color:var(--color-slate-200);font-size:calc(var(--font-size-tw-10px) - var(--size-1px));font-weight:var(--font-weight-normal);line-height:1;pointer-events:none}")
    );
    assert.ok(
      css.includes(".calendar-event--grouped-joined{box-shadow:none!important;border-color:transparent!important}")
    );
    assert.ok(
      css.includes(".calendar-event--grouped-joined-middle{border-radius:0}")
    );
    assert.ok(!css.includes(".calendar-event--grouped-joined-bottom::before"));
    assert.ok(
      css.includes(".calendar-schedule-group-outline{position:absolute;z-index:2;pointer-events:none}")
    );
    assert.ok(css.includes('.calendar-schedule-group-outline::before{content:"";position:absolute;inset:var(--size-2px) 0;border:var(--size-1px) solid'));
    assert.ok(
      css.includes(".calendar-event-task-row{display:flex;align-items:baseline;gap:var(--space-0-35);width:100%;min-width:0;padding-right:calc(var(--size-30px) + var(--size-30px) + var(--space-1-25));padding-left:calc(var(--size-20px) + var(--space-0-15))}")
    );
    assert.ok(css.includes(".calendar-event--inline-task{--calendar-inline-icon-offset:var(--size-1px);display:flex;align-items:center;padding-block:0}"));
    assert.ok(css.includes(".calendar-event--inline-task>:is(.calendar-event-complete,.calendar-event-pin-ribbon,.calendar-event-status-wrap){top:calc(50% + var(--calendar-inline-icon-offset));translate:0 -50%}"));
    assert.match(css, /\.calendar-event-task-row \.calendar-event-title-main>\.calendar-event-icon,\s*\.calendar-event-task-row \.calendar-event-title-actions \.open-in-new-tab-icon\{translate:0 var\(--calendar-inline-icon-offset\)\}/);
    assert.ok(css.includes(".calendar-event-task-row .calendar-event-title .calendar-event-title-main{display:flex;align-items:center}"));
    assert.ok(css.includes(".calendar-event-task-row .calendar-event-title-main>:is(.calendar-event-title-text,.calendar-event-title-link-text){min-width:0;overflow:hidden;text-overflow:ellipsis;line-height:inherit}"));
    assert.ok(css.includes(".calendar-event-task-row .calendar-event-title-main>.calendar-event-title-link-text{padding-block:var(--size-2px)}"));
    assert.ok(
      css.includes(".calendar-event--task .calendar-event-task-row .calendar-event-title{display:block;flex:0 1 auto;min-width:0;padding:0!important;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;word-break:normal;-webkit-line-clamp:1}")
    );
    assert.ok(
      css.includes(".calendar-event--task .calendar-event-task-row .calendar-event-time{display:inline-flex;flex:0 0 auto;min-width:max-content;padding:0!important;white-space:nowrap;line-height:1}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"] .calendar-event--inline-task .calendar-event-task-row{padding-right:var(--calendar-inline-end-gutter,var(--space-0-35))}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"] .calendar-event--inline-task .calendar-event-time{display:inline-flex}')
    );
    assert.match(css, /@media \(max-width:1280px\)\{\s*\[data-test-skedpal="calendar-grid"\] \.calendar-event-time:not\(:where\(\.calendar-day-col>\.calendar-event--task:not\(\.calendar-event--inline-task\)>\.calendar-event-time\)\)\{display:none\}/u);
    assert.ok(css.includes('[data-test-skedpal="calendar-grid"] .calendar-event--inline-task .calendar-event-time{display:inline-flex;font-size:var(--font-size-xxs)}'));
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"] .calendar-event{transition:none;box-shadow:none}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"] .calendar-event:not(.calendar-event--pinned):not([data-event-pinned="true"]) .calendar-event-pin-ribbon{opacity:0!important;visibility:hidden!important;pointer-events:none!important;transition:none!important}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"] .open-in-new-tab-icon{opacity:0!important;transform:none!important;transition:none!important}')
    );
  });

  it("uses the calendar task corner radius for joined task batch outlines", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.calendar-schedule-group-outline::before\{[^}]*border-radius:var\(--radius-ui-block\)\}/);
  });

  it("contains compact calendar scrolling and gives the split panes their own rows", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const markup = readProjectFile("pages", "index.html");
    assert.match(markup, /id="calendar-grid"[^>]+role="region" aria-label="Calendar schedule" tabindex="0"/u);
    assert.match(css, /\[data-test-skedpal="calendar-grid"\]\{\s*--calendar-time-column-width:var\(--size-60px\)[^}]+overflow:auto;scrollbar-width:thin/u);
    assert.match(css, /\.calendar-grid :is\(\.calendar-sticky-header,\.calendar-grid-body\)\{[^}]*var\(--calendar-visible-day-count,1\) \* var\(--calendar-min-day-width\)/u);
    assert.ok(css.includes('[data-test-skedpal="tasks-calendar-split"][data-split-layout="true"]>[data-test-skedpal="calendar-view"]{grid-row:1;margin-top:0}'));
    assert.match(css, /right:clamp\(var\(--space-0-5\),var\(--calendar-range-menu-right\),calc\(100% - var\(--calendar-range-menu-width\)/u);
  });

  it("limits stacked checklist titles and reserves space for the time range", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const card = ".calendar-day-col>.calendar-event--task:not(.calendar-event--inline-task)";
    const checklist = ".task-checklist-indicator";

    assert.ok(css.includes(`${card}:has(>.calendar-event-title ${checklist}){display:flex;flex-direction:column}`));
    assert.ok(css.includes(`${card}>.calendar-event-title:has(${checklist}){display:-webkit-box;min-height:0;-webkit-line-clamp:2}`));
    assert.ok(css.includes(`${card}>.calendar-event-time{flex-shrink:0}`));
    const compactDayViews = ':where([data-test-skedpal="app-main-content"][data-calendar-view-mode="day"],[data-test-skedpal="app-main-content"][data-calendar-view-mode="three"])';
    assert.ok(css.includes(`${compactDayViews} ${card}{display:flex;flex-direction:column}`));
    assert.ok(css.includes(`${card}>.calendar-event-title{min-height:0}`));
    assert.match(css, /\.task-checklist-indicator\{[^}]*align-items:center;[^}]*font-weight:normal;[^}]*vertical-align:-0\.125em\}/u);
  });

  it("aligns checklist glyphs and counts and confines the task link underline to its text", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const taskTitle = ':where([data-test-skedpal="tasks-view"]) .task-title-main .task-title-text';
    assert.ok(css.includes(`${taskTitle}>.task-checklist-indicator{translate:0 var(--size-1px)}`));
    assert.match(css, /\.task-checklist-indicator svg\{[^}]*translate:0 var\(--size-1px\)\}/u);
    const count = ".task-checklist-indicator>.task-checklist-indicator__count";
    assert.ok(css.includes(`${count}{white-space:nowrap}`));
    assert.ok(css.includes(`:is(.calendar-event--inline-task,.task-title-row) ${count}{translate:0 calc(var(--size-1px) / 2)}`));
    const checklistWithNextItem = ".task-checklist-indicator:has(+.calendar-event-checklist-next)";
    assert.ok(css.includes(".calendar-event-title :is(.task-checklist-indicator,.calendar-event-checklist-next){opacity:.72}"));
    assert.ok(css.includes(`${checklistWithNextItem}{align-items:baseline}`));
    assert.ok(css.includes(`${checklistWithNextItem}>svg{align-self:center;translate:none}`));
    assert.ok(css.includes(`${checklistWithNextItem}>.task-checklist-indicator__count{translate:none}`));
    assert.match(css, /\.calendar-event-task-row [^{]+:has\(>\.calendar-event-checklist-next\)\{align-items:baseline\}/u);
    assert.match(css, /\.task-checklist-indicator \.task-checklist-indicator__total\{opacity:\.82\}/u);
    assert.ok(css.includes(".calendar-event-title .task-checklist-indicator__total{opacity:1}"));
    assert.ok(css.includes(".calendar-event-title-link-text:has(>.task-checklist-indicator){text-decoration-line:none}"));
    assert.match(css, /\.calendar-event-title-link-text>\[data-test-skedpal="calendar-event-checklist-title-text"\]\{text-decoration-line:underline;/u);
    assert.ok(css.includes(".calendar-event-title-link-text>.calendar-event-checklist-next{color:var(--color-slate-300)}"));
    assert.match(css, /\.calendar-event--selected\.calendar-event :is\([^)]*\.calendar-event-checklist-next[^)]*\)\{color:rgb\(var\(--calendar-selection-ink\)\)/u);
  });

  it("gives the calendar title the first line and clips checklist details that wrap", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /:has\(>\.calendar-event-checklist-next\)\{[^}]*flex-wrap:wrap;[^}]*max-block-size:1lh;[^}]*overflow:hidden/u);
    assert.match(css, /:has\(>\.calendar-event-checklist-next\)>\[data-test-skedpal="calendar-event-checklist-title-text"\]\{min-width:0;overflow:hidden;text-overflow:ellipsis\}/u);
    assert.match(css, /\.calendar-event-checklist-next\{flex:none;white-space:nowrap/u);
  });

  it("aligns the custom TimeMap clock with the calendar title in compact and stacked cards", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const titleWithClock = ".calendar-event-title-main:has(>.custom-timemap-indicator)";
    assert.ok(css.includes(`.calendar-event:not(.calendar-month-event) ${titleWithClock}{display:inline-flex;align-items:center;max-width:100%}`));
    assert.ok(css.includes(`${titleWithClock}>:is(.calendar-event-title-text,.calendar-event-title-link-text){min-width:0;align-self:baseline}`));
    assert.ok(css.includes(".calendar-event .calendar-event-title-main>.custom-timemap-indicator{align-self:baseline;translate:0 calc(50% - .5ex - var(--size-1px))}"));
  });

  it("adds zones settings for scheduler caps", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('data-test-skedpal="settings-zones" data-settings-panel="zones"'));
    assert.ok(markup.includes('class="workspace-panel-heading settings-list-heading" data-test-skedpal="task-zones-grid"'));
    assert.ok(markup.includes('data-test-skedpal="task-zone-actions"'));
    assert.ok(markup.includes('data-test-skedpal="task-zone-new"'));
    assert.ok(markup.includes('id="task-zone-modal"'));
    assert.ok(markup.includes('data-test-skedpal="task-zone-modal"'));
    assert.ok(markup.includes('role="dialog"'));
    assert.ok(markup.includes('id="task-zone-form"'));
    assert.ok(markup.includes('id="task-zone-name"'));
    assert.ok(markup.includes('id="task-zone-max-day"'));
    assert.ok(markup.includes('id="task-zone-max-week"'));
    assert.ok(markup.includes('<ul id="task-zone-list" class="settings-list task-zone-list"'));
  });

  it("aligns the empty guest field with the other property values", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const propertyGroup = '[data-task-property-layout="true"] .task-form-property-group';

    assert.ok(css.includes(`${propertyGroup} .calendar-guest-picker__chips:empty{display:none}`));
    assert.ok(css.includes(`${propertyGroup} .calendar-guest-picker__input{min-width:0;padding:0;line-height:inherit}`));
  });

  it("uses the shared property layout for adding and editing zones", () => {
    const zoneModal = /id="task-zone-modal"[\s\S]*?<\/form>/;
    const shell = readProjectFile("pages", "partials", "app-shell.html").match(zoneModal)?.[0];
    const index = readProjectFile("pages", "index.html").match(zoneModal)?.[0];

    assert.ok(shell);
    assert.strictEqual(index, shell);
    assert.ok(shell.includes('data-task-property-layout="true"'));
    assert.ok(shell.includes('class="task-modal__header" data-test-skedpal="task-zone-modal-header"'));
    assert.ok(shell.includes('class="sr-only" data-test-skedpal="task-zone-name-label">Zone name'));
    assert.ok(shell.includes('class="task-form-property-group" aria-labelledby="task-zone-limit-title"'));
    assert.ok(shell.includes('id="task-zone-max-day" class="field-input" type="number" min="0.25" step="0.25" placeholder="No limit"'));
    assert.ok(shell.includes('id="task-zone-max-week" class="field-input" type="number" min="0.25" step="0.25" placeholder="No limit"'));
    assert.ok(shell.includes('class="task-modal__actions" data-test-skedpal="task-zone-form-actions"'));
    assert.ok(shell.includes('id="task-zone-save" type="submit"'));
  });

  it("adds task batch settings between zones and skills", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('data-test-skedpal="settings-task-batches" data-settings-panel="task-batches"'));
    assert.ok(markup.includes('data-test-skedpal="task-batches-section"'));
    assert.ok(markup.includes('data-test-skedpal="task-batches-grid"'));
    assert.ok(markup.includes('data-test-skedpal="task-batch-actions"'));
    assert.ok(markup.includes('data-test-skedpal="task-batch-new"'));
    assert.ok(markup.includes('data-test-skedpal="task-batch-new-label">Add batch</span>'));
    const taskBatchesGridIndex = markup.indexOf('data-test-skedpal="task-batches-grid"');
    const taskBatchesActionsIndex = markup.indexOf('data-test-skedpal="task-batch-actions"', taskBatchesGridIndex);
    const taskBatchesSubtitleIndex = markup.indexOf('data-test-skedpal="task-batches-subtitle"', taskBatchesGridIndex);
    assert.ok(taskBatchesGridIndex !== -1 && taskBatchesActionsIndex !== -1 && taskBatchesSubtitleIndex !== -1);
    assert.ok(taskBatchesSubtitleIndex < taskBatchesActionsIndex);
    assert.ok(markup.includes('id="task-batch-modal"'));
    assert.ok(markup.includes('data-test-skedpal="task-batch-modal"'));
    assert.ok(markup.includes('id="task-batch-form"'));
    assert.ok(markup.includes('id="task-batch-name"'));
    assert.ok(markup.includes('<ul id="task-batch-list" class="settings-list"'));
    assert.ok(markup.includes('class="task-modal__panel task-modal__panel--surface task-batch-dialog"'));
    assert.ok(markup.includes('class="task-modal__actions" data-test-skedpal="task-batch-form-actions"'));
    assert.ok(markup.indexOf('data-settings-panel="zones"') < markup.indexOf('data-settings-panel="task-batches"'));
  });

  it("uses compact week-calendar rules for narrower desktop widths", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-title{-webkit-line-clamp:4}')
    );
    assert.ok(
      css.includes('@media (max-width:1120px){[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-grid{--calendar-time-column-width:72px}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-title{-webkit-line-clamp:3}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-time,[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--all-day .calendar-event-time,[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-action-link,[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-streak-wrap,[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-pin-ribbon:not(.calendar-event-pin-ribbon--active){display:none}')
    );
    assert.ok(
      !css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-complete,[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-streak-wrap')
    );
    assert.ok(
      css.includes(".calendar-event-pin-ribbon{position:absolute;top:var(--space-0-35);right:var(--space-0-35);display:flex;align-items:center;justify-content:center;width:var(--size-20px);height:var(--size-20px);border-radius:var(--radius-ui-sm);background:transparent;box-shadow:none;opacity:0;visibility:hidden;transform:translate3d(0, calc(var(--size-1px) * -1), 0);transition:opacity var(--motion-base) ease,transform var(--motion-base) ease,box-shadow var(--motion-base) ease,background var(--motion-base) ease}")
    );
    assert.ok(
      css.includes('.calendar-event:is(:hover,:focus-within) .calendar-event-pin-ribbon,.calendar-event-pin-ribbon--active{opacity:1;visibility:visible;transform:translate3d(0, 0, 0)}')
    );
    assert.ok(
      css.includes(".calendar-event-status-wrap .calendar-event-icon{width:var(--size-20px);height:var(--size-20px);border:0;border-radius:var(--radius-ui-sm);background:transparent;padding:var(--size-2px);line-height:0}")
    );
    assert.ok(
      css.includes(".calendar-event--task:has(.calendar-event-status-wrap) .calendar-event-title,.calendar-event--task:has(.calendar-event-status-wrap) .calendar-event-time{padding-right:calc(var(--size-30px) + var(--size-20px) + var(--size-20px) + var(--space-1-5))}")
    );
    assert.ok(
      css.includes(".calendar-event-title--with-actions{display:block;-webkit-line-clamp:unset}")
    );
    assert.ok(
      css.includes(".calendar-event-title--with-actions .calendar-event-title-main{display:inline;overflow:visible;text-overflow:clip;-webkit-line-clamp:unset}")
    );
    assert.ok(css.includes('.calendar-event-title-main>[data-test-skedpal="calendar-event-external-icon"]{vertical-align:-0.125em}'));
    assert.ok(
      css.includes(".calendar-event-title-actions{position:static;z-index:2;display:inline-flex;align-items:center;justify-content:flex-start;gap:var(--space-0-15);margin-left:var(--space-0-35);min-width:max-content;line-height:1;vertical-align:middle;opacity:0;pointer-events:none;transition:opacity var(--motion-base) ease}")
    );
    assert.ok(
      css.includes(".calendar-event:hover .calendar-event-title-actions,.calendar-event:focus-within .calendar-event-title-actions{opacity:.9;pointer-events:auto}")
    );
    assert.ok(
      css.includes(".calendar-event-title-actions .calendar-event-action-link{display:inline-flex;align-items:center;justify-content:center;width:var(--size-20px);height:var(--size-20px);border-radius:var(--radius-ui-sm);background:transparent;color:currentColor;opacity:1;pointer-events:auto;text-decoration:none;vertical-align:middle;transition:background var(--motion-base) ease,color var(--motion-base) ease,opacity var(--motion-base) ease}")
    );
    assert.ok(
      css.includes('.calendar-event-title-actions [data-test-skedpal="calendar-event-video-link"]{width:var(--size-24px);height:var(--size-24px);color:rgba(var(--color-white-rgb),.96)}')
    );
    assert.ok(
      css.includes(".calendar-event-title-actions .calendar-event-action-link:hover,.calendar-event-title-actions .calendar-event-action-link:focus-visible{background:rgba(var(--color-slate-700-rgb),.72);color:currentColor;opacity:1}")
    );
    assert.ok(
      css.includes(".calendar-event--task .calendar-event-title-link{color:var(--color-lime-300);text-decoration-color:var(--color-lime-400)}")
    );
    assert.ok(
      css.includes(".calendar-event-title-link-text{display:inline;line-height:1.08;text-decoration:none}")
    );
    assert.ok(
      css.includes(".calendar-event-title-actions .calendar-event-title-link:hover .open-in-new-tab-icon,.calendar-event-title-actions .calendar-event-title-link:focus-visible .open-in-new-tab-icon,.calendar-event-title-actions .calendar-event-action-link:hover .calendar-event-icon--video,.calendar-event-title-actions .calendar-event-action-link:focus-visible .calendar-event-icon--video{transform:none}")
    );
    assert.ok(
      css.includes(".calendar-event-streak{display:inline-flex!important;align-items:center!important;justify-content:center!important;min-width:var(--size-20px);height:var(--size-20px);padding:0 var(--space-0-25);border:0;border-radius:var(--radius-ui-sm);background:transparent;line-height:0!important;margin-top:0!important}")
    );
    assert.ok(
      css.includes(".calendar-month-event>.calendar-event-pin-ribbon--active{position:static;order:3;flex:none;width:var(--size-16px);height:var(--size-16px);translate:none}")
    );
    assert.ok(
      css.includes(".calendar-event-pin--active{color:var(--color-lime-300)}")
    );
    assert.match(css, /\.calendar-event-pin-ribbon--active\{background:rgba\(var\(--color-lime-400-rgb\),\.16\)/);
    assert.ok(
      css.includes(".calendar-event-pin svg{display:block;flex:none;width:var(--size-12px);height:var(--size-12px)}")
    );
    assert.ok(
      css.includes(".calendar-event-icon svg{display:block;width:100%;height:100%}")
    );
    assert.match(css, /\.calendar-event-icon--notes,\.task-notes-btn\s*\{color:var\(--color-amber-300\)\}/);
    assert.ok(css.includes(".calendar-event-icon--notes{opacity:1;line-height:1;vertical-align:-0.125em}"));
    assert.ok(
      css.includes(".calendar-event-title-main--with-inline-icons .calendar-event-icon--notes{margin-left:var(--space-0-25);margin-right:0}")
    );
    assert.ok(
      css.includes('.calendar-grid{--calendar-toolbar-height:var(--size-60px);--calendar-time-column-width:var(--size-90px);display:flex;flex-direction:column;gap:0;border-radius:var(--radius-ui-sm);border:var(--size-1px) solid rgba(var(--color-slate-600-rgb), .6);overflow:visible}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-today"]{padding:0 var(--space-1);min-width:calc(var(--size-35px) * 2);border-radius:var(--radius-ui-sm)}')
    );
    assert.ok(
      css.includes(".calendar-toolbar{position:sticky;top:0;z-index:calc(var(--z-toolbar) + 3);display:flex;align-items:center;justify-content:space-between;gap:var(--space-0-75);background:var(--color-slate-900);padding:var(--size-10px) 0;box-shadow:0 var(--size-12px) var(--size-24px) rgba(var(--color-slate-950-rgb),.24);isolation:isolate}")
    );
    assert.ok(
      css.includes(".calendar-toolbar-nav-group{display:flex;align-items:center;gap:var(--space-0-35)}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-next"]:hover{background:rgba(var(--color-lime-400-rgb),.08);color:var(--color-lime-200)}')
    );
    assert.ok(
      !css.includes('[data-test-skedpal="calendar-next"]:hover{background:rgba(var(--color-lime-400-rgb),.08);color:var(--color-lime-200);transform:translateY')
    );
  });

  it("keeps the shared sidebar toggle in a left-side header slot outside the calendar view", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(markup.includes('data-test-skedpal="app-header-sidebar-toggle-slot"'));
    assert.ok(markup.includes('class="mx-auto w-full max-w-6xl px-6 pt-6 pb-3 space-y-2" data-test-skedpal="app-header"'));
    assert.ok(markup.includes('class="flex flex-wrap items-center gap-3" data-test-skedpal="app-header-main"'));
    assert.ok(markup.includes('data-test-skedpal="notification-toggle-header"'));
    assert.ok(markup.includes('data-test-skedpal="notification-toggle-badge-header"'));
    assert.ok(markup.includes('data-notification-toggle="true"'));
    assert.ok(markup.includes('data-notification-toggle-badge="true"'));
    assert.ok(css.includes(".header-notification-toggle{display:none}"));
    assert.ok(css.includes(".header-notification-toggle{display:inline-flex}"));
    assert.ok(css.includes('.app-shell[data-sidebar-pinned="true"] .header-notification-toggle{display:none}'));
    assert.ok(
      css.includes('[data-test-skedpal="app-header"]{position:sticky;top:0;z-index:calc(var(--z-toolbar) + 3);background:var(--color-slate-900);')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="report"] [data-test-skedpal="app-header"],')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="settings"] [data-test-skedpal="app-header"]{display:none}')
    );
    assert.ok(
      css.includes('@media (max-width:95.9375rem){[data-test-skedpal="app-shell"][data-active-view="report"] [data-test-skedpal="app-header"],[data-test-skedpal="app-shell"][data-active-view="settings"] [data-test-skedpal="app-header"]{display:block;position:fixed;left:var(--space-1);top:var(--space-1);')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="report"] [data-test-skedpal="notification-toggle-header"],[data-test-skedpal="app-shell"][data-active-view="settings"] [data-test-skedpal="notification-toggle-header"]{display:none}')
    );
    assert.ok(
      css.includes('@media (max-width:95.9375rem){[data-test-skedpal="app-shell"][data-active-view="report"] [data-test-skedpal="app-main-content"],[data-test-skedpal="app-shell"][data-active-view="settings"] [data-test-skedpal="app-main-content"]{padding-top:var(--space-1-5);padding-left:calc(var(--space-2-5) + var(--size-20px))}}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="app-shell"][data-active-view="calendar"] [data-test-skedpal="app-header"]{display:none}')
    );
    assert.ok(css.includes("box-shadow:0 var(--size-12px) var(--size-24px) rgba(var(--color-slate-950-rgb),.26);isolation:isolate}"));
    const headerMainIndex = markup.indexOf('data-test-skedpal="app-header-main"');
    const headerSlotIndex = markup.indexOf('data-test-skedpal="app-header-sidebar-toggle-slot"');
    const toggleIndex = markup.indexOf('data-test-skedpal="sidebar-toggle"');
    const headerNotificationIndex = markup.indexOf('data-test-skedpal="notification-toggle-header"');
    const breadcrumbIndex = markup.indexOf('data-test-skedpal="nav-breadcrumb"');
    assert.ok(
      headerMainIndex !== -1 &&
      headerSlotIndex !== -1 &&
      toggleIndex !== -1 &&
      headerNotificationIndex !== -1 &&
      breadcrumbIndex !== -1
    );
    assert.ok(headerMainIndex < headerSlotIndex);
    assert.ok(headerSlotIndex < toggleIndex);
    assert.ok(toggleIndex < headerNotificationIndex);
    assert.ok(headerNotificationIndex < breadcrumbIndex);
    assert.ok(toggleIndex < breadcrumbIndex);
  });

  it("includes a notification icon to the right of the sidebar brand", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(markup.includes('data-test-skedpal="notification-toggle"'));
    assert.ok(markup.includes('data-test-skedpal="notification-toggle-icon"'));
    assert.ok(markup.includes('data-test-skedpal="notification-toggle-badge"'));
    assert.ok(markup.includes('data-test-skedpal="notification-toggle-badge-count"'));
    assert.ok(markup.includes('data-test-skedpal="notification-toggle-badge-count-header"'));
    assert.strictEqual(markup.match(/class="notification-toggle-badge hidden"/g)?.length, 2);
    const badgeStyle = css.match(/\.notification-toggle-badge\{[^}]+\}/)?.[0];
    assert.match(badgeStyle, /position:absolute;inset-block-start:var\(--size-2px\);inset-inline-end:var\(--size-2px\)/);
    assert.match(badgeStyle, /min-width:var\(--size-12px\);height:var\(--size-12px\)/);
    assert.match(badgeStyle, /border-radius:var\(--radius-ui-pill\);background:var\(--color-red-600\);color:rgb\(var\(--color-white-rgb\)\)/);
    assert.match(badgeStyle, /font-size:calc\(var\(--font-size-tw-10px\) - var\(--size-1px\)\)/);
    assert.match(badgeStyle, /line-height:var\(--size-12px\)/);
    assert.ok(css.includes(".notification-toggle-badge:not(.hidden){display:grid;place-items:center}"));
    assert.ok(css.includes(".notification-toggle-badge__count{translate:0 calc(var(--size-1px) * -0.625)}"));
    assert.match(css, /\.notification-toggle\{[^}]*width:var\(--size-35px\);height:var\(--size-35px\)/);
    assert.ok(css.includes('.notification-toggle[aria-pressed="true"]{background:color-mix(in srgb,var(--color-sky-400) 22%,var(--color-slate-900))'));
    assert.ok(css.includes(".notification-toggle-icon svg{width:var(--size-18px);height:var(--size-18px)}"));
    assert.ok(markup.includes('data-test-skedpal="notifications-view"'));
    assert.ok(markup.includes('data-test-skedpal="notifications-view-header"'));
    assert.ok(markup.includes('data-test-skedpal="notifications-view-title"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-select-all"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-mark-read"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-panel"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-tab-notifications"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-tab-activities"'));
    for (const page of [markup, readProjectFile("pages", "index.html")]) {
      for (const toggleId of ["notification-toggle", "notification-toggle-header"]) {
        const toggleMarkup = page.match(new RegExp(`id="${toggleId}"[^>]+>`))?.[0] || "";
        assert.ok(toggleMarkup.includes('aria-label="Notifications"'));
        assert.ok(toggleMarkup.includes('data-skedpal-tooltip="Notifications"'));
        assert.doesNotMatch(toggleMarkup, /\btitle=|data-skedpal-tooltip-ignore/);
        assert.ok(page.includes(`data-notification-toggle-icon data-test-skedpal="${toggleId}-icon"`));
      }
      const toolbar = page.indexOf('data-test-skedpal="notification-center-toolbar"');
      const tabs = page.indexOf('data-test-skedpal="notification-center-tabs"', toolbar);
      const actions = page.indexOf('data-test-skedpal="notifications-view-actions"', tabs);
      const content = page.indexOf('data-test-skedpal="notification-center-content"', actions);
      assert.ok(toolbar >= 0 && toolbar < tabs && tabs < actions && actions < content);
      assert.ok(page.includes('data-test-skedpal="notification-center-mark-read-label">Mark as read</span>'));
    }
    const brandRowIndex = markup.indexOf('data-test-skedpal="sidebar-brand-row"');
    const brandIndex = markup.indexOf('data-test-skedpal="sidebar-brand"');
    const notificationIndex = markup.indexOf('data-test-skedpal="notification-toggle"');
    const notificationsViewIndex = markup.indexOf('data-test-skedpal="notifications-view"');
    const panelIndex = markup.indexOf('data-test-skedpal="notification-center-panel"');
    assert.ok(
      brandRowIndex !== -1 &&
      brandIndex !== -1 &&
      notificationIndex !== -1 &&
      notificationsViewIndex !== -1 &&
      panelIndex !== -1
    );
    assert.ok(brandRowIndex < brandIndex);
    assert.ok(brandIndex < notificationIndex);
    assert.ok(notificationIndex < notificationsViewIndex);
    assert.ok(notificationsViewIndex < panelIndex);
  });

  it("includes a faded sidebar version label at the bottom", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const pageMarkup = readProjectFile("pages", "index.html");
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(markup.includes('class="sidebar-version"'));
    assert.ok(markup.includes('data-test-skedpal="sidebar-version"'));
    assert.ok(markup.includes('data-test-skedpal="sidebar-version-value"'));
    assert.ok(pageMarkup.includes('class="sidebar-version"'));
    assert.ok(pageMarkup.includes('data-test-skedpal="sidebar-version"'));
    assert.ok(pageMarkup.includes('data-test-skedpal="sidebar-version-value"'));
    assert.match(css, /\.sidebar-version\{margin-top:auto;[^}]*font-size:var\(--font-size-xxs\)[^}]*opacity:\.72/);

    const navIndex = markup.indexOf('class="sidebar-nav"');
    const versionIndex = markup.indexOf('data-test-skedpal="sidebar-version"');
    const asideEndIndex = markup.indexOf("</aside>");
    assert.ok(navIndex !== -1 && versionIndex !== -1 && asideEndIndex !== -1);
    assert.ok(navIndex < versionIndex);
    assert.ok(versionIndex < asideEndIndex);
  });

  it("puts a compact automatic backup interval above the file and maintenance actions", () => {
    for (const markup of [readProjectFile("pages", "index.html"), readProjectFile("pages", "partials", "app-shell.html")]) {
      const panel = markup.match(/<section [^>]*data-settings-panel="backup">[\s\S]*?<\/section>/)?.[0] || "";
      assert.match(panel, /id="backup-status"[^>]*role="status" aria-live="polite"/);
      assert.match(panel, /data-test-skedpal="backup-automatic-row">[\s\S]*for="backup-interval-days"[\s\S]*class="settings-general-inline-input settings-backup-interval"[\s\S]*id="backup-interval-days" type="number" inputmode="numeric" min="1" step="1"[^>]*aria-describedby="backup-interval-help"[\s\S]*data-test-skedpal="backup-local-row">/);
      assert.match(panel, /data-test-skedpal="backup-local-row">[\s\S]*id="backup-now"[\s\S]*id="backup-restore"[\s\S]*data-test-skedpal="backup-files-row">/);
      assert.match(panel, /data-test-skedpal="backup-files-row">[\s\S]*id="backup-export"[\s\S]*id="backup-import"[\s\S]*data-test-skedpal="backup-cleanup-row">/);
      assert.match(panel, /id="backup-trim"[^>]*aria-describedby="backup-cleanup-description"/);
      assert.match(panel, /id="backup-import-input"\s+type="file"\s+accept="application\/json"/);
    }
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.settings-backup-interval>\.settings-general-number-input\{[^}]*--backup-interval-min-width:calc\(var\(--size-38px\) \+ var\(--size-6px\)\)[^}]*min-inline-size:var\(--backup-interval-min-width\)/);
    assert.ok(css.includes(".settings-backup-interval>.settings-general-number-input{inline-size:auto;field-sizing:content}"));
  });

  it("gives Calendar Sync its own panel with compact account and reminder controls", () => {
    for (const markup of [readProjectFile("pages", "index.html"), readProjectFile("pages", "partials", "app-shell.html")]) {
      const panel = markup.match(/<section [^>]*data-settings-panel="calendar">[\s\S]*?<\/section>/)?.[0];
      assert.ok(panel);
      assert.match(panel, /<header [^>]*>[\s\S]*data-test-skedpal="google-calendar-actions"[\s\S]*<\/header>/);
      assert.ok(panel.includes('class="workspace-panel-heading settings-list-heading"'));
      assert.ok(panel.includes('class="settings-list-add"\n                    data-test-skedpal="google-calendar-connect"'));
      assert.match(panel, /aria-controls="google-calendar-section-content"\s+aria-expanded="true"/);
      assert.match(panel, /<div id="google-calendar-section-content" data-test-skedpal="google-calendar-section-content">/);
      assert.ok(panel.includes('class="settings-property-row calendar-sync-reminder"'));
      assert.ok(panel.includes('class="calendar-sync-list"'));
    }

    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.calendar-sync-columns\s*\{[^}]*grid-template-columns/);
    assert.match(css, /\.calendar-sync-reminder>:is\(select\.field-input:not\(\.sr-only\),\.task-custom-select\)\{min-inline-size:min\(11rem,100%\)/);
    assert.ok(css.includes('.calendar-sync-row-actions .hidden{display:none}'));
    assert.match(css, /\.calendar-sync-column-help\s*\{[^}]*align-items:center[^}]*white-space:nowrap/);
    assert.match(css, /@container \(max-width:30rem\)\s*\{\s*\.calendar-sync-columns--heading\{grid-template-columns:repeat\(3,minmax\(max-content,1fr\)\)\}/);
    assert.ok(css.includes(".calendar-sync-columns--heading>:not(.calendar-sync-column-help){display:none}"));
    assert.ok(css.includes(".calendar-sync-setting-caption{display:block;"));
  });

  it("keeps theme, task colors, and priority colors within one Appearance panel", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    for (const markup of [readProjectFile("pages", "index.html"), readProjectFile("pages", "partials", "app-shell.html")]) {
      const panel = markup.match(/<section [^>]*data-settings-panel="theme">[\s\S]*?<\/section>/)?.[0];
      assert.ok(panel);
      assert.strictEqual((panel.match(/data-test-skedpal="theme-option-swatch"/g) || []).length, 12);
      assert.ok(panel.includes('role="group" aria-label="Browse theme palettes"'));
      assert.ok(panel.indexOf('data-test-skedpal="settings-task-background"') < panel.indexOf('data-test-skedpal="settings-theme-priority-group"'));
      assert.ok(panel.includes('aria-labelledby="appearance-task-colors-title"'));
    }

    assert.match(css, /\[data-test-skedpal="settings-theme-panel"\]\s*\{[^}]*margin-inline:var\(--space-1\)/);
    assert.match(css, /\.settings-theme-grid\s*\{[^}]*repeat\(auto-fit,minmax\(min\(100%,max\(10rem,30%\)\),1fr\)\)/);
  });

  it("shares the task property dropdown trigger style with Settings and Search filters", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.task-form-property-group :is\(\.field-input,\.priority-dropdown__trigger,\.task-guest-picker\),\s*:where\(#settings,#global-search-filters\) :is\(select\.field-input:not\(\.sr-only\),\.task-custom-select__trigger\)\s*\{[^}]*min-height:var\(--size-30px\)[^}]*border-width:0!important/);
    assert.match(css, /:where\(#settings,#global-search-filters\) :is\(select\.field-input:not\(\.sr-only\),\.task-custom-select__trigger\):is\(:hover,:open,\[aria-expanded="true"\]\)\s*\{[^}]*background-color:var\(--task-form-value-hover,var\(--dropdown-hover\)\)/);
    assert.match(css, /:where\(#settings,#global-search-filters\) :is\(select\.field-input:not\(\.sr-only\),\.task-custom-select__trigger\):focus-within\s*\{[^}]*background-color:var\(--task-form-value-hover,var\(--dropdown-hover\)\)/);
    assert.match(css, /\.settings-property-row>:is\(select\.field-input:not\(\.sr-only\),\.task-custom-select\)\s*\{[^}]*width:fit-content/);
  });

  it("shares the compact Settings switch and its full click area", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.settings-switch__control\{[^}]*width:var\(--size-38px\);height:var\(--size-24px\)/);
    assert.match(css, /\.settings-switch__input\{[^}]*width:100%;height:100%/);
    assert.match(css, /\.settings-switch__track\{[^}]*width:var\(--size-30px\);height:var\(--size-16px\)/);
    assert.match(css, /\.settings-switch__thumb\{[^}]*width:var\(--size-12px\);height:var\(--size-12px\)/);
    assert.match(css, /\.settings-switch__input:focus-visible\+\.settings-switch__track\{outline:var\(--size-2px\) solid var\(--color-sky-400\)/);
  });

  it("groups feedback controls with one-off notifications", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('data-test-skedpal="settings-feedback-notifications"'));
    assert.ok(markup.includes('class="settings-general-card__header" data-test-skedpal="animations-header"'));
    assert.ok(markup.includes('aria-labelledby="general-feedback-title"'));
    assert.ok(markup.includes('class="settings-general-switch-list" data-test-skedpal="sound-animations-controls"'));
    assert.ok(markup.includes('data-test-skedpal="task-completion-sound-enabled-control"'));
    assert.ok(markup.includes('data-test-skedpal="animations-enabled-control"'));
    assert.match(markup, /data-test-skedpal="sound-animations-controls">[\s\S]*?data-test-skedpal="stale-one-off-task-days-label"[\s\S]*?<\/div>\s*<\/div>\s*<\/section>/);
    assert.ok(markup.includes('data-test-skedpal="stale-one-off-task-days-input-row"'));
    assert.ok(css.includes(".settings-switch-list{display:grid;gap:var(--space-0-75);width:100%}"));
    assert.ok(css.includes("@media (min-width:768px){.settings-switch-list{grid-template-columns:repeat(2,minmax(0,1fr))}}"));
    assert.ok(css.includes(".settings-switch-list--stack{grid-template-columns:minmax(0,1fr)}"));
    assert.ok(css.includes(".settings-switch-list--fit{width:fit-content;max-width:100%}"));
    assert.ok(css.includes(".settings-switch--compact{min-height:var(--space-2-25);padding:var(--space-0-45) var(--space-0-65);gap:var(--space-0-75);border-color:rgba(var(--color-slate-700-rgb),.72);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-900-rgb),.72);box-shadow:none}"));
    assert.ok(
      css.includes(
        ".settings-switch__input:checked+.settings-switch__track{background:rgba(var(--color-lime-400-rgb),.34)}"
      )
    );
    assert.ok(
      css.includes(
        ".settings-switch__input:checked+.settings-switch__track .settings-switch__thumb{transform:translateX(var(--size-14px));background:var(--color-lime-400)}"
      )
    );
  });
});
