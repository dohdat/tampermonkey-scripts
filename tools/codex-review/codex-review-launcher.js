const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");
const { DEFAULT_WINDOW_TITLE, parseProtocolUrl, readProtocolArgument, sanitizeWindowTitle } = require("./review-protocol.js");
const { REVIEW_SESSION_FLAG, launchZedReview } = require("./zed-review-launcher.js");

const CODEX_SANDBOX_MODE = "danger-full-access";
const CODEX_APPROVAL_POLICY = "never";
const CODEX_SERVICE_TIER = "fast";
const CODEX_REASONING_EFFORT = "high";
const CODEX_MCP_OVERRIDES = [
  'mcp_servers.chrome-devtools.enabled=false',
];
const LAST_PROMPT_FILE_PATH = path.join(__dirname, "codex-review-last-prompt.txt");
const SESSION_MODE_FLAG = "--run-session";
const REMOTE_SESSION_MODE_FLAG = "--run-remote-session";
const CLI_REVIEW_SESSION_FLAG = "--run-cli-review";
const WINDOWS_TERMINAL_WINDOW_TARGET = "0";
const REMOTE_CODEX_HOST = "10.214.35.206";
const REMOTE_CODEX_REPO_PATH = "/home/ddo/git/olly";
const REMOTE_CODEX_MCP_OVERRIDES = [
  'mcp_servers.atlassian.enabled=false',
  'mcp_servers.gitlab.enabled=false',
];

function escapePowerShellSingleQuoted(value) {
  return String(value).replace(/'/g, "''");
}

function escapeBashSingleQuoted(value) {
  return String(value).replace(/'/g, "'\\''");
}

function encodePowerShellCommand(command) {
  return Buffer.from(String(command || ""), "utf16le").toString("base64");
}

function getRepositoryName(repositoryUrl) {
  if (!repositoryUrl) {
    return "";
  }

  try {
    const repositoryPath = decodeURIComponent(new URL(repositoryUrl).pathname)
      .replace(/\.git$/iu, "")
      .split("/")
      .filter(Boolean)
      .pop();

    return /^[a-zA-Z0-9._-]+$/u.test(repositoryPath || "")
      ? repositoryPath
      : "";
  } catch (error) {
    return "";
  }
}

function getRemoteRepositoryPath(repositoryUrl) {
  const repositoryName = getRepositoryName(repositoryUrl);

  return repositoryName
    ? path.posix.join(path.posix.dirname(REMOTE_CODEX_REPO_PATH), repositoryName)
    : REMOTE_CODEX_REPO_PATH;
}

function buildEnsureLocalRepositoryCommand(cwd, repositoryUrl) {
  const escapedCwd = escapePowerShellSingleQuoted(cwd);

  if (!repositoryUrl) {
    return [
      "if (-not (Test-Path -LiteralPath '" + escapedCwd + "')) {",
      "throw 'The repository is not present and no repository URL was supplied.';",
      "}",
    ].join(" ");
  }

  const escapedRepositoryUrl = escapePowerShellSingleQuoted(repositoryUrl);
  const escapedParentDirectory = escapePowerShellSingleQuoted(path.dirname(cwd));

  return [
    "if (-not (Test-Path -LiteralPath '" + escapedCwd + "')) {",
    "New-Item -ItemType Directory -Force -Path '" + escapedParentDirectory + "' | Out-Null;",
    "git clone '" + escapedRepositoryUrl + "' '" + escapedCwd + "';",
    "if ($LASTEXITCODE -ne 0) { throw 'Unable to clone the repository.'; }",
    "} elseif (-not (Test-Path -LiteralPath '" + escapedCwd + "\\.git')) {",
    "throw 'The repository directory exists but is not a Git checkout.';",
    "}",
  ].join(" ");
}

function findCommandOnPath(executable, searchPath) {
  const pathValue = searchPath || process.env.PATH || "";
  const searchDirs = pathValue.split(path.delimiter).filter(Boolean);

  for (const dirPath of searchDirs) {
    const candidate = path.join(dirPath, executable);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

function findCodexCommand(searchPath) {
  return findCommandOnPath("codex.cmd", searchPath) || "codex.cmd";
}

function findDesktopCodex() {
  const root = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "OpenAI", "Codex", "bin");
  if (!root || !fs.existsSync(root)) return undefined;

  const binaries = fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(root, entry.name, "codex.exe"))
    .map((commandPath) => ({ commandPath, modified: fs.statSync(commandPath, { throwIfNoEntry: false })?.mtimeMs }))
    .filter(({ modified }) => modified !== undefined);
  binaries.sort((a, b) => b.modified - a.modified);
  return binaries[0]?.commandPath;
}

function findCodexInvocation(searchPath, configuredPath = process.env.CODEX_CLI_PATH) {
  const configuredExe = configuredPath && /\.exe$/iu.test(configuredPath) && fs.existsSync(configuredPath);
  const nativeExe = configuredExe ? configuredPath : findCommandOnPath("codex.exe", searchPath);
  if (nativeExe) return { commandPath: nativeExe, scriptPath: null };

  const codexCommandPath = findCodexCommand(searchPath);
  const codexDirPath =
    codexCommandPath && codexCommandPath !== "codex.cmd"
      ? path.dirname(codexCommandPath)
      : null;

  if (codexDirPath) {
    const nodeExePath = path.join(codexDirPath, "node.exe");
    const codexScriptPath = path.join(
      codexDirPath,
      "node_modules",
      "@openai",
      "codex",
      "bin",
      "codex.js",
    );

    if (fs.existsSync(codexScriptPath)) {
      return {
        commandPath: fs.existsSync(nodeExePath) ? nodeExePath : process.execPath,
        scriptPath: codexScriptPath,
      };
    }
  }

  const desktopExe = codexCommandPath === "codex.cmd" && searchPath === undefined ? findDesktopCodex() : undefined;
  return { commandPath: desktopExe || codexCommandPath, scriptPath: null };
}

function buildCodexBaseArgs(cwd) {
  return [
    "-s",
    CODEX_SANDBOX_MODE,
    "-a",
    CODEX_APPROVAL_POLICY,
    "-c",
    'service_tier="' + CODEX_SERVICE_TIER + '"',
    "-c",
    'model_reasoning_effort="' + CODEX_REASONING_EFFORT + '"',
  ].concat(
    CODEX_MCP_OVERRIDES.reduce(function (args, override) {
      args.push("-c", override);
      return args;
    }, []),
    ["-C", cwd],
  );
}

function buildEnsureRemoteRepositoryCommand(remoteRepositoryPath, repositoryUrl) {
  if (!repositoryUrl) return "";

  const checkout = "'" + escapeBashSingleQuoted(remoteRepositoryPath) + "'";
  const root = "'" + escapeBashSingleQuoted(path.posix.dirname(remoteRepositoryPath)) + "'";
  const repo = "'" + escapeBashSingleQuoted(repositoryUrl) + "'";
  return `if [ ! -e ${checkout} ]; then ` +
    `mkdir -p ${root} && git clone ${repo} ${checkout} || exit $?; ` +
    `elif ! git -C ${checkout} rev-parse --is-inside-work-tree >/dev/null 2>&1; then ` +
    "echo 'The repository directory exists but is not a Git checkout.' >&2; exit 1; fi; ";
}

function buildRemoteCodexCommand(promptText = "", repositoryUrl = "") {
  const remoteRepositoryPath = getRemoteRepositoryPath(repositoryUrl);
  const codexParts = [
    "-c 'model_reasoning_effort=\"high\"'",
    "-c 'service_tier=\"fast\"'",
    ...REMOTE_CODEX_MCP_OVERRIDES.map(function (override) {
      return "-c '" + escapeBashSingleQuoted(override) + "'";
    }),
    "--dangerously-bypass-approvals-and-sandbox",
    "-C '" + escapeBashSingleQuoted(remoteRepositoryPath) + "'",
  ];

  if (promptText) {
    codexParts.push("-- '" + escapeBashSingleQuoted(promptText) + "'");
  }

  return buildEnsureRemoteRepositoryCommand(remoteRepositoryPath, repositoryUrl) +
    "cd '" + escapeBashSingleQuoted(remoteRepositoryPath) + "' && { " +
    "if [ -s \"$HOME/.nvm/nvm.sh\" ]; then . \"$HOME/.nvm/nvm.sh\"; nvm use --silent default >/dev/null 2>&1; fi; " +
    "CODEX_BIN=\"$(command -v codex)\" && " +
    "test -n \"$CODEX_BIN\" || { echo 'codex was not found on the remote PATH' >&2; exit 127; }; " +
    "exec \"$CODEX_BIN\" " +
    codexParts.join(" ") +
    "; }";
}

function buildSshRemoteCommand(command) {
  return "bash -lc '" + escapeBashSingleQuoted(command) + "'";
}

function buildSessionCommand(
  cwd,
  promptFilePath,
  windowTitle = DEFAULT_WINDOW_TITLE,
  promptText = "",
  repositoryUrl = "",
) {
  const escapedCwd = escapePowerShellSingleQuoted(cwd);
  const escapedLauncherPath = escapePowerShellSingleQuoted(__filename);
  const escapedNodePath = escapePowerShellSingleQuoted(process.execPath);
  const escapedLastPromptFilePath = escapePowerShellSingleQuoted(
    promptFilePath || LAST_PROMPT_FILE_PATH,
  );
  const escapedWindowTitle = escapePowerShellSingleQuoted(
    sanitizeWindowTitle(windowTitle),
  );
  const escapedPromptText = escapePowerShellSingleQuoted(promptText);
  const promptSetupCommand = promptText
    ? [
        "$prompt = '" + escapedPromptText + "';",
        "Set-Clipboard -Value $prompt;",
      ].join(" ")
    : "$prompt = Get-Clipboard -Raw;";

  return [
    "$Host.UI.RawUI.WindowTitle = '" + escapedWindowTitle + "';",
    promptSetupCommand,
    "Set-Content -LiteralPath '" + escapedLastPromptFilePath + "' -Value $prompt -Encoding UTF8;",
    buildEnsureLocalRepositoryCommand(cwd, repositoryUrl),
    "Set-Location -LiteralPath '" + escapedCwd + "';",
    "& '" +
      escapedNodePath +
      "' '" +
      escapedLauncherPath +
      "' " +
      SESSION_MODE_FLAG +
      " '" +
      escapedCwd +
      "' '" +
      escapedLastPromptFilePath +
      "'",
  ].join(" ");
}

function buildRemoteSessionCommand(
  promptFilePath,
  windowTitle = DEFAULT_WINDOW_TITLE,
  promptText = "",
  repositoryUrl = "",
) {
  const escapedLauncherPath = escapePowerShellSingleQuoted(__filename);
  const escapedNodePath = escapePowerShellSingleQuoted(process.execPath);
  const escapedLastPromptFilePath = escapePowerShellSingleQuoted(
    promptFilePath || LAST_PROMPT_FILE_PATH,
  );
  const escapedWindowTitle = escapePowerShellSingleQuoted(
    sanitizeWindowTitle(windowTitle),
  );
  const escapedPromptText = escapePowerShellSingleQuoted(promptText);
  const promptSetupCommand = promptText
    ? [
        "$prompt = '" + escapedPromptText + "';",
        "Set-Clipboard -Value $prompt;",
      ].join(" ")
    : "$prompt = Get-Clipboard -Raw;";

  return [
    "$Host.UI.RawUI.WindowTitle = '" + escapedWindowTitle + "';",
    promptSetupCommand,
    "Set-Content -LiteralPath '" + escapedLastPromptFilePath + "' -Value $prompt -Encoding UTF8;",
    "& '" +
      escapedNodePath +
      "' '" +
      escapedLauncherPath +
      "' " +
      REMOTE_SESSION_MODE_FLAG +
      " '" +
      escapedLastPromptFilePath +
      "' '" +
      escapePowerShellSingleQuoted(repositoryUrl) +
      "'",
  ].join(" ");
}

function buildCliReviewCommand(cwd, windowTitle, { remote, repositoryUrl, reviewUrl }) {
  const quote = (value) => "'" + escapePowerShellSingleQuoted(value) + "'";
  const invocation = [process.execPath, __filename, CLI_REVIEW_SESSION_FLAG, reviewUrl].map(quote).join(" ");
  return [
    "$Host.UI.RawUI.WindowTitle = " + quote(sanitizeWindowTitle(windowTitle)) + ";",
    remote ? "" : buildEnsureLocalRepositoryCommand(cwd, repositoryUrl),
    remote ? "" : "Set-Location -LiteralPath " + quote(cwd) + ";",
    "& " + invocation,
  ].filter(Boolean).join(" ");
}

function buildLauncherArgs(
  cwd,
  promptFilePath,
  windowTitle = DEFAULT_WINDOW_TITLE,
  promptText = "",
) {
  const sessionCommand = buildSessionCommand(
    cwd,
    promptFilePath,
    windowTitle,
    promptText,
  );
  return [
    "-NoExit",
    "-ExecutionPolicy",
    "Bypass",
    "-EncodedCommand",
    encodePowerShellCommand(sessionCommand),
  ];
}

function buildWindowsTerminalArgs(
  cwd,
  promptFilePath,
  windowTitle = DEFAULT_WINDOW_TITLE,
  promptText = "",
  options = {},
) {
  const terminalStartingDirectory = fs.existsSync(cwd) ? cwd : path.dirname(cwd);
  let sessionCommand;
  if (options.reviewUrl) {
    sessionCommand = buildCliReviewCommand(cwd, windowTitle, options);
  } else if (options.remote) {
    sessionCommand = buildRemoteSessionCommand(promptFilePath, windowTitle, promptText, options.repositoryUrl);
  } else {
    sessionCommand = buildSessionCommand(cwd, promptFilePath, windowTitle, promptText, options.repositoryUrl);
  }
  const launcherArgs = [
    "-NoExit",
    "-ExecutionPolicy",
    "Bypass",
    "-EncodedCommand",
    encodePowerShellCommand(sessionCommand),
  ];

  return [
    "-w",
    WINDOWS_TERMINAL_WINDOW_TARGET,
    "new-tab",
    "--title",
    sanitizeWindowTitle(windowTitle),
    "--suppressApplicationTitle",
    "--startingDirectory",
    terminalStartingDirectory,
    "powershell.exe",
    ...launcherArgs,
  ];
}

function launchCodexSession(
  cwd,
  windowTitle = DEFAULT_WINDOW_TITLE,
  promptText = "",
  spawnFn = spawn,
  options = {},
) {
  const launcherCwd = fs.existsSync(cwd) ? cwd : path.dirname(cwd);
  const args = buildWindowsTerminalArgs(
    cwd,
    LAST_PROMPT_FILE_PATH,
    windowTitle,
    promptText,
    options,
  );
  const child = spawnFn("wt.exe", args, {
    cwd: launcherCwd,
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });

  if (child && typeof child.unref === "function") {
    child.unref();
  }

  return {
    command: "wt.exe",
    args,
    codexCommandPath: null,
    codexScriptPath: null,
  };
}

function startCodexSession(cwd, prompt, spawnFn) {
  const codexInvocation = findCodexInvocation();
  const codexArgs = codexInvocation.scriptPath
    ? [codexInvocation.scriptPath].concat(buildCodexBaseArgs(cwd))
    : buildCodexBaseArgs(cwd);

  if (prompt) {
    codexArgs.push("--", prompt);
  }

  return spawnFn(codexInvocation.commandPath, codexArgs, {
    cwd,
    stdio: "inherit",
    windowsHide: false,
  });
}

function runCodexSession(cwd, promptFilePath, spawnFn = spawn) {
  const prompt = fs.existsSync(promptFilePath)
    ? fs.readFileSync(promptFilePath, "utf8").trim()
    : "";
  return startCodexSession(cwd, prompt, spawnFn);
}

function runZedReviewSession(cwd, promptFilePath, spawnFn = spawn) {
  let prompt;
  try {
    prompt = fs.readFileSync(promptFilePath, "utf8");
    fs.unlinkSync(promptFilePath);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  return startCodexSession(cwd, prompt, spawnFn);
}

function runRemoteCodexSession(promptFilePath, repositoryUrl, spawnFn = spawn) {
  if (typeof repositoryUrl === "function") {
    spawnFn = repositoryUrl;
    repositoryUrl = "";
  }

  const prompt = promptFilePath && fs.existsSync(promptFilePath)
    ? fs.readFileSync(promptFilePath, "utf8").trim()
    : "";
  return startRemoteCodexSession(prompt, repositoryUrl, spawnFn);
}

function startRemoteCodexSession(prompt, repositoryUrl, spawnFn) {
  return spawnFn(
    "ssh",
    [
      "-tt",
      REMOTE_CODEX_HOST,
      buildSshRemoteCommand(buildRemoteCodexCommand(prompt, repositoryUrl)),
    ],
    {
      stdio: "inherit",
      windowsHide: false,
    },
  );
}

function runCliReviewSession(reviewUrl, spawnFn = spawn) {
  const { cwd, launcher, remote, repositoryUrl, review } = parseProtocolUrl(reviewUrl);
  if (launcher !== "cli" || !review) throw new Error("CLI review launch requires GitLab review details.");
  return remote
    ? startRemoteCodexSession(review.prompt, repositoryUrl, spawnFn)
    : startCodexSession(cwd, review.prompt, spawnFn);
}

function findZedCommand() {
  const installDir = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs", "Zed", "bin");
  return findCommandOnPath("zed.exe") || (installDir && findCommandOnPath("zed.exe", installDir)) || "zed.exe";
}


function getRemoteZedWorkspace(repositoryUrl, prompt) {
  const checkout = getRemoteRepositoryPath(repositoryUrl);
  const command = buildEnsureRemoteRepositoryCommand(checkout, repositoryUrl) +
    "cd '" + escapeBashSingleQuoted(checkout) + "' && printf '%s\\n' \"${USER:-}\" && pwd -P";
  const url = new URL(`ssh://${REMOTE_CODEX_HOST}/`);
  url.pathname = checkout;
  return { url: url.href, prepareCommand: buildSshRemoteCommand(command), command: buildRemoteCodexCommand(prompt, repositoryUrl) };
}

function launchFromProtocol(protocolUrl, spawnFn = spawn, execFile = execFileSync) {
  const { cwd, launcher, prompt, remote, repositoryUrl, review, title } = parseProtocolUrl(protocolUrl);
  if (launcher === "zed") {
    if (!review) throw new Error("Zed review launch requires GitLab review details.");
    return launchZedReview({
      zed: findZedCommand(),
      cwd,
      prompt: review.prompt,
      repositoryUrl,
      remoteWorkspace: remote ? getRemoteZedWorkspace(repositoryUrl, review.prompt) : null,
    }, execFile);
  }
  return launchCodexSession(cwd, title, prompt, spawnFn, { remote, repositoryUrl, reviewUrl: review?.url });
}

if (require.main === module) {
  try {
    if (process.argv[2] === REVIEW_SESSION_FLAG) {
      const expected = fs.realpathSync(process.argv[3]).toLowerCase();
      if (fs.realpathSync(process.cwd()).toLowerCase() !== expected) {
        throw new Error("Zed opened the review terminal in a different local project.");
      }
      const child = runZedReviewSession(process.argv[3], process.argv[4]);
      child?.on("error", (error) => {
        console.error("[codex-review-launcher] " + error.message);
        process.exitCode = 1;
      });
      child?.on("exit", (code) => { process.exitCode = code ?? 1; });
    } else if (process.argv[2] === CLI_REVIEW_SESSION_FLAG) {
      runCliReviewSession(process.argv[3]);
    } else if (process.argv[2] === SESSION_MODE_FLAG) {
      runCodexSession(process.argv[3], process.argv[4]);
    } else if (process.argv[2] === REMOTE_SESSION_MODE_FLAG) {
      runRemoteCodexSession(process.argv[3], process.argv[4]);
    } else {
      launchFromProtocol(readProtocolArgument(process.argv[2]));
    }
  } catch (error) {
    console.error("[codex-review-launcher] " + error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  CODEX_APPROVAL_POLICY,
  DEFAULT_WINDOW_TITLE,
  LAST_PROMPT_FILE_PATH,
  REMOTE_CODEX_HOST,
  REMOTE_CODEX_MCP_OVERRIDES,
  REMOTE_CODEX_REPO_PATH,
  REMOTE_SESSION_MODE_FLAG,
  SESSION_MODE_FLAG,
  WINDOWS_TERMINAL_WINDOW_TARGET,
  CODEX_MCP_OVERRIDES,
  CODEX_REASONING_EFFORT,
  CODEX_SANDBOX_MODE,
  CODEX_SERVICE_TIER,
  buildCodexBaseArgs,
  buildEnsureLocalRepositoryCommand,
  buildRemoteCodexCommand,
  buildSshRemoteCommand,
  buildRemoteSessionCommand,
  buildSessionCommand,
  findCodexInvocation,
  buildLauncherArgs,
  buildWindowsTerminalArgs,
  encodePowerShellCommand,
  escapeBashSingleQuoted,
  escapePowerShellSingleQuoted,
  findCodexCommand,
  launchCodexSession,
  launchFromProtocol,
  parseProtocolUrl,
  readProtocolArgument,
  runCodexSession,
  runCliReviewSession,
  runRemoteCodexSession,
  runZedReviewSession,
  sanitizeWindowTitle,
};
