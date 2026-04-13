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
    assert.ok(css.includes("@keyframes appViewIn"));
    assert.ok(css.includes(".task-modal:not(.hidden){animation:modalOverlayFadeIn"));
    assert.ok(css.includes(".task-modal .task-modal__panel{animation:taskModalPanelIn"));
    assert.ok(css.includes(".view:not(.hidden){animation:appViewIn"));
    assert.ok(css.includes(".notification-center{"));
  });

  it("disables the added UI animations when reduced motion is requested", () => {
    const css = readProjectFile("styles", "tailwind.input.css");

    assert.ok(css.includes("@media (prefers-reduced-motion: reduce){"));
    assert.ok(css.includes(".task-modal,"));
    assert.ok(css.includes(".task-modal .task-modal__panel,"));
    assert.ok(css.includes(".notification-center,"));
    assert.ok(css.includes(".view,"));
    assert.ok(css.includes("animation:none"));
  });
});
