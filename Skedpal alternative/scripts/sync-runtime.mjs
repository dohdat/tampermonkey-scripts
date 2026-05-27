import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const defaultRuntimeDir = path.join(projectRoot, "out");
const runtimeDir = path.resolve(process.env.SKEDPAL_RUNTIME_DIR || defaultRuntimeDir);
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

console.log(`Synced SkedPal runtime extension to ${runtimeDir}`);
