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

describe("animation styles", () => {
  it("keeps lightweight notification, modal, and view animations in the source stylesheet", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes("@keyframes notificationCenterIn"));
    assert.ok(css.includes("@keyframes taskDropSettleFlash"));
    assert.ok(!css.includes("@keyframes taskTitleInlineEditIn"));
    const dropSettleKeyframes = css
      .split("\n")
      .find((line) => line.startsWith("@keyframes taskDropSettleFlash")) || "";
    assert.ok(dropSettleKeyframes.includes("box-shadow:"));
    assert.ok(!dropSettleKeyframes.includes("transform:"));
    assert.ok(css.includes("@keyframes taskReorderMarkerLineIn"));
    assert.ok(css.includes("@keyframes taskReorderMarkerDotIn"));
    assert.ok(css.includes("@keyframes appViewIn"));
    assert.ok(css.includes(".calendar-event-modal__panel{transition:none}"));
    assert.ok(css.includes("@keyframes notificationCenterIn{0%{opacity:0;transform:translateY(-4px) scale(.992)}100%{opacity:1;transform:translateY(0) scale(1)}}"));
    assert.ok(css.includes("@keyframes appViewIn{0%{opacity:0;transform:translateY(6px) scale(.997)}100%{opacity:1;transform:translateY(0) scale(1)}}"));
    assert.ok(css.includes(".task-card-shell--drop-settle [data-test-skedpal=\"task-card-surface\"]{animation:taskDropSettleFlash .52s ease-out}"));
    assert.ok(!css.includes("animation:taskTitleInlineEditIn"));
    assert.ok(css.includes("animation:taskReorderMarkerLineIn .3s ease-out"));
    assert.ok(css.includes("animation:taskReorderMarkerDotIn .3s ease-out"));
    assert.ok(css.includes(".view:not(.hidden){animation:appViewIn"));
    assert.ok(css.includes('.view[data-view-animation="none"]:not(.hidden){animation:none}'));
    assert.ok(css.includes('.view[data-view-animation="calendar-from-zoom"]:not(.hidden){animation-name:calendarFromZoomIn}'));
    assert.ok(css.includes("@keyframes calendarFromZoomIn{from{opacity:.7}to{opacity:1}}"));
    assert.ok(!css.includes('[data-test-skedpal="app-shell"][data-active-view="calendar"] [data-test-skedpal="calendar-view"]:not(.hidden){animation:none}'));
    assert.ok(css.includes(".notification-center{"));
    assert.ok(css.includes(".sidebar-fav-group-list,.sidebar-fav-sub-list{"));
    assert.ok(css.includes(".sidebar-fav-group-chevron{transition:opacity var(--motion-fast) ease,transform var(--motion-slow) ease-in-out}"));
    assert.match(css, /\.sidebar-fav-sub-chevron\{[^}]*transition:transform var\(--motion-slow\) ease-in-out/);
    assert.ok(css.includes(".sidebar-fav-group-header:is(:hover,:focus-visible,.is-collapsed) .sidebar-fav-group-chevron,.sidebar-fav-item:is(:hover,:focus-visible,.is-collapsed) .sidebar-fav-sub-toggle{opacity:1}"));
  });

  it("shows quick-added tasks without an entrance animation", () => {
    for (const stylesheet of ["tailwind.input.css", "tailwind.css"]) {
      const css = readProjectFile("styles", stylesheet);
      assert.doesNotMatch(css, /taskQuickAddIn|\.task-card-shell--quick-add/);
    }
  });

  it("disables the added UI animations when reduced motion is requested", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(':root[data-animations-enabled="false"]{--motion-fast:0s;--motion-disclosure:0s;--motion-base:0s;--motion-ui:0s;--motion-medium:0s;--motion-slow:0s;--motion-modal-open:0s;--motion-modal-close:0s}'));
    assert.ok(css.includes(':root[data-animations-enabled="false"] *,:root[data-animations-enabled="false"] :before,:root[data-animations-enabled="false"] :after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important;scroll-behavior:auto!important}'));
    assert.ok(css.includes("@media (prefers-reduced-motion: reduce){"));
    assert.ok(css.includes(".task-modal > :is(.task-modal__panel,.global-search-panel,.notes-focus-panel:where([data-notes-expanded])),"));
    assert.ok(css.includes("dialog:modal,"));
    assert.ok(css.includes(".notification-center,"));
    assert.ok(css.includes(".view,"));
    assert.ok(css.includes("animation:none"));
  });

  it("shows task and calendar completion without a bounce, pop, ripple, or card outline", () => {
    for (const stylesheet of ["tailwind.input.css", "tailwind.css"]) {
      const css = readProjectFile("styles", stylesheet);
      const completedCards = css.match(/\.(?:task-card|calendar-event)--completed[^{,]*\{[^}]*\}/g) || [];

      assert.doesNotMatch(css, /taskComplete(?:CardSettle|CheckPop|Ripple)/);
      assert.match(css, /\.task-title-text--completed\{[^}]*text-decoration:line-through;text-decoration-color:var\(--color-slate-400\);text-decoration-thickness:var\(--size-1px\)/);
      assert.match(css, /\.calendar-event-title--completed\{[^}]*text-decoration:line-through;text-decoration-color:var\(--color-slate-400\);text-decoration-thickness:var\(--size-1px\)/);
      assert.match(css, /\.task-complete-btn--checked\{/);
      assert.match(css, /\.calendar-event-complete--checked\{/);
      assert.doesNotMatch(completedCards.join("\n"), /\b(?:animation|transform|border[\w-]*|outline[\w-]*|box-shadow):/);
    }
  });

  it("highlights TimeMap customization without moving its button", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const highlight = css.match(/\.task-timemap-override-btn:hover,\.task-timemap-override-btn:focus-visible\{([^}]+)\}/)?.[1] || "";
    assert.match(highlight, /background:/);
    assert.doesNotMatch(highlight, /\b(?:transform|translate):/);
  });

  it("slides dialog panels up by 15 percent with the MicroModal demo easing", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.task-modal > :is\(\.task-modal__panel,\.global-search-panel,\.notes-focus-panel:where\(\[data-notes-expanded\]\)\),dialog:modal\{\s*--modal-start-opacity:0;\s*--modal-start-offset:15%;\s*animation:modalPanelIn var\(--motion-modal-open\) cubic-bezier\(0,0,\.2,1\)\s*\}/);
    assert.ok(css.includes("#task-form-wrap{--motion-modal-open:var(--motion-ui)}"));
    assert.ok(css.includes("@keyframes modalPanelIn{from{opacity:var(--modal-start-opacity);translate:0 var(--modal-start-offset)}to{opacity:1;translate:0 0}}"));
    assert.doesNotMatch(css, /modalOverlayFadeIn|calendarModalIn|taskModalPanelIn|repeatModalPanelIn/);
    assert.ok(css.includes('.task-modal[data-task-form-skip-open-animation="true"] > .task-modal__panel,'));
    assert.ok(css.includes('.task-modal[data-repeat-complete-skip-open-animation="true"] > .repeat-complete-panel,'));
    assert.ok(css.includes('.date-picker-modal[data-date-picker-skip-open-animation="true"] > .date-picker-panel{animation:none}'));
  });

  it("fades in the backdrop for dialogs while keeping floating panels clear", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.task-modal\[role="dialog"\]:is\(\[data-skedpal-modal-active\],\[data-skedpal-modal-suspended\],\[data-skedpal-modal-closing\]\):not\(\.calendar-event-modal-overlay,\.task-modal--floating\)::before\{[^}]*pointer-events:none;background-color:rgba\(var\(--color-black-rgb\),\.48\);\s*animation:modalBackdropIn var\(--motion-modal-open\) cubic-bezier\(0,0,\.2,1\)\s*\}/);
    assert.ok(css.includes("@keyframes modalBackdropIn{from{opacity:0}to{opacity:1}}"));
    assert.ok(css.includes(':root:has(.task-modal[role="dialog"][data-skedpal-modal-suspended]:not(.calendar-event-modal-overlay,.task-modal--floating)) .task-modal[data-skedpal-modal-active]::before{animation-duration:0s}'));
  });

  it("fades a dismissing dialog in place while keeping it inert", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /display:flex;interactivity:inert;\s*animation:modalFadeOut var\(--motion-modal-close\) ease-in-out both/);
    assert.match(css, /\[data-skedpal-modal-closing\]:is\(\.hidden,\[hidden\]\)::before\{animation:none\}/);
    assert.match(css, /\[data-skedpal-modal-closing\]:is\(\.hidden,\[hidden\]\) > :is\(\.task-modal__panel,\.global-search-panel\)\{\s*animation:none\s*\}/);
    assert.match(css, /@keyframes modalFadeOut\{from\{display:flex;opacity:1\}to\{display:none;opacity:0\}\}/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)\{\s*:root\{[^}]*\}\s*\.task-modal\[data-skedpal-modal-closing\]\{--motion-modal-close:0s\}/);
  });

  it("gives expanded Notes a short entrance without the full-height slide", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.match(css, /\.notes-focus-dialog\{--motion-modal-open:var\(--motion-medium\)\}/);
    assert.match(css, /\.notes-focus-dialog>\.notes-focus-panel\[data-notes-expanded\]\{\s*--modal-start-opacity:\.9;--modal-start-offset:var\(--size-6px\);/);
  });

  it("uses the short, opaque dialog handoff motion for the task editor from any view", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.task-modal:where\(#task-form-wrap,\[data-skedpal-modal-handoff\]\) > :is\(\.task-modal__panel,\.global-search-panel\),\s*dialog:modal:where\(\[data-skedpal-modal-handoff\]\)\{\s*--modal-start-opacity:1;\s*--modal-start-offset:var\(--size-2px\);\s*animation-duration:var\(--motion-fast\)\s*\}/);
  });

  it("keeps shared task modal and native dialog backdrops clear", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.task-modal\{[^}]*background:transparent;backdrop-filter:none\}/);
    assert.match(css, /dialog::backdrop\{background:transparent;backdrop-filter:none;pointer-events:auto\}/);
    assert.doesNotMatch(css, /::backdrop\{[^}]*backdrop-filter:blur\(/);
  });

  it("styles calendar event delete as a flat control using the event foreground", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const deleteStyle = css.match(/\.calendar-event-delete\{([^}]+)\}/)?.[1] || "";

    assert.match(deleteStyle, /width:var\(--size-20px\);height:var\(--size-20px\)/);
    assert.match(deleteStyle, /border-radius:var\(--radius-ui-sm\);border:0;background:transparent;color:inherit;opacity:0;pointer-events:none/);
    assert.doesNotMatch(deleteStyle, /box-shadow|--color-red-/);
    assert.ok(css.includes(".calendar-event:is(:hover,:focus-within) .calendar-event-delete{opacity:.78;pointer-events:auto}"));
    assert.ok(css.includes(".calendar-event .calendar-event-delete:is(:hover,:focus-visible){opacity:1;background:color-mix(in srgb,currentColor 12%,transparent)}"));
    assert.ok(css.includes(".calendar-event-delete:focus-visible{outline:var(--size-1px) solid currentColor;"));
    assert.ok(css.includes("@media (hover: none){.calendar-event-delete{opacity:1;pointer-events:auto}}"));
  });

  it("uses a shared selection fill for calendar events and task cards", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const selectedRule = css.match(/\.calendar-event--selected\{[^}]+\}/)?.[0] || "";

    assert.match(selectedRule, /background-color:var\(--card-selection-fill\)!important/);
    assert.match(css, /\.calendar-event,\.task-card-surface\{\s*--card-selection-base:rgb\(var\(--color-white-rgb\)\);\s*--card-selection-tint:48%;\s*--card-selection-fill:color-mix\(in srgb,var\(--calendar-event-accent-color,var\(--task-card-accent-color,var\(--color-sky-400\)\)\) var\(--card-selection-tint\),var\(--card-selection-base\)\)/);
    assert.match(css, /:root\[data-theme-mode="dark"\] :is\(\.calendar-event:not\(\.calendar-event--external\),\.task-card-surface\)\{\s*--card-selection-base:var\(--color-slate-950\);\s*--card-selection-tint:38%/);
    assert.doesNotMatch(selectedRule, /\b(?:border[\w-]*|transform|padding[\w-]*|inset[\w-]*):/);
    assert.doesNotMatch(css, /(?:^|\n)\.calendar-event--selected::(?:before|after)\{/);
    assert.match(css, /:root\[data-theme-mode="dark"\] \.calendar-event--selected:not\(\.calendar-event--external\)\{\s*--calendar-selection-ink:var\(--color-white-rgb\)/);
    assert.match(css, /\.calendar-event--selected>\.calendar-event-complete:not\(\[data-calendar-event-completion-blocked\]\)\{color:rgb\(var\(--calendar-selection-ink\)\)/);
    assert.match(css, /\.calendar-event--selected>\.calendar-event-complete:not\(\[data-calendar-event-completion-blocked\]\):is\(:hover,:focus-visible,\.calendar-event-complete--checked\)\{background:rgba\(var\(--calendar-selection-ink\),\.12\)/);
    assert.match(css, /\.calendar-day-col>\.calendar-event:not\(\.calendar-event--draft\),\s*\.calendar-day-col>\.calendar-event--grouped-joined\{border-block-width:var\(--size-2px\);background-clip:padding-box\}/);
    assert.doesNotMatch(css, /(?:\.calendar-event--pinned|\[data-event-pinned="true"\])[^{}]*\{[^}]*(?:background-image:linear-gradient|box-shadow:inset)/);
  });

  it("shows a labeled pin when a timed calendar card has room", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.calendar-day-col>\.calendar-event--pinned\{container:calendar-pinned-event \/ inline-size\}/);
    assert.match(css, /\.calendar-event-pin-label\{display:none/);
    assert.match(css, /@container calendar-pinned-event \(min-width:14rem\)\{\s*\.calendar-event-pin-ribbon--active\{width:var\(--size-60px\)\}[\s\S]*?\.calendar-event-pin-label\{display:block\}/);
    assert.doesNotMatch(css, /\.calendar-event--pinned::before/);
    assert.doesNotMatch(css, /\.calendar-event[^{}]*\{[^}]*background-size:\s*var\(--size-3px\)\s+100%/);
    assert.doesNotMatch(css, /\.calendar-event[^{}]*\{[^}]*inset\s+var\(--size-3px\)\s+0\s+0/);
  });

  it("uses compact control spacing and word wrapping in narrow stacked task cards", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(css.includes(".calendar-day-col>.calendar-event--task.calendar-event--pinned{container-name:calendar-task-event calendar-pinned-event}"));
    assert.match(css, /@container calendar-task-event \(width < 14rem\)\{\s*\.calendar-day-col>\.calendar-event--task:not\(\.calendar-event--inline-task\)>\.calendar-event-title\{\s*display:-webkit-box;padding-inline-end:var\(--size-20px\);word-break:normal;-webkit-line-clamp:2/u);
    assert.match(css, /\.calendar-event-title-main\{\s*display:inline;overflow:visible;word-break:inherit/u);
    assert.ok(css.includes(".calendar-day-col>.calendar-event--task:not(.calendar-event--inline-task)>.calendar-event-time{padding-inline-end:0;white-space:nowrap}"));
  });

  it("keeps active pin badges opaque on patterned calendar cards", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /\.calendar-event\[data-calendar-pattern\] \.calendar-event-pin-ribbon--active\{\s*background:var\(--color-slate-950\)/);
    assert.match(css, /\.calendar-event\[data-calendar-pattern\] \.calendar-event-pin-ribbon--active:is\(:hover,:focus-within\)\{background:var\(--color-slate-800\)/);
    assert.match(css, /\.calendar-event\[data-calendar-pattern\] \.calendar-event-pin--active\{color:var\(--color-slate-100\)\}/);
  });

  it("styles Calendar task titles with links while keeping selection colors", () => {
    const css = readProjectFile("styles", "tailwind.css");
    assert.match(css, /\.calendar-event-title-link-text\{[^}]*text-decoration:none\}/);
    assert.match(css, /\.calendar-event--task \.calendar-event-title-link-text\{[^}]*color:var\(--color-lime-300\);text-decoration:underline/);
    assert.match(css, /:where\(:root\[data-theme-mode=light\]\) \.calendar-event--task \.calendar-event-title-link-text\{color:var\(--color-green-800\);text-decoration-color:currentColor\}/);
    assert.match(css, /:where\(:root\[data-theme-mode=light\]\) \.calendar-event--task \.calendar-event-title-link-text:hover\{text-decoration-thickness:var\(--size-2px\)\}/);
    assert.match(css, /\.calendar-event--selected\.calendar-event :is\([^)]*\.calendar-event-title-link-text[^)]*\)\{color:rgb\(var\(--calendar-selection-ink\)\);text-decoration-color:currentColor\}/);
  });

  it("keeps resting calendar events flat in light mode", () => {
    const css = readProjectFile("styles", "tailwind.css");

    assert.match(css, /:root\[data-theme-mode=light\] \.calendar-event:not\(\.calendar-event--dragging\)\{box-shadow:none\}/);
    assert.match(css, /\.calendar-event--grouped\{box-shadow:0 var\(--size-2px\) var\(--size-6px\)/);
  });

  it("keeps calendar event cursors clear for click and drag states", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".calendar-event{"));
    assert.ok(css.includes("border-radius:var(--radius-ui-sm);background:var(--color-slate-800)"));
    assert.ok(css.includes("cursor:pointer;user-select:none;touch-action:none"));
    assert.ok(css.includes(".calendar-event-resize-handle{position:absolute;left:0;right:0;bottom:0;height:var(--size-10px);border-radius:0;background:transparent;cursor:ns-resize;opacity:0;visibility:visible;pointer-events:auto}"));
    assert.ok(css.includes(".calendar-event--dragging{cursor:all-scroll!important;opacity:.88;z-index:calc(var(--z-toolbar) + 4);"));
    assert.ok(css.includes(".calendar-event--dragging *{cursor:all-scroll!important}"));
    assert.ok(css.includes(".calendar-event--resizing{cursor:ns-resize;z-index:var(--z-drag);will-change:height}"));
    assert.ok(css.includes(".calendar-drag-edge-indicator{position:fixed;z-index:calc(var(--z-toolbar) + 5);pointer-events:none;"));
    assert.ok(css.includes('[data-test-skedpal="calendar-grid"] .calendar-event--dragging .calendar-event-time{display:flex!important;white-space:nowrap}'));
    assert.ok(css.includes(".calendar-event--external{"));
    assert.ok(css.includes(".calendar-event,.task-card-surface{--calendar-event-tint:8%}"));
    assert.ok(css.includes(':root[data-theme-mode="dark"] :is(.calendar-event,.task-card-surface){--calendar-event-tint:20%}'));
    assert.match(css, /\.calendar-day-col>\.calendar-event:not\([^)]*\),\s*\.calendar-day-col>\.calendar-event--grouped-joined\{border-block-width:var\(--size-2px\);background-clip:padding-box\}/);
    assert.ok(css.includes(".calendar-event--google-color{filter:none}"));
    const darkGooglePastRule = [
      ':where(:root[data-theme-mode="dark"]) .calendar-event--past:where(.calendar-event--google-color){',
      "  --calendar-event-past-google-fill:color-mix(in srgb,var(--calendar-event-accent-color),var(--calendar-google-dark-surface));",
      "  background-color:var(--calendar-event-past-google-fill)!important;",
      "  color:var(--calendar-google-dark-text);",
      "  filter:none;",
      "}"
    ].join("\n");
    assert.ok(css.replaceAll("\r\n", "\n").includes(darkGooglePastRule));
    assert.match(css, /calendar-event--google-color:not\(\.calendar-event--selected\)\)\s+:is\(\.calendar-event-title,\.calendar-event-time\)\{opacity:\.5\}/);
    assert.ok(css.includes(".calendar-event--all-day.calendar-event--collapsed.calendar-event--google-color{opacity:1}"));
    assert.match(css, /\.calendar-event--external\{[^}]*background-color:var\(--color-slate-800\)/);
    assert.match(css, /\.calendar-event--draft\{[^}]*background-color:var\(--color-slate-800\)/);
    assert.ok(css.includes(".calendar-now-indicator{position:absolute;z-index:2;"));
    assert.ok(css.includes('[data-test-skedpal="calendar-now-indicator"]{scroll-margin-top:calc(var(--calendar-toolbar-height,var(--size-60px)) + min(25vh,var(--calendar-hour-height) * 2.5))}'));
    assert.match(css, /\.calendar-now-line\{[^}]*inset-inline:0;height:var\(--size-1px\)/);
    assert.match(css, /\.calendar-time-col\{position:relative;/);
    assert.match(css, /\.calendar-now-time\{[^}]*top:clamp\([^}]*var\(--calendar-now-offset\)[^}]*transform:translateY\(-50%\)/);
    assert.ok(css.includes(".calendar-event--past,.calendar-event--future-start{filter:saturate(.72) brightness(.78)}"));
    assert.ok(!css.includes(".calendar-event--past{opacity:"));
    assert.ok(!css.includes(".calendar-event--future-start{opacity:"));
    assert.ok(css.includes("color:var(--calendar-event-foreground,var(--color-amber-300));cursor:pointer;touch-action:none"));
  });

  it("uses stronger light-mode task fills and fades past calendar events", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /:where\(:root\[data-theme-mode="light"\]\) \.calendar-event--task\{--calendar-event-tint:32%\}/);
    assert.match(css, /:where\(:root\[data-theme-mode="light"\]\) \.calendar-event--past:not\(\.calendar-event--selected\)\{\s*--calendar-event-tint:8%;\s*filter:none;/);
    assert.match(css, /:where\(:root\[data-theme-mode="light"\]\) \.calendar-event--past:where\(\.calendar-event--google-color\):not\(\.calendar-event--selected\)\{\s*background-color:color-mix\(in srgb,var\(--calendar-event-accent-color\) 36%,var\(--color-slate-800\)\)!important;/);
    assert.match(css, /:where\(:root\[data-theme-mode="light"\]\) \.calendar-event--past:not\(\.calendar-event--selected\)\s+:is\(\.calendar-event-title,\.calendar-event-title-link-text,\.calendar-event-time\)\{color:var\(--color-slate-500\)\}/);
  });

  it("keeps reminder alert task cards from blinking", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".task-card--reminder-alert{border-radius:var(--radius-ui-sm)}"));
    assert.ok(!css.includes("reminderCardPulse"));
    assert.ok(!css.includes(".task-card--reminder-alert{border-radius:var(--radius-ui-sm);animation"));
  });

  it("does not keep task drag handles visible from focused child controls", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-drag-handle,.task-drag-handle:hover:not(:where([data-task-hover-suppressed] *)),.task-drag-handle:focus-visible"));
    assert.ok(!css.includes(".task-card-shell:focus-within .task-drag-handle"));
  });

  it("keeps dragged task text subdued during Sortable drag feedback", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes("z-index:calc(var(--z-modal) + 3);transform-origin:left center;animation:taskReorderMarkerLineIn .3s ease-out"));
    assert.ok(css.includes("z-index:calc(var(--z-modal) + 4);animation:taskReorderMarkerDotIn .3s ease-out"));
    assert.ok(css.includes(".task-card-shell.sortable-ghost,.task-card-shell.sortable-chosen,.task-card-shell.sortable-drag{box-shadow:none!important;outline:none!important}"));
    assert.ok(css.includes(".task-card-shell.sortable-drag{z-index:var(--z-modal);opacity:.68!important"));
    assert.ok(css.includes("background:linear-gradient(180deg,rgba(var(--color-slate-700-rgb),.28),rgba(var(--color-slate-800-rgb),.24))"));
    assert.ok(css.includes(".task-card-shell.sortable-drag .task-title-cluster,.task-card-shell.sortable-drag .task-summary-row{opacity:.16}"));
  });

  it("does not keep task hover controls highlighted from focused child controls", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-complete-btn,.task-complete-btn:focus-visible"));
    assert.ok(css.includes(".task-card-shell:hover:not(:where([data-task-hover-suppressed] *)) .task-collapse-btn,.task-collapse-btn:focus-visible"));
    assert.ok(css.includes('[data-test-skedpal="task-duration"]{align-items:center;justify-content:center;width:var(--size-35px);min-width:var(--size-35px);height:var(--size-26px);min-height:var(--size-26px);padding:0;border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-800-rgb),.32);color:rgba(var(--color-slate-300-rgb),.72);line-height:1;opacity:.72;cursor:default;user-select:none;transition:none}'));
    assert.ok(css.includes('.task-card-shell:is(:hover:not(:where([data-task-hover-suppressed] *)),.sortable-selected) [data-test-skedpal="task-duration"]{'));
    assert.ok(!css.includes(".task-card-shell:focus-within .task-complete-btn"));
    assert.ok(!css.includes(".task-card-shell:focus-within .task-collapse-btn"));
    assert.ok(!css.includes('.task-card-shell:focus-within [data-test-skedpal="task-duration"]'));
  });

  it("does not keep section header action strips visible from focused child controls", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".title-hover-group:hover:not(:where([data-task-hover-suppressed] *)) .title-actions{opacity:1;pointer-events:auto}"));
    assert.ok(css.includes(".title-hover-group:has(.title-actions :focus-visible) .title-actions{opacity:1;pointer-events:auto}"));
    assert.ok(!css.includes(".title-hover-group:focus-within .title-actions"));
    assert.ok(!css.includes(".section-title-row:focus-within [data-test-skedpal=\"section-drag-handle\"]"));
    assert.ok(!css.includes(".subsection-title-row:focus-within [data-test-skedpal=\"subsection-drag-handle\"]"));
  });

  it("keeps settings list actions stationary on hover", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const actionHover = css.match(/:is\(\.settings-list-add,\.settings-list-action\):hover\{([^}]+)\}/)?.[1] || "";
    assert.match(actionHover, /background/);
    assert.doesNotMatch(actionHover, /transform|translate/);
  });

  it("keeps week calendar event titles inset from the left border", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.match(css, /^\.calendar-event\{[^}]*border-radius:var\(--radius-ui-block\)/m);
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event{--calendar-event-block-padding:var(--space-0-35);padding:var(--calendar-event-block-padding) var(--size-8px)}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event{--calendar-event-block-padding:var(--size-4px);padding:var(--calendar-event-block-padding) var(--size-6px) var(--calendar-event-block-padding) var(--size-8px);box-shadow:0 8px 18px rgba(var(--color-black-rgb),.14)}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--task .calendar-event-title,'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--task .calendar-event-time{padding-left:calc(var(--size-20px) + var(--space-0-45));padding-right:0}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--external .calendar-event-title{padding-left:calc(var(--size-4px) + var(--space-0-35));padding-right:0}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--external .calendar-event-title{padding-left:calc(var(--size-10px) + var(--size-4px));padding-right:0}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="day"] .calendar-event--external .calendar-event-title,'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="three"] .calendar-event--external .calendar-event-title{padding-left:calc(var(--size-20px) + var(--space-0-15) - var(--size-12px) - var(--space-0-35))}'));
    assert.ok(css.includes('.calendar-event{position:absolute;z-index:1;'));
    assert.ok(css.includes("--calendar-event-block-padding:var(--size-6px);padding:var(--calendar-event-block-padding) var(--size-8px)"));
    assert.ok(css.includes(".calendar-event-complete{position:absolute;top:calc(var(--calendar-event-block-padding) + (var(--font-size-xs) * var(--line-height-snug) + var(--size-3px)) / 2);translate:0 -50%"));
    assert.match(css, /\.calendar-event--inline-task>:is\(\.calendar-event-complete,[^)]+\)\{top:calc\(50% \+ var\(--calendar-inline-icon-offset\)\)/);
    assert.ok(css.includes(".calendar-event-complete__icon{display:inline-flex;align-items:center;justify-content:center;transition:opacity var(--motion-base) ease}"));
    assert.ok(!css.includes(".calendar-event-complete__icon--hover{position:absolute;inset:0;opacity:0;transform:scale(.72)}"));
  });

  it("keeps the blocked completion control clickable and reveals its icon on hover or focus", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    const blocked = ".calendar-event-complete[data-calendar-event-completion-blocked]";
    const active = `.calendar-event:is(:hover,:focus-within) ${blocked}`;
    assert.ok(css.includes(`.calendar-event ${blocked}{cursor:pointer;opacity:.35;pointer-events:auto;`));
    assert.ok(css.includes(`${active} .calendar-event-complete__icon--default{opacity:0}`));
    assert.ok(css.includes(`${active} .calendar-event-complete__icon--hover{opacity:1}`));
    assert.ok(css.includes(`${active}{opacity:.85;color:var(--color-slate-300);border-color:transparent;background:transparent}`));
  });
});
