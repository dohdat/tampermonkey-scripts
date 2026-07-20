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

describe("subsection modal layout", () => {
  it("groups subsection fields into the redesigned layout sections", () => {
    const markup = readProjectFile("pages", "partials", "modals.html");
    const topGridIndex = markup.indexOf('data-test-skedpal="subsection-modal-top-grid"');
    const dividerIndex = markup.indexOf('data-test-skedpal="subsection-modal-divider"');
    const temporalGridIndex = markup.indexOf('data-test-skedpal="subsection-modal-temporal-grid"');
    const bottomGridIndex = markup.indexOf('data-test-skedpal="subsection-modal-bottom-grid"');

    assert.ok(topGridIndex > -1, "expected a top grid for name, title, and reference link");
    assert.ok(dividerIndex > topGridIndex, "expected the temporal divider after the top grid");
    assert.ok(temporalGridIndex > dividerIndex, "expected a temporal grid after the divider");
    assert.ok(bottomGridIndex > temporalGridIndex, "expected scheduling and timemap cards below");
    assert.ok(markup.includes('data-test-skedpal="subsection-modal-scheduling-card"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-modal-scheduling-column"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-modal-timemaps-card"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-modal-favorites-card"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-modal-favorites-title"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-template-select"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-schedule-group-id"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-schedule-group-wrap"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-schedule-group-name"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-schedule-group-options"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-schedule-group-clear"'));
    assert.ok(readProjectFile("pages", "index.html").includes('data-test-skedpal="subsection-task-schedule-group-name"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-scheduling-disabled-field"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-scheduling-disabled"'));
    assert.ok(markup.includes("Exclude tasks in this subsection from scheduling"));
    assert.ok(markup.includes('data-test-skedpal="subsection-show-empty-favorite-field"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-show-empty-favorite"'));
    assert.ok(markup.includes("Keep visible in Favorites when empty"));
    assert.ok(readProjectFile("pages", "index.html").includes('data-test-skedpal="subsection-show-empty-favorite"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-timemap-options"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-timemap-overrides"'));
    assert.ok(readProjectFile("pages", "index.html").includes('data-test-skedpal="subsection-timemap-overrides"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-deadline-clear"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-start-from-clear"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-deadline-date-icon"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-start-from-date-icon"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-duration-input"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-duration-sync-btn"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-min-block-input"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-duration-increase"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-duration-decrease"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-min-block-increase"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-min-block-decrease"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-priority-dropdown"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-priority-trigger"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-priority-menu"'));
    assert.ok(markup.includes('type="text"'));
    assert.ok(markup.includes('inputmode="numeric"'));
    assert.ok(markup.includes('<option value="5">P1</option>'));
    assert.ok(markup.includes('<option value="4">P2</option>'));
    assert.ok(markup.includes('<option value="3" selected>P3</option>'));
  });

  it("defines subsection-specific layout styles for the redesigned modal", () => {
    const styles = readProjectFile("styles", "tailwind.input.css");

    assert.ok(styles.includes('[data-test-skedpal="subsection-modal-panel"]{position:relative}'));
    assert.ok(styles.includes(".subsection-modal__form{padding:var(--space-0-85) var(--space-1-25) var(--space-5);gap:var(--space-0-85);scroll-padding-bottom:var(--space-5)}"));
    assert.ok(styles.includes(".subsection-modal__layout{display:flex;flex-direction:column;gap:var(--space-1);padding-bottom:var(--space-1)}"));
    assert.ok(styles.includes(".task-modal__panel:has(> .task-modal__header) .task-modal__actions.subsection-modal__actions{position:absolute;right:0;bottom:0;left:0;z-index:3;margin:0;padding:var(--space-0-75) var(--space-1-25) var(--space-0-85);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));box-shadow:0 calc(var(--size-1px) * -1) 0 rgba(var(--color-slate-700-rgb),.72),0 -18px 28px rgba(var(--color-slate-900-rgb),.88)}"));
    assert.ok(styles.includes(".subsection-modal__grid--top{grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}"));
    assert.ok(styles.includes(".subsection-modal__grid--temporal{grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;column-gap:var(--space-0-65);row-gap:var(--space-0-65)}"));
    assert.ok(styles.includes(".subsection-modal__grid--temporal>[data-test-skedpal=\"subsection-modal-duration-field\"]{grid-column:1;grid-row:1;min-width:0}"));
    assert.ok(styles.includes(".subsection-duration-sync-slot{grid-column:1/3;grid-row:1}"));
    assert.ok(styles.includes(".subsection-duration-sync-slot + [data-test-skedpal=\"subsection-modal-min-block-field\"]{grid-column:2;grid-row:1;min-width:0}"));
    assert.ok(styles.includes(".subsection-modal__grid--temporal>[data-test-skedpal=\"subsection-modal-priority-field\"]{grid-column:3;grid-row:1;min-width:0}"));
    assert.ok(styles.includes("@media (max-width:767px){.subsection-modal__grid--temporal{grid-template-columns:repeat(2,minmax(0,1fr))}.subsection-modal__grid--temporal>[data-test-skedpal=\"subsection-modal-priority-field\"]{grid-column:1/-1;grid-row:2}}"));
    assert.ok(styles.includes(".subsection-modal__divider::before,.subsection-modal__divider::after{content:\"\";"));
    assert.ok(styles.includes(".subsection-modal__split{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));"));
    assert.ok(styles.includes(".subsection-modal__column{display:flex;flex-direction:column;gap:var(--space-0-85);min-height:100%}"));
    assert.ok(styles.includes(".subsection-modal__column .subsection-modal__card,.subsection-modal__card--compact{min-height:0}"));
    assert.ok(styles.includes('[data-test-skedpal="subsection-modal-scheduling-card"]{gap:var(--space-0-55);padding:var(--space-0-65)}'));
    assert.ok(styles.includes('[data-test-skedpal="subsection-modal-scheduling-card"] .subsection-modal__card-body{gap:var(--space-0-45)}'));
    assert.ok(styles.includes('[data-test-skedpal="subsection-modal-scheduling-card"] .field-input,[data-test-skedpal="subsection-modal-scheduling-card"] .priority-dropdown__trigger{min-height:var(--space-2-25);padding-top:var(--space-0-35);padding-bottom:var(--space-0-35)}'));
    assert.ok(styles.includes(".timemap-pills label{opacity:.58;filter:grayscale(1) saturate(.2);"));
    assert.ok(styles.includes(".timemap-pills label:has(input:checked){opacity:1;filter:none;"));
    assert.ok(styles.includes(".subsection-modal__form select.field-input{color-scheme:dark}"));
    assert.ok(styles.includes(".subsection-modal__form select.field-input,.subsection-modal__form button.field-input{cursor:pointer}"));
    assert.ok(styles.includes(".subsection-modal__form .field-input:hover,.subsection-modal__form .priority-dropdown__trigger:hover{border-color:rgba(var(--color-lime-400-rgb),.58)!important;box-shadow:var(--shadow-input),0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.18)}"));
    assert.ok(styles.includes(".subsection-modal__option-group{display:flex;flex-direction:column;gap:var(--space-0-25)}"));
    assert.ok(styles.includes(".subsection-modal__checkbox-row{display:flex;align-items:center;"));
    assert.ok(styles.includes("min-height:var(--size-24px);padding:0;border:0;background:transparent;font-size:var(--font-size-sm)"));
    assert.ok(styles.includes("color:var(--color-slate-200);cursor:pointer;user-select:none}"));
    assert.ok(styles.includes(".subsection-modal__checkbox{width:var(--space-0-95);height:var(--space-0-95);accent-color:var(--color-lime-400);cursor:pointer}"));
    assert.ok(styles.includes(".subsection-modal__form .priority-dropdown__trigger{min-height:calc(var(--space-2-5) + var(--size-4px));padding-top:var(--space-0-45);padding-bottom:var(--space-0-45);font-size:var(--font-size-sm);line-height:var(--line-height-tight);border-color:rgba(var(--color-slate-700-rgb),.85)!important;background:rgba(var(--color-slate-900-rgb),.92)}"));
    assert.ok(styles.includes(".subsection-modal__form select.field-input option,.subsection-modal__form select.field-input optgroup{background:var(--color-slate-900);color:var(--color-slate-200)}"));
    assert.ok(styles.includes(".priority-dropdown__trigger{width:100%;display:flex;align-items:center;gap:var(--space-0-75);border:var(--size-1px) solid var(--color-slate-700)!important;"));
    assert.ok(styles.includes(".priority-dropdown__option--active{border-color:var(--color-lime-400)!important;background:rgba(var(--color-slate-800-rgb),.9)}"));
    assert.ok(styles.includes(".field-clear-btn.hidden{display:none!important}"));
    assert.ok(styles.includes(".field-input--stepped{padding-right:34px}"));
    assert.ok(styles.includes(".field-stepper{position:absolute;right:6px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:2px}"));
    assert.ok(styles.includes(".field-stepper-btn--up::before{border-bottom:5px solid currentColor}"));
    assert.ok(styles.includes(".field-stepper-btn--down::before{border-top:5px solid currentColor}"));
    assert.ok(styles.includes("@media (max-width:767px){.subsection-modal__field--span-2{grid-column:auto}}"));
  });
});
