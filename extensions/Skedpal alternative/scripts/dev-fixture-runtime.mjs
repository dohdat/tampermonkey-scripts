import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile, realpath, writeFile, access, rename, rm } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { FIXTURE_APP_PAGE, FIXTURE_COMMAND_PAGE, FIXTURE_RELAY_PAGE } from "../dev/fixtures/tab-request.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const profileName = process.env.CHROME_PROFILE_NAME || "Default";
const localAppData = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
const profileRoot = process.env.CHROME_USER_DATA_DIR || join(localAppData, "Google", "Chrome", "User Data");
const extensionIdPattern = /^[a-p]{32}$/u;
export const fixtureProfile = [profileRoot, profileName];

export async function getFixtureRuntime() {
  const directory = await realpath(resolve(process.env.SKEDPAL_RUNTIME_DIR || join(root, "out")));
  const relativeLocation = relative(await realpath(root), directory);
  if (!relativeLocation || isAbsolute(relativeLocation) || relativeLocation === ".." || relativeLocation.startsWith(`..${sep}`)) {
    throw new Error("The unpacked runtime must be a subdirectory of the SkedPal project.");
  }
  const manifest = JSON.parse(await readFile(join(directory, "manifest.json"), "utf8"));
  if (manifest.name !== "Personal SkedPal Scheduler") {
    throw new Error("The runtime does not contain a SkedPal extension.");
  }
  return directory;
}

function normalizeWindowsPath(path) {
  return process.platform === "win32" ? path.toLowerCase() : path;
}

async function findRegisteredExtension(runtime, file) {
  const preferences = await readFile(join(profileRoot, profileName, file), "utf8").catch(() => "{}");
  const entries = Object.entries(JSON.parse(preferences).extensions?.settings || {});
  for (const [id, entry] of entries) {
    if (!entry.path || !extensionIdPattern.test(id)) {continue;}
    const loadedPath = await realpath(entry.path).catch(() => "");
    if (normalizeWindowsPath(loadedPath) === normalizeWindowsPath(runtime)) {return id;}
  }
  return "";
}

export async function getFixtureExtensionId(runtime) {
  const id = process.env.SKEDPAL_EXTENSION_ID ||
    await findRegisteredExtension(runtime, "Secure Preferences") ||
    await findRegisteredExtension(runtime, "Preferences");
  if (!extensionIdPattern.test(id || "")) {
    throw new Error("Load the SkedPal runtime as an unpacked extension, or set SKEDPAL_EXTENSION_ID.");
  }
  return id;
}

async function resolveChromePath() {
  const systemDirs = [localAppData, process.env.ProgramFiles, process.env["ProgramFiles(x86)"]];
  const candidates = process.env.CHROME_PATH
    ? [process.env.CHROME_PATH]
    : systemDirs.filter(Boolean).map((directory) => join(directory, "Google", "Chrome", "Application", "chrome.exe"));
  for (const path of candidates) {
    if (await access(path).then(() => true, () => false)) {return path;}
  }
  throw new Error("Chrome was not found. Set CHROME_PATH to the browser executable.");
}

export async function openFixtureUrl(url) {
  const chromePath = await resolveChromePath();
  const child = spawn(chromePath, [
    `--user-data-dir=${profileRoot}`,
    `--profile-directory=${profileName}`,
    url.href
  ], { detached: true, stdio: "ignore", windowsHide: true });
  await once(child, "spawn");
  child.unref();
}

function fixtureAppMarkup(markup) {
  const pageScript = "../src/ui/page.js";
  if (!markup.includes(pageScript)) {throw new Error("Could not locate the SkedPal entry point.");}
  return markup
    .replace("<head>", `<head>
      <meta http-equiv="Content-Security-Policy" content="connect-src 'self'; form-action 'self'" />`)
    .replace(/<title>[^<]*<\/title>/u, "<title>SkedPal Fixture Run</title>")
    .replace('<script src="../src/ui/theme-bootstrap.js"></script>', "")
    .replace(pageScript, `./${FIXTURE_APP_PAGE}.js`)
    .replace("</body>", `<p data-test-skedpal="fixture-run-banner" role="status"
      style="position:fixed;bottom:var(--space-1);left:var(--space-1);z-index:var(--z-modal);background:var(--color-slate-900);color:var(--color-amber-400);padding:.25rem .5rem;pointer-events:none">
      Mock data
    </p></body>`);
}

const commandMarkup = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="connect-src http://127.0.0.1:*" />
  <title>SkedPal Fixture Command</title>
</head>
<body>
  <p role="status" data-test-skedpal="fixture-command-status">Running fixture command…</p>
  <script type="module" src="./${FIXTURE_COMMAND_PAGE}.js"></script>
</body>
</html>
`;

const relayMarkup = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SkedPal Fixture Bridge</title>
  <meta http-equiv="Content-Security-Policy" content="connect-src http://127.0.0.1:*" />
  <link rel="stylesheet" href="../styles/tailwind.css" />
</head>
<body class="p-4">
  <p role="status" data-test-skedpal="fixture-relay-status">Connecting to the fixture bridge…</p>
  <script type="module" src="./${FIXTURE_RELAY_PAGE}.js"></script>
</body>
</html>
`;

async function publishAsset(path, content) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, content, { flag: "wx" });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function buildFixturePages(runtime) {
  const output = join(runtime, "pages");
  const markup = await readFile(join(root, "pages", "index.html"), "utf8");
  const options = {
    absWorkingDir: root,
    outdir: output,
    write: false,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    legalComments: "none"
  };
  const bundles = await Promise.all([
    build({
      ...options,
      entryPoints: { [FIXTURE_APP_PAGE]: "./dev/fixtures/app.js" },
      define: { __SKEDPAL_DEV_FIXTURES__: "true", "globalThis.chrome": "fixtureChrome", chrome: "fixtureChrome" },
      inject: [join(root, "dev", "fixtures", "browser.js")]
    }),
    build({
      ...options,
      entryPoints: {
        [FIXTURE_COMMAND_PAGE]: "./dev/fixtures/command-page.js",
        [FIXTURE_RELAY_PAGE]: "./dev/fixtures/tab-relay.js"
      },
      define: { __SKEDPAL_DEV_FIXTURES__: "true" }
    })
  ]);
  const outputFiles = bundles.flatMap((bundle) => bundle.outputFiles);
  await Promise.all([
    ...outputFiles.map((file) => publishAsset(file.path, file.contents)),
    publishAsset(join(output, `${FIXTURE_APP_PAGE}.html`), fixtureAppMarkup(markup)),
    publishAsset(join(output, `${FIXTURE_COMMAND_PAGE}.html`), commandMarkup),
    publishAsset(join(output, `${FIXTURE_RELAY_PAGE}.html`), relayMarkup)
  ]);
}
