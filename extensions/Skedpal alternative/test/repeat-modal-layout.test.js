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
    assert.match(schedule, /<option value="completion" selected>Count from completion<\/option>/);
    const switches = [...ending.matchAll(/role="switch" id="([^"]+)"/g)].map(([, id]) => id);
    assert.deepEqual(switches, ["task-repeat-subtasks-in-order", "task-suppress-missed-repeat-notifications"]);
  });

  it("fades in at a fixed size and position and hides the form scrollbar", () => {
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    const panel = styles.match(/#repeat-modal>\.task-modal__panel\{([^}]+)\}/)?.[1] || "";
    assert.match(panel, /--modal-start-offset:0px;/);
    assert.match(panel, /height:calc\(var\(--space-25\) \+ var\(--space-4\)\)/);
    assert.match(styles, /#task-repeat-custom\{scrollbar-width:none\}/);
  });

  it("keeps calendar recurrence feedback below the controls in the options column", () => {
    const markup = readRepeatModal("index.html");
    const [, options] = markup.split('data-test-skedpal="repeat-ending">');
    assert.match(options, /data-test-skedpal="task-repeat-options"[\s\S]*data-test-skedpal="task-repeat-calendar-preview"[\s\S]*data-test-skedpal="task-repeat-calendar-status"/);
  });

  it("uses a consistent gap across the calendar recurrence schedule fields", () => {
    const styles = readFileSync(new URL("../styles/tailwind.input.css", import.meta.url), "utf8");
    assert.match(styles, /\.repeat-mode-options:not\(\.hidden\)\{[^}]*gap:var\(--space-0-45\)/);
    assert.match(styles, /#task-repeat-calendar-section:not\(\.hidden\)\{margin-top:var\(--space-0-45\)\}/);
    assert.match(styles, /#repeat-modal \[data-test-skedpal="task-repeat-calendar-title-fields"\]:not\(\.hidden\)\{margin-top:0\}/);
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
