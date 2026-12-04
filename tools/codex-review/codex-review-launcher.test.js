const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { resolveSshCheckout } = require("./zed-ssh-workspace.js");
const { openInCurrentZed, runZedReview } = require("./zed-review-launcher.js");
const { existingSshUrl, matchesZedWorkspace, selectedZedWorkspace } = require("./zed-review-window.js");
const { ensureZedTerminalBinding, parseZedSettings, stageZedStartupCommand } = require("./zed-ssh-project-settings.js");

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
  readProtocolArgument,
  runRemoteCodexSession,
  runCodexSession,
  runCliReviewSession,
  sanitizeWindowTitle,
} = require("./codex-review-launcher.js");

test("the hidden launcher consumes the URL before starting child processes", () => {
  const url = "codex-review://open?cwd=C%3A%5CRepos%5Colly&prompt=%25PATH%25%20%26%20caf%C3%A9";
  const environment = { CODEX_REVIEW_PROTOCOL_URL: url, OTHER_VALUE: "keep" };
  assert.equal(readProtocolArgument("direct-cli-argument", environment), "direct-cli-argument");
  assert.equal(readProtocolArgument("--protocol-env", environment), url);
  assert.deepEqual(environment, { OTHER_VALUE: "keep" });
  assert.equal(parseProtocolUrl(url).prompt, "%PATH% & café");
});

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

test("buildRemoteCodexCommand clones a missing GitLab checkout over SSH", () => {
  const command = buildRemoteCodexCommand(
    "",
    "https://cd.splunkdev.com/observability/cloudinfra/kubernetes_helm_values.git",
  );

  assert.ok(command.includes("git clone -- 'git@cd.splunkdev.com:observability/cloudinfra/kubernetes_helm_values.git' '/home/ddo/git/kubernetes_helm_values'"));
  assert.ok(command.includes("cd '/home/ddo/git/kubernetes_helm_values'"));
});

test("buildRemoteCodexCommand preserves HTTPS for other Git hosts", () => {
  const repositoryUrl = "https://gitlab.example.com/team/project.git";
  const command = buildRemoteCodexCommand("", repositoryUrl);
  assert.ok(command.includes(`git clone -- '${repositoryUrl}' '/home/ddo/git/project'`));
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

function readLaunchArgument(args, name) {
  return args[args.indexOf(name) + 1];
}

test("Zed review buttons launch the same existing-window coordinator with their own structured prompt", () => {
  for (const remote of [false, true]) {
    const url = makeStructuredZedUrl();
    if (remote) url.searchParams.set("remote", "1");
    const expectedPrompt = parseProtocolUrl(url.href).review.prompt;
    let finishedPlanFile;
    launchFromProtocol(url.href, () => assert.fail("Zed opened Windows Terminal"), (command, args, options) => {
      assert.equal(command, "powershell.exe");
      assert.equal(path.basename(readLaunchArgument(args, "-File")), "start-zed-terminal.ps1");
      assert.equal(readLaunchArgument(args, "-Action"), "Run");
      assert.equal(options.stdio, "ignore");
      finishedPlanFile = readLaunchArgument(args, "-PlanFile");
      const plan = JSON.parse(fs.readFileSync(finishedPlanFile, "utf8"));
      assert.equal(plan.cwd, url.searchParams.get("cwd"));
      assert.equal(Boolean(plan.remoteWorkspace), remote);
      assert.equal(plan.prompt, expectedPrompt);
      assert.match(plan.prompt, /origin\/main\.\.\.origin\/feature\/ALAC-872/u);
      assert.match(plan.prompt, /Review only\. Do not modify files/u);
      assert.doesNotMatch(plan.prompt, /arbitrary protocol prompt/u);
      assert.ok(!args.includes(plan.prompt));
    });
    assert.ok(!fs.existsSync(finishedPlanFile));
  }
});

test("GitLab CLI reviews rebuild the prompt in Windows Terminal without clipboard or a shared prompt file", () => {
  for (const remote of [false, true]) {
    const url = makeStructuredZedUrl();
    url.searchParams.set("launcher", "cli");
    if (remote) url.searchParams.set("remote", "1");
    const terminal = launchFromProtocol(url.href, () => ({ unref() {} }));
    assert.equal(terminal.command, "wt.exe");
    const command = Buffer.from(terminal.args.at(-1), "base64").toString("utf16le");
    assert.match(command, /--run-cli-review/u);
    assert.doesNotMatch(command, /Clipboard|last-prompt|arbitrary.protocol.prompt/u);
    const request = command.match(/'(codex-review:\/\/[^']+)'$/u)[1];
    assert.equal(new URL(request).searchParams.has("prompt"), false);
    const { prompt } = parseProtocolUrl(request).review;
    const expectedArgument = remote
      ? buildSshRemoteCommand(buildRemoteCodexCommand(prompt, url.searchParams.get("repository")))
      : prompt;
    runCliReviewSession(request, (program, args) => {
      assert.equal(program === "ssh", remote);
      assert.equal(args.at(-1), expectedArgument);
      assert.match(args.at(-1), /origin\/main\.\.\.origin\/feature\/ALAC-872/u);
      assert.match(args.at(-1), /Review only\. Do not modify files/u);
      assert.doesNotMatch(args.at(-1), /arbitrary protocol prompt/u);
    });
  }
});

test("Structured Zed reviews reject foreign repositories and checkout paths", () => {
  for (const [key, value] of [
    ["repository", "https://example.com/observability/shared/olly.git"],
    ["cwd", "C:\\Users\\datd\\Repos\\another-project"],
  ]) {
    const url = makeStructuredZedUrl();
    url.searchParams.set(key, value);
    assert.throws(() => parseProtocolUrl(url.href), /Invalid GitLab review launch details/u);
  }
});

test("Zed refuses to auto-run free-form prompts or shell-sensitive refs from a protocol URL", () => {
  const url = makeStructuredZedUrl();
  url.searchParams.set("branch", "feature/something;command");
  assert.throws(() => launchFromProtocol(url.href), /branch names are unsupported/u);
  url.searchParams.delete("branch");
  assert.throws(() => launchFromProtocol(url.href), /requires GitLab review details/u);
});

test("Remote Zed selects the canonical SSH checkout and starts its one-time script in the same window", (t) => {
  const staging = makeLauncherFixture(t);
  const settings = path.join(staging, "settings.json");
  const original = '{\n  // Keep existing settings.\n  "agent": {"terminal_init_command": "original"},\n}\n';
  fs.writeFileSync(settings, original);
  const staged = "/tmp/zed-codex-review.01234abcdE";
  const remoteWorkspace = {
    url: "ssh://" + REMOTE_CODEX_HOST + "/home/ddo/git/olly",
    prepareCommand: "prepare checkout",
    command: "start remote Codex",
  };
  const calls = [];
  runZedReview({ zed: "zed.exe", remoteWorkspace }, staging, (command, args, options) => {
    calls.push(command);
    if (calls.length === 1) {
      assert.equal(args.at(-2), REMOTE_CODEX_HOST);
      assert.equal(args.at(-1), remoteWorkspace.prepareCommand);
      return "ddo\n/home/ddo/git/olly-remote\n";
    }
    if (calls.length === 2) {
      assert.match(args.at(-1), /umask 077.*mktemp/u);
      assert.ok(options.input.includes('/home/ddo/git/olly-remote'));
      assert.match(options.input, /rm -- "\$0"/u);
      assert.ok(options.input.endsWith(remoteWorkspace.command + "\n"));
      return staged + "\n";
    }
    if (command === "powershell.exe") {
      assert.equal(readLaunchArgument(args, "-Action"), "TriggerShortcut");
      assert.equal(readLaunchArgument(args, "-WindowHandle"), "123");
      assert.equal(readLaunchArgument(args, "-FunctionKey"), "24");
      assert.equal(parseZedSettings(fs.readFileSync(settings, "utf8")).agent.terminal_init_command, "bash " + staged);
      return "";
    }
    assert.ok(args.at(-1).includes("test ! -e " + staged));
    return "";
  }, (zed, target) => {
    calls.push("selected window");
    assert.equal(target.remote.href, "ssh://ddo@" + REMOTE_CODEX_HOST + "/home/ddo/git/olly-remote");
    return "123";
  }, settings);
  assert.deepEqual(calls, ["ssh", "ssh", "selected window", "powershell.exe", "ssh"]);
  assert.equal(fs.readFileSync(settings, "utf8"), original);
});

test("A failed Zed launch restores the original settings and clears its unused remote script", (t) => {
  const staging = makeLauncherFixture(t);
  const settings = path.join(staging, "settings.json");
  fs.writeFileSync(settings, "{}\n");
  const staged = "/tmp/zed-codex-review.01234abcdE";
  const remoteWorkspace = {
    url: "ssh://" + REMOTE_CODEX_HOST + "/home/ddo/git/olly",
    prepareCommand: "prepare checkout",
    command: "start remote Codex",
  };
  const calls = [];
  assert.throws(() => runZedReview({ zed: "zed.exe", remoteWorkspace }, staging, (command, args) => {
    calls.push(command);
    if (calls.length === 1) return "ddo\n/home/ddo/git/olly\n";
    if (calls.length === 2) return staged + "\n";
    if (command === "powershell.exe") throw new Error("The review window lost focus.");
    assert.equal(args.at(-1), "bash -lc 'rm -f -- " + staged + "'");
    return "";
  }, () => "123", settings), /review window lost focus/u);
  assert.deepEqual(calls, ["ssh", "ssh", "powershell.exe", "ssh"]);
  assert.equal(fs.readFileSync(settings, "utf8"), "{}\n");
});

test("Temporary startup command restoration preserves simultaneous settings changes", (t) => {
  const settings = path.join(makeLauncherFixture(t), "settings.json");
  fs.writeFileSync(settings, '{"windows":{"agent":{"terminal_init_command":"existing","enabled":true}}}\n');
  const restore = stageZedStartupCommand("temporary", settings);
  assert.equal(parseZedSettings(fs.readFileSync(settings, "utf8")).windows.agent.terminal_init_command, "temporary");
  const edited = '{\n  // User added a setting during launch.\n' +
    '  "theme":"Dark","windows":{"agent":{"terminal_init_command":"temporary","enabled":true}}\n}\n';
  fs.writeFileSync(settings, edited);
  restore();
  assert.equal(fs.readFileSync(settings, "utf8"), edited.replace('"temporary"', '"existing"'));
});

test("The background Terminal Thread shortcut preserves existing Zed bindings", (t) => {
  const directory = makeLauncherFixture(t);
  const keymap = path.join(directory, "keymap.json");
  const settings = path.join(directory, "settings.json");
  const original = '[\n  // Keep these user bindings.\n' +
    '  {"bindings":{"f24":"workspace::NewWindow","f23 a":"workspace::Open"}},\n]\n';
  fs.writeFileSync(keymap, original);

  assert.equal(ensureZedTerminalBinding(settings), 22);
  const updated = fs.readFileSync(keymap, "utf8");
  assert.ok(updated.includes(original.slice(1)));
  assert.deepEqual(parseZedSettings(updated), [
    { bindings: { f22: "agent::NewTerminalThread" } },
    { bindings: { f24: "workspace::NewWindow", "f23 a": "workspace::Open" } },
  ]);
  assert.equal(ensureZedTerminalBinding(settings), 22);
  assert.equal(fs.readFileSync(keymap, "utf8"), updated);
});

const zedWorkspaceSchema =
  "CREATE TABLE remote_connections (id INTEGER, kind TEXT, host TEXT, port INTEGER, user TEXT);" +
  "CREATE TABLE workspaces (workspace_id INTEGER, window_id INTEGER, paths TEXT, identity_paths TEXT, " +
  "remote_connection_id INTEGER, session_id TEXT);" +
  "CREATE TABLE scoped_kv_store (namespace TEXT, key TEXT, value TEXT);";

test("The original Zed window keeps distinct local and SSH workspace identities", (t) => {
  const dbPath = path.join(makeLauncherFixture(t), "db.sqlite");
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(
      zedWorkspaceSchema +
      "INSERT INTO remote_connections VALUES (1, 'ssh', 'test-host', null, null);" +
      "INSERT INTO workspaces VALUES (1, 42, 'C:\\Repos\\olly', 'C:\\Repos\\olly-local', null, 'session');" +
      "INSERT INTO workspaces VALUES (2, 42, '/repo/olly', '/repo/olly', 1, 'session');" +
      "INSERT INTO workspaces VALUES (3, 43, '/repo/other', '/repo/other', 1, 'session');" +
      "INSERT INTO scoped_kv_store VALUES ('multi_workspace_state', '42', '{\"active_workspace_id\":1}');",
    );
    const local = { cwd: "C:/Repos/olly-local" };
    const remote = { remote: new URL("ssh://user@test-host/repo/olly") };
    assert.ok(matchesZedWorkspace(selectedZedWorkspace(42, dbPath), local));
    assert.ok(!matchesZedWorkspace(selectedZedWorkspace(42, dbPath), remote));
    assert.equal(existingSshUrl(42, remote.remote, dbPath), "ssh://test-host/repo/olly");
    assert.equal(existingSshUrl(42, new URL("ssh://test-host/repo/other"), dbPath), undefined);

    db.prepare("UPDATE scoped_kv_store SET value = ? WHERE key = ?").run('{"active_workspace_id":2}', "42");
    assert.ok(!matchesZedWorkspace(selectedZedWorkspace(42, dbPath), local));
    assert.ok(matchesZedWorkspace(selectedZedWorkspace(42, dbPath), remote));
  } finally {
    db.close();
  }
});

test("Remote Zed rejects a failed remote checkout resolution", () => {
  const workspaceUrl = new URL("ssh://" + REMOTE_CODEX_HOST + "/home/ddo/git/olly");
  assert.throws(() => resolveSshCheckout(workspaceUrl, "pwd -P", (command, args) => {
    assert.equal(command, "ssh");
    assert.equal(args.at(-1), "pwd -P");
    return "connection failed";
  }), /SSH did not resolve the remote review checkout/u);
});

test("Local Zed selects the canonical checkout before capturing the window", (t) => {
  const dbPath = path.join(makeLauncherFixture(t), "db.sqlite");
  const db = new DatabaseSync(dbPath);
  const target = { cwd: "C:\\Repos\\olly", identityPath: "C:\\Repos\\olly-local" };
  try {
    db.exec(
      zedWorkspaceSchema +
      "INSERT INTO workspaces VALUES (1, 42, 'C:\\Repos\\olly-local', 'C:\\Repos\\olly-local', null, 'session');" +
      "INSERT INTO scoped_kv_store VALUES ('multi_workspace_state', '42', '{\"active_workspace_id\":1}');",
    );
    const actions = [];
    const handle = openInCurrentZed("zed.exe", target, (command, args) => {
      if (args[0] === "--debug-state") {
        const selected = actions.includes("select checkout");
        return JSON.stringify({ windows: [{ id: 43 }, { id: 42, active: { platform: selected } }] });
      }
      if (command === "zed.exe") {
        assert.deepEqual(args, ["--existing", target.identityPath]);
        actions.push("select checkout");
        return "";
      }
      assert.equal(readLaunchArgument(args, "-Action"), "CaptureWindow");
      actions.push("capture window");
      return "123\n";
    }, undefined, dbPath);
    assert.equal(handle, "123");
    assert.deepEqual(actions, ["select checkout", "capture window"]);
  } finally {
    db.close();
  }
});

test("Local Zed opens one review draft and submits it through the Codex composer", (t) => {
  const staging = makeLauncherFixture(t);
  const settings = path.join(staging, "settings.json");
  const tasks = path.join(staging, "tasks.json");
  const keymap = path.join(staging, "keymap.json");
  const originalTasks = '[\n  // My tasks\n  {"label":"Example","command":"echo example"},\n]\n';
  const originalKeymap = '[{"bindings":{"f24":"agent::NewTerminalThread"}}]\n';
  const originalSettings = '{"agent":{"terminal_init_command":"my existing shell startup"}}\n';
  fs.writeFileSync(tasks, originalTasks);
  fs.writeFileSync(keymap, originalKeymap);
  fs.writeFileSync(settings, originalSettings);
  const cwd = path.join(staging, "project");
  const repositoryUrl = "https://gitlab.example.com/team/project.git";
  const prompt = "Review the branch with caf\u00e9 & quotes ' \".\r\n\r\n\r\n" + "Detailed review text. ".repeat(500);
  const expectedPrompt = prompt.replace(/\r\n/gu, "\n").replace(/\n{3,}/gu, "\n\n").trimEnd();
  const hash = (value) => createHash("sha256").update(value).digest("hex");
  const calls = [];
  runZedReview({ zed: "zed.exe", cwd, repositoryUrl, prompt }, staging, (command, args) => {
    calls.push({ command, args });
    if (command === "git.exe") {
      fs.mkdirSync(path.join(cwd, ".git"), { recursive: true });
    } else {
      assert.equal(readLaunchArgument(args, "-WindowHandle"), "123");
      assert.equal(readLaunchArgument(args, "-FunctionKey"), "23");
      assert.equal(readLaunchArgument(args, "-ZedExecutable"), "zed.exe");
      const [shortcut, existingShortcut] = parseZedSettings(fs.readFileSync(keymap, "utf8"));
      assert.deepEqual(shortcut, { context: "AcpThread > Editor", bindings: { f23: "agent::Chat" } });
      assert.equal(existingShortcut.bindings.f24, "agent::NewTerminalThread");
      assert.equal(fs.readFileSync(settings, "utf8"), originalSettings);
      const draftFile = readLaunchArgument(args, "-ReviewDraftFile");
      const draft = JSON.parse(fs.readFileSync(draftFile, "utf8"));
      const link = new URL(draft.url);
      assert.equal(link.protocol, "zed:");
      assert.equal(link.hostname, "agent");
      const seededText = link.searchParams.get("prompt");
      assert.match(seededText, /\n[\uFE00-\uFE0F]{32}$/u);
      assert.equal(seededText.slice(0, -33), expectedPrompt);
      assert.equal(draft.draftHash, hash(seededText));
      assert.equal(draft.promptHash, hash(expectedPrompt));
    }
  }, (zed, target) => {
    assert.equal(zed, "zed.exe");
    assert.equal(target.cwd, cwd);
    assert.equal(target.identityPath, fs.realpathSync(cwd));
    return "123";
  }, settings);
  assert.deepEqual(calls[0], { command: "git.exe", args: ["clone", "--", repositoryUrl, cwd] });
  assert.equal(calls.length, 2);
  assert.equal(readLaunchArgument(calls[1].args, "-Action"), "SubmitReview");
  assert.ok(!fs.existsSync(readLaunchArgument(calls[1].args, "-ReviewDraftFile")));
  assert.equal(fs.readFileSync(settings, "utf8"), originalSettings);
  assert.equal(fs.readFileSync(keymap, "utf8"), originalKeymap);
  assert.equal(fs.readFileSync(tasks, "utf8"), originalTasks);
});

test("Failed local Zed launch clears its draft and preserves concurrent keymap edits", (t) => {
  const staging = makeLauncherFixture(t);
  const settings = path.join(staging, "settings.json");
  const keymap = path.join(staging, "keymap.json");
  const userBinding = { bindings: { f11: "workspace::Open" } };
  assert.throws(() => runZedReview({ zed: "zed.exe", cwd: staging, prompt: "Review." }, staging, () => {
    const staged = parseZedSettings(fs.readFileSync(keymap, "utf8"));
    fs.writeFileSync(keymap, JSON.stringify([userBinding, ...staged], null, 2));
    fs.appendFileSync(keymap, "// User comment\n");
    throw new Error("The window closed.");
  }, () => "123", settings), /The window closed\./u);

  assert.deepEqual(parseZedSettings(fs.readFileSync(keymap, "utf8")), [userBinding]);
  assert.match(fs.readFileSync(keymap, "utf8"), /\/\/ User comment/u);
  assert.ok(!fs.existsSync(path.join(staging, "draft.json")));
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
