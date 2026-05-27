import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();

describe("extension reload helper", () => {
  it("packages a private reload page that calls chrome.runtime.reload", async () => {
    const [html, script, manifestText] = await Promise.all([
      fs.readFile(path.join(rootDir, "pages", "reload.html"), "utf8"),
      fs.readFile(path.join(rootDir, "pages", "reload.js"), "utf8"),
      fs.readFile(path.join(rootDir, "manifest.json"), "utf8"),
    ]);
    const manifest = JSON.parse(manifestText);
    const webResources = manifest.web_accessible_resources.flatMap((entry) => entry.resources);

    assert.match(html, /data-test-skedpal="extension-reload-page"/);
    assert.match(html, /src="\.\/reload\.js"/);
    assert.match(script, /runtime\.reload\(\)/);
    assert.ok(!webResources.includes("pages/reload.html"));
  });

  it("exposes the terminal reload command through npm", async () => {
    const packageText = await fs.readFile(path.join(rootDir, "package.json"), "utf8");
    const packageJson = JSON.parse(packageText);

    assert.equal(
      packageJson.scripts["reload:extension"],
      "npm run sync:runtime && powershell -NoProfile -ExecutionPolicy Bypass -File scripts/reload-extension.ps1"
    );
    assert.equal(packageJson.scripts["sync:runtime"], "node scripts/sync-runtime.mjs");
  });

  it("targets regular Chrome without forcing the debug profile", async () => {
    const script = await fs.readFile(path.join(rootDir, "scripts", "reload-extension.ps1"), "utf8");

    assert.match(script, /Google\\Chrome\\User Data/);
    assert.match(script, /Google\\Chrome\\Application\\chrome\.exe/);
    assert.match(script, /\$defaultRuntimeRoot = Join-Path \$projectRoot "out"/);
    assert.match(script, /\$env:SKEDPAL_EXTENSION_ROOT/);
    assert.match(script, /Load that folder once as the unpacked extension/);
    assert.match(script, /--profile-directory/);
    assert.match(script, /pages\/index\.html\?view=calendar/);
    assert.match(script, /pinTab/);
    assert.match(script, /Add-UrlQueryParameter/);
    assert.match(script, /\[switch\]\$SkipPin/);
    assert.match(script, /Start-Sleep -Milliseconds \$ReopenDelayMilliseconds/);
    assert.match(script, /Opened \$reloadUrl then \$OpenUrl/);
    assert.doesNotMatch(script, /codex-chrome-profile/);
    assert.doesNotMatch(script, /Chromium\\Application\\chrome\.exe/);
    assert.doesNotMatch(script, /--user-data-dir/);
  });
});
