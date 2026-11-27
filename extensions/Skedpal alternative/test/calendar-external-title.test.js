import assert from "assert";
import { describe, it } from "mocha";

import {
  findVideoMeetingUrl,
  isVideoMeetingUrl,
  parseExternalEventTitle
} from "../src/ui/calendar-external-title.js";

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

  it("detects known video meeting providers", () => {
    assert.strictEqual(isVideoMeetingUrl("https://cisco.webex.com/cisco/j.php?MTID=abc123"), true);
    assert.strictEqual(isVideoMeetingUrl("https://meet.google.com/abc-defg-hij"), true);
    assert.strictEqual(isVideoMeetingUrl("https://calendar.google.com/calendar/event?eid=abc123"), false);
    assert.strictEqual(isVideoMeetingUrl(""), false);
  });

  it("finds video meeting urls embedded in descriptions", () => {
    assert.strictEqual(
      findVideoMeetingUrl("Notes", "Join: https://zoom.us/j/123456"),
      "https://zoom.us/j/123456"
    );
    assert.strictEqual(findVideoMeetingUrl("https://calendar.google.com/event?eid=abc"), "");
  });
});
