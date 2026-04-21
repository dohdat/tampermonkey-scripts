const test = require("node:test");
const assert = require("node:assert/strict");

const {
  CODEX_APPROVAL_POLICY,
  CODEX_MCP_OVERRIDES,
  CODEX_REASONING_EFFORT,
  CODEX_SANDBOX_MODE,
  CODEX_SERVICE_TIER,
  LAST_PROMPT_FILE_PATH,
  SESSION_MODE_FLAG,
  buildCodexBaseArgs,
  buildSessionCommand,
  buildLauncherArgs,
  buildWindowsStartArgs,
  findCodexCommand,
  findCodexInvocation,
  launchFromProtocol,
  parseProtocolUrl,
  runCodexSession,
} = require("./codex-review-launcher.js");

test("parseProtocolUrl reads the cwd from the custom protocol URL", () => {
  const parsed = parseProtocolUrl(
    "codex-review://open?cwd=C%3A%5CUsers%5Cdatd%5CRepos%5Capp-itsi",
  );

  assert.equal(parsed.cwd, "C:\\Users\\datd\\Repos\\app-itsi");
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
  );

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

test("buildLauncherArgs opens PowerShell with a non-closing command", () => {
  const args = buildLauncherArgs(
    "C:\\Users\\datd\\Repos\\app-itsi",
    LAST_PROMPT_FILE_PATH,
  );

  assert.equal(args[0], "-NoExit");
  assert.equal(args[1], "-ExecutionPolicy");
  assert.equal(args[2], "Bypass");
  assert.equal(args[3], "-Command");
  assert.match(args[4], new RegExp(SESSION_MODE_FLAG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"));
});

test("buildWindowsStartArgs wraps the PowerShell launch in cmd start", () => {
  const args = buildWindowsStartArgs(
    "C:\\Users\\datd\\Repos\\app-itsi",
    LAST_PROMPT_FILE_PATH,
  );

  assert.equal(args[0], "/c");
  assert.equal(args[1], "start");
  assert.equal(args[2], "");
  assert.equal(args[3], "powershell.exe");
  assert.match(args.join(" "), /codex-review-launcher\.js/u);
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

test("launchFromProtocol invokes PowerShell in the target repo", () => {
  let launched = null;

  launchFromProtocol(
    "codex-review://open?cwd=C%3A%5CUsers%5Cdatd%5CRepos%5Capp-itsi",
    (command, args, options) => {
      launched = { command, args, options };
      return { unref() {} };
    },
  );

  assert.equal(launched.command, "cmd.exe");
  assert.equal(launched.options.cwd, "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(launched.options.detached, true);
  assert.equal(launched.options.windowsHide, false);
  assert.equal(launched.args[0], "/c");
  assert.equal(launched.args[1], "start");
});
