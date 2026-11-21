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
  it("reveals the task calendar jump button when the task card is hovered", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".task-card-shell:hover .task-summary-calendar,\n.task-card-shell:focus-within .task-summary-calendar,\n.task-summary-row:hover .task-summary-calendar,\n.task-summary-row:focus-within .task-summary-calendar{opacity:1;pointer-events:auto}")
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

  it("vertically aligns collapsed calendar-chip title icons", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".calendar-event--all-day.calendar-event--collapsed .calendar-event-title{display:flex;align-items:center;min-width:0;flex:1 1 auto;padding-right:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;-webkit-line-clamp:unset}")
    );
    assert.ok(
      css.includes(".calendar-event--all-day.calendar-event--collapsed .calendar-event-title-main{display:inline-flex;align-items:center;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;-webkit-line-clamp:unset}")
    );
  });

  it("switches the sidebar into overlay mode below the wide-layout breakpoint", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes("@media (max-width:95.9375rem){")
    );
    assert.ok(
      css.includes(".sidebar{position:fixed;left:0;top:0;z-index:var(--z-modal);height:100dvh;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;transform:translate3d(-100%,0,0);will-change:transform;backface-visibility:hidden;contain:paint}")
    );
    assert.ok(
      css.includes(".sidebar-backdrop{display:block;position:fixed;inset:0;background:rgba(var(--color-slate-980-rgb), .78);z-index:calc(var(--z-modal) - 1);opacity:0;visibility:hidden;pointer-events:none;transition:opacity var(--motion-base) ease,visibility 0s linear var(--motion-base);will-change:opacity}")
    );
    assert.ok(
      css.includes('.app-shell[data-sidebar-expanded="true"] .sidebar-backdrop{opacity:1;visibility:visible;pointer-events:auto;transition-delay:0s}')
    );
    assert.ok(
      css.includes("@media (min-width:96rem){.notification-banner{left:var(--space-1);width:calc(var(--app-sidebar-width) - var(--space-2));min-width:0;max-width:calc(var(--app-sidebar-width) - var(--space-2))}}")
    );
    assert.ok(
      css.includes("padding:var(--space-0-85) var(--space-1);border-radius:var(--radius-ui-sm);border:0;background:rgba(var(--color-slate-800-rgb), .95);")
    );
    assert.ok(
      css.includes(".notification-banner__undo,.notification-center__activity-undo{border:var(--size-1px) solid var(--color-slate-700);")
    );
    assert.ok(
      css.includes("background:var(--color-slate-900);color:var(--color-lime-300);font-size:var(--font-size-sm);font-weight:var(--font-weight-bold);line-height:1.35;")
    );
    assert.ok(
      css.includes(".notification-banner__undo:hover,.notification-center__activity-undo:hover{background:var(--color-slate-800);color:var(--color-lime-300);")
    );
    assert.ok(
      css.includes(".notification-center__item--activity{display:grid;grid-template-columns:max-content minmax(0,1fr);align-items:center;column-gap:var(--space-0-55);row-gap:0;padding:var(--space-0-55) var(--space-0-75)}")
    );
    assert.ok(
      css.includes(".notification-center__item--activity.notification-center__item--undoable{grid-template-columns:max-content minmax(0,1fr) var(--size-26px);grid-template-areas:\"meta message actions\"}")
    );
    assert.ok(
      css.includes(".notification-center__activity-undo{display:inline-flex;align-items:center;justify-content:center;width:var(--size-26px);height:var(--size-26px);padding:0;")
    );
    assert.ok(
      css.includes(".notification-center__activity-pagination{display:flex;align-items:center;justify-content:flex-end;gap:var(--space-0-45);padding-top:var(--space-0-25)}")
    );
    assert.ok(
      css.includes(".notification-banner__zoom{border:var(--size-1px) solid var(--color-slate-700);")
    );
  });

  it("keeps app modals above the desktop sidebar layer", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const modals = readProjectFile("pages", "partials", "modals.html");
    const appShell = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(
      css.includes(".task-modal--floating{background:transparent;backdrop-filter:none;pointer-events:none}")
    );
    assert.ok(
      css.includes(".task-modal__panel--surface{border:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.82);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));box-shadow:0 28px 72px rgba(var(--color-black-rgb),.52),0 0 0 1px rgba(var(--color-slate-700-rgb),.55)}")
    );
    assert.ok(
      css.includes(".task-reminder-modal{z-index:calc(var(--z-modal) + 5);justify-content:flex-end;align-items:flex-start}")
    );
    assert.ok(
      css.includes(".task-reminder-modal .task-modal__panel{position:relative;width:min(360px,100%);border-radius:var(--radius-ui-sm) 0 0 var(--radius-ui-sm);animation:calendarCreateSlideIn .2s ease-out}")
    );
    assert.ok(
      css.includes(".task-reminder-modal .task-modal__form{padding-bottom:calc(var(--space-4) + var(--space-1));overflow-y:auto}")
    );
    assert.ok(
      css.includes(".task-reminder-modal .task-modal__panel:has(> .task-modal__header) .task-modal__actions{position:absolute;right:0;bottom:0;left:0;z-index:3;margin:0;padding:var(--space-0-75) var(--space-1) var(--space-0-85);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));box-shadow:0 calc(var(--size-1px) * -1) 0 rgba(var(--color-slate-700-rgb),.72),0 -18px 28px rgba(var(--color-slate-900-rgb),.88)}")
    );
    assert.ok(modals.includes('class="task-modal task-modal--floating calendar-create-modal hidden"'));
    assert.ok(
      css.includes(".calendar-create-modal .task-modal__panel{position:relative;width:min(640px,calc(100vw - var(--space-2)));max-height:calc(100vh - var(--space-1));animation:calendarModalIn .12s ease-out}")
    );
    assert.ok(
      css.includes(".calendar-create-modal .task-modal__header{padding:var(--space-1) var(--space-1) var(--space-0-55)}")
    );
    assert.ok(
      css.includes(".calendar-create-modal .task-modal__subtitle{font-size:var(--font-size-sm)}")
    );
    assert.ok(
      css.includes('.calendar-create-modal .task-modal__form{padding-bottom:calc(var(--size-35px) + var(--space-1-5))}')
    );
    assert.ok(
      css.includes(".calendar-create-modal .task-form-grid{grid-template-columns:repeat(6,minmax(0,1fr));column-gap:var(--space-0-6);row-gap:var(--space-0-75);padding-bottom:var(--space-0-75)}")
    );
    assert.ok(
      css.includes('.calendar-create-modal [data-test-skedpal="calendar-create-calendar-field"],.calendar-create-modal [data-test-skedpal="calendar-create-availability-field"]{grid-column:span 3}')
    );
    assert.ok(
      css.includes('.calendar-create-modal [data-test-skedpal="calendar-create-date-field"],.calendar-create-modal [data-test-skedpal="calendar-create-time-field"],.calendar-create-modal [data-test-skedpal="calendar-create-duration-field"]{grid-column:span 2}')
    );
    assert.ok(
      css.includes(".calendar-create-modal .field-input{min-height:34px;padding-top:var(--space-0-5);padding-bottom:var(--space-0-5);font-size:var(--font-size-sm);line-height:var(--line-height-tight)}")
    );
    assert.ok(
      css.includes('.calendar-create-modal input[type="time"].field-input{width:100%;height:34px}')
    );
    assert.ok(
      css.includes(".calendar-create-description-editor{min-height:158px;line-height:var(--line-height-snug);white-space:pre-wrap;overflow:auto}")
    );
    assert.ok(
      css.includes(".calendar-create-description-editor:empty::before{content:attr(data-placeholder);color:var(--color-slate-500)}")
    );
    assert.ok(
      css.includes(".calendar-create-description-editor a{color:var(--color-blue-300);font-weight:var(--font-weight-semibold);text-decoration:underline;text-decoration-thickness:var(--size-1px);text-underline-offset:var(--size-2px)}")
    );
    assert.ok(
      css.includes(".calendar-create-timezone-note{margin:calc(var(--space-0-45) * -1) 0 0;color:var(--color-slate-500);font-size:var(--font-size-xs);line-height:var(--line-height-tight)}")
    );
    assert.ok(
      css.includes(".calendar-create-modal .calendar-guest-picker__input{min-height:var(--size-24px);padding:var(--space-0-2) 0}")
    );
    assert.ok(
      css.includes(".calendar-create-submit-btn{min-width:112px}")
    );
    assert.ok(
      css.includes('.calendar-create-modal .task-modal__panel:has(> .task-modal__header) [data-test-skedpal="calendar-create-actions"]{position:absolute;right:0;bottom:0;left:0;z-index:3;align-items:center;min-height:calc(var(--size-35px) + var(--space-1));margin:0;padding:var(--space-0-65) var(--space-1);border-top:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.82);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));box-shadow:0 calc(var(--size-1px) * -1) 0 rgba(var(--color-slate-700-rgb),.82),0 -18px 26px rgba(var(--color-slate-900-rgb),.84)}')
    );
    assert.ok(modals.includes('class="task-modal task-modal--floating task-reminder-modal hidden"'));
    assert.ok(modals.includes('class="task-modal__panel task-modal__panel--surface task-modal__panel--task" data-test-skedpal="task-reminder-panel"'));
    assert.ok(modals.includes('class="task-modal__actions" data-test-skedpal="task-reminder-actions"'));
    assert.ok(modals.includes('class="task-modal__panel task-modal__panel--surface task-modal__panel--task calendar-event-modal__panel"'));
    assert.ok(modals.includes('class="task-modal__panel task-modal__panel--surface repeat-complete-panel" data-test-skedpal="repeat-complete-panel"'));
    assert.ok(modals.includes('class="task-modal__panel task-modal__panel--surface date-picker-panel" data-test-skedpal="date-picker-panel"'));
    assert.ok(modals.includes('class="task-modal__panel task-modal__panel--surface" data-test-skedpal="subsection-modal-panel"'));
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
    assert.ok(normalizedModals.includes('id="calendar-event-modal-defer-date"\n              type="text"\n              class="calendar-event-modal__defer-input"\n              data-date-picker="true"\n              data-date-picker-hours="true"\n              data-date-picker-manual="true"\n              data-date-picker-default-next-day-when-today="true"\n              data-date-picker-skip-open-animation="true"'));
    assert.ok(normalizedIndexMarkup.includes('id="calendar-event-modal-defer-date"\n              type="text"\n              class="calendar-event-modal__defer-input"\n              data-date-picker="true"\n              data-date-picker-hours="true"\n              data-date-picker-manual="true"\n              data-date-picker-default-next-day-when-today="true"\n              data-date-picker-skip-open-animation="true"'));
    assert.ok(!normalizedModals.includes('data-test-skedpal="calendar-event-modal-pin"'));
    assert.ok(!normalizedIndexMarkup.includes('data-test-skedpal="calendar-event-modal-pin"'));
    assert.ok(normalizedModals.includes('data-test-skedpal="calendar-event-modal-collapse"'));
    assert.ok(normalizedIndexMarkup.includes('data-test-skedpal="calendar-event-modal-collapse"'));
    assert.ok(normalizedModals.includes('data-test-skedpal="calendar-event-modal-duplicate"'));
    assert.ok(normalizedIndexMarkup.includes('data-test-skedpal="calendar-event-modal-duplicate"'));
    assert.ok(normalizedModals.includes('time(s) a week on ANY selected days'));
    assert.ok(normalizedModals.includes('time(s) on EVERY selected day'));
    assert.ok(normalizedIndexMarkup.includes('time(s) a week on ANY selected days'));
    assert.ok(normalizedIndexMarkup.includes('time(s) on EVERY selected day'));
    assert.ok(appShell.includes('class="hidden task-modal__panel task-modal__panel--surface task-modal__panel--task timemap-modal__panel max-h-[85vh] overflow-hidden rounded-xl p-4"'));
    assert.ok(
      css.includes(".sidebar{width:var(--app-sidebar-width);background:linear-gradient(180deg,var(--color-slate-900),var(--color-slate-950));border-right:var(--size-1px) solid var(--color-slate-850);padding:var(--space-1-5) var(--space-1);display:flex;flex-direction:column;gap:var(--space-1-5);box-shadow:var(--shadow-sidebar);position:sticky;top:0;z-index:calc(var(--z-modal) - 2);height:100vh;overflow:visible;isolation:isolate;transition:transform var(--motion-slow) ease}")
    );
  });

  it("keeps bulk edit more actions next to the visible field pills", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".task-bulk-edit-panel__fields{display:flex;align-items:center;gap:var(--space-0-25);order:3;min-width:0;flex:0 1 auto;padding:0;overflow:visible}")
    );
    assert.ok(
      css.includes(".task-bulk-edit-panel__top-actions{display:flex;align-items:center;gap:var(--space-0-35);order:8;flex:0 0 auto;margin-left:auto}")
    );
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
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".date-picker-panel{width:min(920px,100%);max-height:calc(100vh - var(--space-2-5));border-radius:var(--radius-ui-sm);display:flex;flex-direction:column;overflow:hidden}")
    );
    assert.ok(
      css.includes(".date-picker-body{display:grid;flex:1 1 auto;gap:var(--space-0-75);padding:var(--space-0-75) var(--space-0-85) var(--space-0-85);align-items:start;min-height:0;overflow-y:auto}")
    );
    assert.ok(
      css.includes(".date-picker-quick-option{display:flex;align-items:center;justify-content:space-between;gap:var(--space-0-75);min-height:var(--size-30px);padding:var(--space-0-35) var(--space-0-65);border-radius:var(--radius-ui-sm);")
    );
    assert.ok(
      css.includes(".date-picker-footer{display:flex;align-items:center;justify-content:flex-end;gap:var(--space-0-75);flex:0 0 auto;padding:var(--space-0-55) var(--space-1) var(--space-0-75);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));box-shadow:0 calc(var(--size-1px) * -1) 0 rgba(var(--color-slate-700-rgb),.72)}")
    );
  });

  it("uses a dark image viewer backdrop without blur", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-backdrop{background:rgba(var(--color-slate-980-rgb), .82)}")
    );
    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-outer{background:rgba(var(--color-slate-980-rgb), .82);box-shadow:0 28px 96px rgba(var(--color-black-rgb),.52)}")
    );
    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-object{display:block;width:94%!important;height:94%!important;max-width:94%!important;max-height:94%!important;margin:auto;border-radius:var(--radius-ui-sm);object-fit:contain;box-shadow:0 20px 48px rgba(var(--color-black-rgb),.3);transition-duration:0ms!important}")
    );
    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-item,.task-image-viewer-gallery .lg-img-wrap,.task-image-viewer-gallery .lg-image,.task-image-viewer-gallery .lg-inner{transition-duration:80ms!important}")
    );
    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-item.lg-complete.lg-zoomable .lg-dummy-img,.task-image-viewer-gallery .lg-item.lg-complete.lg-zoomable .lg-image{transition:none!important;transition-duration:0ms!important}")
    );
    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-zoomed .lg-current{overflow:auto!important;scrollbar-gutter:stable both-edges}")
    );
    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-zoomed .lg-current .lg-img-wrap{align-items:flex-start!important;justify-content:flex-start!important;overflow:visible!important}")
    );
    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-zoomed .lg-current .lg-object{width:auto!important;height:auto!important;max-width:none!important;max-height:none!important;margin:0}")
    );
    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-toolbar .lg-icon,.task-image-viewer__custom-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;width:40px;height:40px;padding:0;border:var(--size-1px) solid rgba(var(--color-slate-600-rgb),.7)!important;border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-900-rgb),.5)!important;color:var(--color-slate-300)!important;float:none;transition:border-color var(--motion-base) ease,background-color var(--motion-base) ease,color var(--motion-base) ease,transform var(--motion-base) ease}")
    );
    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-next,.task-image-viewer-gallery .lg-prev{width:44px;height:44px;border:var(--size-1px) solid rgba(var(--color-slate-600-rgb),.72);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-800-rgb),.8);color:var(--color-slate-300);padding:0}")
    );
    assert.ok(
      css.includes(".task-image-viewer-gallery .lg-toolbar .lg-icon,.task-image-viewer__custom-btn{width:36px;height:36px;border-radius:var(--radius-ui-sm)}")
    );
    assert.ok(!css.includes(".task-image-viewer-gallery .lg-backdrop{backdrop-filter"));
  });

  it("keeps notes code blocks at the compact corner radius", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes('.task-notes-rich pre{margin:.6rem 0;padding:.75rem 1rem;border:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.9);border-radius:var(--size-6px);')
    );
  });

  it("caps inline task TimeMap selects so long options do not stretch task cards", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".task-details__value{min-width:0;max-width:100%;")
    );
    assert.ok(
      css.includes(".task-timemap-select{width:clamp(var(--size-110px),22ch,var(--size-210px));max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}")
    );
  });

  it("keeps on-hold task cards neutral inside global search results", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes('.global-search-result-task-card.task-card--on-hold [data-test-skedpal="task-card-surface"]{border-color:rgba(var(--color-slate-600-rgb),.72);background-image:none}')
    );
    assert.ok(
      css.includes(".global-search-result-task-card.task-card--on-hold .global-search-result--active{border-color:rgba(var(--color-slate-600-rgb),.82)}")
    );
  });

  it("styles clickable calendar modal detail values as interactive chips", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const modals = readProjectFile("pages", "partials", "modals.html");

    assert.match(
      modals,
      /<div class="calendar-event-modal__title-row" data-test-skedpal="calendar-event-modal-title-row">[\s\S]*id="calendar-event-modal-title"[\s\S]*<\/div>\s*<p\s+id="calendar-event-modal-time"/
    );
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
    assert.ok(
      css.includes(".calendar-event-modal__notes-editor.task-notes-editorjs{min-height:var(--size-70px);padding-left:calc((var(--size-24px) * 2) + var(--space-0-75));border-radius:var(--radius-ui-sm);")
    );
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
      css.includes('.calendar-event-modal__notes-editor.task-notes-editorjs[data-notes-empty="true"]{min-height:var(--size-70px)}')
    );
    assert.ok(
      css.includes('.calendar-event-modal__notes-editor.task-notes-editorjs[data-notes-empty="true"] + .task-notes-section__actions{display:flex}')
    );
    assert.ok(
      css.includes(".calendar-event-modal__detail-value--notes-editor .task-notes-section__actions{top:calc(var(--size-28px) * -1);right:var(--space-0-35)}")
    );
    assert.ok(
      css.includes('.calendar-event-modal__panel:has([data-test-skedpal="calendar-event-modal-notes-expand"][aria-expanded="true"]){position:fixed;top:var(--space-1)!important;left:50%!important;translate:-50% 0;')
    );
    assert.ok(
      css.includes('.calendar-event-modal-overlay:has([data-test-skedpal="calendar-event-modal-notes-expand"][aria-expanded="true"])::before{content:"";position:absolute;inset:0;pointer-events:none;background:rgba(var(--color-slate-950-rgb),.22);backdrop-filter:blur(var(--size-6px))}')
    );
    assert.ok(
      !css.includes(".calendar-event-modal__notes-editor.task-notes-editorjs > .codex-editor .ce-toolbar{transform:")
    );
    assert.ok(
      css.includes(".calendar-event-modal__notes-editor.task-notes-editorjs > .codex-editor .ce-toolbar__actions{right:auto!important;left:calc(((var(--size-24px) * 2) + var(--space-0-75)) * -1)!important}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__notes-editor.task-notes-editorjs .ce-popover,.calendar-event-modal__notes-editor.task-notes-editorjs .ce-conversion-toolbar,.calendar-event-modal__notes-editor.task-notes-editorjs .ce-settings{z-index:calc(var(--z-modal) + 2)!important}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__notes-editor.task-notes-editorjs .ce-popover:not(.ce-popover--inline) > .ce-popover__container{--popover-top:calc(-1 * (var(--offset-from-target) + var(--popover-height,var(--max-height))))}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__title-row{display:flex;align-items:center;gap:var(--space-0-45);min-width:0}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__title-row .task-modal__title{min-width:0;flex:1 1 auto;line-height:var(--line-height-snug);overflow-wrap:anywhere}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__time{align-self:flex-start;margin-top:calc(var(--space-0-35) * -1);font-size:var(--font-size-xs);color:var(--color-slate-400);text-align:left;white-space:nowrap}")
    );
    assert.ok(
      css.includes('.calendar-event-modal__summary:has([data-test-skedpal="calendar-event-modal-complete-btn"]:not([hidden])) .calendar-event-modal__time{margin-left:calc(var(--size-26px) + var(--space-0-45))}')
    );
    assert.ok(
      css.includes("@media (max-width:640px){.calendar-event-modal__time{margin-top:0;white-space:normal}}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__header{position:relative;display:block;padding:calc(var(--space-0-45) + var(--size-35px) + var(--space-0-35) + var(--space-0-85)) var(--space-0-75) var(--space-0-35)}")
    );
    assert.ok(
      css.includes('.calendar-event-modal__header::before{content:"";position:absolute;left:0;right:0;top:calc(var(--space-0-75) + var(--size-35px) + var(--space-0-35));height:var(--size-1px);background:rgba(var(--color-lime-400-rgb),.18);pointer-events:none}')
    );
    assert.ok(
      css.includes(".calendar-event-modal__panel{display:flex;flex-direction:column;width:min(var(--size-520px),calc(100vw - var(--space-2)));max-width:var(--size-520px);max-height:calc(100vh - var(--space-1));overflow:hidden}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:var(--space-0-45) var(--space-0-75) var(--space-0-75);gap:var(--space-0-5)}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__summary{display:flex;flex-direction:column;gap:var(--space-0-35);min-width:0;width:100%}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__actions{position:absolute;top:var(--space-0-75);right:var(--space-0-75);display:flex;align-items:center;gap:var(--space-0-35);margin-top:0}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__toolbar{display:flex;align-items:center;gap:var(--space-0-35);padding:0;border-radius:var(--radius-ui-sm);border:0;background:transparent}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__actions .calendar-event-modal__icon-btn,.calendar-event-modal__actions .modal-close-btn{width:var(--size-35px);height:var(--size-35px)}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__actions .calendar-event-modal__icon-btn svg,.calendar-event-modal__actions .modal-close-icon{width:var(--size-18px);height:var(--size-18px)}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__actions .modal-close-btn{border-radius:var(--radius-ui-sm);border:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.7);background:rgba(var(--color-slate-900-rgb),.45)}")
    );
    assert.ok(
      css.includes(".calendar-event-modal__icon-btn{display:inline-flex;align-items:center;justify-content:center;width:var(--size-26px);height:var(--size-26px);border-radius:var(--radius-ui-sm);border:0;background:transparent;color:var(--color-slate-300);transition:background-color var(--motion-base) ease,color var(--motion-base) ease}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-event-modal-complete-btn"]{position:relative;overflow:visible;border-color:transparent!important;background:transparent;color:var(--color-slate-400);box-shadow:none;opacity:.8}')
    );
    assert.ok(
      css.includes('.task-complete-btn:disabled,[data-test-skedpal="calendar-event-modal-complete-btn"]:disabled{cursor:not-allowed;color:var(--color-slate-500);opacity:.32;pointer-events:auto}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-event-modal-complete-btn"]:hover .task-complete-btn__icon--hover,')
    );
  });

  it("uses a wider desktop notification center panel for task cards", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(".notification-center{position:relative;z-index:1;display:flex;flex-direction:column;gap:var(--space-1);width:100%;min-width:0;max-width:100%;min-height:min(560px,calc(100vh - var(--space-8)));overflow:hidden;padding:var(--space-1);border:0;border-radius:0;background:transparent;box-shadow:none;transform:none;transform-origin:top left;animation:notificationCenterIn var(--motion-base) ease-out;isolation:isolate}")
    );
    assert.ok(
      css.includes("@keyframes notificationCenterIn{0%{opacity:0;transform:translateY(-4px) scale(.992)}100%{opacity:1;transform:translateY(0) scale(1)}}")
    );
    assert.ok(
      css.includes(".notification-view__shell{display:grid;gap:var(--space-1);max-width:var(--size-900px);margin:0 auto;padding-top:var(--space-1)}")
    );
    assert.ok(
      css.includes(".notification-view__header{display:flex;align-items:center;justify-content:space-between;gap:var(--space-1);min-width:0}")
    );
    assert.ok(
      css.includes(".notification-center__tabs{display:inline-grid;grid-template-columns:repeat(2,max-content);align-self:flex-start;gap:var(--space-0-25);width:max-content;max-width:100%;padding:var(--space-0-25);border-radius:var(--size-999px);background:var(--color-slate-850)}")
    );
    assert.ok(
      css.includes(".notification-center__mark-read{display:inline-flex;align-items:center;justify-content:center;gap:var(--space-0-35);flex:0 0 auto;border:var(--size-1px) solid rgba(var(--color-slate-600-rgb),.42);border-radius:var(--size-999px);padding:var(--space-0-45) var(--space-0-75);background:rgba(var(--color-slate-900-rgb),.4);color:var(--color-slate-300);font-size:var(--font-size-xs);font-weight:var(--font-weight-semibold);line-height:1.2;transition:border-color var(--motion-base) ease,background-color var(--motion-base) ease,color var(--motion-base) ease,opacity var(--motion-base) ease}")
    );
    assert.ok(css.includes(".notification-center__mark-read[hidden]{display:none!important}"));
    assert.ok(
      css.includes(".notification-center__tab{border:none;border-radius:var(--size-999px);padding:var(--space-0-45) var(--space-0-75);background:transparent;color:var(--color-slate-400);font-size:var(--font-size-xs);font-weight:var(--font-weight-bold);cursor:pointer;transition:none}")
    );
    assert.ok(
      css.includes(".notification-center .notification-center__unread-dot{display:inline-flex;align-items:center;justify-content:center;flex:0 0 var(--size-14px);width:var(--size-14px);height:var(--size-14px);padding:0;border:var(--size-1px) solid rgba(var(--color-slate-400-rgb),.62)!important;border-radius:var(--size-9999px);background:transparent;box-shadow:none;cursor:pointer;opacity:.88;transition:border-color var(--motion-base) ease,background-color var(--motion-base) ease,opacity var(--motion-base) ease}")
    );
    assert.ok(
      css.includes(".notification-center .notification-center__unread-dot--selected{border-color:rgba(var(--color-lime-400-rgb),.78)!important;background:rgba(var(--color-lime-400-rgb),.36);box-shadow:none;opacity:1}")
    );
    assert.ok(
      css.includes(".notification-center .notification-center__unread-dot--selected:hover,.notification-center .notification-center__unread-dot--selected:focus-visible{background:rgba(var(--color-lime-400-rgb),.44)}")
    );
    assert.ok(
      css.includes(".notification-center__type-icon{display:inline-flex;align-items:center;justify-content:center;flex:0 0 var(--size-26px);width:var(--size-26px);height:var(--size-26px);border:var(--size-1px) solid rgba(var(--color-slate-600-rgb),.5);border-radius:var(--size-9999px);background:rgba(var(--color-slate-950-rgb),.3);color:var(--color-slate-300);box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-white-rgb),.03)}")
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"]{position:relative;display:grid;grid-template-columns:var(--size-26px) minmax(0,1fr);align-items:center;gap:var(--space-0-55);width:100%;min-width:0;max-width:100%}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-unread-dot"]{position:absolute;right:var(--space-0-45);bottom:var(--space-0-45);z-index:2}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-card-shell{width:100%;min-width:0;overflow:hidden;padding-left:0}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-card-surface{position:relative;width:100%;min-width:0;overflow:hidden;padding:var(--space-0-25) var(--space-0-45)!important}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-drag-handle{display:none}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-title-row{display:grid;grid-template-columns:minmax(0,1fr);align-items:center;row-gap:var(--space-0-25);width:100%;min-height:var(--size-26px);overflow:hidden}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-title-cluster{display:flex;align-items:center;justify-self:stretch;max-width:100%;min-width:0;overflow:hidden}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-title-main{flex:1 1 auto;width:auto;max-width:100%;min-height:var(--size-26px);line-height:1}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-title-text{display:inline-flex;align-items:center;min-height:var(--size-26px);line-height:1;transform:none}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] [data-test-skedpal="task-duration"]{height:var(--size-26px);min-height:var(--size-26px);line-height:1}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-card-shell:hover [data-test-skedpal="task-duration"]{background:rgba(var(--color-slate-800-rgb),.32);color:rgba(var(--color-slate-300-rgb),.72);opacity:.72}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-card-shell:hover .task-complete-btn{color:var(--color-slate-400);opacity:.55}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-complete-btn:hover,.notification-center [data-test-skedpal="notification-center-task-row"] .task-complete-btn:focus-visible{background:rgba(var(--color-lime-400-rgb),.1);color:var(--color-lime-300);opacity:.9}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-collapse-btn{opacity:0;pointer-events:none}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-card-shell:hover .task-collapse-btn,.notification-center [data-test-skedpal="notification-center-task-row"] .task-collapse-btn:focus-visible{opacity:.55;pointer-events:auto}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .title-actions{opacity:0;pointer-events:none}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-card-shell:hover .title-actions,.notification-center [data-test-skedpal="notification-center-task-row"] .title-actions:focus-within,.notification-center [data-test-skedpal="notification-center-task-row"] .task-actions-menu-open .title-actions{opacity:1;pointer-events:auto}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-actions-wrap{min-width:0;width:100%;overflow:hidden}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-summary-row{margin-top:0;align-self:center;align-items:center;flex-wrap:nowrap;white-space:nowrap;width:100%;min-width:0;min-height:var(--size-26px);overflow:hidden;padding-right:calc(var(--size-14px) + var(--space-0-7));line-height:1}')
    );
    assert.ok(
      css.includes('.notification-center [data-test-skedpal="notification-center-task-row"] .task-summary-row>span{display:inline-flex;align-items:center;min-width:0;max-width:100%;min-height:var(--size-20px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}')
    );
  });

  it("keeps the split calendar layout within the viewport width", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const indexMarkup = readProjectFile("pages", "index.html");
    const bulkEditPopoversSource = readProjectFile("src", "ui", "tasks", "task-bulk-edit-popovers.js");
    const constantsSource = readProjectFile("src", "ui", "constants.js");

    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split="true"]{display:grid;gap:var(--space-1);align-items:start;min-width:0}')
    );
    assert.ok(css.includes("html{overflow-y:scroll;scrollbar-gutter:stable}"));
    assert.ok(css.includes("body.modal-open{overflow:hidden}"));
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
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split="true"] [data-test-skedpal="tasks-view"],')
    );
    assert.ok(
      css.includes('@media (min-width:768px) and (max-width:1280px){[data-test-skedpal="tasks-calendar-split"][data-split="true"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}')
    );
    assert.ok(
      css.includes('@media (min-width:1281px){[data-test-skedpal="tasks-calendar-split"][data-split="true"]{grid-template-columns:minmax(0,7fr) minmax(0,3fr)}}')
    );
    assert.ok(
      css.includes('.app-shell[data-sidebar-pinned="true"] [data-test-skedpal="tasks-calendar-split"][data-split="true"]{grid-template-columns:minmax(0,11fr) minmax(0,9fr)}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split="true"] [data-test-skedpal="tasks-view"] .task-summary-row{flex-wrap:wrap;white-space:normal;row-gap:var(--space-0-2)}')
    );
    assert.ok(
      !css.includes('[data-test-skedpal="tasks-calendar-split"][data-split="true"] [data-test-skedpal="calendar-title"]{display:none}')
    );
    assert.ok(
      markup.includes('class="task-bulk-edit-panel hidden pointer-events-auto w-full max-w-full max-h-[min(72vh,34rem)] overflow-visible opacity-0 translate-y-2 scale-[0.98]"')
    );
    assert.ok(css.includes(".task-bulk-edit-panel{display:flex;align-items:center;gap:var(--space-0-35);min-height:46px"));
    assert.ok(css.includes(".task-bulk-edit-panel.hidden{display:none}"));
    assert.ok(css.includes(".task-bulk-edit-panel{display:flex;align-items:center;gap:var(--space-0-35);min-height:46px;border:0;"));
    assert.ok(css.includes("border:0;border-radius:var(--radius-ui-sm);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));"));
    assert.ok(css.includes("background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));padding:var(--space-0-35) var(--space-0-45);box-shadow:none;"));
    assert.ok(!css.includes(".task-bulk-edit-panel{display:flex;align-items:center;gap:var(--space-0-35);min-height:46px;border:var(--size-1px)"));
    assert.ok(!css.includes("box-shadow:0 24px 60px rgba(var(--color-black-rgb),.34)"));
    assert.ok(!markup.includes("will-change-transform backdrop-blur"));
    assert.ok(markup.includes('id="task-bulk-edit-close"'));
    const normalizedMarkup = markup.replace(/\r\n/g, "\n");
    assert.ok(normalizedMarkup.includes('type="button"\n              class="task-bulk-edit-panel__close-mark"\n              aria-label="Close bulk edit"\n              data-test-skedpal="task-bulk-edit-close"'));
    assert.ok(indexMarkup.includes('id="task-bulk-edit-close"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="task-bulk-edit-close"'));
    assert.ok(!markup.includes('data-test-skedpal="task-bulk-edit-cancel"'));
    assert.ok(!indexMarkup.includes('data-test-skedpal="task-bulk-edit-cancel"'));
    assert.ok(!markup.includes('data-test-skedpal="task-bulk-edit-close-mark"'));
    assert.ok(css.includes(".task-bulk-edit-panel__close-mark{display:inline-flex;align-items:center;justify-content:center;width:var(--size-24px);height:var(--size-24px);padding:0;border:0!important;background:transparent;color:var(--color-slate-400);flex:0 0 auto}"));
    assert.ok(css.includes(".task-bulk-edit-panel__close-mark:hover,.task-bulk-edit-panel__close-mark:focus-visible{background:rgba(var(--color-slate-700-rgb),.56)!important;color:var(--color-slate-100);outline:none}"));
    assert.ok(css.includes(".task-bulk-edit-panel__fields{display:flex;align-items:center;gap:var(--space-0-25);order:3"));
    assert.ok(css.includes(".task-bulk-edit-panel__top-actions{display:flex;align-items:center;gap:var(--space-0-35);order:8"));
    assert.ok(css.includes(".task-bulk-edit-panel__footer{display:contents}"));
    assert.ok(css.includes(".task-bulk-edit-panel__footer-actions{display:flex;align-items:center;gap:var(--space-0-25);order:10"));
    assert.ok(css.includes(".task-bulk-edit-pill{display:inline-flex;align-items:center;justify-content:center"));
    assert.ok(css.includes(".task-bulk-edit-popover{position:absolute;left:0;bottom:calc(100% + var(--space-0-55))"));
    assert.ok(css.includes("background:var(--color-slate-950);padding:var(--space-0-5);box-shadow:0 18px 44px rgba(var(--color-black-rgb),.42);isolation:isolate}"));
    assert.ok(css.includes(".task-bulk-edit-duration-stepper{display:grid;grid-template-columns:36px minmax(4rem,1fr) 36px"));
    assert.ok(css.includes('.task-bulk-edit-popover-field[data-bulk-edit-popover="duration"]{order:2}'));
    assert.ok(css.includes('.task-bulk-edit-popover-field[data-bulk-edit-popover="minBlock"]{order:4}'));
    assert.ok(css.includes('.task-bulk-edit-popover-field[data-bulk-edit-popover="timeMap"],.task-bulk-edit-popover-field[data-bulk-edit-popover="zone"],.task-bulk-edit-popover-field[data-bulk-edit-popover="taskBatch"]{order:1}'));
    assert.ok(css.includes('[data-test-skedpal="task-bulk-edit-move-to-field"]{position:relative;order:2;flex:0 0 auto}'));
    assert.ok(css.includes(".task-bulk-edit-more-menu{position:relative;order:7;flex:0 0 auto}"));
    assert.ok(css.includes(".task-bulk-edit-more-trigger{display:inline-flex;align-items:center;justify-content:center;width:32px;min-width:32px;height:32px;padding:0"));
    assert.ok(css.includes('.task-bulk-edit-more-trigger::before{content:"...";display:block;font-size:var(--font-size-sm);font-weight:var(--font-weight-bold);line-height:1;letter-spacing:0;transform:translate(1px,-2px)}'));
    assert.ok(css.includes(".task-bulk-edit-more-panel{position:absolute;right:0;bottom:calc(100% + var(--space-0-55));z-index:calc(var(--z-modal) + 9);display:grid"));
    assert.ok(css.includes("max-width:min(24rem,calc(100vw - var(--space-2)));overflow:visible"));
    assert.ok(css.includes("background:var(--color-slate-950);padding:var(--space-0-5);box-shadow:0 18px 44px rgba(var(--color-black-rgb),.42);isolation:isolate"));
    assert.ok(css.includes(".task-bulk-edit-more-panel .task-bulk-edit-popover{position:absolute;left:calc(100% + var(--space-0-45));top:0;bottom:auto"));
    assert.ok(css.includes("background:var(--color-slate-950);box-shadow:0 18px 44px rgba(var(--color-black-rgb),.42);isolation:isolate"));
    assert.ok(css.includes(".task-bulk-edit-more-panel .task-bulk-edit-select-list{min-width:0;max-height:12rem;overflow-y:auto"));
    assert.ok(css.includes("border-radius:var(--radius-ui-sm);background:var(--color-slate-950);scrollbar-color:rgba(var(--color-slate-500-rgb),.74) var(--color-slate-950)"));
    assert.ok(css.includes(".task-bulk-edit-more-panel .task-bulk-edit-select-option{min-height:32px;font-weight:var(--font-weight-medium)}"));
    assert.ok(css.includes('.task-bulk-edit-more-panel [data-test-skedpal="task-bulk-edit-move-to-panel"]{position:absolute!important;left:calc(100% + var(--space-0-45))!important;top:0!important'));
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
    assert.ok(css.includes('[data-test-skedpal="task-bulk-edit-move-to-trigger"].field-input{width:auto;min-width:auto;border:0!important;background:transparent!important}'));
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
    assert.ok(bulkEditPopoversSource.includes('key: "timeMap",\n    label: "Timemap",\n    iconSvg: timeMapIconSvg,'));
    assert.ok(bulkEditPopoversSource.includes('key: "zone",\n    label: "Zone",\n    iconSvg: zoneIconSvg,'));
    assert.ok(bulkEditPopoversSource.includes('key: "taskBatch",\n    label: "Batch",\n    iconSvg: taskBatchIconSvg,'));
    assert.ok(!bulkEditPopoversSource.includes('label: "Timemap",\n    iconSvg: bulletIconSvg'));
    assert.ok(!bulkEditPopoversSource.includes('label: "Zone",\n    iconSvg: bulletIconSvg'));
    assert.ok(!bulkEditPopoversSource.includes('label: "Batch",\n    iconSvg: bulletIconSvg'));
    assert.ok(markup.includes('data-test-skedpal="task-bulk-edit-footer"'));
    assert.ok(!markup.includes('data-test-skedpal="task-bulk-edit-date-action"'));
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
    assert.ok(markup.includes('data-test-skedpal="global-search-trigger-shortcut"'));
    assert.ok(markup.includes('class="global-search-trigger-shortcut ml-auto" data-test-skedpal="global-search-trigger-shortcut" aria-hidden="true">Ctrl K</span>'));
    assert.ok(indexMarkup.includes('data-test-skedpal="global-search-trigger-shortcut"'));
    assert.ok(!markup.includes('data-test-skedpal="global-search-modal-shortcut"'));
    assert.ok(markup.includes('class="nav-btn sidebar-link sidebar-search-trigger"'));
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
    assert.ok(markup.includes('class="global-search-panel w-full max-w-6xl overflow-hidden rounded-2xl"'));
    assert.ok(!markup.includes('class="global-search-panel w-full max-w-6xl overflow-hidden rounded-2xl backdrop-blur"'));
    assert.ok(markup.includes('class="global-search-input-wrap min-w-0 flex-1"'));
    assert.ok(markup.includes('class="global-search-input w-full border-0 bg-transparent px-0 py-0 text-base focus:outline-none"'));
    const searchIndex = markup.indexOf('data-test-skedpal="global-search-trigger"');
    const favoritesIndex = markup.indexOf('data-test-skedpal="sidebar-favorites"');
    const calendarIndex = markup.indexOf('data-test-skedpal="nav-calendar"');
    assert.ok(searchIndex !== -1 && favoritesIndex !== -1 && calendarIndex !== -1);
    assert.ok(searchIndex < favoritesIndex);
    assert.ok(favoritesIndex < calendarIndex);
  });

  it("uses a neutral shell gradient and a red floating reschedule button", () => {
    const shellMarkup = readProjectFile("pages", "partials", "app-shell.html");
    const indexMarkup = readProjectFile("pages", "index.html");
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      shellMarkup.includes(
        'bg-[radial-gradient(circle_at_16%_10%,rgba(var(--color-white-rgb),0.03),transparent_26%),radial-gradient(circle_at_82%_0%,rgba(var(--color-red-400-rgb),0.05),transparent_32%),linear-gradient(180deg,var(--color-slate-900)_0%,var(--color-slate-950)_100%)]'
      )
    );
    assert.ok(indexMarkup.includes('data-test-skedpal="reschedule-btn"'));
    assert.ok(indexMarkup.indexOf('data-test-skedpal="view-calendar-btn"') < indexMarkup.indexOf('data-test-skedpal="reschedule-btn"'));
    assert.ok(indexMarkup.includes('data-test-skedpal="view-calendar-icon"'));
    assert.ok(indexMarkup.includes('rect x="2.75" y="3" width="14.5" height="14" rx="3.5"'));
    assert.ok(indexMarkup.includes("m13.2 7.2-3.1 2.8 3.1 2.8"));
    assert.ok(!indexMarkup.includes("M7 5h8"));
    assert.ok(indexMarkup.includes('data-skedpal-tooltip="Hide split calendar"'));
    assert.ok(!indexMarkup.includes('title="Toggle calendar split view"'));
    assert.ok(indexMarkup.includes("text-slate-400"));
    assert.ok(css.includes('[data-test-skedpal="view-calendar-btn"]{color:var(--color-slate-400);background:rgba(var(--color-slate-900-rgb),.94)}'));
    assert.ok(css.includes('[data-test-skedpal="view-calendar-btn"][aria-pressed="true"]{color:var(--color-lime-300);background:rgba(var(--color-lime-400-rgb),.14);'));
    assert.ok(indexMarkup.includes("bg-[color:var(--color-red-600)]"));
    assert.ok(indexMarkup.includes("hover:bg-[color:var(--color-red-400)]"));
  });

  it("uses a compact sidebar search trigger style", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes('.sidebar-search-trigger{gap:var(--space-0-6);padding:var(--space-0-55) var(--space-0-75);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-900-rgb), .18);font-size:var(--font-size-sm)}')
    );
    assert.ok(css.includes(".global-search-trigger-shortcut{display:inline-flex;align-items:center;justify-content:center;min-height:var(--size-26px);padding:0 var(--space-0-5);border:var(--size-1px) solid rgba(var(--color-slate-600-rgb),.72);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-950-rgb),.26);color:var(--color-slate-400);font-size:var(--font-size-xs);font-weight:var(--font-weight-bold);line-height:1;white-space:nowrap}"));
    assert.ok(!css.includes(".global-search-shortcut"));
    assert.ok(
      css.includes("#global-search-modal{background:rgba(var(--color-slate-980-rgb), .82);backdrop-filter:none;-webkit-backdrop-filter:none;overscroll-behavior:contain}")
    );
    assert.ok(
      css.includes(".global-search-panel{display:grid;grid-template-columns:minmax(34rem,40rem) minmax(0,1fr);width:min(92vw,58rem);max-width:calc(100vw - var(--space-3));height:min(78vh,42rem);max-height:calc(100vh - var(--space-2-5));")
    );
    assert.ok(css.includes("box-shadow:0 var(--size-24px) var(--size-48px) rgba(var(--color-black-rgb),.42);overscroll-behavior:contain;transition:width"));
    assert.ok(
      css.includes(".global-search-panel:has(.global-search-filters:not(.hidden)){width:min(92vw,104rem)}")
    );
    assert.ok(
      css.includes('@media (min-width:96rem){[data-test-skedpal="app-shell"][data-active-view="calendar"][data-global-search-open="true"]>[data-test-skedpal="sidebar"]{position:fixed;left:0;top:0;height:100vh;transform:none}[data-test-skedpal="app-shell"][data-active-view="calendar"][data-global-search-open="true"]>[data-test-skedpal="app-main"]{flex:0 1 calc(100% - var(--app-sidebar-width));width:calc(100% - var(--app-sidebar-width));margin-left:var(--app-sidebar-width)}}')
    );
    assert.ok(
      css.includes(".global-search-filter-content--with-saved{grid-template-columns:minmax(10rem,13rem) minmax(0,1fr);align-items:start}")
    );
    assert.ok(!css.includes("globalSearchSavedFiltersIn"));
    assert.ok(
      css.includes(".global-search-saved-filter-row{position:relative;display:grid;grid-template-columns:minmax(0,1fr);align-items:center;min-height:var(--size-26px)}")
    );
    assert.ok(
      css.includes(".global-search-saved-filter-actions{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:var(--space-0-5);width:100%;min-width:0}")
    );
    assert.ok(css.includes(".global-search-saved-filter-actions .global-search-saved-filter-save{grid-column:2}"));
    assert.ok(
      css.includes(".global-search-saved-filters{display:grid;gap:var(--space-0-45);align-content:start;min-width:0;padding:0 var(--space-0-75) 0 0;border-right:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.72)}")
    );
    assert.ok(
      css.includes(".global-search-saved-filter-save{min-height:var(--size-30px);padding:0 var(--space-0-65);border:var(--size-1px) solid transparent!important;border-radius:var(--radius-ui-sm);background:var(--color-lime-400);")
    );
    assert.ok(css.includes('.global-search-saved-filter-row[draggable="true"]{cursor:grab}'));
    assert.ok(css.includes('.global-search-saved-filter-row--dragging{opacity:.58}'));
    assert.ok(
      css.includes('.global-search-saved-filter-row--drop-before::before,.global-search-saved-filter-row--drop-after::after{content:"";position:absolute;left:0;right:0;height:var(--size-2px);border-radius:999px;background:var(--color-lime-300);box-shadow:0 0 var(--size-8px) rgba(var(--color-lime-300-rgb),.45);pointer-events:none}')
    );
    assert.ok(
      css.includes(".global-search-main{grid-column:2;display:grid;grid-template-rows:auto minmax(0,1fr);min-width:0;min-height:0}")
    );
    assert.ok(
      css.includes(".global-search-header{border-bottom:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.9);background:var(--color-slate-900)}")
    );
    assert.ok(css.includes(".global-search-input-wrap{position:relative}"));
    assert.ok(css.includes(".global-search-input{padding-right:var(--space-2)!important;color:var(--color-slate-100)}"));
    assert.ok(css.includes(".global-search-clear{position:absolute;right:0;top:50%;margin-left:0;color:var(--color-slate-500);transform:translateY(-50%)}"));
    assert.ok(css.includes(".global-search-clear:hover,.global-search-clear:focus-visible{color:var(--color-slate-100);outline:none}"));
    assert.ok(css.includes(".global-search-clear.hidden{display:none}"));
    assert.ok(
      css.includes(".global-search-match-count{display:inline-flex;align-items:center;min-height:var(--size-28px);")
    );
    assert.ok(
      css.includes(".global-search-filter-toggle{box-sizing:border-box;display:inline-flex;align-items:center;gap:var(--space-0-45);height:var(--size-30px);padding:0 var(--space-0-7,0.7rem);border:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.86)!important;")
    );
    assert.ok(
      css.includes(".global-search-filters{grid-column:1;display:flex;flex-direction:column;gap:var(--space-0-75);min-width:0;min-height:0;overflow-y:auto;overscroll-behavior:contain;")
    );
    assert.ok(
      css.includes(".global-search-filters.hidden+.global-search-main{grid-column:1/-1}")
    );
    assert.ok(
      css.includes(".global-search-filter-deadline-options{display:flex;flex-wrap:wrap;gap:var(--space-0-3)}")
    );
    assert.ok(
      css.includes(".global-search-filter-date-range{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-0-35);min-width:0}")
    );
    assert.ok(
      css.includes(".global-search-filter-popover{left:0;right:auto;z-index:calc(var(--z-modal) + 5);box-sizing:border-box;width:max-content;min-width:100%;max-width:min(20rem,calc(100vw - var(--space-2)));")
    );
    assert.ok(
      css.includes(".global-search-filter-group--deadline .global-search-filter-popover{min-width:min(18rem,calc(100vw - var(--space-2)));max-height:min(24rem,calc(100vh - var(--space-8)))}")
    );
    assert.ok(
      css.includes(".global-search-filter-controls>.global-search-filter-group:nth-child(3n) .global-search-filter-popover{left:auto;right:0}")
    );
    assert.ok(!css.includes("global-search-filter-duration-rail"));
    assert.ok(!css.includes("global-search-filter-duration-range"));
    assert.ok(
      css.includes(".global-search-filter-popover .priority-dropdown__option.global-search-filter-option--selected,.global-search-filter-popover .priority-dropdown__option.global-search-filter-option--selected:hover,.global-search-filter-popover .priority-dropdown__option.global-search-filter-option--selected:focus-visible{border-color:transparent!important;background:rgba(var(--color-lime-400-rgb),.12);")
    );
    assert.ok(
      css.includes(".global-search-filter-popover .priority-dropdown__option.global-search-filter-option{box-sizing:border-box;")
    );
    assert.ok(
      css.includes(".global-search-results{min-height:0;max-height:none;overflow-x:hidden;overscroll-behavior:contain;scrollbar-color:rgba(var(--color-slate-500-rgb),.9) rgba(var(--color-slate-980-rgb),.18)}")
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
    assert.ok(
      css.includes('.global-search-result-task-card [data-test-skedpal="task-card-surface"].global-search-result:hover,.global-search-result-task-card [data-test-skedpal="task-card-surface"].global-search-result:focus-visible{background:rgba(var(--color-slate-700-rgb),.48)!important;background-image:none!important}')
    );
    assert.ok(
      css.includes(".global-search-select-all,.global-search-bulk-edit{display:inline-flex;align-items:center;justify-content:center;gap:var(--space-0-35);min-height:var(--size-30px);padding:0 var(--space-0-65);")
    );
    assert.ok(
      css.includes(".global-search-result--active{border-color:rgba(var(--color-slate-500-rgb),.82);background:rgba(var(--color-slate-800-rgb),.58);color:var(--color-slate-100)}")
    );
    assert.ok(css.includes(".global-search-result--task{cursor:default}"));
    assert.ok(css.includes(".global-search-result-wrap{min-width:0;max-width:100%}"));
    assert.ok(
      css.includes(".global-search-result-task-card.task-card-shell{box-sizing:border-box;width:100%;max-width:100%;min-width:0;padding-left:calc(var(--size-26px) + var(--space-0-35));overflow:visible;outline:none}")
    );
    assert.ok(
      css.includes('.global-search-result-task-card [data-test-skedpal="task-card-surface"]{box-sizing:border-box;width:100%;max-width:100%;min-width:0;cursor:default;outline:none}')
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
      css.includes(".sidebar-fav-group-list,.sidebar-fav-sub-list{display:grid;box-sizing:border-box;min-width:0;max-width:100%;margin:0;list-style:none;gap:var(--space-0-25);overflow:hidden;")
    );
    assert.ok(
      css.includes(".sidebar-fav-item{display:flex;box-sizing:border-box;align-items:center;gap:var(--space-0-4);width:100%;max-width:100%;min-width:0;min-height:var(--size-35px);overflow:hidden;")
    );
    assert.ok(
      css.includes(".sidebar-fav-text{display:flex;flex:1 1 0;min-width:0;width:100%;flex-direction:column;align-items:flex-start;gap:var(--space-0-1);overflow:hidden}")
    );
    assert.ok(
      css.includes(".sidebar-fav-label{display:block;min-width:0;width:100%;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:var(--line-height-tight)}")
    );
  });

  it("uses a subtle favorite hover state in the light theme", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes(':root[data-theme-mode="light"] .sidebar-link:not(.sidebar-search-trigger){border-color:rgba(var(--color-slate-700-rgb),.32);background:rgba(var(--color-slate-700-rgb),.22);color:var(--color-slate-300);box-shadow:0 var(--size-1px) var(--size-2px) rgba(var(--color-black-rgb),.04)}')
    );
    assert.ok(
      css.includes(':root[data-theme-mode="light"] .sidebar-link:not(.sidebar-search-trigger).is-active{border-color:rgba(var(--color-lime-400-rgb),.44);background:rgba(var(--color-lime-400-rgb),.16);color:var(--color-slate-100);box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.14),0 var(--size-1px) var(--size-2px) rgba(var(--color-black-rgb),.04)}')
    );
    assert.ok(
      css.includes(':root[data-theme-mode="light"] .sidebar-fav-item:hover,:root[data-theme-mode="light"] .sidebar-fav-item:focus-visible{background:rgba(var(--color-lime-400-rgb),.08);color:var(--color-slate-100);box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.22);outline:none}')
    );
    assert.ok(
      css.includes(':root[data-theme-mode="light"] .sidebar-fav-item.is-active,:root[data-theme-mode="light"] .sidebar-fav-group-header.is-active{background:rgba(var(--color-lime-400-rgb),.14);color:var(--color-slate-100);box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.34)}')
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

    assert.ok(css.includes(".favorite-context-menu{position:fixed;z-index:var(--z-tooltip);width:11rem;"));
    assert.ok(css.includes(".favorite-context-menu__item{display:flex;align-items:center;gap:var(--space-0-45);width:100%;min-height:2rem;"));
    assert.ok(css.includes(".favorite-context-menu__item:hover,.favorite-context-menu__item:focus-visible{background:rgba(var(--color-lime-400-rgb), .12);color:var(--color-lime-200);outline:none}"));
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
      css.includes(".task-action-menu-item>svg{width:var(--size-16px);height:var(--size-16px);flex:0 0 var(--size-16px);opacity:.78}")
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
    assert.ok(contextMenu.includes("Remove favorite"));
  });

  it("keeps the task templates settings area compact", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('id="settings-task-templates" class="hidden px-4 py-2.5"'));
    assert.ok(
      markup.includes(
        'class="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto] md:items-start" data-test-skedpal="task-templates-grid"'
      )
    );
    assert.ok(markup.includes('data-test-skedpal="task-template-new-label"'));
    assert.ok(markup.includes('data-skedpal-tooltip="Create template"'));
    assert.ok(!markup.includes('title="Create template"'));
    assert.ok(markup.includes('data-test-skedpal="task-template-toggle"'));
    assert.ok(markup.includes('data-skedpal-tooltip="Show templates"'));
    assert.ok(!markup.includes('title="Show templates"'));
    assert.ok(markup.includes("Add Template"));
    assert.ok(
      markup.includes('class="max-w-xl text-xs leading-tight text-slate-400" data-test-skedpal="task-templates-subtitle"')
    );
    assert.ok(markup.includes('id="task-template-list-wrap" class="mt-2"'));
    assert.ok(markup.includes('id="task-template-list" class="grid gap-2"'));
  });

  it("splits settings into a left nav with sections folded into general", () => {
    const indexMarkup = readProjectFile("pages", "index.html");
    const markup = readProjectFile("pages", "partials", "app-shell.html").replace(/\r\n/g, "\n");
    const styles = readProjectFile("styles", "tailwind.input.css");
    const constantsSource = readProjectFile("src", "ui", "constants.js");
    const navSource = readProjectFile("src", "ui", "settings-section-nav.js");
    const reportLayoutSource = readProjectFile("src", "ui", "report-section-layout.js");
    const sectionNavButtonSource = readProjectFile("src", "ui", "section-nav-button.js");

    assert.ok(markup.includes('data-test-skedpal="settings-section-layout"'));
    assert.ok(indexMarkup.includes('href="../styles/tailwind.css?v=theme-light-settings-v7"'));
    assert.ok(markup.includes('data-test-skedpal="settings-section-sidebar"'));
    assert.ok(markup.includes('data-test-skedpal="settings-section-nav"'));
    assert.ok(!markup.includes('data-settings-section="sections"'));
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
    assert.ok(sectionNavButtonSource.includes("SECTION_NAV_BUTTON_ACTIVE_CLASS"));
    assert.ok(sectionNavButtonSource.includes("SECTION_NAV_BUTTON_INACTIVE_CLASS"));
    assert.ok(markup.includes('class="hidden w-full rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2 text-left text-sm font-semibold text-slate-300 hover:border-lime-400/60 hover:bg-slate-800 hover:text-slate-100"\n                data-test-skedpal="settings-section-button"\n                data-settings-section="skills"\n                aria-pressed="false"\n                hidden'));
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
    assert.ok(templatesIndex < timemapsIndex);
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
    assert.ok(markup.includes('class="hidden settings-general-card" data-test-skedpal="settings-sections" data-settings-panel="general"'));
    assert.ok(markup.includes('class="settings-general-card__header" data-test-skedpal="settings-sections-header"'));
    assert.ok(markup.includes('class="settings-general-section-row" data-test-skedpal="settings-sections-grid"'));
    assert.ok(markup.includes('data-test-skedpal="task-background-title">Task appearance</h3>'));
    assert.ok(markup.includes('data-test-skedpal="task-organization-title">Task behavior</h3>'));
    assert.ok(markup.includes('data-test-skedpal="codex-features-title">Codex tools</h3>'));
    assert.ok(markup.includes('data-test-skedpal="settings-reschedule-panel"'));
    assert.ok(styles.includes('[data-test-skedpal="settings-section-sidebar"]{position:sticky;top:var(--space-1);'));
    assert.ok(markup.includes('data-test-skedpal="settings-general-intro"'));
    assert.ok(markup.includes('data-test-skedpal="settings-general-intro-title">General</h2>'));
    assert.ok(styles.includes('[data-test-skedpal="settings-compact-card"]:has([data-settings-panel="general"]:not(.hidden)) [data-test-skedpal="settings-general-intro"]{display:grid;gap:var(--space-0-1)}'));
    assert.ok(styles.includes('@media (min-width:900px){[data-test-skedpal="settings-section-layout"]{grid-template-columns:200px minmax(0,56rem);justify-content:center}[data-test-skedpal="settings-compact-card"]:has([data-settings-panel="general"]:not(.hidden)) [data-test-skedpal="settings-compact-rows"]{grid-template-columns:minmax(0,1fr);align-items:stretch}'));
    assert.ok(styles.includes('[data-test-skedpal="floating-actions"]:is([data-view="settings"],[data-view="report"]) [data-test-skedpal="reschedule-btn"]{display:none}'));
    assert.ok(styles.includes('[data-test-skedpal="settings-section-button"],[data-test-skedpal="report-section-button"]{display:flex;align-items:center;justify-content:flex-start;gap:var(--space-0-75);min-width:0;padding:var(--space-0-75) var(--space-1);border-radius:var(--radius-ui-sm);font-size:var(--font-size-base);'));
    assert.ok(styles.includes('[data-test-skedpal="settings-section-button"].hidden{display:none!important}'));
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
    assert.ok(styles.includes('.settings-theme-priority-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));'));
    assert.ok(styles.includes('.settings-theme-priority-reset{border:0;border-radius:var(--radius-ui-sm);background:transparent;padding:var(--space-0-25) var(--space-0-45);color:var(--color-slate-400);font-size:var(--font-size-xs);font-weight:var(--font-weight-semibold);cursor:pointer}.settings-theme-priority-reset:hover,.settings-theme-priority-reset:focus-visible{background:rgba(var(--color-lime-400-rgb),.14);color:var(--color-lime-200);outline:none}'));
    assert.ok(styles.includes('.settings-theme-option:hover{border-color:var(--theme-preview-accent)!important;background:var(--color-slate-900)!important}'));
    assert.ok(styles.includes('.settings-theme-mode-tabs{display:inline-flex;'));
    assert.ok(styles.includes('[data-test-skedpal="settings-theme-panel"] .settings-theme-group.hidden{display:none!important}'));
    assert.ok(!styles.includes('.settings-theme-option:hover{border-color:var(--theme-preview-accent)!important;background:var(--color-slate-900)!important;transform:translateY(-1px)}'));
    assert.ok(styles.includes('[data-test-skedpal="settings-section-button"][aria-pressed="false"]:hover'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] .settings-general-card{border-color:rgba(var(--color-slate-700-rgb),.38);'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] .calendar-event--external{background:rgba(var(--color-amber-400-rgb),.22);border-color:rgba(var(--color-amber-400-rgb),.76);color:var(--color-amber-900)}'));
    assert.ok(styles.includes('.task-action-menu-item[data-priority-value="4"][aria-pressed="true"]{color:var(--color-priority-4)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] .calendar-event-delete{background:rgba(var(--color-slate-980-rgb),.88);box-shadow:0 0 0 var(--size-1px) rgba(var(--color-red-400-rgb),.18),0 var(--size-3px) var(--size-8px) rgba(var(--color-black-rgb),.12)}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] .calendar-event-delete:hover{box-shadow:0 0 0 var(--size-1px) rgba(var(--color-red-400-rgb),.28),0 var(--size-4px) var(--size-10px) rgba(var(--color-black-rgb),.16)}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-title-link"]:hover,:root[data-theme-mode="light"] [data-test-skedpal="task-title-link"]:focus-visible{color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes('[data-test-skedpal="settings-section-button"],[data-test-skedpal="report-section-button"]{display:flex;align-items:center;justify-content:flex-start;gap:var(--space-0-75)'));
    assert.ok(styles.includes('[data-test-skedpal="settings-section-button"][aria-pressed="true"],[data-test-skedpal="report-section-button"][aria-pressed="true"]{box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.18),0 12px 24px rgba(var(--color-black-rgb),.16)}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="settings-section-button"][aria-pressed="false"],:root[data-theme-mode="light"] [data-test-skedpal="report-section-button"][aria-pressed="false"]{border-color:rgba(var(--color-slate-700-rgb),.32)!important;background-color:rgba(var(--color-slate-980-rgb),.2);color:var(--color-slate-300)}'));
    assert.ok(styles.includes('[data-test-skedpal="settings-section-button"][aria-pressed="false"]:hover,[data-test-skedpal="settings-section-button"][aria-pressed="false"]:focus-visible,[data-test-skedpal="report-section-button"][aria-pressed="false"]:hover,[data-test-skedpal="report-section-button"][aria-pressed="false"]:focus-visible{border-color:rgba(var(--color-lime-400-rgb),.64)!important;background-color:rgba(var(--color-lime-400-rgb),.13)!important;color:var(--color-lime-200)!important;outline:none}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] .task-actions-submenu .task-action-menu-item[aria-pressed="true"]{border-color:rgba(var(--color-lime-400-rgb),.64)!important;background-color:rgba(var(--color-lime-400-rgb),.14)!important;color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-reminder-days-wrap"],:root[data-theme-mode="light"] [data-test-skedpal="task-reminder-custom-wrap"],:root[data-theme-mode="light"] [data-test-skedpal="task-reminder-repeat-wrap"],:root[data-theme-mode="light"] [data-test-skedpal="task-reminder-existing"]{border-color:rgba(var(--color-slate-700-rgb),.32)!important;background-color:rgba(var(--color-slate-980-rgb),.2)!important;color:var(--color-slate-100)}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-reminder-day-option"],:root[data-theme-mode="light"] [data-test-skedpal="task-reminder-existing-item"]{border-color:rgba(var(--color-slate-700-rgb),.32)!important;background-color:rgba(var(--color-slate-980-rgb),.72)!important;color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-reminder-custom"],:root[data-theme-mode="light"] [data-test-skedpal="task-reminder-repeat-custom"]{border-color:rgba(var(--color-slate-700-rgb),.4)!important;background-color:rgba(var(--color-slate-980-rgb),.72)!important;color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-add-button"]{border-color:rgba(var(--color-slate-700-rgb),.32)!important;background-color:rgba(var(--color-slate-800-rgb),.72)!important;color:var(--color-slate-500)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-add-button"]:hover,:root[data-theme-mode="light"] [data-test-skedpal="task-add-button"]:focus-visible{border-color:rgba(var(--color-lime-400-rgb),.64)!important;background-color:rgba(var(--color-lime-400-rgb),.13)!important;color:var(--color-lime-200)!important;outline:none}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="task-add-button"] [data-test-skedpal="task-add-icon"]{color:inherit!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="timemap-skip-holidays-badge"]{border-color:rgba(var(--color-sky-400-rgb),.72)!important;background-color:rgba(var(--color-sky-400-rgb),.18)!important;color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] .timemap-editor-config [data-test-skedpal="timemap-set-default-label"],:root[data-theme-mode="light"] .timemap-editor-config [data-test-skedpal="timemap-skip-holidays-label"]{border-color:rgba(var(--color-slate-700-rgb),.4)!important;background-color:rgba(var(--color-slate-980-rgb),.16)!important;color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] .timemap-editor-config [data-test-skedpal="timemap-set-default-label"]:has(input:checked),:root[data-theme-mode="light"] .timemap-editor-config [data-test-skedpal="timemap-skip-holidays-label"]:has(input:checked){border-color:rgba(var(--color-lime-400-rgb),.64)!important;background-color:rgba(var(--color-lime-400-rgb),.14)!important}'));
    assert.ok(styles.includes(':root[data-theme-mode="light"] [data-test-skedpal="settings-section-button"][aria-pressed="false"],:root[data-theme-mode="light"] [data-test-skedpal="report-section-button"][aria-pressed="false"]{border-color:rgba(var(--color-slate-700-rgb),.32)!important;'));
    assert.ok(styles.includes('.bg-slate-950\\/50{background-color:rgba(var(--color-slate-980-rgb),.5)}'));
    assert.ok(styles.includes('.hover\\:text-slate-100:hover{color:var(--color-slate-100)!important}'));
    assert.ok(styles.includes('.bg-slate-950\\/60{background-color:rgba(var(--color-slate-980-rgb),.6)}'));
    assert.ok(styles.includes('[data-test-skedpal="section-chip"],'));
    assert.ok(styles.includes('[data-test-skedpal="section-new-name"]{border-radius:var(--radius-ui-sm)!important}'));
  });

  it("labels the organizational report workspace consistently", () => {
    const indexMarkup = readProjectFile("pages", "index.html");
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    [indexMarkup, markup].forEach((source) => {
      assert.ok(source.includes('data-test-skedpal="nav-report">Organization</span>'));
      assert.ok(source.includes('data-test-skedpal="report-title">Organization</h3>'));
      assert.ok(source.includes("Manage TimeMaps, zones, task batches, repeats, and reminders."));
    });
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
    assert.ok(markup.includes('class="modal-close-btn modal-close-btn--sm timemap-editor-fallback-close"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-holiday-fallback-close-icon"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-holiday-fallback-close-label"'));
    assert.ok(!markup.includes('title="Close holiday fallback options"'));
    assert.ok(markup.indexOf('data-test-skedpal="timemap-holiday-fallback-field"') > markup.indexOf('data-test-skedpal="timemap-skip-holidays-label"'));
    assert.ok(markup.indexOf('data-test-skedpal="timemap-holiday-fallback-field"') < markup.indexOf('data-test-skedpal="timemap-day-row"'));
    assert.ok(styles.includes(".field.hidden{display:none!important}"));
    assert.ok(styles.includes('.timemap-editor-options{align-self:end;display:flex!important;align-items:center;min-height:var(--size-35px);gap:var(--space-0-45)}'));
    assert.ok(styles.includes('.timemap-editor-skip-holidays-wrap{position:relative;display:inline-flex;align-items:center}'));
    assert.ok(styles.includes('.timemap-editor-fallback-field{position:absolute;right:0;top:calc(100% + var(--space-0-35));z-index:calc(var(--z-modal) + 3);display:flex;width:min(18rem,calc(100vw - var(--space-2)));'));
    assert.ok(styles.includes('.timemap-editor-fallback-option-row{display:flex;min-width:0;min-height:var(--size-35px);align-items:center;gap:var(--space-0-55);border:0;border-radius:var(--radius-ui-sm);padding:0 var(--space-0-65);background:rgba(var(--color-slate-800-rgb),.78);box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-slate-500-rgb),.28);'));
    assert.ok(styles.includes('.timemap-editor-fallback-empty{padding:var(--space-0-75);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-800-rgb),.58);'));
    assert.ok(styles.includes('[data-test-skedpal="timemap-set-default-label"],[data-test-skedpal="timemap-skip-holidays-label"],[data-test-skedpal="timemap-set-default"],[data-test-skedpal="timemap-skip-holidays"],[data-test-skedpal="timemap-holiday-fallback-option"],[data-test-skedpal="timemap-holiday-fallback-option-checkbox"]{cursor:pointer}'));
    assert.ok(
      markup.includes(
        'class="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-200"'
      )
    );
    assert.ok(markup.includes("Set as default"));
    assert.ok(markup.includes("Skip holidays"));
    assert.ok(markup.includes('data-test-skedpal="timemap-form-actions-row"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-form-actions-right"'));

    const cancelIndex = markup.indexOf('data-test-skedpal="timemap-cancel"');
    const defaultIndex = markup.indexOf('data-test-skedpal="timemap-set-default"');
    const rowsIndex = markup.indexOf('data-test-skedpal="timemap-day-rows-wrap"');
    const resetIndex = markup.indexOf('data-test-skedpal="timemap-reset"');
    const saveIndex = markup.indexOf('data-test-skedpal="timemap-save"');

    assert.ok(cancelIndex !== -1 && defaultIndex !== -1 && rowsIndex !== -1 && resetIndex !== -1 && saveIndex !== -1);
    assert.ok(defaultIndex < rowsIndex);
    assert.ok(rowsIndex < cancelIndex);
    assert.ok(cancelIndex < resetIndex);
    assert.ok(resetIndex < saveIndex);
  });

  it("defaults templates and timemaps open in settings panels", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('id="task-template-list-wrap" class="mt-2"'));
    assert.ok(markup.includes('data-test-skedpal="timemaps-grid"'));
    assert.ok(markup.includes("md:grid-cols-[minmax(0,1fr)_auto]"));
    assert.ok(markup.includes('data-test-skedpal="timemap-toggle-label"'));
    assert.ok(markup.includes('data-skedpal-tooltip="Create TimeMap"'));
    assert.ok(!markup.includes('title="Create TimeMap"'));
    assert.ok(markup.includes('data-test-skedpal="timemap-section-toggle"'));
    assert.ok(markup.includes('data-skedpal-tooltip="Show TimeMaps"'));
    assert.ok(!markup.includes('title="Show TimeMaps"'));
    assert.ok(markup.includes("Add TimeMap"));
    assert.ok(
      markup.includes(
        'id="timemap-section-content" class="mt-3 space-y-3" data-test-skedpal="timemap-section-content"'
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
    assert.ok(markup.includes("Task behavior"));
    assert.ok(markup.includes("Feedback & Notifications"));
    assert.ok(markup.includes("Planning & Automation"));
    assert.ok(markup.includes("Planning window"));
    assert.ok(markup.includes("Group window"));
    assert.ok(markup.includes("One-off task alerts"));
    assert.ok(markup.includes("Tasks beyond this are counted outside the horizon"));
    assert.ok(markup.includes("Grouped tasks are pulled together when their natural dates land within this many days"));
    assert.ok(markup.includes("Run scheduling algorithm periodically"));
    assert.ok(markup.includes("Reschedule tasks automatically"));
    assert.ok(markup.includes('data-test-skedpal="auto-reschedule-last-run-inline"'));
    assert.ok(markup.includes("Last run:"));
    assert.ok(markup.includes("Alert before one-time tasks are due"));
    assert.ok(markup.includes("Task Status"));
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
    assert.ok(markup.includes('data-test-skedpal="calendar-reschedule-loading"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-reschedule-loading-message"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-reschedule-veil"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-view-month"'));
    const toolbarIndex = markup.indexOf('data-test-skedpal="calendar-toolbar"');
    const navGroupIndex = markup.indexOf('data-test-skedpal="calendar-toolbar-nav-group"');
    const sidebarSlotIndex = markup.indexOf('data-test-skedpal="calendar-sidebar-toggle-slot"');
    const todayIndex = markup.indexOf('data-test-skedpal="calendar-today"');
    const titleWrapIndex = markup.indexOf('data-test-skedpal="calendar-toolbar-title-wrap"');
    const viewOnlyIndex = markup.indexOf('data-test-skedpal="calendar-view-day-only"');
    const monthIndex = markup.indexOf('data-test-skedpal="calendar-view-month"');
    const rescheduleSlotIndex = markup.indexOf('data-test-skedpal="calendar-reschedule-slot"');
    const calendarGridIndex = markup.indexOf('data-test-skedpal="calendar-grid"');
    const calendarLoadingIndex = markup.indexOf('data-test-skedpal="calendar-reschedule-loading"');
    assert.ok(
      toolbarIndex !== -1 &&
      navGroupIndex !== -1 &&
      sidebarSlotIndex !== -1 &&
      todayIndex !== -1 &&
      titleWrapIndex !== -1 &&
      viewOnlyIndex !== -1 &&
      monthIndex !== -1 &&
      rescheduleSlotIndex !== -1 &&
      calendarGridIndex !== -1 &&
      calendarLoadingIndex !== -1
    );
    assert.ok(toolbarIndex < sidebarSlotIndex);
    assert.ok(toolbarIndex < navGroupIndex);
    assert.ok(navGroupIndex < titleWrapIndex);
    assert.ok(sidebarSlotIndex < todayIndex);
    assert.ok(viewOnlyIndex < monthIndex);
    assert.ok(viewOnlyIndex < rescheduleSlotIndex);
    assert.ok(calendarLoadingIndex < calendarGridIndex);
    const css = readProjectFile("styles", "tailwind.input.css");
    assert.ok(css.includes('.calendar-split-holiday-toggle{display:none}'));
    assert.ok(css.includes('[data-test-skedpal="tasks-calendar-split"][data-split="true"] .calendar-toolbar-title-wrap{flex:0 1 auto}'));
    assert.ok(css.includes('[data-test-skedpal="tasks-calendar-split"][data-split="true"] .calendar-split-holiday-toggle{display:inline-flex'));
    assert.ok(css.includes('.calendar-day-header__holiday-btn,.calendar-split-holiday-toggle{width:var(--size-24px);height:var(--size-24px)'));
    assert.ok(css.includes('.calendar-toolbar-title-wrap:hover .calendar-split-holiday-toggle'));
    assert.ok(css.includes('.calendar-toolbar-title-wrap:focus-within .calendar-split-holiday-toggle{opacity:1;pointer-events:auto}'));
    assert.ok(css.includes('.calendar-toolbar-actions [data-test-skedpal="calendar-view-day-only"],.calendar-toolbar-actions [data-test-skedpal="reschedule-btn"]{border-radius:var(--radius-ui-sm)}'));
    assert.ok(css.includes(".calendar-view-btn{display:inline-flex;align-items:center;justify-content:center;min-height:var(--size-35px);padding:0 var(--space-0-85);border-radius:var(--radius-ui-sm);"));
    assert.ok(css.includes(".calendar-reschedule-loading{position:fixed;inset:0;z-index:var(--z-tooltip);"));
    assert.ok(css.includes(".calendar-reschedule-veil{position:absolute;inset:0;z-index:var(--z-banner);"));
    assert.ok(css.includes('.calendar-reschedule-loading[data-loading="true"]{pointer-events:auto;touch-action:none}'));
  });

  it("applies scroll performance rules to the calendar grid", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"]{overscroll-behavior:contain;backface-visibility:hidden;transform:translateZ(0)}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split="true"] [data-test-skedpal="calendar-grid"]{contain:layout paint style}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"]{will-change:scroll-position}')
    );
    assert.ok(
      css.includes(".calendar-grid-body,.calendar-days{contain:layout paint style}")
    );
    assert.ok(
      css.includes(".calendar-event{contain:layout paint style;backface-visibility:hidden;transform:translateZ(0)}")
    );
    assert.ok(
      css.includes(".calendar-schedule-group-rail{position:absolute;width:var(--size-14px);pointer-events:auto;z-index:8;isolation:isolate;cursor:help}")
    );
    assert.ok(
      css.includes(".calendar-schedule-group-rail__icon{position:absolute;right:0;z-index:1;display:inline-flex;align-items:center;justify-content:center;gap:var(--space-0-1);width:var(--size-18px);height:var(--size-14px);padding:0 var(--space-0-1);border-radius:var(--size-999px);background:rgba(var(--color-slate-950-rgb),.82);color:var(--color-slate-200);box-shadow:0 0 0 var(--size-1px) rgba(var(--color-slate-950-rgb),.82),0 0 0 var(--size-2px) rgba(var(--color-lime-300-rgb),.65),0 var(--size-1px) var(--size-4px) rgba(var(--color-black-rgb),.42);transform:translateY(-50%);opacity:.82;pointer-events:auto;transition:opacity var(--motion-base) ease,background-color var(--motion-base) ease,box-shadow var(--motion-base) ease}")
    );
    assert.ok(
      css.includes(".calendar-schedule-group-rail:hover .calendar-schedule-group-rail__icon{opacity:.98}")
    );
    assert.ok(
      css.includes(".calendar-schedule-group-rail__number{color:var(--color-slate-200);font-size:calc(var(--font-size-tw-10px) - var(--size-1px));font-weight:var(--font-weight-normal);line-height:1;pointer-events:none}")
    );
    assert.ok(
      css.includes(".calendar-event--grouped-joined{border-color:transparent!important;box-shadow:none!important}")
    );
    assert.ok(
      css.includes(".calendar-event--grouped-joined-middle{border-radius:0}")
    );
    assert.ok(
      css.includes(".calendar-event--grouped-joined-middle::before,.calendar-event--grouped-joined-bottom::before{content:\"\";position:absolute;top:0;left:var(--size-12px);right:var(--size-12px);height:0;border-top:var(--size-1px) dashed rgba(var(--color-slate-400-rgb),.22);pointer-events:none}")
    );
    assert.ok(
      css.includes(".calendar-event--grouped-joined.calendar-event--selected{box-shadow:inset var(--size-3px) 0 0 var(--calendar-event-accent-color,rgba(var(--color-sky-400-rgb),.9))!important}")
    );
    assert.ok(
      css.includes(".calendar-schedule-group-outline{position:absolute;z-index:2;box-sizing:border-box;border:var(--size-1px) solid rgba(var(--color-slate-400-rgb),.68);border-radius:var(--radius-ui-sm);pointer-events:none}")
    );
    assert.ok(
      css.includes(".calendar-event-task-row{display:flex;align-items:baseline;gap:var(--space-0-35);min-width:0;padding-right:calc(var(--size-30px) + var(--size-30px) + var(--space-1-25));padding-left:calc(var(--size-20px) + var(--space-0-15))}")
    );
    assert.ok(
      css.includes(".calendar-event--task .calendar-event-task-row .calendar-event-title{display:block;flex:0 1 auto;min-width:0;padding:0!important;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;word-break:normal;-webkit-line-clamp:1}")
    );
    assert.ok(
      css.includes(".calendar-event--task .calendar-event-task-row .calendar-event-time{display:inline-flex;flex:0 0 auto;min-width:max-content;padding:0!important;white-space:nowrap;line-height:1}")
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split="true"] .calendar-event--inline-task .calendar-event-task-row{padding-right:var(--space-0-35)}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="tasks-calendar-split"][data-split="true"] .calendar-event--inline-task .calendar-event-time{display:inline-flex}')
    );
    assert.ok(
      css.includes('@media (max-width:1280px){[data-test-skedpal="calendar-grid"] .calendar-event-time{display:none}[data-test-skedpal="calendar-grid"] .calendar-event--inline-task .calendar-event-task-row{padding-right:var(--space-0-35)}[data-test-skedpal="calendar-grid"] .calendar-event--inline-task .calendar-event-title{font-size:var(--font-size-xxs)}[data-test-skedpal="calendar-grid"] .calendar-event--inline-task .calendar-event-time{display:inline-flex;font-size:var(--font-size-xxs)}[data-test-skedpal="calendar-grid"] .calendar-event--dragging .calendar-event-time{display:flex!important;white-space:nowrap}}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"] .calendar-event{transition:none;box-shadow:none}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"] .calendar-event:not(.calendar-event--pinned):not([data-event-pinned="true"]) .calendar-event-pin-ribbon{opacity:0!important;visibility:hidden!important;pointer-events:none!important;transition:none!important}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"] .calendar-event--pinned,')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"] [data-event-pinned="true"]{box-shadow:inset 0 var(--size-4px) 0 rgba(var(--color-lime-400-rgb),.98)}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"] .calendar-event--selected[data-event-pinned="true"]{box-shadow:inset var(--size-3px) 0 0 var(--calendar-event-accent-color,rgba(var(--color-sky-400-rgb),.9)),inset 0 var(--size-4px) 0 rgba(var(--color-lime-400-rgb),.98)}')
    );
    assert.ok(
      css.includes('[data-test-skedpal="calendar-grid"][data-calendar-scrolling="true"] .open-in-new-tab-icon{opacity:0!important;transform:none!important;transition:none!important}')
    );
  });

  it("adds zones settings for scheduler caps", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('data-test-skedpal="settings-zones" data-settings-panel="zones"'));
    assert.ok(markup.includes('data-test-skedpal="task-zones-grid"'));
    assert.ok(markup.includes('data-test-skedpal="task-zone-actions"'));
    assert.ok(markup.includes('data-test-skedpal="task-zone-new"'));
    assert.ok(markup.includes('id="task-zone-modal"'));
    assert.ok(markup.includes('data-test-skedpal="task-zone-modal"'));
    assert.ok(markup.includes('role="dialog"'));
    assert.ok(markup.includes('id="task-zone-form"'));
    assert.ok(markup.includes('id="task-zone-name"'));
    assert.ok(markup.includes('id="task-zone-max-day"'));
    assert.ok(markup.includes('id="task-zone-max-week"'));
    assert.ok(markup.includes('id="task-zone-list"'));
  });

  it("adds task batch settings between zones and skills", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('data-test-skedpal="settings-task-batches" data-settings-panel="task-batches"'));
    assert.ok(markup.includes('data-test-skedpal="task-batches-section"'));
    assert.ok(markup.includes('data-test-skedpal="task-batches-grid"'));
    assert.ok(markup.includes('data-test-skedpal="task-batch-actions"'));
    assert.ok(markup.includes('data-test-skedpal="task-batch-new"'));
    assert.ok(markup.includes("Add Task Batch"));
    const taskBatchesGridIndex = markup.indexOf('data-test-skedpal="task-batches-grid"');
    const taskBatchesActionsIndex = markup.indexOf('data-test-skedpal="task-batch-actions"', taskBatchesGridIndex);
    const taskBatchesSubtitleIndex = markup.indexOf('data-test-skedpal="task-batches-subtitle"', taskBatchesGridIndex);
    assert.ok(taskBatchesGridIndex !== -1 && taskBatchesActionsIndex !== -1 && taskBatchesSubtitleIndex !== -1);
    assert.ok(taskBatchesActionsIndex < taskBatchesSubtitleIndex);
    assert.ok(markup.includes('id="task-batch-modal"'));
    assert.ok(markup.includes('data-test-skedpal="task-batch-modal"'));
    assert.ok(markup.includes('id="task-batch-form"'));
    assert.ok(markup.includes('id="task-batch-name"'));
    assert.ok(markup.includes('id="task-batch-list"'));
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
      css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-time,[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--all-day .calendar-event-time,[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-action-link,[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-streak-wrap,[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-pin-ribbon{display:none}')
    );
    assert.ok(
      !css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-complete,[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event-streak-wrap')
    );
    assert.ok(
      css.includes('.calendar-event--pinned,[data-event-pinned="true"]{border-color:rgba(var(--color-lime-300-rgb),.72)!important;background-image:linear-gradient(90deg,rgba(var(--color-lime-400-rgb),.98),rgba(var(--color-lime-300-rgb),.98));background-repeat:no-repeat;background-position:top left;background-size:100% var(--size-4px);box-shadow:inset 0 var(--size-4px) 0 rgba(var(--color-lime-400-rgb),.98),0 var(--size-2px) var(--size-6px) rgba(var(--color-black-rgb),.22)}')
    );
    assert.ok(
      css.includes(".calendar-event-pin-ribbon{position:absolute;top:var(--space-0-35);right:var(--space-0-35);display:flex;align-items:center;justify-content:center;width:var(--size-20px);height:var(--size-20px);border-radius:var(--radius-ui-sm);background:transparent;box-shadow:none;opacity:0;visibility:hidden;transform:translate3d(0, calc(var(--size-1px) * -1), 0);transition:opacity var(--motion-base) ease,transform var(--motion-base) ease,box-shadow var(--motion-base) ease,background var(--motion-base) ease}")
    );
    assert.ok(
      css.includes('.calendar-event:hover .calendar-event-pin-ribbon,.calendar-event--pinned .calendar-event-pin-ribbon,[data-event-pinned="true"] .calendar-event-pin-ribbon{opacity:1;visibility:visible;transform:translate3d(0, 0, 0)}')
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
      css.includes(".calendar-event-title-link-text{display:inline;line-height:1.08;padding-bottom:0;border-bottom:0;background:none;text-decoration:underline;text-decoration-color:currentColor;text-decoration-thickness:var(--size-1px);text-underline-offset:var(--size-2px)}")
    );
    assert.ok(
      css.includes(".calendar-event-title-actions .calendar-event-title-link:hover .open-in-new-tab-icon,.calendar-event-title-actions .calendar-event-title-link:focus-visible .open-in-new-tab-icon,.calendar-event-title-actions .calendar-event-action-link:hover .calendar-event-icon--video,.calendar-event-title-actions .calendar-event-action-link:focus-visible .calendar-event-icon--video{transform:none}")
    );
    assert.ok(
      css.includes(".calendar-event-streak{display:inline-flex!important;align-items:center!important;justify-content:center!important;min-width:var(--size-20px);height:var(--size-20px);padding:0 var(--space-0-25);border:0;border-radius:var(--radius-ui-sm);background:transparent;line-height:0!important;margin-top:0!important}")
    );
    assert.ok(
      css.includes(".calendar-event-pin-ribbon--active{border:0;background:transparent;box-shadow:none}")
    );
    assert.ok(
      css.includes(".calendar-event-pin--active{color:var(--color-lime-300)}")
    );
    assert.ok(
      css.includes('.calendar-event--grouped.calendar-event--pinned,.calendar-event--grouped[data-event-pinned="true"]{box-shadow:inset 0 var(--size-4px) 0 rgba(var(--color-lime-400-rgb),.98),0 var(--size-2px) var(--size-6px) rgba(var(--color-black-rgb),.22)}')
    );
    assert.ok(
      css.includes(".calendar-event-pin svg{display:block;width:var(--size-12px);height:var(--size-12px)}")
    );
    assert.ok(
      css.includes(".calendar-event-icon svg{display:block;width:100%;height:100%}")
    );
    assert.ok(
      css.includes(".calendar-event-icon--notes{color:var(--color-amber-300);opacity:1;line-height:1;vertical-align:-0.125em}")
    );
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
      css.includes(".calendar-toolbar-nav-group{display:flex;align-items:center;gap:var(--space-0-5);padding:var(--space-0-25);border:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.72);border-radius:var(--radius-ui-sm);background:linear-gradient(180deg,rgba(var(--color-slate-950-rgb),.84),rgba(var(--color-slate-900-rgb),.78));box-shadow:0 12px 24px rgba(var(--color-black-rgb),.16)}")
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
    assert.ok(markup.includes('viewBox="0 0 24 24" width="24" height="24" fill="currentColor" data-test-skedpal="notification-toggle-icon"'));
    assert.ok(markup.includes('data-test-skedpal="notification-toggle-badge"'));
    assert.ok(markup.includes('data-test-skedpal="notification-toggle-badge-count"'));
    assert.ok(markup.includes('data-test-skedpal="notification-toggle-badge-count-header"'));
    assert.ok(markup.includes('class="notification-toggle-badge absolute hidden h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[color:var(--color-red-600)] px-[2px] text-[10px] font-bold leading-none text-white"'));
    assert.ok(css.includes(".notification-toggle-badge{top:calc(var(--size-3px) + var(--size-2px));right:calc(var(--size-3px) + var(--size-2px));align-items:center;justify-content:center;height:calc(var(--size-16px) + var(--size-1px));min-width:calc(var(--size-16px) + var(--size-1px));padding:0 var(--size-2px);border:0;box-sizing:border-box;box-shadow:0 var(--size-2px) var(--size-6px) rgba(var(--color-black-rgb),.28);font-size:10px;font-weight:var(--font-weight-bold);font-variant-numeric:tabular-nums;letter-spacing:0;line-height:1;text-align:center;z-index:1}"));
    assert.ok(css.includes(".notification-toggle-badge:not(.hidden){display:grid;grid-template-columns:1fr;grid-template-rows:1fr;place-items:center}"));
    assert.ok(css.includes(".notification-toggle-badge__count{display:grid;place-items:center;align-self:stretch;justify-self:stretch;width:100%;height:100%;font-size:11px;font-weight:var(--font-weight-bold);line-height:1;text-align:center;font-variant-numeric:tabular-nums;letter-spacing:0}"));
    assert.ok(css.includes('[data-test-skedpal="notification-toggle-icon"],[data-test-skedpal="notification-toggle-header-icon"]{overflow:visible;color:currentColor}'));
    assert.ok(css.includes('.notification-toggle--empty [data-test-skedpal="notification-toggle-icon"],.notification-toggle--empty [data-test-skedpal="notification-toggle-header-icon"]{opacity:.45;transition:opacity var(--motion-base) ease}'));
    assert.ok(markup.includes('data-test-skedpal="notifications-view"'));
    assert.ok(markup.includes('data-test-skedpal="notifications-view-header"'));
    assert.ok(markup.includes('data-test-skedpal="notifications-view-title"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-select-all"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-mark-read"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-panel"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-tab-notifications"'));
    assert.ok(markup.includes('data-test-skedpal="notification-center-tab-activities"'));
    assert.ok(markup.includes('aria-label="Notifications"'));
    assert.ok(/id="notification-toggle"[\s\S]*?data-skedpal-tooltip-ignore="true"[\s\S]*?data-test-skedpal="notification-toggle"/.test(markup));
    assert.ok(/id="notification-toggle-header"[\s\S]*?data-skedpal-tooltip-ignore="true"[\s\S]*?data-test-skedpal="notification-toggle-header"/.test(markup));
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
    assert.ok(
      css.includes(".sidebar-version{margin-top:auto;padding:var(--space-0-75) var(--space-0-9) var(--space-0-25);color:var(--color-slate-400);font-size:var(--font-size-xs);font-weight:var(--font-weight-semibold);letter-spacing:var(--letter-spacing-wide);line-height:var(--line-height-tight);opacity:.58}")
    );

    const navIndex = markup.indexOf('class="sidebar-nav"');
    const versionIndex = markup.indexOf('data-test-skedpal="sidebar-version"');
    const asideEndIndex = markup.indexOf("</aside>");
    assert.ok(navIndex !== -1 && versionIndex !== -1 && asideEndIndex !== -1);
    assert.ok(navIndex < versionIndex);
    assert.ok(versionIndex < asideEndIndex);
  });

  it("keeps Google Calendar and Backup on dedicated settings rows", () => {
    const markup = readProjectFile("pages", "partials", "app-shell.html");
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(
      markup.includes(
        'class="settings-general-actions" data-test-skedpal="google-calendar-actions"'
      )
    );
    const actionsIndex = markup.indexOf('data-test-skedpal="google-calendar-actions"');
    const disconnectIndex = markup.indexOf('data-test-skedpal="google-calendar-disconnect"');
    const toggleIndex = markup.indexOf('data-test-skedpal="google-calendar-section-toggle"');
    assert.ok(actionsIndex !== -1 && disconnectIndex !== -1 && toggleIndex !== -1);
    assert.ok(actionsIndex < disconnectIndex);
    assert.ok(disconnectIndex < toggleIndex);
    assert.ok(css.includes('[data-test-skedpal="backup-trim"],[data-test-skedpal="google-calendar-disconnect"]{border:var(--size-1px) solid rgba(var(--color-red-400-rgb),.45);'));
  });

  it("groups feedback controls with one-off notifications", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const markup = readProjectFile("pages", "partials", "app-shell.html");

    assert.ok(markup.includes('data-test-skedpal="settings-feedback-notifications"'));
    assert.ok(markup.includes('class="settings-general-card__header" data-test-skedpal="animations-header"'));
    assert.ok(markup.includes('class="settings-general-card__title-block" data-test-skedpal="animations-title-block"'));
    assert.ok(markup.includes('class="settings-general-switch-list" data-test-skedpal="sound-animations-controls"'));
    assert.ok(markup.includes('data-test-skedpal="task-completion-sound-enabled-control"'));
    assert.ok(markup.includes('data-test-skedpal="animations-enabled-control"'));
    assert.ok(markup.includes('data-test-skedpal="feedback-notifications-separator"'));
    assert.ok(markup.includes('data-test-skedpal="stale-one-off-task-days-input-row"'));
    assert.ok(css.includes(".settings-switch-list{display:grid;gap:var(--space-0-75);width:100%}"));
    assert.ok(css.includes("@media (min-width:768px){.settings-switch-list{grid-template-columns:repeat(2,minmax(0,1fr))}}"));
    assert.ok(css.includes(".settings-switch-list--stack{grid-template-columns:minmax(0,1fr)}"));
    assert.ok(css.includes(".settings-switch-list--fit{width:fit-content;max-width:100%}"));
    assert.ok(css.includes(".settings-switch--compact{min-height:var(--space-2-25);padding:var(--space-0-45) var(--space-0-65);gap:var(--space-0-75);border-color:rgba(var(--color-slate-700-rgb),.72);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-900-rgb),.72);box-shadow:none}"));
    assert.ok(
      css.includes(
        ".settings-switch__input:checked+.settings-switch__track{background:rgba(var(--color-lime-400-rgb),.22);border-color:rgba(var(--color-lime-400-rgb),.72);box-shadow:0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.18)}"
      )
    );
    assert.ok(
      css.includes(
        ".settings-switch__input:checked+.settings-switch__track .settings-switch__thumb{transform:translateX(var(--size-14px));background:linear-gradient(180deg,var(--color-lime-200),var(--color-lime-400))}"
      )
    );
  });
});
