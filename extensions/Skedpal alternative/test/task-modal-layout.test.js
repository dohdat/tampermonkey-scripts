import assert from "assert";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, it } from "mocha";
import { TASK_ATTACHMENT_FILE_ACCEPT } from "../src/core/constants.js";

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

describe("occurrence picker layout", () => {
  it("uses the shared modal layout with actions outside the scrolling list", () => {
    const [index, partial] = readTaskModalMarkupSources().map((markup) =>
      markup.match(/^<div\s+id="repeat-complete-modal"[\s\S]+?^<\/div>/m)?.[0]
    );
    assert.ok(index);
    assert.strictEqual(index, partial);
    assert.match(index, /data-task-property-layout="true"/);
    assert.match(index, /id="repeat-complete-list"[\s\S]+?<\/div>\s*<div class="task-modal__actions" data-test-skedpal="repeat-complete-actions"/);
  });
});

describe("reminder modal layout", () => {
  it("groups the message switch with both reminder schedules before the quick dates", () => {
    for (const markup of readTaskModalMarkupSources()) {
      const main = markup.match(/data-test-skedpal="date-picker-main">([\s\S]+?)<section class="date-picker-quick"/)?.[1];
      assert.ok(main);
      assert.match(main, /data-test-skedpal="date-picker-time-section"[\s\S]+?data-test-skedpal="date-picker-reminder-interval"[\s\S]+?data-test-skedpal="date-picker-reminder-message" hidden/);
      assert.match(markup, /<input[^>]*role="switch" data-test-skedpal="date-picker-reminder-message-toggle"/);
      assert.match(markup, /<textarea[^>]*data-test-skedpal="date-picker-reminder-message-input"/);
    }
    const styles = readProjectFile("styles", "tailwind.input.css");
    assert.match(styles, /input\[value="repeat"\]:checked\) :is\(\.date-picker-calendar,\.date-picker-quick\)\{display:none\}/);
    assert.match(styles, /\.date-picker-panel\{margin-block-start:[^}]*var\(--date-picker-one-time-height,/);
    assert.match(styles, /input\[value="repeat"\]:checked\) \.date-picker-reminder-interval\{display:flex\}/);
    assert.match(styles, /#date-picker-modal \.date-picker-reminder-interval \.field-stepper\{opacity:1\}/);
  });

  it("shows both reminder types and keeps the save action outside the scrolling form", () => {
    const [index, partial] = readTaskModalMarkupSources().map((markup) =>
      markup.match(/^<div\s+id="task-reminder-modal"[\s\S]+?^<\/div>/m)?.[0]
    );
    assert.ok(index);
    assert.strictEqual(index, partial);
    assert.match(index, /data-task-property-layout="true"/);
    assert.match(index, /id="task-reminder-once-title"[^>]*>One-time<\/h4>/);
    assert.match(index, /id="task-reminder-repeat-title"[^>]*>Repeating<\/h4>/);
    assert.match(index, /for="task-reminder-custom"/);
    assert.match(index, /for="task-reminder-repeat-custom"/);
    assert.match(index, /<\/section>\s*<\/div>\s*<div class="task-modal__actions" data-test-skedpal="task-reminder-actions"/);
  });

  it("centers the remove icon in the trailing reminder action", () => {
    const styles = readProjectFile("styles", "tailwind.input.css");
    const rule = styles.match(/\.task-reminder-row>\.task-reminder-remove-btn\{([^}]+)\}/)?.[1];
    assert.ok(rule);
    assert.match(rule, /\bdisplay:grid\b/);
    assert.match(rule, /\bgrid-column:3\b/);
    assert.match(rule, /\bplace-items:center\b/);
  });
});

function readTimeMapMarkupSources() {
  return [
    readProjectFile("pages", "index.html"),
    readProjectFile("pages", "partials", "app-shell.html"),
    readProjectFile("pages", "partials", "modals.html")
  ];
}

describe("task modal layout", () => {
  it("includes a single initially hidden Streak switch beside Repeat in both copies of the modal", () => {
    for (const markup of readTaskModalMarkupSources()) {
      assert.strictEqual([...markup.matchAll(/\bid="task-streak-enabled"/g)].length, 1);
      assert.match(markup, /data-test-skedpal="task-repeat-select"[^>]*>[\s\S]*?<\/select>\s*<\/label>\s*<label class="[^"]*\bhidden" id="task-streak-enabled-wrap" data-test-skedpal="task-streak-enabled-wrap">/);
      assert.match(markup, /id="task-streak-enabled-wrap"[^>]*>\s*<span[^>]*>Streak<\/span>\s*<span[^>]*>\s*<input type="checkbox" class="settings-switch__input" role="switch" id="task-streak-enabled"[^>]* disabled/);
    }
  });

  it("locks the document and contains scroll gestures while the task form is open", () => {
    const styles = readProjectFile("styles", "tailwind.input.css");
    assert.ok(styles.includes("html{overflow-y:scroll;scrollbar-gutter:stable}"));
    assert.ok(styles.includes("html:has(#task-form-wrap:not(.hidden)){overflow:hidden}"));
    assert.ok(styles.includes("#task-form,#task-form .task-custom-select__menu{overscroll-behavior:contain}"));
  });

  it("pairs the four property groups in two shared rows in both copies of the modal", () => {
    const [index, partial] = readTaskModalMarkupSources().map((markup) =>
      markup.match(/data-test-skedpal="task-form-properties"[\s\S]*?(?=<div class="task-form-related")/)?.[0]
    );
    assert.ok(index);
    assert.strictEqual(index, partial);

    const rows = Array.from(index.matchAll(/<div class="task-form-property-row"[^>]*>([\s\S]*?)<\/div>/g), ([, row]) =>
      Array.from(
        row.matchAll(/aria-labelledby="([^"]+)"\s+data-task-property-fields="([^"]+)"\s+data-test-skedpal="([^"]+)"/g),
        ([, title, fields, group]) => [group, title, fields]
      )
    );
    assert.deepStrictEqual(rows, [
      [
        ["task-form-effort", "task-form-effort-title", "task-duration-field task-min-block-field task-priority-field"],
        ["task-form-organization", "task-form-organization-title", "task-section-field task-subsection-field task-schedule-group-wrap task-zone-field task-calendar-pattern-field"]
      ],
      [
        ["task-form-scheduling", "task-form-scheduling-title", "task-start-from-field task-deadline-field task-repeat-field task-streak-enabled-wrap task-modal-section-timemaps"],
        ["task-form-setup", "task-form-setup-title", "task-template-field task-subtask-schedule-wrap task-guests-field"]
      ]
    ]);
    for (const markup of readTaskModalMarkupSources()) {
      for (const [, title] of rows.flat()) {
        assert.match(markup, new RegExp(`<h4 id="${title}"[^>]*>\\s*[^<]+</h4>`));
      }
      assert.match(markup, /id="task-timemap-options"[^>]+role="group"[^>]+aria-labelledby="task-modal-section-timemaps-title"/);
      assert.match(markup, /<select id="task-calendar-pattern"[^>]+aria-labelledby="task-calendar-pattern-label"[^>]+data-task-select-search="Search patterns"[^>]*>\s*<button[^>]*><selectedcontent[^>]*><\/selectedcontent><\/button>\s*<option value=""[^>]*>None<\/option>/);
      assert.doesNotMatch(markup, /<\/select>\s*<span class="task-calendar-pattern-preview"/);
    }
    const styles = readProjectFile("styles", "tailwind.input.css");
    assert.match(styles, /\.task-form-property-row\+\.task-form-property-row\s*\{[^}]*border-top:[^}]*var\(--task-form-divider\)/);
    assert.match(styles, /\.task-custom-select__option\[hidden\]\{display:none\}/);
    assert.match(styles, /#task-title:focus-visible,\s*\[data-task-property-layout="true"\] #calendar-create-title:focus-visible,\s*\[data-task-property-layout="true"\] #subsection-name:focus-visible\{\s*box-shadow:0 var\(--size-1px\) 0 rgba\(var\(--color-lime-400-rgb\),\.65\)/);
  });

  it("anchors modal close buttons and reserves space in their headers", () => {
    const styles = readProjectFile("styles", "tailwind.input.css");

    assert.ok(styles.includes(".task-modal>.task-modal__panel:where(:has(.dialog-close-btn)){position:relative}"));
    assert.match(styles, /\.task-modal__panel>:is\(\.task-modal__header,\[data-test-skedpal="chat-skill-modal-header"\]\) \.dialog-close-btn,[^{]*\{\s*position:absolute;top:var\(--space-0-75\);right:var\(--space-0-75\)/);
    assert.match(styles, /:not\(\.calendar-event-modal__header\):has\(\.dialog-close-btn\),[^{]*\{[^}]*padding-inline-end:calc\(var\(--space-0-75\) \+ var\(--size-28px\) \+ var\(--space-0-55\)\)/);
    assert.match(styles, /\.calendar-event-modal__actions\{[^}]*padding-inline-end:calc\(var\(--size-28px\) \+ var\(--space-0-15\)\)/);
    assert.ok(styles.includes(".timemap-editor-fallback-header>.timemap-editor-fallback-close{position:absolute;top:0;right:0}"));
  });

  it("uses the placeholder color for unassigned batches, zones, templates, and patterns in both editors", () => {
    for (const markup of readTaskModalMarkupSources()) {
      assert.match(markup, /id="task-schedule-group-summary"\s+class="truncate task-schedule-group-summary--placeholder"/);
      assert.match(markup, /id="subsection-task-schedule-group-summary"\s+class="truncate task-schedule-group-summary--placeholder"/);
    }
    const styles = readProjectFile("styles", "tailwind.input.css");
    const emptySelect = ':is(#task-zone,#task-template-select,#subsection-task-zone,#subsection-task-template,#task-calendar-pattern,#subsection-task-calendar-pattern):has(option[value=""]:checked)';
    assert.ok(styles.includes(`${emptySelect},`));
    assert.ok(styles.includes(`${emptySelect}+.task-custom-select__trigger,`));
    assert.match(styles, /\.task-schedule-group-summary--placeholder\s*\{\s*color:var\(--color-slate-400\)/);
  });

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
    assert.match(markup, /class="settings-switch__input"\s+role="switch"\s+id="task-suppress-missed-repeat-notifications"/);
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
      assert.deepStrictEqual(
        [...sourceMarkup.matchAll(/class="modal-close-btn field-clear-btn field-clear-btn--compact hidden"\s+aria-label="([^"]+)"\s+data-test-skedpal="([^"]+)"/g)].map(([, label, id]) => [id, label]),
        [
          ["task-start-from-clear", "Delete start date"],
          ["task-deadline-clear", "Delete deadline"],
          ["task-schedule-group-clear", "Clear task batch"],
          ["subsection-task-schedule-group-clear", "Clear task batch"],
          ["subsection-task-start-from-clear", "Delete start date"],
          ["subsection-task-deadline-clear", "Delete deadline"],
          ["subsection-task-deadline-days-clear", "Delete deadline days"]
        ]
      );
      assert.ok(sourceMarkup.includes('data-test-skedpal="task-schedule-group-clear-icon"'));
      assert.ok(sourceMarkup.includes('data-test-skedpal="subsection-task-zone-select"'));
      assert.ok(sourceMarkup.includes('Dates, task batch, template, zone'));
      assert.ok(!sourceMarkup.includes('data-test-skedpal="task-schedule-group-label">Schedule group</span>'));

      const startFromIndex = sourceMarkup.indexOf('data-test-skedpal="task-start-from-field"');
      const deadlineIndex = sourceMarkup.indexOf('data-test-skedpal="task-deadline-field"');
      const repeatIndex = sourceMarkup.indexOf('data-test-skedpal="task-repeat-field"');
      const datePickerSummaryIndex = sourceMarkup.indexOf('data-test-skedpal="date-picker-summary-value"');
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
      assert.ok(markup.includes('aria-label="Attach file"'));
      assert.ok(markup.includes(`accept="${TASK_ATTACHMENT_FILE_ACCEPT}"`));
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

  it("defaults the task link switch to checked with a short visible label", () => {
    for (const markup of readTaskModalMarkupSources()) {
      assert.match(markup, /<input id="task-link-open-all"[^>]*role="switch" checked aria-label="Open all links on click"/);
      assert.ok(markup.includes('data-test-skedpal="task-link-open-all-label">Open all</span>'));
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
    assert.ok(styles.includes(".task-organization-more__label{font-size:var(--font-size-xs);font-weight:var(--font-weight-bold);letter-spacing:var(--letter-spacing-wide);color:var(--color-slate-500)}"));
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
    assert.ok(styles.includes(".task-form-related .task-form-attachments.hidden{display:none}"));
    assert.match(styles, /\.task-form-related \.task-form-attachments:not\(\.hidden\)\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
    assert.match(styles, /\[data-task-property-layout="true"\] #task-timemap-options \[data-test-skedpal="task-timemap-regular-heading"\],\s*#subsection-timemap-options \[data-test-skedpal="timemap-regular-heading"\]\{margin-block-start:var\(--size-4px\)\}/);
    assert.ok(styles.includes(".task-form-attachments__attach{order:0;display:inline-flex;align-items:center;justify-content:center;width:var(--size-28px);min-width:var(--size-28px);height:var(--size-28px);min-height:var(--size-28px);padding:0;"));
    assert.ok(styles.includes(".task-link-editor--embedded{margin-bottom:var(--space-0-75);padding-bottom:var(--space-0-65);border-bottom:var(--size-1px) solid rgba(var(--color-slate-700-rgb),.72);overflow:visible}"));
    assert.ok(styles.includes(".task-modal__panel{width:min(var(--size-900px),100%);max-height:calc(100vh - var(--space-2-5));background:linear-gradient(135deg,var(--color-slate-800),var(--color-slate-900));border:var(--size-1px) solid var(--color-slate-700);border-radius:var(--radius-ui-lg);"));
    assert.ok(styles.includes(".task-modal__panel:has(> .task-modal__header):where(:not(dialog),[open]){display:flex;flex-direction:column}"));
    assert.ok(styles.includes(".task-modal__panel:has(> .task-modal__header) > .task-modal__form{flex:1 1 auto;min-height:0;overflow-y:auto}"));
    assert.match(styles, /\.task-modal__panel:has\(> \.task-modal__header\) \.task-modal__actions\{\s*position:sticky;bottom:0;z-index:1;/);
    assert.ok(styles.includes(".task-modal__panel--task{width:min(var(--size-900px),calc(100vw - var(--space-2)));max-height:calc(100vh - var(--space-6))}"));
    assert.ok(styles.includes('#task-form-wrap>[data-test-skedpal="task-modal-panel"]{width:100%;min-width:0;max-width:var(--size-900px,900px)}'));
    assert.ok(styles.includes(".task-modal__panel--task .task-modal__section--setup[data-collapsed=\"false\"]:not(.task-modal__section--title){border-color:rgba(var(--color-slate-700-rgb),.5);background:rgba(var(--color-slate-900-rgb),.34);box-shadow:none;transform:none}"));
    assert.ok(styles.includes(".task-modal__panel--task .task-modal__section--setup[data-collapsed=\"false\"]:not(.task-modal__section--title)::before{opacity:0;transform:scaleY(.75)}"));
    assert.match(styles, /\.task-modal__panel--task:has\(> \.task-modal__header\) > \.task-modal__actions\{\s*position:relative;bottom:auto;z-index:auto;flex:0 0 auto;/);
    assert.match(styles, /\.task-modal__panel:has\(> \.task-modal__header\) > \.task-modal__actions--fixed,\s*\.task-modal__panel--task > \.task-modal__actions,/);
    assert.ok(styles.includes(".task-modal.task-modal--under-repeat{pointer-events:none}"));
    assert.ok(styles.includes(".task-modal.task-modal--under-repeat .task-modal__panel{opacity:0;transform:scale(.985)}"));
    assert.ok(styles.includes(".btn{border-radius:var(--radius-ui-sm);"));
    assert.match(styles, /\.btn\.primary:hover:not\(:disabled,\[aria-disabled="true"\]\)\{[^}]*background:color-mix\(in srgb,var\(--color-lime-400\) 45%,rgb\(var\(--color-white-rgb\)\)\)/);
    assert.ok(styles.includes(':root[data-theme-mode="light"] .btn.primary:hover:not(:disabled,[aria-disabled="true"]){color:var(--color-slate-100)}'));
    assert.ok(styles.includes("button[class]{border-radius:var(--radius-ui-sm)}"));
    assert.match(styles, /\.global-search-panel\{[^}]*border-radius:var\(--radius-ui-lg\)/);
    assert.match(styles, /\.task-image-viewer-gallery \.lg-outer\{[^}]*border-radius:var\(--radius-ui-lg\)/);
    assert.match(styles, /\.task-modal__section,\.settings-switch,[^{]*calendar-month-overflow-popover\{border-radius:var\(--radius-ui-sm\)\}/);
    assert.ok(styles.includes(".modal-close-btn{margin-left:auto;height:var(--size-35px);width:var(--size-35px);border-radius:var(--radius-ui-sm);"));
    assert.ok(styles.includes(".modal-close-btn:hover{border-color:transparent!important;background:rgba(var(--color-slate-700-rgb),.78)!important;color:var(--color-slate-100)}"));
    assert.match(styles, /\.dialog-close-btn,\.lg-toolbar \.dialog-close-btn\{[^}]*width:var\(--size-28px\);height:var\(--size-28px\);[^}]*background:transparent/);
    assert.ok(styles.includes(".btn.muted:hover{border-color:transparent!important;background:rgba(var(--color-slate-700-rgb),.78)!important;color:var(--color-white)}"));
    assert.ok(styles.includes(".btn.ghost:hover{border-color:transparent!important;background:rgba(var(--color-slate-700-rgb),.78)!important;color:var(--color-white)}"));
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
    assert.match(styles, /\.task-form-property-group \.priority-dropdown__caret::before,\s*select::picker-icon\s*\{[^}]*mask:var\(--dropdown-chevron\)/);
    assert.match(styles, /select:is\(\.field-input,\.task-detail-select\)[^{]*\{background-image:var\(--dropdown-chevron\)/);
    assert.match(styles, /\.task-form-property-group \.field-date-icon\{right:calc\(var\(--task-form-icon-center\) - var\(--size-16px\) \/ 2\)\}/);
    assert.match(styles, /\.task-form-property-group \.task-schedule-group-caret\{position:static;transform:none\}/);
    assert.match(styles, /\.task-form-property-group \.task-duration-sync-slot\{\s*grid-column:2;grid-row:2;justify-self:start/);
    assert.match(styles, /\.task-duration-sync-btn\[aria-pressed="true"\]>\.settings-switch__track/);
    assert.match(styles, /select\.field-input:not\(\.sr-only,\[multiple\],\[size\]\)\{padding-inline-end:var\(--task-form-icon-inset,var\(--space-0-75\)\)/);
    assert.ok(styles.includes(".task-subsection-search-clear{position:absolute;right:var(--space-0-55);top:calc((100% - var(--space-0-35)) / 2);"));
    assert.ok(styles.includes(".task-subsection-search-clear::before{content:\"x\";display:block;font-size:var(--font-size-xs);line-height:1;transform:translateY(calc(var(--size-1px) * -1))}"));
    assert.ok(styles.includes("--dropdown-list-height:min(16rem,calc(100dvh - var(--space-2)))"));
    assert.ok(styles.includes("selector(select::picker(select))"));
    assert.match(styles, /\.cdx-list__checkbox-check::after,\s*:is\([^{}]*\[data-task-subsection-option\][^{}]*select:not\(\.sr-only,\[multiple\],\[size\]\) option\)::after\s*\{[^{}]*mask-image:url\("\.\.\/icons\/selection-checkmark\.svg"\)/);
    assert.match(styles, /:is\(\[aria-selected="true"\],:checked\)::after\{visibility:visible\}/);
    assert.ok(styles.includes("select:not(.sr-only,[multiple],[size]) option::checkmark{display:none}"));
    assert.ok(styles.includes("position-try-order:most-height;"));
    assert.ok(styles.includes(".task-subsection-search-option.hidden,.task-subsection-search-option[hidden]{display:none}"));
    assert.ok(styles.includes(".task-subsection-search-panel--floating{position:fixed!important;right:auto!important;z-index:calc(var(--z-modal) + 6);display:flex;flex-direction:column;overflow:hidden}"));
    assert.ok(styles.includes(".task-schedule-group-search-wrap>button.field-input:not(:hover):not(:focus-visible):not([aria-expanded=\"true\"]){border-color:var(--color-slate-700)!important}"));
    assert.ok(styles.includes(".task-schedule-group-search-wrap>button.field-input[aria-expanded=\"true\"]{border-color:rgba(var(--color-lime-400-rgb),.58)!important;box-shadow:var(--shadow-input),0 0 0 var(--size-1px) rgba(var(--color-lime-400-rgb),.18)}"));
    assert.ok(styles.includes(".task-schedule-group-panel{top:calc(100% + var(--space-0-35));display:flex;flex-direction:column;overflow:hidden;border-radius:var(--radius-ui-sm)}"));
    assert.ok(styles.includes(".task-schedule-group-panel [data-test-skedpal$=\"task-schedule-group-options\"]{flex:1 1 auto;min-height:0}"));
    assert.ok(styles.includes(".task-schedule-group-panel--floating{position:fixed!important;right:auto!important;z-index:calc(var(--z-modal) + 6)}"));
    assert.ok(styles.includes(".btn:disabled{cursor:not-allowed;opacity:.5;box-shadow:none}"));
    assert.ok(styles.includes(".btn.primary:disabled{background:var(--color-slate-700);border-color:var(--color-slate-700);color:var(--color-slate-400)}"));
    assert.match(styles, /\.task-modal__actions\{\s*display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end/);
    assert.match(styles, /\.global-search-saved-filter-actions \.btn\{\s*min-height:var\(--size-30px\);[^}]+box-shadow:none/);
    assert.match(styles, /:is\(\.global-search-saved-filter-actions \.btn:is\(\.muted,\.ghost\),\.task-modal__actions \.btn\.ghost\)\{border-color:transparent;background:transparent/);
    assert.match(styles, /:is\(\.task-modal__actions \.btn,\.global-search-saved-filter-actions \.btn,\.btn\.reschedule\):focus-visible\{outline:var\(--size-2px\) solid var\(--color-sky-400\)/);
  });

  it("uses the same button sizing and press feedback for Reschedule and modal actions", () => {
    const [index, modals] = readTaskModalMarkupSources();
    assert.match(index, /data-test-skedpal="reschedule-btn"\s+class="btn reschedule"/);
    assert.match(modals, /class="btn muted"[^>]*data-test-skedpal="task-modal-cancel"/);
    assert.match(modals, /class="btn primary"[^>]*data-test-skedpal="task-modal-submit"/);

    const styles = readProjectFile("styles", "tailwind.input.css");
    assert.match(styles, /:is\(\.task-modal__actions \.btn,\.btn\.reschedule\)\{\s*min-height:var\(--space-2-25\)/);
    assert.match(styles, /:is\(\.task-modal__actions \.btn,\.btn\.reschedule\):active:not\(:disabled,\[aria-disabled="true"\]\)\{\s*box-shadow:inset[^}]*transition-duration:0s/);
    assert.match(styles, /@media \(prefers-reduced-motion: no-preference\)\{\s*:root:not\(\[data-animations-enabled="false"\]\) [^{]+\{translate:0 var\(--size-1px\)\}/);
  });

  it("keeps native and custom dropdown items at regular weight", () => {
    const styles = readProjectFile("styles", "tailwind.input.css");

    assert.match(styles, /select:not\(\[multiple\],\[size\]\) option\{font-weight:normal\}/);
    assert.match(styles, /:is\(\.priority-dropdown__option,\.calendar-guest-picker__option,\.task-subsection-search-option\)\s*\{[^}]*font-weight:normal/);
    assert.match(styles, /\.priority-dropdown__option :is\(\.priority-dropdown__label,\.priority-dropdown__value\)\{font-weight:inherit\}/);
    assert.match(styles, /\.task-bulk-edit-select-option\{[^}]*font-weight:normal/);
    assert.match(styles, /\.task-bulk-edit-more-panel :is\(\.task-bulk-edit-select-option,\.task-bulk-edit-panel__footer-button\)\{[^}]*font-weight:normal/);
    assert.match(styles, /\.calendar-range-menu \[aria-pressed="true"\],\.calendar-range-menu \[aria-expanded="true"\]\{background:var\(--dropdown-hover\)\}/);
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
    assert.ok(!styles.includes(".task-title-row--saving [data-test-skedpal=\"task-title-inline-edit-row\"]{opacity:.74"));
    assert.ok(!styles.includes(".task-title-row--saving [data-test-skedpal=\"task-title-inline-input\"]{cursor:wait}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-input-wrap\"]{height:var(--size-26px);overflow:hidden;border:var(--size-1px) solid var(--color-slate-800);border-radius:var(--radius-ui-sm);background:var(--color-slate-950);"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-input\"]{position:relative;z-index:2;height:100%;min-width:0;min-height:0;padding:0 var(--space-0-5);border:0!important;background:transparent!important;box-shadow:none!important;font-family:inherit;font-size:inherit;font-weight:inherit;letter-spacing:0;line-height:calc(var(--size-26px) - (var(--size-1px) * 2))}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-grammar-btn\"]{position:absolute;right:calc((var(--size-26px) + var(--space-0-35)) * -1);top:50%;z-index:2;transform:translateY(-50%);margin-left:0}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-grammar-btn\"].title-icon-btn{width:var(--size-26px);min-width:var(--size-26px);height:var(--size-26px);min-height:var(--size-26px);padding:0;line-height:0}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-grammar-btn\"]>svg{display:block;width:var(--size-14px);height:var(--size-14px);margin:auto}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-input\"]:focus{border:0!important;box-shadow:none!important;outline:none!important}"));
    assert.ok(styles.includes(".task-title-parser-preview--inline{inset:var(--size-1px);z-index:1;padding:0 var(--space-0-5);font-family:inherit;font-size:inherit;font-weight:inherit;letter-spacing:0;line-height:calc(var(--size-26px) - (var(--size-1px) * 2));color:transparent}"));
    assert.ok(styles.includes(".task-title-row--editing [data-test-skedpal=\"task-title-inline-input\"].task-title-parser-input--highlighted{color:var(--color-slate-100)!important}"));
    assert.ok(styles.includes(".task-title-parser-preview--inline [data-test-skedpal=\"task-title-conversion-highlight\"]{position:absolute;display:block;overflow:hidden;color:transparent;box-shadow:none}"));
    assert.ok(styles.includes(".task-title-parser-preview{position:absolute;inset:0;z-index:3;display:block;min-width:0;overflow:hidden;white-space:pre;text-align:left;color:var(--color-slate-100);pointer-events:none}"));
    assert.ok(styles.includes(".task-title-parser-preview [data-test-skedpal=\"task-title-conversion-highlight\"]{border-radius:0;"));
    assert.ok(styles.includes('.task-title-parser-input--highlighted:not([data-test-skedpal="task-add-input"]){color:transparent!important;caret-color:var(--color-slate-100)}'));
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
    assert.ok(styles.includes('.timemap-editor-day-rows[data-test-skedpal="task-timemap-override-day-rows"]{display:flex;flex:1 1 auto;min-height:0;flex-direction:column;align-items:stretch}'));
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
    assert.ok(styles.includes(".timemap-timeline-actions{position:absolute;left:calc(100% + var(--timemap-row-control-gap));top:50%;display:flex;width:var(--timemap-row-actions-column);align-items:center;justify-content:flex-end;gap:var(--space-0-25);transform:translateY(-50%)}"));
    assert.ok(styles.includes(".timemap-block-remove{height:18px;width:18px;"));
    assert.ok(styles.includes(".timemap-editor-day-rows-wrap > .timemap-timeline-header{margin-top:var(--space-0-25);margin-bottom:var(--space-0-2);height:var(--size-16px)}"));
    assert.ok(!styles.includes("[data-test-skedpal=\"task-timemap-override-day-controls\"]{"));
    assert.ok(!styles.includes("[data-test-skedpal=\"task-timemap-override-day-add\"]{"));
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
        assert.ok(markup.includes('class="task-modal__header" data-test-skedpal="timemap-form-header"'));
        assert.ok(markup.includes('class="task-modal__form" data-test-skedpal="timemap-form"'));
        assert.ok(markup.includes('class="timemap-editor-config" data-test-skedpal="timemap-config-row"'));
        assert.ok(markup.includes('class="field timemap-editor-name-field" data-test-skedpal="timemap-name-field"'));
        assert.ok(markup.includes('class="field timemap-editor-color-field" data-test-skedpal="timemap-color-field"'));
        assert.match(markup, /<button\s+id="timemap-color-swatch"\s+type="button"[^>]*aria-controls="priority-color-modal"/);
        assert.ok(markup.includes('class="task-form-property-group timemap-editor-options" data-test-skedpal="timemap-compact-options"'));
        assert.ok(markup.includes('class="timemap-editor-day-controls" data-test-skedpal="timemap-day-row"'));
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
        assert.ok(markup.includes('class="task-modal__actions" data-test-skedpal="timemap-form-actions"'));
        assert.ok(markup.includes('class="timemap-editor-schedule-hint" data-test-skedpal="timemap-day-rows-helper"'));
        assert.match(markup, /id="timemap-modal"[\s\S]+?data-task-property-layout="true"/);
        assert.match(markup, /id="timemap-schedule-title"[^>]*>Weekly schedule<\/h4>/);
        assert.match(markup, /<\/section>\s*<\/form>\s*<div class="task-modal__actions" data-test-skedpal="timemap-form-actions"/);
        assert.match(markup, /type="submit" form="timemap-form" class="btn primary" data-test-skedpal="timemap-save"/);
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

    assert.ok(styles.includes(":is(#timemap-modal,#task-timemap-override-modal) .timemap-modal__panel"));
    assert.match(styles, /\.task-timemap-global-block\s*\{[^}]*bottom:var\(--size-2px\);[^}]*pointer-events:none/);
    assert.ok(styles.includes(".task-timemap-override-form .timemap-block-range{bottom:var(--size-8px)}"));

    for (const markup of readTaskModalMarkupSources()) {
      const modalStartIndex = markup.indexOf('id="task-timemap-override-modal"');
      const nextModalIndex = markup.indexOf('id="calendar-create-modal"', modalStartIndex);
      const modalMarkup = markup.slice(modalStartIndex, nextModalIndex);
      const actionsIndex = modalMarkup.indexOf('data-test-skedpal="task-timemap-override-actions"');
      const rowsIndex = modalMarkup.indexOf('data-test-skedpal="task-timemap-override-day-rows"');
      assert.ok(modalMarkup.includes('data-task-property-layout="true"'));
      assert.ok(modalMarkup.includes('class="task-modal__header" data-test-skedpal="task-timemap-override-header"'));
      assert.ok(modalMarkup.includes('aria-describedby="task-timemap-override-subtitle"'));
      assert.ok(modalMarkup.includes('class="task-modal__form task-timemap-override-form" data-test-skedpal="task-timemap-override-form"'));
      assert.ok(modalMarkup.includes('data-test-skedpal="task-timemap-override-schedule-title">Weekly schedule</h4>'));
      assert.ok(modalMarkup.includes('class="timemap-editor-day-chips" data-test-skedpal="task-timemap-override-day-chips"'));
      assert.ok(modalMarkup.includes('data-test-skedpal="task-timemap-override-legend-global">Global hours</span>'));
      assert.ok(modalMarkup.includes('data-test-skedpal="task-timemap-override-legend-editable">Editable hours</span>'));
      assert.ok(modalMarkup.includes('class="grid gap-2 timemap-editor-day-rows" data-test-skedpal="task-timemap-override-day-rows"'));
      assert.match(modalMarkup, /<\/section>\s*<\/div>\s*<div class="task-modal__actions timemap-override-footer" data-test-skedpal="task-timemap-override-actions"/);
      assert.match(modalMarkup, /data-test-skedpal="task-timemap-override-options">[\s\S]*id="task-timemap-override-reset"[\s\S]*id="task-timemap-override-create-timemap"[\s\S]*data-test-skedpal="task-timemap-override-confirm">/);
      assert.ok(modalMarkup.includes('class="btn primary" data-test-skedpal="task-timemap-override-save"'));
      assert.ok(rowsIndex !== -1);
      assert.ok(actionsIndex > rowsIndex);
    }
  });

  it("starts the reminder modal save action disabled in the source markup", () => {
    const markup = readProjectFile("pages", "partials", "modals.html");

    assert.ok(markup.includes('id="task-reminder-save" data-test-skedpal="task-reminder-save" disabled'));
  });

  it("uses the shared property layout for Google Calendar events", () => {
    const markup = readProjectFile("pages", "partials", "modals.html");
    const index = readProjectFile("pages", "index.html");
    const modal = /id="calendar-create-modal"[\s\S]*?data-test-skedpal="calendar-create-submit"/;

    assert.strictEqual(index.match(modal)?.[0], markup.match(modal)?.[0]);
    assert.ok(markup.match(modal)?.[0].includes('data-task-property-layout="true"'));
    assert.ok(markup.includes('class="task-modal calendar-create-modal hidden"'));
    assert.ok(markup.includes('data-test-skedpal="calendar-create-panel"'));
    assert.ok(markup.includes('class="task-form-properties" data-test-skedpal="calendar-create-grid"'));
    assert.ok(markup.includes('aria-labelledby="calendar-create-scheduling-title"'));
    assert.ok(markup.includes('aria-labelledby="calendar-create-details-title"'));
    assert.match(markup.match(modal)?.[0], /class="field-input-wrap" data-test-skedpal="calendar-create-date-wrap">\s*<input\s+id="calendar-create-date"[^>]*\breadonly\b[^>]*aria-haspopup="dialog"[^>]*aria-controls="date-picker-modal"[^>]*data-date-picker="true"[^>]*>\s*<span class="field-date-icon" aria-hidden="true" data-test-skedpal="calendar-create-date-icon">/);
    assert.ok(markup.includes('<label class="field" data-test-skedpal="calendar-create-calendar-field">'));
    assert.ok(markup.includes('<label class="field" data-test-skedpal="calendar-create-availability-field">'));
    assert.ok(markup.includes('<span class="field-label">Video link (optional)</span>'));
    assert.match(markup.match(modal)?.[0], /calendar-create-video-link-input"[\s\S]*?<\/label>\s*<\/section>\s*<\/div>\s*<div\s+id="calendar-create-guests-field"/);
    assert.match(markup, /id="calendar-create-description"\s+class="task-notes-section__body"\s+role="group"\s+aria-labelledby="calendar-create-description-label"/);
    assert.match(markup, /<\/form>\s*<div class="task-modal__actions" data-test-skedpal="calendar-create-actions"/);
    assert.match(markup, /id="calendar-create-submit"\s+type="submit"\s+form="calendar-create-form"/);
  });
});
