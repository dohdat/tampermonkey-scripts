const path = require("node:path");
const { buildReviewPrompt, getLocalReviewRepositoryPath } = require("./code-review.js");

const DEFAULT_WINDOW_TITLE = "codex-review";
const GITLAB_REVIEW_ORIGIN = "https://cd.splunkdev.com";
const PROTOCOL_ENV_FLAG = "--protocol-env";
const PROTOCOL_ENV_KEY = "CODEX_REVIEW_PROTOCOL_URL";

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

  const repositoryUrl = parsedUrl.searchParams.get("repository") || "";
  const localPath = path.resolve(cwd);
  const remote = parsedUrl.searchParams.get("remote") === "1";
  const launcher = parsedUrl.searchParams.get("launcher") === "zed" ? "zed" : "cli";
  const review = parsedUrl.searchParams.has("branch")
    ? getGitLabReview(parsedUrl, localPath, repositoryUrl, remote)
    : null;
  if (launcher === "zed" && remote && !review) {
    throw new Error("Remote Zed requires GitLab review details.");
  }

  return {
    cwd: localPath,
    launcher,
    prompt: parsedUrl.searchParams.get("prompt") || "",
    remote,
    repositoryUrl,
    review,
    title: sanitizeWindowTitle(parsedUrl.searchParams.get("title")),
  };
}

function readProtocolArgument(argument, environment = process.env) {
  if (argument !== PROTOCOL_ENV_FLAG) return argument;
  const url = environment[PROTOCOL_ENV_KEY];
  delete environment[PROTOCOL_ENV_KEY];
  return url;
}

function getGitLabReview(protocolUrl, cwd, repositoryUrl, remote) {
  const project = protocolUrl.searchParams.get("project") || "";
  const branch = protocolUrl.searchParams.get("branch") || "";
  const base = protocolUrl.searchParams.get("base") || "";
  const author = protocolUrl.searchParams.get("author") || "";
  const reviewMode = protocolUrl.searchParams.get("mode");
  const safeRef = /^[\p{L}\p{N}_][\p{L}\p{N}_./@+-]{0,299}$/u;

  // The protocol can be opened by other sites. Only structured GitLab reviews can start an agent.
  if (protocolUrl.hostname !== "open" || !/^(?:[\w-][\w.-]*\/)+[\w-][\w.-]*$/u.test(project) ||
      repositoryUrl !== `${GITLAB_REVIEW_ORIGIN}/${project}.git` ||
      cwd.toLowerCase() !== path.resolve(getLocalReviewRepositoryPath(project)).toLowerCase() ||
      !branch || !base || !/^[\w.-]{1,255}$/u.test(author) ||
      !["make-changes", "review-only"].includes(reviewMode)) {
    throw new Error("Invalid GitLab review launch details.");
  }
  if (!safeRef.test(branch) || !safeRef.test(base)) {
    throw new Error("The Git branch names are unsupported for an automatic review.");
  }

  const launchUrl = new URL("codex-review://open");
  launchUrl.search = new URLSearchParams({
    cwd,
    repository: repositoryUrl,
    project,
    branch,
    base,
    author,
    mode: reviewMode,
    launcher: protocolUrl.searchParams.get("launcher") === "zed" ? "zed" : "cli",
  });
  if (remote) launchUrl.searchParams.set("remote", "1");
  return {
    prompt: buildReviewPrompt(branch, author, base, { reviewMode, remote, gitLabProjectPath: project }),
    url: launchUrl.href,
  };
}

module.exports = { DEFAULT_WINDOW_TITLE, parseProtocolUrl, readProtocolArgument, sanitizeWindowTitle };
