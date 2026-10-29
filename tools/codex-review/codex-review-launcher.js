const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const CODEX_SANDBOX_MODE = "danger-full-access";
const CODEX_APPROVAL_POLICY = "never";
const CODEX_SERVICE_TIER = "fast";
const CODEX_REASONING_EFFORT = "high";
const CODEX_MCP_OVERRIDES = [
  'mcp_servers.chrome-devtools.enabled=false',
];
const DEFAULT_WINDOW_TITLE = "codex-review";
const LAST_PROMPT_FILE_PATH = path.join(__dirname, "codex-review-last-prompt.txt");
const SESSION_MODE_FLAG = "--run-session";
const REMOTE_SESSION_MODE_FLAG = "--run-remote-session";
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

function sanitizeWindowTitle(value) {
  const normalized = String(value || "")
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return normalized ? normalized.slice(0, 120) : DEFAULT_WINDOW_TITLE;
}

function parseProtocolUrl(protocolUrl) {
  if (!protocolUrl || !String(protocolUrl).trim()) {
    throw new Error("Missing protocol URL.");
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(String(protocolUrl).trim());
  } catch (error) {
    throw new Error("Invalid protocol URL.");
  }

  if (parsedUrl.protocol !== "codex-review:") {
    throw new Error("Unexpected protocol.");
  }

  const cwd = parsedUrl.searchParams.get("cwd");
  if (!cwd || !cwd.trim()) {
    throw new Error("Missing cwd.");
  }

  return {
    cwd: path.resolve(cwd),
    prompt: parsedUrl.searchParams.get("prompt") || "",
    remote: parsedUrl.searchParams.get("remote") === "1",
    repositoryUrl: parsedUrl.searchParams.get("repository") || "",
    title: sanitizeWindowTitle(parsedUrl.searchParams.get("title")),
  };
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

function findCodexCommand(searchPath) {
  const pathValue = searchPath || process.env.PATH || "";
  const searchDirs = pathValue.split(path.delimiter).filter(Boolean);

  for (const dirPath of searchDirs) {
    const candidate = path.join(dirPath, "codex.cmd");
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return "codex.cmd";
}

function findCodexInvocation(searchPath) {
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

    if (fs.existsSync(nodeExePath) && fs.existsSync(codexScriptPath)) {
      return {
        commandPath: nodeExePath,
        scriptPath: codexScriptPath,
      };
    }
  }

  return {
    commandPath: codexCommandPath,
    scriptPath: null,
  };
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

  const ensureRepositoryCommand = repositoryUrl
    ? "if [ ! -e '" + escapeBashSingleQuoted(remoteRepositoryPath) + "' ]; then " +
      "mkdir -p '" + escapeBashSingleQuoted(path.posix.dirname(remoteRepositoryPath)) + "' && " +
      "git clone '" + escapeBashSingleQuoted(repositoryUrl) + "' '" + escapeBashSingleQuoted(remoteRepositoryPath) + "' || exit $?; " +
      "elif ! git -C '" + escapeBashSingleQuoted(remoteRepositoryPath) + "' rev-parse --is-inside-work-tree >/dev/null 2>&1; then " +
      "echo 'The repository directory exists but is not a Git checkout.' >&2; exit 1; fi; "
    : "";

  return ensureRepositoryCommand + "cd '" + escapeBashSingleQuoted(remoteRepositoryPath) + "' && { " +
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
  const sessionCommand = options.remote
    ? buildRemoteSessionCommand(promptFilePath, windowTitle, promptText, options.repositoryUrl)
    : buildSessionCommand(cwd, promptFilePath, windowTitle, promptText, options.repositoryUrl);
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

function runCodexSession(cwd, promptFilePath, spawnFn = spawn) {
  const prompt = fs.existsSync(promptFilePath)
    ? fs.readFileSync(promptFilePath, "utf8").trim()
    : "";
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

function runRemoteCodexSession(promptFilePath, repositoryUrl, spawnFn = spawn) {
  if (typeof repositoryUrl === "function") {
    spawnFn = repositoryUrl;
    repositoryUrl = "";
  }

  const prompt = promptFilePath && fs.existsSync(promptFilePath)
    ? fs.readFileSync(promptFilePath, "utf8").trim()
    : "";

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

function launchFromProtocol(protocolUrl, spawnFn = spawn) {
  const { cwd, prompt, remote, repositoryUrl, title } = parseProtocolUrl(protocolUrl);
  return launchCodexSession(cwd, title, prompt, spawnFn, { remote, repositoryUrl });
}

if (require.main === module) {
  try {
    if (process.argv[2] === SESSION_MODE_FLAG) {
      runCodexSession(process.argv[3], process.argv[4]);
    } else if (process.argv[2] === REMOTE_SESSION_MODE_FLAG) {
      runRemoteCodexSession(process.argv[3], process.argv[4]);
    } else {
      launchFromProtocol(process.argv[2]);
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
  runCodexSession,
  runRemoteCodexSession,
  sanitizeWindowTitle,
};
