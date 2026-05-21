const test = require("node:test");
const assert = require("node:assert/strict");

const GitLabAutoReviewers = require("./code-review.js");

test("buildCodexLaunchUrl includes cwd, title, and prompt for the launcher protocol", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "author");
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    prompt,
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.protocol, "codex-review:");
  assert.equal(parsedUrl.searchParams.get("cwd"), "C:\\Users\\datd\\Repos\\app-itsi");
  assert.equal(
    parsedUrl.searchParams.get("title"),
    "codex-review | Fix reviewer flow",
  );
  assert.equal(parsedUrl.searchParams.get("prompt"), prompt);
  assert.equal(parsedUrl.searchParams.get("remote"), null);
});

test("buildCodexLaunchUrl requests the remote launcher when remote is set", () => {
  const prompt = GitLabAutoReviewers.buildReviewPrompt("feature/ITSI-44173", "ddo");
  const launchUrl = GitLabAutoReviewers.buildCodexLaunchUrl(
    "feature/ITSI-44173",
    "Fix reviewer flow",
    prompt,
    { remote: true },
  );
  const parsedUrl = new URL(launchUrl);

  assert.equal(parsedUrl.searchParams.get("remote"), "1");
});

test("flow button labels keep local and remote flows separate", () => {
  assert.equal(
    GitLabAutoReviewers.getPowerShellFlowButtonLabel(),
    "Open the PowerShell flow",
  );
  assert.equal(
    GitLabAutoReviewers.getPowerShellFlowButtonTitle(),
    "Open the PowerShell review flow for this merge request",
  );
  assert.equal(
    GitLabAutoReviewers.getRemoteFlowButtonLabel(),
    "Open remote flow",
  );
  assert.equal(
    GitLabAutoReviewers.getRemoteFlowButtonTitle(),
    "Open the remote PowerShell review flow for this merge request",
  );
});
