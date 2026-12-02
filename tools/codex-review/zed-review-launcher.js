const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { prepareRemoteReview, finishRemoteReview } = require("./zed-ssh-workspace.js");
const {
  ensureZedSshProject, ensureZedTerminalBinding, stageZedLocalReviewTask, stageZedStartupCommand,
} = require("./zed-ssh-project-settings.js");

const ZED_START_SCRIPT = path.join(__dirname, "start-zed-terminal.ps1");
const REVIEW_SESSION_FLAG = "--run-zed-session";
const PROCESS_OPTIONS = { encoding: "utf8", windowsHide: true };

function quotePowerShell(value) {
  return "'" + String(value).replaceAll("'", "''") + "'";
}

function prepareLocalWorkspace(cwd, repositoryUrl, execFile) {
  if (!fs.existsSync(cwd)) {
    if (!repositoryUrl) throw new Error("The repository is not present and no repository URL was supplied.");
    fs.mkdirSync(path.dirname(cwd), { recursive: true });
    execFile("git.exe", ["clone", "--", repositoryUrl, cwd], PROCESS_OPTIONS);
  }
  if (repositoryUrl && !fs.existsSync(path.join(cwd, ".git"))) {
    throw new Error("The repository directory exists but is not a Git checkout.");
  }
}

function invokeZedHelper(execFile, action, args = [], options = {}) {
  return execFile("powershell.exe", [
    "-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", ZED_START_SCRIPT,
    "-Action", action, ...args,
  ], { ...PROCESS_OPTIONS, timeout: 12_000, ...options });
}

function openInCurrentZed(zed, target, execFile, settingsPath, dbPath) {
  const { activeZedWindow, existingSshUrl, matchesZedWorkspace, selectedZedWorkspace, waitFor } = require("./zed-review-window.js");
  const processOptions = { ...PROCESS_OPTIONS, stdio: "ignore", timeout: 10_000 };
  const activeWindow = () => activeZedWindow(zed, execFile, true);
  const captureWindow = () => {
    const handle = invokeZedHelper(execFile, "CaptureWindow").trim();
    if (!/^\d+$/u.test(handle)) throw new Error("Could not identify the active Zed window.");
    return handle;
  };
  if (!target.remote) {
    const localWorkspaceSelected = () => {
      const windowId = activeWindow();
      return windowId != null && matchesZedWorkspace(selectedZedWorkspace(windowId, dbPath), target);
    };
    if (!localWorkspaceSelected()) {
      execFile(zed, ["--existing", target.identityPath || target.cwd], processOptions);
    }
    waitFor(localWorkspaceSelected, 45_000, "Zed did not select the local review project.");
    const handle = captureWindow();
    if (!localWorkspaceSelected()) throw new Error("Zed switched away from the local review project.");
    return handle;
  }
  if (!activeWindow()) {
    execFile(zed, ["zed://"], processOptions);
    waitFor(activeWindow, 20_000, "Zed did not activate a workspace window.");
  }
  const handle = captureWindow();
  const windowId = waitFor(activeWindow, 5_000, "Could not identify the selected Zed workspace.");
  const matches = () => matchesZedWorkspace(selectedZedWorkspace(windowId, dbPath), target);
  if (!matches()) {
    const existing = existingSshUrl(windowId, target.remote, dbPath);
    if (existing) {
      execFile(zed, ["--existing", existing], processOptions);
    } else {
      const picker = ensureZedSshProject(target.remote, settingsPath);
      invokeZedHelper(execFile, "OpenRemote", [
        "-WindowHandle", handle, "-ProjectQuery", picker.query, "-ProjectConfirm", picker.confirm,
      ]);
    }
  }
  waitFor(matches, 45_000, "Zed did not select the review project in the original window.");
  return handle;
}

function buildLocalReviewStartupCommand(target, promptFile) {
  const command = "Set-Location -LiteralPath " + quotePowerShell(target.identityPath) + " -ErrorAction Stop; & " + [
    process.execPath, path.join(__dirname, "codex-review-launcher.js"),
    REVIEW_SESSION_FLAG, target.cwd, promptFile,
  ].map(quotePowerShell).join(" ");
  return "powershell.exe -NoProfile -NonInteractive -EncodedCommand " + Buffer.from(command, "utf16le").toString("base64");
}

function runZedReview({ zed, cwd, prompt, repositoryUrl, remoteWorkspace }, staging, execFile = execFileSync,
  openWindow = openInCurrentZed, settingsPath) {
  const { waitFor } = require("./zed-review-window.js");
  const promptFile = path.join(staging, "prompt.txt");
  let remote;
  let restoreLaunch;
  try {
    if (remoteWorkspace) {
      remote = prepareRemoteReview(remoteWorkspace, execFile);
    } else {
      prepareLocalWorkspace(cwd, repositoryUrl, execFile);
      fs.writeFileSync(promptFile, prompt, "utf8");
    }

    const target = remote ? { remote: remote.url } : { cwd, identityPath: fs.realpathSync(cwd) };
    const handle = openWindow(zed, target, execFile, settingsPath);
    let functionKey;
    if (remote) {
      functionKey = ensureZedTerminalBinding(settingsPath);
      restoreLaunch = stageZedStartupCommand("bash " + remote.scriptPath, settingsPath);
    } else {
      const task = stageZedLocalReviewTask(buildLocalReviewStartupCommand(target, promptFile), target.identityPath, settingsPath);
      functionKey = task.functionKey;
      restoreLaunch = task.restore;
    }
    invokeZedHelper(execFile, "TriggerShortcut", ["-WindowHandle", handle, "-FunctionKey", String(functionKey)]);
    if (remote) {
      finishRemoteReview(remote, execFile, true);
      remote = undefined;
    } else {
      waitFor(() => !fs.existsSync(promptFile), 18_000, "The Zed task did not start the local review.");
    }
  } finally {
    try {
      restoreLaunch?.();
    } finally {
      fs.rmSync(promptFile, { force: true });
      if (remote) {
        try {
          finishRemoteReview(remote, execFile, false);
        } catch (error) {
          console.error("Unable to clear the staged Remote Zed review: " + error.message);
        }
      }
    }
  }
}

function launchZedReview(plan, execFile) {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), "zed-codex-review-"));
  const planFile = path.join(staging, "launch.json");
  const errorFile = path.join(staging, "launch-error.txt");
  try {
    fs.writeFileSync(planFile, JSON.stringify(plan));
    invokeZedHelper(execFile, "Run", [
      "-NodeExecutable", process.execPath, "-Coordinator", __filename, "-PlanFile", planFile,
    ], { stdio: "ignore", timeout: 500_000 });
  } catch (error) {
    if (!fs.existsSync(errorFile)) throw error;
    throw new Error(fs.readFileSync(errorFile, "utf8"), { cause: error });
  } finally {
    for (const file of [planFile, errorFile, path.join(staging, "prompt.txt")]) fs.rmSync(file, { force: true });
    fs.rmdirSync(staging);
  }
}

if (require.main === module) {
  const planFile = process.argv[2];
  const staging = path.dirname(planFile);
  try {
    runZedReview(JSON.parse(fs.readFileSync(planFile, "utf8")), staging);
  } catch (error) {
    fs.writeFileSync(path.join(staging, "launch-error.txt"), error.message);
    process.exitCode = 1;
  }
}

module.exports = { REVIEW_SESSION_FLAG, launchZedReview, openInCurrentZed, runZedReview };
