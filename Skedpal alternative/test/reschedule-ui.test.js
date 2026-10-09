import assert from "assert";
import { describe, it } from "mocha";
import {
  RESCHEDULE_BUTTON_LABEL,
  RESCHEDULE_BUTTON_LOADING_LABEL
} from "../src/ui/constants.js";
import {
  setCalendarRescheduleLoading,
  setCalendarRescheduleVeilLoading,
  setRescheduleButtonLoading,
  setRescheduleButtonsLoading
} from "../src/ui/tasks/reschedule-ui.js";

class FakeButton {
  constructor(label = RESCHEDULE_BUTTON_LABEL) {
    this.dataset = {};
    this.disabled = false;
    this.textContent = label;
    this.attributes = new Map();
    this._classSet = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => this._classSet.add(name)),
      remove: (...names) => names.forEach((name) => this._classSet.delete(name)),
      contains: (name) => this._classSet.has(name)
    };
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  getAttribute(name) {
    return this.attributes.get(name);
  }
}

describe("reschedule ui helpers", () => {
  it("shows and clears the loading state for a reschedule button", () => {
    const button = new FakeButton();

    setRescheduleButtonLoading(button, true);

    assert.strictEqual(button.disabled, true);
    assert.strictEqual(button.dataset.loading, "true");
    assert.strictEqual(button.textContent, RESCHEDULE_BUTTON_LOADING_LABEL);
    assert.strictEqual(button.getAttribute("aria-busy"), "true");
    assert.strictEqual(button.classList.contains("opacity-60"), true);
    assert.strictEqual(button.classList.contains("cursor-not-allowed"), true);

    setRescheduleButtonLoading(button, false);

    assert.strictEqual(button.disabled, false);
    assert.strictEqual(button.dataset.loading, "false");
    assert.strictEqual(button.textContent, RESCHEDULE_BUTTON_LABEL);
    assert.strictEqual(button.attributes.has("aria-busy"), false);
    assert.strictEqual(button.classList.contains("opacity-60"), false);
    assert.strictEqual(button.classList.contains("cursor-not-allowed"), false);
  });

  it("updates all reschedule buttons together", () => {
    const firstButton = new FakeButton("Reschedule");
    const secondButton = new FakeButton("Reschedule now");

    setRescheduleButtonsLoading([firstButton, secondButton], true);
    assert.strictEqual(firstButton.textContent, RESCHEDULE_BUTTON_LOADING_LABEL);
    assert.strictEqual(secondButton.textContent, RESCHEDULE_BUTTON_LOADING_LABEL);

    setRescheduleButtonsLoading([firstButton, secondButton], false);
    assert.strictEqual(firstButton.textContent, "Reschedule");
    assert.strictEqual(secondButton.textContent, "Reschedule now");
  });

  it("shows a calendar-local loading veil while scheduled blocks are refreshing", () => {
    const loadingLayer = new FakeButton();
    const loadingMessage = new FakeButton("");
    loadingLayer.querySelector = () => loadingMessage;

    setCalendarRescheduleLoading(loadingLayer, true);

    assert.strictEqual(loadingLayer.dataset.loading, "true");
    assert.strictEqual(loadingMessage.textContent, "Updating schedule…");
    assert.strictEqual(loadingLayer.getAttribute("aria-hidden"), "false");
    assert.strictEqual(loadingLayer.getAttribute("aria-busy"), "true");
    assert.strictEqual(loadingLayer.classList.contains("hidden"), false);

    setCalendarRescheduleLoading(loadingLayer, false);

    assert.strictEqual(loadingLayer.dataset.loading, "false");
    assert.strictEqual(loadingLayer.getAttribute("aria-hidden"), "true");
    assert.strictEqual(loadingLayer.getAttribute("aria-busy"), "false");
    assert.strictEqual(loadingLayer.classList.contains("hidden"), true);
  });

  it("dims the calendar while the sticky reschedule status is visible", () => {
    const veil = new FakeButton();

    setCalendarRescheduleVeilLoading(veil, true);

    assert.strictEqual(veil.dataset.loading, "true");
    assert.strictEqual(veil.getAttribute("aria-hidden"), "true");
    assert.strictEqual(veil.classList.contains("hidden"), false);

    setCalendarRescheduleVeilLoading(veil, false);

    assert.strictEqual(veil.dataset.loading, "false");
    assert.strictEqual(veil.getAttribute("aria-hidden"), "true");
    assert.strictEqual(veil.classList.contains("hidden"), true);
  });
});
