import assert from "assert";
import { describe, it } from "mocha";
import {
  applyCalendarConnectButtonState,
  getCalendarConnectButtonCopy
} from "../src/ui/settings-google-calendar-auth.js";

class FakeButton {
  constructor() {
    this.textContent = "";
    this.title = "";
    this.attributes = {};
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
}

describe("Google Calendar auth button", () => {
  it("uses sign-in copy when disconnected", () => {
    assert.deepStrictEqual(getCalendarConnectButtonCopy(false), {
      label: "Sign in",
      title: "Sign in with Google Calendar",
      ariaLabel: "Sign in with Google Calendar"
    });
  });

  it("uses reconnect copy when already connected", () => {
    const button = new FakeButton();

    applyCalendarConnectButtonState(button, true);

    assert.strictEqual(button.textContent, "Reconnect");
    assert.strictEqual(button.attributes["data-calendar-connected"], "true");
    assert.strictEqual(button.title, "Reconnect Google Calendar");
    assert.strictEqual(button.attributes["aria-label"], "Reconnect Google Calendar");
  });
});
