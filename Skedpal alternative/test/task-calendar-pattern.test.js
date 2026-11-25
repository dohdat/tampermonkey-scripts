import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "mocha";
import { CALENDAR_TASK_PATTERNS } from "../src/core/constants.js";
import { setTaskCalendarPatternPicker } from "../src/ui/tasks/task-calendar-pattern.js";

function buildPatternSelect() {
  const field = { classList: { toggle: (className, enabled) => { field[className] = enabled; } } };
  return {
    field,
    value: "",
    options: [{ value: "", textContent: "None" }],
    closest: () => field,
    ownerDocument: { createElement: () => ({ setAttribute() {} }) },
    appendChild(option) {this.options.push(option);}
  };
}

describe("task calendar pattern picker", () => {
  it("loads all choices and resets the value when opening a different task", () => {
    const select = buildPatternSelect();

    setTaskCalendarPatternPicker({ calendarPattern: "warning" }, select);
    assert.equal(select.value, "warning");
    assert.equal(select.field.hidden, false);
    assert.deepEqual(
      select.options.map(({ value, textContent }) => [value, textContent]),
      [["", "None"], ...Object.entries(CALENDAR_TASK_PATTERNS)]
    );

    setTaskCalendarPatternPicker({}, select);
    assert.equal(select.value, "");
    assert.equal(select.options.length, Object.keys(CALENDAR_TASK_PATTERNS).length + 1);

    setTaskCalendarPatternPicker(null, select);
    assert.equal(select.field.hidden, true);
  });

  it("treats saved retired patterns as None", () => {
    const select = buildPatternSelect();
    for (const calendarPattern of ["focus", "home", "errands", "rest", "meeting"]) {
      setTaskCalendarPatternPicker({ calendarPattern }, select);
      assert.equal(select.value, "");
      assert.ok(!select.options.some(({ value }) => value === calendarPattern));
    }
  });

  it("ships distinct calendar patterns with a tinted preview and diagonal right-side fade", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    const overlayRule = css.match(/\.calendar-event-pattern\{[^}]*mask-image:[^}]+\}/)?.[0];
    assert.ok(overlayRule);
    assert.match(overlayRule, /inset:0;/);
    assert.match(overlayRule, /mask-image:linear-gradient\(135deg,transparent 50%,rgb\(var\(--color-black-rgb\)\) 92%\)/);
    assert.match(overlayRule, /--calendar-pattern-fill:var\(--calendar-pattern-base-fill,/);
    assert.match(css, /\.calendar-event-pattern::?before,\.task-calendar-pattern-preview::?before\{[^}]*background-image:var\(--calendar-pattern-image,none\)/);
    assert.match(css, /background-color:var\(--calendar-pattern-surface,color-mix\(in srgb,var\(--calendar-pattern-fill,/);
    assert.match(css, /\.calendar-event--selected \.calendar-event-pattern\{--calendar-pattern-fill:var\(--card-selection-fill\)\}/);

    const images = Object.keys(CALENDAR_TASK_PATTERNS).map((value) => {
      const selector = new RegExp(`\\.calendar-event\\[data-calendar-pattern=["']?${value}["']?\\][^{]+option\\[value=["']?${value}["']?\\]:checked\\)\\{--calendar-pattern-image:([^;}]+)`);
      const patternImage = css.match(selector)?.[1];
      assert.match(patternImage || "", /(?:gradient|url)\(/, `Missing pattern image in stylesheet for ${value}`);
      return patternImage;
    });
    assert.equal(new Set(images).size, images.length);
  });

  it("uses fixed yellow and dark stripes for the Warning pattern", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=warning\][^{]*\{--calendar-pattern-image:repeating-linear-gradient\(45deg,var\(--color-yellow-400\) 0 10px,var\(--color-warning-stripe-dark\) 10px 20px\);--calendar-pattern-opacity:1\}/);
  });

  it("uses a non-repeating red warning tile strip for Important", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=important\][^{]*option\[value=important\]:checked\)\{--calendar-pattern-image:url\(\.\.\/icons\/calendar-pattern-important\.png\?v=3\);[^}]*--calendar-pattern-image-repeat:no-repeat;[^}]*--calendar-pattern-surface:color-mix\(in srgb,var\(--color-red-600\)/);
    const tile = readFileSync(new URL("../icons/calendar-pattern-important.png", import.meta.url));
    assert.equal(tile.subarray(1, 4).toString(), "PNG");
    assert.ok(tile.readUInt32BE(16) > tile.readUInt32BE(20) * 20);
  });

  it("shows the saved Travelling pattern as Driving and uses a car tile", () => {
    const select = buildPatternSelect();
    setTaskCalendarPatternPicker({ calendarPattern: "travelling" }, select);
    assert.equal(select.value, "travelling");
    assert.equal(select.options.find(({ value }) => value === "travelling").textContent, "Driving");

    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=travelling\][^{]*option\[value=travelling\]:checked\)\{--calendar-pattern-image:url\(\.\.\/icons\/calendar-pattern-driving\.png\)/);
    const tile = readFileSync(new URL("../icons/calendar-pattern-driving.png", import.meta.url));
    assert.equal(tile.subarray(1, 4).toString(), "PNG");
  });

  it("uses the food illustration tile for Eating in the calendar and picker", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=eating\][^{]*option\[value=eating\]:checked\)\{--calendar-pattern-image:url\(\.\.\/icons\/calendar-pattern-eating\.png\)/);
    const tile = readFileSync(new URL("../icons/calendar-pattern-eating.png", import.meta.url));
    assert.equal(tile.subarray(1, 4).toString(), "PNG");
  });

  it("uses the soccer illustration tile for Exercise in the calendar and picker", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=exercise\][^{]*option\[value=exercise\]:checked\)\{--calendar-pattern-image:url\(\.\.\/icons\/calendar-pattern-exercise\.png\?v=2\);[^}]*--calendar-pattern-image-position:center top/);
    const tile = readFileSync(new URL("../icons/calendar-pattern-exercise.png", import.meta.url));
    assert.equal(tile.subarray(1, 4).toString(), "PNG");
  });

  it("offers Church and uses its illustration tile in the calendar and picker", () => {
    const select = buildPatternSelect();
    setTaskCalendarPatternPicker({ calendarPattern: "church" }, select);
    assert.equal(select.value, "church");
    assert.equal(select.options.find(({ value }) => value === "church").textContent, "Church");

    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=church\][^{]*option\[value=church\]:checked\)\{--calendar-pattern-image:url\(\.\.\/icons\/calendar-pattern-church\.png\)/);
    const tile = readFileSync(new URL("../icons/calendar-pattern-church.png", import.meta.url));
    assert.equal(tile.subarray(1, 4).toString(), "PNG");
  });

  it("uses the school doodle tile for Study in the calendar and picker", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=study\][^{]*option\[value=study\]:checked\)\{--calendar-pattern-image:url\(\.\.\/icons\/calendar-pattern-study\.png\)/);
    const tile = readFileSync(new URL("../icons/calendar-pattern-study.png", import.meta.url));
    assert.equal(tile.subarray(1, 4).toString(), "PNG");
  });

  it("uses the party popper tile for Celebration in the calendar and picker", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=celebration\][^{]*option\[value=celebration\]:checked\)\{--calendar-pattern-image:url\(\.\.\/icons\/calendar-pattern-celebration\.png\)/);
    const tile = readFileSync(new URL("../icons/calendar-pattern-celebration.png", import.meta.url));
    assert.equal(tile.subarray(1, 4).toString(), "PNG");
  });
});
