import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function readRepeatModal(file) {
  const markup = readFileSync(new URL(`../pages/${file}`, import.meta.url), "utf8");
  return markup.match(/^<div\s+id="repeat-modal"[\s\S]+?^<\/div>/m)?.[0];
}

describe("custom recurrence modal layout", () => {
  it("uses the shared property layout with separate schedule and end groups", () => {
    const markup = readRepeatModal("index.html");
    assert.ok(markup);
    assert.equal(markup, readRepeatModal("partials/modals.html"));
    assert.match(markup, /data-task-property-layout="true"/);
    assert.match(markup, /class="task-form-properties" data-test-skedpal="repeat-modal-properties"/);
    assert.match(markup, /id="repeat-pattern-title"[^>]*>Schedule<\/h4>/);
    assert.match(markup, /id="repeat-ending-title"[^>]*>Ends<\/h4>/);
    assert.match(markup, /<\/section>\s*<\/div>\s*<\/div>\s*<div class="task-modal__actions" data-test-skedpal="repeat-modal-actions"/);
    assert.doesNotMatch(markup, /<details\b|data-collapsible=/);
  });

  it("keeps schedule parameters in the schedule group and end conditions in the end group", () => {
    const markup = readRepeatModal("index.html");
    const [schedule, ending] = markup.split('data-test-skedpal="repeat-ending">');
    for (const id of [
      "task-repeat-interval", "task-repeat-unit", "task-repeat-day-mode",
      "task-repeat-weekly-all-count", "task-repeat-weekly-any-count",
      "task-repeat-weekly-minimum-gap", "task-repeat-weekdays", "task-repeat-monthly-day",
      "task-repeat-monthly-weekday", "task-repeat-monthly-range-start", "task-repeat-yearly-range-end"
    ]) {
      assert.ok(schedule.includes(`id="${id}"`), id);
    }
    for (const id of ["task-repeat-end-never", "task-repeat-end-on", "task-repeat-end-date", "task-repeat-end-after", "task-repeat-end-count"]) {
      assert.ok(ending.includes(`id="${id}"`), id);
    }
    assert.match(schedule, /data-test-skedpal="task-repeat-day-mode-label">Repeat timing<\/span>/);
    const units = schedule.match(/<select id="task-repeat-unit"[^>]*>([\s\S]*?)<\/select>/)?.[1] || "";
    const labels = [...units.matchAll(/<option[^>]*>([^<]+)<\/option>/g)].map(([, label]) => label);
    assert.deepEqual(labels, ["Day", "Week", "Month", "Year", "Calendar event"]);
    assert.match(schedule, /<option value="anchor">Fixed schedule<\/option>/);
    assert.match(schedule, /<option value="completion" selected data-test-skedpal="task-repeat-day-completion-option">From last completed day<\/option>/);
    const switches = [...ending.matchAll(/role="switch" id="([^"]+)"/g)].map(([, id]) => id);
    assert.deepEqual(switches, ["task-repeat-subtasks-in-order", "task-suppress-missed-repeat-notifications"]);
  });

  it("fades in at a fixed size and position and hides the form scrollbar", () => {
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    const panel = styles.match(/#repeat-modal>\.task-modal__panel\{([^}]+)\}/)?.[1] || "";
    assert.match(panel, /--modal-start-offset:0px;/);
    assert.match(panel, /height:calc\(var\(--space-25\) \+ var\(--space-4\)\)/);
    assert.match(styles, /#task-repeat-custom\{scrollbar-width:none\}/);
    assert.doesNotMatch(styles, /#task-repeat-calendar-section[^\n]*#task-repeat-custom/);
  });

  it("puts event matches beside the matching fields and prep timing in its own group", () => {
    const markup = readRepeatModal("index.html");
    assert.match(markup, /data-test-skedpal="task-repeat-calendar-event-pane"[\s\S]*data-test-skedpal="task-repeat-calendar-title"[\s\S]*data-test-skedpal="task-repeat-calendar-preview"[\s\S]*data-test-skedpal="task-repeat-calendar-status"[\s\S]*data-test-skedpal="task-repeat-calendar-prep-pane"/);
    const [, prep] = markup.split('data-test-skedpal="task-repeat-calendar-prep-pane">');
    const choices = [...prep.matchAll(/name="task-repeat-calendar-prep" value="([^"]+)"/g)].map(([, value]) => value);
    assert.deepEqual(choices, ["days-before", "right-before"]);
    const daysRow = prep.match(/data-test-skedpal="task-repeat-calendar-days-row">([\s\S]*?)<\/div>/)?.[1] || "";
    assert.match(daysRow, /value="days-before"[\s\S]*?<\/label>\s*<fieldset id="task-repeat-calendar-days-field"/);
    assert.match(daysRow, /id="task-repeat-calendar-days" type="number" min="1"[^>]*aria-label="days before event"/);
    assert.doesNotMatch(prep, /task-repeat-calendar-(?:days|immediate)-help/);
    assert.match(markup, /id="task-repeat-calendar-title"[^>]*role="combobox"[^>]*aria-controls="task-repeat-calendar-upcoming"/);
    assert.match(markup, /data-test-skedpal="task-repeat-calendar-upcoming-status"[^>]*><\/p>\s*<div id="task-repeat-calendar-upcoming"/);
    assert.match(markup, /id="task-repeat-calendar-upcoming" role="listbox"/);
  });

  it("keeps calendar matching in Schedule and prep beneath the shared Ends choices", () => {
    const markup = readRepeatModal("index.html");
    const [schedule, ending] = markup.split('data-test-skedpal="repeat-ending">');
    assert.match(schedule, /id="task-repeat-unit"[\s\S]*id="task-repeat-calendar-section"/);
    assert.match(ending, /data-test-skedpal="repeat-ending-choices"[\s\S]*data-test-skedpal="task-repeat-calendar-prep-pane"[\s\S]*data-test-skedpal="task-repeat-options"/);
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    assert.match(styles, /#repeat-modal:has\(#task-repeat-calendar-section:not\(\.hidden\)\) :is\(\s*#task-repeat-interval,\.task-repeat-number-wrap:has\(#task-repeat-interval\)\s*\)\{visibility:hidden\}/);
    assert.doesNotMatch(styles, /#repeat-modal:has\(#task-repeat-calendar-section:not\(\.hidden\)\) .task-form-properties/);
    assert.match(styles, /#repeat-modal \[data-test-skedpal="task-repeat-calendar-title-fields"\]:not\(\.hidden\)\{margin-top:0\}/);
    assert.match(schedule, /data-test-skedpal="task-repeat-calendar-source">\s*<button[^>]+><selectedcontent data-test-skedpal="task-repeat-calendar-source-native-label"/);
    assert.match(schedule, /data-test-skedpal="task-repeat-calendar-match-mode">\s*<button[^>]+><selectedcontent data-test-skedpal="task-repeat-calendar-match-mode-native-label"/);
    assert.match(styles, /\.repeat-calendar-source selectedcontent,\s*\.task-detail-select selectedcontent\{[^}]*text-overflow:ellipsis/);
  });

  it("aligns calendar event selectors with other recurrence fields", () => {
    const markup = readRepeatModal("index.html");
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    assert.match(markup, /class="task-form-property-group repeat-calendar-pane repeat-calendar-source"/);
    assert.match(markup, /class="task-form-property-group repeat-mode-options hidden" data-test-skedpal="task-repeat-calendar-title-fields"/);
    assert.doesNotMatch(styles, /\.repeat-calendar-source \.field[^{}]*\{/);
  });

  it("puts the title label above an input spanning the Schedule column", () => {
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    assert.match(styles, /#repeat-modal \[data-test-skedpal="task-repeat-calendar-title-field"\]\{grid-template-columns:minmax\(0,1fr\)\}/);
  });

  it("keeps the clear button inside the title input controls and hides it when empty", () => {
    const markup = readRepeatModal("index.html");
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    assert.match(markup, /id="task-repeat-calendar-title" class="field-input field-input--clearable"[^>]*>\s*<button type="button"[^>]*aria-label="Clear event title" data-test-skedpal="task-repeat-calendar-title-clear"/);
    assert.match(styles, /\.repeat-calendar-title-controls>\.field-input:placeholder-shown\+\.field-clear-btn\{display:none\}/);
  });

  it("gives long event suggestions room to wrap at regular weight", () => {
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    assert.match(styles, /#repeat-modal \.repeat-calendar-title-menu:popover-open\{[^}]*width:min\(max\(var\(--size-360px\),anchor-size\(width\)\),100%\)/);
    assert.match(styles, /#repeat-modal \.repeat-calendar-title-menu \.priority-dropdown__option\{[^}]*font-weight:normal;white-space:normal;overflow-wrap:anywhere/);
  });

  it("shares the compact repeat unit width across modes and select types", () => {
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    const sizing = styles.match(/#repeat-modal :is\(#task-repeat-unit:not\(\.sr-only\),\[data-test-skedpal="task-repeat-unit-custom-select"\]\)\{([^}]+)\}/)?.[1] || "";
    assert.match(sizing, /max-inline-size:var\(--space-8\)/);
    assert.doesNotMatch(styles, /#task-repeat-calendar-section[^\n]*task-repeat-unit-custom-select/);
  });

  it("pairs the repeat end date with the shared date field icon", () => {
    const markup = readRepeatModal("index.html");
    assert.match(markup, /class="field-input-wrap" data-test-skedpal="task-repeat-end-date-wrap">\s*<input[^>]*id="task-repeat-end-date"[^>]*class="field-input field-input--clearable"[^>]*data-date-picker="true"[^>]*>\s*<span class="field-date-icon" aria-hidden="true" data-test-skedpal="task-repeat-end-date-icon">/);
  });

  it("aligns the minimum gap input and hours label on the same text baseline", () => {
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    assert.match(styles, /#repeat-modal \[data-test-skedpal="task-repeat-weekly-minimum-gap-value"\]\{align-items:baseline\}/);
  });
});
