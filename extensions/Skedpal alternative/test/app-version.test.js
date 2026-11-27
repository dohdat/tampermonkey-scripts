import assert from "assert";
import { describe, it } from "mocha";
import {
  formatAppVersionLabel,
  getRuntimeAppVersion,
  initSidebarVersion
} from "../src/ui/app-version.js";

describe("app version", () => {
  it("formats manifest versions for the sidebar", () => {
    assert.strictEqual(formatAppVersionLabel("0.1.11"), "v0.1.11");
    assert.strictEqual(formatAppVersionLabel(""), "");
    assert.strictEqual(formatAppVersionLabel(null), "");
  });

  it("reads the current extension version from the runtime manifest", () => {
    const runtime = {
      getManifest: () => ({ version: "0.1.11" })
    };

    assert.strictEqual(getRuntimeAppVersion(runtime), "0.1.11");
  });

  it("renders the version label into the sidebar node", () => {
    const node = { textContent: "" };
    const runtime = {
      getManifest: () => ({ version: "0.1.11" })
    };

    assert.strictEqual(initSidebarVersion({ node, runtime }), "v0.1.11");
    assert.strictEqual(node.textContent, "v0.1.11");
  });
});
