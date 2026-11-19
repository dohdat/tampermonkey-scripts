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
    assert.ok(css.includes("@keyframes modalOverlayFadeIn"));
    assert.ok(css.includes("@keyframes taskModalPanelIn"));
    assert.ok(css.includes("@keyframes taskDropSettleFlash"));
    assert.ok(css.includes("@keyframes taskQuickAddIn{from{opacity:0}to{opacity:1}}"));
    assert.ok(!css.includes("@keyframes taskTitleInlineEditIn"));
    const dropSettleKeyframes = css
      .split("\n")
      .find((line) => line.startsWith("@keyframes taskDropSettleFlash")) || "";
    assert.ok(dropSettleKeyframes.includes("box-shadow:"));
    assert.ok(!dropSettleKeyframes.includes("transform:"));
    assert.ok(css.includes("@keyframes taskReorderMarkerLineIn"));
    assert.ok(css.includes("@keyframes taskReorderMarkerDotIn"));
    assert.ok(css.includes("@keyframes appViewIn"));
    assert.ok(css.includes(".calendar-event-modal__panel{animation:calendarModalIn .1s ease-out}"));
    assert.ok(css.includes(".calendar-event-modal__panel{transition:none}"));
    assert.ok(css.includes("@keyframes taskModalPanelIn{from{opacity:0;transform:translateY(8px) scale(.996)}to{opacity:1;transform:translateY(0) scale(1)}}"));
    assert.ok(css.includes("@keyframes notificationCenterIn{0%{opacity:0;transform:translateY(-4px) scale(.992)}100%{opacity:1;transform:translateY(0) scale(1)}}"));
    assert.ok(css.includes("@keyframes appViewIn{0%{opacity:0;transform:translateY(6px) scale(.997)}100%{opacity:1;transform:translateY(0) scale(1)}}"));
    assert.ok(css.includes(".task-modal:not(.hidden){animation:modalOverlayFadeIn"));
    assert.ok(css.includes(".task-modal .task-modal__panel{animation:taskModalPanelIn"));
    assert.ok(css.includes(".task-modal[data-task-form-skip-open-animation=\"true\"]:not(.hidden),.task-modal[data-task-form-skip-open-animation=\"true\"] .task-modal__panel{animation:none}"));
    assert.ok(css.includes(".task-modal[data-repeat-complete-skip-open-animation=\"true\"]:not(.hidden),.task-modal[data-repeat-complete-skip-open-animation=\"true\"] .repeat-complete-panel{animation:none}"));
    assert.ok(css.includes(".date-picker-modal[data-date-picker-skip-open-animation=\"true\"]:not(.hidden),.date-picker-modal[data-date-picker-skip-open-animation=\"true\"] .date-picker-panel{animation:none}"));
    assert.ok(css.includes(".task-card-shell--drop-settle [data-test-skedpal=\"task-card-surface\"]{animation:taskDropSettleFlash .52s ease-out}"));
    assert.ok(css.includes(".task-card-shell--quick-add [data-test-skedpal=\"task-card-surface\"]{animation:taskQuickAddIn var(--motion-fast) ease-out both}"));
    assert.ok(!css.includes("animation:taskTitleInlineEditIn"));
    assert.ok(css.includes("animation:taskReorderMarkerLineIn .3s ease-out"));
    assert.ok(css.includes("animation:taskReorderMarkerDotIn .3s ease-out"));
    assert.ok(css.includes(".view:not(.hidden){animation:appViewIn"));
    assert.ok(css.includes('.view[data-suppress-view-animation="true"]:not(.hidden){animation:none}'));
    assert.ok(!css.includes('[data-test-skedpal="app-shell"][data-active-view="calendar"] [data-test-skedpal="calendar-view"]:not(.hidden){animation:none}'));
    assert.ok(css.includes(".notification-center{"));
    assert.ok(css.includes(".sidebar-fav-group-list,.sidebar-fav-sub-list{"));
    assert.ok(css.includes("transition:max-height var(--motion-fast) ease,opacity var(--motion-fast) ease,transform var(--motion-fast) ease"));
    assert.ok(css.includes(".sidebar-fav-group-list[data-collapsed=\"true\"],.sidebar-fav-sub-list[data-collapsed=\"true\"]{opacity:0;transform:translateY(-4px)}"));
    assert.ok(css.includes(".sidebar-fav-group-chevron{display:flex;align-items:center;justify-content:center;flex:0 0 var(--size-20px);width:var(--size-20px);height:var(--size-20px);color:var(--color-slate-300);opacity:0;transition:transform var(--motion-fast) ease,opacity var(--motion-fast) ease,color var(--motion-fast) ease}"));
    assert.ok(css.includes(".sidebar-fav-group-header:hover .sidebar-fav-group-chevron,.sidebar-fav-group-header:focus-visible .sidebar-fav-group-chevron{color:var(--color-slate-100);opacity:1}"));
    assert.ok(css.includes(".sidebar-fav-item{display:flex;box-sizing:border-box;align-items:center;gap:var(--space-0-4);width:100%;max-width:100%;min-width:0;min-height:var(--size-35px);overflow:hidden;"));
    assert.ok(css.includes(".sidebar-fav-count{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:var(--size-20px);height:var(--size-18px);"));
    assert.ok(css.includes(".sidebar-fav-item.is-active,.sidebar-fav-group-header.is-active{background:rgba(var(--color-slate-600-rgb), .58);color:var(--color-slate-100);box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-white-rgb), .03),0 10px 20px rgba(var(--color-black-rgb), .16)}"));
    assert.ok(css.includes(".sidebar-fav-sub-toggle{display:flex;align-items:center;justify-content:center;flex:0 0 var(--size-20px);width:var(--size-20px);height:var(--size-20px);color:var(--color-slate-300);opacity:0;transition:opacity var(--motion-fast) ease,color var(--motion-fast) ease}"));
    assert.ok(css.includes(".sidebar-fav-item:hover .sidebar-fav-sub-toggle,.sidebar-fav-item:focus-visible .sidebar-fav-sub-toggle{color:var(--color-slate-100);opacity:1}"));
  });

  it("disables the added UI animations when reduced motion is requested", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(':root[data-animations-enabled="false"]{--motion-fast:0s;--motion-disclosure:0s;--motion-base:0s;--motion-ui:0s;--motion-medium:0s;--motion-slow:0s}'));
    assert.ok(css.includes(':root[data-animations-enabled="false"] *,:root[data-animations-enabled="false"] :before,:root[data-animations-enabled="false"] :after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important;scroll-behavior:auto!important}'));
    assert.ok(css.includes("@media (prefers-reduced-motion: reduce){"));
    assert.ok(css.includes(".task-modal,"));
    assert.ok(css.includes(".task-modal .task-modal__panel,"));
    assert.ok(css.includes(".notification-center,"));
    assert.ok(css.includes(".view,"));
    assert.ok(css.includes("animation:none"));
  });

  it("keeps calendar event delete controls high contrast", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".calendar-event-delete{"));
    assert.ok(css.includes("width:var(--size-20px);height:var(--size-20px)"));
    assert.ok(css.includes("border:var(--size-1px) solid rgba(var(--color-red-400-rgb), .72)!important"));
    assert.ok(css.includes("background:rgba(var(--color-slate-980-rgb), .92)"));
    assert.ok(css.includes("color:var(--color-red-400)!important"));
    assert.ok(css.includes(".calendar-event:hover .calendar-event-delete,.calendar-event:focus-within .calendar-event-delete,.calendar-event-delete:focus-visible{opacity:1;pointer-events:auto}"));
  });

  it("keeps selected calendar events marked with a left accent", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const selectedRule = css.match(/\.calendar-event--selected\{[^}]+\}/)?.[0] || "";

    assert.ok(css.includes(".calendar-event--selected{"));
    assert.ok(selectedRule.includes("border-color:var(--calendar-event-accent-color,rgba(var(--color-sky-400-rgb),.72))!important"));
    assert.ok(selectedRule.includes("box-shadow:inset var(--size-3px) 0 0 var(--calendar-event-accent-color,rgba(var(--color-sky-400-rgb),.9))"));
    assert.ok(selectedRule.includes("transform:translate3d(0,0,0)"));
    assert.ok(!selectedRule.includes("calc(var(--size-1px) * -1)"));
    assert.ok(!css.includes(".calendar-event--selected::before"));
    assert.ok(css.includes(".calendar-event--selected.calendar-event--pinned,.calendar-event--selected[data-event-pinned=\"true\"]{box-shadow:inset var(--size-3px) 0 0 var(--calendar-event-accent-color,rgba(var(--color-sky-400-rgb),.9)),inset 0 var(--size-4px) 0 rgba(var(--color-lime-400-rgb),.98)"));
    assert.ok(css.includes(".calendar-event--selected.calendar-event--grouped{box-shadow:inset var(--size-3px) 0 0 var(--calendar-event-accent-color,rgba(var(--color-sky-400-rgb),.9)),0 var(--size-2px) var(--size-6px) rgba(var(--color-black-rgb),.22)}"));
    assert.ok(!selectedRule.includes("border-color:rgba(var(--color-amber-400-rgb),.92)!important"));
    assert.ok(!selectedRule.includes("border-color:rgba(var(--color-white-rgb),.72)!important"));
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
    assert.ok(css.includes(".calendar-event--external{background:var(--color-slate-800)"));
    assert.ok(css.includes(".calendar-event--draft{background:var(--color-slate-800)"));
    assert.ok(css.includes(".calendar-now-indicator{position:absolute;z-index:2;"));
    assert.ok(css.includes(".calendar-event--past,.calendar-event--future-start{filter:saturate(.72) brightness(.78)}"));
    assert.ok(!css.includes(".calendar-event--past{opacity:"));
    assert.ok(!css.includes(".calendar-event--future-start{opacity:"));
    assert.ok(css.includes("color:var(--color-amber-300);cursor:pointer;touch-action:none"));
  });

  it("keeps reminder alert task cards from blinking", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".task-card--reminder-alert{border-radius:var(--radius-ui-sm)}"));
    assert.ok(!css.includes("reminderCardPulse"));
    assert.ok(!css.includes(".task-card--reminder-alert{border-radius:var(--radius-ui-sm);animation"));
  });

  it("does not keep task drag handles visible from focused child controls", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".task-card-shell:hover .task-drag-handle,.task-drag-handle:hover,.task-drag-handle:focus-visible"));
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

    assert.ok(css.includes(".task-card-shell:hover .task-complete-btn,.task-complete-btn:focus-visible"));
    assert.ok(css.includes(".task-card-shell:hover .task-collapse-btn,.task-collapse-btn:focus-visible"));
    assert.ok(css.includes('[data-test-skedpal="task-duration"]{align-items:center;justify-content:center;width:var(--size-35px);min-width:var(--size-35px);height:var(--size-26px);min-height:var(--size-26px);padding:0;border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-800-rgb),.32);color:rgba(var(--color-slate-300-rgb),.72);line-height:1;opacity:.72;cursor:default;user-select:none;transition:none}'));
    assert.ok(css.includes('.task-card-shell:hover [data-test-skedpal="task-duration"]{'));
    assert.ok(!css.includes(".task-card-shell:focus-within .task-complete-btn"));
    assert.ok(!css.includes(".task-card-shell:focus-within .task-collapse-btn"));
    assert.ok(!css.includes('.task-card-shell:focus-within [data-test-skedpal="task-duration"]'));
  });

  it("does not keep section header action strips visible from focused child controls", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes(".title-hover-group:hover .title-actions{opacity:1;pointer-events:auto}"));
    assert.ok(css.includes(".title-hover-group:has(.title-actions :focus-visible) .title-actions{opacity:1;pointer-events:auto}"));
    assert.ok(!css.includes(".title-hover-group:focus-within .title-actions"));
    assert.ok(!css.includes(".section-title-row:focus-within [data-test-skedpal=\"section-drag-handle\"]"));
    assert.ok(!css.includes(".subsection-title-row:focus-within [data-test-skedpal=\"subsection-drag-handle\"]"));
  });

  it("keeps TimeMap card action buttons from moving on hover", () => {
    const css = readProjectFile("styles", "tailwind.input.css");
    const editTransitionRule = css.match(/\.timemap-edit-btn\{[^}]+\}/)?.[0] || "";
    const editHoverRule = css.match(/\.timemap-edit-btn:hover\{[^}]+\}/)?.[0] || "";

    assert.ok(editTransitionRule.includes("transition:filter var(--motion-base) ease,box-shadow var(--motion-base) ease"));
    assert.ok(!editTransitionRule.includes("transform"));
    assert.ok(!editHoverRule.includes("transform"));
    assert.ok(css.includes('[data-test-skedpal="timemap-card"] [data-test-skedpal="timemap-actions"] .title-icon-btn{transform:none!important}'));
    assert.ok(css.includes('[data-test-skedpal="timemap-card"] [data-test-skedpal="timemap-actions"] .title-icon-btn:hover,[data-test-skedpal="timemap-card"] [data-test-skedpal="timemap-actions"] .title-icon-btn:focus-visible{transform:none!important}'));
  });

  it("keeps week calendar event titles inset from the left border", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event{padding:var(--space-0-35) var(--size-8px);border-radius:var(--radius-ui-sm)}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--task .calendar-event-complete{top:calc(var(--space-0-15) + var(--size-1px))}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event{padding:var(--size-4px) var(--size-6px) var(--size-4px) var(--size-8px);border-radius:var(--radius-ui-sm);box-shadow:0 8px 18px rgba(var(--color-black-rgb),.14)}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--task .calendar-event-title,'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--task .calendar-event-time{padding-left:calc(var(--size-20px) + var(--space-0-45));padding-right:0}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--external .calendar-event-title{padding-left:calc(var(--size-4px) + var(--space-0-35));padding-right:0}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="week"] .calendar-event--external .calendar-event-title{padding-left:calc(var(--size-10px) + var(--size-4px));padding-right:0}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="day"] .calendar-event--external .calendar-event-title,'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="three"] .calendar-event--external .calendar-event-title{padding-left:calc(var(--size-20px) + var(--space-0-15) - var(--size-12px) - var(--space-0-35))}'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="day"] .calendar-event--task .calendar-event-complete,'));
    assert.ok(css.includes('[data-test-skedpal="app-main-content"][data-calendar-view-mode="three"] .calendar-event--task .calendar-event-complete{top:calc(var(--space-0-35) - var(--size-2px))}'));
    assert.ok(css.includes('.calendar-event{position:absolute;z-index:1;'));
    assert.ok(css.includes(".calendar-event-complete__icon{display:inline-flex;align-items:center;justify-content:center;transition:opacity var(--motion-base) ease}"));
    assert.ok(!css.includes(".calendar-event-complete__icon--hover{position:absolute;inset:0;opacity:0;transform:scale(.72)}"));
  });
});
