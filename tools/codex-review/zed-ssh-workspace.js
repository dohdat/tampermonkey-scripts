const path = require("node:path");

const REMOTE_SCRIPT_TEMPLATE = "/tmp/zed-codex-review.XXXXXXXXXX";
const REMOTE_SCRIPT_PATTERN = /^\/tmp\/zed-codex-review\.[a-zA-Z0-9]{10}$/u;

function runSsh(host, command, execFile, options = {}) {
  return execFile("ssh", [
    "-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", host, command,
  ], { encoding: "utf8", windowsHide: true, timeout: 120_000, ...options });
}

function resolveSshCheckout(workspaceUrl, prepareCommand, execFile) {
  const output = runSsh(workspaceUrl.hostname, prepareCommand, execFile).trim().split(/\r?\n/u);
  const root = output.at(-1);
  if (!path.posix.isAbsolute(root) || !path.posix.basename(root)) {
    throw new Error("SSH did not resolve the remote review checkout.");
  }
  const target = new URL(workspaceUrl);
  target.pathname = root;
  if (/^[\w.-]+$/u.test(output.at(-2) || "")) target.username = output.at(-2);
  return target;
}

function prepareRemoteReview(workspace, execFile) {
  const url = resolveSshCheckout(new URL(workspace.url), workspace.prepareCommand, execFile);
  const upload = [
    "set -e; umask 077",
    "review=$(mktemp " + REMOTE_SCRIPT_TEMPLATE + ")",
    "trap 'rm -f -- \"$review\"' EXIT",
    "cat > \"$review\"",
    "printf '%s\\n' \"$review\"",
    "trap - EXIT",
  ].join("; ");
  const checkout = "'" + decodeURIComponent(url.pathname).replaceAll("'", "'\\''") + "'";
  // Consume the staged review once, only from a terminal in the intended checkout.
  const input = "[ \"$(pwd -P)\" = " + checkout + " ] || exit 0\n" +
    "rm -- \"$0\" || exit $?\n" + workspace.command + "\n";
  const scriptPath = runSsh(url.hostname, upload, execFile, { input }).trim();
  if (!REMOTE_SCRIPT_PATTERN.test(scriptPath)) throw new Error("SSH returned an invalid review script path.");
  return { url, scriptPath };
}

function finishRemoteReview({ url, scriptPath }, execFile, wait) {
  const command = wait
    ? "for attempt in {1..60}; do test ! -e " + scriptPath + " && exit 0; sleep 0.25; done; " +
      "echo 'The Zed terminal did not start the remote review.' >&2; exit 1"
    : "rm -f -- " + scriptPath;
  runSsh(url.hostname, "bash -lc '" + command.replaceAll("'", "'\\''") + "'", execFile, { timeout: 25_000 });
}

module.exports = { prepareRemoteReview, finishRemoteReview, resolveSshCheckout };
