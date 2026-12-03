import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function readSubsectionModal(page) {
  const markup = readFileSync(new URL(`../pages/${page}`, import.meta.url), "utf8");
  return markup.match(/<div\s+id="subsection-form-wrap"[\s\S]+?(?=<div\s+id="repeat-modal")/)?.[0];
}

describe("subsection modal layout", () => {
  it("uses the same property layout in both copies of the add and edit form", () => {
    const markup = readSubsectionModal("partials/modals.html");
    assert.ok(markup);
    assert.equal(readSubsectionModal("index.html"), markup);
    assert.match(markup, /data-task-property-layout="true"/);
    assert.match(markup, /class="task-modal__panel task-modal__panel--surface task-modal__panel--task"/);
    assert.match(markup, /class="task-modal__header task-modal__header--task"/);
    assert.match(markup, /class="task-modal__form task-modal__form--task subsection-modal__form"/);
    assert.match(markup, /id="subsection-name"\s+required\s+placeholder="Subsection name"/);
    assert.match(markup, /class="sr-only" data-test-skedpal="subsection-name-label">Subsection name/);
    assert.match(markup, /<\/form>\s*<div class="task-modal__actions" data-test-skedpal="subsection-modal-actions">/);
    assert.match(markup, /type="submit" form="subsection-form"[^>]+>Save subsection/);
    assert.doesNotMatch(markup, /<details\b|data-collapsible=/);
  });

  it("uses the task editor's four groups and keeps shared fields in matching order", () => {
    const markup = readSubsectionModal("index.html");
    const taskMarkup = readFileSync(new URL("../pages/partials/modals.html", import.meta.url), "utf8");
    const taskGroups = taskMarkup.match(/data-test-skedpal="task-form-properties"[\s\S]*?(?=data-test-skedpal="task-form-related")/)?.[0];
    const getHeadings = (source) => [...source.matchAll(/class="task-form-property-group__title"[^>]*>([^<]+)<\/h4>/g)]
      .map(([, title]) => title);
    assert.ok(taskGroups);
    assert.deepEqual(getHeadings(markup), getHeadings(taskGroups));

    const rows = [...markup.matchAll(/<div class="task-form-property-row"[^>]*>([\s\S]*?<\/section>)\s*<\/div>/g)];
    const groups = rows.map(([, row]) =>
      [...row.matchAll(/<section class="task-form-property-group" aria-labelledby="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)]
    );
    const expected = [
      [
        ["subsection-effort-title", [
          "subsection-task-duration", "subsection-task-min-block", "subsection-task-duration-sync", "subsection-task-priority"
        ]],
        ["subsection-organization-title", [
          "subsection-task-schedule-group-trigger", "subsection-task-schedule-group-search",
          "subsection-task-zone", "subsection-task-calendar-pattern"
        ]]
      ],
      [
        ["subsection-scheduling-title", [
          "subsection-task-start-from", "subsection-task-deadline-mode", "subsection-task-deadline", "subsection-task-deadline-days",
          "subsection-task-repeat", "subsection-task-reminder-days", "subsection-timemap-options"
        ]],
        ["subsection-options-title", [
          "subsection-task-template", "subsection-task-subtask-schedule", "subsection-task-guests-entry",
          "subsection-task-title", "subsection-task-scheduling-disabled", "subsection-show-empty-favorite"
        ]]
      ]
    ];
    const fieldIds = new Set(expected.flat().flatMap(([, fields]) => fields));
    assert.deepEqual(groups.map((row) => row.map(([, labelledBy, content]) => [
      labelledBy,
      [...content.matchAll(/\s+id="([^"]+)"/g)].map(([, id]) => id).filter((id) => fieldIds.has(id))
    ])), expected);
    assert.match(markup, /id="subsection-task-schedule-group-id" data-test-skedpal="subsection-task-schedule-group-id"/);
    assert.match(markup, /id="subsection-timemap-overrides"\s+type="hidden"/);
    assert.match(markup, /data-test-skedpal="subsection-task-min-block-decrease"\s*><\/button>\s*<\/div>\s*<\/div>\s*<div class="task-duration-sync-slot"/);
    assert.match(markup, /id="subsection-task-duration-sync"[^>]+aria-labelledby="subsection-duration-sync-label"/);
    assert.match(markup, /id="subsection-duration-sync-label"[^>]+>Sync with duration<\/span>/);
    assert.match(markup, /id="subsection-task-deadline"[^>]+aria-labelledby="subsection-task-deadline-label"/);
    assert.match(markup, /<select id="subsection-task-calendar-pattern"[^>]+aria-labelledby="subsection-task-calendar-pattern-label"[^>]+data-task-select-search="Search patterns"[^>]*>\s*<button[^>]*><selectedcontent[^>]*><\/selectedcontent><\/button>\s*<option value=""[^>]*>None<\/option>/);
    assert.match(markup, /id="subsection-timemap-options"[^>]+role="group"[^>]+aria-labelledby="subsection-allowed-timemaps-label"/);
  });

  it("uses the shared tooltip and reserves separate space for the deadline suffix and clear button", () => {
    const markup = readSubsectionModal("index.html");
    const deadlineToggle = markup.match(/<input\s+id="subsection-task-deadline-mode"[^>]+>/)?.[0];
    assert.match(deadlineToggle, /data-skedpal-tooltip="Switch between a fixed date and days after task creation"/);
    assert.doesNotMatch(deadlineToggle, /\stitle=/);

    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    assert.match(styles, /--subsection-deadline-suffix-inset:calc\(var\(--task-form-icon-center, var\(--space-0-85\)\) \+ var\(--size-12px\) \+ var\(--space-0-25\)\)/);
    assert.match(styles, /subsection-task-deadline-days-label"\]\{right:var\(--subsection-deadline-suffix-inset\)\}/);
    assert.match(styles, /subsection-task-deadline-days-wrap"\] \.field-input\{padding-inline-end:calc\(var\(--subsection-deadline-suffix-inset\) \+ var\(--size-28px\)\)\}/);
  });

  it("places a labelled multiline reference link editor beneath the property rows", () => {
    const markup = readSubsectionModal("index.html");
    const options = markup.indexOf('data-test-skedpal="subsection-options"');
    const referenceLinks = markup.indexOf('data-test-skedpal="subsection-modal-link-field"');
    assert.ok(options >= 0 && referenceLinks > options);
    assert.match(markup.slice(referenceLinks), /<label for="subsection-task-link"[^>]*>Reference links<\/label>/);
    assert.match(markup.slice(referenceLinks), /<textarea\s+id="subsection-task-link"[^>]+aria-describedby="subsection-reference-links-hint"/);
    assert.match(markup.slice(referenceLinks), /One URL or wildcard pattern per line/);
  });

  it("keeps both switches in the subsection options group", () => {
    const markup = readSubsectionModal("index.html");
    const options = markup.match(/<section[^>]+data-test-skedpal="subsection-options"[^>]*>([\s\S]+?)<\/section>/)?.[1];
    assert.ok(options);
    assert.deepEqual(
      [...options.matchAll(/role="switch"\s+id="([^"]+)"/g)].map(([, id]) => id),
      ["subsection-task-scheduling-disabled", "subsection-show-empty-favorite"]
    );
  });

  it("pairs each requested field label with accessible help for its setting", () => {
    const markup = readSubsectionModal("index.html");
    const rows = [...markup.matchAll(/class="field-label field-label--with-help"[^>]*>\s*<label for="([^"]+)"[^>]*>([^<]+)<\/label>\s*(<button[\s\S]*?<\/button>)/g)];
    const expected = [
      ["subsection-task-schedule-group-trigger", "Task batch", "same day"],
      ["subsection-task-zone", "Default zone", "daily or weekly"],
      ["subsection-task-template", "Default template", "subtasks"],
      ["subsection-task-title", "Default task title", "prefix"],
      ["subsection-task-scheduling-disabled", "Exclude from scheduling", "child subsections"],
      ["subsection-show-empty-favorite", "Show empty in Favorites", "marked as a favorite"]
    ];
    assert.deepEqual(rows.map(([, control, label]) => [control, label]), expected.map(([control, label]) => [control, label]));
    rows.forEach(([, , label, button], index) => {
      assert.match(button, /type="button"\s+data-field-help\s+data-test-skedpal="subsection-[^"]+-help"/);
      assert.ok(button.includes(`aria-label="About ${label.toLowerCase()}"`));
      assert.match(button, new RegExp(`aria-description="[^"]*${expected[index][2]}[^"]*"`));
    });
  });

  it("reuses the responsive property styles and preserves inline control affordances", () => {
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");

    assert.match(styles, /\.task-form-property-row\s*\{\s*display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
    assert.match(styles, /\.field-label--with-help\s*\{[^}]*align-items:center;gap:var\(--space-0-25\)/);
    assert.match(styles, /\.subsection-modal__form \.field-label--with-help>\.field-help-btn\s*\{translate:0 calc\(var\(--size-1px\) \* 1\.5\)\}/);
    assert.match(styles, /@media \(max-width:767px\)\s*\{[^@]+\.task-form-property-row\s*\{grid-template-columns:minmax\(0,1fr\)/);
    assert.match(styles, /:is\([^)]*#subsection-name\b[^)]*\)\s*\{[^}]+font-size:var\(--font-size-tw-2xl\)/);
    assert.match(styles, /#subsection-name:focus-visible\s*\{\s*box-shadow:0 var\(--size-1px\) 0 rgba\(var\(--color-lime-400-rgb\),\.65\)/);
    assert.match(styles, /\[data-task-property-layout="true"\]>\.task-modal__panel:has\(>\.task-modal__header\)>\.task-modal__actions\s*\{[^}]+flex:0 0 auto/);
    assert.ok(styles.includes(".subsection-deadline-input>.field-input-wrap.hidden{display:none!important}"));
    assert.ok(styles.includes('[data-test-skedpal="subsection-task-guests-picker"]:has(.calendar-guest-picker__input[aria-expanded="true"]){z-index:calc(var(--z-modal) + 2)}'));
    assert.ok(styles.includes(".calendar-guest-picker__chip-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"));
    assert.ok(styles.includes(".task-guest-picker .calendar-guest-picker__remove{flex:0 0 var(--size-16px)}"));
    assert.match(styles, /@media \(hover:hover\)\{\s*\.calendar-guest-picker__chip:not\(:hover\) \.calendar-guest-picker__remove:not\(:focus-visible\)\{opacity:0;pointer-events:none\}/);
    assert.ok(styles.includes('#subsection-timemap-options [data-test-skedpal="timemap-regular-heading"]{margin-block-start:var(--size-4px)}'));
    assert.ok(styles.includes(".timemap-pills label:has(input:checked){opacity:1;filter:none;"));
    assert.ok(styles.includes(".field-clear-btn.hidden{display:none!important}"));
    assert.match(styles, /\.field-clear-btn--compact\{width:var\(--size-24px\);height:var\(--size-24px\)/);
    assert.match(styles, /\.field-clear-btn--compact \.modal-close-icon\{width:var\(--size-14px\);height:var\(--size-14px\)/);
  });
});
