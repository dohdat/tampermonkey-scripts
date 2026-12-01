const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");

const ZED_SUBMIT_SCRIPT = path.join(__dirname, "submit-zed-review.ps1");

function readZedSettings(settingsPath = process.env.APPDATA && path.join(process.env.APPDATA, "Zed", "settings.json")) {
  if (!settingsPath) return {};
  return parseZedSettings(fs.readFileSync(settingsPath, "utf8"));
}

function parseZedSettings(source) {
  // Zed uses JSON with comments and trailing commas. Preserve comment-like text inside strings.
  const withoutComments = source.replace(/^\uFEFF/u, "").replace(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/gu,
    (token) => token.startsWith('"') ? token : "");
  const json = withoutComments.replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/gu,
    (token) => token === "," ? "" : token);
  return JSON.parse(json);
}

function getZedSubmitShortcut(settingsPath) {
  try {
    return readZedSettings(settingsPath).agent?.use_modifier_to_send === true ? "CtrlEnter" : "Enter";
  } catch (error) {
    // Zed can retain an older valid configuration while the settings file is being edited.
    return error.code === "ENOENT" ? "Enter" : "CtrlEnter";
  }
}

function prepareLocalWorkspace(cwd, repositoryUrl, execFile, options) {
  if (!fs.existsSync(cwd)) {
    if (!repositoryUrl) {
      throw new Error("The repository is not present and no repository URL was supplied.");
    }
    fs.mkdirSync(path.dirname(cwd), { recursive: true });
    execFile("git.exe", ["clone", "--", repositoryUrl, cwd], options);
  }
  if (repositoryUrl && !fs.existsSync(path.join(cwd, ".git"))) {
    throw new Error("The repository directory exists but is not a Git checkout.");
  }
}

function launchZedReview({ zed, cwd, prompt, repositoryUrl, submitReview, remoteWorkspace }, execFile) {
  const processOptions = { encoding: "utf8", windowsHide: true };
  const reviewPrompt = prompt || execFile("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); [Console]::Write((Get-Clipboard -Raw))",
  ], processOptions);

  const agentUrl = new URL("zed://agent");
  const args = ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", ZED_SUBMIT_SCRIPT];
  let draft = reviewPrompt;
  if (submitReview) {
    // Match Zed's normalization of external drafts before hashing the focused editor text.
    const finalPrompt = reviewPrompt.replace(/\r\n?/gu, "\n").replace(/\n{3,}/gu, "\n\n").trimEnd();
    // Variation selectors are invisible and form one contiguous run on their own line.
    const draftMarker = Array.from(randomUUID().replaceAll("-", ""), (digit) => (
      String.fromCharCode(0xfe00 + Number.parseInt(digit, 16))
    )).join("");
    draft = finalPrompt + "\n" + draftMarker;
    const hash = (text) => createHash("sha256").update(text).digest("hex");
    args.push("-DraftHash", hash(draft), "-PromptHash", hash(finalPrompt), "-SubmitShortcut", getZedSubmitShortcut());
  }
  if (draft) agentUrl.searchParams.set("prompt", draft);

  if (remoteWorkspace) {
    // Zed acknowledges an SSH URL before the project has opened. The helper waits for that window.
    args.push("-NodeExecutable", process.execPath, "-ZedExecutable", zed, "-SshWorkspace", remoteWorkspace.url,
      "-PrepareCommand", Buffer.from(remoteWorkspace.prepareCommand, "utf8").toString("base64"), "-AgentUrl", agentUrl.href);
  } else {
    prepareLocalWorkspace(cwd, repositoryUrl, execFile, processOptions);
    execFile(zed, [cwd], processOptions);
    execFile(zed, [agentUrl.href], processOptions);
  }

  if (remoteWorkspace || submitReview) {
    execFile("powershell.exe", args, { ...processOptions, timeout: remoteWorkspace ? 230_000 : 30_000 });
  }
}

module.exports = { getZedSubmitShortcut, launchZedReview, parseZedSettings };
