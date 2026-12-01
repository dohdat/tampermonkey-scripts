const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { getSshWorkspaceOpenPlan, isActiveSshWorkspace, resolveSshCheckout } = require("./zed-ssh-workspace.js");
const { ensureZedSshProject } = require("./zed-ssh-project-settings.js");
const { parseZedSettings } = require("./zed-review-launcher.js");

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
  getZedSubmitShortcut,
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
  assert.equal(parsed.launcher, "cli");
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

function makeLauncherFixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "codex-review-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test("findCodexCommand returns codex.cmd when it exists on PATH", (t) => {
  const installDir = makeLauncherFixture(t);
  const shim = path.join(installDir, "codex.cmd");
  fs.writeFileSync(shim, "");

  assert.equal(findCodexCommand(installDir), shim);
});

test("findCodexInvocation resolves node.exe and codex.js when installed globally", (t) => {
  const installDir = makeLauncherFixture(t);
  const node = path.join(installDir, "node.exe");
  const script = path.join(installDir, "node_modules", "@openai", "codex", "bin", "codex.js");
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.writeFileSync(path.join(installDir, "codex.cmd"), "");
  fs.writeFileSync(node, "");
  fs.writeFileSync(script, "");

  assert.deepEqual(findCodexInvocation(installDir, ""), { commandPath: node, scriptPath: script });
});

test("runCodexSession uses the configured Codex executable and protects the prompt behind --", (t) => {
  const directory = makeLauncherFixture(t);
  const codex = path.join(directory, "codex.exe");
  const promptFile = path.join(directory, "prompt.txt");
  const previousCodexPath = process.env.CODEX_CLI_PATH;
  let launched = null;

  fs.writeFileSync(codex, "");
  fs.writeFileSync(promptFile, 'prompt with "quoted" text');
  process.env.CODEX_CLI_PATH = codex;
  t.after(() => {
    if (previousCodexPath === undefined) delete process.env.CODEX_CLI_PATH;
    else process.env.CODEX_CLI_PATH = previousCodexPath;
  });

  runCodexSession(directory, promptFile, (command, args, options) => {
    launched = { command, args, options };
    return {};
  });

  assert.equal(launched.command, codex);
  assert.equal(launched.options.cwd, directory);
  assert.equal(launched.options.stdio, "inherit");
  assert.equal(launched.args[0], "-s");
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

test("launchFromProtocol opens the Zed workspace and drafts the full clipboard prompt", (t) => {
  const cwd = makeLauncherFixture(t);
  const prompt = "Review & verify the branch.\n\nExamples: café, 🔎.\n" + "Detailed instructions. ".repeat(500);
  const calls = [];
  const url = new URL("codex-review://open");
  url.search = new URLSearchParams({ cwd, launcher: "zed" });

  launchFromProtocol(url.href, () => assert.fail("Zed opened a terminal"), (command, args) => {
    calls.push({ command, args });
    if (command === "powershell.exe") return prompt;
  });

  assert.equal(calls.length, 3);
  assert.match(calls[0].args.at(-1), /Get-Clipboard -Raw/u);
  assert.equal(path.basename(calls[1].command), "zed.exe");
  assert.deepEqual(calls[1].args, [cwd]);
  assert.equal(calls[2].command, calls[1].command);
  const agentUrl = new URL(calls[2].args[0]);
  assert.equal(agentUrl.host, "agent");
  assert.equal(agentUrl.searchParams.get("prompt"), prompt);
});

function makeStructuredZedUrl() {
  const url = new URL("codex-review://open");
  url.search = new URLSearchParams({
    cwd: "C:\\Users\\datd\\Repos\\olly",
    launcher: "zed",
    project: "observability/shared/olly",
    repository: "https://cd.splunkdev.com/observability/shared/olly.git",
    branch: "feature/ALAC-872",
    base: "main",
    author: "ddo",
    mode: "review-only",
    prompt: "An arbitrary protocol prompt",
  });
  return url;
}

test("Zed uses normal Send unless its settings require Ctrl+Enter", (t) => {
  const settings = path.join(makeLauncherFixture(t), "settings.json");
  assert.equal(getZedSubmitShortcut(settings), "Enter");

  fs.writeFileSync(settings, `{
    // "use_modifier_to_send": true
    "theme": "url://example/*not a comment*/",
    "agent": { "use_modifier_to_send": false, },
  }`);
  assert.equal(getZedSubmitShortcut(settings), "Enter");

  fs.writeFileSync(settings, '{ "agent": { /* send */ "use_modifier_to_send": true, }, }');
  assert.equal(getZedSubmitShortcut(settings), "CtrlEnter");
});

test("structured Zed reviews draft the GitLab prompt and submit only a verified new draft", (t) => {
  const url = makeStructuredZedUrl();
  const cwd = url.searchParams.get("cwd");
  const originalExists = fs.existsSync;
  t.mock.method(fs, "existsSync", (candidate) => (
    [cwd, path.join(cwd, ".git")].includes(candidate) || originalExists(candidate)
  ));
  const calls = [];
  launchFromProtocol(url.href, () => assert.fail("Zed opened a terminal"), (command, args) => {
    calls.push({ command, args });
  });

  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0].args, [cwd]);
  const agentUrl = new URL(calls[1].args[0]);
  const draft = agentUrl.searchParams.get("prompt");
  const marker = draft.match(/\n[\uFE00-\uFE0F]{32}$/u)[0];
  const prompt = draft.slice(0, -marker.length);
  assert.match(prompt, /origin\/main\.\.\.origin\/feature\/ALAC-872/u);
  assert.match(prompt, /Review only\. Do not modify files/u);
  assert.doesNotMatch(prompt, /arbitrary protocol prompt/u);

  const submit = calls[2];
  const arg = (name) => submit.args[submit.args.indexOf(name) + 1];
  const hash = (text) => createHash("sha256").update(text).digest("hex");
  assert.equal(submit.command, "powershell.exe");
  assert.equal(path.basename(arg("-File")), "submit-zed-review.ps1");
  assert.equal(arg("-DraftHash"), hash(draft));
  assert.equal(arg("-PromptHash"), hash(prompt));
  assert.equal(arg("-SubmitShortcut"), getZedSubmitShortcut());
});

test("structured Zed reviews reject foreign repositories and checkout paths", () => {
  for (const [key, unsafeValue] of [
    ["repository", "https://example.com/observability/shared/olly.git"],
    ["cwd", "C:\\Users\\datd\\Repos\\another-project"],
  ]) {
    const url = makeStructuredZedUrl();
    url.searchParams.set(key, unsafeValue);
    assert.throws(() => parseProtocolUrl(url.href), /Invalid GitLab review launch details/u);
  }
});

test("Remote Zed opens the resolved SSH workspace before handing it the review draft", () => {
  const url = makeStructuredZedUrl();
  url.searchParams.set("remote", "1");
  const calls = [];
  launchFromProtocol(url.href, () => assert.fail("Remote Zed opened a terminal"), (command, args) => {
    calls.push({ command, args });
  });

  assert.deepEqual(calls.map(({ command }) => command), ["powershell.exe"]);
  const helperArgs = calls[0].args;
  const getArg = (name) => helperArgs[helperArgs.indexOf(name) + 1];
  assert.equal(getArg("-SshWorkspace"), `ssh://${REMOTE_CODEX_HOST}/home/ddo/git/olly`);
  const prepareCommand = Buffer.from(getArg("-PrepareCommand"), "base64").toString("utf8");
  assert.match(prepareCommand, /rev-parse --is-inside-work-tree/u);
  assert.match(prepareCommand, /pwd -P/u);
  assert.equal(path.basename(getArg("-ZedExecutable")), "zed.exe");
  const draft = new URL(getArg("-AgentUrl")).searchParams.get("prompt");
  assert.match(draft, /Remote repository: `~\/git\/olly`/u);
  assert.match(draft, /Review only\. Do not modify files/u);
  assert.equal(getArg("-DraftHash"), createHash("sha256").update(draft).digest("hex"));
  assert.match(draft.split("\n").at(-1), /^[\uFE00-\uFE0F]{32}$/u);
});

test("Remote Zed opens and submits one draft when the composer takes more than five seconds", {
  skip: process.platform !== "win32",
}, () => {
  const url = makeStructuredZedUrl();
  url.searchParams.set("remote", "1");
  launchFromProtocol(url.href, () => assert.fail("Remote Zed opened a terminal"), (command, args) => {
    assert.equal(command, "powershell.exe");
    const fileIndex = args.indexOf("-File");
    const reviewArgs = {};
    for (let index = fileIndex + 2; index < args.length; index += 2) {
      reviewArgs[args[index].slice(1)] = args[index + 1];
    }
    execFileSync(command, [...args.slice(0, fileIndex + 1), path.join(__dirname, "submit-zed-review.test.ps1")], {
      env: { ...process.env, CODEX_REVIEW_TEST_ARGS: JSON.stringify(reviewArgs) },
      timeout: 20_000,
      windowsHide: true,
    });
  });
});

test("Remote Zed activates the existing SSH workspace without replacing its connection", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE remote_connections (id INTEGER, kind TEXT, host TEXT, port INTEGER, user TEXT);
    CREATE TABLE workspaces (workspace_id INTEGER, window_id INTEGER, remote_connection_id INTEGER,
      paths TEXT, identity_paths TEXT, session_id TEXT, timestamp TEXT);
    CREATE TABLE scoped_kv_store (namespace TEXT, key TEXT, value TEXT);
    INSERT INTO remote_connections VALUES (1, 'ssh', '${REMOTE_CODEX_HOST}', NULL, 'ddo');
    INSERT INTO workspaces VALUES (10, 42, NULL, 'C:\\Repos\\olly', 'C:\\Repos\\olly', 'current', 'now');
    INSERT INTO workspaces VALUES (11, 42, 1, '/home/ddo/git/olly-remote', '/home/ddo/git/olly-remote', 'current', 'now');
    INSERT INTO workspaces VALUES (9, 42, 1, '/home/ddo/git/olly', '/home/ddo/git/olly-remote', 'old', 'before');
    INSERT INTO scoped_kv_store VALUES ('multi_workspace_state', '42', '{"active_workspace_id":10}');
  `);
  const remote = new URL(`ssh://ddo@${REMOTE_CODEX_HOST}/home/ddo/git/olly-remote`);
  const state = { active_window_id: 42, windows: [{ id: 42, active: { platform: true } }] };

  assert.equal(isActiveSshWorkspace(db, state, remote), false);
  const alias = new URL(`ssh://${REMOTE_CODEX_HOST}/home/ddo/git/olly`);
  assert.deepEqual(getSshWorkspaceOpenPlan(db, state, alias, "", () => assert.fail("Prepared the open checkout")), {
    openFlag: "--existing", target: remote,
  });
  const prepareCommand = Buffer.from("pwd -P").toString("base64");
  assert.deepEqual(getSshWorkspaceOpenPlan(db, { windows: [] }, alias, prepareCommand, () => (
    "ddo\n/home/ddo/git/olly-remote\n"
  ), () => assert.fail("Saved a project with no editor open")), { openFlag: "--reuse", target: remote });
  db.prepare("UPDATE scoped_kv_store SET value = ?").run('{"active_workspace_id":11}');
  assert.equal(isActiveSshWorkspace(db, state, remote), true);
  assert.deepEqual(getSshWorkspaceOpenPlan(db, state, alias, "", () => assert.fail("Prepared the active checkout")), {
    openFlag: "--existing", target: remote,
  });
  db.prepare("DELETE FROM workspaces WHERE workspace_id = 9").run();
  assert.deepEqual(getSshWorkspaceOpenPlan(db, state, alias, prepareCommand, () => (
    "ddo\n/home/ddo/git/olly-remote\n"
  )), { openFlag: "--existing", target: remote });
  assert.equal(isActiveSshWorkspace(db, { ...state, active_window_id: 43 }, remote), false);
  remote.username = "someone-else";
  assert.equal(isActiveSshWorkspace(db, state, remote), false);
});

test("Remote Zed registers an unsaved checkout and opens it in the existing editor", (t) => {
  const checkout = "/home/ddo/git/aidd-ims";
  const address = new URL(`ssh://${REMOTE_CODEX_HOST}${checkout}`);
  const target = new URL(`ssh://ddo@${REMOTE_CODEX_HOST}${checkout}`);
  const settingsPath = path.join(makeLauncherFixture(t), "settings.json");
  const original = `\uFEFF{\r\n  // Keep the editor defaults.\r\n  "ssh_connections": [\r\n` +
    `    {"host": "other-host", "projects": []},\r\n` +
    `    {"host": "${REMOTE_CODEX_HOST}", "projects": [\r\n` +
    `      // Keep the Olly checkout.\r\n      {"paths": ["/home/ddo/git/olly-remote"]},\r\n    ]},\r\n  ],\r\n` +
    `  "default_open_behavior": "new_window",\r\n  "unrelated": "https://example.com/[path]",\r\n}\r\n`;
  fs.writeFileSync(settingsPath, original);
  const plan = () => getSshWorkspaceOpenPlan(null, { windows: [{ id: 42 }] }, address, "", () => (
    `ddo\n${checkout}\n`
  ), (resolved) => ensureZedSshProject(resolved, settingsPath));

  const expected = { target, picker: { query: `${REMOTE_CODEX_HOST} ${checkout}`, confirm: "CtrlEnter" } };
  assert.deepEqual(plan(), expected);
  const updated = fs.readFileSync(settingsPath, "utf8");
  assert.equal(updated.replace(/\r\n +\{\r\n +"paths": \[\r\n +"\/home\/ddo\/git\/aidd-ims"\r\n +\]\r\n +\},/u, ""), original);
  const settings = parseZedSettings(original);
  settings.ssh_connections[1].projects.unshift({ paths: [checkout] });
  assert.deepEqual(parseZedSettings(updated), settings);

  assert.deepEqual(plan(), expected);
  assert.equal(fs.readFileSync(settingsPath, "utf8"), updated);
});

test("Remote Zed adds an SSH project when Zed has no saved connection", (t) => {
  const target = new URL(`ssh://ddo@${REMOTE_CODEX_HOST}/home/ddo/git/aidd-ims`);
  const settingsPath = path.join(makeLauncherFixture(t), "settings.json");
  assert.deepEqual(ensureZedSshProject(target, settingsPath), {
    query: `${REMOTE_CODEX_HOST} /home/ddo/git/aidd-ims`, confirm: "Enter",
  });
  assert.deepEqual(parseZedSettings(fs.readFileSync(settingsPath, "utf8")), {
    ssh_connections: [{ host: REMOTE_CODEX_HOST, username: "ddo", projects: [{ paths: ["/home/ddo/git/aidd-ims"] }] }],
  });
});

test("Remote Zed resolves and validates a checkout on a cold start", () => {
  const workspaceUrl = new URL(`ssh://${REMOTE_CODEX_HOST}/home/ddo/git/olly`);
  const commandBase64 = Buffer.from("bash -lc 'pwd -P'").toString("base64");
  const result = resolveSshCheckout(workspaceUrl, commandBase64, (command, args) => {
    assert.equal(command, "ssh");
    assert.equal(args[4], REMOTE_CODEX_HOST);
    assert.equal(args[5], "bash -lc 'pwd -P'");
    return "ddo\n/home/ddo/git/olly-remote\n";
  });
  assert.equal(result.href, `ssh://ddo@${REMOTE_CODEX_HOST}/home/ddo/git/olly-remote`);
  assert.throws(() => resolveSshCheckout(workspaceUrl, commandBase64, (command) => {
    assert.equal(command, "ssh");
    return "connection failed";
  }), /SSH did not resolve the remote review checkout/u);
});

test("a ref with shell-sensitive characters creates a draft without auto-submitting", () => {
  const url = makeStructuredZedUrl();
  url.searchParams.set("branch", "feature/something;command");
  const { zedReview } = parseProtocolUrl(url.href);
  assert.match(zedReview.prompt, /feature\/something;command/u);
  assert.equal(zedReview.submit, false);
});

test("launchFromProtocol prepares a missing checkout before opening it in Zed", (t) => {
  const cwd = path.join(makeLauncherFixture(t), "project");
  const repository = "https://gitlab.example.com/team/project.git";
  const url = new URL("codex-review://open");
  url.search = new URLSearchParams({ cwd, repository, launcher: "zed", prompt: "Inspect the branch" });
  const calls = [];

  const execFile = (command, args) => {
    calls.push({ command, args });
    if (command === "git.exe") fs.mkdirSync(path.join(cwd, ".git"), { recursive: true });
  };
  launchFromProtocol(url.href, undefined, execFile);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0], { command: "git.exe", args: ["clone", "--", repository, cwd] });
  assert.deepEqual(calls[1].args, [cwd]);

  calls.length = 0;
  launchFromProtocol(url.href, undefined, execFile);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].args, [cwd]);

  const nonGitDirectory = path.join(path.dirname(cwd), "unrelated");
  fs.mkdirSync(nonGitDirectory);
  url.searchParams.set("cwd", nonGitDirectory);
  calls.length = 0;
  assert.throws(() => launchFromProtocol(url.href, undefined, execFile), /not a Git checkout/u);
  assert.equal(calls.length, 0);
});

test("launchFromProtocol uses the remote Windows Terminal flow when remote is set", () => {
  let launched = null;

  launchFromProtocol(
    "codex-review://open?cwd=C%3A%5CUsers%5Cdatd%5CRepos%5Capp-itsi&remote=1&launcher=cli&prompt=Review%20this%20branch",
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
