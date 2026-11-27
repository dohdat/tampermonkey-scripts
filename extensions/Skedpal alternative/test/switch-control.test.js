import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSwitchControl } from "../src/ui/switch-control.js";

describe("shared switch control", () => {
  it("uses the same native input and track structure in the shipped page and partials", () => {
    const layouts = ["index.html", "partials/app-shell.html", "partials/modals.html"];
    for (const layout of layouts) {
      const markup = readFileSync(new URL(`../pages/${layout}`, import.meta.url), "utf8");
      const switches = [...markup.matchAll(/<[^>]+\brole="switch"[^>]*>\s*<[^>]+>/g)];
      assert.ok(switches.length, layout);
      for (const [control] of switches) {
        assert.match(control, /^<input[^>]+type="checkbox"[^>]+class="settings-switch__input"/);
        assert.match(control, />\s*<span class="settings-switch__track"/);
      }
      assert.doesNotMatch(markup, /class="date-picker-time-toggle"/);
      if (layout !== "partials/app-shell.html") {
        assert.ok(switches.some(([control]) => control.includes('data-test-skedpal="date-picker-time-toggle"')));
      }
    }
  });

  it("builds a native switch whose checked state drives the decorative track", () => {
    const originalDocument = globalThis.document;
    globalThis.document = {
      createElement(tagName) {
        return {
          tagName,
          children: [],
          setAttribute(key, value) { this[key] = value; },
          appendChild(node) { this.children.push(node); }
        };
      }
    };
    try {
      const { control, input } = buildSwitchControl("example-switch", true);
      const [checkbox, track] = control.children;
      assert.equal(control.className, "settings-switch__control");
      assert.equal(checkbox, input);
      assert.equal(input.tagName, "input");
      assert.equal(input.type, "checkbox");
      assert.equal(input.role, "switch");
      assert.equal(input.checked, true);
      assert.equal(input["data-test-skedpal"], "example-switch");
      assert.equal(track.className, "settings-switch__track");
      assert.equal(track["aria-hidden"], "true");
      assert.equal(track.children[0].className, "settings-switch__thumb");
      assert.equal(buildSwitchControl("example-off-switch").input.checked, false);
    } finally {
      globalThis.document = originalDocument;
    }
  });
});
