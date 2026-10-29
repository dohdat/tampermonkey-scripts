const test = require("node:test");
const assert = require("node:assert/strict");

const {
  CODEX_APPROVAL_POLICY,
  DEFAULT_WINDOW_TITLE,
  CODEX_MCP_OVERRIDES,
  CODEX_REASONING_EFFORT,
  CODEX_SANDBOX_MODE,
  CODEX_SERVICE_TIER,
  LAST_PROMPT_FILE_PATH,
  REMOTE_CODEX_HOST,
  REMOTE_CODEX_MCP_OVERRIDES,
  REMOTE_CODEX_REPO_PATH,
  REMOTE_SESSION_MODE_FLAG,
  SESSION_MODE_FLAG,
  WINDOWS_TERMINAL_WINDOW_TARGET,
  buildCodexBaseArgs,
  buildRemoteCodexCommand,
  buildSshRemoteCommand,
  buildRemoteSessionCommand,
  buildSessionCommand,
  buildLauncherArgs,
  buildWindowsTerminalArgs,
  encodePowerShellCommand,
  findCodexCommand,
  findCodexInvocation,
  launchFromProtocol,
  parseProtocolUrl,
  runRemoteCodexSession,
  runCodexSession,
  sanitizeWindowTitle,
} = require("./codex-review-launcher.js");

test("parseProtocolUrl reads the cwd from the custom protocol URL", () => {
  const parsed = parseProtocolUrl(
    "codex-review://open?cwd=C%3A%5CUsers%5Cdatd%5CRepos%5Capp-itsi",
  );

  assert.equal(parsed.cwd, "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(parsed.title, DEFAULT_WINDOW_TITLE);
  assert.equal(parsed.remote, false);
});

test("parseProtocolUrl reads the window title from the protocol URL", () => {
  const parsed = parseProtocolUrl(
    "codex-review://open?cwd=C%3A%5CUsers%5Cdatd%5CRepos%5Capp-itsi&title=feature%2FITSI-44173%20review",
  );

  assert.equal(parsed.cwd, "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(parsed.prompt, "");
  assert.equal(parsed.title, "feature/ITSI-44173 review");
});

test("parseProtocolUrl reads the prompt from the protocol URL", () => {
  const parsed = parseProtocolUrl(
    "codex-review://open?cwd=C%3A%5CUsers%5Cdatd%5CRepos%5Capp-itsi&prompt=Review%20this%20branch",
  );

  assert.equal(parsed.cwd, "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(parsed.prompt, "Review this branch");
  assert.equal(parsed.title, DEFAULT_WINDOW_TITLE);
});

test("parseProtocolUrl reads the remote launcher flag", () => {
  const parsed = parseProtocolUrl(
    "codex-review://open?cwd=C%3A%5CUsers%5Cdatd%5CRepos%5Capp-itsi&remote=1",
  );

  assert.equal(parsed.remote, true);
});

test("parseProtocolUrl rejects missing cwd", () => {
  assert.throws(
    () => parseProtocolUrl("codex-review://open"),
    /Missing cwd/u,
  );
});

test("buildCodexBaseArgs includes expected codex options", () => {
  const args = buildCodexBaseArgs("C:\\Users\\datd\\Repos\\app-itsi");

  assert.deepEqual(args.slice(0, 4), [
    "-s",
    CODEX_SANDBOX_MODE,
    "-a",
    CODEX_APPROVAL_POLICY,
  ]);
  assert.match(args.join(" "), new RegExp('service_tier="' + CODEX_SERVICE_TIER + '"', "u"));
  assert.match(args.join(" "), new RegExp('model_reasoning_effort="' + CODEX_REASONING_EFFORT + '"', "u"));
  assert.match(
    args.join(" "),
    new RegExp(CODEX_MCP_OVERRIDES[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"),
  );
  assert.equal(args[args.length - 2], "-C");
  assert.equal(args[args.length - 1], "C:\\Users\\datd\\Repos\\app-itsi");
});

test("buildSessionCommand launches the local session helper after saving the clipboard prompt", () => {
  const command = buildSessionCommand(
    "C:\\Users\\datd\\Repos\\app-itsi",
    LAST_PROMPT_FILE_PATH,
    "feature/ITSI-44173 review",
  );

  assert.match(command, /^\$Host\.UI\.RawUI\.WindowTitle = 'feature\/ITSI-44173 review';/u);
  assert.match(command, /Get-Clipboard -Raw/u);
  assert.match(
    command,
    new RegExp(
      "Set-Content -LiteralPath '" +
        LAST_PROMPT_FILE_PATH.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
        "' -Value \\$prompt -Encoding UTF8",
      "u",
    ),
  );
  assert.match(command, new RegExp(SESSION_MODE_FLAG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"));
  assert.match(command, /codex-review-launcher\.js/u);
});

test("buildSessionCommand uses the protocol prompt when one is provided", () => {
  const command = buildSessionCommand(
    "C:\\Users\\datd\\Repos\\app-itsi",
    LAST_PROMPT_FILE_PATH,
    "feature/ITSI-44173 review",
    "Review this branch carefully",
  );

  assert.match(command, /\$prompt = 'Review this branch carefully';/u);
  assert.match(command, /Set-Clipboard -Value \$prompt/u);
  assert.doesNotMatch(command, /Get-Clipboard -Raw/u);
});

test("buildSessionCommand clones a missing local checkout from the protocol repository URL", () => {
  const command = buildSessionCommand(
    "C:\\Users\\datd\\Repos\\olly",
    LAST_PROMPT_FILE_PATH,
    "feature/OLLY-123 review",
    "Review this branch",
    "https://cd.splunkdev.com/observability/shared/olly.git",
  );

  assert.match(command, /git clone 'https:\/\/cd\.splunkdev\.com\/observability\/shared\/olly\.git'/u);
  assert.match(command, /Unable to clone the repository/u);
});

test("buildRemoteSessionCommand launches the remote helper with the prompt file", () => {
  const command = buildRemoteSessionCommand(
    LAST_PROMPT_FILE_PATH,
    "feature/ITSI-44173 review",
    "Review this branch carefully",
  );

  assert.match(command, /^\$Host\.UI\.RawUI\.WindowTitle = 'feature\/ITSI-44173 review';/u);
  assert.match(command, /\$prompt = 'Review this branch carefully';/u);
  assert.match(command, /Set-Clipboard -Value \$prompt/u);
  assert.match(command, new RegExp(REMOTE_SESSION_MODE_FLAG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"));
  assert.match(command, /codex-review-launcher\.js/u);
});

test("buildLauncherArgs opens PowerShell with a non-closing command", () => {
  const sessionCommand = buildSessionCommand(
    "C:\\Users\\datd\\Repos\\app-itsi",
    LAST_PROMPT_FILE_PATH,
    "feature/ITSI-44173 review",
  );
  const args = buildLauncherArgs(
    "C:\\Users\\datd\\Repos\\app-itsi",
    LAST_PROMPT_FILE_PATH,
    "feature/ITSI-44173 review",
  );

  assert.equal(args[0], "-NoExit");
  assert.equal(args[1], "-ExecutionPolicy");
  assert.equal(args[2], "Bypass");
  assert.equal(args[3], "-EncodedCommand");
  assert.equal(args[4], encodePowerShellCommand(sessionCommand));
});

test("buildWindowsTerminalArgs opens a titled Windows Terminal tab", () => {
  const args = buildWindowsTerminalArgs(
    "C:\\Users\\datd\\Repos\\app-itsi",
    LAST_PROMPT_FILE_PATH,
    "feature/ITSI-44173 review",
  );
  const decodedCommand = Buffer.from(args[13], "base64").toString("utf16le");

  assert.equal(args[0], "-w");
  assert.equal(args[1], WINDOWS_TERMINAL_WINDOW_TARGET);
  assert.equal(args[2], "new-tab");
  assert.equal(args[3], "--title");
  assert.equal(args[4], "feature/ITSI-44173 review");
  assert.equal(args[5], "--suppressApplicationTitle");
  assert.equal(args[6], "--startingDirectory");
  assert.equal(args[7], "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(args[8], "powershell.exe");
  assert.equal(args[12], "-EncodedCommand");
  assert.match(decodedCommand, /codex-review-launcher\.js/u);
});

test("buildWindowsTerminalArgs opens the remote helper when requested", () => {
  const args = buildWindowsTerminalArgs(
    "C:\\Users\\datd\\Repos\\app-itsi",
    LAST_PROMPT_FILE_PATH,
    "feature/ITSI-44173 review",
    "Review this branch",
    { remote: true },
  );
  const decodedCommand = Buffer.from(args[13], "base64").toString("utf16le");

  assert.equal(args[0], "-w");
  assert.equal(args[4], "feature/ITSI-44173 review");
  assert.match(decodedCommand, new RegExp(REMOTE_SESSION_MODE_FLAG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"));
  assert.doesNotMatch(decodedCommand, new RegExp(SESSION_MODE_FLAG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"));
});

test("sanitizeWindowTitle normalizes unsafe title input", () => {
  assert.equal(
    sanitizeWindowTitle("  feature/ITSI-44173 \u0000 review  "),
    "feature/ITSI-44173 review",
  );
  assert.equal(sanitizeWindowTitle(""), DEFAULT_WINDOW_TITLE);
});

test("encodePowerShellCommand produces a PowerShell-safe encoded payload", () => {
  const command = "$Host.UI.RawUI.WindowTitle = 'feature/ITSI-44173 review';";
  const encoded = encodePowerShellCommand(command);
  assert.equal(
    Buffer.from(encoded, "base64").toString("utf16le"),
    command,
  );
});

test("findCodexCommand returns codex.cmd when it exists on PATH", () => {
  const commandPath = findCodexCommand("C:\\nvm4w\\nodejs");

  assert.equal(commandPath, "C:\\nvm4w\\nodejs\\codex.cmd");
});

test("findCodexInvocation resolves node.exe and codex.js when installed globally", () => {
  const invocation = findCodexInvocation("C:\\nvm4w\\nodejs");

  assert.equal(invocation.commandPath, "C:\\nvm4w\\nodejs\\node.exe");
  assert.equal(
    invocation.scriptPath,
    "C:\\nvm4w\\nodejs\\node_modules\\@openai\\codex\\bin\\codex.js",
  );
});

test("runCodexSession spawns codex with prompt protected behind --", () => {
  const originalExistsSync = require("node:fs").existsSync;
  const originalReadFileSync = require("node:fs").readFileSync;
  let launched = null;

  require("node:fs").existsSync = (filePath) => {
    if (filePath === LAST_PROMPT_FILE_PATH) return true;
    return originalExistsSync(filePath);
  };
  require("node:fs").readFileSync = (filePath, encoding) => {
    if (filePath === LAST_PROMPT_FILE_PATH && encoding === "utf8") {
      return 'prompt with "quoted" text';
    }
    return originalReadFileSync(filePath, encoding);
  };

  try {
    runCodexSession(
      "C:\\Users\\datd\\Repos\\app-itsi",
      LAST_PROMPT_FILE_PATH,
      (command, args, options) => {
        launched = { command, args, options };
        return {};
      },
    );
  } finally {
    require("node:fs").existsSync = originalExistsSync;
    require("node:fs").readFileSync = originalReadFileSync;
  }

  assert.equal(launched.command, "C:\\nvm4w\\nodejs\\node.exe");
  assert.equal(launched.options.cwd, "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(launched.options.stdio, "inherit");
  assert.equal(launched.args[0], "C:\\nvm4w\\nodejs\\node_modules\\@openai\\codex\\bin\\codex.js");
  assert.equal(launched.args[launched.args.length - 2], "--");
  assert.equal(launched.args[launched.args.length - 1], 'prompt with "quoted" text');
});

test("buildRemoteCodexCommand opens the remote olly workspace", () => {
  const command = buildRemoteCodexCommand();

  assert.equal(REMOTE_CODEX_REPO_PATH, "/home/ddo/git/olly");
  assert.match(command, new RegExp("cd '" + REMOTE_CODEX_REPO_PATH.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "'", "u"));
  assert.match(command, /\. "\$HOME\/\.nvm\/nvm\.sh"/u);
  assert.match(command, /nvm use --silent default/u);
  assert.match(command, /command -v codex/u);
  assert.match(command, /exec "\$CODEX_BIN"/u);
  assert.doesNotMatch(command, /\/home\/ddo\/\.nvm\/versions\/node\/v20\.19\.2\/bin\/codex/u);
  REMOTE_CODEX_MCP_OVERRIDES.forEach(function (override) {
    assert.match(
      command,
      new RegExp(override.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"),
    );
  });
  assert.match(command, /--dangerously-bypass-approvals-and-sandbox/u);
  assert.doesNotMatch(command, /-- 'prompt/u);
});

test("buildRemoteCodexCommand passes a prompt after -- when provided", () => {
  const command = buildRemoteCodexCommand("prompt with 'quote'");

  assert.match(command, /command -v codex/u);
  assert.match(command, /exec "\$CODEX_BIN"/u);
  assert.ok(command.includes("-- 'prompt with '\\''quote'"));
});

test("buildRemoteCodexCommand clones a missing remote checkout from the protocol repository URL", () => {
  const command = buildRemoteCodexCommand(
    "",
    "https://cd.splunkdev.com/observability/shared/olly.git",
  );

  assert.match(command, /git clone 'https:\/\/cd\.splunkdev\.com\/observability\/shared\/olly\.git'/u);
  assert.match(command, /cd '\/home\/ddo\/git\/olly'/u);
});

test("buildSshRemoteCommand keeps a compound remote command as one bash -lc argument", () => {
  const command = buildSshRemoteCommand("if [ ! -e '/home/ddo/git/olly' ]; then exit 1; fi");

  assert.equal(
    command,
    "bash -lc 'if [ ! -e '\\''/home/ddo/git/olly'\\'' ]; then exit 1; fi'",
  );
});

test("runRemoteCodexSession spawns ssh to the remote VM", () => {
  const originalExistsSync = require("node:fs").existsSync;
  const originalReadFileSync = require("node:fs").readFileSync;
  let launched = null;

  require("node:fs").existsSync = (filePath) => {
    if (filePath === LAST_PROMPT_FILE_PATH) return true;
    return originalExistsSync(filePath);
  };
  require("node:fs").readFileSync = (filePath, encoding) => {
    if (filePath === LAST_PROMPT_FILE_PATH && encoding === "utf8") {
      return "Review this branch";
    }
    return originalReadFileSync(filePath, encoding);
  };

  try {
    runRemoteCodexSession(
      LAST_PROMPT_FILE_PATH,
      (command, args, options) => {
        launched = { command, args, options };
        return {};
      },
    );
  } finally {
    require("node:fs").existsSync = originalExistsSync;
    require("node:fs").readFileSync = originalReadFileSync;
  }

  assert.equal(launched.command, "ssh");
  assert.deepEqual(launched.args.slice(0, 2), ["-tt", REMOTE_CODEX_HOST]);
  assert.equal(launched.args.length, 3);
  assert.match(launched.args[2], /^bash -lc '/u);
  assert.match(launched.args[2], /Review this branch/u);
  assert.equal(launched.options.stdio, "inherit");
});

test("launchFromProtocol invokes PowerShell in the target repo", () => {
  let launched = null;

  launchFromProtocol(
    "codex-review://open?cwd=C%3A%5CUsers%5Cdatd%5CRepos%5Capp-itsi&title=feature%2FITSI-44173%20review",
    (command, args, options) => {
      launched = { command, args, options };
      return { unref() {} };
    },
  );

  assert.equal(launched.command, "wt.exe");
  assert.equal(launched.options.cwd, "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(launched.options.detached, true);
  assert.equal(launched.options.windowsHide, false);
  assert.equal(launched.args[0], "-w");
  assert.equal(launched.args[1], WINDOWS_TERMINAL_WINDOW_TARGET);
  assert.equal(launched.args[2], "new-tab");
  assert.equal(launched.args[4], "feature/ITSI-44173 review");
  assert.equal(launched.args[5], "--suppressApplicationTitle");
});

test("launchFromProtocol passes the review prompt into the PowerShell session", () => {
  let launched = null;

  launchFromProtocol(
    "codex-review://open?cwd=C%3A%5CUsers%5Cdatd%5CRepos%5Capp-itsi&prompt=Review%20this%20branch",
    (command, args, options) => {
      launched = { command, args, options };
      return { unref() {} };
    },
  );

  const decodedCommand = Buffer.from(launched.args[13], "base64").toString("utf16le");

  assert.match(decodedCommand, /\$prompt = 'Review this branch';/u);
  assert.match(decodedCommand, /Set-Clipboard -Value \$prompt/u);
  assert.doesNotMatch(decodedCommand, /Get-Clipboard -Raw/u);
});

test("launchFromProtocol uses the remote Windows Terminal flow when remote is set", () => {
  let launched = null;

  launchFromProtocol(
    "codex-review://open?cwd=C%3A%5CUsers%5Cdatd%5CRepos%5Capp-itsi&remote=1&prompt=Review%20this%20branch",
    (command, args, options) => {
      launched = { command, args, options };
      return { unref() {} };
    },
  );

  const decodedCommand = Buffer.from(launched.args[13], "base64").toString("utf16le");

  assert.equal(launched.command, "wt.exe");
  assert.equal(launched.options.cwd, "C:\\Users\\datd\\Repos\\app-itsi");
  assert.match(decodedCommand, new RegExp(REMOTE_SESSION_MODE_FLAG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"));
});
