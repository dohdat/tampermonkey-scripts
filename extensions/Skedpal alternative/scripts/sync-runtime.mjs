import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const defaultRuntimeDir = path.join(projectRoot, "out");
const runtimeDir = path.resolve(process.env.SKEDPAL_RUNTIME_DIR || defaultRuntimeDir);
const pageEntryPath = path.join(projectRoot, "src", "ui", "page.js");
const runtimePageBundlePath = path.join(runtimeDir, "src", "ui", "page.bundle.js");
const runtimeIndexPath = path.join(runtimeDir, "pages", "index.html");
const sourcePageScript = "../src/ui/page.js";
const bundledPageScript = "../src/ui/page.bundle.js";
const runtimeOauthClientId = (process.env.SKEDPAL_RUNTIME_OAUTH_CLIENT_ID || "").trim();
const runtimeManifestKey = (process.env.SKEDPAL_RUNTIME_MANIFEST_KEY || "").trim();
const runtimeItems = [
  "manifest.json",
  "pages",
  "src",
  "styles",
  "vendor",
  "icons"
];

function assertInsideProject(targetPath) {
  const relativePath = path.relative(projectRoot, targetPath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    throw new Error(`Refusing to write outside project: ${targetPath}`);
  }
}

function copyRuntimeItem(itemName) {
  const sourcePath = path.join(projectRoot, itemName);
  const destinationPath = path.join(runtimeDir, itemName);

  fs.cpSync(sourcePath, destinationPath, {
    recursive: true,
    force: true
  });
}

function applyRuntimeManifestOverrides() {
  if (!runtimeOauthClientId && !runtimeManifestKey) {return;}
  const runtimeManifestPath = path.join(runtimeDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(runtimeManifestPath, "utf8"));
  if (runtimeOauthClientId) {
    manifest.oauth2 = {
      ...(manifest.oauth2 || {}),
      client_id: runtimeOauthClientId
    };
  }
  if (runtimeManifestKey) {
    manifest.key = runtimeManifestKey;
  }
  fs.writeFileSync(runtimeManifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log("Applied runtime manifest override.");
}

async function bundlePageEntry() {
  await esbuild.build({
    entryPoints: [pageEntryPath],
    outfile: runtimePageBundlePath,
    bundle: true,
    format: "esm",
    platform: "browser",
    define: { __SKEDPAL_DEV_FIXTURES__: "false" },
    target: "es2022",
    minify: true,
    legalComments: "none"
  });
}

function pointRuntimeIndexAtBundle() {
  const markup = fs.readFileSync(runtimeIndexPath, "utf8");
  if (!markup.includes(sourcePageScript)) {
    throw new Error(`Expected ${runtimeIndexPath} to reference ${sourcePageScript}`);
  }
  fs.writeFileSync(
    runtimeIndexPath,
    markup.replace(sourcePageScript, bundledPageScript)
  );
}

assertInsideProject(runtimeDir);
fs.rmSync(runtimeDir, {
  recursive: true,
  force: true
});
fs.mkdirSync(runtimeDir, {
  recursive: true
});

for (const itemName of runtimeItems) {
  copyRuntimeItem(itemName);
}

applyRuntimeManifestOverrides();
await bundlePageEntry();
pointRuntimeIndexAtBundle();

console.log(`Synced SkedPal runtime extension to ${runtimeDir}`);
