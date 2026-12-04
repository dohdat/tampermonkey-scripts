import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "mocha";
import { CALENDAR_PATTERN_TILE, CALENDAR_TASK_PATTERNS } from "../src/core/constants.js";
import { setCalendarPatternSelectValue, setTaskCalendarPatternPicker } from "../src/ui/tasks/task-calendar-pattern.js";

function buildPatternSelect() {
  const field = { classList: { toggle: (className, enabled) => { field[className] = enabled; } } };
  return {
    field,
    value: "",
    options: [{ value: "", textContent: "None", children: [] }],
    closest: () => field,
    ownerDocument: { createElement: () => ({
      attributes: {},
      children: [],
      setAttribute(name, value) { this.attributes[name] = value; },
      appendChild(child) { this.children.push(child); }
    }) },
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
    assert.deepEqual(select.options[0].children, []);
    for (const option of select.options.slice(1)) {
      const [preview] = option.children;
      assert.equal(preview.className, "task-calendar-pattern-preview");
      assert.equal(preview.attributes["data-calendar-pattern"], option.value);
      assert.equal(preview.attributes["data-test-skedpal"], `task-calendar-pattern-option-${option.value}-preview`);
      assert.equal(preview.attributes["aria-hidden"], "true");
    }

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

  it("shows a saved Meeting prep pattern and makes it searchable by agenda", () => {
    const select = buildPatternSelect();
    setTaskCalendarPatternPicker({ calendarPattern: "meeting-prep" }, select);

    assert.equal(select.value, "meeting-prep");
    const option = select.options.find(({ value }) => value === "meeting-prep");
    assert.equal(option.textContent, "Meeting prep");
    assert.match(option.attributes["data-search-dropdown-text"], /\bagenda\b/);
  });

  it("starts decoding each preview when a modal opens and shares the images across pickers", () => {
    const decoded = [];
    const view = {
      Image: class {
        decode() {
          decoded.push(this.src);
          return Promise.resolve();
        }
      },
      getComputedStyle(preview, pseudo) {
        assert.equal(pseudo, "::before");
        return { backgroundImage: `url("${getImageUrl(preview.attributes["data-calendar-pattern"])}"), none` };
      }
    };
    function getImageUrl(pattern) {
      return `chrome-extension://fixture/icons/calendar-pattern-${pattern}.webp?v=fixture`;
    }
    function buildPreloadSelect() {
      const select = buildPatternSelect();
      select.ownerDocument.defaultView = view;
      select.querySelectorAll = () => select.options.flatMap(({ children }) => children);
      return select;
    }

    const taskSelect = buildPreloadSelect();
    setTaskCalendarPatternPicker(null, taskSelect);
    assert.deepEqual(decoded, []);

    setTaskCalendarPatternPicker({}, taskSelect);
    const expected = Object.keys(CALENDAR_TASK_PATTERNS).map(getImageUrl);
    assert.deepEqual(decoded, expected);

    setCalendarPatternSelectValue(buildPreloadSelect(), "church");
    assert.deepEqual(decoded, expected);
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

    assert.match(css, /\.calendar-month-event \.calendar-event-pattern,\.task-calendar-pattern-preview\{--calendar-pattern-tile-height:var\(--size-38px\)/);
  });

  it("blends the themed backgrounds with the event color in calendar cards and previews", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    const artwork = css.match(/\.calendar-event-pattern::?before,\.task-calendar-pattern-preview::?before\{[^}]+\}/)?.[0];
    assert.ok(artwork);
    assert.match(artwork, /background-color:var\(--calendar-pattern-surface,color-mix\(in srgb,var\(--calendar-pattern-fill,var\(--color-slate-800\)\) 36%,var\(--calendar-pattern-tint,var\(--color-slate-800\)\)\)\)/);

    const tints = {
      "meeting-prep": "var(--color-blue-500)",
      travelling: "var(--color-blue-400)",
      eating: "var(--color-orange-400)",
      exercise: "var(--color-green-300)",
      cleaning: "var(--color-cyan-400)",
      shopping: "var(--color-green-500)",
      study: "var(--color-purple-500)",
      celebration: "color-mix(in srgb,var(--color-yellow-400) 74%,rgb(var(--color-white-rgb)))"
    };
    for (const [pattern, tint] of Object.entries(tints)) {
      const rule = css.match(new RegExp(`\\.calendar-event\\[data-calendar-pattern=${pattern}\\],\\.task-calendar-pattern-preview\\[data-calendar-pattern=${pattern}\\]\\{[^}]+\\}`))?.[0];
      assert.ok(rule?.includes(`--calendar-pattern-tint:${tint}`), `${pattern} should use its themed background`);
    }
  });

  it("ships a wide transparent cartoon tile for every pattern in the calendar and picker", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    const revisions = { warning: "cartoon", important: "cartoon", church: "gold-line-art" };

    for (const value of Object.keys(CALENDAR_TASK_PATTERNS)) {
      const assetName = value === "travelling" ? "driving" : value;
      const path = `../icons/calendar-pattern-${assetName}.webp`;
      const revision = revisions[value] || "sparse";
      const selector = new RegExp(`\\.calendar-event\\[data-calendar-pattern=${value}\\],\\.task-calendar-pattern-preview\\[data-calendar-pattern=${value}\\]\\{--calendar-pattern-image:([^;}]+)`);
      const patternImage = css.match(selector)?.[1];
      assert.ok(patternImage?.startsWith(`url(${path}?v=${revision})`), `Missing cartoon tile for ${value}`);

      const tile = readFileSync(new URL(path, import.meta.url));
      assert.equal(tile.toString("ascii", 0, 4), "RIFF");
      assert.equal(tile.toString("ascii", 8, 16), "WEBPVP8L", `${value} should be lossless WebP`);
      assert.equal(tile[20], 0x2f, `${value} lossless bitstream signature`);
      // The VP8L bitstream packs width and height (minus one) into two 14-bit fields.
      const header = tile.readUInt32LE(21);
      assert.equal((header >>> 28) & 1, 1, `${value} should include alpha`);
      assert.equal((header & 0x3fff) + 1, CALENDAR_PATTERN_TILE.width, `${value} tile width`);
      assert.equal(((header >>> 14) & 0x3fff) + 1, CALENDAR_PATTERN_TILE.height, `${value} tile height`);
    }
  });

  it("uses a white surface behind Church artwork on events and in the picker", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=church\],\.task-calendar-pattern-preview\[data-calendar-pattern=church\]\{[^}]*--calendar-pattern-surface:rgb\(var\(--color-white-rgb\)\);--calendar-pattern-opacity:1\}/);
  });

  it("reveals more motifs as wide event cards grow taller", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event-pattern-motif--extra\{display:none;position:absolute/);
    assert.match(css, /@container calendar-pattern\s*\(min-height:6\.5rem\) and \(max-height:8rem\) and \(width\s*>\s*13rem\)\{\s*\.calendar-event\[data-calendar-pattern=shopping\] \.calendar-event-pattern-motif--extra\[data-calendar-pattern-extra-tier=tall\]\s*\{display:block;scale:\.84/);
    assert.match(css, /@container calendar-pattern\s*\(min-height:8rem\) and \(width\s*>\s*13rem\)\{\.calendar-event-pattern-motif--extra\[data-calendar-pattern-extra-tier=tall\]\{display:block\}/);
    assert.match(css, /@container calendar-pattern\s*\(min-height:13rem\) and \(width\s*>\s*13rem\)\{\.calendar-event-pattern-motif--extra\[data-calendar-pattern-extra-tier=very-tall\]\{display:block\}/);
    assert.match(css, /@container calendar-pattern\s*\(min-height:22rem\) and \(width\s*>\s*13rem\)\{\.calendar-event-pattern-motif--extra\[data-calendar-pattern-extra-tier=long\]\{display:block\}/);
    assert.match(css, /@container calendar-pattern\s*\(min-height:29rem\) and \(width\s*>\s*13rem\)\{\.calendar-event-pattern-motif--extra\[data-calendar-pattern-extra-tier=very-long\]\{display:block\}/);
  });

  it("layers the Warning stickers over black and yellow safety stripes", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=warning\][^{]*\{--calendar-pattern-image:url\(\.\.\/icons\/calendar-pattern-warning\.webp\?v=cartoon\);--calendar-pattern-backdrop:repeating-linear-gradient\(45deg,color-mix\(in srgb,var\(--color-yellow-400\) 76%,var\(--color-warning-stripe-dark\)\) 0 10px,var\(--color-warning-stripe-dark\) 10px 20px\)/);
    assert.match(css, /\.calendar-event-pattern--scattered::?before\{background-image:var\(--calendar-pattern-backdrop,none\);background-size:100% 100%\}/);
  });

  it("uses a single row of Important badges on a red surface", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    assert.match(css, /\.calendar-event\[data-calendar-pattern=important\][^{]*\{[^}]*--calendar-pattern-surface:color-mix\(in srgb,var\(--color-red-600\)/);
    assert.match(css, /\.calendar-event\[data-calendar-pattern=important\] \.calendar-event-pattern::?before,\.task-calendar-pattern-preview\[data-calendar-pattern=important\]::?before\{background-position:(?:center|50%);background-size:auto var\(--calendar-pattern-tile-height\)\}/);
  });

  it("previews the full tile and limits the number of motifs on narrow cards", () => {
    const css = readFileSync(new URL("../styles/tailwind.css", import.meta.url), "utf8");
    const artwork = css.match(/\.calendar-event-pattern::?before,\.task-calendar-pattern-preview::?before\{[^}]+\}/)?.[0];
    assert.ok(artwork);
    assert.match(artwork, /background-position:(?:right center|100%);background-size:auto min\(100%,var\(--calendar-pattern-tile-height\)\),100% 100%;background-repeat:repeat-x/);
    assert.match(css, /@container calendar-pattern\s*\(max-width:13rem\)\{\.calendar-event-pattern-motif:nth-child\(n\+4\)\{display:none\}/);
  });

  it("shows the saved Travelling pattern as Driving", () => {
    const select = buildPatternSelect();
    setTaskCalendarPatternPicker({ calendarPattern: "travelling" }, select);
    assert.equal(select.value, "travelling");
    assert.equal(select.options.find(({ value }) => value === "travelling").textContent, "Driving");
  });
});
