import assert from "assert";
import { describe, it } from "mocha";

import { parseExternalEventTitle } from "../src/ui/calendar-external-title.js";

describe("calendar external title", () => {
  it("strips uid fragments and embedded urls from display text", () => {
    const result = parseExternalEventTitle(
      "[Cisco] MR Reviews https://cisco.webex.com/cisco/j.php?MTID=abc123 #UID:xyz789"
    );

    assert.strictEqual(result.displayTitle, "[Cisco] MR Reviews");
    assert.strictEqual(result.embeddedUrl, "https://cisco.webex.com/cisco/j.php?MTID=abc123");
  });

  it("returns empty display text when the title only contains a url and uid", () => {
    const result = parseExternalEventTitle("https://cisco.webex.com #UID:xyz789");

    assert.strictEqual(result.displayTitle, "");
    assert.strictEqual(result.embeddedUrl, "https://cisco.webex.com");
  });
});
