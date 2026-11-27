import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const rootDir = process.cwd();
const execFileAsync = promisify(execFile);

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
    assert.equal(
      packageJson.scripts["debug:chromium"],
      "npm run sync:runtime && powershell -NoProfile -ExecutionPolicy Bypass -File scripts/open-chromium-debug.ps1"
    );
    assert.equal(packageJson.scripts["sync:runtime"], "node scripts/sync-runtime.mjs");
  });

  it("bundles the app page when syncing the runtime extension", async () => {
    const script = await fs.readFile(path.join(rootDir, "scripts", "sync-runtime.mjs"), "utf8");

    assert.match(script, /import \* as esbuild from "esbuild"/);
    assert.match(script, /entryPoints: \[pageEntryPath\]/);
    assert.match(script, /outfile: runtimePageBundlePath/);
    assert.match(script, /bundle: true/);
    assert.match(script, /minify: true/);
    assert.match(script, /markup\.replace\(sourcePageScript, bundledPageScript\)/);
    assert.match(script, /const bundledPageScript = "\.\.\/src\/ui\/page\.bundle\.js"/);
    assert.match(script, /SKEDPAL_RUNTIME_OAUTH_CLIENT_ID/);
    assert.match(script, /SKEDPAL_RUNTIME_MANIFEST_KEY/);
    assert.match(script, /manifest\.key = runtimeManifestKey/);
    assert.match(script, /Applied runtime manifest override/);
  });

  it("can stamp a release-only OAuth client into the synced runtime manifest", async function () {
    this.timeout(30000);

    const releaseClientId = "release-client.apps.googleusercontent.com";
    const runtimeDir = path.join(rootDir, `out-runtime-override-test-${process.pid}-${Date.now()}`);

    try {
      await execFileAsync(process.execPath, [path.join(rootDir, "scripts", "sync-runtime.mjs")], {
        cwd: rootDir,
        env: {
          ...process.env,
          SKEDPAL_RUNTIME_DIR: runtimeDir,
          SKEDPAL_RUNTIME_OAUTH_CLIENT_ID: releaseClientId
        }
      });

      const [runtimeManifestText, sourceManifestText] = await Promise.all([
        fs.readFile(path.join(runtimeDir, "manifest.json"), "utf8"),
        fs.readFile(path.join(rootDir, "manifest.json"), "utf8")
      ]);
      const runtimeManifest = JSON.parse(runtimeManifestText);
      const sourceManifest = JSON.parse(sourceManifestText);

      assert.equal(runtimeManifest.oauth2.client_id, releaseClientId);
      assert.notEqual(sourceManifest.oauth2.client_id, releaseClientId);
    } finally {
      await fs.rm(runtimeDir, { recursive: true, force: true });
    }
  });

  it("can stamp a release-only manifest key into the synced runtime manifest", async function () {
    this.timeout(30000);

    const manifestKey = Buffer.from("fake-public-key").toString("base64");
    const runtimeDir = path.join(rootDir, `out-runtime-key-test-${process.pid}-${Date.now()}`);

    try {
      await execFileAsync(process.execPath, [path.join(rootDir, "scripts", "sync-runtime.mjs")], {
        cwd: rootDir,
        env: {
          ...process.env,
          SKEDPAL_RUNTIME_DIR: runtimeDir,
          SKEDPAL_RUNTIME_MANIFEST_KEY: manifestKey
        }
      });

      const [runtimeManifestText, sourceManifestText] = await Promise.all([
        fs.readFile(path.join(runtimeDir, "manifest.json"), "utf8"),
        fs.readFile(path.join(rootDir, "manifest.json"), "utf8")
      ]);
      const runtimeManifest = JSON.parse(runtimeManifestText);
      const sourceManifest = JSON.parse(sourceManifestText);

      assert.equal(runtimeManifest.key, manifestKey);
      assert.equal(sourceManifest.key, undefined);
    } finally {
      await fs.rm(runtimeDir, { recursive: true, force: true });
    }
  });

  it("exposes a Web Store auth smoke test command", async () => {
    const [packageText, script] = await Promise.all([
      fs.readFile(path.join(rootDir, "package.json"), "utf8"),
      fs.readFile(path.join(rootDir, "scripts", "smoke-webstore-auth.ps1"), "utf8")
    ]);
    const packageJson = JSON.parse(packageText);

    assert.equal(
      packageJson.scripts["smoke:webstore-auth"],
      "powershell -NoProfile -ExecutionPolicy Bypass -File scripts/smoke-webstore-auth.ps1"
    );
    assert.match(script, /SKEDPAL_WEBSTORE_MANIFEST_KEY/);
    assert.match(script, /ConvertTo-ExtensionId/);
    assert.match(script, /oenjkbhicgdadcjgimdadiopgahcfkii/);
    assert.match(script, /Settings > Google Calendar > Sign in/);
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
    assert.match(script, /reloadToken/);
    assert.match(script, /ToUnixTimeMilliseconds/);
    assert.match(script, /Add-UrlQueryParameter/);
    assert.match(script, /\[switch\]\$SkipPin/);
    assert.match(script, /Start-Sleep -Milliseconds \$ReopenDelayMilliseconds/);
    assert.match(script, /Opened \$reloadUrl then \$OpenUrl/);
    assert.doesNotMatch(script, /codex-chrome-profile/);
    assert.doesNotMatch(script, /Chromium\\Application\\chrome\.exe/);
    assert.doesNotMatch(script, /--user-data-dir/);
  });

  it("uses the old unpacked path only when a Windows junction points to the moved project", async function () {
    if (process.platform !== "win32") {this.skip();}
    this.timeout(10000);

    const fixture = await fs.mkdtemp(path.join(os.tmpdir(), "skedpal-load-path-"));
    const projects = path.join(fixture, "extensions");
    const project = path.join(projects, "Skedpal alternative");
    const oldPath = path.join(fixture, "Skedpal alternative");
    const resolveLoadPath = async () => {
      const { stdout } = await execFileAsync("powershell", [
        "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
        ". $env:SKEDPAL_TEST_PATH_HELPER; Get-SkedPalLoadPath $env:SKEDPAL_TEST_PROJECT"
      ], {
        env: {
          ...process.env,
          SKEDPAL_TEST_PATH_HELPER: path.join(rootDir, "scripts", "extension-paths.ps1"),
          SKEDPAL_TEST_PROJECT: project
        }
      });
      return stdout.trim();
    };

    await fs.mkdir(project, { recursive: true });
    try {
      assert.equal(await resolveLoadPath(), project);
      await fs.symlink(project, oldPath, "junction");
      try {
        assert.equal(await resolveLoadPath(), oldPath);
      } finally {
        await fs.unlink(oldPath);
      }
    } finally {
      await fs.rmdir(project);
      await fs.rmdir(projects);
      await fs.rmdir(fixture);
    }
  });

  it("launches Chromium debug with quoted extension paths and a dedicated profile", async () => {
    const script = await fs.readFile(path.join(rootDir, "scripts", "open-chromium-debug.ps1"), "utf8");

    assert.match(script, /Chromium\\Application\\chrome\.exe/);
    assert.match(script, /codex-chrome-profile/);
    assert.match(script, /\$env:CHROME_DEBUG_PROFILE_DIR/);
    assert.match(script, /Refusing to launch Chromium debug with a daily Chrome profile/);
    assert.match(script, /--remote-debugging-address=127\.0\.0\.1/);
    assert.match(script, /--remote-debugging-port=\$Port/);
    assert.match(script, /--remote-allow-origins=\*/);
    assert.match(script, /--user-data-dir=`"\$ResolvedProfileDir`"/);
    assert.match(script, /--load-extension=`"\$ResolvedExtensionRoot`"/);
    assert.match(script, /--disable-extensions-except=`"\$ResolvedExtensionRoot`"/);
    assert.match(script, /Stop-DedicatedDebugChromium/);
    assert.match(script, /Test-CleanDebugTargets/);
    assert.match(script, /src\/background\/background\(\?:-v/);
  });
});
