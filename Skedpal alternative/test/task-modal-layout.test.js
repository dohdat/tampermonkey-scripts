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

function readTaskModalMarkupSources() {
  return [
    readProjectFile("pages", "index.html"),
    readProjectFile("pages", "partials", "modals.html")
  ];
}

function readTimeMapMarkupSources() {
  return [
    readProjectFile("pages", "index.html"),
    readProjectFile("pages", "partials", "app-shell.html"),
    readProjectFile("pages", "partials", "modals.html")
  ];
}

describe("task modal layout", () => {
  it("gives quick-add saves a stable visual handoff", () => {
    const css = readProjectFile("styles", "tailwind.css");
    assert.ok(css.includes('.task-add-row--saving{opacity:.74;transition:opacity var(--motion-fast) ease}'));
    assert.ok(css.includes('.task-add-row--saving [data-test-skedpal=task-add-input]{border-color:rgba(var(--color-lime-400-rgb),.52);'));
  });

  it("keeps the task intake modal on shared field primitives", () => {
    const markup = readProjectFile("pages", "partials", "modals.html");

    assert.ok(markup.includes('data-test-skedpal="task-modal-panel"'));
    assert.ok(markup.includes('data-test-skedpal="task-title-header"'));
    assert.ok(markup.includes('for="task-title"'));
    assert.ok(markup.includes('data-test-skedpal="task-priority-dropdown"'));
    assert.ok(markup.includes('data-test-skedpal="task-duration-stepper"'));
    assert.ok(markup.includes('data-test-skedpal="task-min-block-stepper"'));
    assert.ok(markup.includes('data-test-skedpal="task-duration-sync-btn"'));
    assert.ok(markup.includes('data-test-skedpal="task-template-select"'));
    assert.ok(markup.includes('data-test-skedpal="task-zone-select"'));
    assert.ok(markup.includes('data-test-skedpal="task-suppress-missed-repeat-notifications-input"'));
    assert.ok(markup.includes('class="task-repeat-option-field task-repeat-alert-field cursor-pointer hidden"'));
    assert.ok(markup.includes('class="task-repeat-option-field task-repeat-ordered-field hidden"'));
    assert.ok(markup.includes('class="task-repeat-option-row task-repeat-alert-row"'));
    assert.ok(markup.includes('class="task-repeat-option-row task-repeat-ordered-row"'));
    assert.ok(markup.includes('class="task-repeat-option-input"'));
    assert.ok(markup.includes('data-test-skedpal="task-repeat-option-check"'));
    assert.ok(markup.includes('class="task-repeat-options" data-test-skedpal="task-repeat-options"'));
    assert.ok(markup.indexOf('data-test-skedpal="task-repeat-ordered-field"') < markup.indexOf('data-test-skedpal="task-suppress-missed-repeat-notifications-field"'));
    assert.ok(markup.includes('Repeat subtasks in order'));
    assert.ok(markup.includes('Skip missed repeat alerts'));
    assert.ok(markup.indexOf('data-test-skedpal="task-suppress-missed-repeat-notifications-field"') < markup.indexOf('data-test-skedpal="task-repeat-end-date"'));
    assert.ok(!markup.includes('Keep count'));
    assert.ok(!markup.includes('data-test-skedpal="task-streak-enabled-wrap"'));
    assert.ok(markup.includes('data-test-skedpal="task-schedule-group-id"'));
    assert.ok(markup.includes('data-test-skedpal="task-schedule-group-wrap"'));
    assert.ok(markup.includes('data-test-skedpal="task-schedule-group-name"'));
    assert.ok(markup.includes('data-test-skedpal="task-schedule-group-trigger"'));
    assert.ok(markup.includes('data-test-skedpal="task-schedule-group-summary"'));
    assert.ok(markup.includes('data-test-skedpal="task-schedule-group-search"'));
    assert.ok(markup.includes('data-test-skedpal="task-schedule-group-options"'));
    assert.ok(markup.includes('data-test-skedpal="task-schedule-group-clear"'));
    assert.ok(markup.includes('data-test-skedpal="task-subsection-search"'));
    assert.ok(!markup.includes('data-placeholder="Add notes..."'));
    assert.ok(!markup.includes('data-test-skedpal="task-notes-editor-wrap"'));
    assert.ok(!markup.includes('data-test-skedpal="task-notes-editor"'));
    assert.ok(markup.includes('data-test-skedpal="task-notes-input"'));
    assert.ok(markup.includes('Links'));
    assert.ok(markup.includes('data-test-skedpal="task-start-from-date-icon"'));
    assert.ok(markup.includes('data-test-skedpal="task-deadline-date-icon"'));
    assert.ok(markup.includes('class="task-modal__section-grid task-modal__section-grid--scheduling task-modal__section-full"'));
    assert.ok(markup.includes('data-test-skedpal="task-start-from-field"'));
    assert.ok(markup.includes('data-test-skedpal="task-deadline-field"'));
    assert.ok(markup.includes('class="task-modal__section task-modal__section--setup"'));
    assert.ok(markup.includes('data-test-skedpal="task-modal-section-time-title"'));
    assert.ok(markup.includes('Setup'));
    assert.ok(markup.includes('data-test-skedpal="task-modal-section-setup-stack"'));
    assert.ok(markup.includes('data-test-skedpal="task-modal-section-time-grid"'));
    assert.ok(markup.includes('data-test-skedpal="task-modal-section-organization-grid"'));
    assert.ok(markup.includes('class="task-modal__section-grid task-modal__section-grid--organization"'));
    assert.ok(!markup.includes('data-test-skedpal="task-modal-section-organization"'));
    assert.ok(!markup.includes('data-test-skedpal="task-modal-section-organization-title"'));
    assert.ok(!markup.includes('Time &amp; Duration'));
    assert.ok(!markup.includes('Time & Duration'));
    assert.ok(markup.includes('data-test-skedpal="task-organization-more"'));
    assert.ok(markup.includes('data-test-skedpal="task-organization-more-summary"'));
    assert.ok(markup.includes('data-test-skedpal="task-organization-more-grid"'));
    assert.ok(markup.includes('Dates, task batch, template, zone'));
    assert.ok(markup.includes('class="field task-organization-control" data-test-skedpal="task-section-field"'));
    assert.ok(markup.includes('class="field task-organization-control" data-test-skedpal="task-subsection-field"'));
    assert.ok(markup.includes('class="field task-modal__optional-field task-organization-control" data-test-skedpal="task-template-field"'));
    assert.ok(markup.includes('class="field task-modal__optional-field task-organization-control" data-test-skedpal="task-zone-field"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-modal-zone-field"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-zone-select"'));
    assert.ok(markup.includes('data-test-skedpal="subsection-task-priority-dropdown"'));
    for (const sourceMarkup of readTaskModalMarkupSources()) {
      assert.ok(sourceMarkup.includes('data-test-skedpal="task-schedule-group-id"'));
      assert.ok(sourceMarkup.includes('data-test-skedpal="task-schedule-group-wrap"'));
      assert.ok(sourceMarkup.includes('data-test-skedpal="task-schedule-group-options"'));
      assert.ok(sourceMarkup.includes('data-test-skedpal="task-schedule-group-label">Task batch</span>'));
      assert.ok(sourceMarkup.includes('data-test-skedpal="task-schedule-group-trigger"'));
      assert.ok(sourceMarkup.includes('data-test-skedpal="task-schedule-group-summary"'));
      assert.ok(sourceMarkup.includes('placeholder="Search..."'));
      assert.ok(sourceMarkup.includes('aria-label="Clear task batch"'));
      assert.ok(sourceMarkup.includes('aria-label="Clear task batch search"'));
      assert.ok(sourceMarkup.includes('class="modal-close-btn field-clear-btn hidden"'));
      assert.ok(sourceMarkup.includes('data-test-skedpal="task-schedule-group-clear-icon"'));
      assert.ok(sourceMarkup.includes('data-test-skedpal="subsection-task-zone-select"'));
      assert.ok(sourceMarkup.includes('Dates, task batch, template, zone'));
      assert.ok(!sourceMarkup.includes('data-test-skedpal="task-schedule-group-label">Schedule group</span>'));

      const startFromIndex = sourceMarkup.indexOf('data-test-skedpal="task-start-from-field"');
      const deadlineIndex = sourceMarkup.indexOf('data-test-skedpal="task-deadline-field"');
      const repeatIndex = sourceMarkup.indexOf('data-test-skedpal="task-repeat-field"');
      const datePickerSummaryIndex = sourceMarkup.indexOf('data-test-skedpal="date-picker-summary"');
      const notificationIndex = sourceMarkup.indexOf('data-test-skedpal="task-deadline-notification-field"');
      assert.ok(startFromIndex !== -1);
      assert.ok(deadlineIndex !== -1);
      assert.ok(repeatIndex !== -1);
      assert.ok(datePickerSummaryIndex !== -1);
      assert.ok(notificationIndex !== -1);
      assert.ok(startFromIndex < deadlineIndex);
      assert.ok(datePickerSummaryIndex < notificationIndex);

      const templateFieldIndex = sourceMarkup.indexOf('data-test-skedpal="task-template-field"');
      const moreOptionsIndex = sourceMarkup.indexOf('data-test-skedpal="task-organization-more"');
      const subtaskScheduleIndex = sourceMarkup.indexOf('data-test-skedpal="task-subtask-schedule-wrap"');
      const schedulingGridIndex = sourceMarkup.indexOf('data-test-skedpal="task-modal-section-scheduling-grid"');
      assert.ok(templateFieldIndex !== -1);
      assert.ok(moreOptionsIndex !== -1);
      assert.ok(subtaskScheduleIndex !== -1);
      assert.ok(schedulingGridIndex !== -1);
      assert.ok(repeatIndex < moreOptionsIndex);
      assert.ok(moreOptionsIndex < subtaskScheduleIndex);
      assert.ok(deadlineIndex < subtaskScheduleIndex);
      assert.ok(moreOptionsIndex < templateFieldIndex);
      assert.ok(moreOptionsIndex < schedulingGridIndex);
      assert.ok(schedulingGridIndex < templateFieldIndex);
    }

    const timeIndex = markup.indexOf('data-test-skedpal="task-modal-section-time"');
    const organizationGridIndex = markup.indexOf('data-test-skedpal="task-modal-section-organization-grid"');
    const timemapsIndex = markup.indexOf('data-test-skedpal="task-modal-section-timemaps"');
    const schedulingIndex = markup.indexOf('data-test-skedpal="task-modal-section-scheduling-grid"');
    const notesIndex = markup.indexOf('data-test-skedpal="task-modal-section-notes"');
    const actionsIndex = markup.indexOf('data-test-skedpal="task-modal-actions"');
    assert.ok(timeIndex !== -1 && organizationGridIndex !== -1 && timemapsIndex !== -1 && schedulingIndex !== -1 && notesIndex !== -1 && actionsIndex !== -1);
    assert.ok(timeIndex < organizationGridIndex);
    assert.ok(organizationGridIndex < schedulingIndex);
    assert.ok(schedulingIndex < timemapsIndex);
    assert.ok(timemapsIndex < notesIndex);
    assert.ok(notesIndex < actionsIndex);
    assert.ok(markup.includes('type="submit" form="task-form" class="btn primary" data-test-skedpal="task-modal-submit"'));
  });

  it("keeps edit task image attachment action beside title grammar in every modal source", () => {
    for (const markup of readTaskModalMarkupSources()) {
      const grammarIndex = markup.indexOf('data-test-skedpal="task-title-grammar-btn"');
      const attachIndex = markup.indexOf('data-test-skedpal="task-form-attach-image"');
      const titleInputIndex = markup.indexOf('data-test-skedpal="task-title-input-wrap"');
      const imagesPlumbingIndex = markup.indexOf('data-test-skedpal="task-form-attachments"');
      const linksIndex = markup.indexOf('data-test-skedpal="task-link-inline-field"');
      const notesIndex = markup.indexOf('data-test-skedpal="task-modal-section-notes"');
      const notesInputIndex = markup.indexOf('data-test-skedpal="task-notes-input"');
      const actionsIndex = markup.indexOf('data-test-skedpal="task-modal-actions"');

      assert.ok(grammarIndex !== -1);
      assert.ok(attachIndex !== -1);
      assert.ok(imagesPlumbingIndex !== -1);
      assert.ok(linksIndex !== -1);
      assert.ok(notesIndex !== -1);
      assert.ok(notesInputIndex !== -1);
      assert.ok(!markup.includes('data-test-skedpal="task-form-view-attachments"'));
      assert.ok(markup.includes('class="sr-only task-form-attachments__heading"'));
      assert.ok(markup.includes('aria-label="Attach image"'));
      assert.ok(markup.includes('class="sr-only" data-test-skedpal="task-form-attach-image-label"'));
      assert.ok(markup.includes('class="title-icon-btn shrink-0 task-form-attachments__attach hidden"'));
      assert.ok(grammarIndex < attachIndex);
      assert.ok(attachIndex < titleInputIndex);
      assert.ok(imagesPlumbingIndex < notesIndex);
      assert.ok(notesIndex < linksIndex);
      assert.ok(linksIndex < notesInputIndex);
      assert.ok(notesInputIndex < actionsIndex);
    }
  });

  it("normalizes add and edit task form control height and select chrome", () => {
    const styles = readProjectFile("styles", "tailwind.input.css").replace(/\r\n/g, "\n");

    assert.ok(styles.includes(".task-modal__section:not(.task-modal__section--title) .field-input,.task-modal__section:not(.task-modal__section--title) .priority-dropdown__trigger{min-height:calc(var(--space-2-5) + var(--size-4px));padding-top:var(--space-0-45);padding-bottom:var(--space-0-45);font-size:var(--font-size-sm);line-height:var(--line-height-tight)}"));
    assert.ok(styles.includes(".task-modal__section[data-collapsible=\"true\"] .task-modal__section-header{cursor:pointer;user-select:none}"));
    assert.ok(styles.includes(".task-modal__section--setup{padding:0;gap:0;overflow:visible;border-color:rgba(var(--color-slate-700-rgb),.5);background:rgba(var(--color-slate-900-rgb),.48)}"));
    assert.ok(styles.includes(".task-modal__section--setup .task-modal__section-header{min-height:var(--size-40px,40px);margin-bottom:0;padding:var(--space-0-55) var(--space-0-75);border-bottom:0}"));
    assert.ok(styles.includes(".task-modal__section-stack--setup{display:grid;gap:var(--space-0-65);padding:var(--space-0-75)}"));
    assert.ok(styles.includes(".task-modal__section-grid--organization{grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;gap:var(--space-0-65);padding-top:var(--space-0-65);border-top:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.45)}"));
    assert.ok(styles.includes(".task-modal__section-grid--organization .task-modal__optional-field{max-width:none}"));
    assert.ok(styles.includes(".task-organization-control{min-width:0;width:100%;max-width:none}"));
    assert.ok(styles.includes(".task-organization-more{grid-column:1/-1;min-width:0;overflow:visible}"));
    assert.ok(styles.includes(".task-organization-more__summary{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:var(--space-0-45);min-height:var(--size-22px);padding:0;border:0;border-radius:0;background:transparent;color:var(--color-slate-500);cursor:pointer;user-select:none}"));
    assert.ok(styles.includes(".task-organization-more__summary:hover,.task-organization-more__summary:focus-visible{background:transparent;color:var(--color-slate-500);outline:none}"));
    assert.ok(styles.includes(".task-organization-more[open]>.task-organization-more__summary{background:transparent;color:var(--color-slate-500)}"));
    assert.ok(styles.includes(".task-organization-more__label{font-size:var(--font-size-xs);font-weight:var(--font-weight-bold);text-transform:uppercase;letter-spacing:var(--letter-spacing-wide);color:var(--color-slate-500)}"));
    assert.ok(styles.includes(".task-organization-more__hint{min-width:0;height:var(--size-1px);overflow:hidden;text-indent:-9999px;background:rgba(var(--color-slate-700-rgb),.42)}"));
    assert.ok(styles.includes(".task-organization-more__caret svg{width:var(--size-12px);height:var(--size-12px);transition:transform var(--motion-base) ease}"));
    assert.ok(styles.includes(".task-organization-more__grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;gap:var(--space-0-65);padding-top:var(--space-0-55)}"));
    assert.ok(styles.includes(".task-organization-more__grid .field-label,.task-organization-more__grid select.field-input,.task-organization-more__grid [data-test-skedpal=\"task-schedule-group-trigger\"]{user-select:none}"));
    assert.ok(styles.includes("@media (min-width:768px){.task-organization-more__grid>[data-test-skedpal=\"task-guests-field\"]{grid-column:span 2}}"));
    assert.ok(styles.includes("@media (max-width:640px){.task-modal__section-grid--organization{grid-template-columns:1fr}}"));
    assert.ok(styles.includes("@media (max-width:767px){.task-organization-more__grid{grid-template-columns:1fr}}"));
    assert.ok(styles.includes(".task-modal__optional-field{max-width:var(--size-210px);width:100%}"));
    assert.ok(styles.includes(".task-modal__optional-field .field-label{font-size:var(--font-size-xs);color:var(--color-slate-400)}"));
    assert.ok(styles.includes("@media (max-width:767px){.task-modal__optional-field{max-width:none}}"));
    assert.ok(styles.includes(".task-form-attachments{flex-direction:row!important;align-items:center;align-self:stretch;width:100%;min-height:var(--size-28px);padding:0 0 0 var(--space-0-6)!important;border:0!important;background:transparent!important;box-shadow:none!important;gap:0!important}"));
    assert.ok(styles.includes(".task-modal__section--title + .task-form-attachments{margin-top:calc(var(--space-0-65) * -1)}"));
    assert.ok(styles.includes(".task-form-attachments__attach{order:0;display:inline-flex;align-items:center;justify-content:center;width:var(--size-28px);min-width:var(--size-28px);height:var(--size-28px);min-height:var(--size-28px);padding:0;"));
    assert.ok(styles.includes(".task-link-editor--embedded{margin-bottom:var(--space-0-75);padding-bottom:var(--space-0-65);border-bottom:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.72);overflow:visible}"));
    assert.ok(styles.includes(".task-modal__panel{width:min(var(--size-900px),100%);max-height:calc(100vh - var(--space-2-5));background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));border:var(--size-1px) solid var(--color-slate-700);border-radius:var(--radius-ui-sm);"));
    assert.ok(styles.includes(".task-modal__panel:has(> .task-modal__header){display:flex;flex-direction:column}"));
    assert.ok(styles.includes(".task-modal__panel:has(> .task-modal__header) > .task-modal__form{flex:1 1 auto;min-height:0;overflow-y:auto}"));
    assert.ok(styles.includes(".task-modal__panel:has(> .task-modal__header) .task-modal__actions{position:sticky;bottom:0;z-index:1;align-items:flex-end;margin:calc(var(--space-0-55) * -1) calc(var(--space-0-85) * -1) calc(var(--space-0-85) * -1);padding:var(--space-0-6) var(--space-0-85) var(--space-0-85);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));"));
    assert.ok(styles.includes(".task-modal__panel:has(> .task-modal__header) > .task-modal__form--task .task-modal__actions{min-height:var(--space-3);margin-right:calc(var(--space-0-85) * -1);margin-bottom:calc(var(--space-0-85) * -1);margin-left:calc(var(--space-0-85) * -1);padding-top:var(--space-0-75);padding-right:var(--space-0-85);padding-bottom:var(--space-0-85);padding-left:var(--space-0-85)}"));
    assert.ok(styles.includes(".task-modal__panel--task{width:min(var(--size-900px),calc(100vw - var(--space-2)));max-height:calc(100vh - var(--space-6))}"));
    assert.ok(styles.includes(".task-modal__panel--task .task-modal__section--setup[data-collapsed=\"false\"]:not(.task-modal__section--title){border-color:rgba(var(--color-slate-700-rgb),.5);background:rgba(var(--color-slate-900-rgb),.34);box-shadow:none;transform:none}"));
    assert.ok(styles.includes(".task-modal__panel--task .task-modal__section--setup[data-collapsed=\"false\"]:not(.task-modal__section--title)::before{opacity:0;transform:scaleY(.75)}"));
    assert.ok(styles.includes(".task-modal__panel--task > .task-modal__actions{position:relative;bottom:auto;flex:0 0 auto;min-height:var(--space-3);margin:0;padding:var(--space-0-75) var(--space-0-85) var(--space-0-85);align-items:flex-end;background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));"));
    assert.ok(styles.includes(".task-modal__panel.task-modal__panel--task:has(> .task-modal__header) > .task-modal__actions{position:relative;bottom:auto;z-index:auto;flex:0 0 auto;min-height:var(--space-3);margin:0;padding:var(--space-0-75) var(--space-0-85) var(--space-0-85);align-items:flex-end;background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));"));
    assert.ok(styles.includes(".task-modal__panel:has(> .task-modal__header) .task-modal__actions--spaced{margin-top:calc(var(--space-0-55) * -1)}"));
    assert.ok(styles.includes(".task-modal.task-modal--under-repeat{background:transparent;pointer-events:none}"));
    assert.ok(styles.includes(".task-modal.task-modal--under-repeat .task-modal__panel{opacity:0;transform:scale(.985)}"));
    assert.ok(styles.includes(".calendar-event-modal-overlay--under-date-picker{background:transparent;pointer-events:none}"));
    assert.ok(styles.includes(".calendar-event-modal-overlay--under-date-picker .calendar-event-modal__panel{opacity:0;transform:scale(.985);pointer-events:none}"));
    assert.ok(styles.includes("#repeat-modal:not(.hidden){animation:none}"));
    assert.ok(styles.includes("#repeat-modal .task-modal__panel{position:relative;max-height:calc(100vh - var(--space-1))}"));
    assert.ok(styles.includes("#repeat-modal .task-modal__panel.task-modal__panel--surface{animation:repeatModalPanelIn var(--motion-ui) ease-out}"));
    assert.ok(styles.includes("#repeat-modal .task-modal__header{padding:var(--space-0-85) var(--space-1) var(--space-0-65)}"));
    assert.ok(styles.includes("#repeat-modal .task-modal__subtitle{font-size:var(--font-size-sm)}"));
    assert.ok(styles.includes("#repeat-modal .task-modal__form{gap:var(--space-0-65);margin-bottom:calc(var(--size-35px) + var(--space-1));padding:var(--space-0-85) var(--space-1-25);scroll-padding-bottom:var(--space-1)}"));
    assert.ok(styles.includes("#repeat-modal #task-repeat-custom > .mt-3{margin-top:var(--space-0-65)}"));
    assert.ok(styles.includes("#repeat-modal [data-test-skedpal=\"task-repeat-unit-custom-select\"]{flex:0 1 var(--size-110px);width:var(--size-110px);max-width:100%}"));
    assert.ok(styles.includes("#repeat-modal [data-test-skedpal=\"task-repeat-monthly-mode-custom-select\"]{width:min(var(--size-260px),100%)}"));
    assert.ok(styles.includes("#repeat-modal .task-repeat-number-wrap{width:var(--size-110px)}"));
    assert.ok(styles.includes("#repeat-modal #task-repeat-monthly-day-wrap{width:min(15rem,100%)}"));
    assert.ok(styles.includes("#repeat-modal .task-modal__panel:has(> .task-modal__header) .task-modal__actions{position:absolute;right:0;bottom:0;left:0;z-index:3;align-items:center;margin:0;padding:var(--space-0-45) var(--space-1-25) var(--space-0-55);border-top:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.72);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));"));
    assert.ok(styles.includes("@keyframes repeatModalPanelIn{from{transform:translateY(var(--space-0-4)) scale(.996)}to{transform:translateY(0) scale(1)}}"));
    assert.ok(styles.includes(".repeat-complete-form{padding:var(--space-0-65) var(--space-1) var(--space-0-85) var(--space-1);gap:var(--space-0-35);overflow:hidden!important}"));
    assert.ok(styles.includes(".repeat-complete-list-wrap{-ms-overflow-style:none;flex:1 1 auto;min-height:96px;max-height:none;overflow-x:hidden;overflow-y:auto;padding-right:0;scrollbar-width:none}"));
    assert.ok(styles.includes(".task-modal__panel:has(> .repeat-complete-header) .repeat-complete-actions{position:relative;bottom:auto;z-index:auto;flex:0 0 auto;margin:0 calc(var(--space-1) * -1) calc(var(--space-0-85) * -1);padding:var(--space-0-65) var(--space-1) var(--space-0-85);background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));"));
    assert.ok(styles.includes(".repeat-complete-actions--dual{display:flex;justify-content:flex-end;align-items:center;gap:var(--space-0-6)}"));
    assert.ok(!styles.includes(".repeat-complete-confirm-btn{min-height:40px;min-width:190px;"));
    assert.ok(styles.includes(".btn{border-radius:var(--radius-ui-sm);"));
    assert.ok(styles.includes(".btn.primary:hover{border-color:transparent!important;background:var(--color-lime-500);box-shadow:inset 0 0 0 var(--size-1px) rgba(var(--color-white-rgb),.18),var(--shadow-card)}"));
    assert.ok(styles.includes("button[class]{border-radius:var(--radius-ui-sm)}"));
    assert.ok(styles.includes(".task-modal__section,.subsection-modal__card,.settings-switch,.settings-switch--compact,.settings-general-card,[data-test-skedpal=\"settings-section-sidebar\"],[data-test-skedpal=\"settings-compact-card\"],[data-test-skedpal=\"settings-section-button\"],[data-test-skedpal=\"task-card-surface\"],[data-test-skedpal=\"task-template-card\"],[data-test-skedpal=\"task-template-subtask-row\"],[data-test-skedpal=\"timemap-card\"],[data-test-skedpal=\"task-zone-card\"],.date-picker-panel,.date-picker-card,.date-picker-calendar,.date-picker-summary,.date-picker-quick-option,.priority-dropdown__menu,.priority-dropdown__option,.calendar-guest-picker__menu,.calendar-guest-picker__option,.notification-center__item,.calendar-grid,.calendar-event,.calendar-view-btn,.calendar-view-day-only,.calendar-month-day,.calendar-month-overflow-popover{border-radius:var(--radius-ui-sm)}"));
    assert.ok(styles.includes(".modal-close-btn{margin-left:auto;height:var(--size-35px);width:var(--size-35px);border-radius:var(--radius-ui-sm);"));
    assert.ok(styles.includes(".modal-close-btn:hover{border-color:transparent!important;background:rgba(var(--color-slate-700-rgb),.78)!important;color:var(--color-slate-100)}"));
    assert.ok(styles.includes(".btn.muted:hover{border-color:transparent!important;background:rgba(var(--color-slate-700-rgb),.78)!important;color:var(--color-white)}"));
    assert.ok(styles.includes(".btn.ghost:hover{border-color:transparent!important;background:rgba(var(--color-slate-700-rgb),.78)!important;color:var(--color-white)}"));
    assert.ok(styles.includes(".task-bulk-edit-panel__top-button--cancel:hover{border-color:transparent!important;background:rgba(var(--color-slate-700-rgb),.78)!important}"));
    assert.ok(styles.includes("button:hover {\n    border-color: transparent !important;\n    background-color: rgba(var(--color-slate-800-rgb), .72);\n  }"));
    assert.ok(styles.includes(".field-input{width:100%;border:var(--size-1px) solid var(--color-slate-700);border-radius:var(--radius-ui-sm);"));
    assert.ok(styles.includes("box-shadow:var(--shadow-input);transition:border-color var(--motion-base) ease,box-shadow var(--motion-base) ease}"));
    assert.ok(styles.includes(".task-modal__panel--task .field-input{cursor:text}"));
    assert.ok(styles.includes(".task-modal__panel--task select.field-input,.task-modal__panel--task button.field-input,.task-modal__panel--task .priority-dropdown__trigger{cursor:pointer}"));
    assert.ok(styles.includes(".task-modal__panel--task button.field-input *,.task-modal__panel--task .priority-dropdown__trigger *{cursor:inherit}"));
    assert.ok(styles.includes(".task-modal__panel--task .field-input:disabled,.task-modal__panel--task .priority-dropdown__trigger:disabled{cursor:not-allowed}"));
    assert.ok(styles.includes(".task-modal__panel--task .field-input:hover,.task-modal__panel--task .priority-dropdown__trigger:hover{border-color:rgba(var(--color-lime-400-rgb),.58)!important;box-shadow:var(--shadow-input),0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.18)}"));
    assert.ok(styles.includes(".field-date-icon{position:absolute;right:var(--space-0-85);top:50%;display:inline-flex;width:var(--size-16px);height:var(--size-16px);"));
    assert.ok(!styles.includes(".task-notes-editor-wrap"));
    assert.ok(styles.includes("button.priority-dropdown__trigger:not(:hover):not(:focus-visible):not([aria-expanded=\"true\"]){border-color:var(--color-slate-700)!important}"));
    assert.ok(styles.includes("#task-subsection-trigger:not(:hover):not(:focus-visible):not([aria-expanded=\"true\"]){border-color:var(--color-slate-700)!important}"));
    assert.ok(styles.includes(".priority-dropdown__trigger{width:100%;display:flex;align-items:center;gap:var(--space-0-75);border:var(--size-1px) solid var(--color-slate-700)!important;border-radius:var(--radius-ui-sm);background:var(--color-slate-900);padding:var(--space-0-65) var(--space-0-85);color:var(--color-slate-200);box-shadow:var(--shadow-input);transition:border-color var(--motion-base) ease,box-shadow var(--motion-base) ease}"));
    assert.ok(styles.includes(".priority-dropdown__trigger:hover,.priority-dropdown__trigger[aria-expanded=\"true\"]{border-color:rgba(var(--color-lime-400-rgb),.58)!important;box-shadow:var(--shadow-input),0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.18)}"));
    assert.ok(styles.includes(".timemap-pills label{opacity:.58;filter:grayscale(1) saturate(.2);border-color:rgba(var(--color-slate-600-rgb),.5)!important;background:rgba(var(--color-slate-900-rgb),.45)!important;transition:opacity var(--motion-base) ease,filter var(--motion-base) ease,border-color var(--motion-base) ease,box-shadow var(--motion-base) ease}"));
    assert.ok(styles.includes(".timemap-pills label:hover{border-color:rgba(var(--color-lime-400-rgb),.58)!important;box-shadow:var(--shadow-timemap-pill),0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.18)}"));
    assert.ok(styles.includes(".priority-dropdown__trigger:focus-visible{outline:none;border-color:var(--color-lime-400)!important;box-shadow:0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb), .35),0 var(--size-10px) var(--size-30px) rgba(var(--color-black-rgb), .25)}"));
    assert.ok(styles.includes("[data-test-skedpal=\"task-modal-section-time-grid\"]{position:relative;grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;column-gap:var(--space-0-65);row-gap:var(--space-0-65)}"));
    assert.ok(styles.includes(".task-duration-sync-slot{display:flex;align-items:center;justify-content:center;grid-column:1/3;grid-row:1;align-self:end;justify-self:center;z-index:1;width:var(--size-18px);height:calc(var(--space-2-5) + var(--size-4px));pointer-events:none}"));
    assert.ok(styles.includes(".task-duration-sync-slot + [data-test-skedpal=\"task-min-block-field\"]{grid-column:2;grid-row:1;min-width:0}"));
    assert.ok(styles.includes("[data-test-skedpal=\"task-modal-section-time-grid\"]>[data-test-skedpal=\"task-priority-field\"]{grid-column:3;grid-row:1;min-width:0}"));
    assert.ok(styles.includes(".task-modal__section-grid--scheduling{grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;gap:var(--space-0-65)}"));
    assert.ok(styles.includes(".task-repeat-options{display:flex;flex-wrap:wrap;align-items:flex-start;gap:var(--space-0-5);margin-top:var(--space-0-75)}"));
    assert.ok(styles.includes(".task-repeat-option-field{display:flex;flex-direction:column;width:fit-content;max-width:100%;border:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.72);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-900-rgb),.48);user-select:none;transition:border-color var(--motion-base) ease,background-color var(--motion-base) ease,box-shadow var(--motion-base) ease}"));
    assert.ok(styles.includes(".task-repeat-option-field.hidden{display:none}"));
    assert.ok(styles.includes(".task-repeat-option-field:focus-within{border-color:rgba(var(--color-lime-400-rgb),.72);box-shadow:0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.18)}"));
    assert.ok(styles.includes(".task-repeat-option-row{display:flex;align-items:center;gap:var(--space-0-45);min-height:var(--size-24px);padding:var(--space-0-25) var(--space-0-5);color:var(--color-slate-200);font-size:var(--font-size-xs);font-weight:var(--font-weight-semibold);line-height:var(--line-height-tight);cursor:pointer}"));
    assert.ok(styles.includes(".task-repeat-option-input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}"));
    assert.ok(styles.includes(".task-repeat-option-input:checked+.task-repeat-option-check{border-color:var(--color-lime-400);background:var(--color-lime-400);box-shadow:0 0 0 var(--size-2px) rgba(var(--color-lime-400-rgb),.14)}"));
    assert.ok(styles.includes(".title-icon-btn.task-duration-sync-btn{width:var(--size-18px);min-width:var(--size-18px);height:calc(var(--space-2-5) + var(--size-4px));min-height:calc(var(--space-2-5) + var(--size-4px));background:transparent;color:var(--color-slate-500);border-color:transparent!important;box-shadow:none;transition:color var(--motion-fast) ease}"));
    assert.ok(styles.includes(".task-duration-sync-btn[data-sync-state=\"connected\"]{background:transparent;color:var(--color-lime-300);border-color:transparent!important;box-shadow:none}"));
    assert.ok(styles.includes(".priority-dropdown__option[data-priority=\"2\"] .priority-dropdown__icon{color:var(--color-priority-2);background:rgba(var(--color-priority-2-rgb),.15)}"));
    assert.ok(styles.includes(".priority-dropdown[data-priority=\"1\"] .priority-dropdown__trigger .priority-dropdown__icon{color:var(--color-priority-1);background:rgba(var(--color-priority-1-rgb),.15)}"));
    assert.ok(styles.includes(".task-custom-select{position:relative;width:100%}"));
    assert.ok(styles.includes(".task-custom-select__trigger{display:flex;align-items:center;justify-content:space-between;gap:var(--space-0-75);text-align:left}"));
    assert.ok(styles.includes(".task-custom-select__trigger:not(:hover):not(:focus-visible):not([aria-expanded=\"true\"]){border-color:var(--color-slate-700)!important}"));
    assert.ok(styles.includes(".task-custom-select__trigger[aria-expanded=\"true\"]{border-color:rgba(var(--color-lime-400-rgb),.58)!important;box-shadow:var(--shadow-input),0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.18)}"));
    assert.ok(styles.includes(".task-custom-select__menu{max-height:min(18rem,calc(100vh - var(--space-8)));overflow:auto}"));
    assert.ok(styles.includes("select.field-input{-webkit-appearance:none;-moz-appearance:none;appearance:none;"));
    assert.ok(styles.includes(".field-input[type=\"number\"]::-webkit-outer-spin-button,.field-input[type=\"number\"]::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}"));
    assert.ok(styles.includes(".field-input[type=\"number\"]{-moz-appearance:textfield}"));
    assert.ok(styles.includes(".field-number-stepper-wrap>.field-input{padding-right:var(--space-1-65)!important}"));
    assert.ok(styles.includes(".task-repeat-weekly-count-wrap{width:var(--size-60px)}"));
    assert.ok(styles.includes(".task-repeat-weekly-count-wrap:has(.task-repeat-weekly-gap-input){width:var(--size-70px)}"));
    assert.ok(styles.includes("select.field-input option,select.field-input optgroup{background:var(--color-slate-900);color:var(--color-slate-200)}"));
    assert.ok(styles.includes(".task-subsection-search-panel{z-index:120;border:var(--size-1px) solid rgba(var(--color-slate-600-rgb),.7)!important;border-radius:var(--radius-ui-sm);background:var(--color-slate-900);box-shadow:var(--shadow-card);padding:var(--space-0-35);isolation:isolate}"));
    assert.ok(styles.includes(".task-subsection-search-clear{position:absolute;right:var(--space-0-55);top:calc((100% - var(--space-0-35)) / 2);"));
    assert.ok(styles.includes(".task-subsection-search-clear::before{content:\"x\";display:block;font-size:var(--font-size-xs);line-height:1;transform:translateY(calc(var(--size-1px) * -1))}"));
    assert.ok(styles.includes(".task-subsection-search-panel .field-input{border:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.78);border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-950-rgb),.55);box-shadow:none}"));
    assert.ok(styles.includes(".task-subsection-search-option{display:flex;align-items:center;min-height:var(--space-2-25);border:var(--size-1px) solid transparent!important;border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-800-rgb),.6);padding:var(--space-0-6) var(--space-0-75);color:var(--color-slate-200);font-weight:var(--font-weight-normal);line-height:var(--line-height-tight);transition:background-color var(--motion-base) ease,border-color var(--motion-base) ease;text-align:left}"));
    assert.ok(styles.includes(".task-subsection-search-option.hidden,.task-subsection-search-option[hidden]{display:none}"));
    assert.ok(styles.includes(".task-subsection-search-option--active{border-color:var(--color-lime-400)!important;background:rgba(var(--color-slate-800-rgb),.9)}"));
    assert.ok(styles.includes(".task-subsection-search-panel--floating{position:fixed!important;right:auto!important;z-index:calc(var(--z-modal) + 6);display:flex;flex-direction:column;overflow:hidden}"));
    assert.ok(styles.includes(".task-schedule-group-search-wrap>button.field-input:not(:hover):not(:focus-visible):not([aria-expanded=\"true\"]){border-color:var(--color-slate-700)!important}"));
    assert.ok(styles.includes(".task-schedule-group-search-wrap>button.field-input[aria-expanded=\"true\"]{border-color:rgba(var(--color-lime-400-rgb),.58)!important;box-shadow:var(--shadow-input),0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.18)}"));
    assert.ok(styles.includes(".task-schedule-group-panel{top:calc(100% + var(--space-0-35));display:flex;flex-direction:column;overflow:hidden;border-radius:var(--radius-ui-sm)}"));
    assert.ok(styles.includes(".task-schedule-group-panel [data-test-skedpal$=\"task-schedule-group-options\"]{flex:1 1 auto;min-height:0}"));
    assert.ok(styles.includes(".task-schedule-group-panel--floating{position:fixed!important;right:auto!important;z-index:calc(var(--z-modal) + 6)}"));
    assert.ok(styles.includes(".btn:disabled{cursor:not-allowed;opacity:.5;box-shadow:none}"));
    assert.ok(styles.includes(".btn.primary:disabled{background:var(--color-slate-700);border-color:var(--color-slate-700);color:var(--color-slate-400)}"));
    assert.ok(styles.includes(".task-modal__actions .btn,.date-picker-footer .btn{min-height:var(--size-35px);padding:var(--space-0-45) var(--space-0-75);font-size:var(--font-size-sm);line-height:var(--line-height-tight)}"));
  });

  it("keeps inline task title editing controls aligned", () => {
    const styles = readProjectFile("styles", "tailwind.input.css").replace(/\r\n/g, "\n");

    assert.ok(styles.includes(".task-title-row--editing{flex-wrap:nowrap;align-items:center}"));
    assert.ok(styles.includes(".task-title-row--editing .task-title-cluster{flex:1 1 0%;width:100%;min-width:0;padding-right:calc(var(--size-26px) + var(--space-0-35))}"));
    assert.ok(styles.includes(".task-title-row--editing .task-title-main{flex:1 1 0%;width:100%;min-width:0;min-height:var(--size-26px);overflow:visible}"));
    assert.ok(styles.includes(".task-title-row--editing .task-title-main>.title-icon-btn{align-self:center;margin-top:0}"));
    assert.ok(!styles.includes(".task-card-shell:has(.task-title-row--editing) [data-test-skedpal=\"task-card-surface\"]{padding:"));
    assert.ok(styles.includes(".task-title-row--editing .task-title-text{display:flex!important;flex:1 1 0%;width:100%;min-width:0;min-height:var(--size-26px);max-height:var(--size-26px);flex-direction:row;align-items:center;overflow:visible!important}"));
    assert.ok(styles.includes(".task-title-row--editing .task-title-main .task-title-text{transform:none}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-edit-row\"]{position:absolute;left:calc(var(--size-26px) + var(--space-0-2));right:calc(var(--size-26px) + var(--space-0-35));top:0;z-index:1;height:var(--size-26px);min-width:0;overflow:visible}"));
    assert.ok(!styles.includes(".task-title-row--edit-enter [data-test-skedpal=\"task-title-inline-edit-row\"]{transform-origin:left center;animation:"));
    assert.ok(!styles.includes("taskTitleInlineEditIn"));
    assert.ok(styles.includes(".task-title-row--saving [data-test-skedpal=\"task-title-inline-edit-row\"]{opacity:.74;transition:opacity var(--motion-fast) ease}"));
    assert.ok(!styles.includes(".task-title-row--saving [data-test-skedpal=\"task-title-inline-input\"]{cursor:wait}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-input-wrap\"]{height:var(--size-26px);overflow:hidden;border:var(--size-1px) solid var(--color-slate-800);border-radius:var(--radius-ui-sm);background:var(--color-slate-950);"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-input\"]{position:relative;z-index:2;height:100%;min-width:0;min-height:0;padding:0 var(--space-0-5);border:0!important;background:transparent!important;box-shadow:none!important;font-family:inherit;font-size:var(--font-size-sm);font-weight:inherit;letter-spacing:0;line-height:calc(var(--size-26px) - (var(--size-1px) * 2))}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-grammar-btn\"]{position:absolute;right:calc((var(--size-26px) + var(--space-0-35)) * -1);top:50%;z-index:2;transform:translateY(-50%);margin-left:0}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-grammar-btn\"].title-icon-btn{width:var(--size-26px);min-width:var(--size-26px);height:var(--size-26px);min-height:var(--size-26px);padding:0;line-height:0}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-grammar-btn\"]>svg{display:block;width:var(--size-14px);height:var(--size-14px);margin:auto}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-input\"]:focus{border:0!important;box-shadow:none!important;outline:none!important}"));
    assert.ok(styles.includes(".task-title-parser-preview--inline{inset:var(--size-1px);z-index:1;padding:0 var(--space-0-5);font-family:inherit;font-size:var(--font-size-sm);font-weight:inherit;letter-spacing:0;line-height:calc(var(--size-26px) - (var(--size-1px) * 2));color:transparent}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-input\"].task-title-parser-input--highlighted{color:var(--color-slate-100)!important}"));
    assert.ok(styles.includes(".task-title-parser-preview--inline [data-test-skedpal=\"task-title-conversion-highlight\"]{position:absolute;display:block;overflow:hidden;color:transparent;box-shadow:none}"));
    assert.ok(styles.includes(".task-title-parser-preview{position:absolute;inset:0;z-index:3;display:block;min-width:0;overflow:hidden;white-space:pre;text-align:left;color:var(--color-slate-100);pointer-events:none}"));
    assert.ok(styles.includes(".task-title-parser-preview [data-test-skedpal=\"task-title-conversion-highlight\"]{border-radius:0;"));
    assert.ok(styles.includes(".task-title-parser-input--highlighted{color:transparent!important;caret-color:var(--color-slate-100)}"));
  });

  it("keeps open priority dropdowns above neighboring task modal section controls", () => {
    const styles = readProjectFile("styles", "tailwind.input.css").replace(/\r\n/g, "\n");

    assert.ok(styles.includes(".task-modal__panel--task .task-modal__section:not(.task-modal__section--title):has(.priority-dropdown__trigger[aria-expanded=\"true\"]){z-index:calc(var(--z-modal) + 2)}"));
    assert.ok(styles.includes(".task-modal__panel--task .task-modal__section:not(.task-modal__section--title):has(#task-subsection-trigger[aria-expanded=\"true\"]){z-index:calc(var(--z-modal) + 3)}"));
    assert.ok(styles.includes(".task-modal__panel--task .task-modal__section:not(.task-modal__section--title):has(.task-custom-select__trigger[aria-expanded=\"true\"]){z-index:calc(var(--z-modal) + 2)}"));
    assert.ok(styles.includes("#task-timemap-override-modal{z-index:calc(var(--z-modal) + 10)}"));
  });

  it("keeps task TimeMap overrides on shared TimeMap editor layout primitives", () => {
    const styles = readProjectFile("styles", "tailwind.input.css").replace(/\r\n/g, "\n");

    assert.ok(styles.includes(".timemap-modal__panel{--timemap-day-label-column:32px;--timemap-row-control-column:12px;--timemap-row-actions-column:4.75rem;--timemap-row-control-gap:var(--space-0-25);--timemap-time-range-gap:var(--space-0-25);position:relative;width:min(70rem,calc(100vw - var(--space-2)));max-width:none;height:min(82vh,48rem);"));
    assert.ok(styles.includes(".timemap-editor-header{flex:0 0 auto;margin-bottom:var(--space-0-65)}"));
    assert.ok(styles.includes(".timemap-editor-header :is(h3,h4){font-size:var(--font-size-base-plus);line-height:var(--line-height-tight);font-weight:var(--font-weight-bold);letter-spacing:0}"));
    assert.ok(styles.includes(".timemap-editor-form{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;overflow:hidden;gap:var(--space-0-75)}"));
    assert.ok(styles.includes(".timemap-editor-config{display:grid;grid-template-columns:minmax(14rem,1.1fr) auto auto minmax(18rem,1fr);gap:var(--space-0-75);align-items:end;flex:0 0 auto}"));
    assert.ok(styles.includes(".timemap-editor-config .field-input{min-height:var(--size-35px);padding-top:var(--space-0-45);padding-bottom:var(--space-0-45);font-size:var(--font-size-sm);font-weight:var(--font-weight-semibold);line-height:var(--line-height-tight)}"));
    assert.ok(styles.includes(".timemap-editor-color-field [data-test-skedpal=\"timemap-color-swatch\"]{width:var(--size-35px)!important;height:var(--size-35px)!important}"));
    assert.ok(styles.includes(".timemap-editor-options{align-self:end;display:flex!important;align-items:center;min-height:var(--size-35px);gap:var(--space-0-45)}"));
    assert.ok(styles.includes(".timemap-editor-skip-holidays-wrap{position:relative;display:inline-flex;align-items:center}"));
    assert.ok(styles.includes(".timemap-editor-fallback-field{position:absolute;right:0;top:calc(100% + var(--space-0-35));z-index:calc(var(--z-modal) + 3);display:flex;width:min(18rem,calc(100vw - var(--space-2)));"));
    assert.ok(styles.includes(".timemap-editor-fallback-header{display:flex;align-items:center;justify-content:space-between;gap:var(--space-0-75)}"));
    assert.ok(styles.includes(".timemap-editor-fallback-option-row{display:flex;min-width:0;min-height:var(--size-35px);align-items:center;gap:var(--space-0-55);border:0;border-radius:var(--radius-ui-sm);padding:0 var(--space-0-65);background:rgba(var(--color-slate-800-rgb),.78);"));
    assert.ok(styles.includes('.timemap-editor-fallback-field [data-test-skedpal="timemap-holiday-fallback-regular-heading"]{display:none}'));
    assert.ok(styles.includes(".timemap-editor-day-controls{display:flex;flex-direction:column;align-items:flex-start;gap:var(--space-0-45);max-width:min(28rem,100%)}"));
    assert.ok(styles.includes(".timemap-editor-day-controls>.field-label{font-size:var(--font-size-xs);font-weight:var(--font-weight-bold);letter-spacing:var(--letter-spacing-wide);text-transform:uppercase;color:var(--color-slate-500)}"));
    assert.ok(styles.includes(".timemap-editor-day-chips{display:flex;align-items:center;flex-wrap:wrap;gap:var(--space-0-35)}"));
    assert.ok(styles.includes(".timemap-editor-day-chip{display:inline-flex;align-items:center;justify-content:center;width:var(--size-35px);"));
    assert.ok(styles.includes("height:var(--size-35px);min-height:var(--size-35px);padding:0;border:var(--size-1px) solid"));
    assert.ok(styles.includes("border-color:rgba(var(--color-slate-600-rgb),.86)!important;border-radius:var(--radius-ui-sm);background:rgba(var(--color-slate-800-rgb),.72);"));
    assert.ok(styles.includes(".timemap-editor-day-chip:not(:hover){border-color:rgba(var(--color-slate-600-rgb),.86)!important}"));
    assert.ok(styles.includes(".timemap-editor-day-chip[aria-pressed=\"true\"],.timemap-editor-day-chip[aria-pressed=\"true\"]:not(:hover){border-color:rgba(var(--color-lime-400-rgb),.78)!important;background:var(--color-lime-400);"));
    assert.ok(styles.includes(".timemap-editor-day-chip[aria-pressed=\"true\"]:disabled{opacity:1}"));
    assert.ok(styles.includes(".timemap-editor-day-rows-wrap{display:flex;flex-direction:column;gap:var(--space-0-45);flex:1 1 auto;min-height:0;overflow-y:auto;padding-top:var(--space-0-4);padding-right:0;border-top:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.72)}"));
    assert.ok(styles.includes(".timemap-editor-day-rows{align-content:start;align-items:start;gap:var(--space-0-25)}"));
    assert.ok(styles.includes(".timemap-editor-actions-helper{flex:1 1 14rem;min-width:min(14rem,100%);color:var(--color-slate-500);font-size:var(--font-size-xs);font-weight:var(--font-weight-semibold);line-height:var(--line-height-tight)}"));
    assert.ok(styles.includes('.timemap-editor-day-rows[data-test-skedpal="task-timemap-override-day-rows"]{display:flex;flex:1 1 auto;min-height:0;flex-direction:column;align-items:stretch}'));
    assert.ok(styles.includes(".task-timemap-override-empty{display:flex;flex:1 1 auto;min-height:16rem;align-items:center;justify-content:center;padding:var(--space-2);border:0;"));
    assert.ok(styles.includes(".timemap-timeline-header{display:grid;grid-template-columns:var(--timemap-day-label-column) minmax(0,1fr);column-gap:var(--space-0-25);"));
    assert.ok(styles.includes(".timemap-timeline-header__body{display:grid;grid-template-columns:var(--timemap-row-control-column) minmax(0,1fr);column-gap:var(--timemap-row-control-gap);align-items:start;min-width:0;padding-right:calc(var(--timemap-row-actions-column) + var(--timemap-row-control-gap))}"));
    assert.ok(styles.includes(".timemap-timeline-header__remove-spacer{display:none}"));
    assert.ok(styles.includes(".timemap-day-row{padding:var(--space-0-15) 0;border:0;background:transparent}"));
    assert.ok(styles.includes(".timemap-day-layout{display:grid;grid-template-columns:var(--timemap-day-label-column) minmax(0,1fr);gap:var(--space-0-25);align-items:start}"));
    assert.ok(styles.includes(".timemap-day-label{display:block;height:var(--size-30px);min-height:var(--size-30px);padding-top:0;font-size:var(--font-size-sm-plus);font-weight:var(--font-weight-bold);line-height:var(--size-30px);"));
    assert.ok(styles.includes(".timemap-day-body{position:relative;display:block;min-width:0;padding-right:calc(var(--timemap-row-actions-column) + var(--timemap-row-control-gap))}"));
    assert.ok(styles.includes(".timemap-day-footer{display:contents}"));
    assert.ok(styles.includes("[data-test-skedpal=\"timemap-timeline-stack\"]{display:grid;gap:var(--timemap-time-range-gap)}"));
    assert.ok(styles.includes(".timemap-timeline-row{position:relative;display:grid;grid-template-columns:var(--timemap-row-control-column) minmax(0,1fr);gap:var(--timemap-row-control-gap);"));
    assert.ok(styles.includes(".timemap-block-drag-handle{height:14px;width:14px;"));
    assert.ok(styles.includes(".timemap-timeline-actions{position:absolute;left:calc(100% + var(--timemap-row-control-gap));top:50%;display:flex;width:var(--timemap-row-actions-column);align-items:center;justify-content:flex-end;gap:var(--space-0-25);transform:translateY(-50%)}"));
    assert.ok(styles.includes(".timemap-block-remove{height:18px;width:18px;"));
    assert.ok(styles.includes(".timemap-editor-day-rows-wrap > .timemap-timeline-header{margin-top:var(--space-0-25);margin-bottom:var(--space-0-2);height:var(--size-16px)}"));
    assert.ok(styles.includes(".timemap-editor-actions{flex:0 0 auto;margin:0 calc(var(--space-1-5) * -1);padding:var(--space-0-65) var(--space-1-5) var(--space-0-75);border-top:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.72);background:linear-gradient(135deg,var(--color-slate-850),var(--color-slate-900))}"));
    assert.ok(!styles.includes("[data-test-skedpal=\"task-timemap-override-day-controls\"]{"));
    assert.ok(!styles.includes("[data-test-skedpal=\"task-timemap-override-day-add\"]{"));
    assert.ok(!styles.includes("[data-test-skedpal=\"task-timemap-override-actions\"] .btn{min-height:var(--size-30px)"));
    assert.ok(!styles.includes("[data-test-skedpal=\"task-timemap-override-panel\"]:has(> .task-modal__header) > [data-test-skedpal=\"task-timemap-override-actions\"]"));

    for (const markup of readTimeMapMarkupSources()) {
      if (markup.includes('id="timemap-modal"')) {
        const configIndex = markup.indexOf('data-test-skedpal="timemap-config-row"');
        const optionsIndex = markup.indexOf('data-test-skedpal="timemap-compact-options"');
        const skipIndex = markup.indexOf('data-test-skedpal="timemap-skip-holidays-label"');
        const dayControlsIndex = markup.indexOf('data-test-skedpal="timemap-day-row"');
        const fallbackIndex = markup.indexOf('data-test-skedpal="timemap-holiday-fallback-field"');
        const rowsIndex = markup.indexOf('data-test-skedpal="timemap-day-rows-wrap"');
        const actionsIndex = markup.indexOf('data-test-skedpal="timemap-form-actions"');
        assert.ok(markup.includes('class="flex items-center justify-between gap-3 timemap-editor-header" data-test-skedpal="timemap-form-header"'));
        assert.ok(markup.includes('class="space-y-3 timemap-editor-form" data-test-skedpal="timemap-form"'));
        assert.ok(markup.includes('class="timemap-editor-config" data-test-skedpal="timemap-config-row"'));
        assert.ok(markup.includes('class="field timemap-editor-name-field" data-test-skedpal="timemap-name-field"'));
        assert.ok(markup.includes('class="field timemap-editor-color-field" data-test-skedpal="timemap-color-field"'));
        assert.ok(markup.includes('class="flex flex-wrap items-center gap-2 timemap-editor-options" data-test-skedpal="timemap-compact-options"'));
        assert.ok(markup.includes('class="timemap-editor-day-controls" data-test-skedpal="timemap-day-row"'));
        assert.ok(markup.includes('data-test-skedpal="timemap-day-label">Days</span>'));
        assert.ok(markup.includes('id="timemap-day-chips"'));
        assert.ok(markup.includes('class="timemap-editor-day-chips"'));
        assert.ok(markup.includes('class="timemap-editor-skip-holidays-wrap" data-test-skedpal="timemap-skip-holidays-wrap"'));
        assert.ok(markup.includes('id="timemap-skip-holidays-label"'));
        assert.ok(markup.includes('data-timemap-holiday-fallback-trigger="true"'));
        assert.ok(markup.includes('class="field hidden timemap-editor-fallback-field"'));
        assert.ok(markup.includes('data-timemap-holiday-fallback-popover="true"'));
        assert.ok(markup.includes('data-test-skedpal="timemap-holiday-fallback-label">Fill with</span>'));
        assert.ok(markup.includes('data-test-skedpal="timemap-holiday-fallback-close"'));
        assert.ok(!markup.includes('id="timemap-day-select"'));
        assert.ok(!markup.includes('id="timemap-day-add"'));
        assert.ok(markup.includes('class="timemap-editor-day-rows-wrap" data-test-skedpal="timemap-day-rows-wrap"'));
        assert.ok(!markup.includes('data-test-skedpal="timemap-day-rows-label"'));
        assert.ok(!markup.includes('>Time ranges</span>'));
        assert.ok(markup.includes('class="grid gap-2 timemap-editor-day-rows" data-test-skedpal="timemap-day-rows"'));
        assert.ok(markup.includes('class="space-y-3 timemap-editor-actions" data-test-skedpal="timemap-form-actions"'));
        assert.ok(markup.includes('class="timemap-editor-actions-helper" data-test-skedpal="timemap-day-rows-helper"'));
        assert.ok(configIndex !== -1);
        assert.ok(optionsIndex > configIndex);
        assert.ok(skipIndex > optionsIndex);
        assert.ok(dayControlsIndex > skipIndex);
        assert.ok(fallbackIndex > skipIndex);
        assert.ok(fallbackIndex < dayControlsIndex);
        assert.ok(rowsIndex > dayControlsIndex);
        assert.ok(actionsIndex > rowsIndex);
      }
    }

    for (const markup of readTaskModalMarkupSources()) {
      const modalStartIndex = markup.indexOf('id="task-timemap-override-modal"');
      const nextModalIndex = markup.indexOf('id="calendar-create-modal"', modalStartIndex);
      const modalMarkup = markup.slice(modalStartIndex, nextModalIndex);
      const actionsIndex = modalMarkup.indexOf('data-test-skedpal="task-timemap-override-actions"');
      const rowsIndex = modalMarkup.indexOf('data-test-skedpal="task-timemap-override-day-rows"');
      assert.ok(modalMarkup.includes('class="flex items-center justify-between gap-3 timemap-editor-header" data-test-skedpal="task-timemap-override-header"'));
      assert.ok(!modalMarkup.includes('data-test-skedpal="task-timemap-override-eyebrow"'));
      assert.ok(!modalMarkup.includes('Task-only TimeMap'));
      assert.ok(modalMarkup.includes('class="space-y-3 timemap-editor-form task-timemap-override-form" data-test-skedpal="task-timemap-override-form"'));
      assert.ok(modalMarkup.includes('class="timemap-editor-day-controls" data-test-skedpal="task-timemap-override-day-controls"'));
      assert.ok(modalMarkup.includes('data-test-skedpal="task-timemap-override-day-label">Days</span>'));
      assert.ok(modalMarkup.includes('id="task-timemap-override-day-chips"'));
      assert.ok(modalMarkup.includes('class="timemap-editor-day-chips" data-test-skedpal="task-timemap-override-day-chips"'));
      assert.ok(!modalMarkup.includes('id="task-timemap-override-day-select"'));
      assert.ok(!modalMarkup.includes('id="task-timemap-override-day-add"'));
      assert.ok(modalMarkup.includes('class="timemap-editor-day-rows-wrap" data-test-skedpal="task-timemap-override-day-rows-wrap"'));
      assert.ok(modalMarkup.includes('class="grid gap-2 timemap-editor-day-rows" data-test-skedpal="task-timemap-override-day-rows"'));
      assert.ok(modalMarkup.includes('class="space-y-3 timemap-editor-actions" data-test-skedpal="task-timemap-override-actions"'));
      assert.ok(!modalMarkup.includes('class="task-modal__form task-timemap-override-form"'));
      assert.ok(!modalMarkup.includes('class="task-modal__actions task-modal__actions--spaced" data-test-skedpal="task-timemap-override-actions"'));
      assert.ok(rowsIndex !== -1);
      assert.ok(actionsIndex > rowsIndex);
    }
  });

  it("starts the reminder modal save action disabled in the source markup", () => {
    const markup = readProjectFile("pages", "partials", "modals.html");

    assert.ok(markup.includes('id="task-reminder-save" data-test-skedpal="task-reminder-save" disabled'));
  });

  it("uses the shared task-modal backdrop for the calendar create modal", () => {
    const markup = readProjectFile("pages", "partials", "modals.html");

    assert.ok(markup.includes('id="calendar-create-modal"'));
    assert.ok(markup.includes('class="task-modal task-modal--floating calendar-create-modal hidden"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-create-panel"'));
    assert.ok(markup.includes('class="task-modal__panel task-modal__panel--surface task-modal__panel--task" data-test-skedpal="calendar-create-panel"'));
    assert.ok(!markup.includes('class="task-modal calendar-create-modal calendar-event-modal-overlay hidden"'));
    assert.ok(markup.includes('<label class="field" data-test-skedpal="calendar-create-calendar-field">'));
    assert.ok(markup.includes('<label class="field" data-test-skedpal="calendar-create-availability-field">'));
    assert.ok(markup.includes('<span class="field-label">Video link (optional)</span>'));
    assert.ok(markup.includes('data-test-skedpal="calendar-create-timezone-note"'));
    assert.ok(markup.includes("Times use your local timezone."));
    assert.ok(markup.includes('class="btn primary calendar-create-submit-btn"'));
    assert.ok(markup.includes('<span class="field-label">Deadline</span>'));
    assert.ok(!markup.includes("Deadline (optional)"));
  });
});
